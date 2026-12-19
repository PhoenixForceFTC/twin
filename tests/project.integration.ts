import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtemp, writeFile, rm, readFile, symlink } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  Simulation,
  simulationConfig,
  definition,
  type RobotDefinition,
} from '../packages/core/src/index.ts'
import { initialize, RapierBackend } from '../packages/physics/src/index.ts'
import {
  ProjectLink,
  projectDiagnostic,
  localTransport,
  LinkError,
  type Packet,
} from '../packages/protocol/src/index.ts'
import { linkRobot } from '../examples/link-robot.ts'
import { launch } from './launch.ts'

await initialize()
type Runtime = Awaited<ReturnType<typeof launch>>
const zero = [0, 0, 0, 0]
const data = (packet: Packet) =>
  Object.fromEntries(packet.telemetry.map((t) => [t.caption, t.value]))
async function session(runtime: Runtime, doc: RobotDefinition = linkRobot()) {
  const sim = new Simulation(
    simulationConfig(doc),
    doc.physics ? new RapierBackend(doc.physics) : 'kinematic',
  )
  const link = new ProjectLink(sim, doc, runtime.token, runtime.port)
  const capabilities = await link.connect()
  assert.equal(capabilities.hz, 120)
  assert.equal(capabilities.compatibility, '0.4.1')
  assert.ok(capabilities.features.includes('linear'))
  assert.equal(capabilities.playbackSpeed, false)
  assert.equal(capabilities.automaticPlayback, false)
  const catalog = await link.list()
  return { sim, link, catalog }
}
async function program(runtime: Runtime, name: string, doc?: RobotDefinition) {
  const state = await session(runtime, doc)
  const { link } = state
  await link.compile(name)
  const init = await link.call('init')
  return { ...state, init }
}
test('A–E · real javac, two independent pads, timed sleep, encoder, ray and moving joint', async (t) => {
  const runtime = await launch(['examples/ftc'])
  t.after(runtime.close)
  for (const name of ['Mecanum', 'Timed', 'Encoder', 'Obstacle', 'Arm']) {
    const { link, sim, catalog, init } = await program(runtime, `labs.${name}`)
    t.after(() => sim.dispose())
    assert.equal(catalog.modes.length, 5)
    assert.equal(sim.state.tick, 0)
    await link.call('init_loop')
    if (name === 'Timed') {
      assert.equal(data(init).Waiting, 'true')
      await link.heartbeat()
      await link.call('init_loop')
    }
    assert.equal(sim.state.tick, 0)
    await link.call('start')
    assert.deepEqual(sim.state.powers, zero)
    let result = init
    const startRange = sim.hardware.sensors[0]?.value
    for (let i = 0; i < 120 && !link.termination; i++) {
      if (name === 'Timed' && i === 15) {
        link.pause()
        const current = sim.state
        sim.speed = 2
        sim.advance(1)
        await link.heartbeat()
        assert.equal(sim.state, current)
        await link.call('loop')
        assert.equal(sim.state.tick, 16)
        link.resume()
        continue
      }
      result = await link.call('loop', [
        { id: 7, leftY: -0.5 },
        name === 'Mecanum' && i === 2
          ? null
          : {
              id: 9,
              rightTrigger: name === 'Mecanum' && i === 4 ? 0 : 1,
              buttons: i === 1 || i === 3 ? ['a'] : [],
            },
      ])
      if (i === 0 && name === 'Timed') assert.equal(data(result)['At start (ms)'], '0.0')
      if (i < 5 && name === 'Mecanum') {
        assert.equal(data(result).Driver, '7')
        assert.equal(data(result).Operator, i === 2 || i === 3 ? '-1' : '9')
        assert.equal(sim.state.powers[0], i === 1 ? 0.15 : 0.5)
      }
    }
    console.log(
      name,
      sim.state.tick,
      sim.state.pose.y,
      sim.hardware.joints[0]?.position,
      data(result),
    )
    switch (name) {
      case 'Mecanum':
        assert.ok(sim.state.pose.y > 0.6)
        assert.ok(Number(data(result)['Speed (ticks/s)']) > 700)
        break
      case 'Timed':
        assert.equal(sim.state.tick, 60)
        assert.ok(sim.state.pose.y > 0.25)
        assert.deepEqual(data(result), { 'Drive time (s)': '0.5', Cancelled: 'false' })
        break
      case 'Encoder':
        assert.ok(sim.state.encoders[0] >= 199.5 && sim.state.encoders[0] < 210)
        assert.equal(Number(data(result)['Encoder (ticks)']), Math.round(sim.state.encoders[0]))
        assert.ok(sim.state.pose.y > 0.1)
        break
      case 'Obstacle':
        assert.ok(startRange && startRange > 0.35)
        assert.ok(sim.state.pose.y > 0.18)
        assert.ok(Number(data(result)['Stop distance (cm)']) < 20)
        assert.equal(
          Number(data(result)['Stop distance (cm)']),
          (sim.hardware.sensors[0]?.value ?? 0) / 0.01,
        )
        break
      case 'Arm': {
        const arm = sim.hardware.joints[0]
        assert.ok(arm && arm.position > 1 && arm.command === 0.9)
        assert.equal(data(result)['Logical target'], '0.0')
        break
      }
    }
    if (!link.termination) await link.call('stop')
    assert.deepEqual(sim.state.powers, zero)
    assert.equal(link.termination, name === 'Arm' || name === 'Mecanum' ? 'stopped' : 'completed')
  }
})
test('cooperative STOP before START and during sleep reaches user finally', async (t) => {
  const runtime = await launch(['examples/ftc'])
  t.after(runtime.close)
  for (const started of [false, true]) {
    const { link, sim } = await program(runtime, 'labs.Timed')
    t.after(() => sim.dispose())
    if (started) {
      await link.call('start')
      await link.call('loop')
      assert.equal(sim.state.powers[0], 0.5)
    }
    const packet = await link.call('stop')
    assert.equal(data(packet).Cancelled, 'true')
    assert.deepEqual(sim.state.powers, zero)
    assert.equal(sim.state.tick, started ? 1 : 0)
  }
})

