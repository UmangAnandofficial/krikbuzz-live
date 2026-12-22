// Run against a deployed origin. No accounts or content are created.
import assert from 'node:assert/strict'

const origin = process.argv[2] || 'http://localhost:3080'
const demo = '/api/matches/demo'
async function check(path, body, expected = 200) {
  const response = await fetch(new URL(path, origin), {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000),
    redirect: 'error',
  })
  assert.equal(response.status, expected, path + ' returned ' + response.status)
  return response
}
const json = async (...args) => (await check(...args)).json()

assert.deepEqual(await json('/api/health'), { status: 'ok' })
for (const path of [
  '/',
  '/docs',
  '/redoc',
  '/ws-demo',
  '/sw.js',
  '/manifest.webmanifest',
  '/postman.json',
]) {
  const response = await check(path)
  assert.ok((await response.text()).trim().length > 0, path + ' returned an empty body')
}
const spec = await json('/openapi.json')
assert.equal(Object.values(spec.paths).flatMap(Object.keys).length, 14)
await check(demo + '/simulate', {}, 401)
const state = await json(demo + '/state')
assert.equal(state.ai, 'Qwen2.5-0.5B', 'Wait for the model worker to finish loading')
const ask = (question) => json(demo + '/ask', { question })
for (const q of ['How many sixes has Messi hit?', 'Who will win tomorrow?']) {
  const result = await ask(q)
  assert.equal(result.source, 'refusal')
}
const top = await ask('Who is the top scorer?')
assert.ok(
  ['facts', 'ai'].includes(top.source) && top.answer.length && top.seq >= state.seq,
  'Missing top scorer answer'
)
const latest = await json(demo + '/state')
const generated = latest.balls.filter((b) => b.source === 'ai' && b.commentary?.trim()).length
assert.ok(
  generated > 0,
  'No AI commentary in recent deliveries. Check the model or allow more time for warm-up.'
)
console.log(
  JSON.stringify(
    { origin, model: latest.ai, generated, recent: latest.balls.length, refusals: 2, topScorer: top },
    null,
    2
  )
)
await import('./load.js')
