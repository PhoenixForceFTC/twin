import { beforeAll, expect, it } from 'vitest'
import {
  Simulation,
  Capture,
  HZ,
  DT,
  parseField,
  parseRun,
  markers,
  setup,
  placed,
  starter,
  validatePhysics,
  mechanism,
  type Transport,
  type State,
  type Practice,
} from '@twin/core'
import { initialize, RapierBackend } from '@twin/physics'
import { competition, autoEnd, teleopEnd, teleopStart, intersectsGarden } from './competition'
import { relay, driveRelay, trial } from './relay'
import { biobuzz } from './courses'

beforeAll(initialize)
const id = 'garden-red-4'
function piece(state: State, key = id) {
  const b = state.physics?.bodies.find((e) => e.id === key)
  if (!b) throw Error('Missing piece')
  return b
}
function rig(env = trial(), changes: Partial<Transport> = {}, timed = false, motor = false) {
  const doc = relay()
  const p = doc.physics
  if (!p?.transport) throw Error()
  Object.assign(p.transport, changes)
  if (motor) p.links[0] = { ...mechanism('roller', 'collector'), anchor: [0, 0, 0.2] }
  const sim = new Simulation(doc.config, new RapierBackend(p, undefined, env))
  sim.setRules(competition(env, doc.config, timed))
  return { sim, doc }
}
function mouth() {
  const env = trial()
  env.scenario.moves = [{ id, x: 1.34, y: -0.36 }]
  return env
}
function ticks(sim: Simulation, n: number) {
  for (let i = 0; i < n; i++) sim.step()
  return sim.state.physics?.inventory
}
it('assigns listed sizes and masses and moves a single reserve NECTAR to the field', () => {
  const env = mouth()
  const key = 'tray-blue-1'
  env.scenario.moves = [{ id: key, x: 1.34, y: -0.36 }]
  const all = placed(env, starter)
  expect(all.filter((e) => e.id === key)).toHaveLength(1)
  const nectar = all.find((e) => e.id === key)
  expect(nectar?.piece).toEqual({ kind: 'NECTAR', alliance: 'blue' })
  expect(nectar?.mass).toBeCloseTo(0.041277, 5)
  expect(nectar?.size[0]).toBeCloseTo(0.09144)
  const pollen = all.find((e) => e.id === id)
  expect(pollen?.mass).toBeCloseTo(0.024948, 5)
  expect(pollen?.size[0]).toBeCloseTo(0.07112)
  const { sim } = rig(env)
  sim.setActuator('collector', 1)
  expect(ticks(sim, 55)?.held[0]).toMatchObject({ id: key, phase: 'stored' })
  sim.dispose()
  const clone = structuredClone(biobuzz)
  const e = clone.entities.find((e) => e.piece)
  if (!e) throw Error()
  e.piece = { kind: '../external', alliance: null }
  expect(() => parseField(JSON.stringify(clone))).toThrow()
})
it('requires the correct joint, signed threshold, uninterrupted dwell and available space', () => {
  const env = mouth()
  env.scenario.moves.push({ id: 'garden-red-3', x: 1.25, y: -0.36 })
  const { sim } = rig(
    env,
    { capacity: 1, intake: { joint: 'collector', threshold: 0.5, direction: -1 } },
    false,
    true,
  )
  sim.setActuator('collector', 1)
  expect(ticks(sim, 15)?.collected).toBe(0)
  sim.setActuator('collector', -0.7)
  expect(ticks(sim, 5)?.collected).toBe(0)
  sim.setActuator('collector', -0.49)
  expect(ticks(sim, 1)?.candidate).toBeUndefined()
  sim.setActuator('collector', -0.5)
  expect(ticks(sim, 5)?.collected).toBe(0)
  expect(ticks(sim, 1)?.held[0]?.phase).toBe('transfer')
  expect(ticks(sim, 65)?.collected).toBe(1)
  sim.dispose()
})
it('honors rotated capture boxes, retains FIFO ownership during interrupted feeds and places without thrust', () => {
  const env = mouth()
  env.scenario.moves.push({ id: 'garden-red-3', x: 1.25, y: -0.36 })
  const { sim } = rig(env, { mode: 'place', yaw: Math.PI / 2, size: [0.05, 0.21, 0.11] })
  sim.setActuator('collector', 1)
  const inv = ticks(sim, 65)
  expect(inv?.held.map((h) => h.id)).toEqual(['garden-red-3', id])
  sim.setActuator('collector', 0)
  sim.setActuator('feeder', 1)
  ticks(sim, 18)
  sim.setActuator('feeder', 0)
  const before = piece(sim.state, 'garden-red-3').position
  expect(ticks(sim, 42)?.held[0]?.phase).toBe('feeding')
  expect(piece(sim.state, 'garden-red-3').position).toEqual(before)
  sim.setActuator('feeder', 1)
  const after = ticks(sim, 13)
  expect(after?.held.map((h) => h.id)).toEqual([id])
  expect(after?.placed).toBe(1)
  expect(after?.launched).toBe(0)
  expect(piece(sim.state, 'garden-red-3').velocity[2]).toBeLessThan(0)
  sim.dispose()
})
it('holds at an obstructed outlet and rejects unsafe mechanism parameters', () => {
  const { sim, doc } = rig(mouth(), { origin: [0, 0, 0.1] })
  sim.setActuator('collector', 1)
  sim.setActuator('feeder', 1)
  expect(ticks(sim, 135)?.held[0]?.phase).toBe('blocked')
  expect(sim.state.physics?.inventory?.launched).toBe(0)
  sim.dispose()
  const p = doc.physics
  if (!p?.transport) throw Error()
  for (const bad of [
    { capacity: 9 },
    { speed: -1 },
    { intake: { joint: 'invalid' } },
    { dwell: NaN },
    { version: 3 },
    { size: [1, 1, 1] },
  ]) {
    expect(() =>
      validatePhysics({ ...p, transport: { ...p.transport, ...bad } as Transport }),
    ).toThrow()
  }
})
it('matches the short analytic flight arc and hits a thin barrier at high speed', () => {
  for (const fast of [false, true]) {
    const env = trial()
    const { sim } = rig(env, fast ? { speed: 15, elevation: 0, origin: [0, 0.3, 0.1] } : {})
    let first: State | undefined
    let hit = false
    for (let i = 0; i < 300; i++) {
      driveRelay(sim)
      const s = sim.step()
      if (i === 260) first = s
      if (!fast && i === 270) expect(piece(s).position[2]).toBeGreaterThan(0.27)
      if (!fast && i === 280) {
        if (!first) throw Error()
        const b = piece(first),
          dt = 20 * DT
        const z = b.position[2] + dt * b.velocity[2] - (9.81 * dt * dt) / 2
        expect(Math.abs(piece(s).position[2] - z)).toBeLessThan(0.005)
        expect(piece(s).velocity[2]).toBeLessThan(0)
      }
      if (fast) {
        expect(piece(s).position[1]).toBeLessThan(1.8)
        if (
          s.physics?.collisions.some(
            (e) => e.started && [e.a, e.b].includes(id) && [e.a, e.b].includes('north'),
          )
        )
          hit = true
      }
    }
    if (fast) expect(hit).toBe(true)
    sim.dispose()
  }
})
it.each(['red', 'blue'] as const)('scores LEAVE and both PARK periods once for %s', (alliance) => {
  const env = setup(
    biobuzz,
    starter,
    biobuzz.starts.find((s) => s.alliance === alliance),
  )
  const rules = competition(env, starter, true)
  const sign = alliance === 'red' ? 1 : -1
  const frame = {
    ...new Simulation().state,
    pose: { x: sign * 1.31, y: -sign * 0.9, heading: 0 },
    tick: autoEnd,
  }
  const a = rules(frame)
  expect(a.events.map((e) => e.action)).toEqual(['Transition', 'LEAVE', 'AUTO PARK'])
  expect(a.total).toBe(8)
  expect(rules(frame, a).total).toBe(8)
  expect(rules({ ...frame, tick: teleopStart }, a).period).toBe('Teleop')
  expect(rules({ ...frame, tick: teleopEnd }, a).total).toBe(13)
  expect(rules({ ...frame, pose: env.scenario.pose }).total).toBe(0)
  const custom = structuredClone(env)
  custom.field.ruleset = 'FTC-2027-TU13'
  expect(() => competition(custom, starter, true)).toThrow(/Unsupported/)
})
it('credits either color only in the owning garden, flags unsettled outcomes and rejects corner near misses', () => {
  const env = trial()
  env.scenario.moves = [{ id: 'tray-blue-1', x: 1.32, y: 1.74 }]
  const { sim } = rig(env)
  const z = env.field.zones.find((z) => z.id === 'red-garden')
  if (!z) throw Error()
  expect(
    intersectsGarden(z, [z.x + z.width / 2 + 0.03, z.y - z.length / 2 - 0.03, 1], 0.03556),
  ).toBe(false)
  const rules = competition(env, starter, true)
  let last: Practice | undefined
  for (let tick = teleopEnd - 31; tick <= teleopEnd; tick++)
    last = rules({ ...sim.state, tick }, last)
  expect(last?.total).toBe(5)
  expect(last?.events.find((e) => e.piece === 'tray-blue-1')).toMatchObject({
    points: 1,
    alliance: 'red',
  })
  const late = rules({ ...sim.state, tick: teleopEnd + 600, velocity: { x: 0, y: 1, turn: 0 } })
  expect(late.unresolved).toBe(true)
  expect(late.total).toBe(0)
  sim.dispose()
})
it('runs, records and replays a whole match with tick-exact scores, pause and full reset', () => {
  const env = trial()
  const { sim, doc } = rig(env, {}, true)
  const first = sim.state
  const capture = new Capture(doc, sim.engine, first, undefined, env)
  const ids = first.physics?.bodies.map((b) => b.id)
  sim.advance(1)
  expect(sim.state).toBe(first)
  for (let i = 0; i < 330; i++) {
    driveRelay(sim)
    const s = sim.step()
    expect(s.physics?.bodies.map((b) => b.id)).toEqual(ids)
    expect(capture.append(s)).toBe(true)
  }
  let good = true
  const record = (s: State) => {
    good = capture.append(s) && good
  }
  sim.speed = 2
  sim.start()
  sim.advance(15, record)
  expect(sim.state.practice?.period).toBe('Transition')
  sim.setPowers([1, 1, 1, 1])
  sim.advance(0.5, record)
  expect(sim.state.powers).toEqual([0, 0, 0, 0])
  sim.advance(60, record)
  sim.advance(10, record)
  expect(sim.running).toBe(false)
  expect(sim.state.tick).toBe(158 * HZ)
  expect(sim.state.practice?.total).toBe(4)
  expect(good).toBe(true)
  const loaded = parseRun(JSON.stringify(capture.run))
  const records = markers(loaded).map((m) => m.label)
  expect(records.filter((l) => l.startsWith('GARDEN') && l.includes(id))).toHaveLength(1)
  expect(records.filter((l) => l.startsWith('launch'))).toHaveLength(1)
  expect(loaded.frames.at(-1)?.practice).toEqual(sim.state.practice)
  const last = loaded.frames.at(-1)?.practice
  if (!last) throw Error()
  last.events[0] = { ...(last.events[0] as (typeof last.events)[number]), ruleset: 'invalid' }
  expect(() => parseRun(JSON.stringify(loaded))).toThrow()
  sim.reset()
  expect(sim.state).toEqual(first)
  sim.dispose()
}, 15000)
