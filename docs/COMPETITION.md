# Phase 05B · Single-robot competition practice

TWIN is an independent practice tool. Its score covers the selected alliance's GARDEN, HIVE and FLOWER checks and the modeled robot's LEAVE and PARK. A supported award means the simulation met the checks below. Only event officials can decide a competition score.

![Relay after the fourth ball entered the red GARDEN](relay-practice.png)

## Reproduce the shot

1. Start `pnpm dev` with Node 24. Open **Build → Open Relay example** on the procedural chassis. With a CAD draft, save your work first and select **New**. Relay uses original procedural geometry, four drive motors and two servo links.
2. Inspect **Physics → Piece transport**. Green shows the oriented intake box. Dashed paths lead to the storage slots. Gold indicates the outlet and launch direction. Choose **Next · Validate → Apply & simulate**.
3. In **Practice**, select **Prepare trial**. This loads BIOBUZZ 1.3.0 in free mode with the red robot facing +Y at (1.34, −0.65) m. The trial moves one existing ball from the red GARDEN to (1.34, −0.17) m. It deliberately starts away from the wall and uses loose pieces only. It is a shooting drill, with no claim of legal match setup.
4. Select **Initialize match → Run & record**. Relay drives using virtual wheel powers. Its two gates receive normalized servo targets. It brakes before release. Watch the estimate update when the ball reaches the corner. Wait for completion for assessed points. At 2× playback an uninterrupted match takes about 79 wall seconds. Space pauses simulation time. R restarts the selected setup.
5. In **Replay**, choose the launch or a GARDEN award. Select **garden-red-4** in the recorded body selector to see the piece and its physical state. **Export run** saves the clip. **Reset to free** returns to untimed driving. **Physics** lets you set the gate commands manually during free driving and TELEOP.

