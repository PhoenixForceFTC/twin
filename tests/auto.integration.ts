import assert from 'node:assert/strict'
import { test } from 'node:test'
import { writeFile, mkdtemp, rm } from 'node:fs/promises'
import { execFile } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { promisify } from 'node:util'
import {
  Simulation,
  starter,
  defaults,
  definition,
  analyze,
  Capture,
  parseRun,
  type Localization,
} from '../packages/core/src/index.ts'
import { initialize, RapierBackend } from '../packages/physics/src/index.ts'
import { ProjectLink, reference, pedroFeature } from '../packages/protocol/src/index.ts'
import { relay, trial } from '../apps/studio/src/relay.ts'
import { competition } from '../apps/studio/src/competition.ts'
import { launch } from './launch.ts'
await initialize()

async function run(name: string, mode: Localization, blocked = false) {
  const doc = name === 'Relay' ? relay() : definition('test', starter)
  const env = name === 'Relay' ? trial() : undefined
  if (!doc.physics) {
    doc.physics = defaults(doc.config)
    doc.physics.objects = blocked
      ? doc.physics.objects.filter((o) => o.id === 'cube').map((o) => ({ ...o, fixed: true }))
      : []
  }
  const sim = new Simulation(doc.config, new RapierBackend(doc.physics, undefined, env))
  if (env) sim.setRules(competition(env, doc.config, true))
  const runtime = await launch(['examples/pedro'])
  const link = new ProjectLink(sim, doc, runtime.token, runtime.port)
  try {
    const welcome = await link.connect()
    assert.ok(welcome.features.includes(pedroFeature))
    const catalog = await link.list()
    const program = `labs.Pedro${name}`
    assert.equal(catalog.modes.length, 4)
    assert.deepEqual(link.inspect(program).diagnostics, [])
    await link.compile(program)
    const plan = reference(program, sim.startPose)
    assert.ok(plan)
    link.configurePedro(plan, mode)
    const auto = link.trace
    assert.ok(auto)
    const capture = new Capture(
      doc,
      sim.engine,
      sim.state,
      {
        program,
        digest: catalog.digest,
        version: 1,
        protocol: 2,
        runtime: welcome.runtime,
        compatibility: welcome.compatibility ?? '',
        entries: [],
      },
      env,
      auto,
    )
    const init = await link.call('init')
    capture.annotate({ event: 'INIT' })
    assert.ok(init.telemetry.some((t) => t.value === mode))
    await link.call('start')
    capture.annotate({ event: 'START' })
    let reason = ''
    while (!link.termination && sim.state.tick < 1000) {
      const result = await link.call('loop')
      if (result.status === 'active') assert.ok(capture.append(sim.state, auto.samples.at(-1)))
      if (result.telemetry.length)
        capture.annotate({ telemetry: result.telemetry.map((t) => [t.caption, t.value]) })
      for (const t of result.telemetry) if (t.caption === 'Exit') reason = t.value
    }
    assert.equal(link.termination, 'completed')
    assert.deepEqual(sim.state.powers, [0, 0, 0, 0])
    capture.annotate({ event: reason })
    if (env) {
      while (sim.state.practice?.period !== 'Complete' && sim.state.tick < 20000)
        assert.ok(capture.append(sim.step()))
      assert.equal(sim.state.practice?.period, 'Complete')
      assert.equal(sim.state.practice.total, 4)
    }
    assert.ok(capture.finish())
    const json = JSON.stringify(capture.run)
    const run = parseRun(json)
    assert.ok(run.auto)
    const metrics = analyze(run.auto)
    assert.deepEqual(metrics, analyze(auto))
    console.log(
      name,
      mode,
      blocked,
      reason,
      auto.samples.length - 1,
      metrics,
      sim.state.practice?.total,
    )
    if (process.env.TWIN_TRACE_DIR)
      await writeFile(
        `${process.env.TWIN_TRACE_DIR}/${name}-${mode}${blocked ? '-blocked' : ''}.twinrun`,
        json,
      )
    return { run, metrics, reason }
  } finally {
    await link.abort()
    await runtime.close()
    sim.dispose()
  }
}
for (const name of ['Straight', 'Curve', 'Chain', 'Relay'])
  test(`${name} through Link`, async () => {
    const { run: recording, metrics: m, reason } = await run(name, 'ideal')
    assert.equal(reason, 'Follower returned')
    assert.ok(m.seconds > 1 && m.seconds < 4)
    assert.ok(m.endpoint < 0.015 && m.heading < 0.03)
    assert.ok(m.rms < 0.025 && m.drift === 0 && m.peakSpeed > 0.7)
    assert.ok(recording.frames.some((f) => f.powers.some((v) => v > 0.1)))
    if (name === 'Straight') assert.ok(Math.abs(m.distance - 1) < 0.003)
    if (name === 'Curve' || name === 'Chain')
      assert.ok(m.peakSpin > 0.7 && m.distance > 1.3 && m.maxCross > 0.01)
    if (name === 'Relay') {
      assert.equal(m.collected, 1)
      assert.equal(m.launched, 1)
      assert.equal(m.provisional, 4)
      assert.equal(m.score, 0)
      assert.equal(recording.stride, 12)
      assert.ok(
        recording.frames.filter((f) => f.tick <= 310).length <
          (recording.auto?.samples.length ?? 0),
      )
      assert.equal(recording.frames.at(-1)?.practice?.total, 4)
    }
  })
