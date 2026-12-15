# Architecture

## Two workspaces

- [Core](packages/core/src/index.ts) is strict TypeScript with no runtime dependencies. Its compiler uses only the ES2023 library. Both Studio and the [headless example](examples/headless.ts) consume the same implementation. Node 24 can execute the erasable TypeScript source directly.
- [Studio](apps/studio/src) owns browser time, keyboard events, Zustand, React, Three.js and all presentation assets. The source workspace export is sufficient for the current Vite and Node consumers. Publishing a library is future work.

```text
keyboard, controls, dimensions  →  studio.ts  →  Core Simulation
                                      ↑                │
                            fixed tick snapshots  ←────┤
                                      ↓                │
                         Zustand → panels, history     └→ sample() → Three scene
```

Only the simulation advances pose, wheel phase and time. The camera and selection are local view state. The scene reads an interpolated sample in a render callback. It never writes motion back into Core. The dashboard displays completed ticks, so a moving mesh may trail a readout by one simulation interval plus presentation scheduling.

## Frames and units

World origin is the field center on the floor. +X runs from blue toward red, +Y runs forward at spawn, and +Z is up. Heading starts at zero along +Y and increases counterclockwise viewed from above. Distances use metres, time uses seconds, and angles use unwrapped radians. The UI converts headings and yaw rates to degrees and displays heading modulo one revolution. Wheel rates remain in rad/s.

Three uses Y-up, so Studio maps world coordinates to `(x, z, -y)`. Rotation about Three +Y follows heading. Positive wheel spin is a negative rotation around local Three X. The robot reference point is the center of the rectangular footprint. Each wheel position is its rotated axle offset from that point. Its linear velocity includes the tangential component from turning. Wheel spin and robot yaw are distinct.

## Phase 01 · Drivetrain and virtual hardware

Core exposes a deterministic velocity-response model and an optional ideal baseline. Use `new Simulation()` for dynamics or `new Simulation(starter, 'ideal')` to skip motor lag for geometry tests. Both use the same saturated mixer, kinematics, integration and boundary constraint. Neither mode models rigid-body contact. Only the instantaneous response is preserved from Phase 00. Diagonal joystick normalization now occurs before rotation into the robot frame.

### Commands and coordinates

At each 1/120 s tick the pending body command or individual motor powers enter the same drivetrain. The input vector is dimensionless. The [driver adapter](apps/studio/src/driver.ts) maps each standard stick axis u through `sign(u) max(0, |u| − d) / (1 − d)`, with deadzone d. It adds keyboard axes, clamps each to ±1 and multiplies by sensitivity and an optional 0.30 slow factor. Core limits translation to the unit disk by dividing both axes by `max(1, hypot(f, l))`.

In field mode `(X,Y) = (−left, forward)` is relative to IMU zero. The [drive math](packages/core/src/drive.ts) uses the current IMU reading θ to transform that vector each tick.

```text
forward =  Y cos θ − X sin θ
left    = −X cos θ − Y sin θ
```

Robot mode bypasses this rotation. The ideal IMU accumulates yaw increments. Zeroing establishes a new field-drive reference without changing world pose. Translation scales by the configured linear command limit and yaw by the angular command limit. Body rates f, l and ω are now m/s, m/s and rad/s. The Inspector expresses strafe positive to the right. CSV uses positive left.

### Wheel commands

For X-pattern 45° rollers, wheel radius r and lever k = (track + wheelbase)/2, inverse kinematics gives requested wheel rates in rad/s.

```text
FL = (f − l − kω) / r       FR = (f + l + kω) / r
RL = (f + l − kω) / r       RR = (f − l + kω) / r
```

Let G be motor turns per wheel revolution and L = motorSpeed / G. Divide each requested rate by L, then divide all four powers by the same `max(1, max |power|)`. Each target wheel rate is normalized power × direction × L. Forward kinematics of these targets produces the commanded graph channels. These are achievable wheel targets before lag, wall clipping and acceleration limits. The mixer assumes positive wheel rotation drives forward. Reversing a configured motor reverses its physical response and encoder sign. It can cause unintended yaw.

