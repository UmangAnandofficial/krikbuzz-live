// Isolated CPU inference. A model load, failure or slow prompt cannot stall the hub.
import { getLlama, LlamaChatSession } from 'node-llama-cpp'
const llama = await getLlama({ gpu: false, build: 'never' })
const model = await llama.loadModel({ modelPath: process.env.MODEL_PATH || 'models/qwen.gguf' })
const context = await model.createContext({ contextSize: 1536, threads: 2 })
const sequence = context.getSequence()
// Prime the CPU kernels and the model's KV cache before reporting readiness.
// This startup work has its own budget and does not consume a user's deadline.
const warmup = new LlamaChatSession({ contextSequence: sequence, autoDisposeSequence: false })
await warmup.prompt('Reply OK.', { maxTokens: 2, temperature: 0 })
warmup.dispose()
const queue = []
let running = false
async function drain() {
  if (running) return
  running = true
  while (queue.length) {
    const { id, prompt, parts, temperature, deadline } = queue.shift()
    if (deadline <= Date.now()) continue
    let session
    try {
      const rule = parts
        .map((list) => '(' + list.map((item) => JSON.stringify(item)).join(' | ') + ')')
        .join(' " " ')
      const grammar = await llama.createGrammar({ grammar: 'root ::= ' + rule })
      session = new LlamaChatSession({ contextSequence: sequence, autoDisposeSequence: false })
      const value = await session.prompt(prompt, {
        grammar,
        temperature,
        maxTokens: 64,
        signal: AbortSignal.timeout(Math.max(1, deadline - Date.now())),
      })
      process.send({ id, value: value.trim() })
    } catch {
      process.send({ id, value: null })
    } finally {
      session?.dispose()
    }
  }
  running = false
}
process.on('message', (m) => {
  queue.push(m)
  drain()
})
process.send({ ready: true })
