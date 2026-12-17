# Phase 03 verification

These results describe software trials on macOS arm64, Node 24.18.0, and Rapier 3D WASM 0.21.0. They test the implementation and assumptions in [Architecture](../ARCHITECTURE.md). No physical robot was used.

## Reproduce the checks

From the repository root after installing dependencies, run

```sh
pnpm typecheck
pnpm lint
pnpm test
pnpm headless
node --expose-gc examples/physics.ts
pnpm build
pnpm e2e
```

The [headless benchmark](../examples/physics.ts) prints the solver version, scene size, tick timings, serialized size, memory samples and four collision trials. The [world tests](../packages/physics/src/world.test.ts) and [recording tests](../packages/physics/src/replay.test.ts) cover the other trials. [Studio browser tests](../tests/physics.spec.ts) use a production preview. The physical model is independent of the headless Chromium renderer.

## 03A · Physical world

Use the starter envelope, mass, actuator response and a fresh origin. Remove props for the wall and glancing trials. Run the drive command for 2 s. Positions below refer to the chassis origin unless labeled otherwise.

| Check            | Independent expectation                                                                                                    | Observed result                                                                                                                                  |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Wall             | (3.6576 − 0.45) / 2 = 1.6038 m. Settle within 5 mm and below 0.01 m/s normal speed.                                        | Y = 1.603832 m, normal speed 0.000007 m/s. Wheel counts continue to accumulate.                                                                  |
| Glancing contact | Forward 1, left 0.6. Reduce normal speed while preserving lateral movement.                                                | X = −1.1173 m, Y = 1.603832 m, lateral −0.6593 m/s, normal 0.000007 m/s.                                                                         |
| Push             | A rigid, aligned stack of wall, 0.18 m cube and chassis gives Y = 1.4238 m.                                                | Cube center moved from 0.740 to 1.7398 m. Chassis settled at 1.42834 m. The 4.54 mm difference includes solver compliance and residual rotation. |
| Rolling ball     | A 0.18 m sphere starts at Y = 0.60 m. Push for 0.60 s and release for 8 s. Speed must fall below 0.03 m/s.                 | Initial push gave +1.706 m/s in Y. Ball slept at Y = 1.7129 m with zero speed after release.                                                     |
| Force bound      | With damping zero, F = 1 N, mass = 12 kg. One tick gives speed 1 / (120 × 12) m/s.                                         | Speed matched 0.0006944 m/s within 0.000005 m/s. Torque stayed at the requested 0.01 N·m cap.                                                    |
| Thin barrier     | Command 5 m/s toward a 10 mm box at Y = 0.94 m. Contact at 0.94 − 0.005 − 0.225 = 0.710 m. Maximum allowed overshoot 2 mm. | Peak Y = 0.710128 m, about 0.13 mm past contact.                                                                                                 |

The stress case uses raised motor speed, acceleration, grip and drive effort. The first trial with ordinary CCD reached about 36 mm beyond the contact plane transiently. Adding 50 mm predictive contact and raising the CCD subdivision limit reduced the peak error. This experiment covers one demanding geometry and approach. It cannot bound penetration for all mass ratios, angular velocities and compound shapes.

## 03B · Mechanisms and sensors

- The configured chassis remained 12 kg with extra sphere, cylinder and capsule triggers. A compound with only sensor volumes was rejected. Rotated bounds are checked against the floor, field perimeter and wall height.
- A fixed box centered at Y = 1 m with 0.16 m depth puts its near face 1 − 0.08 − 0.20 = 0.72 m from the sensor. The ray returned 0.72000 m within 0.000005 m. Reducing range to 0.5 m returned null. The touch pad reported an overlap on approach and cleared after reset.
- With the arm commanded past its normalized maximum and the slide powered into a block, the 1.6 s positions were 1.44881 rad and 0.31000 m. The bounds were 1.45 rad and 0.31 m. Tolerances were 0.005 rad and 0.0005 m. Slide counts were 138.15 ticks, consistent with 0.31 × 100 × 28 / (2π). The block moved beyond Y = 0.56 m.
- The continuous roller exceeded 14 rad of rotation in 1 s. A reversed roller retained over 12 rad/s in coast and dropped below 0.1 rad/s in brake after 0.1 s at zero command. The fixed joint held zero relative displacement.
- Full reset matched the initial snapshot exactly including positions, velocities, default commands, encoders, probe readings and empty event lists. Repeated disposal was safe and a disposed backend rejected a step.

## 03C · Replay and performance

The same 300 scheduled ticks with a physical slide produced exactly equal arrays of 301 states under two elapsed-time partitions. This includes all recorded inputs, poses, rates, contacts, probes and device data in that scene. Serialization, tick seeking, invalid imports, storage limits and the paused live clock are covered separately. Replay is saved-state review. There is no numerical integration during playback.

The headless 30 s benchmark uses nine rigid bodies, 14 colliders, three joints and one ray. After 500 short world cycles, 3,600 advances took a mean 0.042 ms each and p95 of 0.053 ms, excluding the separate recording append, rendering and export. A prior shorter warmup under different load averaged about 0.28 ms. The tick budget is 8.33 ms at real time. For these scenes a worker would introduce state transfer and scheduling costs without a demonstrated need. Retest larger scenes and slower devices before extending the limits.

A full 3,601-frame JSON recording occupied 15,122,628 bytes. This is a sample, not a fixed rate. More collisions or bodies can exhaust the 32 MiB limit earlier. The production build emits a size warning for the separately loaded Rapier compatibility module, about 4.34 MB minified or 1.67 MB gzip. Measure initial Dynamic startup and large JSON imports on classroom machines.

| Construct, run 12 ticks, dispose | JS heap after requested GC | External memory | Resident process |
| -------------------------------- | -------------------------- | --------------- | ---------------- |
| 100 cycles                       | 17.32 MiB                  | 15.25 MiB       | 275.45 MiB       |
| 200 cycles                       | 17.02 MiB                  | 15.25 MiB       | 311.31 MiB       |
| 500 cycles                       | 17.07 MiB                  | 15.25 MiB       | 345.63 MiB       |

In a separate extended run, resident memory fell from 321.81 MiB at 500 cycles to 170.53 MiB at 1,000 and reached 173.34 MiB at 2,500. These figures include runtime allocations and OS memory management. They neither demonstrate a sustained leak nor establish a memory ceiling.

Chromium with SwiftShader counted animation frames with WebGL clear calls during two seconds of turning and recording the mechanism bench after three Kinematic/Dynamic round trips. One run measured 51.3 frames/s at 1280 × 800 and 17.2 at 1440 × 900. An earlier pass measured 54.9 and 44.6 respectively. The rate varied substantially with host load. These are software-rendered submission estimates. There is no physical laptop GPU or display timing measurement. The separate Atlas library test returned to 47 live WebGL buffers after each of four replacement cycles at each size.

## Studio evidence

[Edit a collider on Atlas](collision-editor.png) · [Push a cube to the wall](physics.png) · [Operate mechanisms](mechanisms.png) · [Inspect a recorded collision](replay.png)

For physical hardware comparisons follow the [calibration procedure](CALIBRATION.md). DAISY measurements remain outstanding.
