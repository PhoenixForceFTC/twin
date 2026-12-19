import R from '@dimforge/rapier3d-compat'
import {
  DT,
  clamp,
  plus,
  rotate,
  unit,
  multiply,
  type JointState,
  type Link,
  type Quaternion,
  type Vector,
} from '@twin/core'

export const vec = ([x, y, z]: Vector) => ({ x, y, z })
export const tuple = (p: R.Vector): Vector => [p.x, p.y, p.z]
export const quaternion = ({ x, y, z, w }: R.Rotation): Quaternion => [x, y, z, w]
const dot = ([x, y, z]: Vector, b: Vector) => x * b[0] + y * b[1] + z * b[2]
const neutral = { x: 0, y: 0, z: 0, w: 1 }
export function connect(world: R.World, j: Link, parent: R.RigidBody, child: R.RigidBody) {
  const a = vec(j.anchor),
    b = vec(j.childAnchor),
    u = unit(j.axis)
  const data =
    j.kind === 'fixed'
      ? R.JointData.fixed(a, neutral, b, neutral)
      : j.kind === 'prismatic'
        ? R.JointData.prismatic(a, b, vec(u))
        : R.JointData.revolute(a, b, vec(u))
  const joint = world.createImpulseJoint(data, parent, child, true)
  joint.setContactsEnabled(false)
  const motor =
    j.kind === 'fixed' ? null : (joint as R.RevoluteImpulseJoint | R.PrismaticImpulseJoint)
  if (motor) {
    // Rapier hinge stops wrap at ±π. Wider servos use the unwrapped
    // position feedback below, with bounded targets on the chosen winding.
    if (!j.continuous && j.min >= -Math.PI && j.max <= Math.PI) motor.setLimits(j.min, j.max)
    motor.configureMotorModel(R.MotorModel.ForceBased)
    motor.setMotorMaxForce(j.effort)
  }
  let position = j.kind === 'fixed' ? 0 : j.initial,
    command = motor ? j.target : 0
  function drive(commands: ReadonlyMap<string, number>) {
    if (!motor) return
    command = clamp(commands.get(j.id) ?? j.target, 1)
    let speed = command * j.speed * j.direction
    if (j.drive === 'servo') {
      command = Math.max(0, command)
      const target = j.min + command * (j.max - j.min)
      speed = clamp((target - position) * 20, j.speed)
    }
    // Zero damping can still leave a velocity constraint in Rapier. Coasting
    // removes its impulse budget while keeping the physical joint and limits.
    const coast = j.drive === 'motor' && command === 0 && !j.brake
    motor.setMotorMaxForce(coast ? 0 : j.effort)
    motor.configureMotorVelocity(speed, j.kind === 'prismatic' ? 80 : 3)
  }
  function read(): JointState {
    const [x, y, z, w] = quaternion(parent.rotation())
    const inverse: Quaternion = [-x, -y, -z, w]
    const q = quaternion(child.rotation())
    const previous = position
    if (j.kind === 'revolute') {
      const [a, b, c, d] = multiply(inverse, q)
      const delta = 2 * Math.atan2(dot([a, b, c], u), d) - position
      position += Math.atan2(Math.sin(delta), Math.cos(delta))
    } else if (j.kind === 'prismatic') {
      const end = plus(tuple(child.translation()), rotate(q, j.childAnchor))
      const local = rotate(inverse, plus(end, tuple(parent.translation()), -1))
      position = dot(plus(local, j.anchor, -1), u)
    }
    const limit =
      j.continuous || !motor
        ? 0
        : position <= j.min + 0.001
          ? -1
          : position >= j.max - 0.001
            ? 1
            : 0
    const velocity = (position - previous) / DT
    return {
      id: j.id,
      kind: j.kind,
      drive: motor ? j.drive : null,
      position,
      velocity,
      command,
      limit,
      shaftRate: j.drive === 'motor' ? velocity * j.ratio : 0,
      encoder:
        motor && j.drive === 'motor'
          ? ((position - j.initial) * j.ratio * j.ticks) / (2 * Math.PI)
          : 0,
    }
  }
  return { drive, read }
}
