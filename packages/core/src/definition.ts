import { validatePhysics, type PhysicsSpec } from './physics.ts'
import { ids, starter, validateConfig, type Id, type RobotConfig } from './config.ts'

export type Vector = [number, number, number]
/** Robot axes, metres, intrinsic XYZ radians, uniform unitless scale. */
export interface Frame {
  position: Vector
  rotation: Vector
  scale: number
}
export const identity = (): Frame => ({ position: [0, 0, 0], rotation: [0, 0, 0], scale: 1 })
export type Role = Id | 'chassis'
export interface NodeEdit {
  alias?: string
  hidden?: boolean
  frame?: Frame
  role?: Role
  /** Physics link ID. The part follows that joint body, modeled at joint position zero. */
  link?: string
}
export interface AssemblyNode {
  id: string
  parent: string | null
  label: string
  mesh: boolean
}
export interface Asset {
  id: string
  name: string
  source: string
  license: string
  nodes: AssemblyNode[]
}
export interface Attachment {
  id: string
  kind: 'servo' | 'sensor' | 'mechanism'
  name: string
  model: string
  position: Vector
}
export const calibrationFields = {
  mass: ['Chassis mass', 'kg'],
  speed: ['Max speed', 'm/s'],
  yaw: ['Max yaw', 'rad/s'],
  rise: ['Time to 95%', 's'],
  braking: ['Stop distance', 'm'],
  lateral: ['Lateral accel', 'm/s²'],
  turn: ['Yaw rise time', 's'],
  travel: ['Mechanism travel', 's'],
} as const
export interface Calibration {
  source: 'estimate' | 'measured'
  notes: string
  values: Partial<Record<keyof typeof calibrationFields, number>>
}
export interface RobotDefinition {
  calibration?: Calibration
  version: 2
  id: string
  config: RobotConfig
  asset: Asset | null
  alignment: Frame
  edits: Record<string, NodeEdit>
  wheels: Record<Id, { motor: Id; pivot: Vector | null; axis: Vector }>
  fallback: boolean
  attachments: Attachment[]
  physics?: PhysicsSpec
  collision: 'footprint'
}
export function definition(id: string, config = starter): RobotDefinition {
  const wheel = (motor: Id) => ({ motor, pivot: null, axis: [1, 0, 0] as Vector })
  return {
    version: 2,
    id,
    config: validateConfig(config),
    asset: null,
    alignment: identity(),
    edits: {},
    wheels: { fl: wheel('fl'), fr: wheel('fr'), rl: wheel('rl'), rr: wheel('rr') },
    fallback: true,
    attachments: [],
    collision: 'footprint',
  }
}
export function pivot(d: RobotDefinition, id: Id): Vector {
  const { track, wheelbase, radius } = d.config
  return (
    d.wheels[id].pivot ?? [
      ((id.endsWith('l') ? -1 : 1) * track) / 2,
      ((id.startsWith('f') ? 1 : -1) * wheelbase) / 2,
      radius,
    ]
  )
}
function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new RangeError(message)
}
function string(v: unknown, n = 128) {
  return typeof v === 'string' && v.length <= n
}
function key(v: string) {
  return string(v, 64) && /^[a-zA-Z0-9_-]+$/.test(v)
}
function vector(v: Vector) {
  return (
    Array.isArray(v) && v.length === 3 && v.every((x) => Number.isFinite(x) && Math.abs(x) <= 1e6)
  )
}
function frame(f: Frame) {
  check(
    f &&
      vector(f.position) &&
      vector(f.rotation) &&
      Number.isFinite(f.scale) &&
      f.scale >= 1e-6 &&
      f.scale <= 1e4,
    'Check position, rotation and scale (0.000001–10000)',
  )
}
export const maxNodes = 3000
export function validateDefinition(value: unknown): RobotDefinition {
  const d = value as RobotDefinition
  check(
    d?.version === 2 && key(d.id) && d.collision === 'footprint' && typeof d.fallback === 'boolean',
    'Expected a version 2 TWIN robot',
  )
  const config = validateConfig(d.config)
  if (d.calibration !== undefined) {
    const record = d.calibration
    check(
      record &&
        ['estimate', 'measured'].includes(record.source) &&
        string(record.notes, 512) &&
        record.values &&
        typeof record.values === 'object' &&
        !Array.isArray(record.values) &&
        Object.entries(record.values).every(
          ([k, v]) =>
            Object.hasOwn(calibrationFields, k) && Number.isFinite(v) && v >= 0 && v <= 10000,
        ),
      'Check reference measurements and notes',
    )
  }
  if (d.physics !== undefined) validatePhysics(d.physics)
  frame(d.alignment)
  check(d.edits && typeof d.edits === 'object' && !Array.isArray(d.edits), 'Missing assembly edits')
  const seen = new Map<string, { depth: number; spinning: boolean; linked: boolean }>()
  const joints = new Set(d.physics?.links.map((j) => j.id))
  const a = d.asset
  if (a !== null) {
    check(
      a &&
        string(a.id, 64) &&
        /^[0-9a-f]{64}$/.test(a.id) &&
        string(a.name, 256) &&
        string(a.source, 512) &&
        string(a.license, 256) &&
        Array.isArray(a.nodes) &&
        a.nodes.length > 0 &&
        a.nodes.length <= maxNodes,
      'Invalid asset reference or metadata',
    )
    for (const n of a.nodes) {
      check(
        n &&
          string(n.id) &&
          /^n\d+$/.test(n.id) &&
          !seen.has(n.id) &&
          string(n.label) &&
          typeof n.mesh === 'boolean',
        'Invalid or duplicate assembly ID',
      )
      const parent =
        n.parent === null ? { depth: 0, spinning: false, linked: false } : seen.get(n.parent)
      check(parent && parent.depth < 64, 'Broken or deeply nested assembly')
      const e = d.edits[n.id]
      if (e !== undefined) {
        check(
          e &&
            typeof e === 'object' &&
            (e.alias === undefined || string(e.alias)) &&
            (e.hidden === undefined || typeof e.hidden === 'boolean'),
          'Invalid node edit',
        )
        if (e.frame !== undefined) frame(e.frame)
        if (e.role !== undefined) {
          check(e.role === 'chassis' || ids.includes(e.role), 'Unknown component role')
          check(!parent.spinning, 'Unassign the parent wheel before mapping its children')
          check(
            e.role === 'chassis' || !(parent.linked || e.link !== undefined),
            'Wheels cannot move with a joint',
          )
        }
        if (e.link !== undefined) {
          check(
            typeof e.link === 'string' && joints.has(e.link),
            'Bound joint missing from Physics',
          )
          check(!parent.spinning, 'Parts inside a wheel cannot move with a joint')
        }
      }
      seen.set(n.id, {
        depth: parent.depth + 1,
        spinning: parent.spinning || !!(e?.role && e.role !== 'chassis'),
        linked: parent.linked || e?.link !== undefined,
      })
    }
  }
  check(
    Object.keys(d.edits).every((k) => seen.has(k)),
    'Edited part missing from assembly',
  )
  const motors = new Set<Id>(),
    names = new Set(['imu'])
  for (const id of ids) {
    const w = d.wheels?.[id]
    check(
      w && ids.includes(w.motor) && !motors.has(w.motor),
      'Assign a different DC motor to each wheel',
    )
    motors.add(w.motor)
    names.add(config.motors[id].name)
    check(
      (w.pivot === null || vector(w.pivot)) && vector(w.axis) && Math.hypot(...w.axis) > 1e-8,
      `Check ${id.toUpperCase()} pivot and nonzero spin axis`,
    )
  }
  const attached = new Set<string>()
  check(Array.isArray(d.attachments) && d.attachments.length <= 64, 'Limit attachments to 64')
  for (const p of d.attachments) {
    check(
      p &&
        key(p.id) &&
        !attached.has(p.id) &&
        ['servo', 'sensor', 'mechanism'].includes(p.kind) &&
        vector(p.position) &&
        string(p.model),
      'Invalid or duplicate attachment',
    )
    check(
      string(p.name, 32) && /^[a-zA-Z][\w.-]{0,31}$/.test(p.name) && !names.has(p.name),
      'Use unique hardware names starting with a letter (imu reserved)',
    )
    attached.add(p.id)
    names.add(p.name)
  }
  if (d.physics)
    for (const device of [...d.physics.links, ...d.physics.probes]) {
      check(
        string(device.name, 32) &&
          /^[a-zA-Z][\w.-]{0,31}$/.test(device.name) &&
          !names.has(device.name) &&
          !attached.has(device.id),
        'Choose unique joint and sensor hardware names and IDs',
      )
      names.add(device.name)
    }
  return { ...d, config }
}
export function migrate(value: unknown, id: string) {
  return (value as RobotConfig)?.version === 1
    ? definition(id, validateConfig(value))
    : validateDefinition(value)
}
export function simulationConfig(value: RobotDefinition): RobotConfig {
  const d = validateDefinition(value)
  const motors = { ...d.config.motors }
  for (const id of ids) motors[id] = d.config.motors[d.wheels[id].motor]
  return validateConfig({ ...d.config, motors })
}
