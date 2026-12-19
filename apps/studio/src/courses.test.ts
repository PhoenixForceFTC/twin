import { expect, it, beforeAll } from 'vitest'
import {
  Capture,
  definition,
  defaults,
  fieldLimit,
  mechanism,
  parseField,
  parseRun,
  parseScenario,
  placed,
  setup,
  Simulation,
  starter,
  validateEnvironment,
  validateField,
  ZERO,
} from '@twin/core'
import { initialize, RapierBackend } from '@twin/physics'
import { biobuzz, practiceFields } from './courses'
beforeAll(initialize)
const make = () => setup(structuredClone(biobuzz), starter)
const backend = (env = make(), p = defaults(starter)) => new RapierBackend(p, undefined, env)

it('only accepts bounded, data-only field documents and local visual assets', () => {
  expect(parseField(JSON.stringify(biobuzz))).toEqual(biobuzz)
  expect(() => parseField(' '.repeat(fieldLimit + 1))).toThrow()
  for (const change of [
    { version: 2 },
    { rockers: [{ ...biobuzz.rockers?.[0], mass: -1 }] },
    { rockers: [{ ...biobuzz.rockers?.[0], initial: Math.PI }] },
    { rockers: [{ ...biobuzz.rockers?.[0], id: 'chassis' }] },
    { rockers: [{ ...biobuzz.rockers?.[0], parts: [] }] },
    { side: 0 },
    { frame: 'inches' },
    { script: 'alert()' },
    { tiles: 900 },
    { revision: 1 },
    { starts: [] },
    { license: '' },
    { entities: [...biobuzz.entities, ...biobuzz.entities] },
    { entities: [{ ...biobuzz.entities[0], id: 'floor' }] },
    { visuals: [{ ...biobuzz.visuals[0], asset: '../local' }] },
    { visuals: Array(257).fill(biobuzz.visuals[0]) },
  ]) {
    expect(() => parseField(JSON.stringify({ ...biobuzz, ...change }))).toThrow()
  }
  for (const f of practiceFields) expect(validateField(f)).toBe(f)
})
it('checks the CAD frame, nominal dimensions, captured pieces and alliance starts', () => {
  const f = biobuzz
  expect(f.side).toBeCloseTo(2 * (1.7595596 + 0.03556), 5)
  expect(f.wallHeight).toBeCloseTo(0.28724766 + 0.008509, 6)
  const entity = (id: string) => f.entities.find((e) => e.id === id)
  expect(entity('flower-red-side-ring-1')?.position).toEqual([
    1.728216 + 0.0481915,
    0.5941695,
    0.00508,
  ])
  expect(entity('flower-red-side-middle-1')?.position[2]).toBeCloseTo(0.1016 + 0.03429 / 2, 6)
  expect(entity('flower-blue-end-rod-4')?.size[0]).toBeCloseTo(0.02667, 6)
  expect(entity('flower-blue-end-top-1')?.position[2]).toBeCloseTo(0.5461 - 0.02921 / 2, 6)
  expect(entity('foot-blue')?.size[1]).toBeCloseTo(0.98933)
  expect(f.rockers?.[0]?.pivot[0]).toBeCloseTo(0.32385)
  expect(f.rockers?.[1]?.initial).toBeCloseTo(-Math.PI / 6)
  expect(entity('nectar-blue-1')?.position[1]).toBeLessThan(0)
  expect(entity('pivot')?.position[2]).toBeCloseTo(1.0528224, 6)
  expect(f.zones).toHaveLength(4)
  expect(f.entities.filter((e) => e.role === 'loaded' && !e.fixed)).toHaveLength(6)
  expect(f.entities.filter((e) => e.id.startsWith('pollen-') && e.role === 'loose')).toHaveLength(
    16,
  )
  for (const start of f.starts) {
    const env = setup(f, starter, start)
    const sim = new Simulation(starter, backend(env))
    const { x, y, heading } = sim.state.pose
    expect(Math.abs(x) + starter.length / 2).toBeCloseTo(f.side / 2)
    const all = placed(env, starter)
    expect(all.filter((e) => e.shape === 'sphere' && e.size[0] === 2.8 * 0.0254)).toHaveLength(40)
    expect(all.filter((e) => e.shape === 'sphere' && e.size[0] === 3.6 * 0.0254)).toHaveLength(16)
    const balls = all.filter((e) => e.role === 'right')
    expect(balls).toHaveLength(4)
    for (const e of balls) {
      expect(Math.abs(e.position[1] - y)).toBeCloseTo(starter.width / 2 + 0.03556)
      expect(Math.sign(e.position[0])).toBe(Math.sign(x))
    }
    expect(sim.step().pose.heading).toBeCloseTo(heading, 5)
    expect(sim.state.imu).toBeCloseTo(0, 5)
    sim.dispose()
  }
})
it('preserves an independent robot and validates scenario edits, IDs and versions', () => {
  const env = make()
  env.scenario.moves = [{ id: 'garden-red-1', x: 0, y: 1 }]
  env.scenario.obstacles = true
  expect(parseScenario(JSON.stringify(env), starter)).toEqual(env)
  expect(placed(env, starter).find((e) => e.id === 'garden-red-1')?.position).toEqual([
    0,
    1,
    (2.8 * 0.0254) / 2,
  ])
  expect(placed(env, starter).some((e) => e.role === 'optional')).toBe(true)
  const p = defaults(starter)
  p.colliders = p.colliders.map((c) => ({ ...c, id: 'pivot' }))
  expect(() => validateEnvironment(env, starter, p)).toThrow(/both use/)
  for (const patch of [
    { pose: { x: 1.5, y: 1.51, heading: Math.PI / 4 } },
    { version: 4 },
    { fieldId: 'another' },
    { revision: '2.0.0' },
    { moves: [{ id: 'oops', x: 1, y: 1 }] },
  ]) {
    expect(() =>
      parseScenario(JSON.stringify({ ...env, scenario: { ...env.scenario, ...patch } }), starter),
    ).toThrow()
  }
})
it('rejects penetrating chassis, link and ball poses before retiring a sandbox', () => {
  const sim = new Simulation(starter, new RapierBackend())
  const original = sim.state
  const env = make()
  env.scenario.pose = { x: 0.58, y: 0, heading: 0 }
  expect(() => sim.configure(starter, backend(env))).toThrow(/overlap/)
  const linked = make()
  const p = defaults(starter)
  p.links = [{ ...mechanism('fixed'), anchor: [0, -0.25, 0.1], childAnchor: [0, 0, 0] }]
  expect(() => sim.configure(starter, backend(linked, p))).toThrow(/overlap/)
  const overlap = make()
  overlap.scenario.moves = [{ id: 'garden-red-1', x: 1.57, y: 0 }]
  expect(() => sim.configure(starter, backend(overlap))).toThrow(/overlap/)
  expect(sim.state).toBe(original)
  expect(sim.step().physics?.bodies[1]?.id).toBe('cube')
  sim.dispose()
})
it('solves both sides against the A-frame, restores tick zero and round-trips the recorded world', () => {
  const p = defaults(starter)
  const sim = new Simulation(starter)
  for (const start of biobuzz.starts.filter((v) => v.y === 0)) {
    const env = setup(biobuzz, starter, start)
    sim.configure(starter, backend(env, p))
    const initial = sim.state
    // 15 static/robot + 34 pieces + four 47-part cages + two 23-part hinges.
    expect(initial.physics?.colliders).toBe(283)
    const capture = new Capture(
      { ...definition('demo'), physics: p },
      sim.engine,
      initial,
      undefined,
      env,
    )
    const hits = new Set<string>()
    for (let i = 0; i < 160; i++) {
      sim.setInput({ ...ZERO, forward: 1 })
      const next = sim.step()
      for (const e of next.physics?.collisions ?? [])
        if (e.a === 'hull' || e.b === 'hull') {
          hits.add(e.a)
          hits.add(e.b)
        }
      capture.append(next)
    }
    expect(hits.has(`foot-${start.alliance}`)).toBe(true)
    expect(Math.abs(sim.state.pose.x)).toBeCloseTo((49.46 * 0.0254) / 2 + 0.225, 3)
    expect(parseRun(JSON.stringify(capture.run)).environment).toEqual(env)
    sim.reset()
    expect(sim.state).toEqual(initial)
    sim.configure(starter, new RapierBackend(p))
    expect(sim.state.pose.x).toBe(0)
    expect(sim.state.physics?.bodies[1]?.id).toBe('cube')
    sim.configure(starter, null)
    expect(sim.state.physics).toBeUndefined()
  }
  expect(p).toEqual(defaults(starter))
  sim.dispose()
})
it('turns the full joint tree with the chassis and leaves an open lane under the HIVE', () => {
  const env = make()
  const p = defaults(starter)
  p.links = [mechanism('arm')]
  const sim = new Simulation(starter, backend(env, p))
  const arm = sim.state.physics?.bodies.find((b) => b.id === 'arm')
  expect(arm?.position[0]).toBeCloseTo(1.57012 - 0.33)
  expect(arm?.position[1]).toBeCloseTo(-0.14)
  env.scenario.pose = { x: 0, y: -1.3, heading: 0 }
  env.scenario.pieces = 'none'
  sim.configure(starter, backend(env))
  for (let i = 0; i < 280; i++) {
    sim.setInput({ ...ZERO, forward: 1 })
    sim.step()
  }
  expect(sim.state.pose.y).toBeCloseTo(1.57012, 3)
  sim.dispose()
})

