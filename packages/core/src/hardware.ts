import { type Direction, ids, type RobotConfig, type ZeroPower } from './config.ts'
import { clamp, mapWheels, type Wheels } from './drive.ts'

export interface MotorCommand {
  name: string
  power: number
  zeroPower?: ZeroPower
}
export interface MotorReading extends MotorCommand {
  direction: Direction
  zeroPower: ZeroPower
  velocityRadSec: number
  encoderTicks: number
}
export interface HardwareState {
  imu: { name: 'imu'; headingRad: number }
  motors: readonly MotorReading[]
}
export function hardware(
  c: RobotConfig,
  powers: Wheels,
  rates: Wheels,
  encoders: Wheels,
  headingRad: number,
  policies?: readonly ZeroPower[],
): HardwareState {
  return {
    imu: { name: 'imu', headingRad },
    motors: mapMotorReadings(c, powers, rates, encoders, policies),
  }
}
function mapMotorReadings(
  c: RobotConfig,
  powers: Wheels,
  rates: Wheels,
  encoders: Wheels,
  policies?: readonly ZeroPower[],
) {
  return ids.map((id, i) => ({
    ...c.motors[id],
    zeroPower: policies?.[i] ?? c.zeroPower,
    power: powers[i] ?? 0,
    velocityRadSec: (rates[i] ?? 0) * c.ratio,
    encoderTicks: encoders[i] ?? 0,
  }))
}
export function respond(
  previous: Wheels,
  target: Wheels,
  c: RobotConfig,
  dt: number,
  policies?: readonly ZeroPower[],
): Wheels {
  return mapWheels((i) => {
    const v = previous[i],
      goal = target[i]
    const coast = goal === 0 && (policies?.[i] ?? c.zeroPower) === 'coast'
    const stopping = v * goal < 0 || Math.abs(v) > Math.abs(goal)
    const cap = ((stopping ? c.decel : c.accel) * dt) / c.radius
    const fraction = -Math.expm1(-dt / (coast ? c.coast : c.response))
    // Budget the part of a reversal tick after the zero crossing at the acceleration limit.
    const delta = (goal - v) * fraction
    let budget = cap
    if (v * goal < 0 && Math.abs(v) < cap) {
      const timeToZero = (Math.abs(v) * c.radius) / c.decel
      budget = Math.abs(v) + ((dt - timeToZero) * c.accel) / c.radius
    }
    const next = v + clamp(delta, budget)
    return goal === 0 && Math.abs(next) < 1e-5 ? 0 : next
  })
}
