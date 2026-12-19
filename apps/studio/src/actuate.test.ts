import { beforeAll, it, expect, afterEach } from 'vitest'
import {
  Capture,
  definition,
  defaults,
  parseRun,
  setup,
  Simulation,
  starter,
  validatePhysics,
  type Vector,
} from '@twin/core'
import { initialize, RapierBackend } from '@twin/physics'
import { biobuzz } from './courses.ts'
import { driveDaisy, readDaisy, activeLinks, daisyFeed, daisySolids, envelope } from './daisy.ts'
import { flowers } from './biobuzz.ts'
import { competition } from './competition.ts'
beforeAll(initialize)
function required<T>(value: T | undefined): T {
  if (value === undefined) throw Error('Missing fixture body')
  return value
}
const config = { ...starter, ...envelope }
const p = {
  ...defaults(config),
  center: [0, 0, 0.175] as Vector,
  links: activeLinks(),
  colliders: daisySolids(),
  rollers: daisyFeed(),
  objects: [],
}
const live: Simulation[] = []
afterEach(() => {
  for (const s of live.splice(0)) s.dispose()
})
function bench(count = 1, x = 0, wall = false, flowerDistance = 0) {
  const env = setup(structuredClone(biobuzz), config)
  env.scenario.pose = { x: 1.1, y: -0.45, heading: 0 }
  const balls = env.field.entities.filter((v) => v.id.startsWith('garden-')).slice(0, count)
  for (const [i, b] of balls.entries())
    env.scenario.moves.push({ id: b.id, x: 1.1 + x, y: -0.45 + 0.199 + i * 0.084 })
  if (wall) {
    const wall = env.field.entities.find((v) => v.id === 'pivot')
    if (!wall) throw Error()
    env.field.entities.push({
      ...wall,
      id: 'stop',
      size: [0.035, 0.004, 0.065],
      position: [1.1, -0.45 + 0.156, 0.0325],
    })
  }
  if (flowerDistance) {
    const c = flowers()[0]
    if (!c) throw Error()
    env.scenario.pose = { x: c.x - flowerDistance, y: c.y - 0.365, heading: -Math.PI / 2 }
    env.scenario.pieces = 'loose'
  }
  const api = new RapierBackend(p, undefined, env),
    sim = new Simulation(config, api)
  live.push(sim)
  function tick(n: number, forward = 0, left = 0, turn = 0) {
    for (let i = 0; i < n; i++) {
      sim.setInput({ forward, left, turn })
      sim.step()
    }
  }
  function state() {
    const f = sim.state.physics
    if (!f?.rollers || !f.inventory) throw Error()
    return { f, r: f.rollers, h: f.inventory }
  }
  function load() {
    sim.setActuator('intake', 1)
    sim.setActuator('transfer', 0.7)
  }
  return { api, sim, tick, state, load, env, ids: balls.map((v) => v.id) }
}
it('rejects conflicting IDs, broken joint references and nonphysical calibration', () => {
  for (const change of [
    { intake: 'missing' },
    { stageRatio: 0 },
    { efficiency: 2 },
    { inertia: NaN },
    { pitch: 0.01 },
  ]) {
    expect(() => validatePhysics({ ...p, rollers: { ...p.rollers, ...change } })).toThrow()
  }
  expect(() =>
    validatePhysics({ ...p, links: [...p.links, { ...required(activeLinks()[0]), id: 'gate' }] }),
  ).toThrow()
})
it('ramps a geared intake, reads independent yaw and shaft counts and resets every actuator', () => {
  const { sim, state, tick, load } = bench(0)
  const initial = sim.state
  load()
  sim.setActuator('flywheel', 1)
  sim.setActuator('slide', 1)
  sim.setActuator('hood', 2)
  sim.setActuator('gate', 1)
  tick(1)
  expect(state().r.wheel.rate).toBeGreaterThan(0)
  expect(state().r.wheel.rate).toBeLessThan(15)
  expect(state().f.joints[1]?.velocity).toBeGreaterThan(-30)
  tick(16)
  expect(state().r.gate).toBeLessThan(1)
  tick(1)
  expect(state().r.gate).toBeCloseTo(1, 9)
  tick(180)
  const { r, f, h } = state()
  expect(h.launched).toBe(0)
  expect(r.yawTicks).toBeCloseTo(0, 1)
  expect(f.joints[1]?.velocity).toBeCloseTo((-1620 * 1.25 * Math.PI) / 30, 3)
  expect(r.transfer.ticks).toBeGreaterThan(1000)
  expect(r.wheel.ticksPerSecond).toBeCloseTo(3070.67, -2)
  expect(r.hood).toBeCloseTo(Math.PI / 6)
  expect(r.slide).toBeCloseTo((700 * Math.PI) / 180)
  expect(r.analogTurns).toBeCloseTo(20 / 360)
  sim.setActuator('intake', 0)
  sim.setActuator('flywheel', 0)
  sim.setActuator('turret', 1)
  tick(120)
  expect(state().r.wheel.rate).toBeLessThan(r.wheel.rate)
  expect(state().r.wheel.rate).toBeGreaterThan(200)
  expect(Math.abs(state().f.joints[1]?.velocity ?? 1)).toBeLessThan(0.01)
  expect(state().r.yawTicks).toBeCloseTo(
    (p.rollers.yawCounts * (required(activeLinks()[0]).max - Math.PI / 2)) / (2 * Math.PI),
    0,
  )
  sim.setActuator('turret', 0)
  tick(30)
  expect(state().r.yawTicks).toBeLessThan(9000)
  expect(state().r.yawTicks).toBeGreaterThan(0)
  tick(100)
  expect(state().r.yawTicks).toBeLessThan(-13000)
  sim.reset()
  expect(sim.state).toEqual(initial)
})
it('requires actual rubber contact, power and an unobstructed inlet', () => {
  for (const [x, wall, power] of [
    [0, false, 0],
    [0.045, false, 1],
    [0, true, 1],
  ] as const) {
    const { sim, state, tick } = bench(1, x, wall)
    sim.setActuator('intake', power)
    tick(50)
    expect(state().h.collected).toBe(0)
    if (wall) expect(state().r.jam).toBe(true)
  }
})
it('blocks at an idle flywheel and purges through the intake with the same body', () => {
  const { sim, api, state, load, tick, ids } = bench()
  load()
  sim.setActuator('gate', 1)
  tick(120)
  expect(state().h.held[0]?.phase).toBe('blocked')
  expect(state().h.launched).toBe(0)
  sim.setActuator('intake', -1)
  sim.setActuator('transfer', -1)
  tick(75)
  expect(state().h.placed).toBe(1)
  expect(state().h.held).toHaveLength(0)
  expect(api.inspect(required(ids[0]))?.velocity[1]).toBeGreaterThan(0)
})
it('loads in motion, stops at four, holds during turns, fires in order and recovers', () => {
  const { sim, api, tick, state, load, ids, env } = bench(5)
  sim.setRules(competition(env, config, false))
  const before = state().f.bodies.map((b) => b.id)
  load()
  sim.setActuator('speed', 0.66)
  tick(190, 0.125)
  tick(60)
  expect(state().h.held.map((v) => v.id)).toEqual(ids.slice(0, 4))
  expect(state().h.collected).toBe(4)
  expect(state().r.detected).toBe(true)
  sim.setActuator('intake', 0)
  tick(40, -0.1, 0, 0.3)
  const { h } = state()
  expect(h.held).toHaveLength(4)
  expect(sim.state.pose.heading).toBeGreaterThan(0.1)
  const doc = { ...definition('fixture', config), physics: p }
  const clip = new Capture(doc, api.version, sim.state, undefined, env)
  sim.setActuator('gate', 1)
  const exits = []
  for (let i = 0; i < 100; i++) {
    const prior = state().r.wheel.rate
    tick(1, 0, 0.06, 0.1)
    const { h, r, f } = state()
    expect(h.held.length + h.launched).toBe(4)
    expect(f.bodies.map((b) => b.id)).toEqual(before)
    const centers = h.held.map((b) => required(api.inspect(b.id)).position)
    for (const [i, a] of centers.entries()) {
      const b = centers[i + 1]
      if (b)
        expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])).toBeGreaterThanOrEqual(
          p.rollers.diameter,
        )
    }
    for (const e of h.changes)
      if (e.action === 'launch') {
        expect(i).toBeGreaterThan(17)
        exits.push(e.id)
        expect(r.wheel.rate).toBeLessThan(prior - 5)
        expect(api.inspect(e.id)?.velocity[2]).toBeGreaterThan(4)
        expect(Math.hypot(...required(api.inspect(e.id)).angularVelocity)).toBeGreaterThan(50)
      }
    clip.append(sim.state)
  }
  expect(exits).toEqual(ids.slice(0, 4))
  expect(state().r.detected).toBe(false)
  expect(state().r.wheel.rate).toBeGreaterThan(320)
  expect(sim.state.practice?.total).toBe(0)
  expect(parseRun(JSON.stringify(clip.run)).frames.at(-1)?.physics?.rollers).toEqual(state().r)
})
it('launch follows wheel speed, solved bearing and hood, then gravity and drag', () => {
  function shot(speed: number, turn: number, hood: number) {
    const { sim, api, tick, state, load, ids } = bench()
    load()
    sim.setActuator('speed', speed)
    sim.setActuator('turret', turn)
    sim.setActuator('hood', hood)
    tick(145)
    sim.setActuator('gate', 1)
    for (let i = 0; i < 65 && !state().h.launched; i++) tick(1)
    expect(state().h.launched).toBe(1)
    const v = required(api.inspect(required(ids[0]))).velocity
    tick(5)
    expect(required(api.inspect(required(ids[0]))).velocity[2]).toBeLessThan(v[2] - 0.35)
    return v
  }
  const v = shot(0.5, 0.5, 0)
  expect(v[0]).toBeGreaterThan(1)
  expect(Math.abs(v[1])).toBeLessThan(0.02)
  expect(Math.atan2(v[2], v[0])).toBeCloseTo(p.rollers.elevation, 1)
  expect(Math.hypot(...shot(0.8, 0.5, 0))).toBeGreaterThan(1.5 * Math.hypot(...v))
  const left = shot(0.5, 0.5 + Math.PI / (4 * (required(activeLinks()[0]).max - Math.PI / 2)), 0.5)
  expect(left[1]).toBeGreaterThan(1)
  expect(left[2]).toBeLessThan(v[2])
})
it.each([0.345, 0.38])('checks physical bottom-window extraction at %i m', (d) => {
  const { api, sim, tick, state } = bench(0, 0, false, d)
  const id = 'pollen-red-side-1'
  const start = required(api.inspect(id)).position
  sim.setActuator('descorer', 0)
  tick(65)
  expect(state().f.joints[2]?.position).toBeCloseTo(0, 2)
  let contact = false
  for (let i = 65; i < 280; i++) {
    tick(1, 0, 0.32)
    contact ||= state().f.collisions.some(
      ({ a, b, started }) => started && [a, b].includes('descorer') && [a, b].includes(id),
    )
  }
  expect(contact).toBe(d < 0.35)
  const delta = required(api.inspect(id)).position[1] - start[1]
  if (contact) expect(delta).toBeGreaterThan(0.15)
  else expect(Math.abs(delta)).toBeLessThan(0.002)
  expect(state().h.collected).toBe(0)
})
it('accepts coherent logical frames and separates servo targets, travel and shared encoder feedback', () => {
  const { sim, tick, state } = bench(0)
  const frame = {
    intake_motor: 1,
    transfer_motor_1: 0.7,
    transfer_motor_2: 0.7,
    turret_motor: 0.6,
    turret_servo_1: 0.5,
    turret_servo_2: 0.5,
    turret_pitch: 0.5 + 42 / 355,
    gate_servo: 0.5 - 100 / 355,
    depollinator: 30 / 355,
    slide_servo: 1,
  }
  expect(() => driveDaisy(sim, { ...frame, transfer_motor_2: 0.6 })).toThrow()
  expect(() => driveDaisy(sim, { ...frame, turret_servo_1: 0.3 })).toThrow()
  expect(sim.actuatorCommand('intake')).toBeUndefined()
  driveDaisy(sim, frame)
  tick(9)
  const sensors = readDaisy(sim.state)
  expect(sensors.positions.gate_servo).toBeCloseTo(0.5 - 50 / 355, 5)
  expect(sensors.intake_motor.ticks).toBeCloseTo(0, 1)
  expect(sensors.slide_encoder).toBeGreaterThan(2.5)
  driveDaisy(sim, { ...frame, turret_servo_1: 0.3, turret_servo_2: 0.3, intake_motor: 0 })
  tick(120)
  expect(readDaisy(sim.state).positions.turret_servo_2).toBeCloseTo(0.3, 4)
  expect(readDaisy(sim.state).intake_motor.ticks).toBeGreaterThan(5000)
  sim.neutralizeDrive()
  tick(1)
  expect(state().r.wheel.power).toBe(0)
  expect(state().r.commands.transfer).toBe(0)
})
it('repeats held motion on identical ticks after reset, partitioning and pause', () => {
  const { sim, state, load } = bench()
  const trial = (hz: number) => {
    sim.reset()
    load()
    sim.start()
    for (let i = 0; i < hz; i++) sim.advance(1 / hz)
    sim.pause()
    sim.advance(1)
    expect(state().h.held).toHaveLength(1)
    return sim.state
  }
  expect(trial(30)).toEqual(trial(144))
})

it('keeps a deployed bar behind a solid obstruction', () => {
  const { sim, env } = bench(0)
  sim.dispose()
  const block = required(env.field.entities.find((v) => v.id === 'pivot'))
  env.field.entities.push({
    ...block,
    id: 'barrier',
    size: [0.45, 0.02, 0.4],
    position: [1.1, -0.45 + 0.27, 0.2],
  })
  const api = new RapierBackend(p, undefined, env)
  const robot = new Simulation(config, api)
  live.push(robot)
  robot.setActuator('descorer', 0)
  let hit = false
  for (let i = 0; i < 100; i++) {
    robot.setInput({ forward: 0.25, left: 0, turn: 0 })
    robot.step()
    hit ||= !!robot.state.physics?.collisions.some(
      (v) => [v.a, v.b].includes('barrier') && [v.a, v.b].includes('descorer'),
    )
    expect(required(api.inspect('descorer')).position[1]).toBeLessThan(-0.45 + 0.26)
  }
  expect(hit).toBe(true)
  expect(robot.state.physics?.joints[2]?.position).toBeGreaterThan(0.5)
})
