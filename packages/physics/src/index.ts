import {
  orientation,
  multiply,
  axisRotation,
  plus,
  rotate,
  unit,
  linkVolume,
  restBodies,
  type Reading,
} from '@twin/core'
import { vec, tuple, quaternion, connect } from './joints.ts'
import R from '@dimforge/rapier3d-compat'
import {
  DT,
  FIELD,
  WALL_HEIGHT,
  clamp,
  defaults,
  validatePhysics,
  validateConfig,
  type Vector,
  type RobotConfig,
  type PhysicsSpec,
  type Volume,
  type Backend,
  type Motion,
  type PhysicalState,
  type Collision,
  type Solution,
} from '@twin/core'

let ready: Promise<void> | undefined
export function initialize() {
  ready ??= R.init().catch((e) => {
    ready = undefined
    throw e
  })
  return ready
}
const zero = { x: 0, y: 0, z: 0 },
  identity = { ...zero, w: 1 }
function shape(v: Volume) {
  const [x, y, z] = v.size
  const r = x / 2
  const c =
    v.shape === 'box'
      ? R.ColliderDesc.cuboid(r, y / 2, z / 2)
      : v.shape === 'sphere'
        ? R.ColliderDesc.ball(r)
        : v.shape === 'capsule'
          ? R.ColliderDesc.capsule(z / 2 - r, r)
          : R.ColliderDesc.cylinder(z / 2, r)
  const q = orientation(v.rotation)
  const [qx, qy, qz, qw] =
    v.shape === 'capsule' || v.shape === 'cylinder'
      ? multiply(q, axisRotation([1, 0, 0], Math.PI / 2))
      : q
  return c
    .setRotation({ x: qx, y: qy, z: qz, w: qw })
    .setFriction(v.friction)
    .setRestitution(v.restitution)
}
const robot = 1,
  field = 2,
  ground = 4,
  movable = 8
