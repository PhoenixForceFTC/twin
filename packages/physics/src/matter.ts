import R from '@dimforge/rapier3d-compat'
import { matter, orientation, type Rocker, type Entity } from '@twin/core'
import { vec } from './joints.ts'

const zero = { x: 0, y: 0, z: 0 }
const identity = { ...zero, w: 1 }
export function physicalWorld(
  dt = matter.tick.value,
  iterations = matter.solverIterations.value,
  ccd = matter.ccdSubsteps.value,
) {
  const world = new R.World({ x: 0, y: 0, z: -matter.gravity.value })
  world.timestep = dt
  world.integrationParameters.normalizedAllowedLinearError = matter.allowedError.value
  world.integrationParameters.normalizedPredictionDistance = matter.prediction.value
  world.numSolverIterations = iterations
  world.maxCcdSubsteps = ccd
  return world
}
export const standardAir = {
  drag: matter.drag.value,
  lift: matter.lift.value,
  angularDamping: matter.angularDamping.value,
  linearDamping: matter.linearDamping.value,
  rolling: matter.rolling.value,
  slidingRatio: matter.dynamicFriction.value / matter.staticFriction.value,
  slipSpeed: matter.slipSpeed.value,
}
export type BallSettings = typeof standardAir
export function settings(overrides: Partial<BallSettings>) {
  const model = { ...standardAir, ...overrides }
  for (const k of Object.keys(standardAir) as (keyof BallSettings)[]) {
    const limit = k === 'angularDamping' || k === 'linearDamping' ? 10 : 1
    if (!Number.isFinite(model[k]) || model[k] < 0 || model[k] > limit)
      throw RangeError(`Invalid ball setting ${k}`)
  }
  if (model.drag && model.linearDamping) throw RangeError('Choose drag or linear damping')
  return model
}

export function shell(
  world: R.World,
  o: Pick<Entity, 'size' | 'position' | 'friction' | 'restitution' | 'mass'>,
  model: BallSettings,
) {
  const r = o.size[0] / 2,
    inertia = matter.shellFactor.value * o.mass * r * r
  const area = Math.PI * r * r
  const body = world.createRigidBody(
    R.RigidBodyDesc.dynamic()
      .setTranslation(...o.position)
      .setCcdEnabled(true)
      .setLinearDamping(model.linearDamping)
      .setAngularDamping(model.angularDamping),
  )
  const desc = R.ColliderDesc.ball(r)
    .setFriction(o.friction)
    .setRestitution(o.restitution)
    .setMassProperties(o.mass, zero, { x: inertia, y: inertia, z: inertia }, identity)
  function apply() {
    if (!body.isDynamic() || body.isSleeping()) return
    body.resetForces(false)
    body.resetTorques(false)
    const v = body.linvel(),
      w = body.angvel()
    const linearSpeed = Math.hypot(v.x, v.y, v.z)
    // Hard CCD alone can leave several millimetres of transient penetration
    // on a thin panel. Predict one swept interval on fast flights only.
    const travel = linearSpeed * world.timestep
    body.setSoftCcdPrediction(travel > r * matter.sweptRadiusFraction.value ? travel : 0)
    const drag = area * model.drag * linearSpeed
    const spin = area * model.lift * r
    body.addForce(
      {
        x: -drag * v.x + spin * (w.y * v.z - w.z * v.y),
        y: -drag * v.y + spin * (w.z * v.x - w.x * v.z),
        z: -drag * v.z + spin * (w.x * v.y - w.y * v.x),
      },
      false,
    )
    const collider = body.collider(0)
    // Rapier has one Coulomb coefficient. Select its regime from last step's
    // fastest tangential contact, including surface motion at the contact point.
    let slipping = false,
      supported = false
    world.contactPairsWith(collider, (other) => {
      world.contactPair(collider, other, (m) => {
        if (!m.numSolverContacts()) return
        const p = m.solverContactPoint(0)
        if (!p) return
        const a = body.velocityAtPoint(p),
          b = other.parent()?.velocityAtPoint(p) ?? zero
        const x = a.x - b.x,
          y = a.y - b.y,
          z = a.z - b.z,
          n = m.normal()
        const vn = x * n.x + y * n.y + z * n.z
        if (x * x + y * y + z * z - vn * vn > model.slipSpeed ** 2) slipping = true
        if (p.z < body.translation().z && Math.abs(n.z) > matter.supportNormalZ.value)
          supported = true
      })
    })
    collider.setFriction(o.friction * (slipping ? model.slidingRatio : 1))
    // Equivalent rolling moment on near-horizontal supports. Cap the impulse at rest.
    const speed = Math.hypot(w.x, w.y)
    if (supported && !slipping && speed > 0 && model.rolling) {
      const gain = Math.min(
        (model.rolling * o.mass * matter.gravity.value * r) / speed,
        inertia / world.timestep,
      )
      body.addTorque({ x: -gain * w.x, y: -gain * w.y, z: 0 }, false)
    }
  }
  return { body, desc, apply }
}

export function rocker(world: R.World, r: Rocker) {
  const axle = world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(...r.pivot))
  const body = world.createRigidBody(
    R.RigidBodyDesc.dynamic()
      .setTranslation(...r.pivot)
      .setRotation({ ...zero, x: Math.sin(r.initial / 2), w: Math.cos(r.initial / 2) })
      .setAdditionalMassProperties(r.mass, vec(r.center), vec(r.inertia), identity)
      .setCcdEnabled(true),
  )
  const hinge = world.createImpulseJoint(
    R.JointData.revolute(zero, zero, { x: 1, y: 0, z: 0 }),
    axle,
    body,
    true,
  ) as R.RevoluteImpulseJoint
  hinge.setLimits(-r.limit, r.limit)
  hinge.configureMotorModel(R.MotorModel.ForceBased)
  const parts = r.parts.map((v) => {
    const [x, y, z, w] = orientation(v.rotation)
    const [a, b, c] = v.size
    const desc = R.ColliderDesc.cuboid(a / 2, b / 2, c / 2)
      .setTranslation(...v.position)
      .setRotation({ x, y, z, w })
      .setDensity(0)
      .setFriction(matter.panelFriction.value)
      .setRestitution(matter.panelRestitution.value)
    return { id: v.id, desc }
  })
  function apply() {
    const q = body.rotation(),
      angle = 2 * Math.atan2(q.x, q.w)
    // A passive viscous brake. The plunger resists compression only.
    const compression = Math.abs(angle) > r.limit - r.stroke && angle * body.angvel().x > 0
    hinge.configureMotorVelocity(0, r.resistance + (compression ? r.damping : 0))
  }
  return { body, parts, apply }
}
