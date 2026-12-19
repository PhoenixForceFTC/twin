# F0 engineering audit · TWIN × DAISY

This is the historical F0 audit. [F1 — MATTER](MATTER.md) supersedes the fixed field and flight findings for TWIN 1.3.0 field packages. The DAISY and V1 findings remain open.

**Decision on 2026-12-18 — hold autonomous sign-off.** TWIN can test parts of a drive, move loose game pieces and run some real FTC Java. All six generated DAISY OpModes in the newer V1 snapshot fail Link compilation. All six start poses fail field clearance with the saved profile, even with pieces removed. The checked-out revision has just two of those wrappers. Both fail the same checks. Even a perfect shot cannot enter a solid CELL or tip the current HIVE. No result here establishes robot or competition performance.

| Question | Evidence and next decision |
| --- | --- |
| What can be trusted in a physics run? | [Physics and official field comparison](PHYSICS_REFERENCE.md) separates nominal, measured, derived, illustrative and missing inputs. |
| What actually sticks out behind the robot? | [CAD and hardware map](DAISY_HARDWARE_MAP.md) identifies the battery lead geometry, the independently oversized hull and the device dependencies. |
| Can the team run its code? | [Link compatibility](LINK_COMPATIBILITY.md) gives compile results, API coverage, clocks and the required execution contract. |
| How would a result earn acceptance? | [Calibration plan](CALIBRATION_PLAN.md) specifies measurements, holdouts, numerical checks and stop conditions. |
| What comes first? | [F1–F6 roadmap](SPRINT_ROADMAP.md) gives the dependencies and bounded F1 scope. |

## Evidence boundary

The source is available locally. Paths below beginning `J/` resolve under `BioBuzz10100/TeamCode/src/main/java/org/firstinspires/ftc/teamcode/`. `T/` substitutes `src/test/java`. `V1/` means the robot repository root. All other source paths are relative to TWIN. Each Java class named without a path is in its same-named `J/*.java` unless qualified. These conventions apply to all six documents.

