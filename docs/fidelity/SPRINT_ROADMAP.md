# Fidelity roadmap · F1–F6

**F1 MATTER, F2 FORM and F3 ACTUATE have software checks.** F4 SYNC is next. The original Link and calibration objectives below are retained as backlog. The endpoint is an unmodified V1 autonomous entry point making decisions from simulated device observations, with physical performance checked against independent DAISY runs. [F0 audit](AUDIT.md) · [Physics](PHYSICS_REFERENCE.md) · [Hardware](DAISY_HARDWARE_MAP.md) · [Link](LINK_COMPATIBILITY.md) · [Acceptance plan](CALIBRATION_PLAN.md)

## Blockers in priority order

| Priority | Blocker and consequence | Evidence needed to close |
| --- | --- | --- |
| P0 · 1 | Local V1 fails on three drafts. Newer `1795706` fixes those but ships a mismatched `new-auto-2` target and fails planner parity. Control behavior also changed. | V1 owners select the intended revision and resolve source, asset, precision and byte-hash differences. Pin clean generation, zero pending writes/removals, registry tests, APK asset and wrapper inventory, and one nominated routine/exact revision. No invented arguments or manually edited output. |
| P0 · 2 | A wrong rear plane, centred footprint and nominal wall coordinates corrupt placement and clearance before a callback. | Surveyed Pinpoint-relative geometry, cable and side confirmation, reference transform, physical start versus seeded pose and tested positive and negative clearances. |
| P0 · 3 | All six generated programs in the newer revision fail to compile in Link. Desktop Pedro, team Pedro, Ivy, Zenith, Android dependencies and asset access differ. INIT lacks deterministic calibration time. | Reproducible trusted classpath, platform feasibility decision, controlled lifecycle tests and exact-asset loading. Include direct, method-reference and camera clocks. |
| P0 · 4 | Four motor channels, simple servo bindings and drive counts cannot represent eight motors, separate odometry, shared yaw feedback and delayed mechanism sensors. | Negotiated device coverage, solved-state measurements, sign tests, complete actuator release and a failing test for every unsupported required mapping. |
| P1 · 5 | Feed timing, propulsion, game-piece interaction, HIVE motion and scoring have no validated end-to-end model. | Matched traces, measured release states, open CELL contact and official two-ended calibration and scoring tests. |
| P1 · 6 | C270 pickup/color calibration, camera latency, low CELL transforms and independent field trials are missing. | Physical surveys, camera holdouts and V1 eligibility decisions. A route not using vision collection cannot qualify that experiment. |

Keep V1 reconciliation and measurement requests independent of field simulation. They are independent of geometry tests. Do not block diagnostic work on an unrecorded field trial. Do block claims that depend on it.

## Architectural decisions

1. **Retain one solver and one authority for time.** Core owns SI, tick identity, commands and post-solve observations. Rapier remains the Dynamic backend. Studio handles selection, placement and rendering. Preserve existing Kinematic behavior for prior profiles. An explicit pre-START phase must share the Core clock while match time remains at zero.
2. **Keep Java in charge.** Run the selected team wrapper, pinned dependencies, Ivy, Zenith and production controllers inside the supervised worker. No route interpreter in TypeScript, replacement autonomous policy, alternate Java plant, pose teleportation or script-driven score. Preserve independent physical truth, sensor data, estimates, targets and outcomes.
3. **Use explicit geometry and versioned data.** Preserve CAD and bind matrices. Define a surveyed reference point and distinct collision primitives, moving links and sensor frames. Validate old and new artifacts before replacing a world. Keep physical HIVE behavior in the headless simulation, season assessment in trusted rules and replay passive.
4. **Make unsupported behavior observable.** Distinguish required and optional device access. Negotiate incompatible protocol changes, preserve v1/v2 fixtures and fail before motion on missing mandatory behavior. Keep local source authorization, digest checks, a separate child, bounded diagnostics and wall watchdogs.
5. **Promote only measured behavior.** Isolate illustrative inputs, trace-derived calibration and independent validation. Require recorded uncertainty, provenance, retained failures and an explicit validated range. Do not change team tuning, hardware directions, vision conventions or acceptance assertions to reduce simulated error.

