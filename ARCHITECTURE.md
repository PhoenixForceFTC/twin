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

Keep schemas in their owning modules until independent consumers require versioned contracts. Planned boundaries include robot and field schemas, a physics adapter, shared UI, a protocol for TWIN Link, a local Java runtime and TWIN Lab for repeatable runs. Introduce each with its first working consumer and tests. See the [roadmap](ROADMAP.md).
