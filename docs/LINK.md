# TWIN Link · 04A design record

For trusted project discovery, linear execution and the expanded hardware manifest see [Phase 04B](LINK_PROJECTS.md). This record describes the original single-file workflow.

## Audit and decision

Core already resolves unique case-sensitive drive names, projects v2 motor slots into wheel order, stores fractional shaft counts and runs one 120 Hz solve per manual step. Studio also has a wall-time pump. Two blockers are concurrent command sources during asynchronous calls and the normal pause contract retaining last-tick power. Give the bridge exclusive manual steps, cancel it before local playback or world replacement, and add an explicit cutout that zeros drive commands without rewriting recorded frames or advancing inertia.

Use a JDK 21 LTS companion with a separate worker JVM per run. JDK 21 supplies the compiler, process APIs, HTTP server and virtual threads for bounded waits. Pin the Gradle wrapper and compile for 21 per the [Gradle compatibility matrix](https://docs.gradle.org/current/userguide/compatibility.html). The frontend stays independently buildable. Keep Android classes and native controller services off the desktop classpath.

- Checked [FIRST's iterative example](https://github.com/FIRST-Tech-Challenge/FtcRobotController/blob/master/FtcRobotController/src/main/java/org/firstinspires/ftc/robotcontroller/external/samples/BasicOpMode_Iterative.java), [hardware lookup guidance](https://ftc-docs.firstinspires.org/en/latest/programming_resources/tutorial_specific/android_studio/creating_op_modes/Creating-and-Running-an-Op-Mode-%28Android-Studio%29.html) and the [RobotCore 12.0.0 API](https://javadoc.io/doc/org.firstinspires.ftc/RobotCore/12.0.0) including local source signatures. Implement a source-compatible subset from scratch. Leave unsupported devices and calls explicit.
- [SimLoop](https://github.com/Horizon-36596/simloop) (BSD-3-Clause) is a promising JVM test harness with its own fake hardware, clock and logging. Integrating a second simulation schedule and adapting its device models would add work for four drive motors. Reconsider when expanding device coverage. [Team 19859's simulator](https://github.com/N0v4ont0p/BIOBUZZ-Robot-Simulator) couples the Android SDK build and simulated robot, with separate FIRST licensing. [Virtual Robot](https://github.com/Beta8397/virtual_robot) targets a graphical 2D simulator. No runtime, SDK code or assets from these projects are redistributed here.
- Compared WebSocket, pipes and loopback HTTP. A persistent HTTP connection handles one bounded request and response per callback with the JDK server and browser/Node fetch. Explicit heartbeats cover idle sessions. This avoids a second framing library and server push. Pipes alone cannot serve Studio, but work between supervisor and worker. HTTP latency and browser scheduling can slow playback. No callback catch-up or per-device network reads.

## Execution model

[Launch and run the example](../README.md#run-a-java-opmode). The launcher builds the supervisor JAR, invokes the JDK compiler once on the selected source, then prints a fresh local credential. Each authenticated INIT creates a new VM. Only that worker loads the user's class. Stateless Java reads and writes within a callback stay in that process. The TypeScript client owns one paused Core instance until the session closes.

1. Begin with a reset simulation and select the authorized class. Bind four case-sensitive motor names from `sim.hardware` in wheel order. The worker supplies a hardware map, a gamepad and a telemetry sink before calling `init()`.
2. `init_loop()` can repeat. `start()` runs once. None of these advances the clock. Motor settings persist in the JVM. Power first reaches Core after a successful `loop()`.
3. At tick *n* send the four signed encoder observations from that same solved state and three stick axes. Time is *n* / 120 seconds. Run exactly one callback. Hold the clock while waiting and reject a changed snapshot, wrong session, duplicate sequence or late reply.
4. Validate all four powers and signs, apply by name with `setMotors`, then call `step()` exactly once. Core accounts for configured motor direction, response, encoders and either Kinematic integration or Dynamic contact. Studio sends the completed state through the normal recording, CSV and presentation paths. The next request sees tick *n* + 1.
5. STOP cuts power before awaiting the callback. Disconnect, timeout, exception or bad reply also retires the client and cuts power. `neutralizeDrive()` clears pending input and replaces visible drive power and command with zeros at the current tick. Pose, shaft velocity, solved forces, inertia, ordinary pause behavior and historical samples survive. A forced disconnect cannot guarantee a final Java callback.

The headless example runs as fast as replies arrive. Studio paces the drive with a nominal 1/120 s minimum interval, subject to browser timers and latency, and uses roughly 120 ms between idle or initialization requests. No accumulation, skipping, playback-rate scaling or compensating physics ticks occur. Scheduling is lockstep. Arbitrary user Java can consult wall time, files, randomness or threads and need not repeat. Use single-threaded callbacks and tick-indexed inputs for comparisons.

## Trust and failure boundaries

Run only source you have read and authorized, in a checkout you trust. The CLI accepts one regular UTF-8 source file up to 256 KiB. It copies the source into a temporary working directory and calls the installed JDK tools with argument arrays, annotation processing disabled, a fixed classpath and a reduced environment. Compiler diagnostics retain the first 4 KiB. The compiler has 15 seconds and 128 MiB Java heap. No API accepts paths, uploads, arbitrary compiler arguments or shell commands. Changing source requires restarting Link.

The worker has 96 MiB Java heap. The supervisor waits up to 1.5 s for each callback including JVM startup on INIT. It terminates the child on STOP, failure, disconnect or lease expiration, and attempts to terminate descendants. The worker also watches for supervisor exit. The supervisor cleans temporary files on normal shutdown. A crash or forced kill can leave files. Browser blur, panel close, changing worlds or manual playback disconnects Studio. Detection of a dropped HTTP peer occurs at the next call or timeout. See [protocol limits](LINK_PROTOCOL.md).

**This is process supervision only.** No OS sandbox, Security Manager, CPU quota, filesystem confinement or network isolation is provided. The program can use the user's permissions and can create processes or consume resources beyond the Java heap. A local attacker or malicious program could read the token, access data or bypass supervision. Keep the printed credential private, use only a trusted local page and stop the launcher with Ctrl+C when finished. There is no connection to robot hardware, Android runtime or remote execution service.

## Compatibility manifest

The following public surface is the supported source subset. No binary SDK compatibility is implied. Omitted methods and types generally fail at compilation. None of the example's classes require a device or Android SDK.

| FTC package and type | Supported operations | Limits |
| --- | --- | --- |
| `com.qualcomm.robotcore.eventloop.opmode.OpMode` | Abstract `void init()` and `void loop()`, optional `void init_loop()`, `void start()`, `void stop()`. Fields `hardwareMap`, `telemetry`, `gamepad1`, `double time` | New public no-argument instance for each run. Clock starts at zero and changes only at callback boundaries. |
| Same package, `@TeleOp`, `@Autonomous` | Runtime type annotations with optional string `name` and `group` | Exactly one per selected class. Select by class name at launch. No discovery or autonomous scheduling. |
| `com.qualcomm.robotcore.hardware.HardwareMap` | `get(Class<? extends T>, String)` for `DcMotor.class` or `DcMotorSimple.class` | Four drive motors only. Missing names and incompatible types raise explicit errors. |
| Same package, `DcMotorSimple` | `setPower(double)`, `getPower()`, `setDirection(Direction)`, `getDirection()` | Initial zero, FORWARD. Clip finite logical powers to ±1, reject nonfinite values. REVERSE negates power on the way to Core and counts on the way back. Profile direction remains the independent physical mounting sign. |
| Same package, `DcMotor extends DcMotorSimple` | `int getCurrentPosition()` | Signed rounded simulated shaft ticks. Brake/coast comes from the profile. No mode changes, PID, encoder reset, current sensing or `DcMotorEx`. |
| Same package, `Gamepad` | `float left_stick_x`, `left_stick_y`, `right_stick_x` | Values in [−1, 1], forward is negative Y. Scripted input only in this demo. |
| `org.firstinspires.ftc.robotcore.external.Telemetry` | `Item addData(String, Object)`, `Item addData(String, String, Object...)`, `Item.getCaption()`, `boolean update()` | Append lines using root-locale formatting. Update queues pending lines and returns whether it added any. Auto-flush at callback end. No transmission throttling or retained items. |

No LinearOpMode, TeamCode import, advanced sensors, mechanism control, path planning, vision or deployment. The JVM has no motion model. Contact and calibration limitations from [Phase 03](PHYSICS.md) still apply.

## Verification and next boundary

The [integration tests](../tests/link.integration.ts) launch the real JAR and compiler, drive the reference program twice and compare each entire Rapier state with an independently stepped direct-power run. With the starter and 120 ticks of half forward stick the development run produced **+0.729084 m Y** in Dynamic mode. Studio's Kinematic test displayed **+0.790 m Y**. Java last read **697 counts** on each shaft at tick 119, before the final step. The last drive sample and the subsequent zero-power cutout share a tick. Neither result measures physical accuracy.

The [fault probe](../tests/java/Probe.java) exercises reversal, excessive logs, a thrown exception, process exit, a non-returning callback and an abandoned session. The tests check child termination and neutral state. Keep Java-dependent tests opt-in for frontend-only development. The [04B compatibility record](LINK_PROJECTS.md) documents how the project launcher extends this boundary and what remains to be measured on student machines.
