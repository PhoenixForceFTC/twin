# TWIN Link · Phase 04B

## Audit and scope

The [04A design and verification record](LINK.md) and [wire contract](LINK_PROTOCOL.md) cover a single source file, an iterative callback per tick and four motors. The baseline Java demo again moved the starter to Y = 0.729084 m with Rapier, reported 697 ticks per shaft on its last input and returned four zero powers on STOP. The original fault tests exercised child termination and motor cutout.

The project launcher retains the 04A supervisor, authenticated loopback transport, single active session, child pipes and watchdog. Its separate protocol version accommodates source selection and compilation generations, variable hardware and a linear program’s return. The original single-file demo uses v1. The project API, CLI and [04C Studio workspace](LINK_STUDIO.md) use v2.

Core now models individual wheel brake/coast response and releases positional targets. The worker suspends linear code at simulation boundaries so Java cannot independently advance the clock. The launcher uses JDK syntax trees for discovery and compiles authorized source copies in temporary storage. Team builds and unrelated classes are never run by discovery.

Behavioral references include the [RobotCore 12.0.0 API](https://javadoc.io/doc/org.firstinspires.ftc/RobotCore/12.0.0) and its source artifact for LinearOpMode, ElapsedTime, motor units, ServoImpl range order and navigation types. The [FIRST IMU guide](https://ftc-docs.firstinspires.org/en/latest/programming_resources/imu/imu.html) defines positive yaw around robot +Z. The prior [runtime comparison](LINK.md#audit-and-decision) still applies. No external simulator code or FTC implementation is bundled.

## Project workflow

Use the [two-terminal quick start](../README.md#connect-a-trusted-ftc-project) with JDK 21 and Node 24. The optional companion has no Android, team Gradle or package manager dependencies. For a prebuilt JAR use `java -jar runtimes/java/build/libs/twin-link.jar --trust-project examples/ftc`. Only authorize sources you trust to execute locally.

1. **Connect.** Launch with `--trust-project PATH...`. Each of up to 64 reviewed paths can identify an FTC project root, source directory or individual Java file. A root with `TeamCode/src/main/java` selects that subtree. Pass helper sources alongside the project to authorize a local dependency. The launch grants permission to compile and run the selected sources through this authenticated session. Keep the token private. The CLI accepts a local prompt or `TWIN_LINK_TOKEN`.
2. **Discover.** Run `pnpm link:project list`. The JDK parser reads UTF-8 sources without loading classes. The catalog includes a SHA-256 generation over canonical paths and bytes, package-qualified class, annotation, literal name/group, disabled flag, inferred base class, literal hardware lookups and import hints. Discovery considers top-level classes. Non-public, abstract, doubly annotated and disabled entries cannot be selected. An indirect superclass may yield `unknown`. Only javac and the worker resolve the actual type, FTC annotation and public zero-argument constructor.
3. **Inspect.** Run `pnpm link:project inspect labs.Arm`. The JSON report separates mode metadata, device identities and typed diagnostics. Replace the default [bench](../examples/link-robot.ts) using `TWIN_ROBOT` with the path to a single RobotDefinition v2 JSON object. Mappings persist in that document. Direct `hardwareMap.get(Type.class, "literal")` calls are conservative hints, including conditional calls. Helpers, aliases and computed names can require additional devices. Their actual lookups are checked in the worker. A clean inspection alone cannot certify execution.
4. **Build.** Run `pnpm link:project compile labs.Mecanum`. A fresh scan must match the selected generation. Link copies source text to temporary package directories, then invokes the JDK's javac with `--release 21 -proc:none -encoding UTF-8`, the Link JAR and that source path. It compiles the selected file and resolves reachable source helpers by package and filename. Unrelated Android classes need not compile. Scripts, manifest merging, annotation processors, generated sources, binary dependencies, Gradle plugins and dependency downloads from the connected project are outside this workflow.
5. **Run.** Run `pnpm link:project run labs.Timed`. Every CLI invocation has its own session and `run` explicitly builds again. INIT checks the digest again and launches a fresh child only for the compiled selection. The CLI sends INIT_LOOP, START and up to 120 LOOP calls by default (1–3600 selectable), with driver left Y = −0.5 and operator right trigger = 1. It prints a sample of the telemetry, logs and solved state. A normal return ends a linear program. At the limit the client sends STOP. Ctrl+C aborts immediately.
6. **Rebuild.** Stop or disconnect an initialized program. Review source changes, list again and explicitly compile. Before INIT, `list()` can invalidate the previous selection and `compile()` can replace a build in the same session. A run uses its compiled snapshot until it ends. No background file watcher or hot reload executes edits. To change authorized roots, stop the launcher and reconnect with a new token.

Discovery limits are 512 Java files, 256 KiB each, 8 MiB total, 4096 visited entries and 32 directory levels. Choose narrower roots for large projects. Nested symlinks and duplicate package/file paths are rejected. Use conventional ASCII package and class identifiers up to 128 characters including dots. There is no support for a Gradle dependency graph, modules, nested OpMode registration or evaluation of annotation expressions during listing. Invalid Java can still yield partial metadata. Compiler diagnostics take precedence.

### Programmatic control

[ProjectLink](../packages/protocol/src/project.ts) and [the CLI](../examples/project.ts) expose one request at a time. Construct the Simulation with `simulationConfig(doc)` and the corresponding Rapier backend for physical devices. Assume a fresh, paused simulation at tick zero. This example runs inside an async function with a reviewed token, robot and simulation.

```ts
const link = new ProjectLink(sim, doc, token)
try {
  const capabilities = await link.connect()
  const catalog = await link.list()
  const report = link.inspect('labs.Mecanum')
  console.log(capabilities, catalog.digest, report)
  if (report.diagnostics.length) return
  await link.compile(report.mode.name)
  await link.call('init')
  await link.call('init_loop')
  await link.call('start')
  const batch = await link.call('loop', [{ id: 7, leftY: -0.5 }, null])
  console.log(batch.telemetry, sim.hardware, sim.state.pose)
  link.pause()
  await link.heartbeat()
  await link.call('loop') // one explicit step, both controllers disconnected
  link.resume()
  await link.call('stop')
} catch (error) {
  console.error(projectDiagnostic(error))
} finally {
  if (!link.termination) await link.disconnect()
}
```

Check `termination` after each callback for programs that can finish early. `abort()` cuts control locally even with an outstanding request. A busy call is rejected. Use `heartbeat()` while waiting between requests, including while paused. Close the old link before replacing a world. A terminated client is single use. Reset Core and create another client to run again.

### Reading compatibility results

| Evidence | Meaning | Next action |
| --- | --- | --- |
| Catalog entry | Syntax matched a top-level annotation. Import hints may flag Android, Pedro FTC adapters or Road Runner. | Check the class, group, disabled flag and dependencies. |
| `compiled: true` | The selected source and reachable helpers passed desktop javac against this subset. | Check the robot mapping and initialize. |
| `compile` error | The [diagnostic helper](../packages/protocol/src/report.ts) retains up to 4096 bytes of compiler output and classifies likely Android, robotics library, SDK/method, unresolved type and syntax failures. Categories may overlap. | Read the file, line and missing symbol. Authorize reviewed source helpers if missing. Select another class for unsupported hardware, APIs or libraries. |
| `invalid`, `missing`, `incompatible`, `unsupported`, `unavailable` | Definition error, absent name, wrong mapped type, unsupported type or missing live device implementation. | Fix duplicate names or broken references in the robot definition, bind the correct type or supply a working physics device. |
| `mapping` at runtime | Java requested a name or type that could not be resolved. | Check helper code and computed names. Match case exactly. |
| `exception`, `watchdog`, `process`, `transport`, `protocol` | Worker failure, blocked callback, child exit, lost connection or contract violation. | Check the action, cause, location and token. Remove blocking code. Reconnect after fixing the cause. |
| Verified behavior | An execution reached a measured outcome with the stated inputs and model. | Treat that evidence as specific to the scenario and versions below. |

## Compatibility manifest · Link 0.4.1 · protocol 2

The tables describe source compatibility with a selected FTC API surface. Omitted methods are unsupported. This is a desktop source adapter with no FTC binary compatibility guarantee. **Java checks** means [direct runtime assertions](../runtimes/java/src/runtimeTest/java/twin/link/RuntimeTest.java). **A–E**, **Feedback**, **Stuck** and **Gate** refer to [compiled integration scenarios](../tests/project.integration.ts). [Registry tests](../packages/core/src/registry.test.ts) and [wire tests](../packages/protocol/src/project-wire.test.ts) cover validation independently. Evidence is limited to the listed scenarios. Some overloads, units and settings have no dedicated runtime check.

| Class or interface | Supported source surface | Simulated behavior and limits | Evidence |
| --- | --- | --- | --- |
| `@TeleOp`, `@Autonomous`, `@Disabled` | Name and group on selectable annotations, disabled marker | One active FTC annotation required. No program registration callbacks or auto-transition. | A–E, discovery and disabled fixtures |
| `OpMode` | `init`, `init_loop`, `start`, `loop`, `stop`, `hardwareMap`, `gamepad1/2`, `telemetry`, `time` | Ordered callbacks, time in seconds. Commands take effect on active LOOP. | A, E, Feedback, 04A |
| `LinearOpMode` | `runOpMode`, `waitForStart`, `opModeIsActive`, `opModeInInit`, `isStarted`, `isStopRequested`, `idle`, `sleep(long)` | Single cooperative thread. STOP resumes suspended user code. Blocked threads can lose cleanup to the watchdog. | B–D, Stuck, Gate, early STOP |
| `ElapsedTime` | Default or `Resolution` constructor, `reset`, `seconds`, `milliseconds`, `nanoseconds`, `time()`, `time(TimeUnit)`, `getResolution` | Simulation nanoseconds, seconds or milliseconds resolution. No wall-clock override. | B, Java checks |
| `HardwareMap` | `get(Class,name)`, `getAll(Class)` | Typed, case-sensitive lookup. A mapped object is reused. Enumeration order is unspecified. `LynxModule` is an abstract type for optional enumeration. There are zero hubs, no bulk caching and no REV internals. | Feedback, Gate, mapping errors, Java checks |
| `DcMotorSimple`, `DcMotor` | Set/get power and direction, `getCurrentPosition`, set/get zero power behavior and mode | Four drivetrain motors. Finite power clipped to ±1. REVERSE adjusts drive and encoder sign relative to the configured slot. BRAKE and FLOAT select separate modeled decay at zero. | A, C, Feedback, Java checks, registry tests |
| `DcMotor.RunMode` | `RUN_WITHOUT_ENCODER`, `RUN_USING_ENCODER`, `STOP_AND_RESET_ENCODER` | Open loop, approximate speed feedback, or zero demand with a local encoder origin. Reset leaves world pose and shaft inertia intact. Set a running mode to drive again. | C, Feedback, Java checks |
| `DcMotorEx` | `setVelocity(double)`, `getVelocity()` in shaft ticks/s | Velocity selects RUN_USING_ENCODER. Target fraction = ticks/s divided by configured free speed in ticks/s. Add 0.2 times normalized velocity error to nonzero demand and clip. No tuned PIDF, current model, angular overload, motorized extra joint or RUN_TO_POSITION. | A, C, Feedback, Java checks |
| `Servo`, selected `PwmControl` | Set/get position and direction, `scaleRange`, set/get PWM range using two-argument `PwmRange` | Reverse, then scale a clipped logical command. Map 500–2500 µs to the joint limits. `getPosition` reconstructs the commanded position. Read solved angle or travel separately from Core. No PWM scheduler. | E, Gate, Java checks |
| `IMU`, `YawPitchRollAngles`, `AngularVelocity`, `AngleUnit` | `getRobotYawPitchRollAngles().getYaw(unit)`, acquisition time, `getRobotAngularVelocity(unit)`, `resetYaw`, `fromRadians` | Planar yaw in [−π, π), positive CCW around +Z. Radians or degrees and rates per second. X/Y rates are zero for the planar chassis. Reset changes the Java reference only. No mounting calibration, pitch, roll or acceleration. | Feedback checks both yaw units, reset and degree rate |
| `DistanceSensor`, `DistanceUnit`, `TouchSensor` | `getDistance(unit)`, `fromMeters`, `isPressed`, `getValue` | Post-solve ray in METER, CM, MM or INCH. No hit gives `distanceOutOfRange` (Double.MAX_VALUE). Touch uses collider overlap and returns 0 or 1. A missing probe is a mapping error. | D, Feedback checks inches, contact and no hit |
| `Gamepad` | `id`, `getGamepadId`, four stick axes, two triggers, 14 button fields listed below | Independent sampled inputs. Forward stick Y is negative. Missing devices give ID −1 and neutral inputs. After loss or replacement, recenter all controls to rearm. No rumble, event history or edge helpers. | A, Feedback, Gate, wire checks |
| `Telemetry`, `Telemetry.Item` | `addData` with object or format/arguments, `getCaption`, `update` | Explicit updates and pending fields travel in order in one reply. 1024 UTF-16 units of formatted lines per callback. Overflow faults the run. stdout/stderr capture is separate and truncated to 1024 bytes. No per-item network I/O. | A–E, Gate, Java checks, 04A log bounds |

### Mapping and physical prerequisites

The [registry](../packages/core/src/registry.ts) joins validated RobotDefinition v2 data to live Core devices. Each entry has a stable ID, FTC name, device type, operations and mapped/unavailable status. Drive IDs follow motor slots (`motor:fl` etc.) through wheel swaps. The reserved IMU name and ID are `imu`. Variable devices use `joint:`, `probe:` or `mount:` plus their saved ID. The configuration validator rejects duplicate names, repeated motor assignments and broken references. Use a letter followed by up to 31 letters, digits, underscores, dots or hyphens.

Kinematic drive and planar IMU are available without Rapier. Working servo joints and ray/contact probes require an active physical backend. Decorative attachments and motor-driven auxiliary joints have no Java implementation. Fixed joints do not bind as actuators. The example robot reuses the Phase 03 cube, joint solver and scene queries. The touch volume is a sensor-only bumper. Neither CAD nor a decorative marker generates readings. Ground-truth pose remains in Core. Encoder feedback can continue under slip or blocked motion.

## Scheduling and termination

The client progresses through offline → connected → compiled → initialized → running → closed. INIT_LOOP repeats only in initialized. Pause and resume are local transitions between running and paused. STOP is valid from initialized, running or paused. DISCONNECT, local abort and failures retire the session. The launcher accepts a new session after cleanup. Only one child owns a session.

- **Simulation time** is the count of completed Core steps divided by 120. ElapsedTime uses the nearest integer nanosecond at each boundary. A new child starts at zero. INIT, INIT_LOOP, START, heartbeat, pause and STOP do not advance time. A positive `sleep(ms)` resumes at the first boundary reaching the requested duration or upon STOP. A sleep during initialization needs START and actual steps to accrue time.
- **Execution** starts a user thread inside the child at linear INIT. It yields to the worker on `idle()`, while waiting for START, while sleeping, or on repeated `opModeIsActive()` polling within the same tick. START sets the flag. The next LOOP supplies tick-zero inputs and resumes the waiting code. An extra active check in the same tick may therefore yield. Polling only `isStarted()` or `isStopRequested()` in a busy loop does not yield. Use `idle()` in such loops.
- **Stepping** samples solved hardware at tick N. User code executes against this snapshot. Only a validated active LOOP reply applies commands and performs one Core solve to N+1. Command changes during INIT or START stay in Java until that first batch. Linear return reports `completed` without another solve. A pause holds the current snapshot. Only an explicit LOOP steps while paused. Resume permits further manual steps. No background pump runs. Changing Core speed or calling `advance` on the paused simulation cannot speed up the Link clock. The client advertises `automaticPlayback: false` and `playbackSpeed: false`.
- **Wall time** governs JVM startup, compilation, I/O, callback deadlines and session leases. User calls to `System.nanoTime()`, `Thread.sleep`, blocking I/O and background threads do not observe the simulation clock. Arbitrary Java scheduling and real-time performance have no determinism guarantee.
- **Release** immediately zeroes drive commands and replaces commanded servo targets with the last measured positions, normalized and clipped to their travel. The solver preserves physical velocity, pose and saved frames. This is a hold command, with no simulated PWM disable or assertion that the robot physically stops in one tick. On cooperative STOP, the linear thread sees the stop flag and can run cleanup. On abort or failure, cleanup in user code is not guaranteed. The client rejects a changed Core snapshot even after a reset to the same tick. A late result cannot advance the new world.

## Protocol 2

[Java](../runtimes/java/src/main/java/twin/link/Protocol.java) and [TypeScript](../packages/protocol/src/project-wire.ts) retain the [v1 HTTP binding](LINK_PROTOCOL.md#local-http-binding). Project mode offers only v2, single-file mode only v1. A wrong version is explicitly rejected. Do not retry by downgrading. One printable ASCII frame per POST, single spaces, no trailing whitespace. Text fields use UTF-8 standard padded Base64 or `-` for empty text. The response echoes the header with the allocated session ID on hello. Session ID is 32 lowercase hex digits. Sequence increments per request. Tick increments only on a successful active LOOP.

```text
2 - 0 hello 0
2 <session> 0 hello 0 0.4.1 120 iterative,linear,pause,step,simulationTime,gamepad2
2 <session> <sequence> <action> <tick> [payload]
```

| Action | Request payload | Reply after header |
| --- | --- | --- |
| `list` | Empty | SHA-256 digest, candidate count, then one tuple each of class, kind, annotation, disabled 0/1 and four text fields for label, group, comma-delimited Type:name requirements and newline-delimited notes |
| `compile` | Discovered class and digest | `compiled` and matching digest |
| `init` | Class, configuration, snapshot | Batch |
| `init_loop`, `start`, `loop`, `stop` | Snapshot | Batch |
| `heartbeat`, `disconnect` | Empty | Empty |
| Session failure | — | `error`, code and encoded detail including a cause and source location when available |

- **Configuration** carries ticks/revolution, motor limit in rad/s, default BRAKE/FLOAT, FL/FR/RL/RR names, servo count and (name, initial target) pairs, distance count and names, touch count and names. The IMU is implicit. Core supplies stable IDs to the client. The wire reuses this order for the session.
- **Snapshot** carries four (rounded ticks, shaft ticks/s) pairs, IMU yaw and rate in SI, ranges in metres (−1 means no hit), touch bits, then two gamepad records. Each pad carries ID, left X/Y, right X/Y, left/right trigger and a button mask. Bits 0–13 in order are a, b, x, y, left/right bumper, dpad up/down/left/right, start, back and left/right stick button.
- **Batch** carries `ok`, status (`active`, `completed` or `stopped`), four signed (power, BRAKE/FLOAT) pairs, normalized servo targets, telemetry count, encoded caption/value pairs and one encoded log. Non-active drive powers must be zero. Client termination also records disconnect, abort, idle or an error code. HTTP and parse failures end control. Never replay a callback with an uncertain outcome.

### Trust and bounds

Only the local launch command selects paths. No protocol field accepts a filesystem path, classpath, shell argument, URL or uploaded code. The supervisor binds numeric IPv4 loopback with exact Host, browser origin allowlist, private 256-bit bearer token and one live session. Tokens rotate on launcher restart. A client holding that token can select and execute any authorized candidate. Limit roots and keep credentials out of logs and shared terminals.

Requests are limited to 8192 bytes. Listings must fit below 64000 payload characters with a 65536-byte client cap. The worker pipe allows a 12288-byte reply budget including header allowance. The client caps other project replies at 16384 bytes. The server polls the lease every 250 ms. Five seconds of idle or 120 seconds total retires a session. The client cuts out after 3.5 seconds between calls. Send heartbeats well before that. HTTP client deadlines are 6 seconds for list and INIT, 20 seconds for compile and 3 seconds otherwise. Each user callback has a 1.5-second watchdog, including JVM launch during INIT. The compiler has a 15-second timeout and 128 MiB heap. The child has a 96 MiB heap. Disconnects are detected at the next exchange or by timeout.

**Java executes with the permissions of the user's OS process.** Link's own source handling is read-only. User code can still read or change files, use the network, spawn processes or exhaust resources. Process separation, reduced environment, heap limits and best-effort descendant termination provide no OS sandbox. Use only reviewed code. Link has no robot deployment, physical hardware, remote execution or Android integration. Shutdown normally removes temporary builds. Forced termination can leave temporary files.

## Verification record

The 04A baseline passed the Java checks, 67 unit tests, eight real-JVM integration tests, 38 Chromium tests, lint and production builds before expansion. The original Drive scenario still reproduced +0.729084 m in Dynamic mode and released drive power. The [A–E tests](../tests/project.integration.ts) used real javac, the loopback companion, worker JVM, TWIN Core and Rapier 0.21.0. Values below are observations from the illustrative [bench](../examples/link-robot.ts), rounded for display.

| Program | Inputs and outcome | Completed Core ticks |
| --- | --- | ---: |
| [A · Mecanum](../examples/ftc/TeamCode/src/main/java/labs/Mecanum.java) | Half forward stick, operator slow button and a disconnect/recenter sequence. Y +0.726514 m, last FL rate 802.13 ticks/s. | 120 |
| [B · Timed](../examples/ftc/TeamCode/src/main/java/labs/Timed.java) | Start at 0 ms, sleep 500 ms at half power. Y +0.291906 m despite pause, step, speed change and resume. | 60 |
| [C · Encoder](../examples/ftc/TeamCode/src/main/java/labs/Encoder.java) | Reset, velocity command and threshold at 200 measured shaft ticks. Y +0.176815 m. | 44 |
| [D · Obstacle](../examples/ftc/TeamCode/src/main/java/labs/Obstacle.java) | Forward until the ray measured 19.944 cm to the cube. Y +0.220568 m. | 66 |
| [E · Arm](../examples/ftc/TeamCode/src/main/java/labs/Arm.java) | Operator trigger 1, reversed logical position 0, scaled target 0.9. Solved angle 1.262 rad before release. | 120 |

The original Phase 04B Phoenix Force checkout yielded 23 candidates. **Only GateTestOpMode was verified from that project.** The unmodified program and its helpers ran with the bench servo named `gate_servo`. After 80 neutral ticks the command was 0.5 and the angle was 0.517 rad. After 80 ticks of left trigger the command was 0.8 and the angle was 1.075 rad. The test compared GateTestOpMode.java, GateSubsystem.java and RobotLoop.java byte for byte before and after. RobotLoop uses wall time and enumerates zero hubs. This evidence covers the button-to-servo path on an illustrative joint. It does not validate team geometry, physical calibration, REV caching, loop timing, competition OpModes or the rest of TeamCode. No team source was copied into TWIN. The [Phase 05C retest](AUTONOMOUS.md#team-compatibility) uses the revised gate travel in the current checkout.

| Check | Result |
| --- | --- |
| `runtimes/java/gradlew -p runtimes/java --offline clean build` with JDK 21 | JAR built and `checkRuntime` assertions passed |
| `pnpm test`, `pnpm lint`, `pnpm typecheck` | 71 unit tests passed, lint and strict TypeScript passed |
| `TWIN_TEAM_ROOT=../BioBuzz10100 pnpm link:test` | 17 passed, including eight original tests, eight project tests and the opt-in team test |
| `./link --trust-project examples/ftc` plus CLI list, inspect, compile and run | Default bench and a saved RobotDefinition via `TWIN_ROBOT` both yielded five candidates. Arm mapped, Mecanum compiled and Timed completed at tick 60 with all drive powers zero. |
| `TWIN_LINK_E2E=1 pnpm e2e` | 38 Chromium tests passed across two viewport sizes, including v1 Studio and focus-loss release |
| `pnpm build` | Production build passed with the existing large Rapier chunk warning |
| `node --expose-gc examples/physics.ts` | 500 world cycles, contact cases and 3601-frame run completed. Solver mean 0.043 ms and p95 0.053 ms on this host. This excludes Java and transport latency. |

An intermediate browser run timed out on the laptop drive and CSV scenarios. On rerun with the original assertions and timeouts, these passed in 2.5 s and 4.6 s respectively. The cause of the timing interruption was not established.

Fault coverage includes STOP before START and during sleep, callbacks that throw or never yield, cancellation failure, unexpected child exit, lost connection, abandoned session, tick-zero replacement, stale source generation, compiler diagnostics, disabled annotations, incorrect mappings, disconnected input and missing range. A separate generation check prevents delayed cleanup from disturbing a replacement world after it starts moving. The assertions check drive cutout and a measured-position servo hold. No synthetic sensor feedback is injected into these physical scenarios.

## Phase 04C update

Link 0.4.2 retains the 0.4.1 FTC compatibility layer above. Protocol 2 now advertises `describe` and `ftc-0.4.1`. The latter identifies the FTC compatibility layer independently of the Link release for recordings. This connected-state action has no request payload and returns one encoded display label for the authorized root or roots. Only the final name and conventional TeamCode suffix are shown. Studio checks both features before offering project authorization. Older v2 clients can ignore the additional feature. Worker errors now include a bounded stack trace. The [Studio guide](LINK_STUDIO.md) covers control, recovery and recording. Android emulation, vision and path planning remain outside this release.

## Link 0.5.3 · optional Pedro extension

The v2 greeting adds `pedro1-3.0.1`. The runtime and FTC layer are independently identified as 0.5.3 and 0.4.1. Existing project packets and the single-file v1 protocol retain their formats. The Java build fetches the pinned source artifact from Maven Central, verifies SHA-256 and embeds the adapted classes and BSD notice. Team builds and extra JARs are never resolved.

With a compiled Autonomous selected and a reset simulation, call `link.configurePedro(plan, 'ideal')` or use `'encoders'`. The client verifies the greeting and the current snapshot. After both gamepads append the following space-separated fields. All coordinates here are already converted to Pedro inches, bearings in signed radians, and rates per second. The request still has an 8192-byte ceiling.

```text
INIT     pedro1 MODE X Y H N [K [CX CY]×K END_X END_Y END_H L]×N X Y H VX VY OMEGA
LATER    pedro1 X Y H VX VY OMEGA
```

MODE is ideal or encoders. N is 1–8. K is 0–2. L is 0 for constant or 1 for linear heading. INIT carries the reference start before N. The trailing six fields always describe the selected localizer at the current tick. LATER applies to INIT_LOOP, START, LOOP and STOP. No plan identifiers, source text, paths or poses to impose on the solver enter this channel. Replies remain ordinary batches. Missing localization, incompatible features, malformed frames and attempted localizer pose writes fail explicitly. See [Phase 05C](AUTONOMOUS.md) for source compatibility, time substitution, the supported path format and verification.
