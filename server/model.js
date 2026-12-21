// Isolated CPU inference. A model load, failure or slow prompt cannot stall the hub.
import { getLlama, LlamaChatSession } from 'node-llama-cpp'
const llama = await getLlama({ gpu: false, build: 'never' })
const model = await llama.loadModel({ modelPath: process.env.MODEL_PATH || 'models/qwen.gguf' })
const context = await model.createContext({ contextSize: 1536, threads: 2 })
const sequence = context.getSequence()
const queue = []
let running = false
async function drain() {
  if (running) return
  running = true
  while (queue.length) {
    const { id, prompt, parts, temperature, deadline } = queue.shift()
    if (deadline <= Date.now()) continue
    try {
      const rule = parts
        .map((list) => '(' + list.map((item) => JSON.stringify(item)).join(' | ') + ')')
        .join(' " " ')
      const grammar = await llama.createGrammar({ grammar: 'root ::= ' + rule })
      const session = new LlamaChatSession({ contextSequence: sequence, autoDisposeSequence: false })
      const value = await session.prompt(prompt, {
        grammar,
        temperature,
        maxTokens: 64,
        signal: AbortSignal.timeout(Math.max(1, deadline - Date.now())),
      })
      session.dispose()
      process.send({ id, value: value.trim() })
    } catch {
      process.send({ id, value: null })
    }
  }
  running = false
}
process.on('message', (m) => {
  queue.push(m)
  drain()
})
process.send({ ready: true })
