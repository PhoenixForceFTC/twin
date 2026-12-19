import {
  checkMechanics,
  orientation,
  rotate,
  type Link,
  type Probe,
  type JointState,
  type Reading,
} from './mechanics.ts'
import type { Vector } from './definition.ts'
import type { RobotConfig } from './config.ts'
import type { Pose } from './drive.ts'

import { matter } from './matter.ts'
import { FIELD, WALL_HEIGHT } from './constants.ts'
export type Quaternion = [number, number, number, number]
export type Shape = 'box' | 'sphere' | 'cylinder' | 'capsule'
export interface Volume {
  id: string
  shape: Shape
  position: Vector
  rotation: Vector
  size: Vector
  friction: number
  restitution: number
}
export interface ColliderSpec extends Volume {
  parent: string
  sensor: boolean
  filter: 'all' | 'field' | 'objects'
}
export interface Prop extends Volume {
  fixed: boolean
  mass: number
}
import { checkTransport, type Transport, type Inventory } from './transport.ts'
import { checkRollers, type RollerFeed, type RollerState } from './rollers.ts'
export interface PhysicsSpec {
  rollers?: RollerFeed
  transport?: Transport
  version: 1
  center: Vector
  force: number
  torque: number
  grip: number
  linearDamping: number
  angularDamping: number
  colliders: ColliderSpec[]
  objects: Prop[]
  links: Link[]
  probes: Probe[]
}
export function footprint(c: RobotConfig): ColliderSpec {
  return {
    id: 'hull',
    parent: 'chassis',
    shape: 'box',
    position: [0, 0, c.height / 2],
    rotation: [0, 0, 0],
    size: [c.width, c.length, c.height],
    friction: 0.38,
    restitution: 0,
    sensor: false,
    filter: 'all',
  }
}
export function prop(id: string, shape: Shape, x: number, y: number, fixed = false): Prop {
  const size: Vector = fixed ? [0.46, 0.16, 0.22] : [0.18, 0.18, 0.18]
  return {
    id,
    shape,
    position: [x, y, size[2] / 2],
    rotation: [0, 0, 0],
    size,
    mass: 0.65,
    fixed,
    friction: matter.staticFriction.value,
    restitution: shape === 'sphere' ? matter.restitution.value : matter.structureRestitution.value,
  }
}
export function defaults(c: RobotConfig): PhysicsSpec {
  return {
    version: 1,
    center: [0, 0, c.height / 2],
    force: 96,
    torque: 12,
    grip: 0.85,
    linearDamping: 0.18,
    angularDamping: 0.3,
    links: [],
    probes: [],
    colliders: [footprint(c)],
    objects: [
      prop('cube', 'box', 0, 0.74),
      prop('ball', 'sphere', -0.72, 0.56),
      prop('barrier', 'box', 0.9, 0.88, true),
      prop('bench', 'box', -0.94, -0.89, true),
      prop('block', 'box', -0.94, -0.6),
    ],
  }
}
export function requireValid(ok: unknown, message: string): asserts ok {
  if (!ok) throw new RangeError(message)
}
export const within = (x: number, lo: number, hi: number) =>
  Number.isFinite(x) && x >= lo && x <= hi
export const triple = (v: Vector, r = 3) =>
  Array.isArray(v) && v.length === 3 && v.every((x) => within(x, -r, r))
