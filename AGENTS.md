# Working on TWIN

TWIN helps robotics teams build, run and inspect a virtual robot before committing to hardware. Keep the first drive immediate and the engineering results explainable.

## Boundaries

- Read [ARCHITECTURE.md](ARCHITECTURE.md) before changing the model or data flow. Core owns timing, hardware, command processing, validation and the selection of a single motion solver per tick. Keep it runnable in Node without React, Three, Zustand, DOM globals, timers or a renderer.
- Studio owns input devices, wall time, presentation state and geometry. Feed device-independent commands into Core. Sample snapshots for display. Never advance the simulation from a render callback.
- Prefer a small explicit interface with a real caller. Create packages only when they own working functionality. Keep TypeScript strict and update the pnpm lockfile for dependency changes.

## Correctness

- Use SI units internally. Keep field center at the origin, +X toward red, +Y forward at zero heading, +Z up, positive yaw counterclockwise. Body commands are forward, left and CCW. Wheel order is FL, FR, RL, RR. Convert to Three coordinates and display units at the Studio boundary.
- Advance fixed ticks. Reproduce bugs with tick-indexed input and explicit initial state. Keep inputs bounded, angular phases continuous and the kinematic envelope inside the field. Measure Dynamic contacts against geometric limits with solver tolerances. Document numerical tolerances, timing policies, model assumptions and calibration evidence.
- Preserve deterministic headless execution. Distinguish measured, simulated and commanded quantities. Do not imply physical accuracy without validation.

- Keep the full drive path shared across keyboard, standard gamepads and scripted scenarios. Clear pending commands on pause, reset, disconnect or focus loss. Require neutral gamepad rearming. Test state transitions and direct motor commands separately.
- Validate the complete v1 profile before mutation. Version incompatible changes explicitly. Chassis mass belongs to the Dynamic body once. Use zero density for additional volumes and count each link and prop independently. Document calibration data separately from illustrative settings.
- Maintain the 120 Hz fixed tick, 20 Hz bounded CSV history and independent UI publication schedule. Keep CSV units and wheel order stable. Use actual constrained pose for movement metrics. Check identical scenario outcomes with different elapsed-time partitions.

## Workspace

- Keep the viewport central. Follow the 10100 Labs tokens in apps/studio/src/tokens.css. Use Paper and Ink surfaces, square controls, Manrope for prose and JetBrains Mono for labels and measurements. Reserve signal orange for the primary play action or running state. Preserve functional alliance colors. Reuse CSS custom properties and CSS Modules.
- Every visible control must act on real state. Never add dummy controls, synthetic telemetry or decorative motion. Provide typed validation, understandable errors and clear selection feedback.
- Preserve keyboard navigation, visible focus, accessible names, text equivalents for color and viewport selection through Explorer. Respect reduced motion, avoid stealing text input and clear drive keys on focus loss.
- Keep ordinary student laptops in mind. Reuse geometry, release resources, minimize per-frame allocations and bound histories. Keep panel updates separate from rendering and render on demand when possible.

## Checks and documentation

- Use the root commands in [README.md](README.md). Add focused Vitest cases for model changes and Playwright scenarios for interactions. Test transforms, saturation, pause, reset, reproducibility and boundaries when touching integration. Keep failure cases as regressions.
- Run type checking, lint, unit tests and production build for code changes. For UI changes run browser tests and inspect 1280 × 800 and 1440 × 900 screenshots. Report skipped checks and any limitations.
- Update README for commands and gestures, architecture for contracts and assumptions, roadmap for scope, and [third-party notices](THIRD_PARTY.md) for new assets. Record provenance and redistribution terms before including assets.

## Robot Builder

- Keep v2 definitions with optional physics v1 and calibration data serializable in Core. Preserve the v1 drive contract. Validate before saving, applying or restoring. Map hardware slots into wheel order only at the simulation boundary. Test v1 migration and compare all six scenarios tick by tick.
- Keep imported source bytes and bind matrices immutable. Edit draft data, render a clone and retain references by asset digest and node ID. Test nonuniform parents, pivot rotation, normalization, hidden groups and failed imports. Keep visual measurements advisory.
- Never resolve asset-provided network paths. Bound resource use before decoding, verify the asset and node table on restore, and release obsolete geometry and materials. Preserve the active project on errors or cancellation.
- Test import through drive, reload and transfer in a fresh browser context. Check repeated deletion and GPU buffer counts. Regenerate only original fixtures. Document rights before adding any team CAD.