it('measures FLOWER clearance and restores a displaced loose piece', () => {
  const env = make()
  env.scenario.pose = { x: 1, y: 0.5941695, heading: -Math.PI / 2 }
  env.scenario.pieces = 'none'
  const sim = new Simulation(starter, backend(env))
  const drive = () => {
    for (let i = 0; i < 130; i++) {
      sim.setInput({ ...ZERO, forward: 1 })
      sim.step()
    }
  }
  drive()
  expect(sim.state.pose.x).toBeCloseTo(1.728216 - 0.06095 - 0.225, 3)
  env.scenario.pieces = 'loose'
  env.scenario.pose = { x: 0, y: 0.76, heading: 0 }
  env.scenario.moves = [{ id: 'garden-red-1', x: 0, y: 1.2 }]
  sim.configure(starter, backend(env))
  const ball = () => sim.state.physics?.bodies.find((b) => b.id === 'garden-red-1')
  expect(ball()?.position[1]).toBeCloseTo(1.2)
  drive()
  expect(ball()?.position[1]).toBeGreaterThan(1.4)
  sim.reset()
  expect(ball()?.position[1]).toBeCloseTo(1.2)
  expect(ball()?.velocity).toEqual([0, 0, 0])
  sim.dispose()
})
it('keeps the selected sandbox layout intact across repeated test field loads', () => {
  const p = defaults(starter)
  p.objects = p.objects.slice(1, 2)
  const sim = new Simulation(starter, new RapierBackend(p))
  const initial = sim.state
  for (let i = 0; i < 3; i++)
    for (const f of practiceFields) {
      const env = setup(f, starter)
      env.scenario.obstacles = true
      sim.configure(starter, backend(env, p))
      expect(sim.state.physics?.colliders).toBe(6 + f.entities.length)
      env.scenario.obstacles = false
      sim.reset()
      expect(sim.state.physics?.colliders).toBe(6 + f.entities.length)
      sim.configure(starter, backend(env, p))
      expect(sim.state.physics?.colliders).toBe(6)
      sim.configure(starter, new RapierBackend(p))
      expect(sim.state).toEqual(initial)
    }
  sim.dispose()
})

