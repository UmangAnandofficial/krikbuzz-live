import test from 'node:test'
import assert from 'node:assert/strict'
import { fresh, nextOver, applyBall, deliver, points, bucketFor, overs } from '../shared/cricket.js'

test('wide at the start locks the over, extras never advance legal ball count', () => {
  let state = fresh()
  assert.equal(nextOver(state).over, 1)
  let seq = 0
  for (const kind of ['Wd', 1, 2, 'W', 4, 'Nb', 0, 6]) {
    const out = deliver(state, ++seq, kind)
    assert.deepEqual(applyBall(state, out.ball), out.state)
    state = out.state
    assert.equal(nextOver(state).over, 2)
    assert.equal(out.ball.overEnd, seq === 8)
    if (seq === 8) assert.equal(out.ball.score.runRate, 15)
  }
  assert.deepEqual(
    [state.runs, state.wickets, state.extras, state.legalBalls, overs(state.legalBalls)],
    [15, 1, 2, 6, '1.0']
  )
  assert.equal(state.batting[1].out, true)
  assert.equal(state.striker, 0)
  const b = deliver(state, 9, 'Wd')
  assert.equal(b.state.overRuns, 1)
  assert.deepEqual(nextOver(b.state), { innings: 1, over: 3 })
})
test('full innings, chase ends on a wide, and next match is distinct', () => {
  let s = fresh()
  for (let i = 1; i <= 120; i++) s = deliver(s, i, 0).state
  assert.equal(s.ended, true)
  assert.deepEqual(nextOver(s), { innings: 2, over: 1 })
  s = deliver(s, 121, 'Wd').state
  assert.equal(s.result, 'Australia win by 10 wickets')
  assert.equal(s.legalBalls, 0)
  assert.deepEqual(deliver(s, 122, 4).state, deliver(fresh(3), 122, 4).state)
})
test('all out, target and tie', () => {
  let s = fresh()
  for (let i = 1; i <= 20; i++) s = deliver(s, i, 'W').state
  assert.equal(s.wickets, 10)
  assert.equal(s.result, 'Match tied')
})
test('bucket edges, exact, adjacent and opposite', () => {
  assert.deepEqual([0, 5, 6, 10, 11, 36].map(bucketFor), ['0-5', '0-5', '6-10', '6-10', '11+', '11+'])
  assert.deepEqual(
    [3, 8, 14].map((x) => points('0-5', x)),
    [10, 3, 0]
  )
  assert.deepEqual(
    [3, 8, 14].map((x) => points('11+', x)),
    [0, 3, 10]
  )
})
