import { applyBall } from './cricket.js'

// On resume the server snapshot can already contain a summary from a later innings.
// Replaying older deliveries must never replace that verified summary.
export function receive(m, e) {
  switch (e.type) {
    case 'ball': {
      const state = applyBall(m.state, e)
      const last = e.inningsEnd && (m.last?.state.innings ?? 0) < e.innings ? { state } : m.last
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
      if (e.innings !== m.last?.state.innings) return m
      if (m.last.summary?.source === 'ai' && e.summary.source !== 'ai') return m
      return { ...m, last: { ...m.last, summary: e.summary } }
    default:
      return m
  }
}
