# Architecture

## Package boundaries

- [Core](packages/core/src/index.ts) is strict TypeScript with no runtime dependencies. Its compiler uses only the ES2023 library. Both Studio and the [headless example](examples/headless.ts) consume the same implementation. Node 24 can execute the erasable TypeScript source directly.
- [Physics](packages/physics/src/index.ts) implements the [Core backend interface](packages/core/src/physics.ts) with Rapier 3D WASM. Only this adapter knows engine handles. Core accepts a backend instance and has no import of the engine.
- [Protocol](packages/protocol/src/index.ts) owns Link framing, validation and the optional local client for Node or Studio. [Java](runtimes/java) owns compilation, supervision and source compatibility.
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

[Virtual hardware](packages/core/src/hardware.ts) uses plain data and string identifiers. `setInput(drive, field)` selects the mixer. `setPowers([fl, fr, rl, rr])` and `setMotors([{name, power}])` select direct normalized powers, bypassing the joystick limits. Unspecified motors receive zero. Unknown or duplicate names fail. The last command source wins. Read `sim.hardware` for motor name, direction, zero-power policy, applied logical power, signed motor rad/s and fractional encoder ticks plus IMU heading in radians. This in-process contract also feeds both Link adapters outside Core.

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

The 3.6576 m square sandbox has six tiles per side and 0.15 m nominal walls. Markings and meshes are illustrative. Clamp the center on each axis after integration, resizing and render interpolation. The projected half-width is `(|cos θ| width + |sin θ| length) / 2`. Swap width and length for half-depth. A wall can shift the center inward as the robot rotates. Actual velocity is constrained displacement divided by Δt. Wheels and encoders can continue moving at a wall.

The [v1 schema](packages/core/src/config.ts) defines editable ranges and cross-checks for wheel fit, envelope, unique IDs, ratios and response times. The starter is illustrative. Track and wheelbase are center-to-center distances. Width and length are the outer constraint envelope. Wheel width is fixed at 64 mm. The frame fits between the wheel tracks. Kinematic mode uses the height for display and ignores mass. Dynamic mode uses these properties for inertia and contact geometry. Neither models electrical load, detailed roller contact, weight transfer or sensor drift.

## Time, input and reproducibility

- Time is integer tick / 120. Call `setInput` before each manual `step()`. It advances one tick, pauses, clears pending input and discards the fractional remainder. The returned state records what was applied during that tick. Headless playback holds a command until replaced or paused. For reproducibility use the same tick-indexed inputs, initial profile, runtime and version.
- `start()` enables `advance(elapsedSeconds, onTick)`. Accumulate seconds × playback speed × 120, run whole ticks and retain the fraction. Each call accepts 0–60 seconds. The observer runs after every tick. It may issue the next command or pause, stopping even a multi-tick batch. Speed changes only affect how much wall time is consumed.
- [Studio](apps/studio/src/studio.ts) settles monotonic time independently of rendering and caps catch-up at 250 ms per interval. Additional delay is dropped to prevent runaway catch-up. Pausing, window blur and manual controller disconnection disarm inputs. A paused snapshot and its motor powers describe the last completed tick. Resume needs new manual input. Center the gamepad to rearm. A scripted run resumes from its next segment tick. Playback reset clears pending commands, motion, IMU, encoders, metrics and history. It retains profile, view, drive preferences and speed.
- Applying or loading a v1 profile resets the run atomically. Quick dimensions in Studio also reset. A smaller envelope reduces track or wheelbase as needed. Core `resize()` constrains the current kinematic pose in place for boundary tests. It rebuilds an active Dynamic world.
- [Scenarios](packages/core/src/scenarios.ts) are arrays of tick counts and body commands. They start from reset with manual input disabled. Outcomes integrate actual speed × Δt for path length, measure displacement from the starting pose, track peak translational speed and report unwrapped heading. They run open-loop. The square is a characterization of four strafing/forward legs with stops, without pose correction.

## Recording and presentation

The [recorder](packages/core/src/recording.ts) stores numeric, typed samples in a circular buffer. Studio records every sixth completed tick (20 Hz) for 1,200 rows (60 simulated seconds). One row contains time, pose, IMU, normalized body commands, world target and actual velocities, logical powers, wheel rates and signed motor ticks. CSV exports oldest first with units in headers. Clearing history drops samples and trail while retaining the run's full metrics. No samples are inserted at rest while paused. The graph shows 2–60 seconds of history and live numeric values from completed ticks. A run shorter than six ticks has no CSV rows yet.

