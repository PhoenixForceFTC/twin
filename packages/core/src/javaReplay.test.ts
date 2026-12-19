import { it, expect } from 'vitest'
import { Capture, Simulation, definition, parseRun, markers } from './index.ts'

function example() {
  const sim = new Simulation()
  const capture = new Capture(definition('replay'), sim.engine, sim.state, {
    version: 1,
    program: 'labs.Timed',
    digest: 'a'.repeat(64),
    protocol: 2,
    runtime: '0.4.2',
    compatibility: '0.4.1',
    entries: [],
  })
  capture.annotate({ event: 'INIT' })
  capture.annotate({ event: 'START' })
  sim.setPowers([0.5, 0.5, 0.5, 0.5])
  capture.append(sim.step())
  capture.annotate({ telemetry: [['Elapsed (ms)', '0.0']] })
  capture.annotate({ event: 'Exception at line 17' })
  return capture
}
it('keeps Java lifecycle and telemetry aligned with solved frames through export and import', () => {
  const capture = example()
  const run = parseRun(JSON.stringify(capture.run))
  expect(run.frames[1]?.powers).toEqual([0.5, 0.5, 0.5, 0.5])
  expect(run.java?.entries[2]?.telemetry).toEqual([['Elapsed (ms)', '0.0']])
  expect(markers(run)).toEqual([
    { index: 0, label: 'INIT' },
    { index: 0, label: 'START' },
    { index: 1, label: 'Exception at line 17' },
  ])
})
it('rejects incompatible Java metadata, unordered events, invalid readings and oversized histories', () => {
  const { run } = example()
  const encode = (patch: object) => JSON.stringify({ ...run, java: { ...run.java, ...patch } })
  for (const patch of [
    { protocol: 1 },
    { version: 99 },
    { compatibility: 'unknown' },
    { digest: 'bad' },
    { program: '../file' },
    { entries: [{ index: 2 }] },
    { entries: [{ index: 1 }, { index: 0 }] },
    { entries: [{ index: 0, telemetry: [[0, 1]] }] },
    { entries: [{ index: 0, event: 'x'.repeat(2049) }] },
    { entries: Array(8193).fill({ index: 0 }) },
  ])
    expect(() => parseRun(encode(patch))).toThrow()
})