test('04B feedback uses solved IMU, signed ticks, rates, ray, contact and per-wheel zero policies', async (t) => {
  const runtime = await launch(['tests/java/project'])
  t.after(runtime.close)
  const { sim, link, catalog } = await program(runtime, 'probes.Feedback')
  t.after(() => sim.dispose())
  assert.ok(catalog.modes.find((m) => m.name === 'probes.Hidden')?.disabled)
  await link.call('start')
  for (let i = 0; i < 40; i++)
    await link.call('loop', [{ id: 1, rightTrigger: 0.7, leftTrigger: 0.2 }, null])
  const before = sim.hardware
  assert.ok(Math.abs(before.imu.headingRad) > 0.1)
  const y = data(await link.call('loop', [{ id: 1 }, null]))
  assert.ok(Math.abs(Number(y.deg) - (before.imu.headingRad * 180) / Math.PI) < 1e-6)
  assert.equal(Number(y.rad), before.imu.headingRad)
  assert.ok(Math.abs(Number(y.rate) - (before.imu.yawRate * 180) / Math.PI) < 1e-4)
  assert.ok(
    Math.abs(Number(y.velocity) - ((before.motors[0]?.velocityRadSec ?? 0) * 28) / (2 * Math.PI)) <
      1e-5,
  )
  assert.ok(Number(y.count) > 0)
  assert.equal(sim.hardware.motors[0]?.zeroPower, 'coast')
  const reset = data(await link.call('loop', [{ id: 1, buttons: ['a'], leftTrigger: 1 }, null]))
  assert.equal(reset.count, '0')
  assert.equal(Number(reset.deg), 0)
  assert.equal(sim.state.powers[0], 0)
  assert.ok(Math.abs(sim.state.imu) > 0.1)
  await link.call('loop', [{ id: 1, buttons: ['b'], leftTrigger: 1 }, null])
  assert.equal(sim.state.powers[0], 1)
  await link.call('stop')
  sim.reset()
  const next = new ProjectLink(sim, linkRobot(), runtime.token, runtime.port)
  await next.connect()
  await next.list()
  await next.compile('probes.Feedback')
  await next.call('init')
  await next.call('start')
  let hit = false
  for (let i = 0; i < 100; i++) {
    const [range, touch] = sim.hardware.sensors
    const packet = data(
      await next.call('loop', [{ id: 2, leftTrigger: 0.7, rightTrigger: 0.7 }, null]),
    )
    assert.equal(packet.touch, String(touch?.value === 1))
    if (range?.value != null)
      assert.ok(Math.abs(Number(packet.range) - range.value / 0.0254) < 1e-8)
    hit ||= packet.touch === 'true'
  }
  assert.ok(hit)
  await next.call('stop')
})

