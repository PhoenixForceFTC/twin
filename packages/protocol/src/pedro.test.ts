import { expect, it } from 'vitest'
import {
  Simulation,
  angle,
  opposite,
  robotVelocity,
  worldVelocity,
  starter,
  definition,
} from '@twin/core'
import { fromFTC, fromPedro, toFTC, toPedro, reference, localizer, pedro } from './pedro.ts'

const zero = { x: 0, y: 0, heading: 0 }
it('maps the center, nominal corners, red wall and audience in independent units', () => {
  expect(toPedro(zero)).toEqual({ x: 72, y: 72, heading: -Math.PI / 2 })
  const red = { x: 1.8288, y: 0, heading: Math.PI / 2 }
  expect(toFTC(red)).toEqual({ x: 0, y: -1.8288, heading: Math.PI / 2 })
  expect(toPedro(red)).toEqual({ x: 0, y: 72, heading: 0 })
  expect(toPedro({ x: -1.8288, y: 1.8288, heading: Math.PI })).toEqual({
    x: 144,
    y: 0,
    heading: Math.PI / 2,
  })
  expect(toPedro({ x: 0.0254, y: -0.0508, heading: 0 })).toMatchObject({ x: 71, y: 74 })
  expect(toPedro({ ...red, x: 3.59024 / 2 }).x).toBeCloseTo(1.32598, 4)
  expect(fromPedro({ x: 72, y: 96, heading: 0 })).toMatchObject({ heading: Math.PI / 2 })
})
it('normalizes the angular seam while preserving the forward vector and positive CCW yaw', () => {
  for (const heading of [0, Math.PI / 2, -Math.PI / 2, Math.PI, -Math.PI, 14 * Math.PI + 0.1]) {
    const p = { x: 0.612, y: -1.111, heading }
    for (const q of [fromFTC(toFTC(p)), fromPedro(toPedro(p))]) {
      expect(q.x).toBeCloseTo(p.x, 12)
      expect(q.y).toBeCloseTo(p.y, 12)
      expect(Math.abs(q.heading)).toBeLessThanOrEqual(Math.PI)
      expect(angle(q.heading - heading)).toBeCloseTo(0, 12)
    }
    const v = worldVelocity({ forward: 1, left: 0, turn: 0 }, heading)
    expect(-v.x).toBeCloseTo(Math.cos(toPedro(p).heading), 12)
    expect(-v.y).toBeCloseTo(Math.sin(toPedro(p).heading), 12)
    expect(robotVelocity(v.x, v.y, heading).forward).toBeCloseTo(1, 12)
  }
  expect(robotVelocity(-1, 0, 0).left).toBe(1)
})
it('rotates all poses and control points for an explicitly opposite starting side', () => {
  const original = reference('labs.PedroCurve', zero)
  if (!original) throw Error()
  const other = opposite(original)
  expect(other.segments[0]?.end.x).toBeCloseTo(0.77)
  expect(other.segments[0]?.controls[0]?.y).toBeCloseTo(-0.64)
  expect(other.segments[0]?.end.heading).toBeCloseTo(-Math.PI / 2)
  expect(opposite(other).segments[0]?.end.heading).toBeCloseTo(Math.PI / 2)
  expect(reference('other.DynamicJava', zero)).toBeUndefined()
})
it('uses only rounded encoders and relative IMU in sensor mode, even when truth disagrees', () => {
  const s = new Simulation().state
  const device = localizer('encoders', zero, starter, s)
  const truth = localizer('ideal', zero, starter, s)
  const state = { ...s, pose: { x: -1, y: -1, heading: 1 }, velocity: { x: 2, y: 1, turn: 1 } }
  expect(truth.read(state).pose).toEqual(state.pose)
  expect(device.read(state).pose).toEqual(zero)
  const first = device.read({ ...state, encoders: [280.1, 280.2, 279.9, 279.8] })
  expect(first.pose.y).toBeCloseTo(0.1 * Math.PI, 12)
  expect(first.velocity.y).toBeCloseTo(12 * Math.PI, 10)
  const second = device.read({ ...state, imu: Math.PI / 2, encoders: [280, 280, 280, 280] })
  expect(second.pose.heading).toBeCloseTo(Math.PI / 2)
  expect(second.pose.x).toBe(0)
  expect(
    device.read({ ...state, imu: Math.PI / 2, encoders: [560, 560, 560, 560] }).pose.x,
  ).toBeCloseTo(-0.1 * Math.PI)
})
it('resets navigation and takes the surveyed start independently of the imported plan', () => {
  const sim = new Simulation(starter, 'kinematic')
  const plan = reference('labs.PedroCurve', { x: 1, y: 0, heading: 0 })
  if (!plan) throw Error()
  const nav = () => pedro(sim, definition('starter'), plan, 'encoders')
  const first = nav()
  const init = first.snapshot(true)
  expect(first.trace.samples[0]?.estimate).toEqual(zero)
  for (let i = 0; i < 30; i++) {
    sim.setPowers([1, 1, 1, 1])
    first.observe(sim.step())
  }
  expect(first.trace.samples.at(-1)?.estimate.y).toBeGreaterThan(0.05)
  expect(() => nav()).toThrow(/Reset/)
  sim.reset()
  expect(nav().snapshot(true)).toEqual(init)
  expect(nav().trace.samples).toHaveLength(1)
})
