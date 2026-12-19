import {
  HZ,
  axisRotation,
  plus,
  rotate,
  type Alliance,
  type BodyState,
  type Entity,
  type Rocker,
  type State,
  type Vector,
} from '@twin/core'
import { flowers, mouth, season } from './biobuzz.ts'

const f = season.flower,
  h = season.hive
const top = f.height.value,
  bottom = top - f.span.value + f.middleThickness.value
const bore = f.top.value / 2
const cages = flowers()
type Cage = (typeof cages)[number]
type Award = (
  action: string,
  target: string,
  status: 'supported' | 'unresolved' | 'observation' | 'estimate',
  points?: number,
  id?: string,
) => void
const radial = (v: Vector, c: Cage) => Math.hypot(v[0] - c.x, v[1] - c.y)
export function inFlower(v: Vector, c: Cage, r: number) {
  const dz = Math.max(bottom - v[2], v[2] - top, 0)
  return Math.hypot(dz, Math.max(0, radial(v, c) - bore)) < r
}
function local(p: Vector, r: Rocker, angle: number) {
  return rotate(axisRotation([1, 0, 0], -angle), plus(p, r.pivot, -1))
}
function aperture([x, , z]: Vector, radius: number) {
  const slope = (h.peak.value - h.shoulder.value) / (h.width.value / 2)
  const roof = h.peak.value - Math.abs(x) * slope
  return (
    Math.abs(x) + radius <= h.width.value / 2 &&
    z >= h.floor.value + radius &&
    z + radius * Math.hypot(1, slope) <= h.floor.value + roof
  )
}
function crossing(a: Vector, b: Vector, t: number) {
  return plus(a, plus(b, a, -1), t)
}