## Physical simulation and replay

- Keep `@twin/physics` headless. Pin the tested Rapier version. Initialize WASM once, validate before world replacement, free the event queue and world, and test repeated reset, replacement and disposal. Persist stable IDs and names. Engine handles stay inside the adapter.
- Core calls one backend step per tick. Dynamic pose and velocities come from the solved world. Never combine position integration, wall clipping or velocity overrides with force control. Measure sensors after contact resolution. Separate drive effort, motor encoders, actual motion, contacts and wall-clock costs.
- Use small collision primitives independent of CAD. Test mass, axes, parent order, filters, invalid configurations and joint limits. Preserve the wall, glancing, pushing, rolling, ray, touch, coasting, CCD and partitioned-input regressions. Run `node --expose-gc examples/physics.ts` for solver or lifecycle changes.
- Keep the 120 Hz run format versioned, validated and bounded, separate from the 20 Hz CSV. Scrubbing must leave live world, commands and history paused and intact. Test both modes, import failures, event seeking and return to the live tick. Record benchmark conditions and [calibration provenance](docs/CALIBRATION.md).

## TWIN Link · Phases 04A–04C

- Keep the companion optional and independent of pnpm. Build with JDK 21 and the pinned Gradle wrapper. Run the [Link checks](README.md#development) for bridge, simulation ownership or Java changes, including the opt-in Chromium connection test for Studio changes.
- Keep Core authoritative. Bind one fresh session at tick zero, check snapshot identity before accepting replies, batch all four drive motors, and advance exactly one manual tick only after a valid loop. Cancel on control changes. Preserve ordinary pause and historical samples. Test emergency neutralization, child termination and reconnection with real Java.
- Keep launch authorization local and explicit. Never accept code, paths or arbitrary command arguments over the wire. Use loopback only, exact origins, fresh private credentials, bounded input and logs, watchdogs and a separate worker JVM. Only run trusted programs. Keep credentials out of URLs, storage, fixtures and screenshots.
- Update [both protocol implementations and the contract](docs/LINK_PROTOCOL.md) together. Document the [supported FTC subset](docs/LINK.md) and reject unsupported operations. Never add fallback measurements or a parallel Java physics model.
- Keep the v1 single-file Studio demo and the [v2 project contract and manifest](docs/LINK_PROJECTS.md) distinct. Test both. Track source discovery, actual compilation and verified behavior separately. Use only launcher-authorized local sources, temporary copies and controlled javac with annotation processing disabled. Never run team builds. Keep external project tests explicitly opt-in.
- Derive mappings from RobotDefinition and live Core devices. Preserve stable IDs, typed failures and the difference between targets and readings. Test physical results with the compiled A–E examples and release both drive and joint commands on all termination paths.
- Keep linear callbacks cooperative on their own worker thread. Advance supported timers only with Core ticks. Exercise STOP before START, during sleep and during unresponsive code. Retain the wall-clock lease and child watchdog even when paused.
- Keep [Studio Link](docs/LINK_STUDIO.md) inside Simulate. Use the same Simulation, robot library, scene selection, recorder and replay. Show the active command source and keep STOP accessible across all Link tabs. Closing the session, changing workspaces or losing focus must retire Java control.
- Preserve explicit terminal source selection and Studio authorization. Display shortened project labels. Never save credentials, source files or arbitrary local paths in recordings. Validate Java metadata on import and keep replay independent of executable code.
- Run `TWIN_LINK_E2E=1 pnpm e2e` with the built JAR. The isolated preview uses 4178 and 10101. Check real Java movement, failure recovery, actuator release, recorded events and the two laptop layouts. Leave other running launchers alone.

## Phase 05A · Competition environments

- Keep the versioned field and scenario contracts in headless Core. Season facts and original engineering geometry belong in data packages. Preserve the sandbox and robot-owned props separately. Follow the [reference and verification record](docs/ENVIRONMENTS.md).
- Record drawing numbers, revisions, units, coordinate transforms, approximation limits and redistribution rights for each new field. A new package must use bounded local primitives and inert metadata. Never evaluate a ruleset or follow a path from a package.
- Test both alliances, rotated links, wall clearance, actual contacts, reset, failed replacement and return to the sandbox. Include an imported robot, replay and Link cancellation in browser checks. Run `node examples/field.ts` when changing field performance. Keep manual presets distinct from match certification.

## Phase 05B · Game interactions and competition practice

- Keep piece identity, gates and inventory season independent. Hold the original body, preserve slot ownership, gate every pickup and release, and test obstruction, direction, dwell, capacity, interruption and reset. Compare free flight against gravity and test high-speed collisions. Distinguish measured data, published values and illustrative tuning.
- Keep season rules in a trusted headless module. Require a known field revision. Cite the manual revision, sections, assessment times and point values in [the coverage record](docs/COMPETITION.md). Test both alliances, partial overlaps, repeated events and unresolved states. Never add provisional points into an assessed total.
- Keep the competition clock at 120 Hz. Test pause, transition, manual lockout, autonomous cancellation and full-match replay. Free recordings retain consecutive ticks. Timed recordings preserve exact competition event ticks with bounded sparse samples. Replays cannot authorize or execute code.
- Run `node examples/competition.ts`, the compiled RelayAuto integration and the Studio competition test when changing this path. Document unsupported game criteria and physical calibration gaps.

## Phase 05C · Autonomous

- Keep Core independent of follower libraries. Validate the SI v1 trajectory before preview, exchange or capture. Derive the Java path and the displayed reference from the same points. Drive exclusively through the current Link session. Never move a body to a waypoint or reset its pose from an import.
- Pin the library and source checksum. Retain its license, document clock substitutions, and exercise a real compiled worker and an unsupported configuration. New integrations must declare their coordinate transform, time units, devices and unsupported calls in the [autonomous report](docs/AUTONOMOUS.md).
- Seed encoder/IMU localization only from the configured start. Exercise signed wheel counts, angle wrap, alternate starts, drift on a blocked drive, cooperative stop, world replacement and restart. Keep ideal truth explicitly labeled. Compare the same curve twice and report tolerances.
- Run the JDK 21 build, `pnpm link:test` and the opt-in browser suite when changing navigation. Check both display sizes, compare imported recordings, and distinguish program return, guard expiry and assessed points. Retain the dense Java trace even when match frames are sampled. Never import executable logic or private team paths into a recording.

## RELAY · cross-agent development handoff

- At the start of a task, read [STATUS](docs/relay/STATUS.md), [DECISIONS](docs/relay/DECISIONS.md) and [HANDOFF](docs/relay/HANDOFF.md). Check the actual branch, HEAD, staged, unstaged and untracked files before editing. Treat RELAY as a recorded snapshot and reconcile any differences with the live tree.
- Preserve unfinished work, including untracked files. Do not discard, overwrite, stage or commit existing changes without the user's authorization. Keep task scope explicit across repository boundaries.
- Use [FIDELITY's sprint roadmap](docs/fidelity/SPRINT_ROADMAP.md) and its linked evidence for DAISY, field physics, Link compatibility and calibration. Keep private team assets local. Update the relevant source documentation when evidence changes, and reference it from RELAY.
- Every coding agent must update all three RELAY documents at the end of each implementation milestone, including partial or blocked milestones before handing off. STATUS records actual branch, HEAD, working tree, progress, tests and blockers. DECISIONS records any new or superseded architectural decisions, rationale and rejected alternatives (preserve existing decisions if none changed). HANDOFF identifies the next concrete action, files, exact checks, failures and outstanding evidence. Clearly distinguish observed results from earlier reports and unrun checks.
- AGENTS.md is the canonical persistent engineering instruction file. Other agent-specific instruction files should reference it.
