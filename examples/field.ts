import { biobuzz } from '../apps/studio/src/courses.ts'
import { defaults, setup, Simulation, starter, ZERO, HZ } from '../packages/core/src/index.ts'
import { initialize, RapierBackend } from '../packages/physics/src/index.ts'

// Emit a standalone, editable field document without any engine state.
if (process.argv.includes('--json')) {
  console.log(JSON.stringify(biobuzz, null, 2))
} else {
  await initialize()
  const env = setup(biobuzz, starter)
  const backend = new RapierBackend(defaults(starter), () => performance.now(), env)
  const sim = new Simulation(starter, backend)
  const flag = process.argv.indexOf('--trace')
  const trace = flag === -1 ? undefined : process.argv[flag + 1]
  try {
    if (flag !== -1 && (!trace || !backend.inspect(trace)))
      throw RangeError('Pass a dynamic field body ID after --trace')
    const costs: number[] = []
    let contact: number | undefined
    for (let i = 0; i < 30 * HZ; i++) {
      sim.setInput({ ...ZERO, forward: i % 240 < 120 ? 1 : -1 })
      const s = sim.step()
      if (
        !contact &&
        s.physics?.collisions.some((e) => e.started && [e.a, e.b].includes('foot-red'))
      )
        contact = s.tick
      costs.push(sim.stepMs)
      if (trace) console.log(JSON.stringify({ tick: s.tick, id: trace, ...backend.inspect(trace) }))
    }
    if (!trace) {
      costs.sort((a, b) => a - b)
      console.log({
        engine: sim.engine,
        ticks: sim.state.tick,
        bodies: sim.state.physics?.bodies.length,
        colliders: sim.state.physics?.colliders,
        contact,
        meanMs: costs.reduce((a, b) => a + b) / costs.length,
        p95Ms: costs[Math.floor(costs.length * 0.95)],
      })
    }
  } finally {
    sim.dispose()
  }
}
