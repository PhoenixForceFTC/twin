import { ids, starter, resized, validateConfig, type RobotConfig } from './config.ts'
import { hardware, respond, type MotorCommand } from './hardware.ts'
export * from './config.ts'
export * from './hardware.ts'
export * from './recording.ts'
export * from './scenarios.ts'
import {
  DEFAULT_SIZE,
  ZERO,
  clamp,
  forward,
  normalize,
  normalizedPowers,
  mapWheels,
  robotVelocity,
  wheelRates,
  worldVelocity,
  type Drive,
  type Dimensions,
  type Wheels,
  type Pose,
} from './drive.ts'
export * from './drive.ts'

export const HZ = 120
export const DT = 1 / HZ
export const FIELD = 12 * 0.3048
export const WALL_HEIGHT = 0.15
export const SPEEDS = [0.25, 0.5, 1, 1.5, 2] as const
export type Speed = (typeof SPEEDS)[number]

export interface State {
  readonly tick: number
  readonly pose: Pose
  readonly velocity: Readonly<{ x: number; y: number; turn: number }>
  readonly rates: Wheels
  readonly angles: Wheels
  readonly input: Drive
  readonly powers: Wheels
  readonly encoders: Wheels
  readonly command: State['velocity']
  readonly imu: number
}
function initial(): State {
  return {
    tick: 0,
    pose: { x: 0, y: 0, heading: 0 },
    velocity: { x: 0, y: 0, turn: 0 },
    rates: [0, 0, 0, 0],
    angles: [0, 0, 0, 0],
    input: ZERO,
    powers: [0, 0, 0, 0],
    encoders: [0, 0, 0, 0],
    command: { x: 0, y: 0, turn: 0 },
    imu: 0,
  }
}

export function constrain({ x, y, heading }: Pose, size: Dimensions): Pose {
  const c = Math.abs(Math.cos(heading)),
    s = Math.abs(Math.sin(heading))
  return {
    x: clamp(x, (FIELD - c * size.width - s * size.length) / 2),
    y: clamp(y, (FIELD - s * size.width - c * size.length) / 2),
    heading,
  }
}
function integrate(
  state: State,
  input: Drive,
  size: RobotConfig,
  direct: Wheels | null,
  ideal: boolean,
): State {
  const { pose, angles } = state
  const limit = size.motorSpeed / size.ratio
  const requested = wheelRates(input, size)
  const powers = direct ?? mapWheels((i) => requested[i] / limit)
  const targets = mapWheels((i) => powers[i] * limit * size.motors[ids[i]].direction)
  const commanded = forward(targets, size)
  const rates = ideal ? targets : respond(state.rates, targets, size, DT)
  const phase = mapWheels((i) => angles[i] + rates[i] * DT)
  const body = forward(rates, size)
  const delta = body.turn * DT
  const v = worldVelocity(body, pose.heading + delta / 2)
  const next = constrain(
    { x: pose.x + v.x * DT, y: pose.y + v.y * DT, heading: pose.heading + delta },
    size,
  )
  return {
    tick: state.tick + 1,
    pose: next,
    input,
    rates,
    powers,
    angles: phase,
    imu: state.imu + delta,
    encoders: mapWheels((i) => (phase[i] * size.ratio * size.ticks) / (2 * Math.PI)),
    command: { ...worldVelocity(commanded, pose.heading), turn: commanded.turn },
    velocity: { x: (next.x - pose.x) / DT, y: (next.y - pose.y) / DT, turn: body.turn },
  }
}

export class Simulation {
  #size: RobotConfig
  #direct: Wheels | null = null
  #field = false
  #ideal: boolean
  #current = initial()
  #previous = this.#current
  #running = false
  #speed: Speed = 1
  #remainder = 0
  #input: Drive = ZERO

  constructor(
    size: Dimensions | RobotConfig = DEFAULT_SIZE,
    model: 'dynamic' | 'ideal' = 'dynamic',
  ) {
    this.#size = 'version' in size ? validateConfig(size) : resized(starter, size)
    this.#ideal = model === 'ideal'
  }
  get size() {
    return this.#size
  }
  get state() {
    return this.#current
  }
  get running() {
    return this.#running
  }
  get speed() {
    return this.#speed
  }
  set speed(value: Speed) {
    if (!SPEEDS.includes(value)) throw new RangeError('Unsupported playback speed')
    this.#speed = value
  }
  setInput(command: Drive, field = false) {
    const { forward, left, turn } = normalize(command)
    // Normalize before changing reference frames to preserve diagonal direction.
    const norm = Math.max(1, Math.hypot(forward, left))
    this.#input = { forward: forward / norm, left: left / norm, turn }
    this.#direct = null
    this.#field = field
  }
  setPowers(values: Wheels) {
    this.#direct = normalizedPowers(values)
    this.#input = ZERO
    this.#field = false
  }
  setMotors(commands: readonly MotorCommand[]) {
    const names = ids.map((id) => this.size.motors[id].name)
    const values = new Map(commands.map((c) => [c.name, c.power]))
    if (values.size !== commands.length || commands.some((c) => !names.includes(c.name)))
      throw new RangeError('Unknown or duplicate hardware ID')
    this.setPowers(mapWheels((i) => values.get(names[i] ?? '') ?? 0))
  }
  get hardware() {
    const { powers, rates, encoders, imu } = this.state
    return hardware(this.size, powers, rates, encoders, imu)
  }
  zeroHeading() {
    this.#current = { ...this.state, imu: 0 }
  }
  configure(c: RobotConfig) {
    this.#size = validateConfig(c)
    this.reset()
  }
  start() {
    this.#running = true
  }
  pause() {
    this.#running = false
    this.setInput(ZERO)
    this.#previous = this.#current
  }
  reset() {
    this.#current = initial()
    this.#input = ZERO
    this.#remainder = 0
    this.pause()
  }
  resize(size: Dimensions) {
    this.#size = resized(this.size, size)
    this.#current = { ...this.#current, pose: constrain(this.state.pose, size) }
    this.#previous = this.#current
  }
  #tick() {
    this.#previous = this.#current
    const cmd = this.#input
    const body = this.#field
      ? { ...robotVelocity(-cmd.left, cmd.forward, this.state.imu), turn: cmd.turn }
      : cmd
    this.#current = integrate(this.#current, body, this.size, this.#direct, this.#ideal)
  }
  // Manual stepping is always exactly one tick, independent of playback rate.
  step() {
    this.#remainder = 0
    this.#tick()
    this.pause()
    return this.state
  }
  advance(seconds: number, onTick?: (state: State) => void) {
    if (!Number.isFinite(seconds) || seconds < 0 || seconds > 60)
      throw new RangeError('Advance by 0–60 seconds')
    if (!this.running) return
    this.#remainder += seconds * this.speed * HZ
    const ticks = Math.floor(this.#remainder + 1e-9)
    this.#remainder = Math.max(0, this.#remainder - ticks)
    for (let i = 0; i < ticks && this.running; i++) {
      this.#tick()
      onTick?.(this.state)
    }
  }
  sample() {
    const { pose, angles } = this.state
    if (!this.running) return { pose, angles }
    const a = this.#previous
    const mix = (start: number, end: number) => start + (end - start) * this.#remainder
    return {
      pose: constrain(
        {
          x: mix(a.pose.x, pose.x),
          y: mix(a.pose.y, pose.y),
          heading: mix(a.pose.heading, pose.heading),
        },
        this.size,
      ),
      angles: angles.map((end, i) => mix(a.angles[i] ?? end, end)),
    }
  }
}
export * from './definition.ts'
