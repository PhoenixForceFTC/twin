import {
  HZ,
  placed,
  type Environment,
  type Practice,
  type Rules,
  type State,
  type CompetitionEvent,
  type RobotConfig,
  type Vector,
  type FieldDefinition,
} from '@twin/core'
import { observeField } from './fieldScoring.ts'
import { biobuzz } from './courses.ts'

// FIRST FTC 2026–27, Game Details TU14 §§10.4–10.5, Table 10-2.
const points = { leave: 3, park: 5, garden: 1 }
export const autoEnd = 30 * HZ,
  teleopStart = autoEnd + 8 * HZ,
  teleopEnd = teleopStart + 120 * HZ
type Zone = FieldDefinition['zones'][number]
export function intersectsGarden(z: Zone, [x, y, height]: Vector, r: number) {
  const dx = Math.max(0, Math.abs(z.x - x) - z.width / 2)
  const dy = Math.max(0, Math.abs(z.y - y) - z.length / 2)
  return height >= 0 && dx * dx + dy * dy <= r * r
}
function footprint(f: Pick<State, 'pose'>, c: RobotConfig) {
  const { x, y, heading } = f.pose
  const a = Math.cos(heading),
    b = Math.sin(heading)
  const u = c.width / 2,
    v = c.length / 2
  const w = Math.abs(a) * u + Math.abs(b) * v,
    h = Math.abs(b) * u + Math.abs(a) * v
  return {
    left: Math.max(Math.abs(x) + w, Math.abs(y) + h) < biobuzz.side / 2 - 0.001,
    overlaps(z: Zone) {
      const dx = z.x - x,
        dy = z.y - y
      const i = z.width / 2,
        j = z.length / 2
      return (
        Math.abs(dx) <= i + w &&
        Math.abs(dy) <= j + h &&
        Math.abs(a * dx + b * dy) <= u + Math.abs(a) * i + Math.abs(b) * j &&
        Math.abs(-b * dx + a * dy) <= v + Math.abs(b) * i + Math.abs(a) * j
      )
    },
  }
}
export function supported(env: Environment) {
  return env.field === biobuzz || JSON.stringify(env.field) === JSON.stringify(biobuzz)
}
export function competition(env: Environment, c: RobotConfig, timed: boolean): Rules {
  if (!supported(env)) throw Error('Unsupported rules package')
  const {
    field,
    scenario: { alliance, pose },
  } = env
  const startedAtWall = !footprint({ pose }, c).left
  const ruleset = field.ruleset
  const entities = placed(env, c)
  const hinge = field.rockers?.find((r) => r.id === `hive-${alliance}`)
  if (!hinge) throw Error('Missing HIVE')
  let observe: ReturnType<typeof observeField> | undefined
  const pieces = new Map(
    entities.filter((e) => !e.fixed && e.piece).map((e) => [e.id, e.size[0] / 2]),
  )
  const zone = (suffix: string) => {
    const z = field.zones.find((zone) => zone.id === [alliance, suffix].join('-'))
    if (!z) throw Error('Missing scoring zone')
    return z
  }
  const garden = zone('garden'),
    loading = zone('loading')
  return (s, prev) => {
    if (prev?.period === 'Complete' || (prev && prev.tick >= s.tick)) return prev
    const tick = s.tick
    const events: CompetitionEvent[] = []
    const emit = (
      action: string,
      target: string,
      status: CompetitionEvent['status'],
      value = 0,
      piece?: string,
    ) => {
      events.push({ tick, action, target, status, points: value, piece, alliance, ruleset })
    }
    if (!prev || !observe) observe = observeField(hinge, entities, alliance)
    const fieldState = observe(s, emit, timed, teleopStart, teleopEnd)
    const inventory = s.physics?.inventory
    for (const e of inventory?.changes ?? []) emit(e.action, 'transport', 'observation', 0, e.id)
    const candidates: string[] = []
    let resting =
      !fieldState.moving &&
      Math.hypot(s.velocity.x, s.velocity.y) < 0.01 &&
      Math.abs(s.velocity.turn) < 0.01 &&
      !s.physics?.joints.some((j) => Math.abs(j.velocity) > 0.02)
    for (const b of s.physics?.bodies ?? []) {
      const r = pieces.get(b.id)
      if (!r || b.position[2] < -r || inventory?.held.some((h) => h.id === b.id)) continue
      if (Math.hypot(...b.velocity) > 0.02) resting = false
      if (intersectsGarden(garden, b.position, r)) candidates.push(b.id)
    }
    if (prev) {
      for (const id of candidates)
        if (!prev.candidates.includes(id)) emit('enter', garden.id, 'estimate', 0, id)
      for (const id of prev.candidates)
        if (!candidates.includes(id)) emit('exit', garden.id, 'estimate', 0, id)
    }
    const still = resting ? (prev?.still ?? 0) + 1 : 0
    const period = !timed
      ? 'Free'
      : tick < autoEnd
        ? 'Auto'
        : tick < teleopStart
          ? 'Transition'
          : tick < teleopEnd
            ? 'Teleop'
            : still >= 30 || tick >= teleopEnd + 5 * HZ
              ? 'Complete'
              : 'Settling'
    const remaining =
      period === 'Auto'
        ? autoEnd - tick
        : period === 'Transition'
          ? teleopStart - tick
          : period === 'Teleop'
            ? teleopEnd - tick
            : 0
    if (period !== prev?.period) emit(period, 'clock', 'observation')
    if (timed && (tick === autoEnd || tick === teleopEnd)) {
      const robot = footprint(s, c)
      const moved =
        Math.hypot(s.pose.x - pose.x, s.pose.y - pose.y) > 0.001 ||
        Math.abs(s.pose.heading - pose.heading) > 0.001
      if (tick === autoEnd && startedAtWall && robot.left && moved)
        emit('LEAVE', 'perimeter', 'supported', points.leave)
      if (moved && robot.overlaps(loading))
        emit(tick === autoEnd ? 'AUTO PARK' : 'TELEOP PARK', loading.id, 'supported', points.park)
    }
    const unsettled = period === 'Complete' && (still < 30 || !!inventory?.held.length)
    let unresolved = unsettled || fieldState.review
    if (period === 'Complete') {
      if (still >= 30) {
        unresolved = fieldState.finish() || unresolved
        for (const id of candidates) emit('GARDEN', garden.id, 'supported', points.garden, id)
      }
      if (unsettled) emit('Review held pieces or motion', garden.id, 'unresolved')
    }
    const total = (prev?.total ?? 0) + events.reduce((n, e) => n + e.points, 0)
    return {
      tick,
      ruleset,
      period,
      remaining,
      alliance,
      total,
      candidates,
      estimate: period === 'Complete' ? total : total + candidates.length,
      events,
      still,
      unresolved,
    } satisfies Practice
  }
}