// Project a primitive on the field axes. Cylinders and capsules use local +Z.
export function halfExtents(v: Volume): Vector {
  const [x, y, z] = v.size
  const q = orientation(v.rotation)
  const a = rotate(q, [1, 0, 0]),
    b = rotate(q, [0, 1, 0]),
    c = rotate(q, [0, 0, 1])
  function extent(i: 0 | 1 | 2) {
    const axial = Math.abs(c[i])
    switch (v.shape) {
      case 'box':
        return (x * Math.abs(a[i]) + y * Math.abs(b[i]) + z * axial) / 2
      case 'sphere':
        return x / 2
      case 'capsule':
        return (x + (z - x) * axial) / 2
      case 'cylinder':
        return (x * Math.hypot(a[i], b[i]) + z * axial) / 2
    }
  }
  return [extent(0), extent(1), extent(2)]
}
export function validatePhysics(p: PhysicsSpec) {
  requireValid(
    p?.version === 1 &&
      triple(p.center, 0.5) &&
      within(p.force, 0.1, 2000) &&
      within(p.torque, 0.01, 250) &&
      within(p.grip, 0.01, 3) &&
      [p.linearDamping, p.angularDamping].every((x) => within(x, 0, 20)),
    'Check center, drive force, torque, grip and damping',
  )
  const used = new Set(['chassis', 'floor', 'north', 'south', 'west', 'east', 'imu'])
  const claim = (id: string) => {
    requireValid(
      typeof id === 'string' && /^[A-Za-z][\w.-]{0,47}$/.test(id) && !used.has(id),
      'Use unique physics IDs starting with a letter',
    )
    used.add(id)
  }
  function volume(v: Volume) {
    claim(v.id)
    requireValid(
      ['box', 'sphere', 'capsule', 'cylinder'].includes(v.shape) &&
        triple(v.position) &&
        triple(v.rotation, 100) &&
        triple(v.size, 1.5) &&
        v.size.every((x) => x >= 0.01) &&
        within(v.friction, 0, 2) &&
        within(v.restitution, 0, 1),
      'Use valid shapes, sizes 0.01–1.5 m, friction 0–2 and bounce 0–1',
    )
    requireValid(
      v.shape !== 'capsule' || v.size[2] >= v.size[0],
      'Capsule height must span its diameter',
    )
  }
  requireValid(
    Array.isArray(p.colliders) &&
      p.colliders.length <= 32 &&
      Array.isArray(p.objects) &&
      p.objects.length <= 32,
    'Limit colliders and field objects to 32 each',
  )
  checkMechanics(p, claim)
  if (p.rollers !== undefined) checkRollers(p, p.rollers, claim)
  if (p.transport !== undefined) checkTransport(p.transport, p.links)
  for (const o of p.objects) {
    volume(o)
    const [x, y, z] = halfExtents(o)
    requireValid(
      typeof o.fixed === 'boolean' &&
        within(o.mass, 0.05, 100) &&
        Math.abs(o.position[0]) + x <= FIELD / 2 + 1e-8 &&
        Math.abs(o.position[1]) + y <= FIELD / 2 + 1e-8 &&
        o.position[2] + 1e-8 >= z,
      'Place objects on the field and specify 0.05–100 kg',
    )
  }
  for (const c of p.colliders) {
    volume(c)
    requireValid(
      (c.parent === 'chassis' || p.links.some((j) => j.id === c.parent)) &&
        typeof c.sensor === 'boolean' &&
        ['all', 'field', 'objects'].includes(c.filter),
      'Invalid collider parent or filtering',
    )
  }
  requireValid(
    p.colliders.some((c) => {
      if (c.parent !== 'chassis' || c.sensor || c.filter === 'objects') return false
      const [x, y, z] = halfExtents(c)
      return (
        Math.abs(c.position[0]) + x <= FIELD / 2 &&
        Math.abs(c.position[1]) + y <= FIELD / 2 &&
        c.position[2] - z < WALL_HEIGHT &&
        c.position[2] + z > 0
      )
    }),
    'Keep one solid chassis collider inside the field at wall height (0–0.15 m) with field contacts enabled',
  )
  return p
}
export type Motion = { x: number; y: number; turn: number }
export interface BodyState {
  id: string
  position: Vector
  rotation: Quaternion
  velocity: Vector
  asleep: boolean
}
export interface Collision {
  a: string
  b: string
  started: boolean
}
export interface PhysicalState {
  rollers?: RollerState
  inventory?: Inventory
  joints: JointState[]
  readings: Reading[]
  bodies: BodyState[]
  contacts: Vector[]
  collisions: Collision[]
  force: Vector
  torque: number
  active: number
  colliders: number
}
export interface Solution {
  pose: Pose
  velocity: Motion
  physics: PhysicalState
}
export interface Backend {
  readonly gates?: readonly string[]
  readonly initialPose?: Pose
  readonly version: string
  readonly stepMs?: number
  reset(size: RobotConfig): PhysicalState
  step(target: Motion, commands: ReadonlyMap<string, number>): Solution
  dispose(): void
}
