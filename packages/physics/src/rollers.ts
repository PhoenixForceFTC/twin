import R from '@dimforge/rapier3d-compat'
import {
  DT,
  axisRotation,
  clamp,
  matter,
  plus,
  rotate,
  type JointState,
  type Inventory,
  type RollerFeed,
  type RollerState,
  type Shaft,
  type Vector,
} from '@twin/core'
import { tuple, vec, quaternion } from './joints.ts'
import { PieceHandler, movableGroup } from './transport.ts'

const tau = 2 * Math.PI
const zero: Vector = [0, 0, 0]
const distance = (a: Vector, b: Vector) => Math.hypot(...plus(a, b, -1))
const shaft = (): Shaft => ({ angle: 0, rate: 0, power: 0, ticks: 0, ticksPerSecond: 0 })
const slew = (x: number, target: number, speed: number) => x + clamp(target - x, speed * DT)

// Output-side linear torque/speed model. The analytic update avoids instability
// on a light shaft. Encoder samples remain motor-side. FLOAT uses viscous drag.
export function motor(
  s: Shaft,
  power: number,
  free: number,
  stall: number,
  inertia: number,
  coast = 0,
) {
  const before = s.rate
  s.power = power
  const time = power === 0 && coast ? coast : (inertia * free) / stall
  s.rate += (power * free - before) * -Math.expm1(-DT / time)
  s.angle += (DT * (before + s.rate)) / 2
}
function encoder(s: Shaft, counts: number) {
  return { ...s, ticks: (s.angle * counts) / tau, ticksPerSecond: (s.rate * counts) / tau }
}

