import { ZERO, type Drive } from './drive.ts'
import type { State } from './index.ts'
type Segment = readonly [ticks: number, command: Drive]
const straight = { ...ZERO, forward: 0.8 }
const side = { ...ZERO, left: 0.8 }
const stop: Segment = [90, ZERO]
export const scenarios: Record<string, readonly Segment[]> = {
  'Straight acceleration': [[108, straight]],
  'Straight braking': [[84, straight], stop],
  'Lateral strafe': [[90, side], stop],
  'In-place rotation': [[120, { ...ZERO, turn: 0.75 }], stop],
  'Combined motion': [[210, { forward: 0.6, left: 0.2, turn: 0.65 }], stop],
  'Square trajectory': [
    [84, straight],
    stop,
    [84, side],
    stop,
    [84, { ...ZERO, forward: -0.8 }],
    stop,
    [84, { ...ZERO, left: -0.8 }],
    stop,
  ],
}
export function script(segments: readonly Segment[], tick: number) {
  let remaining = tick
  for (const [ticks, command] of segments) {
    if (remaining < ticks) return command
    remaining -= ticks
  }
  return null
}
export class Metrics {
  distance = 0
  peak = 0
  record(s: State, dt: number) {
    const speed = Math.hypot(s.velocity.x, s.velocity.y)
    this.distance += speed * dt
    this.peak = Math.max(this.peak, speed)
  }
}