## F1 — MATTER · Phase 05.5b

[Software and numerical checks completed](MATTER.md) for BIOBUZZ 1.3.0. The registry, shell dynamics, passive pivots, field contacts, partial TU14 evaluator and verification fixtures are in place. All necessary and preferred HIVE outcomes reproduced on both ends of both assemblies. Field measurements and physical acceptance remain open.

## F2 — FORM

[05.5c geometry implementation and test record](FORM.md) is ready for F3 — ACTUATE development. As-built approval remains open. The original drive, Link and calibration targets below remain separate backlog items. No automatic correction of the six V1 starts.

### Reference geometry and reproduction cases

**Depends on** the F0 baselines. No working FTC bridge is required.

- Freeze the TWIN and selected V1 revisions, field archive digest, package identity and generated catalog status. Add small original numerical fixtures and an opt-in local check for the private package. Record unsupported features and distinct compile and placement failures for both V1 snapshots. Compare the two original starts and four additional starts in the newer revision.
- Define typed transforms for V1 field inches, `MotionSample` SI, TWIN world, body axes and Pinpoint reference offsets. Keep the existing demo Pedro transform separate. Test heading, velocities, mirror once, preload side and rotated supports.
- Reconcile the rear cable with the installed robot. Propose or apply a DAISY-specific explicit stowed hull only after survey, with separate deployed sweep and unknown right/height markers. Preserve the original profile. Compare physical spawn, estimator seed, actual hull clearance, footprint clearance and scoring footprint. Locate all affected consumers before any schema change.

**Exit.** Reproduce `n1291` and the 480-tick wall result, demonstrate the visible-only edit leaves collision unchanged, and test analytic contact limits for a separate measured-reference fixture in both directions. All six authored starts must reproduce the original failures with quantified offsets until explicitly reconciled. Verify a surveyed or clearly labeled synthetic valid placement. No hidden rescale or automatic correction. Publish remaining unknowns and the measurement request. If physical access is unavailable, close only software reproduction and leave as-built approval open.

### Drive and odometry evidence

**Depends on** the frame and geometry contract, measured masses, drive and pod traces for calibration.

- Establish mass accounting, effective radius, gearing, signs, point velocities and independent raw pod/IMU sampling. Characterize acceleration, tracking, braking, strafe and voltage dependence against held-out data. Extend the force model only for evidenced residuals.
- Separate shaft phase from ground travel. Cover blocked motion, pod offsets in rotation, calibration/READY, position seeding, dropped reads and stale faults. Establish the numerical convergence and stability budget.

**Exit.** Six motion sign cases, pure-rotation pod response, encoder drift at a wall, braking, mixed motion, repeatability and reset pass. Pose seed changes only the estimate. Publish measured residuals or explicitly retain provisional status. No physical drive pass without agreed bounds and held-out traces.

## F3 — ACTUATE · Phase 05.5d

[Plant, controls, device boundary, tests and missing measurements](ACTUATE.md). The earlier F3 Link proposal moves to SYNC. Its original exit criteria remain open.

## F4 — SYNC · Run the team drive path through Link

**Depends on** F1 provenance, F2 device contract and reviewed access to exact libraries. Compiler feasibility can be investigated before physical sign-off.

- Resolve desktop compatibility for the pinned Pedro snapshot and Ivy, then Zenith and its asset-loading dependencies. Separate this classpath from demo Pedro. Establish how Android-dependent calls will be adapted and what still cannot run. If required APIs are unavailable, publish the concrete failure and withhold that milestone.
- Implement negotiated drive/Pinpoint, motor configuration, map, cache, telemetry and clock semantics with tests. Define deterministic pre-START device advancement, worker yield and STOP semantics. Document worker-only clock adaptations and verify the active class and artifact hashes.

