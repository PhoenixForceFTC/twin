import type { Pose } from './drive.ts'
import type { Vector } from './definition.ts'
import type { PhysicsSpec, Quaternion, Volume, BodyState } from './physics.ts'
import { triple, within, requireValid } from './physics.ts'

export interface Link {
  id: string
  name: string
  parent: string
  kind: 'fixed' | 'revolute' | 'prismatic'
  drive: 'servo' | 'motor'
  ratio: number
  ticks: number
  direction: 1 | -1
  brake: boolean
  anchor: Vector
  childAnchor: Vector
  axis: Vector
  min: number
  max: number
  continuous: boolean
  initial: number
  target: number
  speed: number
  effort: number
  mass: number
  size: Vector
  roller: boolean
}
export interface Probe {
  id: string
  name: string
  kind: 'distance' | 'touch'
  position: Vector
  direction: Vector
  range: number
  collider: string
}
export interface Reading {
  kind: Probe['kind']
  id: string
  value: number | null
  origin: Vector
  end: Vector
}
export interface JointState {
  kind: Link['kind']
  drive: Link['drive'] | null
  id: string
  position: number
  velocity: number
  command: number
  shaftRate: number
  encoder: number
  limit: -1 | 0 | 1
}
export type Example = 'arm' | 'slide' | 'roller' | 'fixed'
export function mechanism(type: Example, id: string = type): Link {
  const link: Link = {
    id,
    name: id,
    ratio: 1,
    ticks: 28,
    direction: 1,
    brake: true,
    parent: 'chassis',
    kind: 'revolute',
    drive: 'servo',
    anchor: [-0.14, 0.19, 0.19],
    childAnchor: [0, -0.14, 0],
    axis: [1, 0, 0],
    min: -0.4,
    max: 1.45,
    continuous: false,
    initial: 0,
    target: 0.6,
    speed: 1.7,
    effort: 4,
    mass: 0.28,
    size: [0.055, 0.32, 0.045],
    roller: false,
  }
  switch (type) {
    case 'arm':
      return link
    case 'slide':
      return {
        ...link,
        kind: 'prismatic',
        drive: 'motor',
        ratio: 100,
        anchor: [0.13, 0.22, 0.1],
        childAnchor: [0, 0, 0],
        axis: [0, 1, 0],
        size: [0.14, 0.06, 0.12],
        min: 0,
        max: 0.31,
        target: 0,
        speed: 0.42,
        effort: 22,
      }
    case 'roller':
      return {
        ...link,
        roller: true,
        drive: 'motor',
        continuous: true,
        anchor: [0, 0.27, 0.075],
        childAnchor: [0, 0, 0],
        size: [0.25, 0.1, 0.1],
        target: 0,
        speed: 16,
        effort: 0.9,
      }
    case 'fixed':
      return {
        ...link,
        kind: 'fixed',
        target: 0,
        anchor: [0, -0.235, 0.08],
        childAnchor: [0, 0, 0],
        size: [0.38, 0.045, 0.07],
      }
  }
}
export function linkVolume(j: Link): Volume {
  const [x, y, z] = j.size
  return {
    id: j.id,
    shape: j.roller ? 'cylinder' : 'box',
    size: j.roller ? [y, y, x] : [x, y, z],
    position: [0, 0, 0],
    rotation: j.roller ? [0, Math.PI / 2, 0] : [0, 0, 0],
    friction: 0.65,
    restitution: 0,
  }
}
export function checkMechanics(p: PhysicsSpec, claim: (id: string) => void) {
  requireValid(
    Array.isArray(p.links) &&
      p.links.length <= 12 &&
      Array.isArray(p.probes) &&
      p.probes.length <= 12,
    'Limit joints and sensors to 12 each',
  )
  const parents = new Set(['chassis'])
  for (const j of p.links) {
    claim(j.id)
    requireValid(parents.has(j.parent), 'List parent bodies before their children')
    parents.add(j.id)
    requireValid(
      within(j.ratio, 0.01, 10000) &&
        Number.isInteger(j.ticks) &&
        within(j.ticks, 1, 100000) &&
        [1, -1].includes(j.direction) &&
        typeof j.brake === 'boolean',
      'Check mechanism encoder, reduction and motor direction',
    )
    requireValid(
      ['fixed', 'revolute', 'prismatic'].includes(j.kind) &&
        ['servo', 'motor'].includes(j.drive) &&
        typeof j.roller === 'boolean' &&
        typeof j.continuous === 'boolean' &&
        (!j.continuous || (j.kind === 'revolute' && j.drive === 'motor')),
      'Use a revolute motor for continuous rotation',
    )
    requireValid(
      triple(j.anchor, 1) &&
        triple(j.childAnchor, 1) &&
        triple(j.axis, 1) &&
        Math.hypot(...j.axis) > 0.0001 &&
        triple(j.size, 1) &&
        j.size.every((x) => x >= 0.01),
      'Check anchors, nonzero axis and link size (0.01–1 m)',
    )
    const bound = j.kind === 'prismatic' ? 1 : p.rollers?.turret === j.id ? 2 * Math.PI : Math.PI
    requireValid(
      within(j.min, -bound, bound) &&
        within(j.max, -bound, bound) &&
        j.min < j.max &&
        within(j.initial, j.min, j.max) &&
        within(j.target, j.drive === 'servo' ? 0 : -1, 1) &&
        within(
          j.speed,
          0.001,
          j.kind === 'prismatic' ? 3 : p.rollers?.intake === j.id ? 250 : 40,
        ) &&
        within(j.effort, 0.001, 200) &&
        within(j.mass, 0.05, 10),
      'Check joint limits, initial position, target, speed, effort and link mass',
    )
  }
  for (const s of p.probes) {
    claim(s.id)
    requireValid(
      triple(s.position, 2) &&
        triple(s.direction, 1) &&
        Math.hypot(...s.direction) > 0.0001 &&
        within(s.range, 0.01, 10) &&
        typeof s.collider === 'string' &&
        (s.kind === 'distance' ||
          (s.kind === 'touch' && p.colliders.some((c) => c.id === s.collider && c.sensor))),
      'Check sensor direction and range. Touch requires a sensor-only collider.',
    )
  }
}
export const unit = (a: Vector): Vector => {
  const n = Math.hypot(...a) || 1
  return [a[0] / n, a[1] / n, a[2] / n]
}
export const plus = (a: Vector, b: Vector, k = 1): Vector => [
  a[0] + b[0] * k,
  a[1] + b[1] * k,
  a[2] + b[2] * k,
]
export function multiply([x, y, z, w]: Quaternion, [a, b, c, d]: Quaternion): Quaternion {
  return [
    w * a + x * d + y * c - z * b,
    w * b - x * c + y * d + z * a,
    w * c + x * b - y * a + z * d,
    w * d - x * a - y * b - z * c,
  ]
}
export function rotate(q: Quaternion, v: Vector): Vector {
  const [a, b, c, d] = q
  const [x, y, z] = multiply(multiply(q, [...v, 0]), [-a, -b, -c, d])
  return [x, y, z]
}
export function axisRotation(axis: Vector, t: number): Quaternion {
  return [...plus([0, 0, 0], unit(axis), Math.sin(t / 2)), Math.cos(t / 2)]
}
export function orientation([x, y, z]: Vector) {
  return multiply(
    multiply(axisRotation([1, 0, 0], x), axisRotation([0, 1, 0], y)),
    axisRotation([0, 0, 1], z),
  )
}
export function restBodies(p: PhysicsSpec, start?: Pose) {
  const rest: BodyState[] = [
    {
      id: 'chassis',
      position: start ? [start.x, start.y, 0] : [0, 0, 0],
      rotation: start ? axisRotation([0, 0, 1], start.heading) : [0, 0, 0, 1],
      velocity: [0, 0, 0],
      asleep: false,
    },
  ]
  for (const j of p.links) {
    const parent = rest.find((b) => b.id === j.parent) ?? rest[0]
    if (!parent) continue
    const anchor = plus(j.anchor, unit(j.axis), j.kind === 'prismatic' ? j.initial : 0)
    const rotation = multiply(
      parent.rotation,
      axisRotation(j.axis, j.kind === 'revolute' ? j.initial : 0),
    )
    const position = plus(
      plus(parent.position, rotate(parent.rotation, anchor)),
      rotate(rotation, j.childAnchor),
      -1,
    )
    rest.push({ id: j.id, position, rotation, velocity: [0, 0, 0], asleep: false })
  }
  return rest
}
export interface Displacement {
  position: Vector
  rotation: Quaternion
}
/**
 * Rigid motion of each link body from joint position zero, in chassis axes, for the given
 * joint positions (rad or m, in link order). CAD bound to a link is modeled at position zero.
 */
export function displacements(p: PhysicsSpec, positions: readonly number[]): Displacement[] {
  const at = (q: (j: number) => number) =>
    restBodies({ ...p, links: p.links.map((j, i) => ({ ...j, initial: q(i) })) }).slice(1)
  const zero = at(() => 0)
  return at((i) => positions[i] ?? 0).map((b, i) => {
    const a = zero[i] ?? b
    const [x, y, z, w] = a.rotation
    const rotation = multiply(b.rotation, [-x, -y, -z, w])
    return { rotation, position: plus(b.position, rotate(rotation, a.position), -1) }
  })
}
