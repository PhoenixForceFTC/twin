import { DEFAULT_SIZE, LIMITS, validateSize, type Dimensions } from './drive.ts'
export const ids = ['fl', 'fr', 'rl', 'rr'] as const
export type Id = (typeof ids)[number]
export type Direction = 1 | -1
export type ZeroPower = 'brake' | 'coast'
export interface MotorConfig {
  name: string
  direction: Direction
}
export const parameters = {
  width: ['Width', 'm', ...LIMITS.width],
  length: ['Length', 'm', ...LIMITS.length],
  height: ['Height', 'm', ...LIMITS.height],
  mass: ['Mass', 'kg', 0.1, 100],
  radius: ['Wheel radius', 'm', 0.025, 0.08],
  track: ['Track width', 'm', 0.16, 0.536],
  wheelbase: ['Wheelbase', 'm', 0.1, 0.55],
  maxLinear: ['Max linear', 'm/s', 0.05, 5],
  maxTurn: ['Max yaw', 'rad/s', 0.1, 12],
  motorSpeed: ['Motor limit', 'rad/s', 1, 2000],
  ticks: ['Ticks / rev', 'ticks', 1, 100000],
  ratio: ['Reduction', 'motor / wheel', 1, 200],
  accel: ['Acceleration', 'm/s²', 0.1, 40],
  decel: ['Deceleration', 'm/s²', 0.1, 40],
  response: ['Response', 's', 0.005, 2],
  coast: ['Coast time', 's', 0.02, 10],
} as const
export type RobotConfig = Record<keyof typeof parameters, number> & {
  version: 1
  name: string
  zeroPower: ZeroPower
  motors: Record<Id, MotorConfig>
}
export const starter: RobotConfig = {
  version: 1,
  name: 'Mecanum Bot',
  ...DEFAULT_SIZE,
  mass: 12,
  radius: 0.05,
  track: 0.386,
  wheelbase: 0.32,
  maxLinear: 1.8,
  maxTurn: Math.PI,
  motorSpeed: 360,
  ticks: 28,
  ratio: 10,
  accel: 4,
  decel: 6,
  response: 0.08,
  coast: 0.65,
  zeroPower: 'brake',
  motors: {
    fl: { name: 'frontLeft', direction: 1 },
    fr: { name: 'frontRight', direction: 1 },
    rl: { name: 'rearLeft', direction: 1 },
    rr: { name: 'rearRight', direction: 1 },
  },
}
export function validateConfig(value: unknown): RobotConfig {
  if (!value || typeof value !== 'object' || !('version' in value) || value.version !== 1)
    throw new RangeError('Expected a version 1 profile')
  const c = value as RobotConfig
  if (typeof c.name !== 'string' || !c.name.trim() || c.name.length > 32)
    throw new RangeError('Robot name must contain 1–32 characters')
  for (const k of Object.keys(parameters) as (keyof typeof parameters)[]) {
    const [label, unit, min, max] = parameters[k]
    if (!Number.isFinite(c[k]) || c[k] < min || c[k] > max)
      throw new RangeError(`${label} must be ${min}–${max} ${unit}`)
  }
  if (!Number.isInteger(c.ticks)) throw new RangeError('Encoder resolution must be a whole number')
  if (c.track + 0.064 > c.width + 1e-9)
    throw new RangeError('Track plus 0.064 m must fit within width')
  if (
    c.wheelbase + 2 * c.radius > c.length + 1e-9 ||
    c.wheelbase < 2 * c.radius ||
    c.height < 2 * c.radius
  )
    throw new RangeError('Wheel diameter must fit height, wheelbase and length minus wheelbase')
  if (c.zeroPower !== 'coast' && c.zeroPower !== 'brake')
    throw new RangeError('Choose brake or coast')
  if (c.coast < c.response) throw new RangeError('Coast time must be at least the response time')
  const names = new Set(['imu'])
  const motors = { ...c.motors }
  for (const id of ids) {
    const m = c.motors?.[id]
    if (
      !m ||
      typeof m.name !== 'string' ||
      !/^[a-zA-Z][\w.-]{0,31}$/.test(m.name) ||
      names.has(m.name)
    )
      throw new RangeError('Use unique motor IDs starting with a letter (32 max, imu reserved)')
    if (m.direction !== 1 && m.direction !== -1) throw new RangeError('Invalid motor direction')
    names.add(m.name)
    motors[id] = Object.freeze({ ...m })
  }
  return Object.freeze({ ...c, name: c.name.trim(), motors: Object.freeze(motors) })
}
export function resized(c: RobotConfig, size: Dimensions) {
  const { width, length, height } = validateSize(size)
  return validateConfig({
    ...c,
    width,
    length,
    height,
    track: Math.min(c.track, width - 0.064),
    wheelbase: Math.min(c.wheelbase, length - 2 * c.radius),
  })
}