**Exit.** The original `PedroDriveTestOpMode` must compile, initialize and drive the F2 plant through its own follower, including cancellation. Verify signed path and hold corrections on both sides, lost seed writes and a slow last INIT read for the newer revision. Verify exact-version library loading and a read-only Zenith asset lookup separately. Ensure invalid digests, unsupported devices, STOP, hangs and reconnection fail safely. Raw Forward waits for turret dependencies in F4. Demo Pedro success alone cannot close SYNC.

## F4 — SYNC · Close the mechanism and release loop

**Depends on** F2 mechanics, F3 plant and negotiated Link protocol and measured joint, queue, electrical and shot traces.

- Map intake plus independent yaw quadrature, two mechanically linked transfer motors, digital full, gate PWM, paired wide-range turret, hood, flywheel, depollinator, slide and analog feedback. Represent status lights and explicitly unavailable options. Validate current and voltage source provenance.
- Extend existing transport for actual preloads, pickup, interruption, reverse, obstruction and load effects. Derive release from measured state and the solved muzzle, including chassis motion. Keep feedback generation separate from V1's readiness and feed policy.

**Exit.** Use original isolated OpModes, then `RawForwardAutonomous` with real INIT dependencies. Require measured stop and fault tests, paired command invariants, queue and gate timing, yaw branch continuity, RPM droop and recovery, slide fault and STOP behavior. Conserve piece IDs. Validate flight and miss distributions independently before claiming shooter fidelity.

## F5 — Model BIOBUZZ interactions and camera observations

**Depends on** F1 field references and F2 numerical checks. Integrated launches and extraction depend on F4.

- Measure and fit the F1 physical parameters using the [calibration plan](CALIBRATION_PLAN.md). Check independent trials of both pivots, ballast, damping, ball flight, retention, release and FLOWER extraction against the software fixtures.
- Observe tags attached to the moving structures with measured mount, timestamps, visibility and invalid frames. Exercise original Limelight conversion and correction behavior. Track C270 support separately. Implement only scored criteria with sufficient event evidence.

**Exit.** All four ends pass necessary setup and checklist tests, preferred results are reported, and held-out motion and settling errors pass the approved budget. No duplicate or interrupted tips. Test both alliances, legal entry provenance, assessment boundaries, unresolved interference, FLOWER retention, stale frames and inverted-camera rejection. Unverified criteria stay explicitly unresolved.

## F6 — Qualify the actual generated autonomous

**Depends on** F1–F5 for all participating devices, reconciled V1 bundle and independent physical trials.

- Run `NewAutoAuto` first and then `NewAuto4Auto` if those exact entries are retained by the team. Match generated Java, route bytes, configuration, nominal seed, measured spawn, preloads, field and power. Use the original full profile. Do not rewrite paths to fit. Treat `PollenAuto` as a separate eligibility-gated experiment.
- Trace INIT, START, the 29 s team deadline, 30 s AUTO, transition and settlement. Compare command/condition outcomes, estimates, external truth, feed classifications, actual exits, tips and terminal reason. Exercise STOP, localization loss, late volley, disconnect, restart, replay and handoff expiry.

**Exit.** A reviewed evidence bundle reproduces the same tick-indexed test and confirms held-out physical error budgets and safety cases for the named routines. Report unsupported paths, unassessed rules and the precise validity domain. Full-match certification and opponent strategy remain outside scope.

## Recommendation for the next sprint

Use the [ACTUATE handoff](ACTUATE.md#f4--sync-contract) for F4 — SYNC. Keep source repair with the V1 owners. Retain the earlier placement failures and the distinction between a physical pose and an estimator seed. Physical qualification of MATTER remains a separate F5 decision.