test('sensor and obstruction', async () => {
  const first = await run('Curve', 'encoders')
  assert.ok(first.metrics.endpoint < 0.04 && first.metrics.drift > 0.01)
  const second = await run('Curve', 'encoders')
  assert.equal(first.metrics.seconds, second.metrics.seconds)
  for (const key of ['distance', 'heading', 'endpoint', 'rms', 'drift'] as const)
    assert.ok(Math.abs(first.metrics[key] - second.metrics[key]) < 1e-6)
  const sensor = await run('Straight', 'encoders', true)
  const truth = await run('Straight', 'ideal', true)
  for (const { metrics: m } of [sensor, truth]) {
    assert.equal(m.collisions, 1)
    assert.ok(m.endpoint > 0.55 && m.distance < 0.46)
  }
  assert.equal(sensor.reason, 'Follower returned')
  assert.ok(sensor.metrics.drift > 0.55)
  assert.equal(truth.reason, '8 s guard')
  assert.equal(truth.metrics.drift, 0)
  assert.equal(truth.metrics.seconds, 8)
})
test('unconfigured bridge fails closed, STOP and reset retire the previous estimate and follower', async (t) => {
  const runtime = await launch(['examples/pedro'])
  t.after(runtime.close)
  const doc = definition('starter')
  const sim = new Simulation(doc.config, 'kinematic')
  t.after(() => sim.dispose())
  const name = 'labs.PedroStraight'
  const plan = reference(name, sim.startPose)
  assert.ok(plan)
  const open = async () => {
    const link = new ProjectLink(sim, doc, runtime.token, runtime.port)
    await link.connect()
    await link.list()
    await link.compile(name)
    return link
  }
  const missing = await open()
  await assert.rejects(missing.call('init'), /Configure a Pedro plan/)
  assert.deepEqual(sim.state.powers, [0, 0, 0, 0])
  const stale = await open()
  stale.configurePedro(plan, 'ideal')
  sim.reset()
  await assert.rejects(stale.call('init'), /World changed/)
  const start = async () => {
    sim.reset()
    const link = await open()
    link.configurePedro(plan, 'encoders')
    await link.call('init')
    await link.call('start')
    for (let i = 0; i < 48; i++) await link.call('loop')
    await link.call('stop')
    assert.deepEqual(sim.state.powers, [0, 0, 0, 0])
    assert.ok(sim.state.pose.y > 0.1)
    return link.trace
  }
  const a = await start(),
    b = await start()
  assert.equal(a?.samples.length, 49)
  assert.deepEqual(a, b)
})

test('CLI consumes an exported plan on an isolated loopback port', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'twin-pedro-'))
  t.after(() => rm(folder, { recursive: true, force: true }))
  const file = join(folder, 'turn.twinpath')
  const route = reference('labs.PedroCurve', { x: 0, y: 0, heading: 0 })
  assert.ok(route)
  await writeFile(file, JSON.stringify(route))
  const runtime = await launch(['examples/pedro'])
  t.after(runtime.close)
  const { stdout } = await promisify(execFile)(
    process.execPath,
    ['examples/project.ts', 'run', 'labs.PedroStraight', '1000'],
    {
      env: {
        ...process.env,
        TWIN_LINK_PORT: String(runtime.port),
        TWIN_LINK_TOKEN: runtime.token,
        TWIN_LOCALIZATION: 'encoders',
        TWIN_PATH: file,
      },
    },
  )
  const last = JSON.parse(stdout.trim().split('\n').at(-1) ?? '')
  assert.equal(last.termination, 'completed')
  assert.ok(last.autonomous.peakSpin > 0.5 && last.autonomous.distance > 1.2)
  assert.ok(last.autonomous.drift > 0.005)
  assert.ok(!stdout.includes(runtime.token))
})
