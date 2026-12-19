import { initialize, RapierBackend } from '../packages/physics/src/index.ts'
import { Simulation, HZ, Capture, parseRun } from '../packages/core/src/index.ts'
import { relay, trial, driveRelay } from '../apps/studio/src/relay.ts'
import { competition } from '../apps/studio/src/competition.ts'
await initialize()
const doc = relay(),
  env = trial()
const sim = new Simulation(doc.config, new RapierBackend(doc.physics, () => performance.now(), env))
sim.setRules(competition(env, doc.config, true))
const capture = new Capture(doc, sim.engine, sim.state, undefined, env)
const short = process.argv.includes('--short')
let peak = 0
const costs: number[] = []
try {
  for (let i = 0; i < (short ? 8 : 164) * HZ; i++) {
    if (i < 330) driveRelay(sim)
    const s = sim.step()
    costs.push(sim.stepMs)
    const ball = s.physics?.bodies.find((b) => b.id === 'garden-red-4')
    if (!ball) throw Error('Missing trial piece')
    peak = Math.max(peak, ball.position[2])
    if (s.practice?.events.length || (short && i % 30 === 0))
      console.log(
        s.tick,
        s.pose.y.toFixed(3),
        ball.position.map((x) => +x.toFixed(4)),
        s.practice?.events.map((e) => `${e.action} ${e.piece ?? ''} +${e.points}`),
      )
    if (!capture.append(s)) throw Error('Exceeded recording budget')
    if (s.practice?.period === 'Complete') break
  }
  const raw = JSON.stringify(capture.run)
  const clip = parseRun(raw)
  if (process.argv.includes('--export')) {
    const { writeFileSync } = await import('node:fs')
    writeFileSync('relay.twinrun', raw, { flag: 'wx' })
  }
  console.log({
    peak,
    ticks: sim.state.tick,
    score: sim.state.practice?.total,
    frames: clip.frames.length,
    bytes: Buffer.byteLength(raw),
    meanMs: costs.reduce((a, b) => a + b) / costs.length,
    p95Ms: costs.sort((a, b) => a - b)[Math.floor(costs.length * 0.95)],
  })
} finally {
  sim.dispose()
}
