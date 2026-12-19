import {
  angle,
  forward,
  mapWheels,
  worldVelocity,
  trajectory,
  observation,
  HZ,
  type Pose,
  type XY,
  type State,
  type Simulation,
  type Trajectory,
  type Localization,
  type RobotDefinition,
  type Trace,
  type RobotConfig,
} from '@twin/core'

const inch = 0.0254
// FTC field +Y points away from red, heading is the forward vector's bearing from FTC +X.
export const toFTC = ({ x, y, heading }: Pose) => ({ x: y, y: -x, heading: angle(heading) })
export const fromFTC = ({ x, y, heading }: Pose) => ({ x: -y, y: x, heading: angle(heading) })
export function toPedro(p: Pose) {
  const f = toFTC(p)
  return { x: 72 + f.y / inch, y: 72 - f.x / inch, heading: angle(f.heading - Math.PI / 2) }
}
export function fromPedro({ x, y, heading }: Pose) {
  return fromFTC({ x: (72 - y) * inch, y: (x - 72) * inch, heading: heading + Math.PI / 2 })
}

type Reading = Pick<State, 'pose' | 'velocity'>
export interface Localizer {
  read(s: State): Reading
}
export function localizer(
  mode: Localization,
  start: Pose,
  c: RobotConfig,
  initial: State,
): Localizer {
  if (mode === 'ideal') return { read: ({ pose, velocity }) => ({ pose, velocity }) }
  if (mode !== 'encoders') throw Error('Unknown localization mode')
  // Only consume virtual device readings. Seed from the surveyed launch pose once.
  const counts = (s: State) => mapWheels((i) => Math.round(s.encoders[i]))
  let previous = counts(initial),
    yaw = initial.imu,
    pose = { ...start }
  return {
    read(s) {
      const next = counts(s)
      const delta = forward(
        mapWheels((i) => ((next[i] - previous[i]) * 2 * Math.PI) / (c.ticks * c.ratio)),
        c,
      )
      const turn = s.imu - yaw
      const d = worldVelocity(delta, pose.heading + turn / 2)
      pose = { x: pose.x + d.x, y: pose.y + d.y, heading: pose.heading + turn }
      previous = next
      yaw = s.imu
      return { pose, velocity: { x: d.x * HZ, y: d.y * HZ, turn: turn * HZ } }
    },
  }
}
export const pedroFeature = 'pedro1-3.0.1'
export interface Navigation {
  trace: Trace
  observe(s: State): void
  snapshot(init: boolean): (string | number)[]
}
export function pedro(
  sim: Simulation,
  doc: RobotDefinition,
  plan: Trajectory,
  mode: Localization,
): Navigation {
  const p = trajectory(plan)
  if (sim.state.tick !== 0) throw Error('Reset before configuring navigation')
  const device = localizer(mode, sim.startPose, sim.size, sim.state)
  let measurement = device.read(sim.state)
  const solids = new Set(
    [...(doc.physics?.colliders.filter((v) => !v.sensor) ?? []), ...(doc.physics?.links ?? [])].map(
      (v) => v.id,
    ),
  )
  const trace: Trace = {
    plan: p,
    library: 'Pedro Core 3.0.1',
    tuning: 'TWIN Foresight 1',
    localization: mode,
    samples: [observation(sim.state, measurement.pose, solids)],
  }
  const coords = (v: Pose) => {
    const q = toPedro(v)
    return [q.x, q.y, q.heading]
  }
  const controls = (v: XY) => coords({ ...v, heading: 0 }).slice(0, 2)
  const config = [
    mode,
    ...coords(p.start),
    p.segments.length,
    ...p.segments.flatMap((s) => [
      s.controls.length,
      ...s.controls.flatMap(controls),
      ...coords(s.end),
      Number(s.heading === 'linear'),
    ]),
  ]
  return {
    trace,
    observe(s) {
      measurement = device.read(s)
      if (s.tick <= 30 * HZ) trace.samples.push(observation(s, measurement.pose, solids))
    },
    snapshot(init) {
      const { pose, velocity: v } = measurement
      return ['pedro1', ...(init ? config : []), ...coords(pose), -v.x / inch, -v.y / inch, v.turn]
    },
  }
}

// Reference paths are relative to a known scenario start, in robot forward and left metres.
export function reference(name: string, origin: Pose): Trajectory | undefined {
  const at = (f: number, l = 0, h = 0) => {
    const d = worldVelocity({ forward: f, left: l, turn: 0 }, origin.heading)
    return { x: origin.x + d.x, y: origin.y + d.y, heading: angle(origin.heading + h) }
  }
  const segment = (end: Pose, ...controls: XY[]) => ({ end, controls, heading: 'linear' as const })
  const plans: Record<string, Trajectory['segments']> = {
    'labs.PedroStraight': [{ ...segment(at(1)), heading: 'constant' }],
    'labs.PedroCurve': [segment(at(1, 0.77, Math.PI / 2), at(0.64), at(1, 0.3))],
    'labs.PedroChain': [
      segment(at(0.5)),
      segment(at(1, -0.52, -Math.PI / 2), at(1)),
      segment(at(1, -1.06, -Math.PI / 2)),
    ],
    'labs.PedroRelay': [segment(at(0.69))],
  }
  const segments = plans[name]
  if (!Object.hasOwn(plans, name) || !segments) return
  return trajectory({
    version: 1,
    id: name.slice(5),
    frame: 'center-xRed-yForward-zUp-m-rad',
    source: '10100 Labs v1',
    start: at(0),
    segments,
  })
}
