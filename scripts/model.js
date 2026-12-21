import { createHash } from 'node:crypto'
import { mkdirSync, createWriteStream, renameSync, existsSync, createReadStream } from 'node:fs'
import { pipeline } from 'node:stream/promises'
const url =
  'https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/main/qwen2.5-0.5b-instruct-q4_k_m.gguf'
const expected = '74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db'
const path = 'models/qwen.gguf'
async function hash(file) {
  const digest = createHash('sha256')
  for await (const chunk of createReadStream(file)) digest.update(chunk)
  return digest.digest('hex')
}
mkdirSync('models', { recursive: true })
if (!existsSync(path) || (await hash(path)) !== expected) {
  console.log('Downloading Qwen2.5-0.5B-Instruct Q4_K_M (491 MB)')
  const r = await fetch(url)
  if (!r.ok) throw Error('Model download failed with HTTP ' + r.status)
  await pipeline(r.body, createWriteStream(path + '.partial'))
  if ((await hash(path + '.partial')) !== expected) throw Error('Model checksum mismatch')
  renameSync(path + '.partial', path)
}
console.log('Qwen model checksum verified')
