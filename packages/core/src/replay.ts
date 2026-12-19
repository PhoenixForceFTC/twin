import { checkedTrace, type Trace, type TrackPoint } from './trajectory.ts'
import { periods } from './competition.ts'
import { rollerIds, rollerChannels } from './rollers.ts'
import { actions } from './transport.ts'
import { validateEnvironment, type Environment } from './field.ts'
import { validateDefinition, type RobotDefinition } from './definition.ts'
import type { State } from './index.ts'
import { FIELD, HZ } from './constants.ts'
import { triple, within } from './physics.ts'

export const runLimit = 32 * 1024 * 1024
export const frameLimit = 30 * HZ + 1
export interface JavaEntry {
  index: number
  event?: string
  telemetry?: [string, string][]
}
export interface JavaRun {
  version: 1
  program: string
  digest: string
  runtime: string
  compatibility: string
  protocol: 2
  entries: JavaEntry[]
}
export interface Run {
  auto?: Trace
  stride?: 12
  environment?: Environment
  java?: JavaRun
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
  for (const item of run.java?.entries ?? [])
    if (item.event) events.push({ index: item.index, label: item.event })
  for (const [index, s] of run.frames.entries()) {
    for (const e of s.practice?.events ?? [])
      events.push({
        index,
        label: [e.action, e.piece, e.target, e.points ? `+${e.points}` : e.status]
          .filter(Boolean)
          .join(' · '),
      })
    if (!s.practice)
      for (const e of s.physics?.inventory?.changes ?? [])
        events.push({ index, label: `${e.action} · ${e.id}` })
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
  return events.sort((a, b) => a.index - b.index)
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
// Snapshot JSON metadata by value, including nested hardware and field properties.
function copy<T>(input: T): T {
  return JSON.parse(JSON.stringify(input)) as T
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
  #tick: number
  #pending?: State
  constructor(
    definition: RobotDefinition,
    engine: string,
    initial: State,
    java?: JavaRun,
    environment?: Environment,
    auto?: Trace,
  ) {
    this.#tick = initial.tick
    this.run = {
      ...(initial.practice && initial.practice.period !== 'Free' ? { stride: 12 as const } : {}),
      version: 1,
      engine,
      hz: HZ,
      field: environment?.field.side ?? FIELD,
      environment: environment && copy(environment),
      definition: copy(validateDefinition(definition)),
      frames: [initial],
      auto: auto ? copy(checkedTrace(auto, [initial])) : undefined,
      java: java && copy(java),
    }
    this.#bytes = bytes(JSON.stringify(this.run))
    valid(this.#bytes < runLimit)
  }
  annotate(item: Omit<JavaEntry, 'index'>) {
    const trace = this.run.java
    if (!trace) return true
    // Sparse runs retain telemetry at sampled ticks. Lifecycle markers force a sample.
    if (this.#pending && !item.event) return true
    if (!this.finish()) return false
    const entry = { ...item, index: this.run.frames.length - 1 }
    const cost = bytes(JSON.stringify(entry)) + 1
    if (this.#bytes + cost > runLimit || trace.entries.length >= 8192) return false
    this.#bytes += cost
    trace.entries.push(entry)
    return true
  }
  append(s: State, observation?: TrackPoint) {
    const frames = this.run.frames
    const prev = frames.at(-1)
    if (!prev || s.tick !== this.#tick + 1 || frames.length >= frameLimit) return false
    if (observation && this.run.auto) {
      const samples = this.run.auto.samples
      if (samples.length !== s.tick || samples.length >= frameLimit) return false
      const cost = JSON.stringify(observation).length + 1
      // Reserve room for the corresponding full frame before advancing the trace.
      if (this.#bytes + cost >= runLimit) return false
      this.#bytes += cost
      samples.push({
        ...observation,
        actual: { ...observation.actual },
        estimate: { ...observation.estimate },
      })
    }
    this.#tick = s.tick
    this.#pending = s
    if (
      this.run.stride &&
      s.tick % this.run.stride &&
      !s.practice?.events.length &&
      !s.physics?.inventory?.changes.length
    )
      return true
    return this.finish()
  }
  finish() {
    const s = this.#pending
    if (!s) return true
    this.#pending = undefined
    const frames = this.run.frames
    const json = JSON.stringify(s)
    this.#bytes += 1 + (/[^\p{ASCII}]/u.test(json) ? bytes(json) : json.length)
    if (this.#bytes > runLimit) {
      // An oversized final sparse frame cannot leave a longer trace than the clip.
      const samples = this.run.auto?.samples
      if (samples) samples.length = Math.min(samples.length, (frames.at(-1)?.tick ?? 0) + 1)
      return false
    }
    frames.push(s)
    return true
  }
}
export function parseRun(json: string): Run {
  valid(json.length <= runLimit && bytes(json) <= runLimit)
  const run = JSON.parse(json) as Run
  valid(
    run?.version === 1 &&
      (run.stride === undefined || (run.stride === 12 && run.frames?.[0]?.practice)) &&
      run.hz === HZ &&
      run.field === (run.environment?.field.side ?? FIELD) &&
      typeof run.engine === 'string' &&
      run.engine.length > 0 &&
      run.engine.length < 64 &&
      Array.isArray(run.frames) &&
      run.frames.length > 0 &&
      run.frames.length <= frameLimit,
  )
  run.definition = validateDefinition(run.definition)
  if (run.java !== undefined) {
    const j = run.java
    valid(
      j?.version === 1 &&
        j.protocol === 2 &&
        typeof j.program === 'string' &&
        /^[a-zA-Z_][\w.]{0,127}$/.test(j.program) &&
        typeof j.digest === 'string' &&
        /^[a-f0-9]{64}$/.test(j.digest) &&
        typeof j.runtime === 'string' &&
        /^\d+\.\d+\.\d+$/.test(j.runtime) &&
        j.runtime.length <= 32 &&
        typeof j.compatibility === 'string' &&
        /^\d+\.\d+\.\d+$/.test(j.compatibility) &&
        j.compatibility.length <= 32 &&
        Array.isArray(j.entries) &&
        j.entries.length <= 8192,
    )
    let previous = 0
    for (const row of j.entries) {
      valid(Number.isInteger(row.index) && row.index >= previous && row.index < run.frames.length)
      previous = row.index
      if (row.event !== undefined) valid(typeof row.event === 'string' && row.event.length <= 2048)
      if (row.telemetry !== undefined)
        valid(
          Array.isArray(row.telemetry) &&
            row.telemetry.length <= 256 &&
            row.telemetry.every(
              (pair) =>
                Array.isArray(pair) &&
                pair.length === 2 &&
                pair.every((v) => typeof v === 'string' && v.length <= 1024),
            ),
        )
    }
  }
  const p = run.definition.physics
  valid((run.engine === 'kinematic') === !p)
  if (run.environment !== undefined) valid(p && run.environment)
  const entities = run.environment
    ? validateEnvironment(run.environment, run.definition.config, p).filter((e) => !e.fixed)
    : p?.objects
  const bodyIds = [
    'chassis',
    ...(entities?.map((o) => o.id) ?? []),
    ...(run.environment?.field.rockers?.map((r) => r.id) ?? []),
    ...(p?.links.map((j) => j.id) ?? []),
  ]
  const pieces = new Set(entities?.filter((e) => 'piece' in e && e.piece).map((e) => e.id))
  const initial = run.frames[0]?.tick
  valid(Number.isSafeInteger(initial) && initial !== undefined && initial >= 0)
  for (const [i, s] of run.frames.entries()) {
    valid(
      (i && run.stride
        ? Number.isSafeInteger(s.tick) &&
          within(s.tick - (run.frames[i - 1]?.tick ?? NaN), 1, run.stride)
        : s.tick === initial + i) &&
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
    const r = f.rollers
    if (r !== undefined || p.rollers !== undefined) {
      valid(
        p.rollers &&
          r &&
          typeof r.detected === 'boolean' &&
          typeof r.jam === 'boolean' &&
          rollerIds.every((k) =>
            within(r.commands[k], rollerChannels[k][0], rollerChannels[k][1]),
          ) &&
          [r.wheel, r.transfer].every((a) =>
            finite([a.angle, a.rate, a.ticks, a.ticksPerSecond, a.power], 5),
          ) &&
          within(r.gate, 0, 1) &&
          within(r.hood, 0, p.rollers.hoodRange) &&
          within(r.slide, 0, p.rollers.slideLimit) &&
          within(r.analogTurns, 0, 1) &&
          Number.isFinite(r.yawTicks),
      )
    }
    const capacity = p.transport?.capacity ?? p.rollers?.capacity ?? 0
    const inv = f.inventory
    if (inv !== undefined) {
      valid(
        capacity &&
          inv &&
          [inv.collected, inv.launched, inv.placed].every(
            (n) => Number.isSafeInteger(n) && n >= 0,
          ) &&
          Array.isArray(inv.held) &&
          inv.held.length <= capacity &&
          new Set(inv.held.map((h) => h.id)).size === inv.held.length &&
          new Set(inv.held.map((h) => h.slot)).size === inv.held.length &&
          inv.held.every(
            (h) =>
              pieces.has(h.id) &&
              Number.isInteger(h.slot) &&
              within(h.slot, 0, capacity - 1) &&
              ['stored', 'transfer', 'feeding', 'blocked'].includes(h.phase),
          ) &&
          inv.held.length + inv.launched + inv.placed === inv.collected &&
          (inv.candidate === undefined || pieces.has(inv.candidate)) &&
          Array.isArray(inv.changes) &&
          inv.changes.length <= 8 &&
          inv.changes.every((e) => pieces.has(e.id) && actions.includes(e.action)),
      )
    }
    const m = s.practice
    if (run.stride) valid(m)
    if (m !== undefined) {
      const text = (v: unknown) => typeof v === 'string' && v.length <= 80
      valid(
        m &&
          m.tick === s.tick &&
          run.environment &&
          m.ruleset === run.environment.field.ruleset &&
          m.alliance === run.environment.scenario.alliance &&
          periods.includes(m.period) &&
          typeof m.unresolved === 'boolean' &&
          [m.remaining, m.still, m.total, m.estimate].every(
            (v) => Number.isSafeInteger(v) && v >= 0,
          ) &&
          Array.isArray(m.candidates) &&
          m.candidates.length <= 128 &&
          m.candidates.every((id) => pieces.has(id)) &&
          Array.isArray(m.events) &&
          m.events.length <= 260 &&
          m.events.every(
            (e) =>
              e.tick === s.tick &&
              text(e.action) &&
              text(e.target) &&
              e.ruleset === m.ruleset &&
              e.alliance === m.alliance &&
              ['supported', 'estimate', 'observation', 'unresolved'].includes(e.status) &&
              (e.piece === undefined || pieces.has(e.piece)) &&
              within(e.points, -100, 100),
          ),
      )
    }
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
  if (run.auto !== undefined) {
    valid(run.java)
    run.auto = checkedTrace(run.auto, run.frames)
  }
  return run
}