| Baseline | What was inspected |
| --- | --- |
| TWIN `main` at `9f59d860429299ccb3e0b99db79dd15abb42bbf5` | [AGENTS](../../AGENTS.md), [architecture](../../ARCHITECTURE.md), [roadmap](../../ROADMAP.md), README, Phase 03–05 verification reports, source, Vitest, Java and integration tests. The Phase 05 work was initially present as working-tree changes and became `9f59d86` during review. Use that commit to reproduce it. History runs from `52407d4` drive through `83eef40` builder and `c8f5c09` Rapier/replay. |
| [PhoenixForceFTC/BioBuzz10100](https://github.com/PhoenixForceFTC/BioBuzz10100/tree/f500ad24783fdc922c942926e9e5973af90eae5c) at sibling `../BioBuzz10100`, `V1` commit `f500ad24783fdc922c942926e9e5973af90eae5c` | FTC SDK 12.0 fork, team Java 8. Read `AGENTS.md`, `doc/{Autonomous,FieldReference,SoftwareConfiguration,SimLoopRobotModel}.md`, team `readme.md`, `TeamCode/build.gradle`, `autos/`, deployment scripts, production and test sources. `6184c32` changed descorer travel, `83f18c4`, `ee954fb` and `5192703` added drafts, `03f28a5` changed shooting and hardware, `f500ad2` changed transfer power and flywheel tuning. Prefer current call paths and assertions to old descriptions. |
| [Newer V1 comparison](https://github.com/PhoenixForceFTC/BioBuzz10100/tree/1795706361a43e2193f403bd879bf7148b0097bb) · `1795706361a43e2193f403bd879bf7148b0097bb` | Locally available `origin/V1` was two commits ahead. Inspected `da4ea93` and `1795706` in a separate archive, including updated instructions, code, test assertions, generated classes and assets. Unless labeled otherwise, Java details describe checkout `f500ad2`. Use the [revision differences](DAISY_HARDWARE_MAP.md#revision-sensitive-behavior) before selecting a run. Neither revision is confirmed installed on DAISY. |
| Local team package and exports | `DAISY.twin`, `biobuzz v3.glb` and `biobuzz v3.step` were found outside both checkouts in Downloads. Identities, registration and reproduction are in the [map](DAISY_HARDWARE_MAP.md). No private CAD, build inputs, tokens or robot recordings are included. No installed APK, physical configuration export, weighed assembly or synchronized hardware trace was verified. |
| BIOBUZZ | FIRST's [current index](https://ftc-resources.firstinspires.org/ftc/game) identifies TU14, December 17. [Field resources](https://ftc-resources.firstinspires.org/ftc/field) and the downloaded STEP were checked independently of the older TWIN reports. See the [source register](PHYSICS_REFERENCE.md#source-register). |

## Findings by consequence

1. **The autonomous source and generated catalog disagree.** The checkout fails validation. The newer revision validates, but its checked-in `new-auto-2` path target differs by 8.5 in from the source, and the planner geometry regression fails. A generated wrapper alone cannot identify what runs.
2. **Link cannot execute the current autonomous stack.** Plain project discovery found 23 candidates and the existing gate fixture ran. All five targeted compiler probes failed. The newer revision yielded 27 candidates and all nine targeted probes failed. Missing libraries, API semantics, snapshot timing and hardware each independently block a credible run.
3. **Reference frames and the rear envelope invalidate clearance.** The saved hull spans −269 to +252 mm along the body. V1 reports −185.175 to +251.702 mm stowed. The separate 600 mm centered footprint participates in spawn checks, scoring and yaw inertia. Correcting display geometry would leave all three effects. V1's nominal half-field exceeds the CAD-based half-field by 33.68 mm. Check physical placement separately from the pose written to Pinpoint.
4. **The robot lacks a complete mechanism chain.** Its three modeled joints have no active conveyor, probes, queue input, linked feed motors, flywheel dynamics, hood actuator, Pinpoint or cameras. A servo target, intake command, estimated inventory, airborne ball and legal score are distinct observations.
5. **The field prevents the result of interest.** The HIVE openings are occupied by fixed boxes. Raised NECTAR provides no torque. The current FLOWER approximates bottom removal but lacks complete ring contact. Report only supported practice events.
6. **Calibration is insufficient for prediction.** Drive tuner coefficients and shot commands are valuable team evidence. Neither establishes the simulator's tire forces, launch state, ball contact, pivot dynamics or sensor errors. V1 also blocks camera-guided POLLEN collection while its calibration remains incomplete.

## Source integrity and entry points

### Checked-out V1 · f500ad2

`V1/zenith.json` selects `autos/`. `scripts/zenith-project.cjs::validateTeam` checks names, unique titles and classes, command requirements and arguments, registry parity, pins and reserved wrappers. `scripts/deploy-autos.cjs` generates `TeamCode/src/main/assets/autos/` and `J/zenith/generated/`. The runtime needs the matching assets. Deploy here means local generation only.

| Canonical source under `V1/autos/` | What the checkout supplies |
| --- | --- |
| `new-auto.auto.json` | `zenith/generated/NewAutoAuto.java` and asset. RED, four POLLEN, Bézier with piecewise heading and a wait. A useful first generated drive case once its start is reconciled. It still constructs FULL_ROBOT. |
| `new-auto-4.auto.json` | `zenith/generated/NewAuto4Auto.java` and asset. RED, four POLLEN, opens with an audience volley, then paths, depollinator, two bounded loads, far volleys and `stopAll`. All three volleys use `FIRE` on timeout. Loading success and physical shot outcomes need independent observations. |
| `pollen-navigation-test.auto.json` | Reserved `J/PollenAuto.java`, Test group, POLLEN_TEST, local origin, `collectPollen` for up to 28 s then `stopAll`. No duplicate generated wrapper. Calibration and camera dependencies remain. |
| `audience-side.auto.json`, `drive-to-garden.auto.json`, `farside.auto.json` | No corresponding deployed files or classes. Each uses `new-auto-2` as both name and title. In addition to the three stem errors and duplicate titles, `loadUntilFull.args.seconds` is absent at zero-based steps 1 and 6 of audience-side and 2 and 8 of farside. Both `path6` markers also omit the argument, six omissions in total. The garden draft is a single line with a placeholder note. Do not infer route intent or choose durations here. |
| `J/RawForwardAutonomous.java` | Handwritten Test entry, independent of Zenith and Pedro. It clears handoff, waits for settled odometry, commands 0.10 forward until 13 in, a fault or 6 s, then commands stop while the OpMode stays active. Actual constructors also require the depollinator and turret with vision disabled. The old `FallbackAutoController` is not the registered fallback. |

**Isolation result for f500ad2.** In a disposable `git archive` of V1, correcting only the internal names exposed the required seconds failure. Setting aside only the three unresolved drafts yielded zero Zenith errors and 21/21 tests. Local generation rewrote just the manifest, then `zenith:check` reported zero writes and zero removals. Of 11 tracked source hashes, 10 matched after LF→CRLF conversion and one already matched exactly. This explains an additional byte-level compatibility problem on this checkout. It does not resolve the missing routes. Reconcile intended titles, durations, line-ending policy and generated inventory in V1 with the team before freezing a full test bundle. Keep validation intact. V1 tracked sources and generated files were left unchanged.

### Newer V1 · 1795706

The newer snapshot resolves the three names and titles and supplies 2.5 s for all six missing load bounds. It retains the two generated wrappers above and adds four RED routines with four POLLEN apiece. `autos/temp.json` also declares `new-auto-2` but is outside the `*.auto.json` catalog. Only the six catalog entries have generated wrappers.

| Additional source and generated class | Behavior and evidence |
| --- | --- |
| `audience-side.auto.json` → `AudienceSideAuto` | Four 1.5 s volleys with `FIRE` timeout, timed loading, depollinator and a loading marker on `path6`. Zenith estimates 31.1 s. |
| `farside.auto.json` → `FarsideAuto` | Starts with a path before its first volley. Similar load and shot pattern. Estimated 34.5 s. Both estimates exceed the 29 s team deadline. Paths 5 and 6 have foot-clearance warnings at 0.92 and 0.85 in. |
| `drive-to-garden.auto.json` → `DriveToGardenAuto` | A single line to (−62.5, 49) in. The note still calls for a replacement opening move. |
| `new-auto-2.auto.json` → `NewAuto2Auto` | Three 1 s volleys, `FIRE` timeout, concurrent path/loading groups and deployment. Zenith's 23.1 s is a planner upper estimate. Check the actual completion condition and resource ownership. |

Zenith reports `COLLECT_UNDECLARED` and `EMPTY_SHOT` for audience-side, farside and new-auto-2. The ledger lacks collection evidence. This does not prove that the robot cycled empty. Compare predicted inventory, digital full, camera data, physical occupancy and actual exits.

**Reproduction.** Extract `git archive 1795706` into a clean temporary directory. Run `npm ci --ignore-scripts`, `npm run zenith:validate`, then `npm run zenith:check` before generation to detect drift. In this archive validation gave zero errors. Check requested two writes. In `new-auto-2.auto.json` `path2` ends at x = −29 inches in source and −37.5 inches in the checked-in asset. The difference is 215.9 mm. `npm run zenith:deploy` regenerated the asset and manifest locally and the next check gave zero writes and removals. `npm run zenith:test` then passed **20/21**. `scripts/zenith-project.test.cjs` rejects the planner's front extent 9.90952755905512 inches versus 9.91 inches in `autos/robot.json`. The small rounding difference and the large route mismatch are independent. Preserve both diagnostics. Select one reviewed revision, reconcile source, planner and generated assets there and verify the APK before collecting validation traces.

## Runtime and model ownership

- Studio owns wall time, controls, asset transforms and presentation. Core `Simulation.#tick` → `integrate` in [index.ts](../../packages/core/src/index.ts) produces one wheel state and selects one motion backend. Rapier supplies Dynamic pose and contacts. Studio must never drive a second clock. Keep versioned field, scenario, recording and robot definitions, the sandbox and single-file Link demonstration.
- The real route is `NewAuto4Auto.createRobot` → `BioBuzzAutoFromFile.runOpMode` → Zenith `AutoFromFile` and Ivy → `BioBuzzRobot`. INIT registers `AutonomousCommands` and seeds the follower. Each `initLoop` reads devices, attempts start refinement, applies yaw and tracks the unpowered slide. START checks the existing tuning flag and fresh localization. See the [Java trace](DAISY_HARDWARE_MAP.md#autonomous-control-path).
- During the run `periodic` reads once, handles localization and the 29 s deadline, then updates the follower. Ivy executes commands. `afterLoop` checks completion, applies latched requests, updates the slide and lights and publishes telemetry. A transient localization gap brakes drive and skips the follower update. This alone does not prove that every scheduled mechanism pauses. Test it explicitly.
- `finish`, `stopOutputs`, `terminalStop`, `RobotShutdown.stopAll` and `BioBuzzAutoFromFile`'s `finally` handle cancellation, gate closure, motor stop, camera cleanup and failure preservation. A fresh worker has no implicit cross-process `AutoPoseHandoff`. Verify its 60 s policy separately if chaining runs.
- V1's `T/AutonomousIntegrationTest.java` exercises real factories with fake ports and a controlled clock. `T/sim/BioBuzzSimHardware.java` and `BioBuzzSimModel.java` support the separate 20 ms SimLoop harness. Reuse its **assertions** for wiring and edge cases. Running that plant alongside Rapier would create two motion and time authorities. Existing TWIN Pedro examples exercise another library version and another coordinate origin.

## Checks performed

macOS arm64, Node 24.18.0, JDK 21.0.12.1, Rapier 0.21.0. Commands are relative to the indicated repository. Results are local software checks.

| Invocation or experiment | Observed result |
| --- | --- |
| V1 `f500ad2` · `npm ci --ignore-scripts`, `npm run zenith:validate`, `npm run zenith:deploy`, `npm run zenith:check` | Install succeeded. All three scripts stopped at the audience-side stem check. `npm run zenith:test` on the actual tree gave **9 passed, 12 failed** of 21. Several assertions see that earlier validation error. The isolated subset above is a different input. |
| TWIN `pnpm test` | **124/124** in 17 files, including solver, replay, field, practice and protocol cases. |
| TWIN `(cd runtimes/java && ./gradlew --offline build)` and `TWIN_TEAM_ROOT=../BioBuzz10100 pnpm link:test` | Java runtime checks passed. **25/25** integrations including real gate, Pedro examples, STOP, watchdog and termination. No generated DAISY autonomous execution in that suite. |
| TWIN `node --expose-gc examples/physics.ts` | 500 world lifecycle iterations. The 30 s example recorded 3,601 frames. Peak Y minus expected contact Y was +0.032 mm at the wall, +0.128 mm for the thin barrier and +6.949 mm in the push case. These residuals apply only to the example fixtures. |
| TWIN `node examples/field.ts` and `node examples/competition.ts` | 3,600 ticks, 29 bodies, 89 colliders, first foot contact tick 82. Relay captured at 57, launched at 261, entered GARDEN at 365. At 18,960 ticks the 4 points included three already present. This is the example robot. |
| Read-only CAD, rear-wall and start probes, direct project compilation | [Hardware map](DAISY_HARDWARE_MAP.md) and [Link report](LINK_COMPATIBILITY.md) give inputs, exact failures and reproduction. |

No TWIN production change, V1 Android build, APK inspection, installation, browser suite, SimLoop run, on-robot measurement or field certification was performed. The proposed [F1 scope](SPRINT_ROADMAP.md#recommendation-for-the-next-sprint) is deliberately limited to reproducible geometry, frames and evidence.
