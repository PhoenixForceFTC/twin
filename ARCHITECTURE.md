# Architecture

## Package boundaries

- [Core](packages/core/src/index.ts) is strict TypeScript with no runtime dependencies. Its compiler uses only the ES2023 library. Both Studio and the [headless example](examples/headless.ts) consume the same implementation. Node 24 can execute the erasable TypeScript source directly.
- [Physics](packages/physics/src/index.ts) implements the [Core backend interface](packages/core/src/physics.ts) with Rapier 3D WASM. Only this adapter knows engine handles. Core accepts a backend instance and has no import of the engine.
- [Studio](apps/studio/src) owns browser time, keyboard events, Zustand, React, Three.js and all presentation assets. The source workspace export is sufficient for the current Vite and Node consumers. Publishing a library is future work.

```text
keyboard, controls, dimensions  →  studio.ts  →  Core Simulation
                                      ↑                │
                            fixed tick snapshots  ←────┤
                                      ↓                │
                         Zustand → panels, history     └→ sample() → Three scene
```

Core advances wheel phase and time. For each tick it either integrates a kinematic pose or accepts a solved pose from Physics. The camera and selection are local view state. The scene reads an interpolated sample in a render callback. It never writes motion back into Core. The dashboard displays completed ticks, so a moving mesh may trail a readout by one simulation interval plus presentation scheduling.

## Frames and units

World origin is the field center on the floor. +X runs from blue toward red, +Y runs forward at spawn, and +Z is up. Heading starts at zero along +Y and increases counterclockwise viewed from above. Distances use metres, time uses seconds, and angles use unwrapped radians. The UI converts headings and yaw rates to degrees and displays heading modulo one revolution. Wheel rates remain in rad/s.

Three uses Y-up, so Studio maps world coordinates to `(x, z, -y)`. Rotation about Three +Y follows heading. Positive wheel spin is a negative rotation around local Three X. The robot reference point is the center of the rectangular footprint. Each wheel position is its rotated axle offset from that point. Its linear velocity includes the tangential component from turning. Wheel spin and robot yaw are distinct.

## Phase 01 · Drivetrain and virtual hardware

Core exposes a deterministic velocity-response model and an optional ideal baseline. Use `new Simulation()` for Kinematic mode or `new Simulation(starter, 'ideal')` to skip motor lag for geometry tests. Both use the same saturated mixer, kinematics, integration and boundary constraint. Neither mode models rigid-body contact. Only the instantaneous response is preserved from Phase 00. Diagonal joystick normalization now occurs before rotation into the robot frame.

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

Use simulated wheel rates to compute the free-space chassis target. The following integration applies to Kinematic mode.

```text
f = r ( FL + FR + RL + RR) / 4
l = r (−FL + FR + RL − RR) / 4
ω = r (−FL + FR − RL + RR) / (4k)
θmid = heading + ω Δt / 2
vx = −l cos θmid − f sin θmid
vy =  f cos θmid − l sin θmid
```

Use end-of-tick velocities for translation and yaw, with midpoint orientation for the translation transform. Commanded world velocity uses the tick's starting orientation. The angular and linear command limits govern the driver request. They are not a second clamp on transient, direct-power or miswired motion.

### Kinematic bounds and assumptions

The 3.6576 m square field has six tiles per side and 0.15 m nominal walls. Markings and meshes are illustrative. Clamp the center on each axis after integration, resizing and render interpolation. The projected half-width is `(|cos θ| width + |sin θ| length) / 2`. Swap width and length for half-depth. A wall can shift the center inward as the robot rotates. Actual velocity is constrained displacement divided by Δt. Wheels and encoders can continue moving at a wall.

The [v1 schema](packages/core/src/config.ts) defines editable ranges and cross-checks for wheel fit, envelope, unique IDs, ratios and response times. The starter is illustrative. Track and wheelbase are center-to-center distances. Width and length are the outer constraint envelope. Wheel width is fixed at 64 mm. The frame fits between the wheel tracks. Kinematic mode uses the height for display and ignores mass. Dynamic mode uses these properties for inertia and contact geometry. Neither models electrical load, detailed roller contact, weight transfer or sensor drift.

