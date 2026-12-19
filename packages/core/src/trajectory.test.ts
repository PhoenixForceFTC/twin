import { expect, it } from 'vitest'
import {
  angle,
  analyze,
  parseTrajectory,
  trajectory,
  polyline,
  nearest,
  observation,
  differences,
  type Trajectory,
  type Trace,
  definition,
  Simulation,
  Capture,
  parseRun,
} from './index.ts'
const start = { x: 0, y: 0, heading: 0 }
const plan: Trajectory = {
  version: 1,
  frame: 'center-xRed-yForward-zUp-m-rad',
  id: 'path-01',
  source: 'test',
  start,
  segments: [{ controls: [], end: { x: 0, y: 1, heading: 0 }, heading: 'constant' }],
}
it('validates versioned line, quadratic and cubic geometry with finite controls', () => {
  const segment = plan.segments[0]
  if (!segment) throw Error()
  const p = trajectory({ ...plan, segments: [{ ...segment, controls: [{ x: 1, y: 0.5 }] }] })
  expect(parseTrajectory(JSON.stringify(p))).toEqual(p)
  expect(polyline(p)[32]).toEqual({ x: 0.5, y: 0.5 })
  expect(nearest({ x: 1, y: 0.6 }, polyline(plan))).toEqual({ x: 0, y: 0.6 })
  expect(
    polyline({
      ...plan,
      segments: [
        {
          ...segment,
          controls: [
            { x: 1, y: 0 },
            { x: 1, y: 1 },
          ],
        },
      ],
    })[32],
  ).toEqual({ x: 0.75, y: 0.5 })
  for (const bad of [
    { version: 2 },
    { frame: 'inches' },
    { id: '/tmp/private' },
    { segments: [] },
    { segments: Array(9).fill(segment) },
    { segments: [{ ...segment, controls: [start] }] },
    { segments: [{ ...segment, end: { ...segment.end, heading: 1 } }] },
    { start: { x: NaN, y: 0, heading: 0 } },
  ])
    expect(() => trajectory({ ...plan, ...bad } as Trajectory)).toThrow()
  expect(() => parseTrajectory(' '.repeat(16385))).toThrow()
})
const initial = new Simulation().state
const trace = (): Trace => ({
  library: 'test 1',
  localization: 'encoders',
  tuning: 'v1',
  plan,
  samples: [observation(initial, start, new Set())],
})
it('distinguishes cross-track, endpoint, accumulated displacement, collision entries and drift', () => {
  const auto = trace()
  auto.samples.push({
    ...observation(
      {
        ...initial,
        velocity: { x: 3, y: 4, turn: -2 },
        pose: { x: 0.3, y: 0.6, heading: 2 * Math.PI - 0.2 },
      },
      { x: 0.3, y: 0.7, heading: 0 },
      new Set(),
    ),
    collisions: 2,
  })
  const m = analyze(auto)
  expect(m.distance).toBeCloseTo(Math.hypot(0.3, 0.6))
  expect(m.rms).toBeCloseTo(0.3 / Math.SQRT2)
  expect(m.endpoint).toBeCloseTo(0.5)
  expect(m.drift).toBeCloseTo(0.1)
  expect(m.heading).toBeCloseTo(0.2)
  expect(m).toMatchObject({
    seconds: 1 / 120,
    maxCross: 0.3,
    peakSpeed: 5,
    peakSpin: 2,
    collisions: 2,
  })
  expect(analyze(auto, 0).endpoint).toBe(1)
  expect(angle(Math.PI * 4)).toBeCloseTo(0)
})
it('stores an independent plan, validates alignment and distinguishes metadata', () => {
  const auto = trace()
  const cap = new Capture(
    definition('a'),
    'kinematic',
    initial,
    {
      version: 1,
      program: 'Autonomous',
      digest: '2'.repeat(64),
      protocol: 2,
      runtime: '0.5.3',
      compatibility: '0.4.1',
      entries: [],
    },
    undefined,
    auto,
  )
  const next = { ...initial, tick: 1 }
  cap.append(next, observation(next, start, new Set()))
  const json = JSON.stringify(cap.run)
  const b = parseRun(json)
  expect(differences(cap.run, b)).toEqual([])
  if (!b.auto) throw Error()
  b.auto.localization = 'ideal'
  b.definition = {
    ...b.definition,
    config: { ...b.definition.config, mass: b.definition.config.mass + 1 },
  }
  b.auto.plan.id = 'another'
  expect(differences(cap.run, b)).toEqual(['robot', 'localization', 'plan'])
  expect(JSON.stringify(cap.run)).toEqual(json)
  b.auto.samples.push(observation(next, start, new Set()))
  expect(() => parseRun(JSON.stringify(b))).toThrow()
  b.auto.samples.pop()
  b.frames[1] = { ...next, pose: { ...start, x: 1 } }
  expect(() => parseRun(JSON.stringify(b))).toThrow()
})