Studio publishes snapshots at about 30 Hz and reads interpolated wheel angles and pose on demand. The scene shares static geometry and wheel assemblies. Trail rendering skips repeated coordinates and equivalent polylines. The diagnostic arrows show velocity × 0.4 seconds or signed fractions of the wheel speed limit. The renderer never originates telemetry.

## Extension points

Keep schemas in their owning modules until independent consumers require versioned contracts. Planned boundaries include shared UI, and TWIN Lab for repeatable runs. Introduce each with its first working consumer and tests. See the [roadmap](ROADMAP.md).

## Phase 02 · Robot definitions

[RobotDefinition v2](packages/core/src/definition.ts) is JSON in Core. Its ID identifies a library entry. Its config is the complete v1 profile. Migration validates a v1 profile, assigns a new project ID, creates four identity motor bindings and uses the procedural model. The legacy collision discriminator stays `footprint` for v1 compatibility. An optional `physics` block with its own version supplies independent Dynamic shapes. Optional calibration data records the source of reference values.

- An optional asset records a SHA-256 digest of the original bytes, filename, provenance, license and an ordered node table. Each parent precedes its children. IDs are traversal ordinals scoped to this exact asset and loader hierarchy. Display aliases, visibility, transform edits and role assignments use these IDs. Renaming preserves references. Replacement clears the visual bindings. A changed hierarchy fails verification on restore.
- Chassis and wheel roles are stable. Each driven wheel references a distinct DC motor slot, its robot-local pivot in metres or a derived symmetric center, and a nonzero rotation axis. The motor mount is the driven axle. The four motors share the v1 encoder resolution and reduction. Assigning a motor already in use swaps slots. Hardware names are independent of assembly labels. The IMU name is reserved.
- A node edit may also bind a part to a physics joint body by link ID. The CAD is modeled at joint position zero. [Core](packages/core/src/mechanics.ts) computes each link's rigid displacement from position zero in chassis axes by composing parent joints, and Studio applies it to the bound part's bind pose; descendants follow, and a descendant may bind to another link. Wheel roles and joint bindings exclude each other along a branch. Displayed motion comes from simulated joint positions in the snapshot or recording, interpolated like wheel phase, not from the solved body pose, so joint compliance is not shown. Kinematic mode has no joints and shows bound parts at position zero. Deleting a joint returns its parts to the body. Bindings are visual: collisions and mass still come from the link's primitive volume. Place a joint body at its pivot and carry contact shapes such as a bar at the tip as zero-density colliders parented to the link. The force-based Rapier motor cannot hold a small body hung far from its pivot: its torque mostly spins the body about its own center and the joint falls to a limit whatever the effort.
- Attachments have persistent IDs, type, hardware name, optional model text and a robot-local position. These Phase 02 attachment records remain descriptive. Working actuators and sensors have explicit link and probe records in Physics. The single-file hardware map exposes four drive motors. Project mode adds the planar IMU, active servo joints and working distance and touch probes.
- `simulationConfig` validates and projects motor slots into FL, FR, RL, RR order. Core accepts that ordinary v1 profile. The existing profile editor works in wheel order. Studio inverts the assignment when returning to Build and validates cross-device names before applying an edited profile. A new Dynamic layout suggests one editable envelope box from the configured dimensions. CAD never supplies mass, grip, joints or additional colliders automatically.

### Draft and render ownership

[Builder state](apps/studio/src/builder.ts) retains the active project and an isolated editable definition. Build pauses the clock, clears commands, excludes driving input and displays the robot at the origin. The draft shares a read-only loaded asset with its active counterpart until replaced. History retains up to 50 previous documents with structural sharing. Switching source clears history. Closing drops the draft. Applying checks schema, asset identity and visible geometry before configuring and resetting the simulation. Warnings about dimensions and wheel centers are advisory. Library saves are independent of activation.

