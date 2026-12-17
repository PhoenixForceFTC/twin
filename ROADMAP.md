# TWIN roadmap

Phase 00 established Studio and the fixed-step kinematic baseline.

## Phase 01 · Dynamics and instrumentation

Implemented configurable motor response, virtual hardware, IMU-relative driving, local v1 profiles, diagnostic layers, bounded telemetry with CSV and six deterministic runs. The ideal mode remains available in Core.

Next, compare matched straight, braking, strafe and rotation traces from a measured robot against the starter model. Record dimensions, gearing, sampling clocks, supply conditions and encoder signs. Separate calibration runs from validation runs and publish residuals. The current defaults are illustrative.

## Phase 02 · Robot Builder and GLB importing

Implemented a versioned robot definition, static GLB and embedded glTF importer, shared Build and Simulate viewport, transform editing, drivetrain mapping, validation, IndexedDB library and portable robot packages. Atlas is the original reference assembly.

Next, verify an authorized real FTC assembly against measured wheel centers, scale and axle directions. DAISY remains untested. Evaluate larger assemblies, texture budgets and worker-based decoding before widening import support. Native CAD conversion, Onshape integration and cloud libraries remain outside this release.

## Phase 03 · Physics, telemetry and replay

Implemented in three milestones.

- **03A** added the independent Rapier adapter, 120 Hz force-driven planar chassis, compound primitives, field props and contact diagnostics.
- **03B** added Build → Physics, fixed, revolute and prismatic joints, motor and servo control, range and touch sensors, and the mechanism bench.
- **03C** added bounded state recordings, timeline review, physics CSV channels, repeatability tests, a headless benchmark and a [calibration reference workflow](docs/CALIBRATION.md).

Next, collect independent DAISY traces, characterize solver error under varied mass ratios and impacts, and profile longer recording and world swap sessions on student hardware. CAD remains visual. Calibration, portable solver checkpoints and arbitrary CAD articulation remain open.

## Phase 04 · TWIN Link and FTC Java execution

Start with a local, versioned command and observation protocol. Enumerate supported hardware by stable ID, unique name, unit and capability. Define tick ownership, command deadlines, reset epochs and safe disconnect behavior before connecting a Java runtime. Keep Core authoritative for time. Compare a recorded drive and mechanism script through an in-process adapter and the bridge against identical tick schedules, including stale input and reconnect tests. Keep the first Java subset narrow and document unsupported SDK calls.

## Phase 05 · Competition environments

Create a field schema and licensed field packages. Validate dimensions, reference frames, game elements and season-specific rules with scenario tests.

## Phase 06 · TWIN Lab and community contributions

Make parameter sweeps and comparisons repeatable. Package datasets, examples, provenance and review criteria so teams can publish and reproduce experiments.
