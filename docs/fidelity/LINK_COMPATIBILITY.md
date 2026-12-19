# Link compatibility · DAISY V1

**Verdict — blocked before INIT.** Link executes a subset of FTC Java on a desktop JVM. The real gate diagnostic works on a mapped bench. Every generated autonomous class in both V1 snapshots, the reserved camera experiment, the raw fallback and the Pedro diagnostic failed compilation. No DAISY autonomous motion or scoring result was obtained.

[Repository revisions and evidence](AUDIT.md) · [Port-level dependencies](DAISY_HARDWARE_MAP.md) · [Existing protocol](../LINK_PROJECTS.md) · [Current Pedro integration](../AUTONOMOUS.md)

## Results at each boundary

| Selected V1 class relative to `org.firstinspires.ftc.teamcode` | Discovery | Compile / runtime evidence |
| --- | --- | --- |
| `GateTestOpMode` | Linear TeleOp | **Pass on fixture.** Existing `tests/project.integration.ts` uses `examples/link-robot.ts` with one arm named `gate_servo`. After 80 neutral and 80 trigger ticks, solved positions were 0.51652 and 1.04120 rad. Command changed from 0.5 to 0.78169014 after reversal. This only demonstrates the benchmark joint and software path. |
| `RawForwardAutonomous` | Linear Autonomous | **Compile fails** at `RawForwardAutonomous.java:7`, missing `Pose2D`, also `AutoPoseHandoff.java:5`. Even without Pedro it constructs `RobotLoop`, drive, Pinpoint, depollinator and `TurretSubsystem(map, false)`. The latter still binds flywheel, paired yaw, hood, shared quadrature and voltage and compiles camera references. |
| `PedroDriveTestOpMode` | Linear TeleOp | **Compile fails** at lines 4–6, missing `com.pedropathing.ivy.Command`, `CommandBuilder`, `Scheduler`. A useful drive-only integration milestone after Pinpoint and Ivy support. |
| `PollenAuto` | Autonomous, kind unknown | **Compile fails** at line 4, missing `org.horizon36596.zenith.ivy.ZenithRobot`. Camera calibration would still block `collectPollen`. |
| `zenith.generated.NewAutoAuto` and `zenith.generated.NewAuto4Auto` in both snapshots, plus `AudienceSideAuto`, `DriveToGardenAuto`, `FarsideAuto` and `NewAuto2Auto` in the same package at `1795706` | Autonomous, kind unknown | **All compile attempts fail** at generated line 4 for `ZenithRobot`, then `BioBuzzAutoFromFile.java:3` for `AutoFromFile`. No asset load, mapping, INIT, START or LOOP took place. |