## Time, input and reproducibility

- Time is integer tick / 120. Call `setInput` before each manual `step()`. It advances one tick, pauses, clears pending input and discards the fractional remainder. The returned state records what was applied during that tick. Headless playback holds a command until replaced or paused. For reproducibility use the same tick-indexed inputs, initial profile, runtime and version.
- `start()` enables `advance(elapsedSeconds, onTick)`. Accumulate seconds × playback speed × 120, run whole ticks and retain the fraction. Each call accepts 0–60 seconds. The observer runs after every tick. It may issue the next command or pause, stopping even a multi-tick batch. Speed changes only affect how much wall time is consumed.
- [Studio](apps/studio/src/studio.ts) settles monotonic time independently of rendering and caps catch-up at 250 ms per interval. Additional delay is dropped to prevent runaway catch-up. Pausing, window blur and manual controller disconnection disarm inputs. A paused snapshot and its motor powers describe the last completed tick. Resume needs new manual input. Center the gamepad to rearm. A scripted run resumes from its next segment tick. Playback reset clears pending commands, motion, IMU, encoders, metrics and history. It retains profile, view, drive preferences and speed.
- Applying or loading a v1 profile resets the run atomically. Quick dimensions in Studio also reset. A smaller envelope reduces track or wheelbase as needed. Core `resize()` constrains the current kinematic pose in place for boundary tests. It rebuilds an active Dynamic world.
- [Scenarios](packages/core/src/scenarios.ts) are arrays of tick counts and body commands. They start from reset with manual input disabled. Outcomes integrate actual speed × Δt for path length, measure displacement from the origin, track peak translational speed and report unwrapped heading. They run open-loop. The square is a characterization of four strafing/forward legs with stops, without pose correction.

## Recording and presentation

The [recorder](packages/core/src/recording.ts) stores numeric, typed samples in a circular buffer. Studio records every sixth completed tick (20 Hz) for 1,200 rows (60 simulated seconds). One row contains time, pose, IMU, normalized body commands, world target and actual velocities, logical powers, wheel rates and signed motor ticks. CSV exports oldest first with units in headers. Clearing history drops samples and trail while retaining the run's full metrics. No samples are inserted at rest while paused. The graph shows 2–60 seconds of history and live numeric values from completed ticks. A run shorter than six ticks has no CSV rows yet.

Studio publishes snapshots at about 30 Hz and reads interpolated wheel angles and pose on demand. The scene shares static geometry and wheel assemblies. Trail rendering skips repeated coordinates and equivalent polylines. The diagnostic arrows show velocity × 0.4 seconds or signed fractions of the wheel speed limit. The renderer never originates telemetry.

## Extension points

Keep schemas in their owning modules until independent consumers require versioned contracts. Planned boundaries include a standalone field schema, shared UI, a protocol for TWIN Link, a local Java runtime and TWIN Lab for repeatable runs. Introduce each with its first working consumer and tests. See the [roadmap](ROADMAP.md).

## Phase 02 · Robot definitions

[RobotDefinition v2](packages/core/src/definition.ts) is JSON in Core. Its ID identifies a library entry. Its config is the complete v1 profile. Migration validates a v1 profile, assigns a new project ID, creates four identity motor bindings and uses the procedural model. The legacy collision discriminator stays `footprint` for v1 compatibility. An optional `physics` block with its own version supplies independent Dynamic shapes. Optional calibration data records the source of reference values.

