import type { Vector } from './definition.ts'
import type { Dimensions, Pose } from './drive.ts'
import { FIELD } from './constants.ts'
import {
  halfExtents,
  requireValid as check,
  triple,
  within,
  type Prop,
  type PhysicsSpec,
} from './physics.ts'

export type Alliance = 'red' | 'blue'
export interface Start extends Pose {
  id: string
  alliance: Alliance
  wall: boolean
}
export interface Decoration {
  asset: 'box' | 'tube' | 'cylinder'
  color: string
  size: Vector
  position: Vector
  rotation: Vector
}
export interface Piece {
  kind: string
  alliance: Alliance | null
}
export interface Entity extends Prop {
  piece?: Piece
  // Off-field inventory. A named allocation leaves the tray when its alliance starts.
  reserveFor?: Alliance | null
  color: string
  role: 'structure' | 'optional' | 'loose' | 'retained' | 'right' | 'loaded'
}
// Local box surfaces carried by one passive, limited X-axis hinge.
export interface Rocker {
  id: string
  pivot: Vector
  initial: number
  limit: number
  mass: number
  center: Vector
  inertia: Vector
  resistance: number
  stroke: number
  damping: number
  parts: (Pick<Decoration, 'color' | 'size' | 'position' | 'rotation'> & { id: string })[]
}
export interface FieldDefinition {
  rockers?: Rocker[]
  version: 1
  id: string
  name: string
  season: string
  revision: string
  ruleset: string
  source: string
  license: string
  limitations: string
  frame: 'center-xRed-yForward-zUp-m-rad'
  side: number
  wallHeight: number
  tiles: number
  friction: number
  zones: { id: string; alliance: Alliance; x: number; y: number; width: number; length: number }[]
  starts: Start[]
  entities: Entity[]
  visuals: Decoration[]
  landmarks: string[]
}
export interface FieldScenario {
  version: 1
  id: string
  fieldId: string
  revision: string
  alliance: Alliance
  pose: Pose
  pieces: 'all' | 'loose' | 'none'
  obstacles: boolean
  friction: number
  moves: { id: string; x: number; y: number }[]
}
export interface Environment {
  field: FieldDefinition
  scenario: FieldScenario
}

