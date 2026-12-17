import type { State } from './index.ts'
import { HZ } from './constants.ts'
export function channels(s: State) {
  const { tick, pose, velocity: v, command: c, input, powers: p, rates: w, encoders: e } = s
  const physics: Record<string, number | string> = {}
  if (s.physics) {
    physics.drive_x_N = s.physics.force[0]
    physics.drive_y_N = s.physics.force[1]
    physics.drive_yaw_Nm = s.physics.torque
    physics.active_bodies = s.physics.active
    for (const j of s.physics.joints) {
      if (j.kind === 'fixed') continue
      const unit = j.kind === 'prismatic' ? 'm' : 'rad'
      physics[`${j.id}_command`] = j.command
      physics[`${j.id}_position_${unit}`] = j.position
      physics[`${j.id}_speed_${unit}_s`] = j.velocity
      if (j.drive === 'motor') {
        physics[`${j.id}_shaft_rad_s`] = j.shaftRate
        physics[`${j.id}_encoder_ticks`] = j.encoder
      }
    }
    for (const r of s.physics.readings)
      physics[`${r.id}_${r.kind === 'touch' ? 'pressed' : 'range_m'}`] = r.value ?? ''
  }
  return {
    time_s: tick / HZ,
    x_m: pose.x,
    y_m: pose.y,
    heading_rad: pose.heading,
    imu_rad: s.imu,
    forward: input.forward,
    left: input.left,
    turn: input.turn,
    target_x_mps: c.x,
    target_y_mps: c.y,
    target_yaw_rad_s: c.turn,
    target_speed_mps: Math.hypot(c.x, c.y),
    vx_mps: v.x,
    vy_mps: v.y,
    yaw_rad_s: v.turn,
    speed_mps: Math.hypot(v.x, v.y),
    fl_power: p[0],
    fr_power: p[1],
    rl_power: p[2],
    rr_power: p[3],
    fl_rad_s: w[0],
    fr_rad_s: w[1],
    rl_rad_s: w[2],
    rr_rad_s: w[3],
    fl_ticks: e[0],
    fr_ticks: e[1],
    rl_ticks: e[2],
    rr_ticks: e[3],
    ...physics,
  }
}
export type Sample = ReturnType<typeof channels>
export class Recorder {
  readonly capacity: number
  #rows: Sample[] = []
  #cursor = 0
  constructor(capacity = 1200) {
    if (!Number.isInteger(capacity) || capacity < 1) throw new RangeError('Invalid sample capacity')
    this.capacity = capacity
  }
  record(s: State) {
    this.#rows[this.#cursor] = channels(s)
    this.#cursor = (this.#cursor + 1) % this.capacity
  }
  clear() {
    this.#rows = []
    this.#cursor = 0
  }
  read(count = this.capacity) {
    const length = Math.min(count, this.#rows.length)
    const end = this.#cursor || this.#rows.length
    return length <= end
      ? this.#rows.slice(end - length, end)
      : this.#rows.slice(end - length).concat(this.#rows.slice(0, end))
  }
  csv() {
    const rows = this.read()
    if (!rows[0]) return ''
    return `${[Object.keys(rows[0]).join(','), ...rows.map((r) => Object.values(r).join(','))].join('\r\n')}\r\n`
  }
}
