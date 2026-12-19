import type { Requirement, RobotDefinition, Simulation, MotorCommand } from '@twin/core'

export const buttons = [
  'a',
  'b',
  'x',
  'y',
  'left_bumper',
  'right_bumper',
  'dpad_up',
  'dpad_down',
  'dpad_left',
  'dpad_right',
  'start',
  'back',
  'left_stick_button',
  'right_stick_button',
] as const
export interface Pad {
  id: number
  leftX?: number
  leftY?: number
  rightX?: number
  rightY?: number
  leftTrigger?: number
  rightTrigger?: number
  buttons?: readonly (typeof buttons)[number][]
}
export type Pads = readonly [Pad | null, Pad | null]
export interface Mode {
  name: string
  kind: 'iterative' | 'linear' | 'unknown'
  annotation: 'Autonomous' | 'TeleOp'
  disabled: boolean
  label: string
  group: string
  requirements: Requirement[]
  notes: string[]
}
export interface Catalog {
  digest: string
  modes: Mode[]
}
export type Termination = 'active' | 'completed' | 'stopped'
export interface Packet {
  status: Termination
  motors: MotorCommand[]
  servos: { id: string; target: number }[]
  telemetry: { caption: string; value: string }[]
  log: string
}
export class LinkError extends Error {
  readonly code: string
  readonly action: string
  constructor(code: string, action: string, message: string) {
    super(message)
    this.code = code
    this.action = action
  }
}
function check(ok: unknown, message = 'Invalid Link v2 frame'): asserts ok {
  if (!ok) throw new LinkError('protocol', 'decode', message)
}
export class Fields {
  readonly tokens: string[]
  private i = 0
  constructor(line: string) {
    check(/^[!-~]+( [!-~]+)*$/.test(line))
    this.tokens = line.split(' ')
  }
  next(pattern?: RegExp) {
    const t = this.tokens[this.i++]
    check(t && (!pattern || pattern.test(t)))
    return t
  }
  count(max: number) {
    const n = Number(this.next(/^(0|[1-9]\d*)$/))
    check(n <= max)
    return n
  }
  number(min: number, max: number) {
    const n = Number(this.next(/^-?\d+(\.\d+)?([eE][+-]?\d+)?$/))
    check(n >= min && n <= max)
    return n
  }
  text() {
    const raw = this.next()
    if (raw === '-') return ''
    const bytes = atob(raw)
    check(btoa(bytes) === raw)
    return new TextDecoder('utf-8', { fatal: true }).decode(
      Uint8Array.from(bytes, (c) => c.charCodeAt(0)),
    )
  }
  end() {
    check(this.i === this.tokens.length)
  }
}

export function catalog(f: Fields): Catalog {
  const digest = f.next(/^[0-9a-f]{64}$/)
  const modes: Mode[] = []
  for (let i = f.count(512); i > 0; i--) {
    const name = f.next(/^[a-zA-Z_][\w.]*$/),
      kind = f.next(),
      annotation = f.next()
    check(kind === 'linear' || kind === 'iterative' || kind === 'unknown')
    check(annotation === 'TeleOp' || annotation === 'Autonomous')
    const disabled = f.count(1) === 1,
      label = f.text(),
      group = f.text()
    const requirements = f
      .text()
      .split(',')
      .filter(Boolean)
      .map((field) => {
        const [type, name] = field.split(':')
        check(type && name && /^\w+:[A-Za-z][\w.-]{0,31}$/.test(field))
        return { type, name }
      })
    const notes = f.text().split('\n').filter(Boolean)
    modes.push({ name, kind, annotation, disabled, label, group, requirements, notes })
  }
  f.end()
  return { digest, modes }
}