export const fieldLimit = 256 * 1024
const identifier = (s: string) => typeof s === 'string' && /^[A-Za-z][\w.-]{0,47}$/.test(s)
const alliance = (s: Alliance) => s === 'red' || s === 'blue'
const color = (s: string) => typeof s === 'string' && /^#[\da-f]{6}$/i.test(s)
const list = (v: unknown[], limit: number) => Array.isArray(v) && v.length <= limit
function keys(v: object, fields: string) {
  check(
    v &&
      typeof v === 'object' &&
      !Array.isArray(v) &&
      Object.keys(v).length === fields.split(' ').length &&
      fields.split(' ').every((key) => Object.hasOwn(v, key)),
    'Missing or unsupported field data',
  )
}
function pose(p: Pose) {
  check(
    within(p.x, -2, 2) && within(p.y, -2, 2) && within(p.heading, -Math.PI * 2, Math.PI * 2),
    'Check position and heading (±360°)',
  )
}
function bounds(e: Prop, side: number) {
  const [x, y, z] = halfExtents(e)
  check(
    Math.abs(e.position[0]) + x <= side / 2 + 1e-8 &&
      Math.abs(e.position[1]) + y <= side / 2 + 1e-8 &&
      e.position[2] >= z - 1e-8,
    `Move ${e.id} inside the field and above the floor`,
  )
}
export function validateField(f: FieldDefinition) {
  keys(
    f,
    'version id name season revision ruleset source license limitations frame side wallHeight tiles friction zones starts entities visuals landmarks' +
      (Object.hasOwn(f, 'rockers') ? ' rockers' : ''),
  )
  check(
    f.version === 1 &&
      identifier(f.id) &&
      f.frame === 'center-xRed-yForward-zUp-m-rad' &&
      typeof f.revision === 'string' &&
      /^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(f.revision),
    'Unsupported field version, ID or coordinate frame',
  )
  check(
    [f.name, f.season, f.ruleset, f.source, f.license, f.limitations].every(
      (v) => typeof v === 'string' && v.trim() && v.length <= 512,
    ) && f.name.length <= 48,
    'Provide field information, provenance and license',
  )
  check(
    within(f.side, 2, FIELD) &&
      within(f.wallHeight, 0.15, 0.5) &&
      Number.isInteger(f.tiles) &&
      within(f.tiles, 2, 12) &&
      within(f.friction, 0, 2),
    'Unsupported field dimensions or surface',
  )
  check(
    list(f.starts, 16) &&
      f.starts.length &&
      list(f.zones, 24) &&
      list(f.entities, 320) &&
      list(f.visuals, 256),
    'Check starting poses and field resource limits',
  )
  const ids = new Set(['chassis', 'north', 'east', 'south', 'west', 'floor', 'imu'])
  function claim(id: string) {
    check(identifier(id) && !ids.has(id), 'Use unique field identifiers')
    ids.add(id)
  }
  if (Object.hasOwn(f, 'rockers')) {
    check(!!f.rockers && list(f.rockers, 4), 'Invalid field hinges')
    for (const r of f.rockers) {
      keys(r, 'id pivot initial limit mass center inertia resistance stroke damping parts')
      claim(r.id)
      check(
        triple(r.pivot, 2) &&
          within(r.limit, 0.01, Math.PI / 2) &&
          within(r.initial, -r.limit, r.limit) &&
          within(r.mass, 0.01, 100) &&
          triple(r.center, 1) &&
          triple(r.inertia, 100) &&
          r.inertia.every((n) => n >= 0.0001) &&
          within(r.resistance, 0, 10) &&
          within(r.stroke, 0, r.limit) &&
          within(r.damping, 0, 50) &&
          list(r.parts, 32) &&
          r.parts.length > 0,
        'Invalid field hinge',
      )
      for (const v of r.parts) {
        keys(v, 'id color size position rotation')
        claim(v.id)
        check(
          color(v.color) &&
            triple(v.position, 1) &&
            triple(v.rotation, 7) &&
            triple(v.size, 1.5) &&
            v.size.every((n) => n >= 0.001),
          'Invalid hinge panel',
        )
      }
    }
  }
  for (const s of f.starts) {
    keys(s, 'id alliance wall x y heading')
    claim(s.id)
    pose(s)
    check(
      alliance(s.alliance) &&
        typeof s.wall === 'boolean' &&
        Math.max(Math.abs(s.x), Math.abs(s.y)) <= f.side / 2,
      'Invalid field start',
    )
  }
  for (const z of f.zones) {
    keys(z, 'id alliance x y width length')
    claim(z.id)
    check(
      alliance(z.alliance) &&
        within(z.width, 0.01, f.side) &&
        within(z.length, 0.01, f.side) &&
        Number.isFinite(z.x) &&
        Number.isFinite(z.y) &&
        Math.abs(z.x) + z.width / 2 <= f.side / 2 + 1e-8 &&
        Math.abs(z.y) + z.length / 2 <= f.side / 2 + 1e-8,
      'Invalid alliance zone',
    )
  }
  for (const v of f.visuals) {
    keys(v, 'asset color size position rotation')
    check(
      ['box', 'tube', 'cylinder'].includes(v.asset) &&
        color(v.color) &&
        triple(v.size, 2) &&
        v.size.every((x) => x >= 0.001) &&
        triple(v.position) &&
        triple(v.rotation, 7) &&
        (v.asset !== 'tube' || v.size[1] + 0.001 <= v.size[0]),
      'Only local primitive visual assets are supported',
    )
  }
  for (const e of f.entities) {
    const reserve = Object.hasOwn(e, 'reserveFor')
    keys(
      e,
      'id shape size position rotation fixed mass friction restitution color role' +
        (reserve ? ' reserveFor' : '') +
        (Object.hasOwn(e, 'piece') ? ' piece' : ''),
    )
    if (e.piece !== undefined) {
      keys(e.piece, 'kind alliance')
      check(
        identifier(e.piece.kind) &&
          (e.piece.alliance === null || alliance(e.piece.alliance)) &&
          ['loose', 'retained', 'right', 'loaded'].includes(e.role) &&
          e.size.every((n) => n === e.size[0]),
        'Invalid spherical piece',
      )
    }
    if (reserve)
      check(
        e.role === 'retained' &&
          (e.reserveFor === null || (e.reserveFor !== undefined && alliance(e.reserveFor))),
        'Invalid reserve allocation',
      )
    claim(e.id)
    check(
      ['structure', 'optional', 'loose', 'retained', 'right', 'loaded'].includes(e.role) &&
        typeof e.fixed === 'boolean' &&
        color(e.color) &&
        ['box', 'sphere', 'cylinder'].includes(e.shape) &&
        triple(e.position) &&
        triple(e.rotation, 7) &&
        triple(e.size, 1.5) &&
        e.size.every((n) => n >= 0.003) &&
        within(e.mass, 0.01, 100) &&
        within(e.friction, 0, 2) &&
        within(e.restitution, 0, 1),
      'Invalid field entity',
    )
    check(
      e.role === 'structure' ||
        e.role === 'optional' ||
        (e.shape === 'sphere' && e.fixed === (e.role === 'retained')),
      'Invalid game piece',
    )
    check(e.role !== 'structure' || e.fixed, 'Structures must be fixed')
    if (reserve)
      check(
        Math.max(Math.abs(e.position[0]), Math.abs(e.position[1])) - e.size[0] / 2 >= f.side / 2 &&
          e.position[2] >= -0.1,
        'Place reserves outside the field',
      )
    else if (e.role !== 'right') bounds(e, f.side)
  }
  check(
    list(f.landmarks, 16) &&
      new Set(f.landmarks).size === f.landmarks.length &&
      f.landmarks.every(
        (id) =>
          f.entities.some((e) => e.fixed && e.id === id) || f.rockers?.some((r) => r.id === id),
      ),
    'Label up to 16 distinct fixed entities',
  )
  return f
}
export function parseField(json: string): FieldDefinition {
  check(json.length <= fieldLimit, 'Field package exceeds limit')
  return validateField(JSON.parse(json))
}
export function startPose(f: FieldDefinition, s: Start, c: Dimensions): Pose {
  const { x, y, heading } = s
  const extent =
    (Math.abs(Math.cos(heading)) * c.width + Math.abs(Math.sin(heading)) * c.length) / 2
  return { x: s.wall ? (s.alliance === 'red' ? 1 : -1) * (f.side / 2 - extent) : x, y, heading }
}
export function setup(field: FieldDefinition, c: Dimensions, start = field.starts[0]): Environment {
  validateField(field)
  check(start, 'Missing start')
  return {
    field,
    scenario: {
      version: 1,
      id: start.id,
      fieldId: field.id,
      revision: field.revision,
      alliance: start.alliance,
      pose: startPose(field, start, c),
      pieces: 'all',
      obstacles: false,
      friction: field.friction,
      moves: [],
    },
  }
}
export function canStage(e: Entity) {
  return (
    e.role === 'loose' || (e.role === 'retained' && e.reserveFor === null && !!e.piece?.alliance)
  )
}
function stage(e: Entity, x: number, y: number): Entity {
  if (e.role === 'loose') return { ...e, position: [x, y, e.position[2]] }
  const copy = { ...e }
  delete copy.reserveFor
  return { ...copy, role: 'loose', fixed: false, position: [x, y, e.size[0] / 2] }
}
export function placed({ field, scenario: s }: Environment, c: Dimensions): Entity[] {
  const { x, y, heading } = s.pose
  const result: Entity[] = []
  for (const e of field.entities) {
    if (e.reserveFor === s.alliance) continue
    if (e.role === 'optional' && !s.obstacles) continue
    if (e.role === 'structure' || e.role === 'optional') {
      result.push(e)
      continue
    }
    const m = s.moves.find((m) => m.id === e.id)
    if (m && s.pieces !== 'none' && canStage(e)) {
      result.push(stage(e, m.x, m.y))
      continue
    }
    if (s.pieces === 'none' || (s.pieces === 'loose' && e.role !== 'loose')) continue
    if (e.role === 'right') {
      const a = (c.width + e.size[0]) / 2,
        b = e.position[1]
      result.push({
        ...e,
        position: [
          x + a * Math.cos(heading) - b * Math.sin(heading),
          y + a * Math.sin(heading) + b * Math.cos(heading),
          e.size[0] / 2,
        ],
      })
    } else {
      result.push(e)
    }
  }
  return result
}
export function validateEnvironment(env: Environment, c: Dimensions, p?: PhysicsSpec) {
  keys(env, 'field scenario')
  const { field, scenario: s } = env
  validateField(field)
  keys(s, 'version id fieldId revision alliance pose pieces obstacles friction moves')
  check(
    s.version === 1 &&
      identifier(s.id) &&
      s.fieldId === field.id &&
      s.revision === field.revision &&
      field.starts.some((v) => v.alliance === s.alliance) &&
      ['all', 'loose', 'none'].includes(s.pieces) &&
      typeof s.obstacles === 'boolean' &&
      within(s.friction, 0, 2) &&
      list(s.moves, 96),
    'Invalid or incompatible field scenario',
  )
  keys(s.pose, 'x y heading')
  pose(s.pose)
  const moved = new Set<string>()
  for (const m of s.moves) {
    keys(m, 'id x y')
    const entity = field.entities.find((e) => e.id === m.id && canStage(e))
    check(
      entity && !moved.has(m.id) && Number.isFinite(m.x) && Number.isFinite(m.y),
      'Invalid piece placement',
    )
    bounds(stage(entity, m.x, m.y), field.side)
    moved.add(m.id)
  }
  const { x, y, heading } = s.pose
  const cos = Math.abs(Math.cos(heading)),
    sin = Math.abs(Math.sin(heading))
  check(
    2 * Math.abs(x) + c.width * cos + c.length * sin <= field.side + 1e-8 &&
      2 * Math.abs(y) + c.length * cos + c.width * sin <= field.side + 1e-8,
    'Robot footprint crosses the perimeter',
  )
  const robotIds = new Set(p && [...p.links, ...p.colliders, ...p.probes].map((v) => v.id))
  for (const e of field.entities) check(!robotIds.has(e.id), `Robot and field both use ${e.id}`)
  for (const r of field.rockers ?? [])
    for (const item of [r, ...r.parts])
      check(!robotIds.has(item.id), `Robot and field both use ${item.id}`)
  const entities = placed(env, c)
  for (const e of entities) if (e.reserveFor === undefined) bounds(e, field.side)
  return entities
}
export function parseScenario(json: string, c: Dimensions): Environment {
  check(json.length <= fieldLimit * 2, 'Scenario exceeds limit')
  const env = JSON.parse(json)
  validateEnvironment(env, c)
  return env
}