test('linear exception, watchdog, cancellation failure and connection loss clear all owned demands', async (t) => {
  const runtime = await launch(['tests/java/project'])
  t.after(runtime.close)
  for (const code of ['exception', 'watchdog', 'stop', 'transport']) {
    const { sim, link } = await program(runtime, 'probes.Stuck')
    t.after(() => sim.dispose())
    await link.call('start')
    await link.call('loop')
    assert.equal(sim.state.powers[0], 1)
    assert.equal(sim.actuatorCommand('arm'), 1)
    if (code === 'transport') await runtime.close()
    await assert.rejects(
      link.call(code === 'stop' ? 'stop' : 'loop', [
        null,
        { id: 1, buttons: code === 'exception' ? ['b'] : [] },
      ]),
      (e) => e instanceof LinkError && e.code === (code === 'stop' ? 'watchdog' : code),
    )
    assert.equal(sim.state.tick, 1)
    assert.deepEqual(sim.state.powers, zero)
    const expected = ((sim.hardware.joints[0]?.position ?? 0) + 0.4) / 1.85
    assert.ok(Math.abs((sim.actuatorCommand('arm') ?? 0) - expected) < 1e-8)
  }
})

test('read-only source selection, dependencies, disabled annotation, hashing and explicit rebuild', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'twin-project-'))
  t.after(() => rm(root, { force: true, recursive: true }))
  const file = join(root, 'Choice.java')
  const source = (power: number) => `package example;
    import com.qualcomm.robotcore.eventloop.opmode.*;
    import com.qualcomm.robotcore.hardware.*;
    // @Disabled @Autonomous class NotReal
    @TeleOp(group="Group", name="Source choice")
    public class Choice extends OpMode {
      DcMotor drive;
      public void init(){drive=hardwareMap.get(DcMotor.class,"frontLeft");}
      public void loop(){drive.setPower(${power});}
    }`
  await writeFile(file, source(0.2))
  const hook = join(root, 'build.gradle')
  await writeFile(hook, 'throw new Error("must never run")')
  const other = join(root, 'Other.java')
  await writeFile(other, '@Disabled @TeleOp public class Other {}')
  const runtime = await launch([file])
  t.after(runtime.close)
  const { link, catalog, sim } = await session(runtime, definition('plain'))
  assert.equal(catalog.modes.length, 1)
  assert.equal(catalog.modes[0]?.label, 'Source choice')
  assert.equal(catalog.modes[0]?.group, 'Group')
  assert.deepEqual(catalog.modes[0]?.requirements, [{ name: 'frontLeft', type: 'DcMotor' }])
  await link.compile('example.Choice')
  assert.equal(await readFile(file, 'utf8'), source(0.2))
  await writeFile(file, source(0.7))
  const next = await link.list()
  assert.notEqual(catalog.digest, next.digest)
  assert.equal(link.phase, 'connected')
  await link.compile('example.Choice')
  await link.call('init')
  await link.call('start')
  await link.call('loop')
  assert.equal(sim.state.powers[0], 0.7)
  assert.equal(await readFile(file, 'utf8'), source(0.7))
  // Replacing the authorized source during a run must leave the compiled worker intact.
  await writeFile(file, source(-0.3))
  await link.call('loop')
  assert.equal(sim.state.powers[0], 0.7)
  await assert.rejects(link.compile('example.Choice'), /Cannot compile/)
  assert.deepEqual(sim.state.powers, zero)
  assert.equal(await readFile(file, 'utf8'), source(-0.3))
  assert.equal(await readFile(hook, 'utf8'), 'throw new Error("must never run")')
  const stale = await session(runtime, definition('new'))
  await stale.link.compile('example.Choice')
  await writeFile(file, source(0.1))
  await assert.rejects(stale.link.call('init'), /Sources changed/)
  const updated = await program(runtime, 'example.Choice', definition('updated'))
  assert.deepEqual(updated.sim.state.powers, zero)
  await updated.link.call('start')
  await updated.link.call('loop')
  assert.equal(updated.sim.state.powers[0], 0.1)
  await updated.link.call('stop')
  assert.deepEqual(updated.sim.state.powers, zero)
  await symlink(other, join(root, 'Unexpected.java'))
  const bad = await launch([root])
  t.after(bad.close)
  await assert.rejects(session(bad, definition('test')), /Symlink/)
})