**Reproduce.** Use the [audit commands](AUDIT.md#checks-performed) on the recorded revisions. The opt-in integration test runs the gate only. For the five original compiler probes at `f500ad2` F0 used a fresh `tests/launch.ts::launch(['../BioBuzz10100'])` on an ephemeral loopback port with the built JAR, the validated private package's `simulationConfig(doc)`, `RapierBackend(doc.physics)` and a fresh `Simulation`. Follow `tests/project.integration.ts::session` then `ProjectLink.connect()`, `list()`, `inspect(fqcn)`, `compile(fqcn)` only. Record class, kind, digest and bounded diagnostics. Always close the local child and dispose the simulation. The compiler classpath is independent of the selected hull. Do not start a different class as a substitute.

A second run used the repository's `linkRobot()` fixture with both V1 revisions. `f500ad2` had 23 candidates and **0/5** selected classes compiled. `1795706` had 27 and **0/9** compiled. The common failures were identical at the first missing imports. The Java source digests began `eb1be652f7e8` and `507b3dfa8bbf` respectively. An asset change alone cannot be detected by this Java source digest.

All targeted probes reported **empty literal requirements**. `twin/link/Project.java` parses direct syntax, scans literal `hardwareMap.get` calls and uses the immediate base type for hints. Subsystem constructors, aliases, constants, `tryGet`, profiles and inherited lifecycle elude that scan. `unknown` did not prevent trying javac. First diagnostics undercount missing symbols. A clean catalog or a mapped bench cannot establish transitive support.

### Reproduce without the private model

From TWIN with the JDK 21 companion built, use the trusted sibling checkout or export `V1_ROOT` pointing to a reviewed local V1 archive. This Node 24 probe needs loopback access. It requests compilation only. No INIT, hardware writes or robot deployment occur.

```sh
node --input-type=module <<'NODE'
import { launch } from './tests/launch.ts'
import { linkRobot } from './examples/link-robot.ts'
import { Simulation, simulationConfig } from './packages/core/src/index.ts'
import { initialize, RapierBackend } from './packages/physics/src/index.ts'
import { ProjectLink } from './packages/protocol/src/index.ts'
await initialize()
const root = process.env.V1_ROOT || '../BioBuzz10100'
const prefix = 'org.firstinspires.ftc.teamcode.'
const doc = linkRobot()
const names = ['RawForwardAutonomous', 'PedroDriveTestOpMode', 'PollenAuto']
const server = await launch([root])
try {
  const sim = new Simulation(simulationConfig(doc), new RapierBackend(doc.physics))
  try {
    const link = new ProjectLink(sim, doc, server.token, server.port)
    await link.connect()
    const { modes, digest } = await link.list()
    console.log(modes.length, digest)
    for (const { name } of modes)
      if (name.startsWith(prefix + 'zenith.generated.')) names.push(name.slice(prefix.length))
  } finally { sim.dispose() }
} finally { await server.close() }
for (const suffix of names) {
  const child = await launch([root])
  const sim = new Simulation(simulationConfig(doc), new RapierBackend(doc.physics))
  try {
    const link = new ProjectLink(sim, doc, child.token, child.port)
    await link.connect()
    await link.list()
    const name = prefix + suffix
    console.log(link.inspect(name).mode)
    await link.compile(name)
    console.log('compiled', name)
  } catch (err) { console.log(err.code, err.message.slice(0, 340)) }
  finally { await child.close(); sim.dispose() }
}
NODE
```

## Existing execution contract

Link v1 is the single-file iterative demo. Use v2 project mode for the audit. The [Java build](../../runtimes/java/build.gradle) uses JDK 21. Runtime 0.5.3, FTC compatibility 0.4.1, optional `pedro1-3.0.1`. Java paths in this report are under `runtimes/java/src/main/java/`. The TypeScript client is under `packages/protocol/src/`.

1. The local launcher chooses trusted roots. `twin/link/Project` selects source, hashes a bounded copy, and `Program.build` runs `javac --release 21 -proc:none` against the companion JAR and copied source path. It does not build Gradle TeamCode, resolve its Android dependencies or package its assets. V1 targets Java 8. Keep original team source and generated wrappers traceable even when a desktop compatibility layer is necessary.
2. [ProjectLink.call](../../packages/protocol/src/project.ts) binds an idle tick-zero simulation and verifies state identity. [bindings](../../packages/protocol/src/project-wire.ts) and `twin/link/ProjectHardware` exchange one coherent snapshot. `Worker.load` verifies the actual subtype and annotations. A supervised child dispatches Java. Only a complete active LOOP reply applies four motor commands, policies and servo targets, then takes **one** Core step. Non-active returns, STOP, pause and a failed callback do not earn a solve.
3. [hardwareRegistry and validateMappings](../../packages/core/src/registry.ts) separate stable IDs, names, types and liveness. The saved package exposed four named drive motors, `imu`, `turret` and `descorer` as mapped, `intake` as **unavailable**, and no other sensors. A motor-driven joint is announced as `DcMotor` but lacks a capabilities entry and a wire channel. Renaming it cannot fix this.

## API and behavior matrix

These are source checks against `com/qualcomm/robotcore/{eventloop/opmode,hardware,util}`, `com/qualcomm/hardware/lynx`, `org/firstinspires/ftc/robotcore/external` and the worker classes above. Missing classes block compilation even for conditional paths. Hardware absence at runtime is a different state.

| Area | Supported today | DAISY requirement or failure |
| --- | --- | --- |
| FTC lifecycle | Annotations `TeleOp`, `Autonomous`, `Disabled`, iterative callbacks, cooperative `LinearOpMode`, two sampled gamepads, `time`, `ElapsedTime`, sleep, stop flags. | No `requestOpModeStop()` used by `BioBuzzRobot.finish`. No SDK registration services. Need controlled init-loop rendezvous, stop/finally and Java clock coverage below. No automatic TeleOp handoff. |
| Maps and hubs | `HardwareMap.get`, limited `getAll`, same object for a mapped name. Abstract `LynxModule` with MANUAL mode and clear methods, **zero instances**. | Missing `tryGet`, `voltageSensor`, `VoltageSensor`, SDK connection metadata and servo controller/port diagnostics. `RobotLoop`'s hub loop does no work on the gate fixture. No bulk-cycle, I²C or device age semantics. `Range.clip` also absent. |
| Four drive motors | `DcMotorSimple`, `DcMotor`, `DcMotorEx` direction, power, integer position, zero behavior, reset, open loop and approximate velocity mode. `Motor.command` adds 0.2 times normalized speed error for nonzero regulated commands. `setVelocity/getVelocity` in shaft counts/s. | Missing `MotorConfigurationType`, `getMotorType().clone()`, setters and `setMotorType`, `getCurrent(CurrentUnit.AMPS)`, `setVelocityPIDFCoefficients` and `getConnectionInfo`. No current dynamics, PIDF implementation, RUN_TO_POSITION or angular velocity overload. Validate mounting and encoder signs separately. |
| Auxiliary motors | Physics can move a motorized joint. Worker has exactly four `Motor` objects. | No intake, transfer pair, shooter motor, separate quadrature source or per-mechanism gearing/load snapshots. Need linked command parity, independent RPM/current feedback, reset ownership, voltage and flywheel energy loss. |
| Servos and PWM | `Servo`, `PwmControl.PwmRange`, reverse, logical position, range scaling. `JointServo` normalizes pulse range within 500–2500 µs. `getPosition` reconstructs target. | No solved-position feedback from that getter, paired-output constraint, >360° limited yaw, measured load lag, independent light outputs or `CRServo`. Servo motion requires a live joint. `LinearSlideSubsystem` needs continuous power, PWM and analog readback. |
| Probes and discrete inputs | `DistanceSensor.getDistance` from ray, `DistanceUnit`, miss sentinel, `TouchSensor` from overlaps. | Missing `DigitalChannel.setMode(INPUT)/getState`, `AnalogInput.getVoltage/getMaxVoltage`. `distance_sensor` is a threshold input. Touch and perfect inventory are invalid replacements. |
| Navigation | Planar `IMU` yaw, rate, reset, limited angle and distance conversions. Demo localizers use ideal truth or rounded four-wheel counts plus solved IMU. | Missing `GoBildaPinpointDriver`, `Pose2D`, `UnnormalizedAngleUnit`, offsets, pod resolution and direction, recalibration, position writes, `update`, status, velocity, diagnostics, bad reads and stale data. Derive independent pod observations from solved motion with time, quantization and measured uncertainty. Pose writes adjust the estimator only. |
| Vision | No FTC camera implementation. | `Limelight3A`, `LLResult`, `LLResultTypes`, `Pose3D`, `Position`, tag identities, pipeline state and timestamps missing. `PollenVision` imports Android `Size`/`Canvas`, `WebcamName`, `CameraCalibration`, `VisionPortal`, `VisionProcessor`, FTC OpenCV helpers and `org.opencv.core`. Full-profile optional lookup cannot remove those compile dependencies. |
| Telemetry and controls | `Display.addData` object/format, `Item.getCaption`, `update`. Two pads with axes, triggers and button snapshots. | Missing `Telemetry.addLine` in Raw and BioBuzz. Over 1,024 formatted characters per callback faults the worker. Measure the full INIT dump. No gamepad edge/rumble services. Timed AUTO needs neutral inputs. |
| Tasks and assets | Real Pedro Core 3.0.1 source, checksum pinned, `PedroBridge` and a TWIN trajectory. | V1 `TeamCode/build.gradle` strictly pins Pedro Core `3.0.0-20260828.185437-17`, `com.pedropathing.ivy:pedro:1.1.1` and `com.github.Horizon-36596:zenith:v0.1.2`. No Ivy scheduler, Zenith command registry, Android asset backing or generated catalog verification in Link. Verify exact transitive artifacts, JSON reader, platform dependencies and redistribution terms. |

### Two integration hazards beyond compilation

**Signs.** `Motor.command` applies SDK reversal. `Core.integrate` multiplies by the slot direction before computing wheel phase. The snapshot sends that phase as encoder counts, then `Motor.getCurrentPosition/getVelocity` applies the SDK sign. With equal positive logical power and V1's reversed right side, the all-positive saved slots imply opposing left and right rates. A negative right mounting sign can restore forward wheel motion while still presenting reversed logical feedback. This is a code-path prediction. Lock raw motor shaft, wheel contact and logical encoder conventions against V1 traces for each of six motions before approving a mapping. A separate yaw encoder on the intake port makes a universal shaft-to-count rule especially unsafe.

**Clocks.** `LinearOpMode.init` waits for a cooperative boundary. `waitForStart`, `idle`, supported sleeps and repeated active polls yield. `isStarted`, `isStopRequested` and `opModeInInit` alone do not. Raw loops on the first two with no idle. `BioBuzzAutoFromFile` calls `initialize_loop` repeatedly. Confirm the pinned implementation's yield behavior before relying on it. Even if it yields, INIT_LOOP currently freezes time and applies no physical servo batch. Pinpoint calibration, turret homing, acquisition timestamps and start refinement cannot progress faithfully. `GateTestOpMode` uses `waitForStart`, so it misses this failure.

In `1795706`, `BioBuzzRobot.onStart` can also spend up to 1.5 s repeatedly reading Pinpoint with `Thread.yield()`. This JVM scheduling hint does not request a new Core sample. A frozen clock risks an infinite wait until the supervisor kills it. Wall time alone risks a false timeout. The team 29 s timer starts **after** that wait. The field AUTO clock still starts at START, so the team deadline can outlast field AUTO. Exercise independent match cancellation with a late READY sample.

`SimClock.nanos` rounds completed ticks to ns. The Gradle substitution covers direct `System.nanoTime()` in bundled Pedro sources. V1 uses `System::nanoTime` in `BioBuzzRobot`, direct calls in `PinpointOdometry`, `RobotLoop`, `PedroDrive`, Raw and `PollenVision`, and `System.currentTimeMillis()` with Limelight results in `TurretSubsystem`. Audit Ivy, Zenith and frame timestamp origins too. A pause must not age one side of a comparison. Keep real time for supervision.

## Proposed compatibility boundary

- Preserve the existing v1/v2 demonstrations. Add an explicitly negotiated capability set or new wire version for incompatible frames. Update TypeScript, Java, schema limits and [protocol documentation](../LINK_PROTOCOL.md) together. Unknown type, version, name, required channel, time domain or unsupported operation must fail with class, phase and device context. Optional absence may follow V1's own diagnostic path and must appear in the run manifest.
- Isolate the exact V1 classpath from bundled 3.0.1. Use trusted, pinned local artifacts and a read-only, allowlisted asset bundle matched to the deployment manifest. Check for Android/native and license constraints before selecting desktop adapters. No arbitrary classpaths, paths, code or build arguments over the wire. Keep loopback, token, origin checks, worker watchdog, bounded messages and source hashing. No team build inside Link.
- Introduce a measured, deterministic pre-START phase under Core ownership. Separate monotonic device ticks from match tick zero. Define permitted INIT writes, cooperative boundaries, pause, STOP before START and state retention. Never reset a settled plant at START. Audit all time reads via a reviewed worker-only clock adapter, including method references. Preserve originals and report transformations. The existing 1.5 s callback watchdog and wall leases must still recover a blocked worker.
- Feed Java device-level data only. Record raw observations, commands, solved truth and estimator outputs independently. Validate complete batches before mutation. Release every additional actuator on STOP, timeout, exception, world replacement and disconnect. Verify gate-safe behavior separately from generic servo hold. Failed sessions cannot replay commands or advance a later world.
- Execute the selected class, actual Ivy schedule, Zenith route asset, team `PedroDrive`, localization and production controllers. Do not translate routines to the demo path, substitute a follower, call `setPose` on world truth or infer a score from a command. Fixture inputs may exercise an API if labeled. They cannot pass a calibrated autonomous test.

Reference regressions include `tests/{link,project,auto}.integration.ts`, `packages/core/src/registry.test.ts`, `packages/protocol/src/{project-wire,pedro}.test.ts` and `runtimes/java/src/runtimeTest/java/twin/link/RuntimeTest.java`. Extend them with failures as well as successes. A credible pass needs discovery, compilation, mapping, INIT, START, a physically observed result, deterministic replay evidence and safe release on the same revision.
