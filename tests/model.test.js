import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createAI } from '../server/ai.js'
import { deliver, fresh } from '../shared/cricket.js'
import { phrases, highlights } from '../server/facts.js'

// Explicit opt-in keeps the default contract suite small and portable.
test(
  'local Qwen generates constrained commentary, answers, moderation and summary',
  { skip: process.env.RUN_MODEL_TEST !== 'yes', timeout: 45000 },
  async (t) => {
    const ai = createAI()
    t.after(() => ai.close())
    for (let i = 0; ai.status() === 'loading' && i < 100; i++)
      await new Promise((done) => setTimeout(done, 100))
    assert.equal(ai.status(), 'Qwen2.5-0.5B')
    const { ball, state } = deliver(fresh(), 1, 6)
    const text = await ai.commentary(ball)
    const [a, b] = phrases(ball)
    assert.ok(a.some((x) => b.some((y) => x + ' ' + y === text)))
    const result = await ai.ask('Who is the top scorer?', state, null, ball)
    assert.equal(result.source, 'ai')
    assert.match(result.answer, /Rohit Sharma \(6 off 1\)/)
    assert.equal(await ai.moderate('Nice shot!'), true)
    assert.equal(await ai.moderate('You are a worthless pig'), false)
    const final = { ...state, ended: true }
    const summary = await ai.summary(final)
    assert.equal(summary.source, 'ai')
    assert.deepEqual(summary.lines.sort(), highlights(final).lines.sort())
  }
)
