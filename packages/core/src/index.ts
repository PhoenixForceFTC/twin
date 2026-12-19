import type { Practice, Rules } from './competition.ts'
export * from './competition.ts'
export * from './field.ts'
export * from './transport.ts'
export * from './rollers.ts'
import { rollerIds, rollerChannels } from './rollers.ts'
export * from './mechanics.ts'
import { FIELD, HZ, DT } from './constants.ts'
import type { Backend, PhysicalState } from './physics.ts'
export * from './physics.ts'
import {
  ids,
  starter,
  resized,
  validateConfig,
  type ZeroPower,
  type RobotConfig,
} from './config.ts'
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

export * from './constants.ts'
export const SPEEDS = [0.25, 0.5, 1, 1.5, 2] as const
export type Speed = (typeof SPEEDS)[number]

export interface State {
  readonly practice?: Practice
  readonly physics?: PhysicalState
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
  backend: Backend | null,
  commands: ReadonlyMap<string, number>,
  policies?: readonly ZeroPower[],
): State {
  const { pose, angles } = state
  const limit = size.motorSpeed / size.ratio
  const requested = wheelRates(input, size)
  const powers = direct ?? mapWheels((i) => requested[i] / limit)
  const targets = mapWheels((i) => powers[i] * limit * size.motors[ids[i]].direction)
  const commanded = forward(targets, size)
  const rates = ideal ? targets : respond(state.rates, targets, size, DT, policies)
  const phase = mapWheels((i) => angles[i] + rates[i] * DT)
  const body = forward(rates, size)
  const solved = backend?.step({ ...worldVelocity(body, pose.heading), turn: body.turn }, commands)
  const delta = solved ? solved.pose.heading - pose.heading : body.turn * DT
  const v = worldVelocity(body, pose.heading + delta / 2)
  const next =
    solved?.pose ??
    constrain({ x: pose.x + v.x * DT, y: pose.y + v.y * DT, heading: pose.heading + delta }, size)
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
    ...(solved ? { physics: solved.physics } : {}),
    velocity: solved?.velocity ?? {
      x: (next.x - pose.x) / DT,
      y: (next.y - pose.y) / DT,
      turn: body.turn,
    },
  }
}

export class Simulation {
  #rules?: Rules
  setRules(rules?: Rules) {
    if (this.running || this.state.tick !== 0 || (rules && !this.state.physics))
      throw Error('Reset a Dynamic field before initializing practice')
    this.#rules = rules
    this.#current = { ...this.#current, practice: rules?.(this.state) }
    this.#previous = this.#current
  }
  #backend: Backend | null = null
  #commands = new Map<string, number>()
  actuatorCommand(id: string) {
    return this.#commands.get(id)
  }
  setActuator(id: string, value: number) {
    const channel = rollerIds.find((k) => k === id)
    if (this.state.physics?.rollers && channel && Number.isFinite(value)) {
      if (channel === 'speed') this.#commands.delete('flywheel')
      if (channel === 'flywheel') this.#commands.delete('speed')
      this.#commands.set(channel, Math.max(rollerChannels[channel][0], clamp(value, 1)))
      return
    }
    const joint = this.state.physics?.joints.find((j) => j.id === id)
    if (!Number.isFinite(value) || !joint || joint.kind === 'fixed')
      throw RangeError('Unknown actuator or non-finite command')
    this.#commands.set(id, joint.drive === 'servo' ? Math.max(0, clamp(value, 1)) : clamp(value, 1))
  }
  #size: RobotConfig
  #policies?: ZeroPower[]
  #direct: Wheels | null = null
  #field = false
  #ideal: boolean
  #generation = 0
  // A reset can reuse the same robot, device IDs and tick count.
  get generation() {
    return this.#generation
  }
  #current = initial()
  #previous = this.#current
  #running = false
  #speed: Speed = 1
  #remainder = 0
  #input: Drive = ZERO

