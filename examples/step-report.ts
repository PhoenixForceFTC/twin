// Report where the bytes of a large STEP assembly go, without converting its geometry.
// Usage: pnpm step:report <file.step> [--top 20] [--depth 3] [--match 'screw|XT30']
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { basename } from 'node:path'
import { parseArgs } from 'node:util'
import { formatStepReport, reportStep, StepIndexer } from '../apps/studio/src/stepReport.ts'

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    top: { type: 'string', default: '20' },
    depth: { type: 'string', default: '3' },
    match: { type: 'string' },
    json: { type: 'boolean', default: false },
  },
})
const path = positionals[0]
const top = Number(values.top)
const depth = Number(values.depth)
if (
  positionals.length !== 1 ||
  !path ||
  !Number.isInteger(top) ||
  top < 1 ||
  !Number.isInteger(depth) ||
  depth < 1
) {
  console.error(
    "Usage: pnpm step:report <file.step> [--top 20] [--depth 3] [--match 'screw|XT30'] [--json]",
  )
  process.exit(2)
}

let match: RegExp | undefined
try {
  match = values.match ? new RegExp(values.match, 'i') : undefined
} catch {
  console.error(`Invalid --match pattern: ${values.match}`)
  process.exit(2)
}

// Studio's import limit (apps/studio/src/asset.ts). Kept here so the tool needs no browser modules.
const limit = 48 * 1024 * 1024
const total = (await stat(path)).size
const indexer = new StepIndexer()
const started = performance.now()
let read = 0
let shown = -1
for await (const chunk of createReadStream(path, { highWaterMark: 1 << 22 })) {
  indexer.push(chunk as Buffer)
  read += (chunk as Buffer).length
  const percent = Math.floor((100 * read) / total / 10) * 10
  if (process.stderr.isTTY && percent !== shown) {
    shown = percent
    process.stderr.write(`\rReading ${percent} %`)
  }
}
if (process.stderr.isTTY) process.stderr.write('\r')
const report = reportStep(indexer.finish(), match)
const seconds = ((performance.now() - started) / 1000).toFixed(1)

if (values.json) console.log(JSON.stringify(report, null, 2))
else {
  console.log(formatStepReport(report, { name: basename(path), limit, top, depth }))
  console.log(
    `\nRead in ${seconds} s. Bytes are attributed to product definitions; faces are B-rep faces, not triangles.`,
  )
}
