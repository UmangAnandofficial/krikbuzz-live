import { randomUUID } from 'node:crypto'
import { WebSocketServer, WebSocket } from 'ws'

export function parseSeq(value) {
  if (value == null) return 0
  return typeof value === 'string' && /^\d+$/.test(value) && Number.isSafeInteger(+value) ? +value : null
}
export async function createHub(server, store, redisUrl, channel) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 2048, perMessageDeflate: false })
  let pub, sub
  const instance = randomUUID()
  const room = channel || 'krikbuzz:demo'
  const open = (ws) => ws.readyState === WebSocket.OPEN
  const write = (ws, raw) => {
    if (!open(ws)) return false
    if (ws.bufferedAmount > 4 * 1024 * 1024) {
      ws.close(1013, 'Resume with last sequence')
      return false
    }
    ws.send(raw)
    return true
  }
  // While a socket is replaying, live broadcasts skip it. Each batch re-reads
  // the durable log. At the head, switch to live without yielding the event loop.
  function replay(ws) {
    if (!open(ws)) return
    ws.replaying = true
    if (ws.bufferedAmount > 512 * 1024) return setTimeout(() => replay(ws), 30)
    const batch = store.history(ws.cursor, 128)
    for (const b of batch) {
      if (!write(ws, JSON.stringify(b))) return
      ws.cursor = b.seq
    }
    if (batch.length === 128) setImmediate(() => replay(ws))
    else ws.replaying = false
  }
  function broadcast(event) {
    const raw = JSON.stringify(event)
    for (const ws of wss.clients) {
      if (!open(ws)) continue
      if (event.type !== 'ball') {
        write(ws, raw)
        continue
      }
      if (ws.replaying || event.seq <= ws.cursor) continue
      if (event.seq !== ws.cursor + 1) {
        replay(ws)
        continue
      }
      if (write(ws, raw)) ws.cursor = event.seq
    }
  }
  server.on('upgrade', (req, socket, head) => {
    socket.on('error', () => socket.destroy())
    let url
    try {
      url = new URL(req.url, 'http://localhost')
    } catch {
      return socket.destroy()
    }
    const since = parseSeq(url.searchParams.get('since'))
    if (
      url.pathname !== '/ws' ||
      url.searchParams.get('matchId') !== 'demo' ||
      since === null ||
      since > store.current().seq
    ) {
      return socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n')
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      ws.on('error', () => ws.terminate())
      ws.alive = true
      ws.on('pong', () => (ws.alive = true))
      ws.cursor = since
      replay(ws)
    })
  })
  if (redisUrl) {
    const { createClient } = await import('redis')
    pub = createClient({ url: redisUrl, disableOfflineQueue: true })
    sub = pub.duplicate()
    for (const c of [pub, sub])
      c.on('error', () => console.warn('Redis disconnected, checking the ball log'))
    await Promise.all([pub.connect(), sub.connect()])
    await sub.subscribe(room, (raw) => {
      try {
        const { sender, event } = JSON.parse(raw)
        if (sender !== instance) broadcast(event)
      } catch {}
    })
  }
  const repair =
    redisUrl &&
    setInterval(() => {
      if (!wss.clients.size) return
      const tip = store.current().seq
      for (const ws of wss.clients) if (!ws.replaying && ws.cursor < tip) replay(ws)
    }, 450)
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive) ws.terminate()
      else {
        ws.alive = false
        ws.ping()
      }
    }
  }, 15000)
  return {
    send(event) {
      broadcast(event)
      if (pub?.isReady) pub.publish(room, JSON.stringify({ sender: instance, event })).catch(() => {})
    },
    close() {
      clearInterval(heartbeat)
      clearInterval(repair)
      for (const ws of wss.clients) ws.terminate()
      wss.close()
      for (const c of [pub, sub]) if (c?.isOpen) c.destroy()
    },
  }
}
