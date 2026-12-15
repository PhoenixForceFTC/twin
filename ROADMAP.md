# TWIN roadmap

Phase 00 established Studio and the fixed-step kinematic baseline.

## Phase 01 · Dynamics and instrumentation

Implemented configurable motor response, virtual hardware, IMU-relative driving, local v1 profiles, diagnostic layers, bounded telemetry with CSV and six deterministic runs. The ideal mode remains available in Core.

Next, compare matched straight, braking, strafe and rotation traces from a measured robot against the starter model. Record dimensions, gearing, sampling clocks, supply conditions and encoder signs. Separate calibration runs from validation runs and publish residuals. The current defaults are illustrative.

## Phase 02 · Robot Builder and GLB importing

Implemented a versioned robot definition, static GLB and embedded glTF importer, shared Build and Simulate viewport, transform editing, drivetrain mapping, validation, IndexedDB library and portable robot packages. Atlas is the original reference assembly.

Next, verify an authorized real FTC assembly against measured wheel centers, scale and axle directions. DAISY remains untested. Evaluate larger assemblies, texture budgets and worker-based decoding before widening import support. Native CAD conversion, Onshape integration and cloud libraries remain outside this release.

## Phase 03 · Physics, telemetry and replay

Introduce a headless Rapier WASM adapter for rigid bodies and contact. Compare against the kinematic baseline. Extend the bounded recorder to persist configuration, tick-indexed commands and telemetry with enough information to reproduce a run and quantify divergence.

## Phase 04 · TWIN Link and FTC Java execution

Define a local protocol, virtual hardware clock and a Java runtime bridge. Start with a small documented hardware subset and verify the same drive program against known input traces.

## Phase 05 · Competition environments

Create a field schema and licensed field packages. Validate dimensions, reference frames, game elements and season-specific rules with scenario tests.

## Phase 06 · TWIN Lab and community contributions

Make parameter sweeps and comparisons repeatable. Package datasets, examples, provenance and review criteria so teams can publish and reproduce experiments.