[Virtual hardware](packages/core/src/hardware.ts) uses plain data and string identifiers. `setInput(drive, field)` selects the mixer. `setPowers([fl, fr, rl, rr])` and `setMotors([{name, power}])` select direct normalized powers, bypassing the joystick limits. Unspecified motors receive zero. Unknown or duplicate names fail. The last command source wins. Read `sim.hardware` for motor name, direction, zero-power policy, applied logical power, signed motor rad/s and fractional encoder ticks plus IMU heading in radians. This is an in-process TypeScript contract. No Java transport or SDK emulation is included.

### Response and integration

Each wheel has a first-order speed target with an independent rate limit. With speed v, target u and time constant τ, the unconstrained increment is the exact constant-target exponential update. Limit its magnitude by a rim acceleration budget.

```text
δ = (u − v) (1 − exp(−Δt / τ))
B = a Δt / r
v_next = v + clamp(δ, −B, B)
phase_next = phase + v_next Δt
encoder_ticks = phase_next G ticksPerMotorRevolution / (2π)
```

Use the acceleration limit for increasing magnitude and deceleration for decreasing magnitude or reversal. If reversal could cross zero within the tick, braking to zero takes `t₀ = |v| r / decel` under the limit. The budget becomes `|v| + (Δt − t₀) accel / r`. This avoids an artificial stationary remainder. Brake uses the normal response time. Coast uses the longer coast time constant for exactly zero power. Both respect the deceleration limit. Snap to rest below 0.00001 rad/s at zero power. Positive phases drive forward and never wrap.

Use simulated wheel rates to compute actual chassis motion.

```text
f = r ( FL + FR + RL + RR) / 4
l = r (−FL + FR + RL − RR) / 4
ω = r (−FL + FR − RL + RR) / (4k)
θmid = heading + ω Δt / 2
vx = −l cos θmid − f sin θmid
vy =  f cos θmid − l sin θmid
```

Use end-of-tick velocities for translation and yaw, with midpoint orientation for the translation transform. Commanded world velocity uses the tick's starting orientation. The angular and linear command limits govern the driver request. They are not a second clamp on transient, direct-power or miswired motion.

### Bounds and assumptions

The 3.6576 m square field has six tiles per side and 0.15 m nominal walls. Markings and meshes are illustrative. Clamp the center on each axis after integration, resizing and render interpolation. The projected half-width is `(|cos θ| width + |sin θ| length) / 2`. Swap width and length for half-depth. A wall can shift the center inward as the robot rotates. Actual velocity is constrained displacement divided by Δt. Wheels and encoders can continue moving at a wall.

The [v1 schema](packages/core/src/config.ts) defines editable ranges and cross-checks for wheel fit, envelope, unique IDs, ratios and response times. The starter is illustrative. Track and wheelbase are center-to-center distances. Width and length are the outer constraint envelope. Wheel width is fixed at 64 mm. The frame fits between the wheel tracks. Height is visual and mass is metadata. No motor torque, electrical load, drag forces, calibrated friction, roller contacts, weight transfer, sensor drift or collisions between bodies are simulated. A future Rapier adapter can replace the motion integration stage while retaining device commands and sampled observations.

## Time, input and reproducibility

