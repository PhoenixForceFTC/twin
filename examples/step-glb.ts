// Convert a STEP assembly that is too large for Studio into a GLB within Studio's import limits.
// Usage: pnpm step:glb <in.step> [out.glb] [--exclude 'screw|sticker'] [--detail 0.25]
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { basename } from 'node:path'
import { parseArgs } from 'node:util'
import { convertStep, type StepDecoder, studioLimits } from '../apps/studio/src/stepGlb.ts'

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    exclude: { type: 'string' },
    detail: { type: 'string', default: '0.25' },
  },
})
const input = positionals[0]
const output = positionals[1] ?? input?.replace(/\.(step|stp)$/i, '.glb')
const detail = Number(values.detail)
if (
  !input ||
  !output ||
  output === input ||
  positionals.length > 2 ||
  !(detail > 0 && detail <= 10)
) {
  console.error(
    "Usage: pnpm step:glb <in.step> [out.glb] [--exclude 'screw|sticker'] [--detail 0.25]",
  )
  process.exit(2)
}
let exclude: RegExp | undefined
try {
  exclude = values.exclude ? new RegExp(values.exclude, 'i') : undefined
} catch {
  console.error(`Invalid --exclude pattern: ${values.exclude}`)
  process.exit(2)
}

// The same pinned Open CASCADE build Studio uses, loaded from the Studio package.
const require = createRequire(new URL('../apps/studio/package.json', import.meta.url))
const factory = require('occt-import-js') as () => Promise<StepDecoder>

const started = performance.now()
const tty = process.stderr.isTTY
const result = await convertStep(readFileSync(input), factory, {
  exclude,
  detail,
  onProgress: (message) => {
    if (tty)
      process.stderr.write(`\r\x1b[2K${message.slice(0, (process.stderr.columns || 80) - 1)}`)
  },
})
if (tty) process.stderr.write('\r\x1b[2K')
writeFileSync(output, result.glb)

const { stats } = result
const mib = (n: number) => (n / 1024 / 1024).toFixed(1)
const n = (x: number) => x.toLocaleString('en-US')
console.log(`${basename(input)} → ${output}`)
console.log(
  `  ${mib(stats.bytes)} MiB of ${mib(studioLimits.bytes)} · ${n(stats.triangles)} of ${n(studioLimits.triangles)} triangles · ${n(stats.vertices)} vertices`,
)
console.log(
  `  ${n(stats.draws)} of ${n(studioLimits.draws)} drawn parts · ${n(stats.nodes)} nodes · ${n(stats.meshes)} meshes`,
)
console.log(
  `  ${n(result.parts)} parts tessellated at ${detail} mm, simplified with ${result.tolerance} mm error, hierarchy kept to depth ${result.depth}`,
)
if (result.excluded) console.log(`  ${n(result.excluded)} occurrences excluded by name`)
if (result.unplaced)
  console.log(
    `  Warning: ${n(result.unplaced)} occurrences had no placement and sit at their parent's origin`,
  )
for (const failure of result.failed) console.log(`  Skipped part ${failure}`)
console.log(
  `  Done in ${((performance.now() - started) / 1000).toFixed(0)} s. Open the GLB in Build → Import.`,
)
