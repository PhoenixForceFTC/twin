import { beforeAll, it, expect } from 'vitest'
import {
  defaults,
  halfExtents,
  plus,
  setup,
  starter,
  Simulation,
  linkVolume,
  restBodies,
  rotate,
  orientation,
  validatePhysics,
  FIELD,
  type Vector,
  type Quaternion,
} from '@twin/core'
import { initialize, RapierBackend } from '@twin/physics'
import { biobuzz } from './courses.ts'
import { season } from './biobuzz.ts'
import { daisyLinks, daisySolids, station, envelope } from './daisy.ts'
beforeAll(initialize)
const config = { ...starter, ...envelope }
const p = validatePhysics({
  ...defaults(config),
  center: [0, 0, 0.175],
  links: daisyLinks(),
  colliders: daisySolids(),
  objects: [],
})
const radius = season.POLLEN.diameter.value / 2
function local([x, y, z]: Vector, pos: Vector, [a, b, c, w]: Quaternion) {
  return rotate([-a, -b, -c, w], [x - pos[0], y - pos[1], z - pos[2]])
}
it('clears a catalog POLLEN sphere from entry through the CAD throat and out at zero yaw', () => {
  const bodies = restBodies(p)
  const solids = [...p.colliders, ...p.links.map((j) => ({ ...linkVolume(j), parent: j.id }))]
  const path = [
    station(0, 310, 35.56),
    station(0, 207, 35.56),
    station(0, 180, 41),
    station(0, 130, 47),
    station(0, 100, 54),
    station(0, 77, 66),
    station(0, 55, 88),
    station(0, 37, 148),
    station(0, 46, 185),
    station(0, 55, 234),
    station(0, 33, 282),
    station(0, -35, 420),
  ]
  for (const v of solids) {
    const b = bodies.find((b) => b.id === v.parent)
    if (!b) throw Error(v.id)
    let gap = Infinity
    for (const [i, end] of path.entries()) {
      const start = path[i - 1] ?? end
      // Distance to a solid is 1-Lipschitz. Deduct the longest distance to
      // the nearest sample so every point between consecutive samples is covered.
      const margin = Math.hypot(...end.map((v, j) => v - (start[j] ?? 0))) / 400
      for (let k = 0; k <= 200; k++) {
        const pt = start.map((x, j) => x + (((end[j] ?? 0) - x) * k) / 200) as Vector
        const [x, y, z] = local(
          local(pt, b.position, b.rotation),
          v.position,
          orientation(v.rotation),
        )
        const [w, l, h] = v.size
        const d =
          v.shape === 'box'
            ? Math.hypot(
                Math.max(0, Math.abs(x) - w / 2),
                Math.max(0, Math.abs(y) - l / 2),
                Math.max(0, Math.abs(z) - h / 2),
              )
            : Math.hypot(Math.max(0, Math.hypot(x, y) - w / 2), Math.max(0, Math.abs(z) - h / 2))
        gap = Math.min(gap, d - radius - margin)
      }
    }
    expect(gap, v.id).toBeGreaterThan(0)
  }
})
it('rests without internal contacts and turns without detaching the axle', () => {
  const backend = new RapierBackend(p)
  const sim = new Simulation(config, backend)
  try {
    const first = sim.state
    sim.start()
    sim.advance(1)
    expect(sim.state.physics?.contacts).toHaveLength(0)
    expect(Math.abs(sim.state.pose.y)).toBeLessThan(0.001)
    for (const b of restBodies(p)) {
      const info = backend.inspect(b.id)
      expect(info?.inertia.every((x) => Number.isFinite(x) && x > 0)).toBe(true)
    }
    expect(backend.mass).toBeCloseTo(12)
    sim.setInput({ forward: 0, left: 0, turn: 0.5 })
    sim.advance(1)
    const { heading, x, y } = sim.state.pose
    expect(heading).toBeGreaterThan(0.5)
    const axle = backend.inspect('intake')?.position
    expect(axle?.[0]).toBeCloseTo(x - Math.sin(heading) * station(0, 218, 92)[1], 3)
    expect(axle?.[1]).toBeCloseTo(y + Math.cos(heading) * station(0, 218, 92)[1], 3)
    sim.reset()
    expect(sim.state).toEqual(first)
  } finally {
    sim.dispose()
  }
})
it.each([-1, 1])('reaches the physical wall at drive sign %i', (forward) => {
  const sim = new Simulation(config, new RapierBackend(p))
  try {
    sim.setInput({ forward, left: 0, turn: 0 })
    sim.start()
    sim.advance(3)
    expect(Math.abs(sim.state.pose.y - (forward * (FIELD - config.length)) / 2)).toBeLessThan(0.002)
    expect(sim.state.physics?.contacts.length).toBeGreaterThan(0)
  } finally {
    sim.dispose()
  }
})
it.each(['red', 'blue'] as const)('starts at the %s F1 wall without penetration', (alliance) => {
  const env = setup(
    biobuzz,
    config,
    biobuzz.starts.find((s) => s.alliance === alliance),
  )
  const sim = new Simulation(config, new RapierBackend(p, undefined, env))
  try {
    const start = sim.state.pose
    expect(Math.abs(start.x) + config.length / 2).toBeCloseTo(season.half.value, 6)
    sim.start()
    sim.advance(0.5)
    expect(Math.abs(sim.state.pose.x - start.x)).toBeLessThan(0.001)
  } finally {
    sim.dispose()
  }
})
it('supports a falling POLLEN on the exposed deck', () => {
  const env = setup(structuredClone(biobuzz), config)
  env.scenario.pose = { x: 0, y: 0, heading: 0 }
  const ball = env.field.entities.find((e) => e.id.startsWith('garden-'))
  if (!ball) throw Error()
  ball.position = station(-95, 35, 345)
  const backend = new RapierBackend(p, undefined, env)
  const sim = new Simulation(config, backend)
  try {
    sim.start()
    sim.advance(0.7)
    expect(backend.inspect(ball.id)?.position[2]).toBeCloseTo(0.238 + radius, 3)
  } finally {
    sim.dispose()
  }
})

it('keeps stowed solids in the measured CAD envelope and touches the ground at all wheels', () => {
  const bodies = restBodies(p)
  const solids = [...p.colliders, ...p.links.map((j) => ({ ...linkVolume(j), parent: j.id }))]
  const contacts = []
  for (const v of solids) {
    const b = bodies.find((b) => b.id === v.parent)
    if (!b) throw Error(v.id)
    const [x, y, z] = plus(b.position, rotate(b.rotation, v.position))
    // Only the descorer starts displaced, all its solids rotate around local X.
    const [rx, ry, rz] = v.rotation
    const [w, l, h] = halfExtents({
      ...v,
      rotation: [
        rx +
          (v.parent === 'descorer' ? (p.links.find((j) => j.id === 'descorer')?.initial ?? 0) : 0),
        ry,
        rz,
      ],
    })
    expect(x - w, v.id).toBeGreaterThanOrEqual(-0.163525)
    expect(x + w, v.id).toBeLessThanOrEqual(0.161851)
    expect(Math.abs(y) + l, v.id).toBeLessThanOrEqual(0.21844)
    expect(z + h, v.id).toBeLessThanOrEqual(0.35524)
    expect(z - h, v.id).toBeGreaterThanOrEqual(-1e-8)
    if (z - h < 0.0001) contacts.push(v.id)
  }
  expect(contacts.sort()).toEqual(['FL', 'FR', 'RL', 'RR'])
})
