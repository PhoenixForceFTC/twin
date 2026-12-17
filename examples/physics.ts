import { initialize, RapierBackend } from '../packages/physics/src/index.ts'
import {
  Capture,
  Simulation,
  definition,
  starter,
  defaults,
  mechanism,
  prop,
  DT,
  FIELD,
} from '../packages/core/src/index.ts'
await initialize()
const sim = new Simulation()
const bench = defaults(starter)
bench.links = [mechanism('arm'), mechanism('roller'), mechanism('slide')]
bench.probes = [
  {
    id: 'range',
    name: 'range',
    kind: 'distance',
    direction: [0, 1, 0],
    position: [0, 0.23, 0.09],
    range: 3,
    collider: '',
  },
]
const setup = () => sim.configure(starter, new RapierBackend(bench))
function churn() {
  for (let i = 0; i < 100; i++) {
    setup()
    sim.start()
    sim.advance(0.1)
    sim.dispose()
  }
}
churn()
function memory() {
  globalThis.gc?.()
  const m = process.memoryUsage()
  return {
    heapMiB: m.heapUsed / 1048576,
    rssMiB: m.rss / 1048576,
    externalMiB: m.external / 1048576,
  }
}
console.log('After 100 worlds', memory())
churn()
console.log('After 200 worlds', memory())
for (let i = 0; i < 3; i++) churn()
console.log('After 500 worlds', memory())
setup()
const doc = { ...definition('bench'), physics: bench }
const run = new Capture(doc, sim.engine, sim.state)
const durations: number[] = []
sim.start()
for (let i = 0; i < 3600; i++) {
  sim.setInput({ forward: Math.cos(i / 100), turn: 0.45, left: 0 })
  const start = performance.now()
  sim.advance(DT)
  durations.push(performance.now() - start)
  run.append(sim.state)
}
durations.sort((a, b) => a - b)
console.log('30 s headless run', {
  engine: sim.engine,
  bodies: sim.state.physics?.bodies.length,
  colliders: sim.state.physics?.colliders,
  meanMs: durations.reduce((a, b) => a + b, 0) / durations.length,
  p95Ms: durations[3420],
  frames: run.run.frames.length,
  bytes: Buffer.byteLength(JSON.stringify(run.run)),
})
for (const test of ['wall', 'glance', 'push', 'thin']) {
  const p = defaults(starter)
  if (test === 'thin') {
    p.objects = [
      { ...prop('stop', 'box', 0, 0.94, true), position: [0, 0.94, 0.12], size: [1, 0.01, 0.24] },
    ]
    p.force = 600
    p.grip = 3
  } else if (test !== 'push') p.objects = []
  sim.configure(
    test === 'thin'
      ? { ...starter, maxLinear: 5, motorSpeed: 1200, accel: 40, response: 0.01 }
      : starter,
    new RapierBackend(p),
  )
  sim.setInput({ forward: 1, left: test === 'glance' ? 0.6 : 0, turn: 0 })
  sim.start()
  let peak = 0
  sim.advance(2, (s) => {
    peak = Math.max(peak, s.pose.y)
  })
  const { pose, velocity, physics } = sim.state
  console.log(test, {
    peakY: peak,
    expectedContactY:
      (test === 'thin' ? 0.935 : FIELD / 2) - starter.length / 2 - (test === 'push' ? 0.18 : 0),
    x: pose.x,
    y: pose.y,
    vx: velocity.x,
    vy: velocity.y,
    cubeY: physics?.bodies.find((b) => b.id === 'cube')?.position[1],
  })
}
sim.dispose()
