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
