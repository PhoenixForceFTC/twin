import type { Vector } from './definition.ts'
import type { Link } from './mechanics.ts'
import { requireValid, triple, within } from './physics.ts'

export interface Gate {
  joint: string
  direction: 1 | -1
  threshold: number
}
export interface Transport {
  version: 1
  intake: Gate
  feed: Gate
  center: Vector
  yaw: number
  size: Vector
  dwell: number
  transfer: number
  capacity: number
  storage: Vector
  origin: Vector
  azimuth: number
  elevation: number
  speed: number
  feeding: number
  mode: 'launch' | 'place'
  calibration: 'estimated' | 'measured'
}
export const actions = ['capture', 'store', 'feed', 'launch', 'place'] as const
export type Action = (typeof actions)[number]
export interface Inventory {
  collected: number
  launched: number
  placed: number
  held: { id: string; phase: 'transfer' | 'stored' | 'feeding' | 'blocked'; slot: number }[]
  candidate?: string
  changes: { id: string; action: Action }[]
}
export function checkTransport(t: Transport, links: Link[]) {
  requireValid(
    t?.version === 1 &&
      (t.mode === 'launch' || t.mode === 'place') &&
      ['estimated', 'measured'].includes(t.calibration) &&
      [t.center, t.storage, t.origin].every((v) => triple(v, 1) && v[2] >= 0) &&
      triple(t.size, 0.6) &&
      t.size.every((v) => v >= 0.01) &&
      within(t.elevation, -Math.PI / 2, Math.PI / 2) &&
      [t.yaw, t.azimuth].every((v) => within(v, -2 * Math.PI, 2 * Math.PI)) &&
      within(t.speed, 0.1, 15) &&
      Number.isInteger(t.capacity) &&
      within(t.capacity, 1, 4) &&
      within(t.dwell, 0.01, 3) &&
      [t.transfer, t.feeding].every((v) => within(v, 0.1, 5)),
    'Check capture volume, capacity (1–4), transport timing and exit speed (0.1–15 m/s)',
  )
  for (const g of [t.intake, t.feed]) {
    const j = links.find((v) => v.id === g?.joint)
    requireValid(
      j &&
        j.kind !== 'fixed' &&
        (g.direction === 1 || (g.direction === -1 && j.drive === 'motor')) &&
        within(g.threshold, 0.01, 1),
      'Select a driven joint and a positive threshold for each gate. Reverse requires a motor.',
    )
  }
}
export function energized(g: Gate, links: Link[], commands: ReadonlyMap<string, number>) {
  const j = links.find((v) => v.id === g.joint)
  const value = commands.get(g.joint) ?? 0
  return !!j && value * g.direction * (j.drive === 'motor' ? j.direction : 1) >= g.threshold
}
export function exitVector(t: Transport): Vector {
  const speed = t.mode === 'place' ? 0 : t.speed
  const radial = speed * Math.cos(t.elevation)
  return [
    -radial * Math.sin(t.azimuth),
    radial * Math.cos(t.azimuth),
    speed * Math.sin(t.elevation),
  ]
}
export function storageSlot(t: Transport, slot: number): Vector {
  return [t.storage[0] + (slot - (t.capacity - 1) / 2) * 0.105, t.storage[1], t.storage[2]]
}
