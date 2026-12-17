import { beforeAll, it, expect } from 'vitest'
import {
  Capture,
  Recorder,
  DT,
  FIELD,
  Simulation,
  defaults,
  definition,
  markers,
  mechanism,
  parseRun,
  prop,
  seek,
  starter,
  validateDefinition,
  frameLimit,
  restBodies,
} from '@twin/core'
import { initialize, RapierBackend } from './index.ts'

beforeAll(initialize)
function trial(parts: number[]) {
  const p = defaults(starter)
  p.links = [mechanism('slide')]
  const sim = new Simulation()
  const backend = new RapierBackend(p)
  sim.configure(starter, backend)
  const doc = { ...definition('trial'), physics: p }
  const trace = new Capture(doc, sim.engine, sim.state)
  sim.setInput({ forward: 0.8, left: 0, turn: 0 })
  sim.start()
  for (const n of parts)
    sim.advance(n * DT, (s) => {
      if (s.tick === 40) sim.setActuator('slide', 1)
      if (s.tick === 160) sim.setInput({ left: 0.8, forward: 0, turn: 0.1 })
      if (s.tick === 180) sim.setActuator('slide', -1)
      trace.append(s)
    })
  sim.dispose()
  return trace.run
}
it('reconstructs a repeatable contact run under different render partitions', () => {
  const run = trial([300]),
    b = trial(Array(100).fill(3))
  expect(run.frames.length).toBe(301)
  expect(run.frames).toEqual(b.frames)
  expect(markers(run).some((m) => m.label.includes('command'))).toBe(true)
  expect(markers(run).some((m) => m.label.includes('hull') || m.label.includes('cube'))).toBe(true)
})
it('restores inputs, mechanism events, object state and tick-addressable samples', () => {
  const run = trial([300]),
    review = parseRun(JSON.stringify(run))
  expect(seek(review, -1).tick).toBe(0)
  expect(seek(review, 900).tick).toBe(300)
  expect(seek(review, 41).physics?.joints[0]?.command).toBe(1)
  expect(JSON.stringify(seek(review, 112))).toEqual(JSON.stringify(run.frames[112]))
  expect(() => parseRun(JSON.stringify({ ...run, hz: 90 }))).toThrow()
  expect(() =>
    parseRun(JSON.stringify({ ...run, frames: run.frames.filter((s) => s.tick !== 5) })),
  ).toThrow()
  const broken = run.frames[0]?.physics?.bodies[0]
  if (!broken) throw Error()
  broken.id = 'other'
  expect(() => parseRun(JSON.stringify(run))).toThrow()
})
it('bounds recording and supports nonzero initial ticks in kinematic mode', () => {
  const sim = new Simulation()
  sim.step()
  const c = new Capture(definition('robot'), sim.engine, sim.state)
  for (let i = 1; i < frameLimit; i++) c.append(sim.step())
  expect(c.append(sim.step())).toBe(false)
  expect(seek(parseRun(JSON.stringify(c.run)), 0).tick).toBe(1)
})
it('rejects missing parents, duplicate devices, invalid geometry and impossible travel', () => {
  const p = defaults(starter),
    doc = { ...definition('x'), physics: p }
  const j = mechanism('arm')
  for (const patch of [
    { parent: 'lost' },
    { name: 'frontLeft' },
    { max: -0.8 },
    { axis: [0, 0, 0] as [number, number, number] },
  ]) {
    p.links = [{ ...j, ...patch }]
    expect(() => validateDefinition(doc)).toThrow()
  }
  p.links = []
  p.objects = [{ ...prop('ball', 'sphere', 1, 1), mass: -1 }]
  expect(() => validateDefinition(doc)).toThrow()
})
it('preserves XYZ handedness and rotates child anchors about a parent', () => {
  const p = defaults(starter)
  p.links = [{ ...mechanism('arm'), initial: Math.PI / 2, max: 2 }]
  const arm = restBodies(p)[1]
  expect(arm?.position[1]).toBeCloseTo(0.19, 5)
  expect(arm?.position[2]).toBeCloseTo(0.33, 5)
})
it('uses CCD for a fast chassis and a thin barrier and stays within field bounds', () => {
  const p = defaults(starter)
  p.objects = [
    { ...prop('stop', 'box', 0, 0.94, true), position: [0, 0.94, 0.12], size: [1, 0.01, 0.24] },
  ]
  p.force = 600
  p.grip = 3
  const sim = new Simulation()
  sim.configure(
    { ...starter, maxLinear: 5, motorSpeed: 1200, accel: 40, response: 0.01 },
    new RapierBackend(p),
  )
  sim.setInput({ forward: 1, left: 0, turn: 0 })
  sim.start()
  let peak = 0
  sim.advance(1.5, (s) => {
    peak = Math.max(peak, s.pose.y)
  })
  expect(peak).toBeLessThan(0.94 - 0.005 - 0.225 + 0.002)
  expect(peak).toBeGreaterThan(0.69)
  expect(sim.state.pose.y).toBeLessThan(FIELD / 2)
  sim.dispose()
})

it('writes named measured channels with explicit units in the CSV', () => {
  const run = trial([50])
  const recorder = new Recorder()
  recorder.record(seek(run, 41))
  const header = recorder.csv().split('\r\n')[0]
  expect(header).toContain('drive_yaw_Nm')
  expect(header).toContain('slide_position_m,slide_speed_m_s,slide_shaft_rad_s,slide_encoder_ticks')
})
