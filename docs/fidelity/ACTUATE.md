# F3 · ACTUATE · Phase 05.5d

Dynamic simulation of DAISY at 120 Hz. Scope is the plant and a TypeScript device boundary. The reference is the local V1 checkout at `f500ad2`, including IntakeSubsystem, TransferSubsystem, TurretSubsystem, TurretControl, ShooterSpeed, GateSubsystem, DepollinatorSubsystem and LinearSlideSubsystem. See [hardware evidence](DAISY_HARDWARE_MAP.md#port-and-mechanism-map) and [FORM stations](FORM.md#f3-handoff). The code and assets in V1 are unchanged. No as-built qualification.

## Reproduction

With Node 24 and an authorized original export, choose new private filenames outside Git.

```sh
node examples/daisy.mjs "$HOME/Downloads/DAISY.twin" /private/tmp/DAISY-ACTUATE.twin /private/tmp/DAISY-ACTUATE.scenario.json
pnpm exec vitest run apps/studio/src/actuate.test.ts apps/studio/src/daisy.test.ts
pnpm dev
```

The converter accepts the F0 digest only. Without output arguments it verifies the asset, three animated vertices and four shots headlessly. The optional last file stages four existing GARDEN POLLEN at 84 mm pitch in a synthetic lane on the original BIOBUZZ field. No additional balls. Earlier FORM files remain geometry-only. Regenerate from the original to enable F3. Neither private package belongs in Git.

1. Import the new robot under Build, validate and apply. Choose environment, import the scenario and load the field. Use Dynamic, Physics and F to focus. Scroll horizontally for the intake and descorer. Hide robot meshes in Diagnostic layers to see inside.
2. Set intake power +1, Transfer power +0.70, Gate open 0 and Target RPM around 3100. Play. The first sphere starts in physical reach. Drive slowly forward about 0.25 m for the rest. Practice shows IDs and capacity. The raw sensor can pulse while a ball passes.
3. Set Gate open to 1 to feed. Turret 0.5 aims right, increasing turns CCW. Hood travel lowers elevation. Record before starting to review launch markers, free flight and collisions. The default right-facing shot can clear the perimeter. F1 has a finite floor, so an escaped ball can continue falling outside the arena.
4. For purge, close the gate and reverse both intake and transfer to −1. For a FLOWER trial, start with the mechanism clear. Descorer 0 lowers the bar and 1 stows it. Strafe tangentially under the middle ring. See the test fixture below. Pause, disconnect and blur release Studio roller power and gate demand. Reset reconstructs bodies, actuator phases, zero references and inventory.

## Plant and evidence

[Profile and parameter registry](../../apps/studio/src/daisy.ts) · [Core contract](../../packages/core/src/rollers.ts) · [Rapier transport](../../packages/physics/src/rollers.ts). The optional versioned roller feed and generic conveyor are mutually exclusive. Both use the same body registry, sweep and outlet checks, inventory and replay. Numbers below are model inputs. Estimated values are editable through the profile before world construction.

| Assembly | Evidence and reduction |
| --- | --- |
| Intake n746/747 | 1620 RPM and 10T to 8T give 212.06 rad/s about −X for positive power. The 40 mm rigid core supplies normal contact. The 48 mm compliant surface advances analytically because the solver capped free spin at about 94.25 rad/s in a 120 Hz trial. Effective inertia uses half the link mass times rubber radius squared. Estimated stall torque 0.22 N m. |
| Linked stage | F2 clearance polyline in the centered frame from floor to n348. Six 32 mm roller stations n1046/49/52/55/58/1163 with opposed return-side spin. One stage coordinate. Estimated equivalent free speed 5800 motor RPM, reduction 5, torque 0.6 N m, inertia 0.00028 kg m² and traction 0.62. The reduction is a fit parameter. Shaft-to-port mapping and actual gearing remain unknown. |
| Entry and storage | Require positive demand, inward surface motion, a catalog POLLEN sphere within 0.1 mm diameter tolerance, center inside the 134 mm aperture after radius allowance, low enough for floor entry and within radius sum of the solved intake axis. Sweep to the handoff at 83 mm along the guide. Center lateral offsets over 40 mm. Estimated gate stop 330 mm and 79 mm pitch, four slots from Java design intent. |
| Gate and hood | MINI+ reverse, 100° in 0.15 s at rated 6 V, pass at full travel. MAX+ hood 2:1, 0–30° at half 521.74°/s. No additional controller delay. Gate pivot, actual hood angle and moving slide group remain unverified. These channels use scalar travel and diagnostics without speculative CAD bindings. |
| Turret and slide | CAD −Y exit rotates +π/2 at robot-right home. Unwrapped feedback tracks ±194.414° across the seam. Position target bounded by software, force-limited servo, no wrapped Rapier hard stop for that joint. MAX+ slide shaft saturates at 0 and 700° from INIT. Inverted 3.3 V analog wraps once per turn with assumed zero initial phase. No inferred blocker height. |
| Shooter | 72 mm wheel n349/365/367, 20T to 28T, 28 counts per motor revolution. Team-reported maximum 4700 output RPM at 14.05 V. Estimated inertia 0.00016 kg m², output stall torque 0.22 N m, float time constant 2 s, slip 0.44, energy efficiency 0.65, spin fraction 0.55. Nominal elevation atan2(138,68) from the clearance ray is a hypothesis. Java hood labels and measured setpoints do not measure flight. |
| Depollinator | Solved F2 bar n1527/1531 and arms n1532/1534. Map V1 home 30° and deploy 150° linearly onto the provisional 2.48 to 0 rad hinge. Rated shaft rate scales by the same ratio. No special extraction force. The 6 mm tip discrepancy, intermediate sweep, mounting offset and 120° linkage remain unsurveyed. |

The motor update integrates a linear torque versus speed curve with time constant inertia × free rate / stall torque. Zero power brakes except for the floating shooter. Obstruction reduces modeled stage and intake free rates threefold on the next tick. The optional bench velocity command uses proportional correction. Production Java supplies raw power.

Captured bodies stay kinematic inside the guide, with loose-piece contacts and swept checks against fixed and hinged structures. Path distance follows signed surface speed. The leading ball constrains the rest, and the order reverses for purge. Velocity at each chassis point predicts one tick of carrying motion. A blocked sweep holds motion. If the chassis leaves a trapped ball by more than a diameter, release it when clear. Reverse and lost grip use inventory action `place`. Internal compression, payload reaction on the chassis and a deformable pinch are omitted.

At the yaw pivot the guide turns toward a tangent contact on the solved wheel, with 1 mm clearance. Require an arrived ball, forward stage, rotating wheel and clear exit. Arrival tolerance is 3 mm plus one tick of local motion. Ball speed is rim speed times (1 − slip), capped by available energy. Ball angular speed is spin fraction × speed / radius. Subtract translational plus shell rotational energy divided by efficiency from the wheel. Restore the same dynamic body with turret point velocity plus launch velocity. F1 gravity, drag, CCD and contacts take over. Only the existing season evaluator awards points.

## F4 · SYNC contract

After validating the robot and session, call `readDaisy(sim.state)` once for tick N, then `driveDaisy(sim, demands)` with a full logical frame and apply drive powers before the single Core step. These pure TypeScript adapters live with the profile. Validate paired channels before mutation. Observe the next solved frame at N+1. Retain current SDK command echoes separately from simulated travel.

| V1 inputs or outputs | Core channel or observation |
| --- | --- |
| intake_motor power | intake [−1,1]. Its quadrature counts and speed belong to yaw at 8192 × 122/40 ticks/rev. The joint shaft rate is intake motor motion. |
| transfer_motor_1 and transfer_motor_2 | Equal signed power through transfer. Motor 1 ticks and ticks/s. Do not infer a second independent encoder. |
| distance_sensor | Raw active HIGH from a 100 mm estimated −X ray at n1272 intersecting solved spheres. Leave 0.5 s confirmation and run-on to Java. |
| turret_motor | flywheel signed power or bench speed in [0,1] × maximum RPM. Last command wins. Return motor ticks and ticks/s. Keep fusion control and readiness in V1. |
| turret_servo_1 and turret_servo_2 | Equal normalized logical position, negative yaw sign around 0.5. turret [0,1] spans the full unwrapped software interval. |
| turret_pitch, gate_servo, depollinator | hood [0,1] from (logical − 0.5 − 42/355) × 355/60. gate [0,1] from (0.5 − logical) × 355/100. descorer [0,1] from (150 − logical × 355)/120. |
| slide_servo, slide_encoder | slide signed power, measured model shaft phase in volts. Limits and physical servo positions are diagnostics. |

F4 must negotiate actual capabilities in both Link endpoints, preserve direction and PWM conventions, pair checks, snapshot identity, INIT and STOP semantics, bind encoder reset offsets and support hardware caching. Use Core neutralization with servo hold references on loss of ownership. Current sensing, voltage under load, actual slide zero, LED behavior, Pinpoint, cameras and Java integration remain open. Do not supply constant successful readings. The F0 start-placement and source compatibility issues remain separate.

## Verification and limits

[Regression cases](../../apps/studio/src/actuate.test.ts) exercise actuator ramps, independent yaw and reversal, gate travel at tick 18, alias rejection, 30/144 Hz partitions, deterministic reset, a 4 mm inlet obstruction, idle wheel jam, purge, moving four-ball volley, minimum center spacing, energy loss, recovery, spin, gravity, shot direction, replay and zero automatic points. Post-step launch angle tolerance is 0.05 rad with gravity and drag active. A higher speed command must yield over 1.5× launch speed for a 0.5 to 0.8 target change.

The red side FLOWER fixture starts facing +X, 365 mm below the center in Y, deploys for 65 ticks and strafes left at 0.32 for 215 ticks. At 345 mm X separation the bar contacts the bottom POLLEN and moves it over 150 mm. At 380 mm it misses with under 2 mm drift. An intervening rigid barrier stops deployment. This is one simulated alignment. F5 needs measured stow and sweep, drive loads, optical threshold and latency, current traces, roller compression and transit, actual gate location, hood and release pose, wheel inertia, spin-up, droop, recovery, ball spin and held-out shot and extraction distributions. No real robot or match qualification.