const groups = (member: number, mask = 65535) => (member << 16) | mask
function wrap(angle: number) {
  return Math.atan2(Math.sin(angle), Math.cos(angle))
}
class Scene {
  readonly world = new R.World({ x: 0, y: 0, z: -9.81 })
  readonly queue = new R.EventQueue(true)
  readonly bodies = new Map<string, R.RigidBody>()
  readonly names = new Map<number, string>()
  readonly solids = new Map<string, R.Collider>()
  readonly joints: ReturnType<typeof connect>[] = []
  readonly config: RobotConfig
  readonly spec: PhysicsSpec
  readonly chassis: R.RigidBody
  readonly inertia: number
  heading = 0
  constructor(c: RobotConfig, p: PhysicsSpec) {
    this.config = c
    this.spec = p
    const { world } = this
    world.timestep = DT
    world.numSolverIterations = 8
    world.maxCcdSubsteps = 4
    const { width: w, length: l, height: h, mass: m } = c
    this.inertia = (m * (w * w + l * l)) / 12
    const inert = { x: (m * (l * l + h * h)) / 12, y: (m * (w * w + h * h)) / 12, z: this.inertia }
    this.chassis = world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .enabledTranslations(true, true, false)
        .enabledRotations(false, false, true)
        .setGravityScale(0)
        .setLinearDamping(p.linearDamping)
        .setAngularDamping(p.angularDamping)
        .setCcdEnabled(true)
        .setSoftCcdPrediction(0.05)
        .setAdditionalMassProperties(m, vec(p.center), inert, identity),
    )
    this.bodies.set('chassis', this.chassis)
    try {
      this.build()
      for (const b of this.bodies.values()) b.recomputeMassPropertiesFromColliders()
    } catch (e) {
      this.free()
      throw e
    }
  }
  add(id: string, desc: R.ColliderDesc, body?: R.RigidBody) {
    const collider = this.world.createCollider(
      desc.setActiveEvents(R.ActiveEvents.COLLISION_EVENTS),
      body,
    )
    this.names.set(collider.handle, id)
    this.solids.set(id, collider)
  }
  build() {
    const h = FIELD / 2,
      t = 0.05,
      z = WALL_HEIGHT / 2
    this.add(
      'floor',
      R.ColliderDesc.cuboid(h, h, t)
        .setTranslation(0, 0, -t)
        .setFriction(0.6)
        .setCollisionGroups(groups(ground)),
    )
    for (const k of [-1, 1]) {
      this.add(
        k > 0 ? 'east' : 'west',
        R.ColliderDesc.cuboid(t, h + 2 * t, z)
          .setTranslation(k * (h + t), 0, z)
          .setCollisionGroups(groups(field)),
      )
      this.add(
        k > 0 ? 'north' : 'south',
        R.ColliderDesc.cuboid(h, t, z)
          .setTranslation(0, k * (h + t), z)
          .setCollisionGroups(groups(field)),
      )
    }
    for (const o of this.spec.objects) {
      const desc = o.fixed
        ? R.RigidBodyDesc.fixed()
        : R.RigidBodyDesc.dynamic()
            .setCcdEnabled(true)
            .setAngularDamping(1.6)
            .setLinearDamping(0.28)
      const b = this.world.createRigidBody(desc.setTranslation(...o.position))
      this.bodies.set(o.id, b)
      this.add(
        o.id,
        shape(o)
          .setMass(o.fixed ? 0 : o.mass)
          .setCollisionGroups(groups(o.fixed ? field : movable)),
        b,
      )
    }
    const rest = restBodies(this.spec)
    for (const j of this.spec.links) {
      const parent = this.bodies.get(j.parent),
        pose = rest.find((b) => b.id === j.id)
      if (!parent || !pose) throw Error('Unknown joint parent')
      const [x, y, z, w] = pose.rotation
      const body = this.world.createRigidBody(
        R.RigidBodyDesc.dynamic()
          .setTranslation(...pose.position)
          .setRotation({ x, y, z, w })
          .setCcdEnabled(true),
      )
      this.bodies.set(j.id, body)
      this.add(
        j.id,
        shape(linkVolume(j))
          .setCollisionGroups(groups(robot, field | ground | movable))
          .setMass(j.mass),
        body,
      )
      this.joints.push(connect(this.world, j, parent, body))
    }
    for (const v of this.spec.colliders) {
      const mask = (v.filter === 'objects' ? 0 : field) | (v.filter === 'field' ? 0 : movable)
      this.add(
        v.id,
        shape(v)
          .setTranslation(...v.position)
          .setDensity(0)
          .setSensor(v.sensor)
          .setCollisionGroups(groups(robot, mask)),
        this.bodies.get(v.parent),
      )
    }
  }
  sense(): Reading[] {
    const q = quaternion(this.chassis.rotation())
    return this.spec.probes.map((s) => {
      if (s.kind === 'touch') {
        const c = this.solids.get(s.collider)
        if (!c) throw Error('Missing touch collider')
        let pressed = false
        this.world.intersectionPairsWith(c, () => {
          pressed = true
        })
        const origin = tuple(c.translation())
        return { id: s.id, kind: s.kind, origin, end: origin, value: Number(pressed) }
      }
      const origin = plus(tuple(this.chassis.translation()), rotate(q, s.position))
      const direction = rotate(q, unit(s.direction))
      const ray = new R.Ray(vec(origin), vec(direction))
      let value: number | null = null
      for (const c of this.solids.values()) {
        if (c.collisionGroups() >>> 16 === robot) continue
        const distance = c.castRay(ray, s.range, true)
        if (distance >= 0 && distance <= (value ?? s.range)) value = distance
      }
      return {
        id: s.id,
        kind: s.kind,
        value,
        origin,
        end: plus(origin, direction, value ?? s.range),
      }
    })
  }
  read(force: Vector = [0, 0, 0], torque = 0): PhysicalState {
    const collisions: Collision[] = [],
      contacts: Vector[] = []
    const names = this.names
    this.queue.drainCollisionEvents((i, j, started) => {
      const a = names.get(i),
        b = names.get(j)
      if (a && b && collisions.length < 64) collisions.push({ a, b, started })
    })
    for (const c of this.solids.values()) {
      this.world.contactPairsWith(c, (d) => {
        if (c.handle >= d.handle || contacts.length >= 32) return
        this.world.contactPair(c, d, (m) => {
          for (let i = 0; i < m.numSolverContacts() && contacts.length < 32; i++) {
            const p = m.solverContactPoint(i)
            if (p) contacts.push(tuple(p))
          }
        })
      })
    }
    let active = 0
    const bodies = Array.from(this.bodies, ([id, b]) => {
      const { x, y, z, w } = b.rotation()
      if (b.isDynamic() && !b.isSleeping()) active++
      return {
        id,
        position: tuple(b.translation()),
        rotation: [x, y, z, w] as [number, number, number, number],
        velocity: tuple(b.linvel()),
        asleep: b.isSleeping(),
      }
    })
    return {
      joints: this.joints.map((j) => j.read()),
      readings: this.sense(),
      bodies,
      force,
      torque,
      contacts,
      collisions,
      active,
      colliders: this.solids.size,
    }
  }
  step(target: Motion, commands: ReadonlyMap<string, number>): Solution {
    for (const j of this.joints) j.drive(commands)
    const b = this.chassis,
      p = this.spec,
      m = this.config.mass
    const v = b.velocityAtPoint(b.translation())
    const dx = target.x - v.x,
      dy = target.y - v.y
    const scale = Math.min(
      m / 0.055,
      Math.min(p.force, p.grip * m * 9.81) / Math.max(1e-12, Math.hypot(dx, dy)),
    )
    const force: Vector = [dx * scale, dy * scale, 0]
    const torque = clamp(((target.turn - b.angvel().z) * this.inertia) / 0.045, p.torque)
    b.resetForces(false)
    b.resetTorques(false)
    b.addForce(vec(force), Math.hypot(...force) > 0.001)
    b.addTorque({ x: 0, y: 0, z: torque }, Math.abs(torque) > 0.001)
    this.world.step(this.queue)
    const at = b.translation(),
      q = b.rotation(),
      velocity = b.velocityAtPoint(at)
    this.heading += wrap(2 * Math.atan2(q.z, q.w) - this.heading)
    return {
      pose: { x: at.x, y: at.y, heading: this.heading },
      velocity: { x: velocity.x, y: velocity.y, turn: b.angvel().z },
      physics: this.read(force, torque),
    }
  }
  free() {
    this.queue.free()
    this.world.free()
  }
}
export class RapierBackend implements Backend {
  #scene?: Scene
  #spec?: PhysicsSpec
  readonly version = R.version()
  stepMs = 0
  #clock?: () => number
  constructor(spec?: PhysicsSpec, clock?: () => number) {
    this.#clock = clock
    this.#spec = spec && JSON.parse(JSON.stringify(validatePhysics(spec)))
  }
  reset(config: RobotConfig) {
    const next = new Scene(validateConfig(config), validatePhysics(this.#spec ?? defaults(config)))
    let first: PhysicalState
    try {
      first = next.read()
    } catch (e) {
      next.free()
      throw e
    }
    this.stepMs = 0
    this.dispose()
    this.#scene = next
    return first
  }
  get mass() {
    return this.#scene?.chassis.mass()
  }
  step(target: Motion, commands: ReadonlyMap<string, number> = new Map()) {
    if (!this.#scene) throw Error('Initialize the physical world first')
    const before = this.#clock?.() ?? 0
    const result = this.#scene.step(target, commands)
    this.stepMs = (this.#clock?.() ?? 0) - before
    return result
  }
  dispose() {
    this.#scene?.free()
    this.#scene = undefined
  }
}