test('distinguishes compiler diagnostics, unresolved hardware and disabled programs', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'twin-diagnostics-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const create = (name: string, imports: string, body: string, annotation = '@TeleOp') =>
    writeFile(
      join(root, `${name}.java`),
      `import com.qualcomm.robotcore.eventloop.opmode.*;
     import com.qualcomm.robotcore.hardware.*;
     ${imports}
     ${annotation} public class ${name} extends OpMode {
       public void init(){${body}}
       public void loop(){}
     }`,
    )
  await create(
    'Bad',
    'import android.app.Activity; import com.pedropathing.Bad; import nowhere.Missing;',
    'DcMotor.RunMode mode=DcMotor.RunMode.RUN_TO_POSITION;',
  )
  await create('Missing', '', 'String key="absent"; hardwareMap.get(Servo.class,key);')
  await create('Wrong', '', 'hardwareMap.get(Servo.class,"frontLeft");')
  await create('DisabledMode', '', '', '@Disabled @TeleOp')
  const runtime = await launch([root])
  t.after(runtime.close)
  const open = async () => (await session(runtime, definition('demo'))).link
  const bad = await open()
  assert.match(bad.inspect('Bad').mode.notes.join(' '), /Android/)
  await assert.rejects(bad.compile('Bad'), (error) => {
    const report = projectDiagnostic(error)
    return (
      report.code === 'compile' &&
      report.issues?.length === 4 &&
      report.message.includes('Bad.java:')
    )
  })
  const missing = await open()
  await missing.compile('Missing')
  await assert.rejects(
    missing.call('init'),
    (e) => e instanceof LinkError && e.code === 'mapping' && e.message.includes('absent'),
  )
  const wrong = await open()
  assert.equal(wrong.inspect('Wrong').diagnostics[0]?.code, 'incompatible')
  await wrong.compile('Wrong')
  await assert.rejects(wrong.call('init'), /incompatible/)
  const disabled = await open()
  await assert.rejects(disabled.compile('DisabledMode'), /disabled/)
})

test('missing distance is the SDK sentinel and a tick-zero replacement invalidates the session', async (t) => {
  const doc = linkRobot()
  const range = doc.physics?.probes[0]
  assert.ok(range)
  range.range = 0.1
  const runtime = await launch(['tests/java/project'])
  t.after(runtime.close)
  const { sim, link } = await program(runtime, 'probes.Feedback', doc)
  t.after(() => sim.dispose())
  await link.call('start')
  assert.equal(sim.hardware.sensors[0]?.value, null)
  assert.equal(Number(data(await link.call('loop')).range), Number.MAX_VALUE)
  await link.call('stop')
  const again = await program(runtime, 'probes.Feedback', doc)
  t.after(() => again.sim.dispose())
  again.sim.reset()
  await assert.rejects(again.link.call('start'), /Core changed/)
  assert.deepEqual(again.sim.state.powers, zero)
})