- Time is integer tick / 120. Call `setInput` before each manual `step()`. It advances one tick, pauses, clears pending input and discards the fractional remainder. The returned state records what was applied during that tick. Headless playback holds a command until replaced or paused. For reproducibility use the same tick-indexed inputs, initial profile, runtime and version.
- `start()` enables `advance(elapsedSeconds, onTick)`. Accumulate seconds × playback speed × 120, run whole ticks and retain the fraction. Each call accepts 0–60 seconds. The observer runs after every tick. It may issue the next command or pause, stopping even a multi-tick batch. Speed changes only affect how much wall time is consumed.
- [Studio](apps/studio/src/studio.ts) settles monotonic time independently of rendering and caps catch-up at 250 ms per interval. Additional delay is dropped to prevent runaway catch-up. Pausing, window blur and manual controller disconnection disarm inputs. A paused snapshot and its motor powers describe the last completed tick. Resume needs new manual input. Center the gamepad to rearm. A scripted run resumes from its next segment tick. Playback reset clears pending commands, motion, IMU, encoders, metrics and history. It retains profile, view, drive preferences and speed.
- Applying or loading a v1 profile resets the run atomically. Quick dimensions in Studio also reset. A smaller envelope reduces track or wheelbase as needed. The independent Core `resize()` utility instead constrains the current pose in place for boundary tests.
- [Scenarios](packages/core/src/scenarios.ts) are arrays of tick counts and body commands. They start from reset with manual input disabled. Outcomes integrate actual speed × Δt for path length, measure displacement from the origin, track peak translational speed and report unwrapped heading. They run open-loop. The square is a characterization of four strafing/forward legs with stops, without pose correction.

## Recording and presentation

The [recorder](packages/core/src/recording.ts) stores numeric, typed samples in a circular buffer. Studio records every sixth completed tick (20 Hz) for 1,200 rows (60 simulated seconds). One row contains time, pose, IMU, normalized body commands, world target and actual velocities, logical powers, wheel rates and signed motor ticks. CSV exports oldest first with units in headers. Clearing history drops samples and trail while retaining the run's full metrics. No samples are inserted at rest while paused. The graph shows 2–60 seconds of history and live numeric values from completed ticks. A run shorter than six ticks has no CSV rows yet.

Studio publishes snapshots at about 30 Hz and reads interpolated wheel angles and pose on demand. The scene shares static geometry and wheel assemblies. Trail rendering skips repeated coordinates and equivalent polylines. The diagnostic arrows show velocity × 0.4 seconds or signed fractions of the wheel speed limit. The renderer never originates telemetry.

## Extension points

Keep schemas in their owning modules until independent consumers require versioned contracts. Planned boundaries include a field schema, a physics adapter, shared UI, a protocol for TWIN Link, a local Java runtime and TWIN Lab for repeatable runs. Introduce each with its first working consumer and tests. See the [roadmap](ROADMAP.md).

## Phase 02 · Robot definitions

[RobotDefinition v2](packages/core/src/definition.ts) is JSON in Core. Its ID identifies a library entry. Its config is the complete v1 profile. Migration validates a v1 profile, assigns a new project ID, creates four identity motor bindings and uses the procedural model. The collision discriminator currently accepts only the v1 footprint.

- An optional asset records a SHA-256 digest of the original bytes, filename, provenance, license and an ordered node table. Each parent precedes its children. IDs are traversal ordinals scoped to this exact asset and loader hierarchy. Display aliases, visibility, transform edits and role assignments use these IDs. Renaming preserves references. Replacement clears the visual bindings. A changed hierarchy fails verification on restore.
- Chassis and wheel roles are stable. Each driven wheel references a distinct DC motor slot, its robot-local pivot in metres or a derived symmetric center, and a nonzero rotation axis. The motor mount is the driven axle. The four motors share the v1 encoder resolution and reduction. Assigning a motor already in use swaps slots. Hardware names are independent of assembly labels. The IMU name is reserved.
- Attachments have persistent IDs, type, hardware name, optional model text and a robot-local position. Servo, sensor and mechanism declarations have no actuator or measurement behavior. A future TWIN Link adapter can resolve FTC hardwareMap names by type against these records, bind commands to IDs and expose only implemented devices. No bridge or FTC runtime runs today.
- `simulationConfig` validates and projects motor slots into FL, FR, RL, RR order. Core accepts that ordinary v1 profile. The existing profile editor works in wheel order. Studio inverts the assignment when returning to Build and validates cross-device names before applying an edited profile. Geometry never supplies physical parameters automatically.

### Draft and render ownership

