import { it, expect, beforeAll, afterEach } from 'vitest'
import { DT, FIELD, Simulation, starter, defaults, validatePhysics, prop } from '@twin/core'
import { initialize, RapierBackend } from './index.ts'
beforeAll(initialize)
const sim = new Simulation()
afterEach(() => sim.dispose())
function scene(p = { ...defaults(starter), objects: [] as ReturnType<typeof prop>[] }) {
  const backend = new RapierBackend(p)
  sim.configure(starter, backend)
  return backend
}
function drive(seconds = 2, left = 0) {
  sim.setInput({ forward: 1, left, turn: 0 })
  sim.start()
  sim.advance(seconds)
  return sim.state
}
it('constrains wall penetration while shafts continue and clears contacts on reconstruction', () => {
  const b = scene()
  expect(b.mass).toBeCloseTo(12, 4)
  const records = sim.state
  const s = drive()
  expect(s.pose.y).toBeCloseTo((FIELD - starter.length) / 2, 2)
  expect(s.physics?.contacts.length).toBeGreaterThan(0)
  expect(Math.abs(s.velocity.y)).toBeLessThan(0.01)
  expect(s.encoders[0]).toBeGreaterThan(2200)
  sim.reset()
  expect(sim.state).toEqual(records)
  sim.dispose()
  sim.dispose()
  expect(() => b.step(s.velocity)).toThrow()
})
it('glances along the wall without crossing it', () => {
  scene()
  const s = drive(1.9, 0.6)
  expect(s.pose.y).toBeGreaterThan(1.45)
  expect(s.pose.y).toBeLessThan(1.61)
  expect(s.pose.x).toBeLessThan(-0.85)
  expect(s.velocity.y).toBeLessThan(0.3)
})
it('pushes a cube and measures collision transitions', () => {
  scene(defaults(starter))
  const log: string[] = []
  sim.setInput({ left: 0, turn: 0, forward: 1 })
  sim.start()
  sim.advance(0.77, (s) => {
    for (const e of s.physics?.collisions ?? [])
      if (e.started) log.push([e.a, e.b].sort().join('/'))
  })
  expect(log).toContain('cube/hull')
  expect(sim.state.physics?.bodies.find((b) => b.id === 'cube')?.position[1]).toBeGreaterThan(1)
})
it('moves a sphere and settles after release', () => {
  scene({ ...defaults(starter), objects: [prop('ball', 'sphere', 0, 0.6)] })
  const s = drive(0.6)
  expect(s.physics?.bodies[1]?.velocity[1]).toBeGreaterThan(0.3)
  sim.setInput({ forward: 0, left: 0, turn: 0 })
  sim.advance(8)
  const ball = sim.state.physics?.bodies[1]
  expect(ball?.position[1]).toBeGreaterThan(0.9)
  expect(Math.hypot(...(ball?.velocity ?? []))).toBeLessThan(0.03)
})
it('bounds force and torque and uses exactly one physical step', () => {
  const p = { ...defaults(starter), force: 1, torque: 0.01, linearDamping: 0 }
  scene(p)
  sim.setInput({ forward: 1, left: 1, turn: 1 })
  const s = sim.step()
  expect(Math.hypot(...(s.physics?.force ?? []))).toBeCloseTo(1, 5)
  expect(s.physics?.torque).toBeCloseTo(0.01, 6)
  expect(Math.hypot(s.velocity.x, s.velocity.y)).toBeCloseTo(DT / starter.mass, 5)
  expect(s.tick).toBe(1)
})
it('rejects invalid compounds and keeps chassis mass independent of part count', () => {
  const p = defaults(starter)
  const first = p.colliders[0]
  if (!first) throw Error()
  for (const shape of ['capsule', 'cylinder', 'sphere'] as const)
    p.colliders.push({ ...first, id: shape, size: [0.05, 0.05, 0.2], shape, sensor: true })
  expect(scene(p).mass).toBeCloseTo(starter.mass)
  first.sensor = true
  expect(() => validatePhysics(p)).toThrow(/solid/)
})

