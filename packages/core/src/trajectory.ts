import type { Pose } from './drive.ts'
import type { State } from './index.ts'
import { within } from './physics.ts'
import { HZ } from './constants.ts'
import type { Run } from './replay.ts'

export type XY = Pick<Pose, 'x' | 'y'>
export interface Segment {
  controls: XY[]
  end: Pose
  heading: 'constant' | 'linear'
}
export interface Trajectory {
  version: 1
  frame: 'center-xRed-yForward-zUp-m-rad'
  id: string
  source: string
  start: Pose
  segments: Segment[]
}
export const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
export const separation = (a: XY, b: XY) => Math.hypot(a.x - b.x, a.y - b.y)
const label = (s: string) => typeof s === 'string' && /^[\w .-]{1,64}$/.test(s)
const xy = (p: XY) => within(p?.x, -4, 4) && within(p?.y, -4, 4)
const waypoint = (p: Pose) => xy(p) && within(p.heading, -Math.PI, Math.PI)
const point = ({ x, y }: XY) => ({ x, y })
const pose = ({ x, y, heading }: Pose) => ({ x, y, heading })

/** Rebuild from a whitelist. No source paths, URLs or commands. */
export function trajectory(p: Trajectory): Trajectory {
  if (
    p?.version !== 1 ||
    p.frame !== 'center-xRed-yForward-zUp-m-rad' ||
    !label(p.id) ||
    !label(p.source) ||
    !waypoint(p.start) ||
    !Array.isArray(p.segments) ||
    !p.segments.length ||
    p.segments.length > 8
  )
    throw Error('Expected a v1 TWIN trajectory in metres and radians with 1–8 segments.')
  let start = p.start
  const segments = p.segments.map((s, i) => {
    if (
      !waypoint(s?.end) ||
      !Array.isArray(s.controls) ||
      s.controls.length > 2 ||
      !s.controls.every(xy) ||
      (s.heading !== 'linear' && s.heading !== 'constant') ||
      (s.heading === 'constant' && s.end.heading !== start.heading) ||
      separation(start, s.end) < 0.001 ||
      [start, ...s.controls].some((a, j) => separation(a, s.controls[j] ?? s.end) < 0.001)
    )
      throw Error(`Invalid segment ${i + 1}. Check pose, heading and distinct control points.`)
    start = s.end
    return { end: pose(s.end), controls: s.controls.map(point), heading: s.heading }
  })
  return { version: 1, frame: p.frame, id: p.id, source: p.source, start: pose(p.start), segments }
}
export function parseTrajectory(json: string) {
  if (json.length > 16384) throw Error('Trajectory exceeds 16 KiB')
  return trajectory(JSON.parse(json))
}
export function opposite(p: Trajectory) {
  const flip = (v: Pose) => ({ x: -v.x, y: -v.y, heading: angle(v.heading + Math.PI) })
  return trajectory({
    ...p,
    start: flip(p.start),
    segments: p.segments.map((s) => ({
      ...s,
      end: flip(s.end),
      controls: s.controls.map((v) => ({ x: -v.x, y: -v.y })),
    })),
  })
}
/** Geometry only, never a motion controller. */
export function polyline(p: Trajectory) {
  let start = p.start
  const line: XY[] = [start]
  for (const s of p.segments) {
    const count = s.controls.length ? 64 : 1
    for (let i = 1; i < count; i++) {
      const t = i / count
      let q: XY[] = [start, ...s.controls, s.end]
      while (q.length > 1)
        q = q.slice(1).map((b, j) => {
          const a = q[j] as XY
          return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
        })
      line.push(q[0] as XY)
    }
    line.push(s.end)
    start = s.end
  }
  return line
}
export function nearest(p: XY, line: XY[]) {
  let best = line[0] as XY,
    d = Infinity
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1] as XY,
      b = line[i] as XY,
      x = b.x - a.x,
      y = b.y - a.y
    const t = Math.min(1, Math.max(0, ((p.x - a.x) * x + (p.y - a.y) * y) / (x * x + y * y || 1)))
    const dx = p.x - a.x - t * x,
      dy = p.y - a.y - t * y
    if (dx * dx + dy * dy < d) {
      d = dx * dx + dy * dy
      best = { x: a.x + t * x, y: a.y + t * y }
    }
  }
  return best
}

