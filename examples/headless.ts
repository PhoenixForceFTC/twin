import { Simulation, HZ } from '../packages/core/src/index.ts'

const sim = new Simulation()
for (let i = 0; i < HZ; i++) {
  sim.setInput({ forward: 0.5, left: 0, turn: i < HZ / 2 ? 0.5 : 0 })
  sim.step()
}
console.log({ seconds: sim.state.tick / HZ, pose: sim.state.pose })