![Builder with Relay's capture box and transport controls](relay-builder.png)

### Headless and Java alternatives

Run `node examples/competition.ts` from the repository root. Add `--short` for eight seconds of motion or `--export` to write a new `relay.twinrun`. The [headless example](../examples/competition.ts) uses the same [control program](../apps/studio/src/relay.ts), Rapier and scoring code as the browser. It prints observed ticks, coordinates, events and recording cost.

After **Prepare trial**, optionally initialize the timed match and open **Link** instead of starting the built-in controller. With JDK 21, review [RelayAuto](../examples/relay/RelayAuto.java), run `./link --trust-project examples/relay`, connect with the local token, authorize, list, select **labs.RelayAuto**, compile, enable recording, INIT and START. Keep the Link panel open during execution. See [Studio Link](LINK_STUDIO.md) for trust and lifecycle details.

RelayAuto is an iterative simulation example using one loop per 120 Hz tick. It uses frontLeft, frontRight, rearLeft, rearRight, collector and feeder. Never use the loop count as a timing reference on a physical robot. The demonstration supports Java servo commands through protocol 2. Additional motor-driven joints work from Studio and Core. They remain outside the Java motor mapping.

In free mode stop Java explicitly. In timed practice Studio accepts an Autonomous project, sends neutral gamepads and requests STOP after AUTO. STOP releases ownership. Resume simulation explicitly to advance the transition and drive TELEOP manually. A timed recording can continue across this handoff. INIT always resets the run, so there is no automatic switch to a second Java OpMode. Legacy drive demonstrations stay in free mode.

## Rules and evidence

The [season manual index](https://ftc-resources.firstinspires.org/ftc/archive/2027/game) and [combined team updates](https://ftc-resources.firstinspires.org/ftc/archive/2027/game/tu-combined) were checked on 2026-12-18. The evaluator identifies itself as **FTC-2027-TU14**, based on [Game Details §10 TU14](https://ftc-resources.firstinspires.org/ftc/archive/2027/game/manual-10), issued Dec 17. Point adjustments come from Table 10-2. Zone geometry uses [ARENA §9 TU06](https://ftc-resources.firstinspires.org/ftc/archive/2027/game/manual-09) and the [05A field audit](ENVIRONMENTS.md). The implementation is in [competition.ts](../apps/studio/src/competition.ts).

| Coverage | Source | Simulation check |
| --- | --- | --- |
| Clock | §10.4 | 30 s AUTO, 8 s transition, 120 s TELEOP. Boundary ticks 3,600, 4,560 and 18,960. Manual drive is locked during AUTO. The clock follows simulation ticks. |
| LEAVE · partial | §§10.5 F, 10.5.4, 10.5.5 | +3 at AUTO end for a moved robot starting at the perimeter whose oriented chassis envelope clears every wall by over 1 mm. |
| PARK · partial | §§10.5 F–G, 10.5.4, 10.5.5 | +5 independently at AUTO end and TELEOP end for a moved footprint overlapping its own loading zone, including partial overlap. A separating-axis test handles rotated footprints. Motion uses a 1 mm translation or 0.001 rad rotation threshold relative to spawn. Attachments, individual contact surfaces and robot legality are outside both robot checks. |
| GARDEN · supported free spheres | §§10.5 E, 10.5.3, 10.5.5 | +1 per unique free POLLEN or NECTAR intersecting the selected alliance's GARDEN at rest at match end. Ball color and who moved it do not affect credit. The projected circle must reach the rectangle, including at corners. Initial pieces count. Earlier entries and exits affect only the live estimate. |
| HIVE · partial | §§10.5 A–C, 10.5.1, 10.5.5 and [G417](https://ftc-resources.firstinspires.org/ftc/archive/2027/game/manual-11) | +20 once at opposite damper contact after an observed release, upward mouth crossing and CELL or contents contact. Completion before TELEOP counts in AUTO. Interference or missing provenance requires review. At final rest each free piece with center in the raised CELL adds 2. |
| FLOWER · partial | §§10.5 D, 10.5.2, 10.5.5 and [G410, G418](https://ftc-resources.firstinspires.org/ftc/archive/2027/game/manual-11) | A free ball must intersect the finite scoring cylinder at rest with evidence of setup or top entry. Lowest qualifying NECTAR gives its alliance +5. Highest qualifying NECTAR gives its alliance +2 per qualifying ball. Early entry flags review and still permits points. Missing entry evidence withholds the affected stack. |
| Other exclusions | §10.5.5 and §11 | No human-player allowances, penalty or foul assessment, referee judgment, ranking points, other robots or opponent strategy. Staging NECTAR is manual practice setup. |

The rest check requires 30 consecutive ticks below 0.01 m/s chassis speed, 0.01 rad/s yaw, 0.02 joint units/s, 0.02 rad/s on the selected HIVE and 0.02 m/s for free in-play balls. It ignores spin and balls below the floor. These thresholds are simulator choices. If needed, motion can settle for up to five additional simulated seconds with control disabled. Timeout leaves the final rest awards unassessed and unresolved. Held pieces are excluded and flagged for review. The live estimate combines existing awards and current GARDEN occupancy. It makes no prediction of future robot points.

Events store integer ticks at 120 Hz, action, target, piece ID when relevant, alliance, ruleset, status and point delta. Period and transport observations carry zero points. Only supported awards change the total. Repeated samples at a boundary cannot add a second award. A local field with changed contents or ruleset receives no evaluator. The application never executes imported rules.

## Physical assumptions

[ARENA §9.8 TU06](https://ftc-resources.firstinspires.org/ftc/archive/2027/game/manual-09) identifies polyethylene balls and nominal diameters. [AndyMark's scoring element specifications](https://ftc.andymark.com/products/biobuzz-scoring-elements?variant=47194281214124) list the two weights. The [POLLEN preview pack](https://andymark.com/products/ftc-2026-27-game-preview-pack) independently identifies the smaller weight. The conversion uses 0.45359237 kg per pound.

| Piece | Diameter | Listed weight | Modeled mass |
| --- | ---: | ---: | ---: |
| POLLEN · am-5851 yellow | 0.07112 m | 0.055 lb | 0.02495 kg |
| NECTAR · am-5852 red or blue | 0.09144 m | 0.091 lb | 0.04128 kg |

These are nominal catalog values. Each tagged sphere uses thin-shell inertia, standard gravity, CCD, estimated Coulomb friction, support-dependent rolling resistance, angular damping and quadratic drag. Spin lift defaults to zero. See the [F1 parameter registry and verification report](fidelity/MATTER.md) for assumptions, uncertainties, tested impacts and calibration tasks. Shots can go over a wall. No out-of-bounds replacement or foul is inferred.

Field JSON controls size, mass, friction and restitution. Changing the field disables bundled scoring. To try NECTAR with scoring enabled, open the field chooser, select a tray ID under **Move piece or stage NECTAR** and set both coordinates inside the field. The original tray occurrence is replaced once. Unstaged reserves remain visual. Initial CELL contents are dynamic in All staged. Existing setups without piece metadata still load as legacy props.

### Transport and calibration

The [intake and conveyor](../packages/physics/src/transport.ts) support tagged loose spheres up to 100 mm in diameter. A ball center must stay in the yawed box continuously while the gate meets its threshold. Motor input uses command × joint direction × requested direction. Servo input uses the normalized command. The approximation does not wait for solved shaft position. A powered feeder advances the oldest stored piece. Removing power pauses feeding. The original body moves continuously on a kinematic path during transport. Transfer to storage completes once latched. Slots are spaced 105 mm apart. Internal contacts, payload reaction and changes to chassis inertia are omitted.

The path is checked against fixed obstacles when capture and feed begin. Sweeps do not model a robot subsequently driving a held piece through a structure. Release waits for a clear outlet inside the field. Placement inherits the chassis point velocity. Launch adds a configured velocity in the robot frame. Positive azimuth turns left from +Y and positive elevation points up. Once released the sphere is dynamic again.

Relay uses estimated 50 ms dwell, 320 ms transfer, 250 ms feed and a 2.5 m/s exit speed at 0.35 rad elevation. For calibration, measure the capture box, outlet, gate commands and transfer times on a team mechanism. Record side and overhead video against known lengths. Fit initial velocity and direction from the first free-flight samples, then test a separate set of shots and impacts. Use **Speed source → Measured** only for documented exit-speed data. This label is a user declaration. See [calibration guidance](CALIBRATION.md). No authorized DAISY geometry or measured traces were used.

![Playback at the release tick](relay-release.png)

## Phase 05B baseline · December 18, 2026

For the current field, see the [F1 verification results](fidelity/MATTER.md#reproduction-and-performance).

The initial suite passed 105 tests. Phase 05A geometry, clearance, mirrored starts, local scenario, contact, reset, field swaps and sandbox checks remain in the suite. With the revised lighter ball, a 3 rad/s FLOWER arm pulled the bottom ball toward the robot and scattered an additional ball along the wall. Tests preserve the earlier 40 g case, check the new scattering trajectory and repeat the pull at 2 rad/s. These are modeled results.

| Reference trial | Observation |
| --- | --- |
| Capture and storage | The same garden-red-4 body was acquired on tick 57 and stored on 96. Robot Y changed from −0.65 to about +0.05 m. |
| Release and flight | Feed began on 231. Release occurred on 261. The ball center peaked at 0.27647 m. After 20 free ticks the vertical coordinate was within 5 mm of the undamped gravitational arc using the first post-release state. A separate 15 m/s low shot registered a north wall contact and stayed inside. |
| Scoring | The ball entered the red GARDEN on tick 365 and rested near (1.340, 1.740, 0.035) m. No entry points were awarded. At tick 18,960 the total was 4, including the other three initial balls. This custom start earned no LEAVE or PARK. |
| Recording | The full timed trial round-tripped 1,585 frames in 12,263,076 bytes. Reopened the export in Chromium, selected the final award and inspected the same ID. Timed runs retain 10 Hz samples plus exact competition event frames. Free clips retain 120 Hz. Both stop at 3,601 frames or 32 MiB. Very busy matches can fill the buffer early. |

![Full match replay with four distinct awards and the selected POLLEN at rest](relay-score.png)

On macOS arm64 with Node 24.18.0, the headless trial averaged 0.072 ms per adapter step with 0.145 ms at the 95th percentile. The separate all-staged field benchmark reported 29 bodies, 89 colliders and foot contact at tick 82, averaging 0.104 ms per step. These samples exclude the renderer, Java, scoring and recording. The sandbox lifecycle benchmark reported 17.32, 17.05 and 17.23 MiB heap at 100, 200 and 500 worlds. Resident memory rose from 277 to 340 MiB. No long-term memory or frame-rate guarantee follows.

- `pnpm test` passed 116 tests in 15 files, including [scoring fixtures and transport tests](../apps/studio/src/competition.test.ts). `pnpm lint`, strict TypeScript and `pnpm build` passed. Vite warned about chunks larger than 500 kB.
- The offline JDK 21 Gradle clean build passed including runtime checks. All 17 `pnpm link:test` integrations passed. [RelayAuto integration](../tests/project.integration.ts) compiled and ran 500 real callbacks through both servo mappings, verified the five piece events and checked release on STOP. The optional external team gate and physical hardware were not run.
- `TWIN_LINK_E2E=1 pnpm e2e` passed 54 Chromium checks in 4 minutes across 1280 × 800 and 1440 × 900. The [Studio trial](../tests/competition.spec.ts) checked the physical shot, estimate, replay at tick 261, reset and return to free mode. Screenshots from both layouts were inspected. The full-match file was separately imported and checked at the final GARDEN event.
