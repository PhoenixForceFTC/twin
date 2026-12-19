# TWIN roadmap

Phase 00 established Studio and the fixed-step kinematic baseline.

## Phase 01 · Dynamics and instrumentation

Implemented configurable motor response, virtual hardware, IMU-relative driving, local v1 profiles, diagnostic layers, bounded telemetry with CSV and six deterministic runs. The ideal mode remains available in Core.

Next, compare matched straight, braking, strafe and rotation traces from a measured robot against the starter model. Record dimensions, gearing, sampling clocks, supply conditions and encoder signs. Separate calibration runs from validation runs and publish residuals. The current defaults are illustrative.

## Phase 02 · Robot Builder and CAD importing

Implemented a versioned robot definition, static STEP, GLB and embedded glTF importer, shared Build and Simulate viewport, transform editing, drivetrain mapping, validation, IndexedDB library and portable robot packages. Atlas is the original reference assembly.

Next, verify an authorized real FTC assembly against measured wheel centers, scale and axle directions. DAISY remains untested. Evaluate larger STEP assemblies and texture budgets before widening import support. Additional native CAD formats, Onshape integration and cloud libraries remain outside this release.

## Phase 03 · Physics, telemetry and replay

Implemented in three milestones.

- **03A** added the independent Rapier adapter, 120 Hz force-driven planar chassis, compound primitives, field props and contact diagnostics.
- **03B** added Build → Physics, fixed, revolute and prismatic joints, motor and servo control, range and touch sensors, and the mechanism bench.
- **03C** added bounded state recordings, timeline review, physics CSV channels, repeatability tests, a headless benchmark and a [calibration reference workflow](docs/CALIBRATION.md).

Next, collect independent DAISY traces, characterize solver error under varied mass ratios and impacts, and profile longer recording and world swap sessions on student hardware. CAD parts can follow joint bodies visually; their collision still uses the joint's primitive volume. Calibration, portable solver checkpoints and CAD-derived joint geometry remain open.

## Phase 04 · TWIN Link and FTC Java execution

### 04A · Verified runtime proof of concept

Implemented the [local JDK 21 supervisor](runtimes/java), [protocol v1](docs/LINK_PROTOCOL.md), iterative FTC source subset, named drivetrain motors, batched encoder feedback and telemetry. [Drive.java](examples/java/Drive.java) runs through Core in Node and Studio. Integration coverage compares actual Rapier states against direct motor commands and exercises watchdogs, disconnects, restart and failed callbacks. See [scope and limitations](docs/LINK.md).

### 04B · Verified FTC compatibility and project integration

The [project client](packages/protocol/src/project.ts) discovers, compiles and runs selected trusted Java sources with protocol 2. Iterative and cooperative linear OpModes use Core measurements, a simulation clock, two gamepads and typed telemetry. [Five examples](examples/ftc) and an optional Phoenix Force gate check exercise the [documented subset](docs/LINK_PROJECTS.md). The existing Studio demo remains on v1.

### 04C · Studio integration

[Link in Simulate](docs/LINK_STUDIO.md) supports local source authorization, compilation, persistent hardware names, dual controller input, lifecycle controls, the diagnostic console and Java state recordings. Playwright launches the real supervisor. Full-speed guarantees, full SDK parity and physical calibration remain open.

## Phase 05 · Competition environments

### 05A · Competition environments

Implemented [field and scenario v1](docs/ENVIRONMENTS.md), the unofficial BIOBUZZ reference, practice layouts, local JSON import, preview, pose and contact checks, field diagnostics, reset and recording support. Static HIVES support clearance trials. FLOWERS are physical cages whose POLLEN can be descored from the bottom window. Other retained pieces and reserves show initial placement only.

### 05B · Competition practice

Implemented [piece handling and single-robot practice](docs/COMPETITION.md) for BIOBUZZ 1.2.0 and Game Details TU14. Relay and RelayAuto exercise virtual gates, physical release and GARDEN assessment. The supported subset includes LEAVE and AUTO and TELEOP PARK for the chassis envelope. Timed replay retains period and competition events.

### 05C · Autonomous

Implemented [Pedro Core 3.0.1 through Link](docs/AUTONOMOUS.md), v1 trajectory interchange, ideal and encoder/IMU localization, physical path overlays and two-run analysis. Verified the four original Java routines, including Relay, against virtual hardware. The Phoenix Force snapshot, Ivy, Zenith, Pinpoint and full team autonomous stack remain unverified or unsupported.

### 05.5b · FIDELITY F1 — MATTER

Implemented and numerically verified the [physical reference and calibration suite](docs/fidelity/MATTER.md) for BIOBUZZ 1.3.0. All four HIVE ends reproduced the necessary and preferred FIRST outcomes under the documented nominal inputs. F2 — FORM can use the versioned field, collision geometry and clock. Physical validation remains open for F5.

### 05.5c · FIDELITY F2 — FORM

Implemented [DAISY reconstruction and geometry checks](docs/fidelity/FORM.md) for the exact private F0 export. The derived package keeps the battery, corrects rear clearance, separates solids and joint frames, and supports inspection in Studio. F3 — ACTUATE can use the bind references. Cable routing, compliant contacts, stow, actual launch geometry and physical mass calibration remain open.

### 05.5d · FIDELITY F3 — ACTUATE

[DAISY mechanism simulation](docs/fidelity/ACTUATE.md) adds powered pickup, guided transfer, wheel energy exchange, physical extraction and mechanism feedback. F4 SYNC owns the Java device and timing bridge. F5 needs measured geometry, optical, current, feed and flight traces.

### Later work

Validate against a physical field before extending moving structures, piece manipulation or match rules. Verify HIVE tipping, FLOWER entry and ownership independently. Benchmark JVM callback latency on student hardware and collect independent physical traces before expanding controller support. Prototype Road Runner with a separate pinned desktop worker, explicit time, its own frame adapter and the same physical regression cases. Keep external dependencies explicit and preserve state-only replay.

## Phase 06 · TWIN Lab and community contributions

Start with a local experiment manifest that pins the robot, scenario, source and library digests, solver, clock, localization, command limits and initial state. Establish repeatability and classify interrupted runs before comparing parameter sweeps. Package datasets, examples, provenance and review criteria so teams can publish and reproduce experiments.