- An optional asset records a SHA-256 digest of the original bytes, filename, provenance, license and an ordered node table. Each parent precedes its children. IDs are traversal ordinals scoped to this exact asset and loader hierarchy. Display aliases, visibility, transform edits and role assignments use these IDs. Renaming preserves references. Replacement clears the visual bindings. A changed hierarchy fails verification on restore.
- Chassis and wheel roles are stable. Each driven wheel references a distinct DC motor slot, its robot-local pivot in metres or a derived symmetric center, and a nonzero rotation axis. The motor mount is the driven axle. The four motors share the v1 encoder resolution and reduction. Assigning a motor already in use swaps slots. Hardware names are independent of assembly labels. The IMU name is reserved.
- Attachments have persistent IDs, type, hardware name, optional model text and a robot-local position. These Phase 02 attachment records remain descriptive. Working actuators and sensors have explicit link and probe records in Physics. A future TWIN Link adapter can resolve FTC hardwareMap names by type against these records, bind commands to IDs and expose only implemented devices. No bridge or FTC runtime runs today.
- `simulationConfig` validates and projects motor slots into FL, FR, RL, RR order. Core accepts that ordinary v1 profile. The existing profile editor works in wheel order. Studio inverts the assignment when returning to Build and validates cross-device names before applying an edited profile. A new Dynamic layout suggests one editable envelope box from the configured dimensions. CAD never supplies mass, grip, joints or additional colliders automatically.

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

## Phase 03 · Physical simulation

### 03A · Solver ownership and clock

The Phase 02 audit found a suitable fixed tick, separate renderer, wheel response, recording history and a validated profile. Its rectangle clamp could only resolve the field edge. Mounts described intended hardware, mass had no effect and sampled CSV could miss short contacts. Preserve those data contracts and the original six scripts. Replace only the final motion solve for Dynamic mode.

```ts
import { Simulation, defaults, starter } from '@twin/core'
import { initialize, RapierBackend } from '@twin/physics'

await initialize()
const sim = new Simulation(starter, new RapierBackend(defaults(starter)))
try {
  sim.setInput({ forward: 1, left: 0, turn: 0 })
  sim.start()
  sim.advance(2)
  console.log(sim.state.pose, sim.hardware)
} finally {
  sim.dispose()
}
```

`new Simulation()` selects Kinematic. The old constructor label `'dynamic'` meant wheel response alone. That behavior now has the explicit name `'kinematic'`. Supply an initialized backend to enable physics, or use `sim.configure(profile, backend)` to switch. Passing `null` returns to Kinematic. Old v1 profiles, v2 robots and scenario inputs still load. For a mapped definition use `simulationConfig(doc)` to order motors.

Studio loads the pinned `@dimforge/rapier3d-compat` 0.21.0 module only for Dynamic. A shared initialization promise prevents overlapping starts. The adapter copies a validated spec, constructs a replacement scene and reads its initial state before releasing the previous queue and world. Invalid input or failed initialization leaves the prior model paused. Each world owns the only engine handle maps. Reset reconstructs objects, joints and probes, drops pending transitions, restores targets and clears Core command overrides. Disposal is idempotent. A renderer-owned world would break Node execution and give rendering a second clock.

Each tick runs in this order.

1. Studio settles the preceding input interval and supplies held keyboard/gamepad or script commands. Core transforms field input and mixes wheel targets. A scheduled command in the tick callback takes effect on the next tick.
2. Update wheel response, shaft phase and encoders. Derive the free-space velocity demand. Prepare servo and DC targets.
3. Apply forces and torques, then call `world.step(queue)` once. Core skips kinematic integration and field clipping. Internal solver iterations and CCD subdivisions do not advance Core's counter.
4. Read body transforms, velocities, joint states, contacts, collision transitions and sensor measurements. Accumulate unwrapped IMU heading from solved yaw. Emit the completed tick to metrics, optional clip capture and CSV sampling.
5. Publish the dashboard at about 30 Hz. Rendering uses the fractional tick for position and wheel interpolation, unwrapped yaw and quaternion slerp. Diagnostics show completed solver observations. No render callback advances time.

At 120 Hz a 1.8 m/s command spans 15 mm per tick. The 45 ms yaw controller time constant spans 5.4 ticks. A 5 m/s stress case spans 41.7 mm and can cross a 10 mm obstacle in one step. This motivates predictive contact and CCD in addition to the fixed interval. Rapier uses eight solver iterations, up to four CCD substeps, CCD for moving bodies and 50 mm soft prediction on the chassis. The 250 ms browser delay cap still applies. Input devices may update more slowly than the actuator loop. CSV at 20 Hz keeps trend history compact. Use 120 Hz clip states for single-tick analysis. A future Link controller can have its own scheduled period in ticks.

### Force model