test('project frames require version 2, authorized paths stay local and stale cleanup leaves a new run intact', async (t) => {
  const runtime = await launch(['examples/ftc'])
  t.after(runtime.close)
  const post = localTransport(runtime.token, runtime.port)
  await assert.rejects(post('1 - 0 hello 0'), /Expected protocol 2/)
  await assert.rejects(localTransport('0'.repeat(64), runtime.port)('2 - 0 hello 0'), /401/)
  const sessionId = (await post('2 - 0 hello 0')).split(' ')[1]
  for (const payload of [
    'list 0 /tmp',
    `compile 0 ../Driver.java ${'a'.repeat(64)}`,
    'init 0 /tmp',
  ]) {
    await assert.rejects(post(`2 ${sessionId} 1 ${payload}`), /400/)
  }
  await post(`2 ${sessionId} 1 disconnect 0`)
  const { sim, link } = await program(runtime, 'labs.Arm')
  t.after(() => sim.dispose())
  await link.call('start')
  await link.call('loop', [null, { id: 1, rightTrigger: 1 }])
  assert.equal(sim.actuatorCommand('arm'), 0.9)
  sim.reset()
  sim.setActuator('arm', 0.25)
  sim.setPowers([0.2, 0.2, 0.2, 0.2])
  const replacement = sim.step()
  await assert.rejects(link.call('loop'), /Core changed/)
  assert.equal(sim.state, replacement)
  assert.equal(sim.actuatorCommand('arm'), 0.25)
  assert.equal(sim.state.powers[0], 0.2)
})

const team = process.env.TWIN_TEAM_ROOT
if (team)
  test('Phoenix Force · original GateTestOpMode and source helpers', async (t) => {
    const path = join(team, 'TeamCode/src/main/java/org/firstinspires/ftc/teamcode')
    const files = ['GateTestOpMode.java', 'RobotLoop.java', 'GateSubsystem.java'].map((name) =>
      join(path, name),
    )
    const before = await Promise.all(files.map((file) => readFile(file)))
    const runtime = await launch([team])
    t.after(runtime.close)
    const doc = linkRobot()
    const arm = doc.physics?.links[0]
    assert.ok(arm)
    arm.name = 'gate_servo'
    const { link, sim, catalog } = await program(
      runtime,
      'org.firstinspires.ftc.teamcode.GateTestOpMode',
      doc,
    )
    t.after(() => sim.dispose())
    await link.call('start')
    for (let i = 0; i < 80; i++) await link.call('loop', [{ id: 1 }, null])
    const closed = sim.hardware.joints[0]
    assert.equal(closed?.command, 0.5)
    for (let i = 0; i < 80; i++) await link.call('loop', [{ id: 1, leftTrigger: 1 }, null])
    const open = sim.hardware.joints[0]
    // Reviewed December checkout: reversed servo, 100° sweep from center on 355° travel.
    const expectedOpen = 0.5 + 100 / 355
    assert.ok(open && Math.abs(open.command - expectedOpen) < 1e-12)
    assert.ok(open.position > closed.position + 0.3)
    console.log(
      'Phoenix Force',
      catalog.modes.length,
      'candidates, gate (rad)',
      closed.position,
      open.position,
    )
    await link.call('stop')
    assert.deepEqual(await Promise.all(files.map((file) => readFile(file))), before)
  })

test('RelayAuto operates both servo gates and drives POLLEN to the garden with real Java', async (t) => {
  const { relay, trial } = await import('../apps/studio/src/relay.ts')
  const { competition } = await import('../apps/studio/src/competition.ts')
  const doc = relay(),
    env = trial()
  const runtime = await launch(['examples/relay'])
  t.after(runtime.close)
  const sim = new Simulation(doc.config, new RapierBackend(doc.physics, undefined, env))
  sim.setRules(competition(env, doc.config, true))
  t.after(() => sim.dispose())
  const link = new ProjectLink(sim, doc, runtime.token, runtime.port)
  t.after(() => link.abort())
  await link.connect()
  await link.list()
  await link.compile('labs.RelayAuto')
  await link.call('init')
  await link.call('start')
  const events: string[] = []
  for (let i = 0; i < 500; i++) {
    await link.call('loop')
    for (const e of sim.state.practice?.events ?? [])
      if (e.piece === 'garden-red-4') events.push(e.action)
  }
  assert.deepEqual(events, ['capture', 'store', 'feed', 'launch', 'enter'])
  assert.equal(sim.state.physics?.inventory?.launched, 1)
  assert.equal(sim.state.practice?.estimate, 4)
  assert.equal(sim.state.practice?.total, 0)
  await link.call('stop')
  assert.equal(sim.actuatorCommand('feeder'), undefined)
  assert.equal(sim.actuatorCommand('collector'), undefined)
})
