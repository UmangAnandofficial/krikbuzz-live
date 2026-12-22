import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
const files = [
  '/',
  ...readdirSync('dist', { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile() && f.name !== 'sw.js')
    .map((f) => f.parentPath.slice(4) + '/' + f.name),
]
const sw = readFileSync('src/sw.js', 'utf8')
const hash = createHash('sha256').update(sw)
files.slice(1).forEach((f) => hash.update(readFileSync('dist' + f)))
writeFileSync(
  'dist/sw.js',
  'const files=' +
    JSON.stringify(files) +
    ', version="krik-' +
    hash.digest('hex').slice(0, 12) +
    '";\n' +
    sw
)

// Keep API tools outside the match scorecard's offline cache.
for (const file of [
  'swagger-ui-bundle.js',
  'swagger-ui.css',
  'redoc.standalone.js',
  'redoc.standalone.js.LICENSE.txt',
]) {
  const pkg = file.startsWith('redoc') ? 'redoc/bundles' : 'swagger-ui-dist'
  writeFileSync('dist/' + file, readFileSync('node_modules/' + pkg + '/' + file))
}