The [backend](packages/physics/src/index.ts) works in the same right-handed Z-up frame as Core. Gravity is (0, 0, −9.81) m/s². The dynamic chassis can translate in XY and rotate about Z. Vertical support is implicit and gravity is disabled on that body. Its origin is the center of the footprint at floor level. The center of mass is configurable. Principal moments about that center approximate a uniform envelope with the same dimensions. For width w, length l, mass m, lagged wheel demand transformed to world coordinates vᵈ and yaw demand ωᵈ,

```text
Iz = m (w² + l²) / 12
F  = limit_norm(m (vᵈ − v) / 0.055 s, min(Fmax, μ m g))
τz = clamp(Iz (ωᵈ − ω) / 0.045 s, −τmax, τmax)
```

Here v is the velocity at the chassis origin, including any offset from the mass center. Apply F at the center of mass and τz about Z. Clear accumulated drive forces and torques before each application. Rapier solves damping, joint reactions and contact impulses. Read the resulting pose, origin velocity and angular rate directly. Body inspector velocities are center-of-mass velocities. Unwrap quaternion yaw differences in (−π, π]. The illustrative starter uses 12 kg, 96 N, 12 N·m, grip 0.85, and linear and angular damping of 0.18 and 0.30 per second.

The command graph shows wheel targets before motor lag. The drive force follows lagged wheels. Encoders can turn against a stationary wall. Drive force is the applied control effort, never an estimate of impact force. Grip bounds tangential drive and is independent of collider friction. Targets can remain unattainable under damping or load. No individual roller traction, tipping, wheel load transfer, suspension, battery, back EMF, current draw or motor heating is modeled.

### Physical geometry

The optional [physics v1 block](packages/core/src/physics.ts) in RobotDefinition v2 contains chassis parameters, up to 32 robot volumes, 32 field objects, 12 joint bodies and 12 probes. IDs are local to a definition. Hardware names are checked with the v1 motors, IMU and attachment names. The .twin container and library retain this data through ordinary save, duplicate and export. The same draft undo history covers physical edits.

Each volume has a parent, local center, intrinsic XYZ rotation in radians, material and full dimensions in metres. Field objects use world coordinates. Boxes use XYZ lengths. Spheres use X diameter. Cylinders and capsules use X diameter and full Z height including caps. A quarter turn about X aligns Rapier's Y-axis primitives with local Z before user rotation. A compound consists of several volumes sharing one body. Editable primitives cover the supplied examples without the cost and ambiguity of CAD triangle colliders or computed convex hulls.

- Chassis mass and inertia are assigned once as body properties. Extra volumes and triggers have zero density. Each movable prop and link has one base collider with explicit mass and shape-derived inertia. Fixed field objects have zero simulated mass. Link masses are additional to chassis mass.
- Robot parts share a collision group that excludes all robot parts. Extra volumes can contact field walls and fixed obstacles, movable objects, or both. Only link base shapes and free props require floor response. Sensor volumes report overlap without applying impulses. Walls are 0.15 m high. Free objects can leave the field over the walls. Props include illustrative linear and angular damping of 0.28 and 1.6 per second.
- Validate before save, restore and apply. Check dimensions, rotated object bounds, a field-enabled chassis solid at wall height, parent order, IDs, axes, effort, mass and travel. This cannot establish a feasible assembly in every pose. Inspect initial overlaps, long chains, extreme masses and thin features in the preview. Reset after changing the model. The visible mesh can extend beyond a deliberately smaller physical volume.

The editor and overlays share the same definitions. Body bounds enclose non-trigger shapes in the body frame. Wireframes show the individual volumes. The center dot represents the chassis mass center. Active counts exclude fixed and sleeping bodies. Up to 32 solver contact points and 64 start/end transitions are retained per tick. The live log holds 32 transitions. Solver points may include predictive contacts.

### 03B · Joints and virtual hardware

[Link definitions](packages/core/src/mechanics.ts) form an ordered tree. Each link ID identifies its child rigid body and connecting impulse joint. Parent and child anchors are local, the axis is normalized in the parent frame and the zero-configuration frames agree. Fixed links constrain both anchors and orientation. A hinge rotates about the axis. A slide offsets the child along it. Compute initial transforms recursively before creating constraints. Imported mesh groups continue to use Phase 02 chassis and wheel bindings. Mechanisms use independent primitive bodies.

