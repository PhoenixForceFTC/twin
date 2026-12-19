import type { MotorCommand } from '@twin/core'

export const MAX_REPLY = 12288
export interface Gamepad {
  leftX: number
  leftY: number
  rightX: number
}
export type Callback = 'init' | 'init_loop' | 'start' | 'loop' | 'stop'
export type Action = 'hello' | Callback | 'heartbeat' | 'disconnect'
interface Envelope {
  session: string
  seq: number
  tick: number
}
export type Request = Envelope &
  (
    | { action: 'hello' | 'heartbeat' | 'disconnect' }
    | { action: 'init'; program: string; names: string[] }
    | { action: Exclude<Callback, 'init'>; encoders: number[]; pad: Gamepad }
  )
export type Reply =
  | { kind: 'welcome'; session: string; version: string; program: string }
  | { kind: 'ack' }
  | { kind: 'batch'; motors: MotorCommand[]; telemetry: string; log: string }

function check(ok: unknown, message = 'Invalid Link frame'): asserts ok {
  if (!ok) throw Error(message)
}
const sessionId = /^[a-f0-9]{32}$/
const programId = /^[a-zA-Z_][a-zA-Z0-9_]*(\.[a-zA-Z_][a-zA-Z0-9_]*)*$/
function count(n: number) {
  return Number.isInteger(n) && n >= 0 && n < 1e9
}
function header(r: Request) {
  return `1 ${r.session} ${r.seq} ${r.action} ${r.tick}`
}
export function encode(r: Request): string {
  if (r.action === 'hello') {
    check(r.session === '-' && r.seq === 0 && r.tick === 0)
    return header(r)
  }
  check(sessionId.test(r.session) && count(r.seq) && r.seq > 0 && count(r.tick))
  if (r.action === 'init') {
    check(r.tick === 0 && r.program.length <= 128 && programId.test(r.program))
    check(
      r.names.length === 4 &&
        new Set(['imu', ...r.names]).size === 5 &&
        r.names.every((name) => /^[a-zA-Z][\w.-]{0,31}$/.test(name)),
      'Expected four unique motor names',
    )
    return [header(r), r.program, ...r.names].join(' ')
  }
  if ('pad' in r) {
    check(['init_loop', 'start', 'loop', 'stop'].includes(r.action))
    const axes = [r.pad.leftX, r.pad.leftY, r.pad.rightX]
    check(
      axes.every((n) => Number.isFinite(n) && Math.abs(n) <= 1),
      'Invalid gamepad',
    )
    check(
      r.encoders.length === 4 &&
        r.encoders.every((n) => Number.isInteger(n) && Math.abs(n) <= 2147483647),
      'Invalid encoder snapshot',
    )
    return [header(r), ...r.encoders, ...axes].join(' ')
  }
  check(r.action === 'heartbeat' || r.action === 'disconnect')
  return header(r)
}

function decodeText(value: string) {
  if (value === '-') return ''
  const bytes = atob(value)
  check(bytes.length > 0 && bytes.length <= 3072 && btoa(bytes) === value)
  return new TextDecoder('utf-8', { fatal: true }).decode(
    Uint8Array.from(bytes, (c) => c.charCodeAt(0)),
  )
}

// Slot order is fixed by init. A reply cannot introduce a new hardware reference.
export function decode(frame: string, r: Request, names: string[]): Reply {
  check(frame.length <= MAX_REPLY && /^[ -~]+$/.test(frame))
  const f = frame.split(' ')
  if (r.action === 'hello') {
    const [, session, , , , version, program] = f
    check(
      f.length === 7 &&
        session &&
        sessionId.test(session) &&
        f.slice(0, 5).join(' ') === `1 ${session} 0 hello 0`,
      'Incompatible Link handshake',
    )
    check(
      version &&
        /^\d+\.\d+\.\d+$/.test(version) &&
        program &&
        program.length <= 128 &&
        programId.test(program),
    )
    return { kind: 'welcome', session, version, program }
  }
  check(f.slice(0, 5).join(' ') === header(r), 'Stale or incompatible Link reply')
  const [, , , , , result, detail] = f
  if (result === 'error' && f.length === 7 && detail)
    throw Error(`${r.action} failed · ${decodeText(detail)}`)
  if (r.action === 'heartbeat' || r.action === 'disconnect') {
    check(f.length === 5)
    return { kind: 'ack' }
  }
  const telemetry = f[14],
    log = f[15]
  check(f.length === 16 && result === 'ok' && telemetry && log && names.length === 4)
  const motors = names.map((name, i) => {
    const raw = f[6 + 2 * i],
      sign = f[7 + 2 * i]
    check(
      raw &&
        /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?$/.test(raw) &&
        Math.abs(Number(raw)) <= 1 &&
        (sign === '1' || sign === '-1'),
      'Invalid motor batch',
    )
    return { name, power: Number(raw) * Number(sign) }
  })
  return { kind: 'batch', motors, telemetry: decodeText(telemetry), log: decodeText(log) }
}