// History belongs to this live match only. Reset creates a new observer. A
// replay consumes the recorded awards and never reconstructs a launch.
export function observeField(hinge: Rocker, entities: Entity[], alliance: Alliance) {
  const pieces = new Map(entities.filter((e) => e.piece && !e.fixed).map((e) => [e.id, e]))
  const previous = new Map<string, Vector>()
  const launched = new Set<string>(),
    entered = new Set<string>(),
    departing = new Set<string>()
  const admitted = new Map<string, string>()
  const impacts = new Set<string>()
  const preloaded = new Set(
    entities.filter((e) => e.role === 'loaded' && e.piece?.alliance === alliance).map((e) => e.id),
  )
  const panels = new Set(hinge.parts.map((v) => v.id))
  let angle = hinge.initial,
    end = Math.sign(angle),
    interference = false,
    review = false
  const contact = hinge.limit - hinge.stroke
  return (s: State, emit: Award, timed: boolean, teleopStart: number, teleopEnd: number) => {
    const frame = s.physics
    const body = frame?.bodies.find((b) => b.id === hinge.id)
    if (!body || !frame) return { moving: false, review, finish: () => review }
    const last = angle
    angle = 2 * Math.atan2(body.rotation[0], body.rotation[3])
    const moving = Math.abs(last - angle) * HZ > 0.02
    for (const change of frame.inventory?.changes ?? []) {
      if (change.action === 'launch') launched.add(change.id)
    }
    const active: BodyState[] = []
    for (const b of frame.bodies) {
      const e = pieces.get(b.id)
      if (!e) continue
      const v = b.position,
        a = previous.get(b.id)
      previous.set(b.id, v)
      if (frame.inventory?.held.some((item) => item.id === b.id)) {
        launched.delete(b.id)
        preloaded.delete(b.id)
        impacts.delete(b.id)
        departing.delete(b.id)
        entered.delete(b.id)
        admitted.delete(b.id)
        continue
      }
      active.push(b)
      if (v[2] < hinge.pivot[2] - mouth) {
        departing.delete(b.id)
        preloaded.delete(b.id)
      }
      const radius = e.size[0] / 2
      if (a && launched.has(b.id) && end * angle > 0) {
        const before = local(a, hinge, last),
          now = local(v, hinge, angle)
        if (end * before[1] > mouth && end * now[1] <= mouth) {
          const hit = crossing(before, now, (end * mouth - before[1]) / (now[1] - before[1]))
          if (aperture(hit, radius)) {
            entered.add(b.id)
            emit('CELL entry', hinge.id, 'observation', 0, b.id)
          }
        }
      }
      if (
        entered.has(b.id) &&
        end * local(v, hinge, angle)[1] > mouth + radius &&
        end * angle > 0
      ) {
        entered.delete(b.id)
        impacts.delete(b.id)
      }
      const cage = admitted.get(b.id)
      if (cage && !cages.some((c) => c.id === cage && inFlower(v, c, radius))) admitted.delete(b.id)
      if (v[2] < top + radius && v[2] > bottom - radius) {
        for (const c of cages) {
          if (!inFlower(v, c, radius)) continue
          if (!a && s.tick === 0 && e.id.startsWith(`pollen-${c.id.slice(7)}-`))
            admitted.set(b.id, c.id)
          if (a && a[2] >= top + radius) {
            const at = crossing(a, v, (top + radius - a[2]) / (v[2] - a[2]))
            if (radial(at, c) <= bore) {
              admitted.set(b.id, c.id)
              emit('FLOWER entry', c.id, 'observation', 0, b.id)
              if (timed && s.tick < teleopEnd - 60 * HZ) {
                review = true
                emit('Review G410', c.id, 'unresolved', 0, b.id)
              }
            }
          }
        }
      }
    }
    for (const { a, b, started } of frame.collisions) {
      if (!started) continue
      // A crossing without a subsequent impact cannot establish a legal tip.
      if (entered.has(a) && (panels.has(b) || entered.has(b) || preloaded.has(b))) impacts.add(a)
      if (entered.has(b) && (panels.has(a) || entered.has(a) || preloaded.has(a))) impacts.add(b)
      const other = panels.has(a) ? b : panels.has(b) ? a : undefined
      if (other && !entered.has(other) && !departing.has(other) && !preloaded.has(other))
        interference = true
      launched.delete(a)
      launched.delete(b)
    }
    if (end * angle <= -contact) {
      const valid = impacts.size > 0 && !interference
      if (!valid) review = true
      const action = timed && s.tick < teleopStart ? 'AUTO HIVE TIP' : 'HIVE TIP'
      emit(
        action,
        hinge.id,
        valid ? (timed ? 'supported' : 'observation') : 'unresolved',
        valid && timed ? 20 : 0,
      )
      end = -end
      for (const id of entered) departing.add(id)
      for (const id of preloaded) departing.add(id)
      preloaded.clear()
      entered.clear()
      impacts.clear()
      interference = false
    }
    // Evaluate ownership only from free bodies intersecting the scoring
    // volume at rest. Unsupported provenance makes the whole cage uncertain.
    function finish() {
      for (const b of active) {
        const p = local(b.position, hinge, angle)
        if (
          end * angle >= contact &&
          end * p[1] >= h.back.value &&
          end * p[1] <= mouth &&
          aperture(p, 0)
        )
          emit('CELL', hinge.id, 'supported', 2, b.id)
      }
      for (const c of cages) {
        const stack = active
          .filter((b) => inFlower(b.position, c, (pieces.get(b.id)?.size[0] ?? 0) / 2))
          .sort((a, b) => a.position[2] - b.position[2])
        if (stack.some((b) => admitted.get(b.id) !== c.id)) {
          review = true
          emit('Review G418', c.id, 'unresolved')
          continue
        }
        const colors = stack.map((b) => pieces.get(b.id)?.piece?.alliance).filter(Boolean)
        if (colors[0] === alliance) emit('Bottom NECTAR', c.id, 'supported', 5)
        if (colors.at(-1) === alliance)
          for (const b of stack) emit('FLOWER', c.id, 'supported', 2, b.id)
      }
      return review
    }
    return { moving, review, finish }
  }
}