The [motor adapter](packages/physics/src/joints.ts) uses effort-limited force-based velocity motors. For a servo command u clamped to [0,1], set q* = qmin + u(qmax − qmin) and request clamp(20(q* − q), ±speed). DC request is direction × power × speed. Damping gains are 80 for slides and 3 for hinges. At zero power, braking requests zero velocity and coasting sets the motor effort budget to zero. These are target bounds. External forces can back-drive a joint. Noncontinuous joints also have physical travel constraints. The arm, slide and roller exercise limited angular, limited linear and continuous angular motion.

Read joint angles from relative quaternion twist and slide distance from relative anchor displacement. Velocity is the per-tick difference. DC shaft rate equals joint rate times ratio (rad/rad or rad/m). Counts equal (q − qinitial) × ratio × ticks per revolution / (2π). Limit markers have a 0.001 m or rad band. Slider commands persist through pause. Reset removes overrides. Fixed links have no motor. Chassis IMU reports yaw relative to its zero and solved yaw rate. Distance probes return the closest nonrobot ray hit in metres within range, or null. Touch probes report 0 or 1 from their configured trigger's overlap pairs after a solve. Probes are ideal, with no noise or sensor latency model.

Implementation references include Rapier's [rigid bodies](https://rapier.rs/docs/user_guides/javascript/rigid_bodies/), [joints](https://rapier.rs/docs/user_guides/javascript/joints/), [contact events](https://rapier.rs/docs/user_guides/javascript/advanced_collision_detection_js/) and [scene queries](https://rapier.rs/docs/user_guides/javascript/scene_queries/). Executable tests target the pinned WASM package.

### 03C · Recording, analysis and reproducibility

The [CSV recorder](packages/core/src/recording.ts) appends Dynamic channels for XY drive force in N, yaw torque in N·m, active count, commands, hinge or slide position and speed, motor shaft rad/s and counts, range in metres and touch state. A missing range is blank. Full contact transitions live in the clip because they can fall between CSV rows. The separate Physics performance readout averages the last 60 adapter steps or fewer since reset, including queries and extraction, to reduce browser timer quantization. Wall time stays outside reproducible state.

[Run v1](packages/core/src/replay.ts) is UTF-8 JSON with field side, tick rate, engine version or Kinematic label, robot definition including environment, and consecutive frames. Frame zero contains the initial observation, possibly at a nonzero live tick. Subsequent frames include the applied body command, motor powers, pose, rates, phases, encoders, IMU and optional physics state. Derive event markers from contact transitions, command changes and limit entries. Capture stops at 3,601 frames or 32 MiB serialized, including the header. Heap use and temporary JSON copies can exceed the file size. Import checks size, versions, tick continuity, finite fields, body order, device IDs and array limits before review.

[Replay](apps/studio/src/Replay.tsx) saves the paused presentation, indexes samples, and seeks recorded frames at integer ticks. Markers share up to 501 screen positions. The paged event list preserves each event. Exiting restores the live snapshot and history. No world advances, changes configuration or loads a physics snapshot during review. CAD bytes remain in the .twin package. A matched asset digest and node table permit reuse, otherwise Studio shows the generated chassis. The file supports inspection. It lacks solver warm starts and enough controller state for arbitrary mid-run continuation.

To rerun an experiment, start a fresh world at tick zero with the same definitions, solver, runtime and tick-indexed commands. The [reproducibility test](packages/physics/src/replay.test.ts) compares all observations exactly for one 300-tick advance versus 100 batches of three ticks. Commands change after ticks 40, 160 and 180. No cross-platform bitwise guarantee is implied. Characterization in Kinematic mode isolates wheel dynamics. Dynamic trajectories additionally reflect force limits, damping, links and collisions.

See [Phase 03 verification](docs/PHYSICS.md) for test tolerances, numerical results and performance, and the [calibration guide](docs/CALIBRATION.md) for collecting independent reference data.