[Builder state](apps/studio/src/builder.ts) retains the active project and an isolated editable definition. Build pauses the clock, clears commands, excludes driving input and displays the robot at the origin. The draft shares a read-only loaded asset with its active counterpart until replaced. History retains up to 50 previous documents with structural sharing. Switching source clears history. Closing drops the draft. Applying checks schema, asset identity and visible geometry before configuring and resetting the simulation. Warnings about dimensions and wheel centers are advisory. Library saves are independent of activation.

[Spatial editing](apps/studio/src/spatial.ts) uses column vectors. A glTF point already uses the renderer's Y-up convention. Map a TWIN vector through B(x,y,z) = (x,z,−y). Convert an intrinsic XYZ Euler rotation in radians by conjugation with B. The inspector displays degrees. The alignment matrix is translation × rotation × uniform scale, with default scale 1. No unit or axis correction is baked into the source.

For each node, multiply its parent's edited robot-space matrix by its original bind matrix. At the top level use alignment as the parent. Rotate and scale around the transformed node origin, then apply its translation offset in robot axes. Gizmos can follow local axes or world axes. A proxy previews the change and commits one edit on release. The renderer converts the result back to a parent-relative matrix. This preserves affine transforms under nonuniform parent scaling. Visible bounds are unions of transformed mesh bounding boxes. They can overestimate rotated or irregular parts. Grounding subtracts the horizontal bounds center and lowest vertical point. Hidden ancestors hide their entire subtree.

For a wheel bind W, parent matrix P, pivot p and normalized axis u, the animated local matrix in renderer coordinates is

```text
inverse(P) × translate(p) × rotate(u, −wheelPhase) × translate(−p) × W
```

Multiple disjoint nodes can spin about the same axle. Descendants inherit that rotation. Nested wheel assignments are rejected. Unassigned geometry follows the chassis. The shared outer group applies interpolated world position and heading exactly once. The fallback wheel uses the same phase. Changing a visual pivot does not change the kinematics. Review mismatches above 5 mm for centers or floor contact and above 10 mm for overall size.

### Import and persistence

[Import](apps/studio/src/asset.ts) preflights scene structure, accessor lengths, recursion, draw and geometry budgets before GLTFLoader. Embedded glTF is repacked into memory. The decoder receives a sanitized GLB with no extension payloads and a loading manager that denies URL resolution. The original file is retained separately. Materials and geometry are shared by preview clones. The owner disposes them once obsolete. Cancellation invalidates the request generation and disposes late results. Limits and unsupported features are listed in [README](README.md#import-limits).

[Library](apps/studio/src/library.ts) uses one IndexedDB transaction for documents, original asset bytes and compact summary rows, keyed by project ID. Each saved copy owns its own bytes, so deleting one cannot break another. Saving a procedural definition clears any previous binary for that ID. Quota failures are reported. Browser storage is origin-local and subject to eviction.

A .twin file contains eight ASCII bytes `TWINROB2`, a little-endian uint32 UTF-8 JSON byte length, the v2 document (maximum 2 MiB), then the original asset if referenced (maximum 48 MiB). The format has no compression, executable content, path extraction or archive expansion. Import assigns a fresh project ID, reparses and hashes the asset, and compares its node table before replacing a draft. The digest verifies consistency, not authorship.

### Verification and performance

The [fixture tests](apps/studio/src/fixtures.test.ts) compare every state field after every tick of all six scripts using Atlas and a procedural robot with the same profile. They also exercise rotated, scaled and nested transforms, pivot spin, deterministic identifiers and package integrity. The [browser tests](tests/builder.spec.ts) cover editing, library CRUD, isolated transfer, driving and repeated resource release.

On the Phase 02 development run, Atlas contained 13 nodes and 15,916 triangles in 908,668 bytes. Chromium with SwiftShader issued roughly 51 WebGL clears per second at 1280 × 800 and 38 at 1440 × 900 over two seconds of continuous turning after warmup. Clears are a render-work proxy. They do not measure display refresh or the 120 Hz simulation clock. The createBuffer minus deleteBuffer count returned to 47 after each of four load, save, delete and new cycles at each size. All three stores were empty after deletion. This checks one class of leak on a small fixture. It does not establish heap stability, physical GPU throughput or performance near import limits.
