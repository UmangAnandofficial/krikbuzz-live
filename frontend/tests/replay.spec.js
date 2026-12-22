import { test, expect } from '@playwright/test'
import { fresh, applyBall, nextOver } from '../src/utils/cricket.js'

test('React reconstructs the FastAPI scorecard from the durable ball log', async ({ request }) => {
  const snapshot = await (await request.get('/api/matches/demo/state')).json()
  const { balls } = await (await request.get('/api/matches/demo/balls?since=0')).json()
  let state = fresh()
  for (const ball of balls) {
    if (ball.seq > snapshot.seq) break
    state = applyBall(state, ball)
  }
  expect(state).toEqual(snapshot.state)
  expect(nextOver(state)).toEqual(snapshot.nextPrediction)
})

test('a long reconnect preserves the newest AI summary across two innings breaks', async () => {
  const { receive } = await import('../src/utils/match.js')
  const summary = { source: 'ai', lines: ['Score', 'Batter', 'Result'] }
  const completed = { state: { innings: 2 }, summary }
  let snapshot = { state: fresh(), seq: 0, balls: [], last: completed }
  // The reconnect GET has the latest summary, but the cached score is still in innings 1.
  for (let i = 1; i <= 20; i++) {
    const over = Math.floor(((i - 1) % 10) / 6) + 1
    snapshot = receive(snapshot, {
      type: 'ball',
      seq: i,
      innings: i <= 10 ? 1 : 2,
      over,
      bowler: 'Bowler',
      legal: true,
      runs: 0,
      wicket: true,
      inningsEnd: i % 10 === 0,
    })
  }
  expect(snapshot.state.innings).toBe(2)
  expect(snapshot.last).toEqual(completed)
  snapshot = receive(snapshot, { type: 'summary', innings: 2, summary: { source: 'facts', lines: [] } })
  expect(snapshot.last).toEqual(completed)
  snapshot = receive(snapshot, { type: 'summary', innings: 1, summary: { source: 'ai', lines: [] } })
  expect(snapshot.last).toEqual(completed)
})