function gamepad(p: Pad | null) {
  if (!p) return [-1, 0, 0, 0, 0, 0, 0, 0]
  check(Number.isInteger(p.id) && p.id >= 0 && p.id <= 2147483647, 'Invalid gamepad ID')
  const axes = [
    p.leftX ?? 0,
    p.leftY ?? 0,
    p.rightX ?? 0,
    p.rightY ?? 0,
    p.leftTrigger ?? 0,
    p.rightTrigger ?? 0,
  ]
  check(
    axes.every((n, i) => Number.isFinite(n) && n <= 1 && n >= (i < 4 ? -1 : 0)),
    'Invalid gamepad axes',
  )
  const bits = (p.buttons ?? []).reduce((mask, key) => {
    const index = buttons.indexOf(key)
    check(index >= 0, 'Unknown button')
    return mask | (1 << index)
  }, 0)
  return [p.id, ...axes, bits]
}

export function bindings(doc: RobotDefinition, sim: Simulation) {
  const generation = sim.generation
  const servos = (doc.physics?.links ?? []).filter(
    (j) =>
      j.drive === 'servo' &&
      j.kind !== 'fixed' &&
      sim.hardware.joints.some((x) => x.id === j.id && x.drive === 'servo'),
  )
  const probes = (doc.physics?.probes ?? []).filter((p) =>
    sim.hardware.sensors.some((x) => x.id === p.id && x.kind === p.kind),
  )
  const ranges = probes.filter((p) => p.kind === 'distance'),
    touch = probes.filter((p) => p.kind === 'touch')
  // Scripted devices may begin with input. A lost or replaced device must recenter.
  const lastIds: (number | undefined)[] = []
  const waiting = new Set<number>()
  function samplePad(p: Pad | null, slot: number) {
    const frame = gamepad(p)
    const previous = lastIds[slot]
    if (previous !== undefined && p?.id !== previous) waiting.add(slot)
    lastIds[slot] = p?.id
    if (p && waiting.has(slot)) {
      if (frame.slice(1).some((n) => n !== 0)) return gamepad(null)
      waiting.delete(slot)
    }
    return frame
  }
  const names = sim.hardware.motors.map((m) => m.name)
  return {
    configuration() {
      return [
        sim.size.ticks,
        sim.size.motorSpeed,
        sim.size.zeroPower === 'brake' ? 'BRAKE' : 'FLOAT',
        ...names,
        servos.length,
        ...servos.flatMap((j) => [j.name, j.target]),
        ranges.length,
        ...ranges.map((p) => p.name),
        touch.length,
        ...touch.map((p) => p.name),
      ]
    },
    snapshot(input: Pads) {
      const hw = sim.hardware
      check(!input[0] || input[0].id !== input[1]?.id, 'Gamepad IDs must be distinct')
      const readings = [...ranges, ...touch].map((p) => {
        const sensor = hw.sensors.find((x) => x.id === p.id)
        check(sensor && sensor.kind === p.kind, 'Sensor disappeared')
        return sensor.value ?? -1
      })
      return [
        ...hw.motors.flatMap((m) => [
          Math.round(m.encoderTicks),
          (m.velocityRadSec * sim.size.ticks) / (2 * Math.PI),
        ]),
        hw.imu.headingRad,
        hw.imu.yawRate,
        ...readings,
        ...samplePad(input[0], 0),
        ...samplePad(input[1], 1),
      ]
    },
    packet(f: Fields): Packet {
      check(f.next() === 'ok')
      const status = f.next()
      check(status === 'active' || status === 'completed' || status === 'stopped')
      const motors = names.map((name): MotorCommand => {
        const power = f.number(-1, 1)
        check(status === 'active' || power === 0)
        return { name, power, zeroPower: f.next(/^(BRAKE|FLOAT)$/) === 'BRAKE' ? 'brake' : 'coast' }
      })
      const targets = servos.map(({ id }) => ({ id, target: f.number(0, 1) }))
      const telemetry = Array.from({ length: f.count(256) }, () => ({
        caption: f.text(),
        value: f.text(),
      }))
      const log = f.text()
      f.end()
      return { status, motors, servos: targets, telemetry, log }
    },
    release() {
      // A replaced world has already cleared the old demands and may have a new owner.
      if (sim.generation === generation) sim.neutralizeDrive(servos)
    },
  }
}
