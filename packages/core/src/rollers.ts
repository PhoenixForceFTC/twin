import type { Vector } from './definition.ts'
import type { PhysicsSpec } from './physics.ts'
import { requireValid, triple, within } from './physics.ts'

// A single linked stage, a gate and a turret-mounted wheel. All distances in m.
// Path runs from reverse outlet through the intake and ends at the yaw axis.
export interface RollerFeed {
  version: 1
  intake: string
  turret: string
  path: Vector[]
  gateAt: number
  handoff: number
  pitch: number
  capacity: number
  pieceKind: string
  diameter: number
  aperture: number
  rubber: number
  sensor: Vector
  sensorRange: number
  wheelRadius: number
  reduction: number
  maxRate: number
  inertia: number
  torque: number
  coast: number
  slip: number
  efficiency: number
  spin: number
  elevation: number
  hoodRange: number
  hoodRate: number
  gateTime: number
  stageRate: number
  stageInertia: number
  stageTorque: number
  stageRatio: number
  stageRadius: number
  traction: number
  ticks: number
  yawCounts: number
  slideLimit: number
  slideRate: number
}
export const rollerChannels = {
  transfer: [-1, 1],
  flywheel: [-1, 1],
  speed: [0, 1],
  gate: [0, 1],
  hood: [0, 1],
  slide: [-1, 1],
} as const
export type RollerChannel = keyof typeof rollerChannels
export const rollerIds = Object.keys(rollerChannels) as RollerChannel[]
export interface Shaft {
  angle: number
  rate: number
  ticks: number
  ticksPerSecond: number
  power: number
}
export interface RollerState {
  commands: Record<RollerChannel, number>
  transfer: Shaft
  wheel: Shaft
  gate: number
  hood: number
  slide: number
  analogTurns: number
  yawTicks: number
  detected: boolean
  jam: boolean
}
export function checkRollers(p: PhysicsSpec, t: RollerFeed, claim: (id: string) => void) {
  rollerIds.forEach(claim)
  const a = p.links.find((j) => j.id === t?.intake),
    b = p.links.find((j) => j.id === t?.turret)
  requireValid(
    !p.transport &&
      t?.version === 1 &&
      a?.continuous &&
      a.roller &&
      a.axis[0] === 1 &&
      a.axis[1] === 0 &&
      a.axis[2] === 0 &&
      a.parent === 'chassis' &&
      b?.kind === 'revolute' &&
      b.drive === 'servo' &&
      b.parent === 'chassis' &&
      b.roller &&
      b.axis[0] === 0 &&
      b.axis[1] === 0 &&
      b.axis[2] === 1 &&
      typeof t.pieceKind === 'string' &&
      /^[A-Za-z][\w.-]{0,47}$/.test(t.pieceKind) &&
      Array.isArray(t.path) &&
      t.path.length >= 3 &&
      t.path.length <= 32 &&
      t.path.every((v) => triple(v, 1) && v[2] >= 0) &&
      triple(t.sensor, 1),
    'Check roller feed joints, sensor and path',
  )
  let length = 0
  for (const [i, v] of t.path.entries()) {
    const prev = t.path[i - 1]
    if (!prev) continue
    const distance = Math.hypot(v[0] - prev[0], v[1] - prev[1], v[2] - prev[2])
    requireValid(distance > 0.001, 'Degenerate roller path')
    length += distance
  }
  const end = t.path.at(-1)
  requireValid(
    b &&
      end &&
      end[0] === b.anchor[0] &&
      end[1] === b.anchor[1] &&
      Number.isInteger(t.capacity) &&
      within(t.capacity, 1, 4) &&
      within(t.diameter, 0.03, 0.1) &&
      within(t.pitch, t.diameter, 0.2) &&
      within(t.handoff, 0.01, t.gateAt) &&
      within(t.gateAt, t.pitch * (t.capacity - 1), length - 0.001) &&
      within(t.aperture, t.diameter, 0.5) &&
      within(t.elevation, 0.1, Math.PI / 2) &&
      within(t.hoodRange, 0.01, t.elevation) &&
      [t.traction, t.efficiency].every((n) => within(n, 0.01, 1)) &&
      within(t.slip, 0, 0.99) &&
      within(t.spin, 0, 1) &&
      [t.rubber, t.stageRadius, t.wheelRadius, t.sensorRange].every((n) => within(n, 0.005, 0.3)) &&
      [t.inertia, t.stageInertia].every((n) => within(n, 1e-7, 1)) &&
      [
        t.torque,
        t.coast,
        t.reduction,
        t.stageTorque,
        t.stageRatio,
        t.slideLimit,
        t.slideRate,
        t.gateTime,
        t.hoodRate,
      ].every((n) => within(n, 0.01, 100)) &&
      [t.maxRate, t.stageRate].every((n) => within(n, 1, 1500)) &&
      t.maxRate * t.wheelRadius * (1 - t.slip) <= 25 &&
      t.stageRate * t.stageRadius * t.traction <= 5 &&
      a.speed * t.rubber * t.traction <= 5 &&
      [t.ticks, t.yawCounts].every((n) => within(n, 1, 100000)),
    'Invalid roller feed calibration',
  )
}
