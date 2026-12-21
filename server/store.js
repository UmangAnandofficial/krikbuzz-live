import { DatabaseSync } from 'node:sqlite'
import { dirname } from 'node:path'
import { mkdirSync } from 'node:fs'
import { fresh, deliver, nextOver, points, teams, randomKind } from '../shared/cricket.js'
import { fallbackLine, highlights } from './facts.js'

export function fail(status, message) {
  throw Object.assign(new Error(message), { status })
}
export function openStore(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
  const db = new DatabaseSync(path)
  db.exec(`
    PRAGMA busy_timeout=3000;
    PRAGMA journal_mode=WAL;
    PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
      hash TEXT NOT NULL, role TEXT CHECK(role IN ('fan','admin')) DEFAULT 'fan');
    CREATE TABLE IF NOT EXISTS sessions (
      digest TEXT PRIMARY KEY, userId INTEGER REFERENCES users, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS matches (
      id TEXT PRIMARY KEY, seq INTEGER NOT NULL, state TEXT NOT NULL, lastTick INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS balls (
      matchId TEXT REFERENCES matches, seq INTEGER, innings INTEGER, overNum INTEGER,
      event TEXT NOT NULL, PRIMARY KEY(matchId,seq));
    CREATE INDEX IF NOT EXISTS outstanding ON balls(matchId,seq) WHERE json_extract(event,'$.source')='facts';
    CREATE TABLE IF NOT EXISTS innings (
      matchId TEXT REFERENCES matches, num INTEGER, state TEXT, summary TEXT,
      PRIMARY KEY(matchId,num));
    CREATE TABLE IF NOT EXISTS predictions (
      matchId TEXT REFERENCES matches, innings INTEGER, overNum INTEGER, userId INTEGER REFERENCES users,
      bucket TEXT CHECK(bucket IN ('0-5','6-10','11+')), points INTEGER, actual INTEGER, void INTEGER DEFAULT 0,
      PRIMARY KEY(matchId,innings,overNum,userId));
    CREATE INDEX IF NOT EXISTS my_picks ON predictions(userId,matchId,innings DESC,overNum DESC);
    CREATE TABLE IF NOT EXISTS chat (
      id INTEGER PRIMARY KEY, matchId TEXT REFERENCES matches, userId INTEGER REFERENCES users,
      name TEXT, text TEXT, timestamp INTEGER);
    CREATE TABLE IF NOT EXISTS limits (key TEXT PRIMARY KEY, times TEXT);
  `)
  const sql = (q) => db.prepare(q)
  const matchId = 'demo'
  sql('INSERT OR IGNORE INTO matches VALUES(?,0,?,0)').run(matchId, JSON.stringify(fresh()))
  function atomic(fn) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = fn()
      db.exec('COMMIT')
      return result
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
  function current() {
    const m = sql('SELECT * FROM matches WHERE id=?').get(matchId)
    const state = JSON.parse(m.state)
    return {
      id: m.id,
      seq: m.seq,
      innings: state.innings,
      over: state.over,
      state,
      teams: teams.map((t) => t.name),
      nextPrediction: nextOver(state),
      lastTick: m.lastTick,
    }
  }
  function history(since, limit = -1) {
    return sql('SELECT event FROM balls WHERE matchId=? AND seq>? ORDER BY seq LIMIT ?')
      .all(matchId, since, limit)
      .map((r) => JSON.parse(r.event))
  }
  function completed(num) {
    const row = sql('SELECT * FROM innings WHERE matchId=? AND num=?').get(matchId, num)
    return row ? { state: JSON.parse(row.state), summary: JSON.parse(row.summary) } : null
  }
  function board() {
    return sql(`SELECT users.id userId,users.name,coalesce(sum(points),0) points,count(points) played,
      sum(CASE WHEN points=10 THEN 1 ELSE 0 END) correct
      FROM predictions JOIN users ON users.id=userId WHERE matchId=? AND void=0
      GROUP BY users.id ORDER BY points DESC,correct DESC,users.id LIMIT 100`)
      .all(matchId)
      .map((r, i) => ({ ...r, rank: i + 1 }))
  }
  function picks(uid) {
    return sql(`SELECT innings,overNum AS "over",bucket,points,actual,void FROM predictions
      WHERE userId=? AND matchId=? ORDER BY innings DESC,overNum DESC LIMIT 12`).all(uid, matchId)
  }
  function predict(uid, { innings, over, bucket }) {
    return atomic(() => {
      const target = current().nextPrediction
      if (target.innings !== innings || target.over !== over)
        fail(409, 'This over is locked. Pick the next open over.')
      const r = sql(
        'INSERT OR IGNORE INTO predictions(matchId,innings,overNum,userId,bucket) VALUES(?,?,?,?,?)'
      ).run(matchId, innings, over, uid, bucket)
      if (!r.changes) fail(409, 'You already picked a bucket for this over.')
      return { innings, over, bucket, points: null }
    })
  }
  function append(kind = randomKind(), minDelay = 0) {
    return atomic(() => {
      const m = current()
      if (minDelay && Date.now() - m.lastTick < minDelay) return null
      const { ball: b, state: s } = deliver(m.state, m.seq + 1, kind)
      b.commentary = fallbackLine(b)
      b.source = 'facts'
      sql('INSERT INTO balls VALUES(?,?,?,?,?)').run(
        matchId,
        b.seq,
        b.innings,
        b.over,
        JSON.stringify(b)
      )
      sql('UPDATE matches SET seq=?,state=?,lastTick=? WHERE id=?').run(
        b.seq,
        JSON.stringify(s),
        b.timestamp,
        matchId
      )
      if (b.overEnd) {
        const settle = sql(
          'UPDATE predictions SET points=?,actual=? WHERE matchId=? AND innings=? AND overNum=? AND bucket=? AND points IS NULL'
        )
        for (const bucket of ['0-5', '6-10', '11+'])
          settle.run(points(bucket, s.overRuns), s.overRuns, matchId, b.innings, b.over, bucket)
      }
      if (b.inningsEnd) {
        sql('UPDATE predictions SET void=1 WHERE matchId=? AND innings=? AND points IS NULL').run(
          matchId,
          b.innings
        )
        sql('INSERT INTO innings VALUES(?,?,?,?)').run(
          matchId,
          b.innings,
          JSON.stringify(s),
          JSON.stringify(highlights(s))
        )
      }
      return { ball: b, state: s }
    })
  }
  function pendingBall() {
    // An index contains only rows awaiting an AI line, even after days of play.
    const row = sql(
      "SELECT event FROM balls WHERE matchId=? AND json_extract(event,'$.source')='facts' ORDER BY seq DESC LIMIT 1"
    ).get(matchId)
    return row ? JSON.parse(row.event) : null
  }
  function enrich(b, line) {
    sql('UPDATE balls SET event=? WHERE matchId=? AND seq=?').run(
      JSON.stringify({ ...b, commentary: line, source: 'ai' }),
      matchId,
      b.seq
    )
  }
  function saveSummary(num, summary) {
    sql('UPDATE innings SET summary=? WHERE matchId=? AND num=?').run(
      JSON.stringify(summary),
      matchId,
      num
    )
  }
  function chat(uid, name, text) {
    const timestamp = Date.now()
    const { lastInsertRowid: id } = sql(
      'INSERT INTO chat(matchId,userId,name,text,timestamp) VALUES(?,?,?,?,?)'
    ).run(matchId, uid, name, text, timestamp)
    return { type: 'chat', id, userId: uid, name, text, timestamp, matchId }
  }
  function messages() {
    return sql('SELECT * FROM chat WHERE matchId=? ORDER BY id DESC LIMIT 60').all(matchId).reverse()
  }
  function limit(key, max, windowMs) {
    atomic(() => {
      const now = Date.now()
      const times = JSON.parse(
        sql('SELECT times FROM limits WHERE key=?').get(key)?.times || '[]'
      ).filter((t) => t > now - windowMs)
      if (times.length >= max) fail(429, 'Too many requests. Please wait a few seconds.')
      sql('INSERT OR REPLACE INTO limits VALUES(?,?)').run(key, JSON.stringify([...times, now]))
    })
  }
  return {
    db,
    sql,
    current,
    history,
    completed,
    board,
    picks,
    predict,
    append,
    pendingBall,
    enrich,
    saveSummary,
    chat,
    messages,
    limit,
    atomic,
  }
}