import { footprint, HZ, type Link, type Vector } from '@twin/core'
const flower: Vector = [1.728216, 0.5941695, 0]
const pollen = (sim: Simulation) =>
  (sim.state.physics?.bodies ?? []).filter((b) => b.id.startsWith('pollen-red-side'))
const outside = (sim: Simulation) =>
  pollen(sim).filter((b) => Math.hypot(b.position[0] - flower[0], b.position[1] - flower[1]) > 0.07)
it('keeps POLLEN caged in each FLOWER at rest', () => {
  const sim = new Simulation(starter, backend())
  for (let i = 0; i < 5 * HZ; i++) sim.step()
  const all = (sim.state.physics?.bodies ?? []).filter((b) => b.id.startsWith('pollen-'))
  expect(all).toHaveLength(16)
  for (const b of all) {
    const id = b.id.replace(/^pollen-/, 'flower-').replace(/-\d$/, '-ring-1')
    const ring = biobuzz.entities.find((e) => e.id === id)?.position ?? [0, 0, 0]
    // Ring segment 1 sits 0.0481915 m along +X from the FLOWER center.
    expect(Math.hypot(b.position[0] - ring[0] + 0.0481915, b.position[1] - ring[1])).toBeLessThan(
      0.002,
    )
    expect(b.asleep).toBe(true)
  }
  sim.dispose()
})
it.each([
  { speed: 3, legacy: true },
  { speed: 2, legacy: false },
  { speed: 3, legacy: false },
])(
  'checks the former lift against the middle ring and extracts through the window %o',
  ({ speed, legacy }) => {
    // Pivot-centred arm body with a zero-density bar at its tip, 0.18 m from the pivot.
    const p = defaults(starter)
    const pivot: Vector = [0, 0.19, 0.2]
    const arm: Link = {
      ...mechanism('arm', 'descorer'),
      axis: [1, 0, 0],
      anchor: pivot,
      childAnchor: [0, 0, 0],
      size: [0.3, 0.03, 0.03],
      mass: 0.2,
      min: 0,
      max: 2,
      initial: 0,
      target: 0,
      speed,
    }
    p.links = [arm]
    p.colliders = [
      ...p.colliders,
      {
        ...footprint(starter),
        id: 'bar',
        parent: 'descorer',
        position: [0, 0.123, 0.0295 - pivot[2]],
        size: [0.31, 0.016, 0.016],
      },
    ]
    const env = make()
    if (legacy) for (const e of env.field.entities) if (e.piece) e.mass = 0.04
    const front = starter.length / 2
    env.scenario.pose = {
      x: flower[0] - 0.0642 - front - 0.25,
      y: flower[1],
      heading: -Math.PI / 2,
    }
    const sim = new Simulation(starter, backend(env, p))
    // Stop with the bar about 5 cm into the window, then lift.
    const approach = Math.round(((0.25 - 0.03) / (0.1 * starter.maxLinear)) * HZ)
    let blocked = false
    for (let i = 0; i < approach + 3 * HZ; i++) {
      sim.setInput({ ...ZERO, forward: i < approach ? 0.1 : 0 })
      sim.setActuator('descorer', i < approach + 0.3 * HZ ? 0 : 1)
      const frame = sim.step()
      if (
        frame.physics?.collisions.some(
          ({ a, b, started }) =>
            started &&
            [a, b].includes('bar') &&
            [a, b].some((id) => id.startsWith('flower-red-side-middle')),
        )
      )
        blocked = true
    }
    expect(blocked).toBe(true)
    expect(outside(sim)).toHaveLength(0)
    sim.dispose()
    // Sweep a smaller finger tangentially below the middle ring. No capture gate.
    const bar = p.colliders.find((v) => v.id === 'bar')
    if (!bar) throw Error()
    bar.size = [0.035, 0.012, 0.012]
    bar.position = [0, 0.122, 0.042 - pivot[2]]
    env.scenario.pose = { x: flower[0] - 0.3, y: flower[1] + 0.3, heading: -Math.PI / 2 }
    const sweep = new Simulation(starter, backend(env, p))
    const travel = Math.round((0.55 / ((speed / 10) * starter.maxLinear)) * HZ)
    let pulled = false
    for (let i = 0; i < travel + 3 * HZ; i++) {
      sweep.setInput({ ...ZERO, left: i < travel ? -speed / 10 : 0 })
      sweep.setActuator('descorer', 0)
      sweep.step()
      if (
        i < travel + HZ &&
        outside(sweep).some((b) => b.position[0] < flower[0] && b.position[2] < 0.06)
      )
        pulled = true
    }
    expect(pulled).toBe(true)
    expect(outside(sweep).some((b) => b.position[1] < flower[1] - 0.2)).toBe(true)
    expect(
      outside(sweep).every(
        (b) => b.position[2] < 0.06 && b.position[0] <= biobuzz.side / 2 - 0.035,
      ),
    ).toBe(true)
    sweep.dispose()
  },
)