type Ball = Inventory['held'][number] & { s: number; offset: Vector; entry: number }
export class RollerTrain extends PieceHandler<RollerFeed, Ball> {
  // The rigid 40 mm core supplies normal contact. Integrate the compliant
  // rubber surface separately: the solver caps spin at π/4 per tick.
  intakePower = 0
  rubber = shaft()
  intakeJoint(j: JointState, yawTicks: number) {
    const a = this.rubber
    return {
      ...j,
      position: a.angle * this.intake.direction,
      velocity: a.rate * this.intake.direction,
      command: this.intakePower,
      shaftRate: a.rate * this.intake.ratio,
      encoder: yawTicks,
    }
  }
  get intake() {
    const link = this.robot.links.find((j) => j.id === this.spec.intake)
    if (!link) throw Error('Missing intake')
    return link
  }
  wheel = shaft()
  transfer = shaft()
  gate = 0
  hood = 0
  slide = 0
  jam = false
  commands = { transfer: 0, flywheel: 0, speed: 0, gate: 0, hood: 0, slide: 0 }
  // Piecewise-linear guide in chassis coordinates. The last segment turns
  // with the solved turret, starting on its axis.
  arc = this.spec.path.reduce<number[]>((a, v, i, path) => {
    const prev = path[i - 1]
    a.push(prev ? (a[i - 1] ?? 0) + distance(v, prev) : 0)
    return a
  }, [])
  throat = this.arc.at(-1) ?? 0
  at(s: number): Vector {
    for (const [i, end] of this.arc.entries()) {
      const start = this.arc[i - 1],
        a = this.spec.path[i - 1],
        b = this.spec.path[i]
      if (start !== undefined && a && b && s <= end)
        return plus(a, plus(b, a, -1), (s - start) / (end - start))
    }
    return this.spec.path.at(-1) ?? zero
  }
  sense(yaw: number): RollerState {
    const t = this.spec
    const origin = plus(
      tuple(this.chassis.translation()),
      rotate(quaternion(this.chassis.rotation()), t.sensor),
    )
    const ray = new R.Ray(vec(origin), vec(rotate(quaternion(this.chassis.rotation()), [-1, 0, 0])))
    const detected = this.pieces.some(
      (e) => this.body(e.id).collider(0).castRay(ray, t.sensorRange, true) >= 0,
    )
    return {
      commands: { ...this.commands },
      transfer: encoder(this.transfer, t.ticks * t.stageRatio),
      wheel: encoder(this.wheel, t.ticks * t.reduction),
      gate: this.gate,
      hood: this.hood,
      slide: this.slide,
      analogTurns: (1 - ((this.slide / tau) % 1)) % 1,
      yawTicks:
        ((yaw - (this.robot.links.find((j) => j.id === t.turret)?.initial ?? 0)) * t.yawCounts) /
        tau,
      jam: this.jam,
      detected,
    }
  }
  drive(commands: ReadonlyMap<string, number>) {
    const t = this.spec,
      c = this.commands
    c.transfer = commands.get('transfer') ?? 0
    c.flywheel = commands.get('flywheel') ?? 0
    c.speed = commands.get('speed') ?? 0
    c.gate = commands.get('gate') ?? 0
    c.hood = commands.get('hood') ?? 0
    c.slide = commands.get('slide') ?? 0
    this.gate = slew(this.gate, c.gate, 1 / t.gateTime)
    this.hood = slew(this.hood, c.hood * t.hoodRange, t.hoodRate)
    this.slide = Math.max(0, Math.min(t.slideLimit, this.slide + c.slide * t.slideRate * DT))
    const demand = c.speed
      ? clamp(c.speed + 2 * (c.speed - this.wheel.rate / t.maxRate), 1)
      : c.flywheel
    motor(this.wheel, demand, t.maxRate, t.torque, t.inertia, t.coast)
    // Reflected nip load at obstruction. Positive slip remains possible.
    const load = this.jam ? 3 : 1
    motor(this.transfer, c.transfer, t.stageRate / load, t.stageTorque, t.stageInertia)
    const j = this.intake
    this.intakePower = commands.get(j.id) ?? 0
    motor(this.rubber, this.intakePower, j.speed / load, j.effort, (j.mass * t.rubber ** 2) / 2)
  }
  // One inelastic nip impulse. Include ball rotation in the energy debit and
  // cap against remaining wheel energy even for a heavy experimental ball.
  shot(body: R.RigidBody) {
    const t = this.spec,
      r = body.collider(0).radius()
    const mass = body.mass() * (1 + matter.shellFactor.value * t.spin ** 2)
    const speed = Math.min(
      this.wheel.rate * t.wheelRadius * (1 - t.slip),
      this.wheel.rate * Math.sqrt((t.inertia * t.efficiency) / mass),
    )
    this.wheel.rate = Math.sqrt(
      Math.max(0, this.wheel.rate ** 2 - (mass * speed ** 2) / (t.inertia * t.efficiency)),
    )
    return { speed, spin: (speed * t.spin) / r }
  }
  release(body: R.RigidBody, velocity: Vector, spin: Vector) {
    body.setBodyType(R.RigidBodyType.Dynamic, true)
    body.collider(0).setCollisionGroups((movableGroup << 16) | 65535)
    body.setLinvel(vec(velocity), true)
    body.setAngvel(vec(spin), true)
  }
  step(heading: number, commands: ReadonlyMap<string, number>) {
    const t = this.spec,
      b = this.chassis
    this.drive(commands)
    this.changes = []
    this.jam = false
    const origin = tuple(b.translation())
    const az = (angle: number) => axisRotation([0, 0, 1], angle)
    const local = (v: Vector) => rotate(az(-heading), plus(v, origin, -1))
    const world = (v: Vector) => plus(origin, rotate(az(heading), v))
    const intake = this.body(t.intake),
      turret = this.body(t.turret)
    const axle = local(tuple(intake.translation()))
    const rim = -this.intake.direction * this.rubber.rate * t.rubber
    const pull = commands.get(t.intake) ?? 0
    const stage = this.transfer.rate * t.stageRadius * t.traction
    const pitch = t.elevation - this.hood
    const q = quaternion(turret.rotation())
    const axis = rotate(q, [1, 0, 0])
    const direction = rotate(q, [0, -Math.cos(pitch), Math.sin(pitch)])
    const wheel = tuple(turret.translation())
    const contact = plus(
      wheel,
      rotate(q, [0, -Math.sin(pitch), -Math.cos(pitch)]),
      t.wheelRadius + t.diameter / 2 + 0.001,
    )
    const throat = world(this.at(this.throat))
    const end = this.throat + distance(throat, contact)
    // Resolve from the leading end so a stalled ball backs up the train.
    const reverse = stage < -0.001 || (Math.abs(stage) <= 0.001 && pull < 0)
    const order = [...this.slots]
    if (reverse) order.reverse()
    for (const h of order) {
      const body = this.body(h.id)
      const at = body.translation()
      const ahead = this.slots.indexOf(h)
      const front = this.slots[ahead - 1],
        back = this.slots[ahead + 1]
      const old = h.s
      const gateOpen = this.gate >= 0.999
      const speed = old < t.handoff || (old === t.handoff && rim < 0) ? rim * t.traction : stage
      let next = old + speed * DT
      if (Math.abs(speed) < 0.0001) next = old
      if (old < t.handoff && stage <= 0 && speed > 0) next = Math.min(t.handoff, next)
      if (speed > 0 && old <= t.gateAt && !gateOpen) next = Math.min(t.gateAt, next)
      if (speed > 0 && old <= this.throat && this.wheel.rate <= 1)
        next = Math.min(this.throat, next)
      if (front) next = Math.min(next, front.s - t.pitch)
      if (back) next = Math.max(next, back.s + t.pitch)
      next = Math.max(0, Math.min(end, next))
      const eject =
        distance(tuple(at), world(this.at(0))) <
          0.003 + DT * Math.hypot(...tuple(b.velocityAtPoint(at))) &&
        next === 0 &&
        old === 0 &&
        rim < -0.01 &&
        pull < 0
      const shoot =
        old >= this.throat &&
        distance(tuple(at), contact) <
          0.003 + DT * Math.hypot(...tuple(turret.velocityAtPoint(at))) &&
        this.wheel.rate > 1 &&
        stage > 0.001
      if ((shoot || eject) && this.clear(h.id)) {
        const speedSpin = shoot ? this.shot(body) : { speed: -rim * t.traction, spin: 0 }
        const base = (shoot ? turret : b).velocityAtPoint(at)
        const velocity = plus(
          tuple(base),
          shoot ? direction : rotate(az(heading), [0, 1, 0]),
          speedSpin.speed,
        )
        this.release(body, velocity, plus(zero, axis, speedSpin.spin))
        this.slots.splice(ahead, 1)
        if (shoot) this.launched++
        else this.placed++
        this.changes.push({ id: h.id, action: shoot ? 'launch' : 'place' })
        continue
      }
      const target = (s: number) =>
        s <= this.throat
          ? world(
              plus(
                this.at(s),
                h.offset,
                Math.max(0, 1 - Math.abs(s - h.entry) / 0.04) * Math.min(1, s / h.entry),
              ),
            )
          : plus(throat, plus(contact, throat, -1), (s - this.throat) / (end - this.throat))
      const desired = target(next)
      const predicted = plus(desired, tuple(b.velocityAtPoint(vec(desired))), DT)
      const open = this.pathOpen(h.id, predicted)
      // If the chassis moves away from an obstructed carrier, lose grip
      // rather than pulling the piece through a wall or snapping it back.
      if (distance(tuple(at), desired) > t.diameter && this.clear(h.id)) {
        this.release(body, zero, zero)
        this.slots.splice(ahead, 1)
        this.placed++
        this.changes.push({ id: h.id, action: 'place' })
        this.jam = true
        continue
      }
      const blocked =
        !open ||
        shoot ||
        eject ||
        (old === t.handoff && stage <= 0 && rim > 0.01) ||
        (old === next && Math.abs(speed) > 0.001 && (old >= this.throat || speed < 0 || gateOpen))
      if (open) {
        h.s = next
        body.setNextKinematicTranslation(vec(predicted))
      } else body.setNextKinematicTranslation(at)
      const phase = blocked
        ? 'blocked'
        : h.s > t.gateAt
          ? 'feeding'
          : old === h.s
            ? 'stored'
            : 'transfer'
      if (h.phase !== phase && (phase === 'feeding' || phase === 'stored'))
        this.changes.push({ id: h.id, action: phase === 'stored' ? 'store' : 'feed' })
      h.phase = phase
      this.jam ||= blocked
    }
    this.candidate = undefined
    if (pull <= 0 || rim <= 0.01) return
    for (const e of this.pieces) {
      if (
        e.piece?.kind !== t.pieceKind ||
        Math.abs(e.size[0] - t.diameter) > 0.0001 ||
        this.slots.some((h) => h.id === e.id)
      )
        continue
      const body = this.body(e.id),
        p = local(tuple(body.translation()))
      if (
        Math.abs(p[0] - axle[0]) > (t.aperture - t.diameter) / 2 ||
        p[2] > t.diameter * 0.65 ||
        Math.hypot(p[1] - axle[1], p[2] - axle[2]) > t.rubber + t.diameter / 2
      )
        continue
      const s = (t.path[0]?.[1] ?? 0) - p[1]
      if (s <= 0 || s > t.handoff) continue
      this.candidate = e.id
      const last = this.slots.at(-1)
      if (
        this.slots.length >= t.capacity ||
        (last && last.s - s < t.pitch) ||
        !this.pathOpen(e.id, world(this.at(t.handoff)))
      ) {
        this.jam = true
        break
      }
      const slot = [0, 1, 2, 3].find((i) => !this.slots.some((h) => h.slot === i))
      if (slot === undefined) break
      body.setBodyType(R.RigidBodyType.KinematicPositionBased, true)
      // Internal carriers ignore the robot and each other, but can
      // physically push back against another loose piece at the entrance.
      body.collider(0).setCollisionGroups((16 << 16) | movableGroup)
      body.setNextKinematicTranslation(body.translation())
      this.slots.push({
        id: e.id,
        slot,
        phase: 'transfer',
        entry: s,
        s,
        offset: plus(p, this.at(s), -1),
      })
      this.changes.push({ id: e.id, action: 'capture' })
      this.collected++
      this.candidate = undefined
      break
    }
  }
}