[Spatial editing](apps/studio/src/spatial.ts) uses column vectors. A glTF point already uses the renderer's Y-up convention. Map a TWIN vector through B(x,y,z) = (x,z,−y). Convert an intrinsic XYZ Euler rotation in radians by conjugation with B. The inspector displays degrees. The alignment matrix is translation × rotation × uniform scale, with default scale 1. STEP mesh positions are converted to metres and mapped through B before alignment. Original source bytes are immutable.

For each node, multiply its parent's edited robot-space matrix by its original bind matrix. At the top level use alignment as the parent. Rotate and scale around the transformed node origin, then apply its translation offset in robot axes. Gizmos can follow local axes or world axes. A proxy previews the change and commits one edit on release. The renderer converts the result back to a parent-relative matrix. This preserves affine transforms under nonuniform parent scaling. Visible bounds are unions of transformed mesh bounding boxes. They can overestimate rotated or irregular parts. Grounding subtracts the horizontal bounds center and lowest vertical point. Hidden ancestors hide their entire subtree.

For a wheel bind W, parent matrix P, pivot p and normalized axis u, the animated local matrix in renderer coordinates is

```text
inverse(P) × translate(p) × rotate(u, −wheelPhase) × translate(−p) × W
```

Multiple disjoint nodes can spin about the same axle. Descendants inherit that rotation. Nested wheel assignments are rejected. Unassigned geometry follows the chassis. The shared outer group applies interpolated world position and heading exactly once. The fallback wheel uses the same phase. Changing a visual pivot does not change the kinematics. Review mismatches above 5 mm for centers or floor contact and above 10 mm for overall size.

### Import and persistence

