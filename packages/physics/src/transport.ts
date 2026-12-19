import R from '@dimforge/rapier3d-compat'
import {
  HZ,
  energized,
  exitVector,
  storageSlot,
  plus,
  rotate,
  axisRotation,
  type PhysicsSpec,
  type Entity,
  type Vector,
  type Inventory,
  type Transport,
} from '@twin/core'
import { tuple, vec } from './joints.ts'

export const fieldGroup = 2,
  movableGroup = 8
type Held = Inventory['held'][number] & { start: Vector; elapsed: number }
export class PieceHandler<T, S extends Inventory['held'][number]> {
  readonly spec: T
  readonly pieces: Entity[]
  readonly slots: S[] = []
  readonly bodies: Map<string, R.RigidBody>
  readonly solids: Map<string, R.Collider>
  readonly chassis: R.RigidBody
  readonly side: number
  readonly robot: PhysicsSpec
  candidate?: string
  dwell = 0
  changes: Inventory['changes'] = []
  collected = 0
  launched = 0
  placed = 0
  constructor(
    spec: T,
    robot: PhysicsSpec,
    entities: Entity[],
    chassis: R.RigidBody,
    bodies: Map<string, R.RigidBody>,
    solids: Map<string, R.Collider>,
    side: number,
  ) {
    this.side = side
    this.spec = spec
    this.robot = robot
    this.pieces = entities.filter((e) => e.piece && !e.fixed && e.size[0] <= 0.1)
    this.bodies = bodies
    this.solids = solids
    this.chassis = chassis
  }
  snapshot(): Inventory {
    return {
      collected: this.collected,
      launched: this.launched,
      placed: this.placed,
      candidate: this.candidate,
      held: this.slots.map(({ id, slot, phase }) => ({ id, slot, phase })),
      changes: this.changes,
    }
  }
  body(id: string) {
    const body = this.bodies.get(id)
    if (!body) throw Error('Missing piece body')
    return body
  }
  // Check the swept path against field structures when picking up and feeding.
  pathOpen(id: string, to: Vector) {
    const body = this.body(id)
    const start = body.translation()
    const offset = vec(plus(to, tuple(start), -1))
    const ball = body.collider(0).shape
    for (const [key, c] of this.solids) {
      // Include both fixed structures and moving field panels in the sweep.
      if (key === 'floor' || (c.parent() && c.collisionGroups() >>> 16 !== fieldGroup)) continue
      if (c.castShape({ x: 0, y: 0, z: 0 }, ball, start, body.rotation(), offset, 0, 1, false))
        return false
    }
    return true
  }
  // The conveyor replaces internal contacts. Never re-enable a sphere inside a solid.
  clear(id: string) {
    const piece = this.body(id).collider(0)
    const at = piece.translation()
    const r = piece.radius()
    if (Math.max(Math.abs(at.x), Math.abs(at.y)) + r > this.side / 2 || at.z < r - 1e-5)
      return false
    for (const [key, c] of this.solids) {
      if (c === piece || c.isSensor() || this.slots.some((v) => v.id === key)) continue
      if ((piece.contactCollider(c, 0)?.distance ?? 0) < -1e-5) return false
    }
    return true
  }
}
export class Conveyor extends PieceHandler<Transport, Held> {
  step(heading: number, commands: ReadonlyMap<string, number>) {
    const t = this.spec
    const b = this.chassis
    const position = tuple(b.translation())
    const rotation = axisRotation([0, 0, 1], heading)
    const local = (at: Vector) => rotate(axisRotation([0, 0, 1], -heading), plus(at, position, -1))
    const world = (v: Vector) => plus(position, rotate(rotation, v))
    this.changes = []
    const feed = energized(t.feed, this.robot.links, commands)
    const first = this.slots[0]
    for (const h of [...this.slots]) {
      const body = this.body(h.id)
      const storage = storageSlot(t, h.slot)
      if (h === first && h.phase === 'stored' && feed && this.pathOpen(h.id, world(t.origin))) {
        h.phase = 'feeding'
        h.start = storage
        h.elapsed = 0
        this.changes.push({ id: h.id, action: 'feed' })
      }
      const transferring = h.phase === 'transfer'
      if (transferring || (feed && h.phase === 'feeding')) h.elapsed++
      const duration = Math.ceil((transferring ? t.transfer : t.feeding) * HZ)
      const progress = Math.min(1, h.elapsed / duration)
      const target =
        h.phase === 'stored'
          ? storage
          : plus(h.start, plus(transferring ? storage : t.origin, h.start, -1), progress)
      if (progress === 1 && transferring) {
        h.phase = 'stored'
        this.changes.push({ id: h.id, action: 'store' })
      } else if (progress === 1 && feed && (h.phase === 'feeding' || h.phase === 'blocked')) {
        // Commit only after the preceding tick has actually reached the exit.
        const at = body.translation()
        if (
          Math.hypot(...plus(tuple(at), world(t.origin), -1)) <
          0.0015 + Math.hypot(...tuple(b.velocityAtPoint(at))) / HZ
        ) {
          if (this.clear(h.id)) {
            body.setBodyType(R.RigidBodyType.Dynamic, true)
            body.collider(0).setCollisionGroups((movableGroup << 16) | 65535)
            body.setAngvel({ x: 0, y: 0, z: 0 }, true)
            body.setLinvel(
              vec(plus(tuple(b.velocityAtPoint(at)), rotate(rotation, exitVector(t)))),
              true,
            )
            this.slots.shift()
            this.changes.push({ id: h.id, action: t.mode })
            if (t.mode === 'launch') this.launched++
            else this.placed++
            continue
          }
          h.phase = 'blocked'
        }
      }
      body.setNextKinematicTranslation(vec(world(target)))
    }
    const gate = energized(t.intake, this.robot.links, commands)
    let next: string | undefined
    if (gate && this.slots.length < t.capacity) {
      for (const e of this.pieces) {
        if (this.slots.some((h) => h.id === e.id) || this.changes.some((h) => h.id === e.id))
          continue
        const at = local(tuple(this.body(e.id).translation()))
        const delta = rotate(axisRotation([0, 0, 1], -t.yaw), plus(at, t.center, -1))
        if (delta.every((v, i) => Math.abs(v) <= (t.size[i] ?? 0) / 2)) {
          next = e.id
          break
        }
      }
    }
    this.dwell = next && next === this.candidate ? this.dwell + 1 : next ? 1 : 0
    this.candidate = next
    if (!next || this.dwell < Math.ceil(t.dwell * HZ)) return
    const slot = [0, 1, 2, 3].find((i) => !this.slots.some((h) => h.slot === i))
    if (slot === undefined || !this.pathOpen(next, world(storageSlot(t, slot)))) return
    const body = this.body(next)
    body.setBodyType(R.RigidBodyType.KinematicPositionBased, true)
    body.collider(0).setCollisionGroups(0)
    body.setNextKinematicTranslation(body.translation())

    this.slots.push({
      slot,
      id: next,
      phase: 'transfer',
      start: local(tuple(body.translation())),
      elapsed: 0,
    })
    this.changes.push({ id: next, action: 'capture' })
    this.collected++
    this.dwell = 0
    this.candidate = undefined
  }
}
