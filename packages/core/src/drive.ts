import type { RobotConfig } from './config.ts'
// SI units. Body commands are positive forward, left, counterclockwise.
export type Dimensions = Readonly<{ width: number; length: number; height: number }>
export const DEFAULT_SIZE: Dimensions = { width: 0.45, length: 0.45, height: 0.145 }
export const LIMITS = { width: [0.25, 0.6], length: [0.25, 0.6], height: [0.11, 0.357] } as const
export const RADIUS = 0.05
export const TRACK_INSET = 0.032
export const AXLE_INSET = 0.065
export const MAX_SPEED = 1.8
export const MAX_TURN = Math.PI
export const ZERO = { forward: 0, left: 0, turn: 0 } as const
export type Drive = Readonly<Record<keyof typeof ZERO, number>>
export type Pose = Readonly<{ x: number; y: number; heading: number }>
export type Wheels = readonly [number, number, number, number]

export function validateSize(size: Dimensions): Dimensions {
  for (const key of Object.keys(LIMITS) as (keyof Dimensions)[]) {
    const [min, max] = LIMITS[key]
    if (!Number.isFinite(size[key]) || size[key] < min || size[key] > max)
      throw new RangeError(`${key} must be between ${min} and ${max} m`)
  }
  return { ...size }
}
export function clamp(x: number, limit: number) {
  return Math.min(limit, Math.max(-limit, x))
}
export function normalize({ forward, left, turn }: Drive): Drive {
  if (![forward, left, turn].every(Number.isFinite)) throw new RangeError('Expected finite input')
  return { forward: clamp(forward, 1), left: clamp(left, 1), turn: clamp(turn, 1) }
}
type Geometry = Dimensions & Partial<Pick<RobotConfig, 'track' | 'wheelbase' | 'radius'>>
function lever(size: Geometry) {
  if (size.track !== undefined && size.wheelbase !== undefined)
    return (size.track + size.wheelbase) / 2
  return (size.width + size.length) / 2 - TRACK_INSET - AXLE_INSET
}
// X-pattern rollers. Positive wheel rate drives forward. Order FL, FR, RL, RR.
export function inverse({ forward: f, left: l, turn }: Drive, size: Geometry): Wheels {
  const radius = size.radius ?? RADIUS
  const yaw = lever(size) * turn
  return [
    (f - l - yaw) / radius,
    (f + l + yaw) / radius,
    (f + l - yaw) / radius,
    (f - l + yaw) / radius,
  ]
}
export function forward([fl, fr, rl, rr]: Wheels, size: Geometry): Drive {
  const k = (size.radius ?? RADIUS) / 4
  return {
    forward: (fl + fr + rl + rr) * k,
    left: (-fl + fr + rl - rr) * k,
    turn: ((-fl + fr - rl + rr) * k) / lever(size),
  }
}
export function mapWheels(fn: (i: 0 | 1 | 2 | 3) => number): Wheels {
  return [fn(0), fn(1), fn(2), fn(3)]
}
export function normalizedPowers(values: Wheels): Wheels {
  if (values.length !== 4 || !values.every(Number.isFinite))
    throw new RangeError('Expected four finite motor powers')
  const scale = Math.max(1, ...values.map(Math.abs))
  return mapWheels((i) => values[i] / scale)
}
export function wheelRates(input: Drive, size: Dimensions | RobotConfig): Wheels {
  const { forward, left, turn } = normalize(input)
  const speed = 'maxLinear' in size ? size.maxLinear : MAX_SPEED
  const yaw = 'maxTurn' in size ? size.maxTurn : MAX_TURN
  const limit = 'motorSpeed' in size ? size.motorSpeed / size.ratio : MAX_SPEED / RADIUS
  const scale = speed / Math.max(1, Math.hypot(forward, left))
  const requested = inverse(
    { forward: forward * scale, left: left * scale, turn: turn * yaw },
    size,
  )
  const powers = normalizedPowers(mapWheels((i) => requested[i] / limit))
  return mapWheels((i) => powers[i] * limit)
}
export function robotVelocity(x: number, y: number, heading: number) {
  const c = Math.cos(heading),
    s = Math.sin(heading)
  return { forward: y * c - x * s, left: -x * c - y * s }
}
export function worldVelocity({ forward, left }: Drive, heading: number) {
  const c = Math.cos(heading),
    s = Math.sin(heading)
  return { x: -left * c - forward * s, y: forward * c - left * s }
}