export type Localization = 'ideal' | 'encoders'
export interface AutoSpec {
  plan: Trajectory
  library: string
  tuning: string
  localization: Localization
}
export interface TrackPoint {
  actual: Pose
  estimate: Pose
  speed: number
  spin: number
  collisions: number
  collected: number
  launched: number
  placed: number
  score?: number
  provisional?: number
}
export interface Trace extends AutoSpec {
  samples: TrackPoint[]
}
export function observation(s: State, estimate: Pose, solids: Set<string>): TrackPoint {
  const inv = s.physics?.inventory
  const collisions =
    s.physics?.collisions.filter(
      (e) => e.started && e.a !== 'floor' && e.b !== 'floor' && solids.has(e.a) !== solids.has(e.b),
    ).length ?? 0
  return {
    actual: pose(s.pose),
    estimate: pose(estimate),
    speed: Math.hypot(s.velocity.x, s.velocity.y),
    spin: Math.abs(s.velocity.turn),
    collisions,
    collected: inv?.collected ?? 0,
    launched: inv?.launched ?? 0,
    placed: inv?.placed ?? 0,
    ...(s.practice ? { score: s.practice.total, provisional: s.practice.estimate } : {}),
  }
}
export function checkedTrace(t: Trace, frames: State[]): Trace {
  const samples = t?.samples
  const good = (p: Pose) => [p?.x, p?.y, p?.heading].every((v) => within(v, -1e6, 1e6))
  const count = (n: number) => Number.isSafeInteger(n) && within(n, 0, 1e6)
  if (
    !Array.isArray(samples) ||
    !samples.length ||
    samples.length > 30 * HZ + 1 ||
    frames[0]?.tick !== 0 ||
    samples.length - 1 > (frames.at(-1)?.tick ?? -1) ||
    !label(t.library) ||
    !label(t.tuning) ||
    !['ideal', 'encoders'].includes(t.localization) ||
    samples.some(
      (v) =>
        !good(v?.actual) ||
        !good(v.estimate) ||
        !within(v.speed, 0, 1e6) ||
        !within(v.spin, 0, 1e6) ||
        ![v.collisions, v.collected, v.launched, v.placed].every(count) ||
        (v.score !== undefined && !count(v.score)) ||
        (v.provisional !== undefined && !count(v.provisional)) ||
        (t.localization === 'ideal' &&
          (separation(v.actual, v.estimate) > 1e-8 ||
            Math.abs(v.actual.heading - v.estimate.heading) > 1e-8)),
    ) ||
    frames.some((s) => {
      const a = samples[s.tick]?.actual
      return a && (separation(s.pose, a) > 1e-8 || Math.abs(s.pose.heading - a.heading) > 1e-8)
    })
  )
    throw Error('Invalid autonomous trace')
  return { ...t, plan: trajectory(t.plan) }
}
export function analyze(trace: Trace, tick = Infinity) {
  const { plan, samples } = trace,
    i = Math.min(samples.length - 1, tick),
    last = samples[i]
  if (!last) throw Error('Missing autonomous sample')
  const line = polyline(plan),
    target = (plan.segments.at(-1) as Segment).end
  let distance = 0,
    peakSpeed = 0,
    peakSpin = 0,
    collisions = 0,
    sum = 0,
    maxCross = 0
  for (let j = 0; j <= i; j++) {
    const s = samples[j] as TrackPoint
    if (j) distance += separation(s.actual, (samples[j - 1] as TrackPoint).actual)
    const cross = separation(s.actual, nearest(s.actual, line))
    sum += cross * cross
    maxCross = Math.max(cross, maxCross)
    peakSpeed = Math.max(s.speed, peakSpeed)
    peakSpin = Math.max(s.spin, peakSpin)
    collisions += s.collisions
  }
  return {
    seconds: i / HZ,
    distance,
    peakSpeed,
    peakSpin,
    collisions,
    rms: Math.sqrt(sum / (i + 1)),
    maxCross,
    endpoint: separation(last.actual, target),
    heading: Math.abs(angle(last.actual.heading - target.heading)),
    drift: separation(last.actual, last.estimate),
    collected: last.collected,
    launched: last.launched,
    placed: last.placed,
    score: last.score,
    provisional: last.provisional,
  }
}
export function differences(a: Run, b: Run) {
  const config = (r: Run) => ({
    'robot ID': r.definition.id,
    robot: r.definition.config,
    physics: r.definition.physics,
    bindings: r.definition.wheels,
    model: r.definition.asset?.id,
    attachments: r.definition.attachments,
    calibration: r.definition.calibration,
    engine: r.engine,
    field: r.environment?.field,
    scenario: r.environment?.scenario,
    clock: r.frames[0]?.practice?.period,
    program: r.java?.program,
    sources: r.java?.digest,
    runtime: r.java?.runtime,
    compatibility: r.java?.compatibility,
    library: r.auto?.library,
    tuning: r.auto?.tuning,
    localization: r.auto?.localization,
    plan: r.auto?.plan,
  })
  const left = config(a),
    right = config(b)
  return (Object.keys(left) as (keyof typeof left)[]).filter(
    (k) => JSON.stringify(left[k]) !== JSON.stringify(right[k]),
  )
}
