import { useEffect, useState } from 'react'
import { applyBall } from '../shared/cricket'
export const match = '/api/matches/demo'
export function local(name, value) {
  try {
    if (value === undefined) return JSON.parse(localStorage.getItem(name))
    if (value === null) localStorage.removeItem(name)
    else localStorage.setItem(name, JSON.stringify(value))
  } catch {}
}
export async function api(path, body, token) {
  const r = await fetch(path, {
    method: body ? 'POST' : 'GET',
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(12500),
  })
  const data = await r.json().catch(() => ({ error: 'Server unavailable.' }))
  if (!r.ok) throw Object.assign(new Error(data.error || 'Please try again.'), { status: r.status })
  return data
}
function receive(m, e) {
  switch (e.type) {
    case 'ball': {
      const state = applyBall(m.state, e)
      const last = e.inningsEnd && m.last?.state.innings !== e.innings ? { state } : m.last
      return {
        ...m,
        state,
        last,
        previous: m.state.ended ? m.state : m.previous,
        seq: e.seq,
        balls: [...m.balls.slice(-89), e],
      }
    }
    case 'chat':
      return m.messages.some((r) => r.id === e.id)
        ? m
        : { ...m, messages: [...m.messages.slice(-59), e] }
    case 'commentary':
      return {
        ...m,
        balls: m.balls.map((b) =>
          b.seq === e.seq ? { ...b, commentary: e.commentary, source: e.source } : b
        ),
      }
    case 'leaderboard':
      return { ...m, leaderboard: e.leaderboard }
    case 'summary':
      return e.innings === m.last?.state.innings ? { ...m, last: { ...m.last, summary: e.summary } } : m
    default:
      return m
  }
}

export function useMatch() {
  const [data, setData] = useState(() => local('score-v1'))
  const [status, setStatus] = useState('Connecting')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let active = true,
      ws,
      timer,
      failures = 0,
      stale,
      current = local('score-v1')
    function commit(d) {
      if (!active) return
      current = d
      setData(d)
      local('score-v1', { ...d, messages: [], leaderboard: [] })
    }
    function retry() {
      if (!active) return
      clearTimeout(stale)
      setStatus(navigator.onLine ? 'Reconnecting' : 'Offline')
      clearTimeout(timer)
      timer = setTimeout(connect, Math.min(8000, 450 * 2 ** failures++))
    }
    async function connect() {
      if (!active || !navigator.onLine) return retry()
      try {
        const initial = await api(match + '/state')
        if (!active) return
        // Reuse an existing cursor when this page reconnects. Only initialize
        // from a snapshot on first load, or after a database reset.
        if (!current || !ws || current.seq > initial.seq) commit(initial)
        else
          commit({
            ...current,
            ai: initial.ai,
            messages: initial.messages,
            leaderboard: initial.leaderboard,
            last: initial.last,
            previous: initial.previous,
          })
        const url = new URL('/ws', location.href)
        url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
        url.searchParams.set('matchId', 'demo')
        url.searchParams.set('since', current.seq)
        const socket = (ws = new WebSocket(url))
        const watchdog = () => {
          clearTimeout(stale)
          stale = setTimeout(() => socket.close(), 9000)
        }
        socket.onopen = () => {
          if (!active) return socket.close()
          failures = 0
          setStatus(current.seq < initial.seq ? 'Catching up' : 'Live')
          watchdog()
        }
        socket.onmessage = ({ data }) => {
          if (!active || ws !== socket) return
          const e = JSON.parse(data)
          if (e.type === 'ball') {
            if (e.seq <= current.seq) return
            if (e.seq !== current.seq + 1) return socket.close()
            watchdog()
            if (e.seq >= initial.seq) setStatus('Live')
            if (
              e.wicket &&
              e.seq > initial.seq &&
              local('wickets') &&
              'Notification' in window &&
              Notification.permission === 'granted'
            ) {
              const body = e.bowler + ' gets ' + e.batter + '. ' + e.score.runs + '/' + e.score.wickets
              navigator.serviceWorker?.ready
                .then((r) =>
                  r.showNotification('Wicket!', { body, icon: '/icon-192.png', tag: 'ball-' + e.seq })
                )
                .catch(() => {})
            }
          }
          commit(receive(current, e))
        }
        socket.onclose = () => {
          if (socket === ws) retry()
        }
        socket.onerror = () => socket.close()
      } catch {
        retry()
      }
    }
    const offline = () => {
      setStatus('Offline')
      ws?.close()
    }
    const online = () => {
      if (!ws || ws.readyState === 3) {
        clearTimeout(timer)
        connect()
      }
    }
    addEventListener('offline', offline)
    addEventListener('online', online)
    connect()
    return () => {
      active = false
      clearTimeout(timer)
      clearTimeout(stale)
      ws?.close()
      removeEventListener('online', online)
      removeEventListener('offline', offline)
    }
  }, [attempt])
  return { data, status, retry: () => setAttempt((n) => n + 1) }
}