[Import](apps/studio/src/asset.ts) preflights scene structure, accessor lengths, recursion, draw and geometry budgets before GLTFLoader. Embedded glTF is repacked into memory. The decoder receives a sanitized GLB with no extension payloads and a loading manager that denies URL resolution. The original file is retained separately. Materials and geometry are shared by preview clones. The owner disposes them once obsolete. Cancellation invalidates the request generation and disposes late results. Limits and unsupported features are listed in [README](README.md#import-limits).

[STEP conversion](apps/studio/src/step.worker.ts) runs in a disposable browser worker. It loads the pinned Open CASCADE JavaScript and WASM from Studio only on demand. The decoder produces millimetre coordinates with 0.25 mm linear and 0.5 rad angular deflection. The worker checks hierarchy depth, node, draw, vertex and triangle counts before transferring typed mesh arrays. Studio builds selectable groups and meshes in traversal order. File size is checked before decoding. Cancellation, replacement and the 60-second timeout terminate the worker. Library and package restores re-tessellate the original bytes with the same decoder and check the node table. The separate [STEP size report](apps/studio/src/stepReport.ts) scans Part 21 text in chunks without geometry decoding. It stores per-entity sizes and references in typed arrays, walks from each product definition's shape representations through plain representation relationships, and assigns each reached entity to that definition, or marks it shared when two definitions reach it. Placement relationships with transformations are not followed. Assembly occurrences give use counts and a tree in which same-named siblings merge. Name-pattern estimates count only definitions no longer reachable without passing a match. Results are stored bytes and B-rep faces, not triangles or Studio conversion cost. The [offline converter](apps/studio/src/stepGlb.ts) writes each product definition's own shape, plain representation links and styled items into a separate STEP file (header, referenced entities and a regenerated presentation list) and tessellates it with the pinned decoder at 0.25 mm and 0.5 rad. Occurrence placements come from CONTEXT_DEPENDENT_SHAPE_REPRESENTATION and ITEM_DEFINED_TRANSFORMATION: the transform maps representation 1 onto representation 2, and whichever representation belongs to the child decides the direction. Translations use the single length unit assigned to geometric contexts; mixed units are rejected. Tests compare the rebuilt placements with Open CASCADE's own assembly output in millimetre and inch files. Pieces are grouped by face colour, welded by exact position, compacted and simplified with one absolute error for the whole assembly; normals are averaged across faces within 30° and split at sharper creases. The tool keeps the occurrence tree to the deepest level whose draws, loaded objects and meshes fit with headroom under Studio's limits, bakes deeper subtrees per definition, and reuses meshes for repeated definitions. Output is Z-up CAD rotated into glTF Y-up metres, the same mapping as the browser STEP path. Visual geometry only; it carries no physical properties.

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

At 120 Hz a 1.8 m/s command spans 15 mm per tick. The 45 ms yaw controller time constant spans 5.4 ticks. A 5 m/s stress case spans 41.7 mm and can cross a 10 mm obstacle in one step. This motivates predictive contact and CCD in addition to the fixed interval. Rapier uses eight solver iterations, up to four CCD substeps, CCD for moving bodies and 50 mm soft prediction on the chassis. The 250 ms browser delay cap still applies. Input devices may update more slowly than the actuator loop. CSV at 20 Hz keeps trend history compact. Use 120 Hz clip states for single-tick analysis. Link v1 takes one manual step per successful Java loop, independent of this wall-time pump.

### Force model

The [backend](packages/physics/src/index.ts) works in the same right-handed Z-up frame as Core. Gravity is (0, 0, −9.80665) m/s². The dynamic chassis can translate in XY and rotate about Z. Vertical support is implicit and gravity is disabled on that body. Its origin is the center of the footprint at floor level. The center of mass is configurable. Principal moments about that center approximate a uniform envelope with the same dimensions. For width w, length l, mass m, lagged wheel demand transformed to world coordinates vᵈ and yaw demand ωᵈ,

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

- Chassis mass and inertia are assigned once as body properties. Extra volumes and triggers have zero density. Each ordinary movable prop and link has one base collider with explicit mass and shape-derived inertia. F1 scoring balls and passive field hinges have explicit mass properties. Fixed field objects have zero simulated mass. Link masses are additional to chassis mass.
- Robot parts share a collision group that excludes all robot parts. Extra volumes can contact field walls and fixed obstacles, movable objects, or both. Only link base shapes and free props require floor response. Sensor volumes report overlap without applying impulses. Walls are 0.15 m high. Free objects can leave the field over the walls. Untagged props include illustrative linear and angular damping of 0.28 and 1.6 per second.
- Validate before save, restore and apply. Check dimensions, rotated object bounds, a field-enabled chassis solid at wall height, parent order, IDs, axes, effort, mass and travel. This cannot establish a feasible assembly in every pose. Inspect initial overlaps, long chains, extreme masses and thin features in the preview. Reset after changing the model. The visible mesh can extend beyond a deliberately smaller physical volume.

The editor and overlays share the same definitions. Body bounds enclose non-trigger shapes in the body frame. Wireframes show the individual volumes. The center dot represents the chassis mass center. Active counts exclude fixed and sleeping bodies. Up to 32 solver contact points and 64 start/end transitions are retained per tick. The live log holds 32 transitions. Solver points may include predictive contacts.

### 03B · Joints and virtual hardware

[Link definitions](packages/core/src/mechanics.ts) form an ordered tree. Each link ID identifies its child rigid body and connecting impulse joint. Parent and child anchors are local, the axis is normalized in the parent frame and the zero-configuration frames agree. Fixed links constrain both anchors and orientation. A hinge rotates about the axis. A slide offsets the child along it. Compute initial transforms recursively before creating constraints. Imported mesh groups continue to use Phase 02 chassis and wheel bindings. Mechanisms use independent primitive bodies.

The [motor adapter](packages/physics/src/joints.ts) uses effort-limited force-based velocity motors. For a servo command u clamped to [0,1], set q* = qmin + u(qmax − qmin) and request clamp(20(q* − q), ±speed). DC request is direction × power × speed. Damping gains are 80 for slides and 3 for hinges. At zero power, braking requests zero velocity and coasting sets the motor effort budget to zero. These are target bounds. External forces can back-drive a joint. Noncontinuous joints also have physical travel constraints. The arm, slide and roller exercise limited angular, limited linear and continuous angular motion.

Read joint angles from relative quaternion twist and slide distance from relative anchor displacement. Velocity is the per-tick difference. DC shaft rate equals joint rate times ratio (rad/rad or rad/m). Counts equal (q − qinitial) × ratio × ticks per revolution / (2π). Limit markers have a 0.001 m or rad band. Slider commands persist through pause. Reset removes overrides. Fixed links have no motor. Chassis IMU reports yaw relative to its zero and solved yaw rate. Distance probes return the closest nonrobot ray hit in metres within range, or null. Touch probes report 0 or 1 from their configured trigger's overlap pairs after a solve. Probes are ideal, with no noise or sensor latency model.

Implementation references include Rapier's [rigid bodies](https://rapier.rs/docs/user_guides/javascript/rigid_bodies/), [joints](https://rapier.rs/docs/user_guides/javascript/joints/), [contact events](https://rapier.rs/docs/user_guides/javascript/advanced_collision_detection_js/) and [scene queries](https://rapier.rs/docs/user_guides/javascript/scene_queries/). Executable tests target the pinned WASM package.

### 03C · Recording, analysis and reproducibility

The [CSV recorder](packages/core/src/recording.ts) appends Dynamic channels for XY drive force in N, yaw torque in N·m, active count, commands, hinge or slide position and speed, motor shaft rad/s and counts, range in metres and touch state. A missing range is blank. Full contact transitions live in the clip because they can fall between CSV rows. The separate Physics performance readout averages the last 60 adapter steps or fewer since reset, including queries and extraction, to reduce browser timer quantization. Wall time stays outside reproducible state.

[Run v1](packages/core/src/replay.ts) is UTF-8 JSON with field side, tick rate, engine version or Kinematic label, robot definition including environment, and consecutive frames for free runs. See the Phase 05B sampling exception for timed runs. Frame zero contains the initial observation, possibly at a nonzero live tick. Subsequent frames include the applied body command, motor powers, pose, rates, phases, encoders, IMU and optional physics state. Derive event markers from contact transitions, command changes and limit entries. Capture stops at 3,601 frames or 32 MiB serialized, including the header. Heap use and temporary JSON copies can exceed the file size. Import checks size, versions, tick continuity, finite fields, body order, device IDs and array limits before review.

[Replay](apps/studio/src/Replay.tsx) saves the paused presentation, indexes samples, and seeks recorded frames at integer ticks. Markers share up to 501 screen positions. The paged event list preserves each event. Exiting restores the live snapshot and history. No world advances, changes configuration or loads a physics snapshot during review. CAD bytes remain in the .twin package. A matched asset digest and node table permit reuse, otherwise Studio shows the generated chassis. The file supports inspection. It lacks solver warm starts and enough controller state for arbitrary mid-run continuation.

To rerun an experiment, start a fresh world at tick zero with the same definitions, solver, runtime and tick-indexed commands. The [reproducibility test](packages/physics/src/replay.test.ts) compares all observations exactly for one 300-tick advance versus 100 batches of three ticks. Commands change after ticks 40, 160 and 180. No cross-platform bitwise guarantee is implied. Characterization in Kinematic mode isolates wheel dynamics. Dynamic trajectories additionally reflect force limits, damping, links and collisions.

See [Phase 03 verification](docs/PHYSICS.md) for test tolerances, numerical results and performance, and the [calibration guide](docs/CALIBRATION.md) for collecting independent reference data.

## Phase 04A · Local iterative Java execution

```text
Node or Studio → @twin/protocol ⇄ loopback HTTP ⇄ Java supervisor ⇄ pipes ⇄ worker JVM
      ↓                  ↑                                                   ↓
Simulation.step() → hardware snapshot                              iterative callback
```

The [Link client](packages/protocol/src/index.ts) binds a fresh authenticated session to the drive registry after reset, checks sequence, action, session, tick and snapshot identity, then accepts one validated command batch for the next Core tick. The supervisor owns a matching state machine and a separate short-lived JVM. No Java code advances the physics clock. A worker sees encoder counts and gamepad axes from one observation. Motor writes stay local through the callback. After a successful loop, apply the four signed powers by name and step once. Use the same solver, history, recording and display paths as manual stepping.

[Studio](apps/studio/src/LinkPanel.tsx) suspends wall-time advancement and input polling for the session. INIT resets the world and metrics. A control abort releases ownership synchronously before any manual play, reset, configure or review. Late replies cannot step a retired world. A dedicated Core cutout clears pending input, target velocities and visible power without advancing a tick. Historical samples, wheel rates and solved state retain their previous meaning.

See the [decision record and compatibility manifest](docs/LINK.md) for alternatives, trust, scheduling and limitations. [Protocol v1](docs/LINK_PROTOCOL.md) defines transport-independent frame semantics, session leases and the loopback binding. [Integration tests](tests/link.integration.ts) exercise the actual compiler, worker, Core and Rapier.

## Phase 04B · Trusted local projects

[ProjectLink](packages/protocol/src/project.ts) uses the same HTTP supervisor and child pipe as 04A. The [v2 contract](docs/LINK_PROJECTS.md#protocol-2) adds class selection, a source digest and variable hardware frames. A launcher offers one version. The v1 demo and project client reject mismatched handshakes. Only the launcher selects source paths. Discovery parses Java syntax trees, then a bounded external javac compiles the selected class against copied sources. Class loading and user code stay inside the supervised child.

[Core’s registry](packages/core/src/registry.ts) projects persisted motor slots, the IMU, physical joint and probe IDs into case-sensitive names and capabilities. The client validates the configuration, binds the resulting device order once at INIT and sends coherent measurements and both gamepads each callback. Java transforms user commands into per-wheel demands, zero-power policies and normalized servo targets. Only a complete active LOOP batch advances Core. On release, reset wheel demands and hold the last solved servo positions within their limits. Both clients bind to the Core generation at INIT. Reset or world replacement advances the generation so delayed cleanup cannot modify a newer run. Preserve momentum, encoder counts and historical observations.

Linear code executes on a dedicated thread inside the worker. Paired semaphores transfer ownership of the snapshot at cooperative boundaries. The supervisor limits every callback in wall time. A normal linear return consumes no extra tick. INIT and pause leave simulation time frozen. [Scheduling, trust limits and evidence](docs/LINK_PROJECTS.md) apply to the CLI and programmatic client. The project API exposes explicit steps. The 04C Studio client schedules these calls.

## Phase 04C · Link inside Simulate

The [contextual panel](apps/studio/src/LinkPanel.tsx) keeps the current camera, scene hierarchy and telemetry bar visible. Switching between Program, Hardware, Compatibility and Console preserves the session. Hiding Link, entering Build or Replay, reset, blur and disconnect release execution. Studio loads the Link panel on demand. Browser-only workflows require no Java process. The v1 single-file demo retains its small dedicated client.

[LinkSession](apps/studio/src/linkSession.ts) owns one transient connection, one serialized command pump and a bounded 200-entry console. A validated hello and the v2 describe capability identify the source before Studio asks for authorization. Only the explicit list action after authorization begins scanning. Refresh compares source generations every five seconds while selecting or ready. It invalidates stale builds and pending actions. Java rechecks the digest on compile and INIT. A failed local validation releases control synchronously and waits for its disconnect request before reporting the error so a new handshake cannot race the old lease.

[Hardware](apps/studio/src/LinkHardware.tsx) edits a cloned RobotDefinition. Names attach to existing typed devices. Assignments and swaps respect stable slot IDs and case-sensitive uniqueness. Validate active and dormant layouts before rebuilding the world. The Library save creates an independent copy. Bind the current definition to ProjectLink immediately before INIT, then freeze it for the worker lifetime.

At INIT the existing takeControl path pauses manual input and scripts, resets the live world and optionally starts capture. The browser sends serialized explicit LOOP calls with no catch-up and a target interval of 1/120 s. A slow callback delays the next step. Pause keeps the lease alive and permits individual steps. Playback speed remains unavailable. STOP allows 250 ms for cooperative cleanup before a local abort. The supervisor watchdog and session lease remain independent. Commands from a retired session cannot target a replacement world.

Link updates its live telemetry at most about 12.5 times per second during uninterrupted stepping. Each packet’s telemetry still enters the recording. Transport latency reports elapsed browser time around a LOOP call. It includes validation and the Core step. Physics timing, 20 Hz CSV and 30 Hz Studio publication remain separate.

The optional version-1 Java section in Run v1 adds program, source digest, Link runtime version, FTC layer version, protocol and up to 8192 ordered frame annotations. The normal 32 MiB and 3601-frame caps apply to the full clip. Lifecycle, termination and exception events share the timeline with contact and joint transitions. State frames retain powers and joint commands applied during the completed step. STOP at that same tick releases live commands without rewriting the frame. Replay reads the last telemetry packet at or before the cursor. Import has no access to the launcher. See the [Studio operating guide](docs/LINK_STUDIO.md).

## Phase 05A · Field packages and environment scenarios

[FieldDefinition and FieldScenario v1](packages/core/src/field.ts) are inert SI data. Field revision is separate from schema version. A scenario pins the field ID and revision, alliance, absolute starting pose, piece set and moves, obstacle toggle and floor friction. Its local file embeds both documents. These initial conditions are independent of the existing time-indexed drive scripts. Studio supplies [season packages and practice layouts](apps/studio/src/courses.ts). Core validates and resolves them without loading an engine. See the [package format and geometry audit](docs/ENVIRONMENTS.md).

With no environment the original sandbox uses RobotDefinition.physics.objects, or the empty Kinematic world. Packaged worlds require Dynamic. The adapter uses field entities in place of sandbox props while preserving the entire robot definition. Fixed structures attach directly to the static world. Moving assembly panels attach to a single hinged body in local coordinates. Moving bodies retain stable IDs. The adapter checks the proposed assembly and piece contacts before replacing a live scene. Collision filters still govern the solver. There is no second integration pass. The floor lies at z = 0. Wall centers are half a wall thickness beyond the inner square.

The chassis starts at (x, y, 0) rotated about +Z. Propagate that transform before evaluating each link anchor. The backend supplies the same initial pose to Core at reset, so the first tick starts at the correct heading with IMU zero relative to spawn. Metrics measure displacement from spawn. Studio releases input and Java ownership on opening the chooser. Preview renders static data with a footprint and a separate camera. It never ticks the live world. Rejected loads retain the paused scene. Committed replacements clear live history and time.

Run v1 optionally embeds the environment and stores its interior side. The body order is chassis, active nonfixed entities in package order, optional field hinges in package order, then links. Replay validates the header, resolves body IDs and switches the presentation only. Closing restores the prior environment. Legacy clips without an environment retain the sandbox side and original body order. Fields never enter robot library files or the Java protocol.

## Phase 05B · Transport, scoring and practice time

[Field entities](packages/core/src/field.ts) optionally carry a piece kind and alliance. Dimensions and contact properties use the existing SI prop fields. Staging a colored reserve replaces that visual occurrence with a loose body of the same ID before validation. A [transport v1](packages/core/src/transport.ts) in the robot physics definition references driven joint IDs. Configuration is portable with the robot. Inventory and hardware commands belong to one world generation.

[Conveyor](packages/physics/src/transport.ts) reads the command batch before the one world step. The box is oriented in the chassis frame. Consecutive eligible ticks acquire one free piece and reserve one storage slot. A held body uses kinematic targets and disables solid collisions while moving through the abstract internal path. Storage is FIFO. A commanded feed advances to the outlet. The same body regains collision groups and dynamic motion only at a clear exit. Release adds the specified relative velocity to the velocity of that point on the chassis. The ordinary solver then handles contacts, gravity and CCD. See [limits and calibration](docs/COMPETITION.md).

Core accepts a [rules function](packages/core/src/competition.ts) at tick zero. Studio supplies the [headless TU14 implementation](apps/studio/src/competition.ts) for the bundled package or an exact JSON match. The function consumes solved state and the previous assessment, emits tick-stamped evidence and sums supported point adjustments. Repeated or older ticks cannot award more points. Reset reinitializes the clock and inventory. World replacement drops the evaluator. Imported data cannot install behavior.

Manual body input is locked during AUTO. Direct program batches can still run. Transition and settling suppress demands. Period changes clear pending commands. Studio requests STOP at the end of Java AUTO and requires explicit resumption. No automatic OpMode replacement occurs. [Relay](apps/studio/src/relay.ts) drives the same Core hardware as [RelayAuto](examples/relay/RelayAuto.java).

Timed Run v1 sets optional stride 12. Capture receives consecutive ticks, retains each twelfth tick plus competition events and the last sample, and keeps the existing frame and byte limits. Java lifecycle annotations force samples, with periodic telemetry kept on retained frames. Review uses recorded tick differences for elapsed time. Validators check the stride, roster, slot uniqueness, counts, rule and event identities. Replay displays recorded assessments without evaluating rules or restoring authority. A file is unauthenticated and can contain invented measurements or awards.

## Phase 05C · Autonomous execution

[Core trajectory geometry](packages/core/src/trajectory.ts) is a bounded SI data contract. A start pose and one to eight connected segments determine the reference geometry. Control count determines degree. Core evaluates a polyline for drawing and analysis only. Field packages are already in the world frame. [Coordinate tests](packages/protocol/src/pedro.test.ts) lock the boundary to the red-wall definition and the published 72-inch translation.

[The Link adapter](packages/protocol/src/pedro.ts) seeds either a truth reader or a wheel/IMU localizer and serializes a plan once. A measurement for tick N accompanies that tick's existing hardware frame. [PedroBridge](runtimes/java/src/main/java/twin/link/PedroBridge.java) constructs the upstream Core path, implements Localizer and Drivetrain, and supplies illustrative Foresight parameters. Only the worker has a follower. Its simulation clock is the same clock used by cooperative FTC timers. The supervisor still uses real deadlines. The worker produces ordinary signed motor and servo demands. Core validates one batch, steps the active solver once, samples devices and records pose and estimate at N+1. Pause does no work on the estimate. STOP, errors and lease loss retire the worker. The next INIT starts from the reset world with new localizer state.

An optional autonomous trace in Run v1 holds the validated plan, tuning identity, library version, localization source and a tick-zero-based series of observations. Each Java-controlled tick contributes a point even when full match frames are sparse. A continuing practice run can accumulate scores after that series ends. The [analysis contract](docs/AUTONOMOUS.md#analysis) separates those intervals. State review is passive. A second parsed Run supplies its actual trajectory and statistics without replacing the first robot, field, camera or event cursor.

## Phase 05.5b · FIDELITY F1 — MATTER

[Core parameters](packages/core/src/matter.ts) own SI conventions, solver settings and material defaults. [BIOBUZZ data](apps/studio/src/biobuzz.ts) supplies sourced season values and builds the two passive assemblies. Optional `rockers` in field v1 describe limited world-X hinges with a pivot, start angle, mass, local center, inertia, damping and bounded local box panels. A `loaded` piece is dynamic in the full setup. Reserves remain off-field. Legacy documents can omit hinges. The clock, robot file and Run format are unchanged.

[Rapier](packages/physics/src/matter.ts) uses one world solve per Core tick. Tagged balls use a thin-shell inertia tensor, rolling torque on supports and optional flight forces. A HIVE has an elevated mass center, a fixed bearing, angular stops and a zero-speed viscous brake that increases during damper compression. Gravity and solved contacts determine motion. The same boxes draw the moving structures in Studio. A backend inspection call returns copied diagnostics on demand.

[Season assessment](apps/studio/src/fieldScoring.ts) tracks launches, crossings, contact evidence, prior damper state and FLOWER admission by ID within the live rules instance. Tick zero clears this history. A tip never directly increments a physics counter. Only trusted rules on the recognized field produce point events. Seeking a recording cannot replay inputs or trigger awards. See [F1 evidence](docs/fidelity/MATTER.md) for numerical budgets and physical unknowns.

## Phase 05.5c · FIDELITY F2 — FORM

[DAISY](docs/fidelity/FORM.md) is an opt-in offline conversion of a digest-pinned private package. The converter makes a derived GLB with its own digest, preserves the node table and writes an ordinary v2 robot. [Profile construction](apps/studio/src/daisy.ts) translates CAD, explicit wheel pivots, attachments and root anchors into the centered stowed frame once. Child colliders remain body-local. No DAISY branch runs in Core or Rapier.

Assembly editing uses zero joint displacement. Physics preview and live rendering fall back to each joint's initial displacement until a solved sample exists. Robot geometry diagnostics use the same volume definitions as the solver. Wheel contacts and mounting marks are geometric references, independent of measured contacts.

## Phase 05.5d · FIDELITY F3 — ACTUATE

[RollerFeed v1](packages/core/src/rollers.ts) extends the optional physics configuration. It references the intake and turret links. Core bounds named demands in the same map as joint commands and validates replay state. The [DAISY profile](apps/studio/src/daisy.ts) supplies calibration, transforms, the logical device adapter and digest-specific animation bindings. No engine handles cross the backend boundary.

The [roller train](packages/physics/src/rollers.ts) shares piece handling with transport v1. Each tick integrates output shaft dynamics, rate-limits travel, advances the ordered guide against field sweeps and debits the wheel on actual release. Rapier solves the world once. The post-solve sample includes digital presence, shaft measurements and the solved turret encoder on the intake port. Rigid contact handles descoring. Studio composes shaft rotation with existing CAD displacements, including in passive replay. See [model limits and F4 requirements](docs/fidelity/ACTUATE.md).
