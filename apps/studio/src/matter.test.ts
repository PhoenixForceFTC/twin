import { beforeAll, expect, it } from 'vitest'
import {
  axisRotation,
  defaults,
  HZ,
  setup,
  Simulation,
  starter,
  type Practice,
  type Vector,
  type BodyState,
  type Alliance,
} from '@twin/core'
import { initialize, RapierBackend } from '@twin/physics'
import { biobuzz } from './courses.ts'
import { competition, teleopEnd, teleopStart } from './competition.ts'
import { flowers, hive, season, toWorld, mouth } from './biobuzz.ts'
import { inFlower } from './fieldScoring.ts'

beforeAll(initialize)
const h = season.hive,
  f = season.flower
const row = (alliance: Alliance) =>
  setup(
    structuredClone(biobuzz),
    starter,
    biobuzz.starts.find((s) => s.alliance === alliance),
  )
it('holds checklist heights, plate spacing and field scale on both sides', () => {
  for (const sign of [-1, 1]) {
    const r = hive(sign, '#ff0000')
    const lip = toWorld(r, [0, sign * mouth, h.floor.value])
    expect(Math.abs(lip[2] - 1.3589)).toBeLessThan(0.0127)
    const rail = toWorld(r, [
      0,
      -sign * h.tubeEnd.value,
      h.ballastHeight.value - h.tubeSide.value / 2,
    ])
    expect(Math.abs(rail[2] - 0.77724)).toBeLessThan(0.01)
    const zone = biobuzz.zones.find((z) => z.id === (sign > 0 ? 'red-garden' : 'blue-garden'))
    if (!zone) throw Error()
    expect(sign * zone.x - zone.width / 2).toBeCloseTo(1.20419, 5)
    expect(sign * zone.y - zone.length / 2).toBeCloseTo(1.7297665, 6)
    expect(r.pivot).toEqual([(sign * 25.5 * 0.0254) / 2, 0, 43.95 * 0.0254])
  }
  for (const cage of flowers()) {
    const top = biobuzz.entities.find((e) => e.id === `${cage.id}-top-1`)
    if (!top) throw Error()
    expect(top.position[2] + top.size[2] / 2).toBeCloseTo(0.5461, 7)
    expect(f.height.tolerance).toBeCloseTo(0.00635, 7)
    expect(top.position[0] - top.size[0] / 2 - cage.x).toBeCloseTo(0.0508, 7)
  }
})
it('gives identical field states at different display rates and preserves partial ticks through pause', () => {
  const env = row('blue')
  const backend = new RapierBackend(defaults(starter), undefined, env)
  const sim = new Simulation(starter, backend)
  const first = sim.state
  const frames = (fps: number) => {
    sim.reset()
    expect(sim.state).toEqual(first)
    sim.start()
    for (let i = 0; i < fps; i++) sim.advance(1 / fps)
    expect(sim.state.tick).toBe(120)
    return sim.state
  }
  const reference = frames(30)
  for (const fps of [60, 144]) expect(frames(fps)).toEqual(reference)
  sim.advance(0.5 / HZ)
  sim.pause()
  sim.advance(10)
  expect(sim.state).toEqual(reference)
  sim.start()
  sim.advance(0.5 / HZ)
  expect(sim.state.tick).toBe(121)
  sim.step()
  expect(sim.state.tick).toBe(122)
  expect(sim.running).toBe(false)
  expect(backend.inspect('hive-blue')?.hinge?.angle).toBeCloseTo(-Math.PI / 6, 3)
  expect(backend.inspect('nectar-blue-1')?.mass).toBeCloseTo(0.04127691, 7)
  sim.dispose()
})
it.each(['blue', 'red'] as const)(
  'loads the real %s field, releases the tipped load and leaves its neighbor stable',
  (alliance) => {
    const env = row(alliance),
      r = env.field.rockers?.find((r) => r.id === `hive-${alliance}`)
    if (!r) throw Error()
    const sign = Math.sign(r.initial)
    const rad = season.POLLEN.diameter.value / 2
    const balls = env.field.entities.filter((e) => e.id.startsWith('garden-'))
    env.field.entities = env.field.entities.filter(
      (e) => e.role === 'structure' || balls.includes(e),
    )
    for (const [i, e] of balls.entries()) {
      e.position = toWorld(r, [
        i === 7 ? 0.036 : (i - 3) * 0.0716,
        sign * (h.back.value + rad),
        h.floor.value + (i === 7 ? rad * (1 + Math.sqrt(3)) + 0.001 : rad),
      ])
    }
    const backend = new RapierBackend(undefined, undefined, env)
    const sim = new Simulation(starter, backend)
    const first = sim.state
    sim.start()
    sim.advance(5)
    for (const id of ['hive-red', 'hive-blue'])
      expect(backend.inspect(id)?.hinge?.angle).toBeCloseTo(-sign * r.limit, 3)
    for (const b of balls) expect(backend.inspect(b.id)?.position[2]).toBeLessThan(0.4)
    sim.reset()
    expect(sim.state).toEqual(first)
    sim.dispose()
  },
)
it('admits both sizes from above, retains NECTAR on the middle ring and rejects side escape', () => {
  // Drop one NECTAR followed by two POLLEN into each of the four cages.
  const env = row('red')
  const loose = env.field.entities.filter((e) => e.id.startsWith('garden-'))
  const nectar = env.field.entities.filter((e) => e.role === 'loaded').slice(0, 4)
  env.field.entities = env.field.entities.filter(
    (e) => e.role === 'structure' || nectar.includes(e) || loose.includes(e),
  )
  for (const [i, c] of flowers().entries()) {
    const stack = [nectar[i], loose[2 * i], loose[2 * i + 1]]
    for (const [j, e] of stack.entries()) {
      if (!e) throw Error()
      e.position = [c.x, c.y, 0.61 + 0.13 * j]
    }
  }
  const backend = new RapierBackend(undefined, undefined, env)
  const sim = new Simulation(starter, backend)
  for (let j = 0; j < 4 * HZ; j++) sim.step()
  for (const [i, c] of flowers().entries()) {
    for (const e of [nectar[i], loose[2 * i], loose[2 * i + 1]]) {
      if (!e) throw Error()
      const b = backend.inspect(e.id)
      if (!b) throw Error()
      expect(inFlower(b.position, c, e.size[0] / 2), `${e.id}:${b.position}`).toBe(true)
      expect(Math.hypot(b.position[0] - c.x, b.position[1] - c.y)).toBeLessThan(0.03)
      expect(b.position[2]).toBeLessThan(0.32)
    }
  }
  sim.dispose()
})
function body(id: string, position: Vector, angle = 0): BodyState {
  return {
    id,
    position,
    rotation: axisRotation([1, 0, 0], angle),
    velocity: [0, 0, 0],
    asleep: false,
  }
}
function match(alliance: Alliance) {
  const env = row(alliance)
  const rules = competition(env, starter, true)
  const sim = new Simulation(starter, new RapierBackend(undefined, undefined, env))
  const initial = sim.state
  sim.dispose()
  const r = env.field.rockers?.find((r) => r.id === `hive-${alliance}`)
  if (!r || !initial.physics) throw Error()
  const physics = initial.physics
  let previous: Practice | undefined
  function frame(
    tick: number,
    angle: number,
    balls: BodyState[],
    launch?: string,
    contact?: string,
    collider = 'hull',
  ) {
    previous = rules(
      {
        ...initial,
        tick,
        physics: {
          ...physics,
          bodies: [
            body('chassis', [0, 0, 0]),
            body(`hive-${alliance}`, r?.pivot ?? [0, 0, 0], angle),
            ...balls,
          ],
          collisions: contact ? [{ a: contact, b: collider, started: true }] : [],
          inventory: {
            collected: 0,
            placed: 0,
            held: [],
            launched: launch ? 1 : 0,
            changes: launch ? [{ id: launch, action: 'launch' }] : [],
          },
        },
      },
      previous,
    )
    return previous
  }
  return { frame, r }
}
it.each(['red', 'blue'] as const)(
  'requires %s launch and opposite damper contact, suppresses duplicates and flags interference',
  (alliance) => {
    for (const illegal of ['none', 'noLaunch', 'robot', 'noImpact']) {
      const { frame, r } = match(alliance),
        id = 'garden-red-1',
        side = Math.sign(r.initial)
      const at = (y: number) => [body(id, toWorld(r, [0, side * y, 0.07]))]
      frame(0, r.initial, at(mouth + 0.05))
      frame(1, r.initial, at(mouth + 0.02), illegal === 'noLaunch' ? undefined : id)
      frame(
        2,
        r.initial,
        at(mouth - 0.04),
        undefined,
        illegal === 'noImpact'
          ? undefined
          : r.parts.find((p) => p.id.endsWith(side > 0 ? 'near-floor' : 'far-floor'))?.id,
        illegal === 'robot' ? 'hull' : id,
      )
      expect(frame(3, -r.initial / 2, at(0.35)).total).toBe(0)
      expect(frame(4, r.initial, at(0.35)).total).toBe(0)
      const tip = frame(teleopStart - 1, -r.initial, at(0.35))
      expect(tip.events.some((e) => e.action === 'AUTO HIVE TIP')).toBe(true)
      expect(tip.total).toBe(illegal === 'none' ? 20 : 0)
      expect(tip.unresolved).toBe(illegal !== 'none')
      expect(frame(teleopStart, -r.initial, []).total).toBe(tip.total)
    }
  },
)
it('credits resting upward contents only and splits FLOWER ownership and bonus after top entry', () => {
  for (const alliance of ['red', 'blue'] as const) {
    const { frame, r } = match(alliance),
      c = flowers()[0]
    if (!c) throw Error()
    const make = (id: string, z: number) => body(id, [c.x, c.y, z])
    const positions = [body('garden-red-1', toWorld(r, [0, Math.sign(r.initial) * 0.31, 0.04]))]
    const lower = 'nectar-blue-1',
      upper = 'nectar-red-1'
    frame(0, r.initial, positions)
    frame(teleopEnd - 60, r.initial, [...positions, make(lower, 0.61), make(upper, 0.74)])
    frame(teleopEnd - 59, r.initial, [...positions, make(lower, 0.53), make(upper, 0.63)])
    const rest = [...positions, make(lower, 0.155), make(upper, 0.247)]
    let final: Practice | undefined
    for (let j = teleopEnd - 58; j <= teleopEnd; j++) final = frame(j, r.initial, rest)
    expect(final?.total).toBe(alliance === 'red' ? 6 : 7)
    expect(final?.unresolved).toBe(false)
    expect(inFlower([c.x, c.y, 0.58], c, 0.03556)).toBe(true)
    expect(inFlower([c.x + 0.08, c.y, 0.58], c, 0.03556)).toBe(false)
  }
})
it('flags an early top entry and withholds an unverified side entry', () => {
  const c = flowers()[0]
  if (!c) throw Error()
  for (const side of [false, true]) {
    const { frame, r } = match('red')
    const at = (x: number, z: number) => [body('nectar-red-1', [x, c.y, z])]
    frame(0, r.initial, side ? at(c.x + 0.12, 0.3) : at(c.x, 0.62))
    frame(1, r.initial, at(c.x, side ? 0.3 : 0.54))
    let result: Practice | undefined
    for (let j = teleopEnd - 40; j <= teleopEnd; j++) result = frame(j, r.initial, at(c.x, 0.2))
    expect(result?.unresolved).toBe(true)
    expect(result?.total).toBe(side ? 0 : 7)
  }
})
