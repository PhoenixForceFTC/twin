import { expect, it } from 'vitest'
import {
  Simulation,
  starter,
  type Drive,
  DEFAULT_SIZE as size,
  DT,
  FIELD,
  HZ,
  inverse,
  forward,
  worldVelocity,
  MAX_SPEED,
  RADIUS,
  wheelRates,
  ZERO,
} from './index.ts'

const ahead = { ...ZERO, forward: 1 }
it('matches wheel signs for forward, left and CCW', () => {
  const signs = (cmd: Drive) => inverse(cmd, size).map(Math.sign)
  expect(signs(ahead)).toEqual([1, 1, 1, 1])
  expect(signs({ ...ZERO, left: 1 })).toEqual([-1, 1, 1, -1])
  expect(signs({ ...ZERO, turn: 1 })).toEqual([-1, 1, -1, 1])
})
it('round trips a mixed twist for a rectangular chassis', () => {
  const cmd = { forward: 0.3, left: -0.7, turn: 1.3 },
    rect = { ...size, length: 0.55 }
  const actual = forward(inverse(cmd, rect), rect)
  expect(actual.forward).toBeCloseTo(cmd.forward)
  expect(actual.left).toBeCloseTo(cmd.left)
  expect(actual.turn).toBeCloseTo(cmd.turn)
})
it('saturates all wheels together', () => {
  const rates = wheelRates({ forward: 3, left: 1, turn: 1 }, size)
  expect(Math.max(...rates.map(Math.abs))).toBeCloseTo(MAX_SPEED / RADIUS)
  expect(forward(rates, size).left).toBeCloseTo(forward(rates, size).forward)
})
it('maps body to world at zero and after a quarter turn', () => {
  expect(worldVelocity(ahead, 0).y).toBe(1)
  expect(worldVelocity(ahead, Math.PI / 2).x).toBeCloseTo(-1)
  expect(worldVelocity({ ...ZERO, left: 1 }, Math.PI / 2).y).toBeCloseTo(-1)
})
it('respects start, pause, step, rate, interpolation and reset', () => {
  const sim = new Simulation(size, 'ideal')
  sim.setInput(ahead)
  sim.advance(1)
  expect(sim.state.tick).toBe(0)
  sim.speed = 2
  sim.start()
  sim.advance(DT * 0.75)
  expect(sim.state.tick).toBe(1)
  expect(sim.sample().pose.y).toBeCloseTo((DT * MAX_SPEED) / 2, 10)
  sim.pause()
  sim.advance(1)
  expect(sim.sample().pose.y).toBeCloseTo(DT * MAX_SPEED, 10)
  expect(sim.step().tick).toBe(2)
  expect(sim.running).toBe(false)
  sim.reset()
  expect(sim.state).toEqual(new Simulation().state)
  expect(sim.speed).toBe(2)
  expect(sim.step().pose.y).toBe(0)
})
it('ignores timer partitioning and reproduces tick-indexed commands', () => {
  function run(parts: number) {
    const sim = new Simulation()
    sim.start()
    for (const left of [-1, 0, 1]) {
      sim.setInput({ forward: 0.4, left, turn: 0.3 })
      for (let i = 0; i < parts; i++) sim.advance(1 / parts)
    }
    expect(sim.state.tick).toBe(3 * HZ)
    return sim.state
  }
  expect(run(1)).toEqual(run(37))
  expect(run(144)).toEqual(run(144))
})
it('keeps each corner inside through translation, rotation and resize', () => {
  const sim = new Simulation({ ...size, width: 0.3 })
  sim.setInput(ahead)
  sim.start()
  sim.advance(2)
  expect(sim.state.velocity.y).toBe(0)
  sim.resize({ ...size, length: 0.59 })
  sim.setInput({ forward: 1, left: 0.7, turn: 0.7 })
  sim.advance(5, ({ pose: { x, y, heading: h } }) => {
    const c = Math.cos(h),
      s = Math.sin(h)
    for (const u of [-size.width / 2, size.width / 2])
      for (const v of [-0.295, 0.295]) {
        expect(Math.abs(x + u * c - v * s)).toBeLessThanOrEqual(FIELD / 2 + 1e-12)
        expect(Math.abs(y + u * s + v * c)).toBeLessThanOrEqual(FIELD / 2 + 1e-12)
      }
  })
})
it('rejects non-finite input and invalid dimensions without corrupting state', () => {
  const sim = new Simulation()
  expect(() => sim.setInput({ ...ZERO, left: NaN })).toThrow()
  expect(() => sim.resize({ ...size, width: 2 })).toThrow()
  expect(sim.size).toEqual(starter)
})

it('advances wheel phase in radians, then turns forward travel into negative X', () => {
  const sim = new Simulation(size, 'ideal')
  sim.start()
  sim.setInput({ ...ZERO, turn: 1 })
  sim.advance(0.5)
  expect(sim.state.pose.heading).toBeCloseTo(Math.PI / 2, 10)
  const angle = sim.state.angles[0]
  sim.setInput(ahead)
  sim.advance(0.5)
  expect(sim.state.angles[0] - angle).toBeCloseTo((0.5 * MAX_SPEED) / RADIUS, 10)
  expect(sim.state.pose.x).toBeCloseTo(-0.5 * MAX_SPEED, 10)
  expect(sim.state.pose.y).toBeCloseTo(0, 10)
})