  constructor(
    size: Dimensions | RobotConfig = DEFAULT_SIZE,
    model: 'kinematic' | 'ideal' | Backend = 'kinematic',
  ) {
    this.#size = 'version' in size ? validateConfig(size) : resized(starter, size)
    this.#ideal = model === 'ideal'
    if (typeof model === 'object') this.configure(this.#size, model)
    else if (!this.#ideal && model !== 'kinematic')
      throw RangeError('Dynamic mode requires an initialized physics backend')
  }
  get startPose(): Pose {
    return { ...(this.#backend?.initialPose ?? { x: 0, y: 0, heading: 0 }) }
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
    this.#policies = undefined
    this.#input = ZERO
    this.#field = false
  }
  setMotors(commands: readonly MotorCommand[]) {
    const names = ids.map((id) => this.size.motors[id].name)
    const values = new Map(commands.map((c) => [c.name, c]))
    if (values.size !== commands.length || commands.some((c) => !names.includes(c.name)))
      throw new RangeError('Unknown or duplicate hardware ID')
    const policies = names.map((name) => values.get(name)?.zeroPower ?? this.size.zeroPower)
    if (policies.some((p) => p !== 'brake' && p !== 'coast'))
      throw RangeError('Invalid motor policy')
    this.setPowers(mapWheels((i) => values.get(names[i] ?? '')?.power ?? 0))
    this.#policies = policies
  }
  get hardware() {
    const { powers, rates, encoders, imu } = this.state
    const hw = hardware(this.size, powers, rates, encoders, imu, this.#policies)
    return {
      ...hw,
      imu: { ...hw.imu, yawRate: this.state.velocity.turn },
      joints: this.state.physics?.joints ?? [],
      sensors: this.state.physics?.readings ?? [],
    }
  }
  zeroHeading() {
    this.#current = { ...this.state, imu: 0 }
  }
  get stepMs() {
    return this.#backend?.stepMs ?? 0
  }
  get mode() {
    return this.#backend ? 'dynamic' : 'kinematic'
  }
  get engine() {
    return this.#backend?.version ?? 'kinematic'
  }
  configure(c: RobotConfig, backend: Backend | null = this.#backend) {
    const size = validateConfig(c)
    const physics = backend?.reset(size)
    if (backend !== this.#backend) this.#backend?.dispose()
    this.#rules = undefined
    this.#backend = backend
    this.#size = size
    this.#clear(physics)
  }
  dispose() {
    this.#backend?.dispose()
    this.#rules = undefined
    this.#backend = null
    this.#clear()
  }
  start() {
    if (this.state.practice?.period !== 'Complete') this.#running = true
  }
  pause() {
    this.#running = false
    this.setInput(ZERO)
    this.#previous = this.#current
  }
  // A lost external controller must release even the visible drive command immediately.
  // Preserve the last solved physical state and any snapshots already recorded.
  neutralizeDrive(servos: readonly { id: string; min: number; max: number }[] = []) {
    const physics = this.state.physics
    if (physics && servos.length) {
      const joints = physics.joints.map((j) => {
        const limits = servos.find((s) => s.id === j.id)
        if (!limits || j.drive !== 'servo') return j
        const command = Math.max(0, clamp((j.position - limits.min) / (limits.max - limits.min), 1))
        this.setActuator(j.id, command)
        return { ...j, command }
      })
      this.#current = { ...this.state, physics: { ...physics, joints } }
    }
    for (const id of this.#backend?.gates ?? []) this.#commands.delete(id)
    this.#policies = undefined
    this.#current = {
      ...this.state,
      input: ZERO,
      powers: [0, 0, 0, 0],
      command: { x: 0, y: 0, turn: 0 },
    }
    this.pause()
  }
  reset() {
    this.#clear(this.#backend?.reset(this.size))
  }
  #clear(physics?: PhysicalState) {
    this.#generation++
    const pose = this.#backend?.initialPose
    this.#current = physics
      ? { ...initial(), physics, ...(pose ? { pose: { ...pose } } : {}) }
      : initial()
    if (this.#rules) this.#current = { ...this.#current, practice: this.#rules(this.#current) }
    this.#commands.clear()
    this.#policies = undefined
    this.#input = ZERO
    this.#remainder = 0
    this.pause()
  }
  resize(size: Dimensions) {
    if (this.#backend) return this.configure(resized(this.size, size))
    this.#size = resized(this.size, size)
    this.#current = { ...this.#current, pose: constrain(this.state.pose, size) }
    this.#previous = this.#current
  }
  #tick() {
    const previous = this.state.practice
    if (previous?.period === 'Complete') return
    if (
      previous?.period === 'Transition' ||
      previous?.period === 'Settling' ||
      (previous?.period === 'Auto' && !this.#direct)
    ) {
      this.setInput(ZERO)
      this.#commands.clear()
      for (const j of this.state.physics?.joints ?? [])
        if (j.drive === 'motor') this.#commands.set(j.id, 0)
    }
    if (!this.#direct) this.#policies = undefined
    this.#previous = this.#current
    const cmd = this.#input
    const body = this.#field
      ? { ...robotVelocity(-cmd.left, cmd.forward, this.state.imu), turn: cmd.turn }
      : cmd
    this.#current = integrate(
      this.#current,
      body,
      this.size,
      this.#direct,
      this.#ideal,
      this.#backend,
      this.#commands,
      this.#policies,
    )
    if (this.#rules) {
      const practice = this.#rules(this.#current, previous)
      this.#current = { ...this.#current, practice }
      if (previous?.period !== practice.period) {
        this.setInput(ZERO)
        this.#commands.clear()
      }
      if (practice.period === 'Complete') this.pause()
    }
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
  get interpolation() {
    return this.running ? this.#remainder : 1
  }
  get previous() {
    return this.#previous
  }
  sample() {
    const { pose, angles } = this.state
    const joints = this.state.physics?.joints
    const rollers = this.state.physics?.rollers
    if (!this.running) return { pose, angles, joints, rollers }
    const a = this.#previous
    const mix = (start: number, end: number) => start + (end - start) * this.#remainder
    const interpolated = {
      x: mix(a.pose.x, pose.x),
      y: mix(a.pose.y, pose.y),
      heading: mix(a.pose.heading, pose.heading),
    }
    return {
      rollers,
      pose: this.#backend ? interpolated : constrain(interpolated, this.size),
      angles: angles.map((end, i) => mix(a.angles[i] ?? end, end)),
      joints: joints?.map((j, i) => {
        const start = a.physics?.joints[i]
        return start?.id === j.id ? { ...j, position: mix(start.position, j.position) } : j
      }),
    }
  }
}
export * from './definition.ts'
export * from './replay.ts'
export * from './registry.ts'
export * from './trajectory.ts'
export * from './matter.ts'
