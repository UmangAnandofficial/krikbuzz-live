import WebSocket from 'ws'
import assert from 'node:assert/strict'
const origin = process.argv[2] || 'http://localhost:3000'
const clients = Number(process.env.CLIENTS || 50)
const count = Number(process.env.BALLS || 6)
const second = process.env.SECOND_URL || origin
const get = async (path) => {
  const r = await fetch(new URL('/api/matches/demo/' + path, origin))
  assert.equal(r.status, 200)
  return r.json()
}
const { seq } = await get('state')
const timings = []
const timestamps = new Map()
const sockets = []
let last = seq
const timeout = setTimeout(
  () => {
    console.error('Timeout waiting for an ordered stream')
    process.exit(1)
  },
  (count * 4 + 15) * 1000
)
function consume(index, since, n, live) {
  const base = index % 2 ? second : origin
  const url = new URL('/ws?matchId=demo&since=' + since, base)
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url)
    sockets.push(ws)
    let cur = since
    ws.on('error', reject)
    ws.on('message', (raw) => {
      try {
        const b = JSON.parse(raw)
        if (b.type !== 'ball' || cur >= since + n) return
        assert.equal(b.seq, cur + 1, 'gap or duplicate on connection ' + index)
        last = cur = b.seq
        if (live) {
          timings.push(Date.now() - b.timestamp)
          if (!timestamps.has(b.seq)) timestamps.set(b.seq, b.timestamp)
          assert.equal(timestamps.get(b.seq), b.timestamp, 'clients disagree on delivery')
          assert.ok(b.commentary?.trim(), 'delivery without initial commentary')
        }
        if (cur === since + n) {
          ws.close()
          resolve()
        }
      } catch (e) {
        reject(e)
      }
    })
  })
}
try {
  await Promise.all(Array.from({ length: clients }, (_, i) => consume(i, seq, count, true)))
  timings.sort((a, b) => a - b)
  const intervals = [...timestamps.values()]
    .slice(1)
    .map((stamp, i) => stamp - timestamps.get(seq + i + 1))
  const maxIntervalMs = Math.max(0, ...intervals)
  const start = last - Math.min(4, count)
  const { balls } = await get('balls?since=' + start)
  assert.deepEqual(
    balls.map((b) => b.seq),
    Array.from({ length: balls.length }, (_, i) => start + i + 1)
  )
  // Replay from the other node if present, then receive the next live delivery.
  await consume(1, start, balls.length + 1, false)
  console.log(
    JSON.stringify(
      {
        clients,
        origins: second === origin ? 1 : 2,
        ballsPerClient: count,
        maxIntervalMs,
        received: timings.length,
        ordered: true,
        restReplay: balls.length,
        replayedThenLive: true,
        p95Ms: timings[Math.ceil(timings.length * 0.95) - 1],
        maxMs: timings.at(-1),
      },
      null,
      2
    )
  )
  assert.equal(timings.length, count * clients)
  assert.ok(maxIntervalMs <= 3000, 'A delivery took longer than 3 seconds')
  assert.ok(
    timings[0] >= -5 && timings.at(-1) < 1000,
    'Missed latency target. Check server/client clock sync.'
  )
} finally {
  clearTimeout(timeout)
  sockets.forEach((s) => s.terminate())
}
