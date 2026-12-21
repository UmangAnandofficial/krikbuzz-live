import express from 'express'
import helmet from 'helmet'
import { createServer } from 'node:http'
import { openStore, fail } from './store.js'
import { buckets, randomKind } from '../shared/cricket.js'
import { createAI } from './ai.js'
import { auth } from './auth.js'
import { createHub, parseSeq } from './hub.js'
import { abusive } from './facts.js'

function field(value, max) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max)
    fail(400, 'Enter 1–' + max + ' characters.')
  return value.trim()
}
const demoChat = [
  ['Aarav Mehta', 'That outfield looks lightning fast ⚡'],
  ['Priya Rao', 'Who’s backing India tonight? 🇮🇳'],
  ['Sam Taylor', 'A couple of dots could change this over.'],
  ['Riya Kapoor', 'Come on India! 💙'],
  ['Kabir Shah', 'I’m going for 6–10 next over.'],
  ['Neha Iyer', 'Love the atmosphere at Wankhede!'],
]
export async function makeApp({
  file = 'data/live.db',
  model = true,
  auto = true,
  seed = true,
  interval = 2550,
  redisUrl,
  channel,
  adminEmail,
  adminPassword,
} = {}) {
  const store = openStore(file)
  const { requireUser, create, issue, login } = auth(store)
  if (adminEmail && adminPassword) {
    const existing = store.sql('SELECT role FROM users WHERE email=?').get(adminEmail.toLowerCase())
    if (!existing) await create(adminEmail, 'Match admin', adminPassword, 'admin')
    else if (existing.role !== 'admin') throw new Error('Admin email already belongs to a fan')
  }
  if (seed && store.current().seq === 0) {
    // A short warm-up history makes the first screen useful even on a fresh disk.
    for (let i = 0; i < 44; i++) store.append(randomKind())
    for (const row of demoChat.slice(0, 4)) store.chat(null, ...row)
  }
  const ai = createAI(model)
  const app = express()
  app.disable('x-powered-by')
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: { 'connect-src': ["'self'", 'ws:', 'wss:'], 'upgrade-insecure-requests': null },
      },
      strictTransportSecurity: false,
    })
  )
  app.use(express.json({ limit: '8kb' }))
  const server = createServer(app)
  const hub = await createHub(server, store, redisUrl, channel)
  let closed = false
  function describeBall(ball) {
    ai.commentary(ball)
      .then((line) => {
        if (closed || !line) return
        store.enrich(ball, line)
        hub.send({ type: 'commentary', seq: ball.seq, commentary: line, source: 'ai' })
      })
      .catch(() => {})
  }
  // Resume unfinished lines after a restart and catch up on warm-up deliveries
  // only when the model has no live work to do.
  const background =
    auto &&
    model &&
    setInterval(() => {
      if (!ai.idle()) return
      const ball = store.pendingBall()
      if (ball) describeBall(ball)
    }, 800)
  function tick(kind, minDelay = 0) {
    const change = store.append(kind, minDelay)
    if (!change) return
    const { ball, state } = change
    hub.send(ball)
    if (ball.overEnd) hub.send({ type: 'leaderboard', leaderboard: store.board() })
    describeBall(ball)
    if (ball.inningsEnd) {
      const { summary } = store.completed(state.innings)
      hub.send({ type: 'summary', innings: state.innings, summary })
      ai.summary(state)
        .then((summary) => {
          if (closed || !summary) return
          store.saveSummary(state.innings, summary)
          hub.send({ type: 'summary', innings: state.innings, summary })
        })
        .catch(() => {})
    }
    if (seed && ball.seq % 9 === 0) {
      const i = Math.floor(ball.seq / 9) % demoChat.length
      hub.send(store.chat(null, ...demoChat[i]))
    }
    return ball
  }
  const timer = auto && setInterval(() => tick(randomKind(), interval), 150)
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store')
    next()
  })
  app.get('/api/health', (req, res) => res.json({ status: 'ok' }))
  app.use('/api/auth', (req, res, next) => {
    store.limit('auth:' + req.ip, 40, 60000)
    next()
  })
  app.post('/api/auth/signup', async (req, res) => {
    const { email, name, password } = req.body || {}
    if (typeof name === 'string' && abusive(name)) fail(422, 'Please use a different display name.')
    const user = await create(typeof email === 'string' ? email.trim() : email, name, password)
    res.status(201).json(issue(user))
  })
  app.post('/api/auth/login', async (req, res) =>
    res.json(await login(req.body?.email, req.body?.password))
  )
  app.post('/api/auth/logout', requireUser, (req, res) => {
    store.sql('DELETE FROM sessions WHERE digest=?').run(req.digest)
    res.json({ ok: true })
  })
  app.get('/api/matches', (req, res) => res.json({ matches: [store.current()] }))
  const root = '/api/matches/:id'
  app.use(root, (req, res, next) => {
    if (req.params.id !== 'demo') fail(404, 'Match not found.')
    next()
  })
  app.get(root + '/balls', (req, res) => {
    const cursor = parseSeq(req.query.since)
    if (cursor === null) fail(400, 'since must be a non-negative integer.')
    res.json({ balls: store.history(cursor) })
  })
  app.get(root + '/state', (req, res) => {
    const m = store.current()
    const last = store.completed(m.innings - Number(!m.state.ended))
    res.json({
      ...m,
      previous: m.state.team === 1 ? store.completed(m.innings - 1)?.state : null,
      balls: store.history(Math.max(m.seq - 90, 0), 90).filter((b) => b.seq <= m.seq),
      last,
      leaderboard: store.board(),
      messages: store.messages(),
      ai: ai.status(),
    })
  })
  app.get(root + '/leaderboard', (req, res) => res.json({ leaderboard: store.board() }))
  app.get(root + '/predictions', requireUser, (req, res) =>
    res.json({ predictions: store.picks(req.user.id) })
  )
  app.post(root + '/predictions', requireUser, (req, res) => {
    const { innings, over, bucket } = req.body || {}
    if (
      !Number.isSafeInteger(innings) ||
      !Number.isSafeInteger(over) ||
      over < 1 ||
      over > 20 ||
      innings < 1 ||
      !buckets.includes(bucket)
    )
      fail(400, 'Use a valid innings, over and runs bucket.')
    const prediction = store.predict(req.user.id, { innings, over, bucket })
    hub.send({ type: 'leaderboard', leaderboard: store.board() })
    res.status(201).json({ prediction })
  })
  app.get(root + '/chat', (req, res) => res.json({ messages: store.messages() }))
  app.post(root + '/chat', requireUser, async (req, res) => {
    const text = field(req.body?.text, 280)
    if (abusive(text)) fail(422, 'Please keep the chat respectful.')
    store.limit('chat:' + req.user.id, 5, 10000)
    if (!(await ai.moderate(text))) fail(422, 'Please keep the chat respectful.')
    const message = store.chat(req.user.id, req.user.name, text)
    hub.send(message)
    res.status(201).json(message)
  })
  app.post(root + '/ask', async (req, res) => {
    const question = field(req.body?.question, 220)
    store.limit('ask:' + req.ip, 30, 60000)
    const { state, seq } = store.current()
    const previous = state.team === 1 ? store.completed(state.innings - 1)?.state : null
    const data = await ai.ask(question, state, previous, store.history(Math.max(0, seq - 1), 1)[0])
    res.json({ ...data, seq })
  })
  app.post(root + '/simulate', requireUser, (req, res) => {
    if (req.user.role !== 'admin') fail(403, 'Only admins can simulate a ball.')
    res.json({ ball: tick() })
  })
  app.use('/api', (req, res) => res.status(404).json({ error: 'Endpoint not found.' }))
  app.use(
    express.static('dist', {
      setHeaders(res, path) {
        if (path.endsWith('sw.js')) res.set('Cache-Control', 'no-cache')
      },
    })
  )
  app.use((err, req, res, next) => {
    if (!err.status || err.status >= 500) console.error(err)
    res
      .status(err.status || 500)
      .json({
        error:
          err.type === 'entity.parse.failed'
            ? 'Invalid JSON.'
            : err.status
              ? err.message
              : 'Something went wrong.',
      })
  })
  async function close() {
    closed = true
    clearInterval(timer)
    clearInterval(background)
    hub.close()
    ai.close()
    await new Promise((done) => server.close(done))
    store.db.close()
  }
  return { server, store, tick, close, ai }
}
