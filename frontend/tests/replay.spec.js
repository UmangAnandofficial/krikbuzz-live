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
