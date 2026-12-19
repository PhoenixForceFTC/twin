import { createInterface } from 'node:readline/promises'
import { Simulation, defaults, starter } from '../packages/core/src/index.ts'
import { initialize, RapierBackend } from '../packages/physics/src/index.ts'
import { Link } from '../packages/protocol/src/index.ts'

const input = createInterface({ input: process.stdin, output: process.stdout })
const token = process.env.TWIN_LINK_TOKEN ?? (await input.question('Local Link token: '))
input.close()
await initialize()
const sim = new Simulation(starter, new RapierBackend(defaults(starter)))
const link = new Link(sim, token.trim())
try {
  for (const action of ['hello', 'init', 'init_loop', 'heartbeat', 'start'] as const) {
    console.log(action, await link.call(action))
  }
  for (let i = 0; i < 120; i++) {
    const reply = await link.call('loop', { leftX: 0, leftY: -0.5, rightX: 0 })
    if (reply.kind === 'batch' && sim.state.tick % 30 === 0)
      console.log(sim.state.tick, sim.state.pose, reply.telemetry, reply.log)
  }
  console.log('stop', await link.call('stop'), sim.state.powers)
} finally {
  link.abort()
  sim.dispose()
}
