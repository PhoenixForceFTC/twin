# TWIN Phase 05C · Autonomous execution and analysis

TWIN Link 0.5.3 runs the Java **Pedro Pathing Core 3.0.1** follower inside a local worker. A useful first experiment is to run the same curve twice, changing only localization. Start another experiment with an obstacle across the line. A robot that stops short can still report a small cross-track error.

![Plan preview in Studio with control points, heading arrows and physical obstacles](pedro-plan.png)

## Run it

1. Use Node 24, pnpm 11.25.0 and JDK 21. Follow the [local setup](../README.md#run-locally). Review the [reference Java programs](../examples/pedro/TeamCode/src/main/java/labs) and launch `./link --trust-project examples/pedro` from TWIN in a second terminal. Keep the token private. This grants local code execution with your account permissions. Process supervision provides no filesystem or network isolation.
2. In **Simulate**, select a robot and field before connecting. Try the starter in **Dynamic** mode. The sandbox contains a movable cube and a fixed barrier. The clear-course numerical tests below explicitly remove props. Kinematic mode supports an unobstructed control check but provides no physical contact events.
3. Open **Link**, connect using the token and authorize the project. Select a Pedro OpMode. **Hardware** checks the four literal motor lookups in FL, FR, RL, RR order. Relay also needs the two corresponding servo joints. Resolve diagnostics before INIT.
4. Choose **Ideal · truth** or **Encoders + IMU**. **Plan view** switches to top-down orthographic projection. Inspect the start, control polygon, end and heading arrows. Choose **Import path** to override the preset. **Default** restores the selected preset. **Export path** saves the exact planned geometry.
5. Keep **Record** checked. Select **Compile → INIT → START**. INIT resets the robot, sensors, match and history. **Pause**, **Step**, **Resume** and **STOP** use the existing Java controls. Leaving Link, changing worlds or losing focus revokes Java. Reconnect, authorize and compile again for a fresh worker. A completed Java call sequence can include the eight-second guard. Inspect the exit marker and the measured errors.
6. Open **Replay** and **Export run**. Create another recording or use the import button by Replay. On the right choose **Compare run** and select the first file. Run A owns the field, timeline and event cursor. B contributes its full actual track and metrics. Expand **Configuration** to inspect values. **Remove B** clears it. Data files never launch Java.

For a competition trial, use **Build → Open Relay example → Next · Validate → Apply & simulate → Practice → Prepare trial → Initialize match**. Use **Link** to select **Pedro · Collect and launch**, with ideal localization. The separate Practice button **Run & record** plays the earlier scripted trial. A Java return pauses the world. Open Replay immediately for the autonomous interval, or resume ordinary playback with neutral controls until the match settles. The match recording continues across that handoff. Manual drive stays locked during AUTO.

![Real Pedro Relay launch in the timed BIOBUZZ scenario](pedro-relay.png)

### Command line

The same companion works with the existing Node client. For example, after launching the reviewed project, use

```sh
TWIN_LOCALIZATION=encoders pnpm link:project run labs.PedroCurve 1000
```

Enter the token at the local prompt. If another launcher owns 10100, use the same free loopback port in both terminals with `TWIN_LINK_PORT`. Studio uses its standard port. The CLI defaults to its own physical bench, which has props and probes. Supply a reviewed RobotDefinition with `TWIN_ROBOT`, a path with `TWIN_PATH` and either `ideal` or `encoders` with `TWIN_LOCALIZATION`. The CLI prints metrics for the observed interval, including when stopped at the requested tick count. The Relay scenario is provided in Studio and the integration test. To reproduce all numerical fixtures and keep the results, choose an empty output directory and run the following after building the companion.

```sh
mkdir -p /tmp/twin-pedro-runs
TWIN_TRACE_DIR=/tmp/twin-pedro-runs node --test tests/auto.integration.ts
```

## Audit and runtime choice

The starting point was the [architecture](../ARCHITECTURE.md), [Java compatibility record](LINK_PROJECTS.md), [Studio lifecycle](LINK_STUDIO.md), [field audit](ENVIRONMENTS.md) and [competition verification](COMPETITION.md). Before integration, Core already had signed wheel measurements, a planar IMU, simulation-time cooperative callbacks, single-owner control, one solver step per validated motor batch and sparse match replay. The Java compiler already supported authorized helper classes. The gaps were a deterministic library clock, a pose source, a shared route contract and dense path measurements across sparse recordings.

The [published artifact](https://central.sonatype.com/artifact/com.pedropathing/core/3.0.1) and [release source](https://github.com/Pedro-Pathing/PedroPathing/tree/v3.0.1) separate the Java follower from platform hardware. The desktop build needs no Android runtime or FTC AAR. [Gradle](../runtimes/java/build.gradle) verifies the [source archive checksum and BSD notice](../THIRD_PARTY.md#pedro-pathing-core-301), replaces direct calls to `System.nanoTime()` in those sources with `twin.link.SimClock.nanos()` and compiles them into the Link JAR. This adapts the upstream source, including the internal constraint timers. The controller, path tracker and curve implementations come from Pedro. A clean first build needs Gradle and Maven Central access. Subsequent builds can use the local cache. The worker and Replay require no artifact downloads.

| Component | Verified support | Boundary |
| --- | --- | --- |
| Link 0.5.3 / protocol 2 / FTC layer 0.4.1 | Trusted source discovery, controlled javac, LinearOpMode, existing motor and servo APIs, simulation-time ticks and stop | [Optional packet extension](LINK_PROJECTS.md#link-053--optional-pedro-extension). Old v2 clients can ignore it. The v1 drive demo stays separate. |
| Pedro Core 3.0.1 | Follower, Foresight, AtomicPath, CompoundPath, Line, quadratic and cubic BezierCurve, constant and linear heading, end hold | One illustrative tuning set. Unexercised APIs are outside the verified subset. |
| Localizer | Explicit ideal reader or wheel-count/IMU estimate. Pose and field velocity enter MotionState. | Calling setPose or reset on the bridge fails. Set the initial condition in the scenario. No Pinpoint, optical tracking or vision model. |
| Drivetrain | Normalized mecanum mixing and per-wheel saturation allocation. Outputs go through mapped DcMotorEx devices. | No independent Java dynamics. Different gearing, traction, braking and wiring can invalidate the illustrative tuning. |
| Other stacks | Typed compiler, mapping, protocol and worker diagnostics | No Pedro FTC Android adapter, Ivy, Zenith runtime, Road Runner or general Android SDK compatibility. |

[ProjectLink](../packages/protocol/src/project.ts) supplies the reference and measurement. [PedroBridge](../runtimes/java/src/main/java/twin/link/PedroBridge.java) constructs each Java path exactly once. [Follow.java](../examples/pedro/TeamCode/src/main/java/labs/Follow.java) calls the real follower at 1/120 s. It holds for 36 ticks after following ends, or 180 for Relay, with an overall guard at 960 ticks. A return indicates lifecycle completion, not satisfaction of a physical tolerance. The worker watchdog measures wall time. User code calling its own wall-clock APIs remains nondeterministic. No direct interpolation of the robot pose occurs.

## Coordinate contract

[The adapter](../packages/protocol/src/pedro.ts) follows the [FIRST red-wall frame](https://ftc-docs.firstinspires.org/en/latest/game_specific_resources/field_coordinate_system/field-coordinate-system.html) and [Pedro coordinate conversion](https://pedropathing.com/docs/pathing/reference/coordinates). FTC heading below means the bearing of the robot forward vector counterclockwise from FTC +X. It is distinct from relative IMU yaw.

| Frame | Origin and axes | Mapping |
| --- | --- | --- |
| TWIN world and v1 field packages | Center of tile surface, +X red, +Y toward the BIOBUZZ audience, +Z up. Heading h is zero along +Y and increases CCW. | Metres and radians. The engineering assembly transform is already applied in the [field data](ENVIRONMENTS.md#coordinate-and-geometry-audit). |
| Robot | Forward f and left l at heading h | World displacement (−l cos h − f sin h, f cos h − l sin h). The inverse is the transpose. |
| FTC | Center, +X right as viewed from red, +Y away from red | (y, −x, wrap(h)) in metres and radians. |
| Pedro | Nominal lower-left origin. +X right, +Y up, bearing zero along +X. | (72 − x/0.0254, 72 − y/0.0254, wrap(h − π/2)). Velocity (−vx/0.0254, −vy/0.0254, ω). |
| Pedro to TWIN | Same nominal 144-inch reference | ((72 − X) × 0.0254, (72 − Y) × 0.0254, wrap(H + π/2)). |
| Three | Render only | (x, z, −y). Camera rotation never changes the plan. |

Use atan2(sin a, cos a) for signed wrap. World yaw remains continuous. A red wall pose at (+1.8288, 0, π/2) maps to (0, 72, 0). The actual BIOBUZZ inside half-width of 1.79512 m maps to X ≈ 1.326 in. Center alignment preserves length without stretching the field. The explicit opposite-side operation negates both planar coordinates and adds π to each bearing. It rotates control points too. Use it only for verified half-turn symmetry. Presets use the selected scenario's start, while imported coordinates stay absolute.

**Ideal** reads the solved pose and velocity. **Encoders + IMU** starts once from the configured scenario pose. Round signed FL, FR, RL, RR counts to whole motor ticks. Convert deltas to wheel radians with 2π / (ticks per motor revolution × reduction). Apply Core's forward mecanum transform, rotate translation at the midpoint of the measured IMU yaw change and accumulate. Divide that tick's displacement by 1/120 s for velocity. Wheel counts follow modeled shaft motion even against a wall. The planar IMU has no added bias, delay or noise. No later ground-truth position or velocity corrects the estimate.

## Trajectory exchange

A `.twinpath` is v1 JSON, up to 16 KiB. Use **Export path** as a template for an external planner. This cubic starts at the sandbox origin.

```json
{
  "version": 1,
  "frame": "center-xRed-yForward-zUp-m-rad",
  "id": "turn-left",
  "source": "10100 Labs",
  "start": { "x": 0, "y": 0, "heading": 0 },
  "segments": [{
    "controls": [ { "x": 0, "y": 0.64 }, { "x": -0.3, "y": 1 } ],
    "end": { "x": -0.77, "y": 1, "heading": 1.5707963267948966 },
    "heading": "linear"
  }]
}
```

The previous end is the next start. Each of 1–8 segments has zero, one or two control points for a line, quadratic or cubic. Constant heading requires identical endpoint bearings. Linear uses Pedro's shortest angular interpolation over path completion. Labels permit 1–64 ASCII letters, digits, spaces, dots, underscores and hyphens. Use coordinates within ±4 m, signed bearings within ±π, and at least 1 mm separation between consecutive control polygon points and between endpoints. Validation covers structure and bounds, not obstacle clearance, curvature or dynamic feasibility. Imports never relocate the robot. A mismatched start is a real initial error.

The four presets are explicit clients of this contract. For a custom Node client, compile the trusted Autonomous, reset, call `configurePedro(plan, mode)` before INIT and consume `PedroBridge.plan()` in Java. Use `link.trace` for measurement and capture. Studio associates only the four supplied qualified class names with these presets. An arbitrary Java-generated path needs separate explicit export or instrumentation. TWIN does not infer paths from source or treat autonomous labels as evidence of Pedro use.

## Analysis

![Replay comparison with actual, estimated and planned motion, contacts and two configurations](pedro-comparison.png)

- **Plan** is yellow. **Actual** is the solved chassis center in cyan. **Estimate** is dashed pink. In ideal mode the latter two coincide. **Run B** is dashed green. The collision dots mark the robot center when contact begins, not the manifold point. View up to the first 128 such ticks. The metric counts all recorded starts.
- **Poses** shows reference bearings and the current measured and estimated headings. **Handles** shows the reference control polygon. **Error** draws the vector from the robot to the nearest point on the reference. It can be too short to see or zero. The inspector provides numerical values. The full paths remain visible during scrubbing. Only A has a moving cursor.
- **Duration** is the last Java-driven sample index divided by 120, including end hold. STOP, error, guard and normal return are different events. A callback that returns without another solved step adds no time. A captured prefix has only the elapsed duration of that prefix.
- **Endpoint** is Euclidean distance from the last actual center to the final target. **Heading** is the absolute wrapped bearing difference there. **Drift** compares the estimate with the actual center at the same tick. The cursor also reports signed localization yaw error. Distances use metres internally and display millimetres or metres as labeled.
- **Path error** is the minimum planar distance to any reference segment. Each straight is exact. Each Bézier is approximated using 64 equal-parameter chords. Report the root mean square and maximum of the distances over every Java sample including tick zero. This geometric metric does not assess timing, progress or ordering at crossings. A blocked straight can have almost zero lateral error.
- **Travel** sums consecutive actual displacements. **Peak** is maximum solved planar speed. **Yaw** is maximum absolute solved yaw rate. **Collisions** counts recorded contact starts between a solid robot collider or link and an external non-floor object. Multiple colliders and renewed contacts can give multiple starts. Kinematic mode has no physical contact detector.
- **Collected, launched and placed** use the transport counters when Java ended. **Supported** and **Provisional** show the competition engine's assessed and estimated totals at that tick. The provisional total already includes supported points. **Clip score** gives assessed points at the end of the whole recording, which may include subsequent practice. See the [coverage limits](COMPETITION.md).

The optional `auto` entry in Run v1 carries the plan, library, tuning, localizer and a dense sequence of actual/estimated poses, speed, absolute yaw rate, collision counts, inventory counters and competition totals. It starts at zero and ends with the Java interval, up to 3,601 samples. The 32 MiB recording ceiling remains. Replay checks finite values, counts, pose agreement at common ticks and ideal-localizer identity. It checks configuration categories against the recorded robot, hardware, solver, scene, practice mode, Java program and digest, runtime, tuning, localization and plan. Different document IDs can distinguish otherwise identical robots. Matching recorded settings cannot establish equality of unrecorded factors. Imported JSON is descriptive data without authenticity guarantees.

## Measured results

The [integration suite](../tests/auto.integration.ts) used JDK 21, Node 24.18.0, macOS arm64 and Rapier 0.21.0 with the starter, its illustrative Foresight gains and no props unless indicated. The controller uses a nominal 1.8 m/s wheel limit, 47% path speed and a 650 ms end constraint timeout. The [Studio screenshots](pedro-comparison.png) use stock sandbox props and therefore show different results. These are simulated measurements, not tolerances for a physical robot.

| Program / mode | Ticks | Time s | End mm | End ° | RMS mm | Travel m | Peak m/s | Peak rad/s | Drift mm | Hits |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Straight / ideal | 206 | 1.717 | 1.509 | 0 | 0 | 0.998 | 0.838 | 0 | 0 | 0 |
| Cubic / ideal | 258 | 2.150 | 9.645 | 1.167 | 15.753 | 1.406 | 0.840 | 0.950 | 0 | 0 |
| Cubic / encoders + IMU | 249 | 2.075 | 26.609 | 0.997 | 26.321 | 1.373 | 0.847 | 0.987 | 14.936 | 0 |
| Line, quadratic, line / ideal | 331 | 2.758 | 0.908 | 0.013 | 19.300 | 1.825 | 0.846 | 1.645 | 0 | 0 |
| Relay / ideal | 310 | 2.583 | 0.020 | 0 | 0 | 0.690 | 0.838 | 0 | 0 | 0 |
| Blocked straight / ideal | 960 | 8.000 | 574.983 | <0.001 | 0.018 | 0.426 | 0.837 | 0.338 | 0 | 1 |
| Blocked straight / encoders + IMU | 199 | 1.658 | 574.999 | <0.001 | 0.030 | 0.426 | 0.837 | 0.338 | 571.332 | 1 |

**Obstruction.** Fix the 180 mm cube at (0, 0.74) m. Its near face is at 0.65 m. With the 0.45 m chassis the expected center limit is 0.425 m. Both runs stopped there. Ideal localization kept requesting motion until the guard. The encoder estimate accumulated shaft rotation against the obstruction, so Pedro returned early. Neither robot reached the goal.

**Relay.** The trial used the BIOBUZZ 1.2.0 package, the Relay robot and its configured transport. Java collected one piece and triggered the feeder during hold. A physical launch occurred at tick 173. The piece entered the garden at tick 278. The total was 0 assessed and 4 estimated at Java return. Continuing the neutral match to settling yielded 4 supported points, including existing garden candidates. It would be incorrect to credit the entire score to the single shot.

**Repeatability.** Two fresh encoder/IMU curve workers returned on the same tick. The test requires absolute differences below 10⁻⁶ in travel, endpoint distance, heading error, cross-track RMS and drift in SI units. A separate kinematic test repeats a 48-tick prefix after STOP and reset with exact sample equality. No cross-platform reproducibility or wall-time throughput guarantee follows. Servo timing, wheel slip, inertia, friction, field geometry and sensor dynamics require physical calibration. The browser sends serialized exchanges, so wall-clock playback can be slower than 120 Hz. Replay neither recomputes the controller nor resumes a physics snapshot.

## Team compatibility

The reviewed Phoenix Force checkout pins `com.pedropathing:core:3.0.0-20260828.185437-17` and uses Ivy Pedro 1.1.1 and tuning 1.0.1. TWIN selected the public 3.0.1 release independently. No team dependency, source or calibration was changed. Link listed 23 candidates. Its controlled Java compile probes found two distinct dependency chains.

- A minimal forward-only autonomous reached shared helpers requiring FTC Pose2D, Pose3D and Position, voltage sensing, motor configuration types, Range and Limelight classes. The first missing APIs prevented execution.
- A generated autonomous depends on Zenith base types, AutoFromFile and Ivy behavior packages. Missing base types also leave inherited initialization and routine lifecycle calls unresolved. These are bounded javac diagnostics. Further blockers may follow once these dependencies resolve.
- The existing optional isolated gate program still compiles and runs. Its prior test expected the earlier 0.8 command. The current reviewed travel implies a normalized target of about 0.78169. The updated check also requires the same independent angular displacement threshold. The illustrative joint moved from 0.517 to 1.041 rad. The three checked source files matched byte for byte. This is evidence for the gate alone.

The team's internal planner and Zenith v4 exports contain inch poses, radian headings, lines and Béziers. Full files can include mechanism steps, unresolved start references, piecewise and tangent heading policies. They are not directly interchangeable with v1. A future offline exporter should require an explicit frame and surveyed landmarks, resolve segment starts, preserve units and reject or explicitly isolate unsupported actions. Confirm the team's angle zero and alliance rules against measured landmarks before converting. No private route, generated class or team build script is distributed here.

## Next integrations

**Road Runner.** Isolate one reviewed JVM release in a separate adapter with its own dependency and license checks. Supply an explicit simulation clock to action scheduling, represent its timed samples independently of spatial geometry and verify the body twist and wheel signs with cardinal fixtures. Feed the same measured localizer interface, retain ordinary Link command batches and repeat the blocked-drive and pause tests. A time-indexed reference can support schedule error separately from geometric cross-track error. First establish whether all timers are injectable.

**Phase 06 · TWIN Lab.** Start with named local experiments and immutable manifests. Pin source, robot, field, scenario, library, clock, solver and tuning. Keep guard, failure and completion outcomes separate. Use the fixed cube and paired localization trials as controls. Collect independent measured calibration and validation runs before interpreting simulated differences. Add repeat and sweep tools only after proving that one manifest reproduces one run.

## Verification record

The baseline before Phase 05C was 116 TypeScript tests in 15 files. These checks used macOS arm64, Node 24.18.0, pnpm 11.25.0, JDK 21 and Gradle 9.1.0. The routine table comes from parsed recordings, independently of UI formatting.

- `runtimes/java/gradlew -p runtimes/java clean build` compiled the published source, packaged the license and passed runtime assertions including the Pedro timer. An independent build in an empty directory using the cached inputs and `--offline` produced byte-identical JARs with SHA-256 `1f094b35d1f295fc9936521ab65218e81e663830b6695d7df8a96b8e5757c0d0`.
- `pnpm test` passed 124 tests in 17 files, including [coordinate and localizer cases](../packages/protocol/src/pedro.test.ts) and [trajectory and recording cases](../packages/core/src/trajectory.test.ts). `pnpm lint`, `pnpm build` including strict type checking, and `git diff --check` passed. Vite still reports chunks exceeding 500 kB.
- `node --expose-gc examples/physics.ts`, `node examples/field.ts`, `node examples/competition.ts` and `node examples/headless.ts` completed. The standard field run recorded first red-foot contact at tick 82. The separate scripted Relay regression reached tick 18,960 with 4 supported points.
- The [browser tests](../tests/auto.spec.ts) use a real companion and a local production preview. They exercise path round-trip, invalid imports, both localizers, rapid Step then Resume, exported recordings, comparison, layer toggles and the timed Relay launch. An early desktop pass exposed a dropped Resume when both actions arrived in the same pump interval. The regression now sends the actions together and verifies PAUSE, STEP and RESUME in the recording.
- `pnpm link:test` with the reviewed local `TWIN_TEAM_ROOT` passed all 25 cases, including the optional team gate check. Without that opt-in it runs 24. The independent CLI regression supplies an exported cubic to the straight preset on an ephemeral port and checks the resulting motion, drift and command termination. Both actual team autonomous probes remain compile-blocked as described above.
- Final `TWIN_LINK_E2E=1 pnpm e2e` passed all 58 Chromium cases across 1280 × 800 and 1440 × 900 in 8.8 minutes. Inspection included the orthographic preview, paired tracks with obstacle contacts and the launch event. Both resolutions passed the simultaneous Step and Resume regression. Rendering performance on this software WebGL test setup varies with host load.
