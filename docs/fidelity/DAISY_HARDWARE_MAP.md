# DAISY · physical assembly, Java and TWIN

F0 · [V1 and TWIN baselines](AUDIT.md#evidence-boundary) · [Link API gaps](LINK_COMPATIBILITY.md). **C** observed in source or file, **M** team-reported measurement, **D** derived, **A** approximation, **U** unverified. Baseline `f500ad2` supplies the checked-out V1 configuration. [Newer revision differences](#revision-sensitive-behavior) apply to `1795706`. Verify the installed configuration export and current wiring before claiming as-built identity.

## CAD identity and rear clearance

Local, private inputs from Downloads. The package explicitly disallows redistribution. IDs are traversal IDs for **this GLB digest only**. Use bounds and independent measurements in regression fixtures. Preserve original bytes and bind transforms.

| File | SHA-256 | Observation |
| --- | --- | --- |
| `DAISY.twin` | `68fee0ba1899fa5e9049017e26edcce5325aaad5f3f996dd95698247257711b3` | `TWINROB2`, RobotDefinition v2, config v1, physics v1, no calibration record. |
| `biobuzz v3.glb` | `833cf6b62da637171dfb85c04db0234d126aad7fbd356057f433ee9b9365d1af` | Embedded bytes match this GLB and its 1,535-node table. 1,279 mesh nodes and 882,357 triangles via `loadModel`. Match the exact export before reusing any ID. |
| `biobuzz v3.step` | `e1cba532fd8a97dd6c9b9192f0e600441fdf93039e7b76a3ae4856623746da20` | Autodesk export, 2026-12-16, AP214, 643,297,890 bytes. Package credits `pnpm step:glb`. F0 inspected STEP records and solved the GLB transforms, without re-tessellating all STEP surfaces. |

**Finding.** Root `n0 biobuzz_v3` → mesh **`n1291 3100-0012-0020`** is the only mesh reaching behind the rear plate. STEP occurrence `#74240` links parent `#7403119` to part definition `#7403715`, product `#7405971`. [goBILDA identifies this SKU as the nested 12 V NiMH battery with XT30](https://www.gobilda.com/12v-nimh-nested-battery-3000mah-mh-fc-xt30-connector/). Its holder `n1433 matrix_battery_holder` stops at −181.89 mm. The projecting portion is consistent with the modeled **lead and connector**. It is merged into the battery mesh. Its contour and the team rear measurement contradict use as a full-height rigid rear bumper. Routing on the installed robot is **U**.

- **C** Local axes in mm are +X right, +Y forward, +Z up. With saved alignment and edits, the visible bind envelope is X [−163.52, 161.85], Y [−269.49, 351.18], Z [0, 356.84]. Battery mesh X [90.43, 132.74], Y [−269.49, −45.49], Z [140.00, 183.57]. Transformed vertices in the rearmost 10 mm bin (−270 to −260) lie at X 110.1–120.5, Z 143.0–148.2. The outlier is real vertex data, independent of bounding-box inflation.
- **C/D** Excluding just `n1291` in a temporary visibility pass moves the minimum to −185.17 mm at `n1519 Component11`, a difference of **84.32 mm**. Excluding the four descorer bindings as well gives +251.70 mm front, consistent with the stowed length. That diagnostic is not an articulated stow test. Keep the battery body and mass. Prefer a corrected cable route or a separately identified flexible component after inspection. Never drop an entire battery from the physics mass budget.
- **M/D** `V1/autos/robot.json::footprint` and `shooter.robotGeometry` report Pinpoint-centred rear 185.175, front 251.702, left 160.35 mm. Right 160.35 is **assumed symmetric**. Stowed box 320.700 × 436.877 mm, centre **+33.2635 mm forward** of Pinpoint. Deployed front 357.283 mm makes 542.458 mm total. Static planner `expandedIn` intentionally omits this extension. CAD descorer bind reaches +351.18 mm. A 6.10 mm difference calls for a pose and hardware check. Raised height `heightIn = 18` is a placeholder. `drive.ts::LIMITS` caps height at 350 mm, already below the visual maximum. Physical height, side blocker sweep and cable keep-out need survey.
- **C** Saved profile 325 × 600 × 350 mm uses a centred rectangle for Kinematic motion, field placement, `competition.ts::footprint` and box inertia. The **independent** Dynamic `hull` is a 325 × 521 × 350 mm box centred at (0, −8.5, 175) mm, hence Y [−269, +252]. It extends **83.825 mm** past the team's measured rear. Its close match to the CAD outlier does not prove how it was authored. `Scene.build` consumes explicit shapes and `linkVolume`, never the triangle mesh. `PhysicsEditor.tsx` can replace solids with `footprint(doc.config)`. Hiding nodes, aligning a model or changing one box alone cannot reconcile all consumers.
- **C/A** Saved chassis 12 kg at (0, 0, 175) mm, plus 1.2 kg turret, 0.3 kg intake and 0.2 kg descorer, total 13.7 kg before payload. Chassis-only yaw inertia 0.465625 kg·m² comes from 325 × 600 mm, independent of `hull`. The force cap 96 N, torque cap 12 N·m, grip 0.85, lag 0.08 s and coast 0.65 s match starter choices. None is established as measured DAISY data.

### Reproducing the geometry results

1. From TWIN, verify the three file digests with `shasum -a 256`. Follow [library.ts](../../apps/studio/src/library.ts) `unpack`. After the 8-byte magic, read the uint32 little-endian JSON length at offset 8. Validate the definition at offset 12 and load the remaining GLB through [asset.ts](../../apps/studio/src/asset.ts) `loadModel`. Compare digest and node table before using IDs.
2. Use [spatial.ts](../../apps/studio/src/spatial.ts) `layout(model, doc)`. Saved scale 1, position (0.090175, 0.020000, 0.0519497022) m and XYZ rotation (−π/2, 0, −π). Include parent matrices and edited frames. Convert Three coordinates to robot `(x,−z,y)`. Rank visible mesh minima by robot Y. Check the extremal mesh by applying its `parts.get(id).world` matrix to each position vertex. Repeat with `edits.n1291.hidden` on a copy. `assemble` applies live link displacements separately.
3. F0 used `simulationConfig(doc)` and `new RapierBackend({...doc.physics, objects: []})` in the empty sandbox. From origin, submit forward −1, left 0, turn 0 before each of 480 `Simulation.step()` calls. Both visibility cases stopped at **Y = −1.55982077 m** with rear wall contact, consistent with −1.8288 + 0.269 = −1.5598 m. The measured rear predicts −1.643625 m under an aligned rigid rear-plane assumption. This isolates the saved hull error. No new collider was applied.
4. With `setup(biobuzz, config)` the red-centre preset loaded at X = 1.49512 m, yaw π/2. Its centred footprint touches the wall, but the hull's rear face is 31 mm short. Set `pieces = 'none'` and substitute each generated routine's start converted below. All six unique generated starts across the two snapshots were rejected by `validateEnvironment` with `Robot footprint crosses the perimeter` before a drive tick.

<details>
<summary>Reproduce the rear vertex, wall contact and placement checks with Node 24</summary>

From TWIN, export `TWIN_ROBOT` with the absolute path to the private `DAISY.twin` and `V1_ROOT` with the path to the `1795706` source archive. The snippet checks the package digest before parsing the model. It uses only local files and a temporary in-process resolver for Studio's extensionless import. The route loop reads source poses regardless of deployment status. On `f500ad2` only the first two entries have generated wrappers.

```sh
node --input-type=module <<'NODE'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { registerHooks } from 'node:module'
import assert from 'node:assert/strict'
import { validateDefinition, simulationConfig, setup, Simulation, ZERO } from './packages/core/src/index.ts'
import { initialize, RapierBackend } from './packages/physics/src/index.ts'
import { biobuzz } from './apps/studio/src/courses.ts'
registerHooks({ resolve(s, c, next) { return next(s === './asset' ? './asset.ts' : s, c) } })
const { loadModel, objects } = await import('./apps/studio/src/asset.ts')
const { layout, point } = await import('./apps/studio/src/spatial.ts')
const b = readFileSync(process.env.TWIN_ROBOT)
assert.equal(createHash('sha256').update(b).digest('hex'),
  '68fee0ba1899fa5e9049017e26edcce5325aaad5f3f996dd95698247257711b3')
const end = 12 + b.readUInt32LE(8)
const doc = validateDefinition(JSON.parse(b.subarray(12, end)))
const model = await loadModel(b.buffer.slice(b.byteOffset + end, b.byteOffset + b.length), doc.asset.name)
assert.equal(model.asset.id, doc.asset.id)
assert.deepEqual(model.asset.nodes, doc.asset.nodes)
const mesh = objects(model.root).get('n1291')
const pos = mesh.geometry.attributes.position
const world = layout(model, doc).parts.get('n1291').world
let min = Infinity
for (let i = 0; i < pos.count; i++)
  min = Math.min(min, point(mesh.position.clone().fromBufferAttribute(pos, i).applyMatrix4(world))[1])
console.log('battery vertex minimum in mm', min * 1000)
await initialize()
for (const hidden of [false, true]) {
  const d = structuredClone(doc)
  if (hidden) d.edits.n1291 = { ...d.edits.n1291, hidden }
  const { box } = layout(model, d)
  const sim = new Simulation(simulationConfig(d), new RapierBackend({ ...d.physics, objects: [] }))
  try {
    for (let i = 0; i < 480; i++) { sim.setInput({ ...ZERO, forward: -1 }); sim.step() }
    console.log({ hidden, rearMm: -1000 * box.max.z, stopYm: sim.state.pose.y })
  } finally { sim.dispose() }
}
const c = simulationConfig(doc)
for (const name of ['new-auto','new-auto-4','audience-side','drive-to-garden','farside','new-auto-2']) {
  const file = (process.env.V1_ROOT || '../BioBuzz10100') + '/autos/' + name + '.auto.json'
  let pose
  try { pose = JSON.parse(readFileSync(file)).start.pose }
  catch (e) { if (e.code !== 'ENOENT') throw e; console.log(name, 'absent'); continue }
  const env = setup(biobuzz, c)
  env.scenario.pose = { x: -pose.xIn * 0.0254, y: -pose.yIn * 0.0254, heading: pose.headingRad + Math.PI/2 }
  env.scenario.pieces = 'none'
  try {
    const sim = new Simulation(c, new RapierBackend(doc.physics, () => 0, env))
    sim.dispose()
    console.log(name, 'loaded')
  } catch (e) { console.log(name, e.message) }
}
NODE
```

</details>

## Frames and start placement

V1 `autos/field/biobuzz.field.json::frame`, `J/PedroPinpointAdapter.convert`, `BioBuzzRobot.pedroPose`, `TeleOpFieldReference.target` and `TurretSubsystem.RED_HIVE_PIVOT_X_IN` put the origin at field centre, +x audience-right, +y away from audience, positive CCW from +x. TWIN has the opposite two axes and zero along its +Y. At the **same physical reference point**, for V1 pose `(xIn,yIn,H)` and TWIN `(X,Y,h)`,

```text
X = −0.0254 xIn       Y = −0.0254 yIn       h = wrap(H + π/2)
xIn = −X/0.0254       yIn = −Y/0.0254       H = wrap(h − π/2)
```

Rotate velocities likewise, preserve yaw rate, and omit the inch conversion for metre-valued `MotionSample`. In robot axes, V1 (forward, left) maps to TWIN (−left, forward). For a TWIN pose at the geometric box centre, recover Pinpoint by subtracting 0.0332635 m times `(−sin h, cos h)` for the reported stowed box. Apply the corresponding angular point-velocity term. Do not confuse Pinpoint, chassis centre, COM, turret pivot, camera or muzzle. Red pivot −12.75 in maps to +0.32385 m. V1 +x travel maps to TWIN −X at yaw π/2. `BioBuzzRobot.mirror` handles the alliance half-turn once. [TWIN's demo Pedro adapter](../../packages/protocol/src/pedro.ts) adds a 72 in translation on both axes and cannot be used unchanged.

`new-auto` and `new-auto-4` set V1 Y = −64.71 in, H = 1.5708 rad. Converted TWIN X is respectively 0.16510 and 0.80010 m, Y = 1.643634 m and yaw approximately π. At the intended cardinal heading, Y plus the measured rear reaches 1.828809 m, **33.689 mm beyond** the 1.79512 m CAD wall. The saved centred footprint reaches 1.943634 m. Also check `new-auto`'s near-centre preload side. Survey physical spawn, preload contacts and pose initialization independently. Preserve any initial estimator bias. Never rescale routes or silently move a robot to make them valid.

**Additional starts in `1795706`.** `audience-side`, `new-auto-2` and `farside` place a side against a nominal wall. At the intended cardinal headings, |Y| = 65.687 in × 25.4 = 1,668.4498 mm. The 160.35 mm side reaches 1,828.7998 mm, **33.680 mm beyond** the CAD wall. The saved centred half-width is 162.5 mm. `drive-to-garden` faces V1 −y at Y = +64.71 in, again putting the rear about 33.689 mm beyond the far wall. These are one-axis checks using reported dimensions. Recompute rotated corners from the actual rounded headings and verify both sides physically. Neither nominal coordinates nor the saved hull prove a real robot would intersect a real wall.

## Port and mechanism map

This table preserves F0. See [ACTUATE](ACTUATE.md) for the current TypeScript device map, simulation evidence, checked-out revision and pending measurements.

Source basis — `J/readme.md` connection tables and subsystem entries, `V1/doc/SoftwareConfiguration.md`, `V1/doc/IntakeShooterTest.md`, `V1/doc/SimLoopRobotModel.md` and classes below. CH is Control Hub, EH is Expansion Hub. Node matches establish geometry only. Confirm wiring separately. The three saved links have 70 explicit turret bindings, 40 intake and four descorer. No probes or transport are defined.

| Real configuration and owning Java | CAD and saved TWIN state | Required behavior or unresolved mapping |
| --- | --- | --- |
| CH motors 0/1/2/3 `leftfront`, `rightfront`, `leftback`, `rightback`. `MecanumDrivetrain`, `BareMotorSpecifications` | `n373 drivetrain_subassy`. Wheel roles FL `n579`, FR `n415`, RL `n596`, RR `n434`. Saved `frontLeft/frontRight/rearLeft/rearRight`, directions all +1. | First two are Java fallback names. Rear aliases are `backLeft/backRight`. Prefer canonical names. Left FORWARD, right REVERSE, BRAKE, reset then RUN_USING_ENCODER. `PedroDrive` switches to RUN_WITHOUT_ENCODER. Distinguish mounting signs from SDK sign and raw shaft counts. |
| CH I²C 0 `pinpoint`, `PinpointOdometry` | `n849`, `n942` odometry groups, each shifted up about 25.45 mm by saved edits. No Pinpoint device. | Two 4-bar pods, +32/−74 mm configured offsets, X FORWARD and Y REVERSED. Need integrated pose, velocity, heading rate, raw pod counts, reset, seed and timestamped status. Drive encoders are independent. |
| EH motor 1 `intake_motor`, `IntakeSubsystem` | `n700 New_Intake_Assembly`, `n722` motor candidate, `n746` shaft. Saved intake roller rotates around X at (0,218,91) mm, 16 rad/s setting. Link marks auxiliary motor unavailable. | 1,620 RPM nominal, external 10T→8T, FORWARD, open-loop BRAKE. Current sampled every 0.05 s. No intake shaft encoder. Never reset this port to infer pickup. |
| EH quadrature 1 through `intake_motor`, standalone alias `turret_encoder`. `TurretSubsystem.update` | Feedback not bound. | REV Through-Bore V1 8,192 counts/rev × 122/40 = 24,985.6 counts/turret rev. Remove SDK direction sign. Rotation must change counts with intake stopped. Intake motion alone must not change yaw. |
| EH motors 2 and 3 `transfer_motor_1`, `transfer_motor_2`, `TransferSubsystem`, `TransferController` | `n1120`, `n1294` are motor candidates only. Shaft-to-port assignment **U**. No linked feed model. | Single mechanical stage. Both FORWARD open-loop BRAKE, one command, default +0.7, full reverse −1. Motor 1 encoder provides stage speed telemetry. Both draw current. No independent second-stage motion. |
| EH digital 0 `distance_sensor` | `n1272 3124-0001-0001` matches the documented SKU. No probe. | Active-HIGH digital threshold with no metric range output. Continuous 0.5 s HIGH confirms full, then 0.5 s stage run-on under normal loading. LOW clears immediately. Four-piece threshold is design intent pending counted validation. |
| EH servo 3 `gate_servo`, `GateSubsystem`, `AxonMiniPlus` | No independently identified gate link or calibrated aperture. | Axon MINI+, REVERSE, 355° over 500–2500 µs, 6 V injector. Logical closed 0.5, open 0.2183098592. Physical normalized open 0.7816901408. Separate travel and feed delay below. |
| EH servo 4 `depollinator`, `DepollinatorSubsystem` | `n1527`, `n1531 descorer_v2`, `n1532`, `n1534`. Saved `descorer` hinge 0–2 rad, initial 2, bar at local (0,123,−130) mm. | Axon MAX+ FORWARD, home 30°, deploy 150° (120° CW), 1 s estimated settle. Verify sign, lever arm, swept bar and linkage clearance. A 2 rad hinge and direct [0,1] servo target are insufficient. |
| EH servos 1/2 `turret_servo_1`, `turret_servo_2`, `PairedServos`, `TurretControl` | `n1 turret_v2` contains rotating and stationary components. A single `turret` servo hinge at (0,55,238) mm covers ±90°. | Locked MAX+ pair, same FORWARD direction, PWM range and position. Model one mechanism with two checked command channels. No independent movement. Real branch-aware yaw below. |
| EH servo 0 `turret_pitch` | Hood assembly not separately bound. | MAX+ FORWARD, 2:1 servo/hood, 0–30° travel from home `0.5 + 42/355`. Command reference is +15° minus travel. Tracking is estimated. Measure actual release angle. |
| EH motor and quadrature 0 `turret_motor`, `ShooterSpeed`, `TurretSubsystem` | `n349 Flywheel_SLS_inset_non-sonic`, `n365/n367 SR-FLYWHEEL-72mm` follow turret only. | 5203 6,000 RPM Yellow Jacket, FLOAT. Need voltage, encoder speed, inertia and contact losses. Wheel diameter label does not establish projectile velocity. |
| EH servo 5 `slide_servo` and CH analog 1 `slide_encoder` | No verified moving slide/blocker group. | Continuous MAX+ FORWARD with inverted analog feedback. INIT fully down, 700° shaft travel. `LinearSlideController` unwraps, checks stall, wrong-way, loop gap and a timeout of about 6.37 s. Shaft travel does not give blocker height. |
| CH USB via powered hub `limelight` | `n272 LIMELIGHT3ACAD_STEP` follows turret. | `Limelight3A` pipeline, timestamped detections, moving extrinsics, latency and invalid-frame states absent. |
| Same USB hub `webcam_1` | Logitech C270 location specified in V1. Node unresolved. | `PollenVision` needs VisionPortal, MJPEG frames, intrinsics and OpenCV processing. Calibration blocks collection today. |
| CH servos 3/4/5 `led_intake`, `led_shooter`, `led_status` | No light devices. | `RobotStatusLights` tolerates absent channels. Record explicit absence or observable positional servo outputs. No physical joint implied. |
| Hub voltage, caching, power | `n1415 3125-0001-0001` injector candidate and `n1291` battery. | `RobotLoop.begin` clears manual Lynx caches once. `TurretSubsystem` enumerates voltage sensors. Six EH servo signals use injector power per team configuration. Battery load and rail transients **U**. |

## Autonomous control path

This section traces the checked-out `f500ad2` code. Apply the changes in the [revision comparison](#revision-sensitive-behavior) when using `1795706`.

### Drive, timing and localization

`AutonomousProfile.FULL_ROBOT` constructs drive, intake, transfer, gate, depollinator, turret, shooting coordinator and lights. `BioBuzzRobot` attempts slide and webcam initialization with diagnostics, and turret vision uses optional lookup. An optional lookup never implies a valid observation. `POLLEN_TEST` narrows the capability set to drive, intake, transfer, gate and pollen camera. A path-only file using the default profile still loads the full Java dependency graph. `AutonomousCommands.register` mirrors 52 commands and 28 conditions in `V1/autos/robot.json`. `AutonomousOutputCoordinator.claim/owns` prevents expired timed actions from cancelling a newer request. Preserve Ivy resource arbitration and post-loop latches.

- **C/D** `MecanumDrivetrain.configureBareMotor` clones the SDK type. 28 counts/rev, 5,800 RPM at 12 V configured no-load, (80/20) × (91/30) = 12.13333 motor rev/wheel rev and 339.7333 counts/wheel rev, nominal diameter 104 mm. Saved TWIN uses 52 mm radius but 10:1, 360 **rad/s** motor cap and 28 counts/rev. Wheel pivot separations about 248.35 × 252 mm in CAD, saved track/wheelbase 248 × 252 mm. Confirm loaded contact geometry. SimLoop's synthetic 14 in dimensions are unsuitable.
- **C** `PedroMecanumAdapter.wheels` maps f,s,t to (f−s−t, f+s+t, f+s−t, f−s+t), rescales jointly and stops on nonfinite powers. `driveRobotCentric` uses right/CW for positive manual lateral/yaw and a strafe multiplier. Keep that separate from Pedro's direct wheel path. `PedroForesight` guards an exact-position singularity. Preserve the pinned configuration and cap of 1.
- **M** `PedroConfiguration.create` and `autos/robot.json::kinematics` record the second 2026-11-19 run. Full-power forward/strafe 75.180/58.255 in/s (1.910/1.480 m/s), braking magnitudes 75.932/112.009 in/s² (1.929/2.845 m/s²). These are follower inputs. Recheck against independent motion. The planner's 40 in/s² acceleration and 3 rad/s turn limit are placeholders. `TUNING_VERIFIED` is true by team decision. Checklist results are missing. Keep the flag unchanged.
- **C** `PedroDrive.readSensors` calls `PinpointOdometry.update` once and seeds pending pose on READY. The following sample must reflect the reference. `ready` checks finite values, reference and ≤0.10 s age. `localizationRecovering` allows up to 0.25 s from last valid sample with braking for recoverable gaps. Persistent loss faults and clears handoff. `PinpointOdometry.isSettled` requires 0.5 s continuously READY where called, including Raw Forward. Later revisions also change the Pedro seeding policy. `PedroPinpointAdapter.convert` changes metres and m/s to inches and in/s, leaving CCW radians and rad/s unchanged.

### Collection and firing

- `loadUntilFull` requests intake +1 and latched loading until confirmed full or its explicit time limit. Check cancellation and whether run-on is interrupted by command cleanup. `CompetitionShotPipeline.feed` arbitrates loading, feed, reverse, force and inhibit. `BallCounter` combines current bumps and sensor transitions for indication. A feed resets its estimate. It cannot prove a ball exited. Track physical IDs separately.
- **Gate timing at `f500ad2`.** `GateSubsystem.FEED_DELAY_AFTER_OPEN_COMMAND_SECONDS` equals 0.15 s rated travel at 6 V **plus 0.10 s**. `CompetitionFeedController.firing` supplies 0.25 s to `FiringCoordinator.update`. `configureFeedMode` selects continuous mode and timed manual handling. It does not enable `immediateContinuousFeed`. `T/AutonomousIntegrationTest.manualFeedStartsGateAndBothStagesTogetherAndAlwaysStopsThem` asserts the gate first, transfer initially zero, then both motors at the configured power after this delay. Older prose and the test name suggest simultaneous start. Check the active path at 30 ticks after gate command. The 0.12 s feed-to-exit estimate still needs a launch measurement.
- `BioBuzzRobot.createShotCoordinator` selects autonomous relocalization. `ShotPlanner.solve` checks freshness, pose frame, target, mount and profile. It uses current pose, a pivot 50.68185 mm forward and a zero planar muzzle offset assumption. Range is horizontal. Only the command bearing can use actuator lead. Readiness uses current wrapped error. `TeleOpFieldReference.target` supplies nominal raised geometry (aim height 1.51257 m). A selected side does not establish that the CELL is actually up.
- `TurretHomingController` moves home for 1.5 s then requires 0.35 s stable within 0.3° with a 5 s timeout. Start within about 120° of robot-right home. No wrong-start detection. 108:20 × 25:122 gives 1.106557 turret/servo, 392.83° total and software limits ±194.414°. Preserve `reachableYawDegrees` and physical branch continuity. MAX+ rating 0.115 s/60° at 6 V and MINI+ 0.090 s/60° are team-recorded ratings in `AxonMaxPlus` and `AxonMiniPlus`. Actual loaded trajectories are unknown.
- **M/C** `ShootingConfiguration.MEASURED_SHOT_TABLE_IN_RPM_HOOD_DEG` from Dec 16 gives (range in, output RPM, hood travel °) (12,2830,15.5), (24,2780,10), (36,2840,7.5), (48,3080,4.5), (60,3230,0). `ShotProfile.sample` interpolates and extrapolates with clamps. Revalidate after the Dec 17 home correction. Extrapolation does not extend the measured range.
- **M/C** 20T motor → 28T wheel. 4,700 output RPM at reported 14.05 V converts to 6,580 motor RPM and 3,070.667 counts/s. `CompetitionShotPipeline.configureTurret` selects encoder correction and bang-bang fusion. `TurretSubsystem.setShooterRpm` calls `ShooterVelocityTuning.fusionPower` with measured motor counts/s and voltage. Team-tuned kS 0.06, kV 0.00034500184133738, kP 0.00325, switch threshold 45 counts/s, four-ball load at 0.7 transfer. Preserve the measured table and gains. Model the plant downstream of these commands.
- `ShotCoordinator.update` checks wrapped yaw within 3°, estimated hood within 0.25°, wheel within 100 RPM for 0.15 s tight readiness, 160 RPM loose allowance. Tracking loss can interrupt feed. `PlannerVolley` observes the prior firing state. Its timeout may request manual feed when homed (`FIRE`), or skip. Late-start guard, inhibit, abort and cleanup still matter. Report forced attempts separately from ready feeds, actual exits, entries and tips.

### Vision dependency

`AutoStartRelocalization.landmarkFor` selects red audience or blue far from the seeded half. `FieldRehomeRefinement` uses five consistent frames and a bounded 0.15 m translation. `BioBuzzRobot.relocalizeStart` writes accepted estimates back to Pinpoint. `ShotCoordinator` limits ongoing field corrections to 0.5 s intervals. `ShootingConfiguration` enables field relocalization while leaving goal-observation validation false and lowered tag geometry undefined. Keep these states distinct.

`ShootingConfiguration.MOUNT` places the inverted Limelight lens 98.65073 mm behind the pivot along the turret axis, height 334 mm, pitch +49°. `LimelightObservation.robotTag` owns the optical half-turn and physical +Z into the print. Preserve raw sensor conventions, moving timestamps and `T/PhysicalLimelightFrameTest`. `V1/doc/FieldReference.md` maps red far 30–33, red audience 34–37, blue audience 38–41, blue far 42–45. A moving CELL needs moving tag poses.

`PollenConfiguration.diagnostic` records a C270 248 mm forward, 195 mm high, 15° down. Intrinsics, color and pickup qualification are incomplete. `PollenVision.CONFIG` uses this configuration. `AutonomousCommands` rejects `collectPollen` at construction when the camera is missing or calibration ineligible. Even SDK intrinsics cannot satisfy the missing pickup and color flags. Later tests must cover `PollenNavigator` wait, search, approach, collection, settling, loss, timeout and fault through `PollenPathFollower`. Never force eligibility or inject a perfect target as a camera measurement.

## Revision-sensitive behavior

Use these overrides for the [newer V1 snapshot](https://github.com/PhoenixForceFTC/BioBuzz10100/tree/1795706361a43e2193f403bd879bf7148b0097bb). Do not mix calibration or expected traces across versions. F0 inspected the assertions below without running the Android suite.

| Change from `f500ad2` to `1795706` | Effect on simulation and acceptance |
| --- | --- |
| `PedroConfiguration.create` replaces `Controller.piecewise` with `translational`, which multiplies **signed** error by the gain selected from its absolute magnitude. The team reports the pinned piecewise path lost the sign. | Treat the older drive code as a regression case. Check opposite-side disturbances and gain-switch boundaries using `T/PedroAdapterTest.pathAndHoldCorrectionsPushBackFromBothSides` and `translationalGainsKeepTheErrorSignAndSwitchAtTheTunedDistance`. Do not compensate in tire physics. |
| `PedroDrive.readSensors` waits for settled odometry, writes the pending seed, verifies readback within 1 in and 3° and retries lost writes. `BioBuzzRobot.onStart` polls for up to 1.5 s if needed. `periodic` checks its deadline before localization recovery. | A recent valid sample allows recovery for 0.25 s or while fewer than two consecutive reads have failed. Test a lost heading write, one discarded read after a slow loop and a persistent fault. See `T/AutonomousIntegrationTest.aLostStartHeadingWriteIsRewrittenBeforeTheDriveIsReady`, `oneDiscardedReadAfterASlowLoopIsNotAFault` and `startSurvivesADiscardedLastInitRead`. STOP and the match clock must still work during retries. |
| `DepollinatorSubsystem` changes home to 10°, travel to 140° CW, deployed 150°. `autos/robot.json` command summary still says 15° and 135°. Geometry metadata also rounds the measured inch conversions. | Use Java to predict commands, measure the physical sweep and reconcile the stale summary. Recheck stowed clearance, loaded travel and the 1 s estimate. Preserve the original millimetre measurements and declared symmetry assumption. |
| `CompetitionFeedController.firing` calls `setImmediateContinuousFeed(true)`. `CompetitionShotPipeline.feed` forwards the force flag. `TransferController.update` selects +1 for loading and forced feeds, +0.7 by default for ready shots. Reverse remains −1. | Continuous gate and feed commands now share one callback. Gate motion remains finite. The 0.15 s timed-feed delay applies to timed diagnostics. Check `T/AutonomousIntegrationTest.manualFeedStartsGateAndBothStagesTogetherAndAlwaysStopsThem` and `T/TransferShotFeedPowerTest.java`. The general delay statement in `J/readme.md` conflicts with the continuous code path. |
| `ShootingConfiguration.MEASURED_SHOT_TABLE_IN_RPM_HOOD_DEG` updates (in, RPM, °) to (12,2650,11.5), (24,2770,8), (36,2890,4.5), (48,3040,2), (60,3190,0). | **M** 24–60 in rows reported Dec 17. **D** the new 12 in row continues the 24–36 in line. Do not treat it as a measurement despite the constant name. Independently test below 24 in and record hood-home revision. |