import { mechanism } from '@twin/core'
it('measures range against a known face, excludes itself and reports misses explicitly', () => {
  const p = defaults(starter)
  p.objects = [prop('obstacle', 'box', 0, 1, true)]
  p.probes = [
    {
      id: 'beam',
      name: 'beam',
      kind: 'distance',
      position: [0, 0.2, 0.08],
      direction: [0, 1, 0],
      range: 2,
      collider: '',
    },
  ]
  scene(p)
  expect(sim.hardware.sensors[0]?.value).toBeCloseTo(1 - 0.08 - 0.2, 5)
  sim.step()
  expect(sim.hardware.sensors[0]?.value).toBeCloseTo(0.72, 5)
  scene({ ...p, probes: p.probes.map((s) => ({ ...s, range: 0.5 })) })
  expect(sim.hardware.sensors[0]?.value).toBeNull()
})
it('reads sensor-only contact without adding solid mass', () => {
  const p = defaults(starter),
    h = p.colliders[0]
  if (!h) throw Error()
  p.colliders.push({
    ...h,
    id: 'pad',
    position: [0, 0.29, 0.08],
    size: [0.2, 0.1, 0.1],
    sensor: true,
  })
  p.probes = [
    {
      id: 'switch',
      name: 'switch',
      kind: 'touch',
      collider: 'pad',
      direction: [0, 1, 0],
      position: [0, 0, 0],
      range: 1,
    },
  ]
  expect(scene(p).mass).toBeCloseTo(12)
  expect(sim.hardware.sensors[0]?.value).toBe(0)
  let hit = false
  sim.setInput({ forward: 1, left: 0, turn: 0 })
  sim.start()
  sim.advance(0.7, () => {
    hit ||= !!sim.hardware.sensors[0]?.value
  })
  expect(hit).toBe(true)
  sim.reset()
  expect(sim.hardware.sensors[0]?.value).toBe(0)
})
it('limits a servo arm, drives a physical slide into a cube and resets joint commands', () => {
  const p = defaults(starter)
  p.links = [mechanism('arm'), mechanism('slide')]
  p.objects = [prop('sample', 'box', 0.13, 0.47)]
  scene(p)
  const start = sim.state
  sim.setActuator('arm', 2)
  sim.setActuator('slide', 1)
  sim.start()
  sim.advance(1.6)
  expect(sim.hardware.joints[0]?.position).toBeCloseTo(1.45, 2)
  expect(sim.hardware.joints[1]?.position).toBeCloseTo(0.31, 3)
  expect(sim.hardware.joints[1]?.encoder).toBeCloseTo((0.31 * 100 * 28) / (2 * Math.PI), 1)
  expect(sim.state.physics?.bodies[1]?.position[1]).toBeGreaterThan(0.56)
  sim.reset()
  expect(sim.state).toEqual(start)
  sim.step()
  expect(sim.hardware.joints[1]?.command).toBe(0)
})
it('supports continuous rotation, fixed links and a nonzero initial pose', () => {
  const p = defaults(starter)
  p.links = [mechanism('roller'), mechanism('fixed'), { ...mechanism('arm'), initial: 0.5 }]
  scene(p)
  expect(sim.hardware.joints[2]?.position).toBeCloseTo(0.5, 4)
  sim.setActuator('roller', 1)
  sim.start()
  sim.advance(1)
  expect(sim.hardware.joints[0]?.position).toBeGreaterThan(14)
  expect(sim.hardware.joints[1]?.position).toBe(0)
})

it('checks rotated collider extents against the floor, perimeter and wall height', () => {
  const p = defaults(starter)
  const c = p.colliders[0]
  if (!c) throw Error()
  c.position = [0, 0, 0.24]
  expect(() => validatePhysics(p)).toThrow(/wall height/)
  c.rotation = [Math.PI / 2, 0, 0]
  expect(() => validatePhysics(p)).not.toThrow()
  const obstacle = prop('stop', 'box', 1.7, 0, true)
  p.objects = [obstacle]
  expect(() => validatePhysics(p)).toThrow(/on the field/)
  obstacle.rotation = [0, 0, Math.PI / 2]
  expect(() => validatePhysics(p)).not.toThrow()
  obstacle.position[2] = 0.01
  expect(() => validatePhysics(p)).toThrow(/on the field/)
})

it('handles reversed DC power, zero-power braking and coasting independently of pose', () => {
  function rate(brake: boolean) {
    const p = defaults(starter)
    p.links = [{ ...mechanism('roller'), direction: -1, brake }, mechanism('fixed')]
    const sim = new Simulation(starter, new RapierBackend(p))
    expect(sim.mode).toBe('dynamic')
    expect(() => sim.setActuator('fixed', 1)).toThrow()
    sim.setActuator('roller', 1)
    sim.start()
    sim.advance(0.3)
    expect(sim.hardware.joints[0]?.shaftRate).toBeLessThan(-15)
    expect(sim.hardware.joints[0]?.encoder).toBeLessThan(0)
    sim.setActuator('roller', 0)
    sim.advance(0.1)
    const rate = sim.hardware.joints[0]?.shaftRate ?? Number.NaN
    sim.dispose()
    return rate
  }
  expect(Math.abs(rate(true))).toBeLessThan(0.1)
  expect(rate(false)).toBeLessThan(-12)
})
