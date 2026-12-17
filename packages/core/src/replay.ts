import { validateDefinition, type RobotDefinition } from './definition.ts'
import type { State } from './index.ts'
import { FIELD, HZ } from './constants.ts'
import { triple, within } from './physics.ts'

export const runLimit = 32 * 1024 * 1024
export const frameLimit = 30 * HZ + 1
export interface Run {
  version: 1
  engine: string
  hz: number
  field: number
  definition: RobotDefinition
  frames: State[]
}
export type Marker = { index: number; label: string }
export function markers(run: Run) {
  const events: Marker[] = []
  for (const [index, s] of run.frames.entries()) {
    for (const e of s.physics?.collisions ?? [])
      events.push({ index, label: `${e.a} / ${e.b} · ${e.started ? 'enter' : 'exit'}` })
    for (const [i, j] of s.physics?.joints.entries() ?? []) {
      const prev = run.frames[index - 1]?.physics?.joints[i]
      if (j.limit && j.limit !== prev?.limit)
        events.push({ index, label: `${j.id} · ${j.limit === 1 ? 'upper' : 'lower'} limit` })
      if (prev && prev.command !== j.command)
        events.push({ index, label: `${j.id} · command ${j.command.toFixed(2)}` })
    }
  }
  return events
}
export function seek(run: Run, index: number) {
  if (!Number.isFinite(index)) throw Error('Invalid timeline index')
  const s = run.frames[Math.max(0, Math.min(run.frames.length - 1, Math.round(index)))]
  if (!s) throw Error('Empty recording')
  return s
}
function valid(ok: unknown): asserts ok {
  if (!ok) throw Error('Invalid or incompatible TWIN recording')
}
function finite(a: unknown, n: number) {
  return Array.isArray(a) && a.length === n && a.every((x) => within(x, -1e12, 1e12))
}
function bytes(text: string) {
  // Core runs without TextEncoder or Node globals. Count UTF-8 bytes by code point.
  let size = 0
  for (const ch of text) {
    const c = ch.codePointAt(0) ?? 0
    size += c < 128 ? 1 : c < 2048 ? 2 : c < 65536 ? 3 : 4
  }
  return size
}
export class Capture {
  readonly run: Run
  #bytes: number
  constructor(definition: RobotDefinition, engine: string, initial: State) {
    this.run = {
      version: 1,
      engine,
      hz: HZ,
      field: FIELD,
      definition: validateDefinition(definition),
      frames: [initial],
    }
    this.#bytes = bytes(JSON.stringify(this.run))
    valid(this.#bytes < runLimit)
  }
  append(s: State) {
    const frames = this.run.frames
    const prev = frames.at(-1)
    if (!prev || s.tick !== prev.tick + 1 || frames.length >= frameLimit) return false
    const json = JSON.stringify(s)
    this.#bytes += 1 + (/[^\p{ASCII}]/u.test(json) ? bytes(json) : json.length)
    if (this.#bytes > runLimit) return false
    frames.push(s)
    return true
  }
}
export function parseRun(json: string): Run {
  valid(json.length <= runLimit && bytes(json) <= runLimit)
  const run = JSON.parse(json) as Run
  valid(
    run?.version === 1 &&
      run.hz === HZ &&
      run.field === FIELD &&
      typeof run.engine === 'string' &&
      run.engine.length > 0 &&
      run.engine.length < 64 &&
      Array.isArray(run.frames) &&
      run.frames.length > 0 &&
      run.frames.length <= frameLimit,
  )
  run.definition = validateDefinition(run.definition)
  const p = run.definition.physics
  valid((run.engine === 'kinematic') === !p)
  const bodyIds = [
    'chassis',
    ...(p?.objects.map((o) => o.id) ?? []),
    ...(p?.links.map((j) => j.id) ?? []),
  ]
  const initial = run.frames[0]?.tick
  valid(Number.isSafeInteger(initial) && initial !== undefined && initial >= 0)
  for (const [i, s] of run.frames.entries()) {
    valid(
      s.tick === initial + i &&
        finite(
          [s.pose.x, s.pose.y, s.pose.heading, s.imu, s.input.forward, s.input.left, s.input.turn],
          7,
        ),
    )
    for (const v of [s.velocity, s.command]) valid(finite([v.x, v.y, v.turn], 3))
    for (const w of [s.powers, s.angles, s.rates, s.encoders]) valid(finite(w, 4))
    const f = s.physics
    valid((f !== undefined) === (p !== undefined))
    if (!f || !p) continue
    valid(
      Array.isArray(f.bodies) &&
        f.bodies.length === bodyIds.length &&
        triple(f.force, 5000) &&
        within(f.torque, -250, 250) &&
        Number.isInteger(f.active) &&
        Number.isInteger(f.colliders),
    )
    for (const [k, b] of f.bodies.entries())
      valid(
        b.id === bodyIds[k] &&
          triple(b.position, 1e6) &&
          triple(b.velocity, 1e6) &&
          finite(b.rotation, 4) &&
          Math.abs(Math.hypot(...b.rotation) - 1) < 0.001 &&
          typeof b.asleep === 'boolean',
      )
    valid(
      Array.isArray(f.contacts) &&
        f.contacts.length <= 32 &&
        f.contacts.every((v) => triple(v, 1e6)) &&
        Array.isArray(f.collisions) &&
        f.collisions.length <= 64,
    )
    for (const e of f.collisions)
      valid(
        typeof e.a === 'string' &&
          e.a.length <= 48 &&
          typeof e.b === 'string' &&
          e.b.length <= 48 &&
          typeof e.started === 'boolean',
      )
    valid(
      Array.isArray(f.joints) &&
        f.joints.length === p.links.length &&
        Array.isArray(f.readings) &&
        f.readings.length === p.probes.length,
    )
    for (const [k, j] of f.joints.entries())
      valid(
        j.id === p.links[k]?.id &&
          j.kind === p.links[k]?.kind &&
          j.drive === (j.kind === 'fixed' ? null : p.links[k]?.drive) &&
          [-1, 0, 1].includes(j.limit) &&
          finite([j.command, j.position, j.velocity, j.shaftRate, j.encoder, j.limit], 6),
      )
    for (const [k, r] of f.readings.entries())
      valid(
        r.id === p.probes[k]?.id &&
          r.kind === p.probes[k]?.kind &&
          triple(r.origin, 1e6) &&
          triple(r.end, 1e6) &&
          (r.value === null || within(r.value, 0, 10)),
      )
  }
  return run
}
