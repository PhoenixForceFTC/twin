import assert from 'node:assert/strict'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { setTimeout as wait } from 'node:timers/promises'
import { Simulation, defaults, starter } from '../packages/core/src/index.ts'
import { initialize, RapierBackend } from '../packages/physics/src/index.ts'
import { Link, localTransport } from '../packages/protocol/src/index.ts'
import { launch } from './launch.ts'

const zero = [0, 0, 0, 0]
const forward = { leftX: 0, leftY: -0.5, rightX: 0 }
function safe(sim: Simulation, tick: number) {
  assert.equal(sim.running, false)
  assert.equal(sim.state.tick, tick)
  assert.deepEqual(sim.state.powers, zero)
  assert.ok(sim.hardware.motors.every((m) => m.power === 0))
}
test('javac rejects an unsupported FTC call with a diagnostic', async () => {
  const root = await mkdtemp(join(tmpdir(), 'link-test-'))
  try {
    const source = join(root, 'Invalid.java')
    await writeFile(
      source,
      'import com.qualcomm.robotcore.hardware.DcMotor; public class Invalid { void bad(DcMotor m) {m.setVelocity(3);} }',
    )
    await assert.rejects(launch(source, 'Invalid'), /javac failed[\s\S]*setVelocity/)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
test('real server validates authentication, origin, version, schema, epoch, selection and ordering', async (t) => {
  const runtime = await launch()
  t.after(runtime.close)
  const { port, token } = runtime
  const hello = '1 - 0 hello 0'
  const post = localTransport(token, port)
  await assert.rejects(localTransport('0'.repeat(64), port)(hello), /401/)
  const origin = await fetch(`http://127.0.0.1:${port}/link`, {
    method: 'POST',
    body: hello,
    headers: {
      Origin: 'http://localhost:5173.invalid',
      Authorization: `Bearer ${token}`,
    },
  })
  assert.equal(origin.status, 403)
  for (const frame of ['9 - 0 hello 0', `${hello} extra`, '\n', 'x'.repeat(1025)])
    await assert.rejects(post(frame), /400/)
  const connect = async () => (await post(hello)).split(' ')[1]
  const first = await connect()
  await post(`1 ${first} 1 disconnect 0`)
  const id = await connect()
  assert.notEqual(id, first)
  await assert.rejects(post(`1 ${first} 1 heartbeat 0`), /Stale session/)
  assert.equal(await post(`1 ${id} 1 heartbeat 0`), `1 ${id} 1 heartbeat 0`)
  assert.match(await post(`1 ${id} 1 heartbeat 0`), / error /)
  for (const command of [
    'start 0 0 0 0 0 0 0 0',
    'init 0 tests.Probe fl fr rl rr',
    'heartbeat 1',
  ]) {
    assert.match(await post(`1 ${await connect()} 1 ${command}`), / error /)
  }
})
test('Drive.java drives the actual Rapier body, matches direct Core commands tick by tick and resets', async (t) => {
  await initialize()
  const runtime = await launch()
  t.after(runtime.close)
  const make = () => new Simulation(starter, new RapierBackend(defaults(starter)))
  const sim = make(),
    baseline = make()
  t.after(() => {
    sim.dispose()
    baseline.dispose()
  })
  let displacement = 0
  for (let run = 0; run < 2; run++) {
    sim.reset()
    baseline.reset()
    const link = new Link(sim, runtime.token, runtime.port)
    const welcome = await link.call('hello')
    assert.ok(welcome.kind === 'welcome' && welcome.program === 'examples.Drive')
    assert.equal(link.phase, 'connected')
    await link.call('init')
    assert.equal(link.phase, 'initialized')
    await link.call('init_loop')
    await link.call('init_loop')
    await link.call('heartbeat')
    const started = await link.call('start')
    assert.ok(started.kind === 'batch' && started.log.includes('Drive started'))
    safe(sim, 0)
    assert.equal(link.phase, 'running')
    for (let i = 0; i < 120; i++) {
      const encoders = sim.state.encoders.map(Math.round).join(' ')
      const reply = await link.call('loop', forward)
      assert.ok(reply.kind === 'batch')
      assert.ok(reply.telemetry.includes(`Encoders (ticks) = ${encoders}\n`))
      assert.ok(reply.telemetry.includes((i / 120).toFixed(3)))
      baseline.setPowers([0.5, 0.5, 0.5, 0.5])
      assert.deepEqual(sim.state, baseline.step())
    }
    assert.equal(sim.state.tick, 120)
    assert.ok(sim.state.physics && sim.state.pose.y > 0.65 && sim.state.pose.y < 0.8)
    assert.ok(sim.hardware.motors.every((m) => m.encoderTicks > 680 && m.power === 0.5))
    if (run) assert.equal(sim.state.pose.y, displacement)
    displacement = sim.state.pose.y
    const stopped = await link.call('stop')
    assert.ok(stopped.kind === 'batch' && stopped.log.includes('Drive stopped'))
    assert.equal(link.phase, 'closed')
    safe(sim, 120)
    assert.equal(sim.state.pose.y, displacement)
    await assert.rejects(link.call('loop'), /Invalid loop/)
  }
  console.log('Rapier displacement (m)', displacement)
})
test('missing hardware and unexpected runtime loss release Core', async (t) => {
  const runtime = await launch()
  t.after(runtime.close)
  const sim = new Simulation({
    ...starter,
    motors: { ...starter.motors, fl: { name: 'other', direction: 1 } },
  })
  const connect = async () => {
    const link = new Link(sim, runtime.token, runtime.port)
    await link.call('hello')
    return link
  }
  const missing = await connect()
  await assert.rejects(missing.call('init'), /Missing drive motor frontLeft/)
  safe(sim, 0)
  sim.configure(starter)
  const active = await connect()
  await active.call('init')
  await active.call('start')
  await active.call('loop', forward)
  assert.equal(sim.state.powers[0], 0.5)
  await runtime.close()
  await assert.rejects(active.call('loop', forward))
  safe(sim, 1)
  assert.deepEqual(sim.step().powers, zero)
})
test('reverse, bounded logs, callback failure, child exit, watchdog and disconnect', async (t) => {
  const runtime = await launch('tests/java/Probe.java', 'tests.Probe')
  t.after(runtime.close)
  for (const fault of ['exception', 'exit', 'watchdog', 'disconnect', 'abort', 'idle']) {
    const sim = new Simulation()
    const link = new Link(sim, runtime.token, runtime.port)
    await link.call('hello')
    const init = await link.call('init')
    assert.ok(init.kind === 'batch')
    const pid = Number(init.log)
    assert.ok(Number.isInteger(pid) && pid > 0)
    safe(sim, 0)
    await link.call('start')
    for (let i = 0; i < 8; i++) {
      const encoder = Math.round(sim.state.encoders[0])
      const reply = await link.call('loop')
      assert.ok(reply.kind === 'batch' && reply.log.length === 1024)
      assert.equal(reply.telemetry, `count = ${-encoder}\n`)
    }
    assert.equal(sim.state.powers[0], -1)
    assert.ok(sim.state.encoders[0] < 0)
    switch (fault) {
      case 'exception':
        await assert.rejects(link.call('loop', { ...forward, leftX: 1 }), /Probe fault/)
        break
      case 'exit':
        await assert.rejects(link.call('loop', { ...forward, rightX: 1 }), /Child JVM/)
        break
      case 'watchdog':
        await assert.rejects(link.call('loop', { ...forward, leftX: -1 }), /watchdog timeout/)
        break
      case 'disconnect':
        await link.call('disconnect')
        break
      case 'abort': {
        const pending = link.call('loop', forward)
        link.abort()
        safe(sim, 8)
        await assert.rejects(pending)
        break
      }
      case 'idle':
        await wait(3700)
        break
    }
    safe(sim, 8)
    assert.equal(link.phase, 'closed')
    for (let i = 0; i < 30; i++) {
      try {
        process.kill(pid, 0)
      } catch {
        break
      }
      await wait(100)
    }
    assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' })
  }
})

test('a tick-zero reset invalidates the worker even if all hardware names match', async (t) => {
  const runtime = await launch()
  t.after(runtime.close)
  const sim = new Simulation()
  const link = new Link(sim, runtime.token, runtime.port)
  await link.call('hello')
  await link.call('init')
  sim.reset()
  await assert.rejects(link.call('start'), /Core changed outside Link/)
  safe(sim, 0)
  assert.equal(link.phase, 'closed')
})

test('the supervisor reaps an abandoned JVM independently of client timers', async (t) => {
  const runtime = await launch('tests/java/Probe.java', 'tests.Probe')
  t.after(runtime.close)
  const post = localTransport(runtime.token, runtime.port)
  const hello = '1 - 0 hello 0'
  const id = (await post(hello)).split(' ')[1]
  const init = await post(`1 ${id} 1 init 0 tests.Probe frontLeft frontRight rearLeft rearRight`)
  const pid = Number(atob(init.split(' ')[15] ?? ''))
  assert.ok(Number.isInteger(pid) && pid > 0)
  process.kill(pid, 0)
  await wait(5600)
  assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' })
  await assert.rejects(post(`1 ${id} 2 heartbeat 0`), /Stale session/)
  assert.notEqual((await post(hello)).split(' ')[1], id)
})

test('Java drives the mapped names, including swapped slots and asymmetric stick input', async (t) => {
  const runtime = await launch()
  t.after(runtime.close)
  const { fl, rl } = starter.motors
  const sim = new Simulation({ ...starter, motors: { ...starter.motors, fl: rl, rl: fl } })
  const connect = async () => {
    const link = new Link(sim, runtime.token, runtime.port)
    await link.call('hello')
    await link.call('init')
    return link
  }
  const cancelled = await connect()
  await cancelled.call('stop')
  safe(sim, 0)
  const link = await connect()
  await link.call('start')
  // FTC names receive .875, .125, .375, .625. Core has the two left slots swapped.
  await link.call('loop', { leftY: -0.5, leftX: 0.25, rightX: 0.125 })
  assert.deepEqual(sim.state.powers, [0.375, 0.125, 0.875, 0.625])
  await link.call('stop')
  safe(sim, 1)
})
