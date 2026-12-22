"""One SQLite connection per instance. Run transactions on its own worker thread."""

import asyncio
import json
import sqlite3
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from functools import wraps
from pathlib import Path

from ..core.cricket import BUCKETS, TEAMS, deliver, fresh, next_over, now_ms, points, random_kind
from ..services.facts import fallback, highlights

MATCH = "demo"


class Problem(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status


def query(fn):
    """Serialize all database access without making WebSocket tasks wait on disk I/O."""

    @wraps(fn)
    async def call(self, *args):
        return await asyncio.get_running_loop().run_in_executor(self.worker, fn, self, *args)

    return call


def encode(value) -> str:
    return json.dumps(value, separators=(",", ":"), ensure_ascii=False)


class Store:
    def __init__(self):
        self.worker = ThreadPoolExecutor(max_workers=1, thread_name_prefix="score-db")

    @query
    def open(self, path, seed):
        if path != ":memory:":
            Path(path).parent.mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(path, isolation_level=None)
        self.db.row_factory = sqlite3.Row
        self.db.executescript(Path(__file__).with_name("schema.sql").read_text())
        with self._atomic():
            self.db.execute(
                "INSERT OR IGNORE INTO matches VALUES (?,0,?,0)", (MATCH, encode(fresh()))
            )
            if seed and self._current()["seq"] == 0:
                for _ in range(44):
                    self._append(random_kind())
                for row in DEMO_CHAT[:4]:
                    self._chat(None, *row)

    @query
    def _disconnect(self):
        self.db.close()

    async def close(self):
        await self._disconnect()
        self.worker.shutdown()

    @contextmanager
    def _atomic(self):
        self.db.execute("BEGIN IMMEDIATE")
        try:
            yield
            self.db.commit()
        except BaseException:
            self.db.rollback()
            raise

    def _one(self, sql, *values):
        row = self.db.execute(sql, values).fetchone()
        return dict(row) if row else None

    def _many(self, sql, *values):
        return [dict(row) for row in self.db.execute(sql, values)]

    def _current(self):
        row = self._one("SELECT * FROM matches WHERE id=?", MATCH)
        s = json.loads(row["state"])
        return {
            **row,
            "state": s,
            "teams": [t["name"] for t in TEAMS],
            "innings": s["innings"],
            "over": s["over"],
            "nextPrediction": next_over(s),
        }

    def _completed(self, num):
        row = self._one("SELECT state,summary FROM innings WHERE matchId=? AND num=?", MATCH, num)
        return {k: json.loads(v) for k, v in row.items()} if row else None

    def _history(self, since, limit, through):
        rows = self.db.execute(
            "SELECT event FROM balls WHERE matchId=? AND seq>? AND seq<=? ORDER BY seq LIMIT ?",
            (MATCH, since, through, limit),
        )
        return [json.loads(row["event"]) for row in rows]

    @query
    def current(self):
        return self._current()

    @query
    def tip(self):
        return self._one("SELECT seq FROM matches WHERE id=?", MATCH)["seq"]

    @query
    def history(self, since, limit=128, through=2**63 - 1):
        return self._history(since, limit, through)

    @query
    def snapshot(self):
        m = self._current()
        n = m["innings"]
        prior = self._completed(n - 1)
        last = self._completed(n) if m["state"]["ended"] else prior
        return {
            **m,
            "previous": prior["state"] if prior and m["state"]["team"] else None,
            "last": last,
            "balls": self._history(max(m["seq"] - 90, 0), 90, m["seq"]),
            "leaderboard": self._board(),
            "messages": self._messages(),
        }

    @query
    def question_context(self):
        m = self._current()
        first = self._completed(m["innings"] - 1) if m["state"]["team"] else None
        recent = self._history(max(0, m["seq"] - 1), 1, m["seq"])
        return (
            m["seq"],
            m["state"],
            first["state"] if first else None,
            recent[0] if recent else None,
        )

    def _append(self, kind, delay=0):
        m = self._current()
        if delay and now_ms() - m["lastTick"] < delay:
            return None
        b, s = deliver(m["state"], m["seq"] + 1, kind)
        b.update(commentary=fallback(b), source="facts")
        self.db.execute(
            "INSERT INTO balls VALUES(?,?,?,?,?)",
            (MATCH, b["seq"], b["innings"], b["over"], encode(b)),
        )
        self.db.execute(
            "UPDATE matches SET seq=?,state=?,lastTick=? WHERE id=?",
            (b["seq"], encode(s), b["timestamp"], MATCH),
        )
        if b["overEnd"]:
            for bucket in BUCKETS:
                self.db.execute(
                    """UPDATE predictions SET points=?,actual=?
                    WHERE matchId=? AND innings=? AND overNum=? AND bucket=? AND points IS NULL""",
                    (
                        points(bucket, s["overRuns"]),
                        s["overRuns"],
                        MATCH,
                        b["innings"],
                        b["over"],
                        bucket,
                    ),
                )
        if b["inningsEnd"]:
            self.db.execute(
                "UPDATE predictions SET void=1 WHERE matchId=? AND innings=? AND points IS NULL",
                (MATCH, b["innings"]),
            )
            self.db.execute(
                "INSERT INTO innings VALUES(?,?,?,?)",
                (MATCH, b["innings"], encode(s), encode(highlights(s))),
            )
        return b, s

    @query
    def append(self, kind, delay=0):
        with self._atomic():
            return self._append(kind, delay)

    @query
    def pending(self):
        row = self._one(
            """SELECT event FROM balls WHERE matchId=? AND json_extract(event,'$.source')='facts'
                        ORDER BY seq DESC LIMIT 1""",
            MATCH,
        )
        return json.loads(row["event"]) if row else None

    @query
    def enrich(self, b, line):
        self.db.execute(
            "UPDATE balls SET event=? WHERE matchId=? AND seq=?",
            (encode({**b, "commentary": line, "source": "ai"}), MATCH, b["seq"]),
        )

    @query
    def pending_summary(self):
        row = self._one(
            "SELECT state,summary FROM innings WHERE matchId=? ORDER BY num DESC LIMIT 1",
            MATCH,
        )
        if row and json.loads(row["summary"])["source"] == "facts":
            return json.loads(row["state"])
        return None

    @query
    def save_summary(self, num, value):
        self.db.execute(
            "UPDATE innings SET summary=? WHERE matchId=? AND num=?", (encode(value), MATCH, num)
        )

    @query
    def predict(self, uid, pick):
        # The simulator takes the same write lock, closing the check/insert race.
        with self._atomic():
            if self._current()["nextPrediction"] != {k: pick[k] for k in ("innings", "over")}:
                raise Problem(409, "This over is locked. Pick the next open over.")
            result = self.db.execute(
                """INSERT OR IGNORE INTO predictions(matchId,innings,overNum,userId,bucket)
                VALUES(?,?,?,?,?)""",
                (MATCH, pick["innings"], pick["over"], uid, pick["bucket"]),
            )
            if not result.rowcount:
                raise Problem(409, "You already picked a bucket for this over.")
        return {**pick, "points": None}

    @query
    def picks(self, uid):
        return self._many(
            """SELECT innings,overNum AS "over",bucket,points,actual,void FROM predictions
             WHERE userId=? AND matchId=? ORDER BY innings DESC,overNum DESC LIMIT 12""",
            uid,
            MATCH,
        )

    def _board(self):
        rows = self._many(
            """SELECT u.id userId,u.name,coalesce(sum(points),0) points,count(points) played,
          sum(CASE WHEN points=10 THEN 1 ELSE 0 END) correct FROM predictions p JOIN users u ON u.id=p.userId
          WHERE matchId=? AND void=0 GROUP BY u.id ORDER BY points DESC,correct DESC,u.id LIMIT 100""",
            MATCH,
        )
        return [dict(row, rank=i) for i, row in enumerate(rows, 1)]

    @query
    def board(self):
        return self._board()

    def _chat(self, uid, name, text):
        stamp = now_ms()
        cursor = self.db.execute(
            "INSERT INTO chat(matchId,userId,name,text,timestamp) VALUES(?,?,?,?,?)",
            (MATCH, uid, name, text, stamp),
        )
        return dict(
            type="chat",
            id=cursor.lastrowid,
            matchId=MATCH,
            userId=uid,
            name=name,
            text=text,
            timestamp=stamp,
        )

    @query
    def chat(self, uid, name, text):
        return self._chat(uid, name, text)

    def _messages(self):
        return self._many("SELECT * FROM chat WHERE matchId=? ORDER BY id DESC LIMIT 60", MATCH)[
            ::-1
        ]

    @query
    def messages(self):
        return self._messages()

    @query
    def limit(self, key, maximum, window_ms):
        with self._atomic():
            stamp = now_ms()
            row = self._one("SELECT times FROM limits WHERE key=?", key)
            times = [t for t in json.loads(row["times"]) if t > stamp - window_ms] if row else []
            if len(times) >= maximum:
                raise Problem(429, "Too many requests. Please wait a few seconds.")
            self.db.execute(
                "INSERT OR REPLACE INTO limits VALUES(?,?)", (key, encode([*times, stamp]))
            )

    @query
    def push_identity(self, candidate):
        with self._atomic():
            self.db.execute("INSERT OR IGNORE INTO push_identity VALUES(1,?)", (candidate,))
            return self._one("SELECT privateKey FROM push_identity WHERE id=1")["privateKey"]

    @query
    def subscribe(self, uid, endpoint, keys, duration):
        with self._atomic():
            stamp = now_ms()
            self.db.execute("DELETE FROM wicket_alerts WHERE expires<=?", (stamp,))
            count = self._one(
                "SELECT count(*) AS n FROM wicket_alerts WHERE matchId=? AND userId=? AND endpoint<>?",
                MATCH,
                uid,
                endpoint,
            )
            if count["n"] >= 4:
                raise Problem(429, "Turn off alerts on another device first.")
            expires = stamp + duration
            row = self.db.execute(
                """INSERT INTO wicket_alerts VALUES (?,?,?,?,?,?,?)
                   ON CONFLICT(matchId,endpoint) DO UPDATE SET
                     userId=excluded.userId, afterSeq=excluded.afterSeq, expires=excluded.expires
                   WHERE auth=excluded.auth AND p256dh=excluded.p256dh""",
                (
                    MATCH,
                    endpoint,
                    uid,
                    keys["p256dh"],
                    keys["auth"],
                    self._current()["seq"],
                    expires,
                ),
            )
            if row.rowcount != 1:
                raise Problem(409, "Subscription changed. Reset notifications in this browser.")
            return expires

    @query
    def subscribers(self, seq):
        stamp = now_ms()
        self.db.execute("DELETE FROM wicket_alerts WHERE expires<=?", (stamp,))
        return self._many(
            """SELECT endpoint,auth,p256dh,expires FROM wicket_alerts
               WHERE matchId=? AND afterSeq<? AND expires>?""",
            MATCH,
            seq,
            stamp,
        )

    @query
    def unsubscribe(self, endpoint, auth):
        # Possession of the browser subscription secret allows opt-out even after logout.
        self.db.execute(
            "DELETE FROM wicket_alerts WHERE matchId=? AND endpoint=? AND auth=?",
            (MATCH, endpoint, auth),
        )

    @query
    def create_user(self, email, name, hashed, role):
        row = self._one(
            """INSERT OR IGNORE INTO users(email,name,hash,role) VALUES(?,?,?,?)
             RETURNING id,name,role,email""",
            email,
            name,
            hashed,
            role,
        )
        if not row:
            raise Problem(409, "This email is already registered.")
        return row

    @query
    def by_email(self, email):
        return self._one("SELECT * FROM users WHERE email=?", email)

    @query
    def session(self, digest, uid):
        stamp = now_ms()
        self.db.execute("DELETE FROM sessions WHERE expires<=?", (stamp,))
        self.db.execute("INSERT INTO sessions VALUES(?,?,?)", (digest, uid, stamp + 7 * 86_400_000))

    @query
    def account(self, digest):
        return self._one(
            """SELECT u.id,u.name,u.email,u.role FROM users u JOIN sessions s ON u.id=s.userId
                         WHERE s.digest=? AND s.expires>?""",
            digest,
            now_ms(),
        )

    @query
    def logout(self, digest):
        self.db.execute("DELETE FROM sessions WHERE digest=?", (digest,))


DEMO_CHAT = [
    ("Aarav Mehta", "That outfield looks lightning fast ⚡"),
    ("Priya Rao", "Who’s backing India tonight? 🇮🇳"),
    ("Sam Taylor", "A couple of dots could change this over."),
    ("Riya Kapoor", "Come on India! 💙"),
    ("Kabir Shah", "I’m going for 6–10 next over."),
    ("Neha Iyer", "Love the atmosphere at Wankhede!"),
]
