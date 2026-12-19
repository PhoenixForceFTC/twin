# F1 — MATTER · Physical world verification

Phase 05.5b · 2026-12-18 · TWIN physical parameters 1.0.0 · BIOBUZZ 1.3.0 · Rapier 0.21.0

**Ready for F2 — FORM.** Use this field to check reference frames, starts, clearance, contacts and repeatability. The margin for a successful shot on a physical field is still unknown.

| Evidence | Result | Scope |
| --- | --- | --- |
| 1. Specification verified | Nominal values checked | Standard gravity, catalog balls, published dimensions, acceptance tolerances, selected STEP placements and TU14 scoring criteria. Reduced geometry and fitted dynamics are identified below. |
| 2. Numerically verified | Passed | Analytical motion, clock partitioning, reset, collision, energy, convergence and integration fixtures on the pinned engine. |
| 3. Official calibration scenarios reproduced | 16/16 necessary and 8/8 preferred | Both ends of both HIVES in simulation. The release velocity and mass distribution are assumptions. |
| 4. Physically validated | **Open** | No field measurements, instrumented throws, DAISY trials or independent timing data were collected. No F1 coefficient has MEASURED status. |

## Registry and references

[Core matter.ts](../../packages/core/src/matter.ts) defines the typed SI record, global constants and numerical settings. [Studio biobuzz.ts](../../apps/studio/src/biobuzz.ts) owns the versioned season parameters and transforms. [courses.ts](../../apps/studio/src/courses.ts) builds inert field data for both the renderer and the solver. The same season dimensions feed the [scoring observer](../../apps/studio/src/fieldScoring.ts). Replays contain solved body states, including the two passive hinges. They do not run a second simulation.

Each record gives its value, unit, source, revision or lookup date and status. A tolerance is an absolute ± value in the indicated unit. Missing tolerance means no individual bound was recorded. SPECIFIED identifies a published quantity. DERIVED covers conversions, geometry extracted from CAD and calculations such as ideal shell inertia. ESTIMATED includes fitted parameters and numerical choices. MEASURED requires physical evidence. UNKNOWN applies to unresolved properties such as seam variation, damper hysteresis and true transverse inertia. No invented uncertainty interval is attached to an estimate.

- [CGPM, 1901 declaration](https://www.bipm.org/en/committees/cg/cgpm/3-1901/resolution-2) supplies standard gravity. [AndyMark](https://ftc.andymark.com/products/biobuzz-scoring-elements?variant=47194281214124) lists am-5851 and am-5852 product weights and diameters. Checked December 18.
- [FIRST manual TU14, December 17](https://ftc-resources.firstinspires.org/ftc/game) includes [ARENA TU06](https://ftc-resources.firstinspires.org/ftc/archive/2027/game/manual-09), especially Figs 9-8 through 9-14, [Game Details TU14](https://ftc-resources.firstinspires.org/ftc/archive/2027/game/manual-10) §§10.3–10.5 and [Game Rules TU13](https://ftc-resources.firstinspires.org/ftc/archive/2027/game/manual-11) G410, G417 and G418.
- [Field resources](https://ftc-resources.firstinspires.org/ftc/field) include the [initial assembly guide V1.0](https://ftc-resources.firstinspires.org/ftc/field/initialfieldguide), [event setup V1.0](https://ftc-resources.firstinspires.org/ftc/field/eventfieldguide) §12.3 p. 27, [checklist 26-27.3](https://ftc-resources.firstinspires.org/ftc/field/field-check) §§1–3 and [mitigation 26-27.2](https://ftc-resources.firstinspires.org/ftc/field/field-mitigation-guide) §§2–6 and Appendix A.
- The [official STEP 26-27.2](https://ftc-resources.firstinspires.org/ftc/field/field-cad-step) archive matched the [F0 source register](PHYSICS_REFERENCE.md#source-register) SHA-256. F1 reused assembly placements and checked selected part sections and bounds with the STEP reader and OCCT. The live Onshape [assembly](https://cad.onshape.com/documents/a355e772e3d24813de7852ee/w/f106353168f1f92100b81259/e/95d1e1e442b4138cccaf2d73) and [FLOWER reference](https://cad.onshape.com/documents/a355e772e3d24813de7852ee/w/f106353168f1f92100b81259/e/8f89b946e295be9c543faa08) did not expose a feature tree to the available reader. Direct comparison to that live revision remains open. The dimensions below use the published export, drawings and inspection criteria. Only original primitives are distributed.

## Units and scoring elements

The origin is tile surface center. +X points to red, +Y forward at zero heading and +Z up. Positive yaw is counterclockwise from above. STEP metres (X,Y,Z) map to (−X,Z,Y). Studio maps simulation (x,y,z) to Three (x,z,−y). Convert inches by 0.0254 and pounds by 0.45359237. Internal units are m, kg, s, rad, m/s, rad/s, N, N·m and kg·m². Gravity is (0,0,−9.80665) m/s² and the drive grip calculation uses that magnitude.

| Piece | Published diameter and mass | Radius in m | Nominal kg | Shell inertia per axis in kg·m² |
| --- | --- | ---: | ---: | ---: |
| POLLEN | 2.8 in, 0.055 lb | 0.03556 | 0.02494758035 | 0.0000210310 |
| NECTAR | 3.6 in, 0.091 lb | 0.04572 | 0.04127690567 | 0.0000575213 |

The digits preserve unit conversion. Individual pieces vary. [The solver](../../packages/physics/src/matter.ts) uses a 3D sphere with explicit mass and isotropic inertia ⅔mr². The default solid sphere gives ⅖mr², 40% less at equal mass and radius, so it would spin up too quickly under the same torque for the assumed thin wall. Thickness, valve and seam effects remain unknown. Tagged pieces collide with each other, the robot, CELL panels and field. Ordinary sandbox props retain their existing model. After release, only the solved dynamics move the ball.

| Provisional choice | Model and limits |
| --- | --- |
| Friction and restitution | Ball friction 0.48 near rest and 0.38 sliding, restitution 0.28. Rapier averages material values by default. TILE 0.60/0, walls and moving panels 0.50/0, other fixed structures 0.48/0.04. A previous-step contact point slipping faster than 0.04 m/s switches the whole ball to sliding. This is a one-coefficient approximation, including when several contacts coexist. |
| Rolling and spin | A lower support with absolute normal Z above 0.7 and no slip enables a horizontal resisting torque of 0.018mgr, capped at the impulse to stop spin. This uses nominal weight. Angular damping 0.04 s⁻¹ also acts in flight. |
| Air | Force is πr² times (−0.28‖v‖v + lift·r·ω×v), with lumped coefficients in kg/m³. Spin lift defaults to zero. Linear damping defaults to zero and cannot be enabled alongside drag. The lift test verifies direction only. |

A local field can override friction, restitution, diameter and mass. For a headless experiment pass a fourth argument to `new RapierBackend(spec, clock, env, { drag: 0, rolling: 0, angularDamping: 0 })`. Other knobs are `linearDamping`, `lift`, `slidingRatio` and `slipSpeed`. Record overrides alongside experiments. The bundled rules evaluator requires the exact trusted field.

## Geometry verification

| Feature | Reference and implemented result |
| --- | --- |
| Floor and perimeter | STEP inner planes at ±1.7951196 m, wall top 0.295757 m, tile pitch 0.596952 m. The level floor is at Z = 0. Tile seams are visual. Compliance, field shifting, local level changes and variations in installed walls are excluded. |
| Tape | Red GARDEN spans X 1.204190–1.780567 m and Y 1.7297665–1.7805665 m. Blue is a half-turn away. LOADING length is 0.576377 m at Y ∓0.8954251 m. Checklist §3.4 sets 0.2794 ±0.003175 m from the wall. The STEP tape edge at X 1.501167 m gave 0.293953 m from the glass. The acceptance dimension takes precedence. |
| HIVES | Pivots at (±0.32385, 0, 1.11633) m. Local +X axis, ±30° stops, red initially high toward +Y, blue opposite. Overall span 42.91 in, nominal CELL width 20 in, depth 12.04 in, shoulder 7.61 in and peak 14 in. The modeled high lip is 1.356506 m against 1.3589 ±0.0127 m. Peak is 1.664464 m against nominal 1.66624 m. Low rail is 0.782912 m against nominal 0.77724 m. |
| CELL and support contacts | Local floor Z −37.30 mm (am-5888), back at absolute Y 239.74 mm (am-5871), 25.4 mm tubes (am-5868), crossbar (am-5875) and shields (am-5877). The moving roof, side walls, floor, back and rails share a single body per HIVE. The rear gable is stepped. The 4 mm skins, beam section and leg and foot sections are approximations. Sloping supports leave the center lane open. |
| FLOWERS | Centers at (1.728216, 0.5941695), (0.5941695, −1.728216) m and their opposites. Top opening 101.6 mm across at 546.1 ±6.35 mm, rear lip 31.75 mm high, top to middle underside 444.5 ±3.175 mm. Four pipes of diameter 26.67 mm at ±43.815 mm offsets (am-5862). Top ring am-5857 and middle am-5858 use 12 facets. The middle collar uses the 42.96 mm narrow radius from layer B. The bottom opening is 2.79 in across with 0.4 in base height. Lower posts, stepped internal profile and backstop arc are simplified. |
| Staging | Four loose POLLEN in each FLOWER and each GARDEN. All staged adds three dynamic NECTAR against the high back of each HIVE. The wall preset supplies four robot-side preloads. Unused outside reserves are visual until staged. Presets are practice starts. |

The former wide arm lift now contacts the previously visual middle ring. The regression asserts that obstruction, then extracts with a 35 × 12 × 12 mm tangential finger below the ring. Both nominal and legacy 40 g cases run. Additional fixtures drop both sizes through the opening, retain NECTAR, check side containment, drive against the frame, tip one loaded assembly without disturbing the other and reset exactly. These do not qualify a physical extraction tool.

## HIVE calibration

A revolute joint couples both ends. Gravity on an offset center of mass pushes the unloaded assembly toward a stop. Ball contact, lever arm, opposing loads and impacts can reverse that torque. No ball count or score drives the joint. Panel density is zero so the equivalent moving mass is counted once.

The fitted assembly has mass 2 kg, center 46 mm above the axis and radius of gyration 0.33 m. Ixx at the center is 0.2178 kg·m². Constrained transverse moments use the same placeholder. `hive(sign, color, frontKg, rearKg)` adds independent point ballast at local Y ±513.24 mm and Z −56.18 mm (am-1523 washer locations), shifting the center and applying the parallel-axis theorem. Both increments default to zero. The joint applies passive velocity resistance 0.06 N·m·s/rad and another 4 N·m·s/rad during compression in the last 0.10 rad. The limit represents full compression. There is no measured spring, breakaway or hysteresis curve. A 45 mm center produced a false tip at 1.5 m/s with seven total POLLEN. The 46 mm value was fitted using these trials, so the matrix is regression evidence only.

[The fixture](../../packages/physics/src/hive.test.ts) uses the gameplay world, full two-ended assembly, shell and force functions in isolation. Each trial starts fully compressed on the low side. Place the initial row against the raised back, NECTAR first, with 0.5 mm gaps and left edge at −250 mm for POLLEN or −245 mm for mixed loads. Settle for one second and require the starting angle within 0.001 rad. Add one POLLEN without spin.

- For a gentle placement, start at rest at the back on the floor. The eighth POLLEN rests over two central balls at X 36 mm with 1 mm clearance above the ideal triangular stack.
- For a toss, start the center 40 mm outside the mouth, 160 mm above the local floor and moving inward parallel to that floor. FIRST gives no launch velocity. The nominal **2 m/s** and sensitivity cases **1.5 and 2.5 m/s** are test assumptions.
- Observe for five seconds. Require retained balls on a stay and release past the mouth on a tip. The initial and final stops must be within 0.001 rad, rebound below 0.006 rad and a stay within the original damper stroke. Reported time is from addition to within 0.005 rad of the far stop. First damper contact for scoring occurs earlier.

| Initial contents | Added POLLEN | FIRST outcome | Passed ends | Time to near stop |
| --- | --- | --- | ---: | ---: |
| 6 POLLEN | Toss | Stay | 4/4 | — |
| 7 POLLEN | Toss | Tip | 4/4 | 2.675–2.692 s |
| 7 POLLEN | Gentle | Tip preferred | 4/4 | 2.850 s |
| 3 NECTAR + 1 POLLEN | Toss | Stay | 4/4 | — |
| 3 NECTAR + 2 POLLEN | Toss | Tip | 4/4 | 2.333 s |
| 3 NECTAR + 2 POLLEN | Gentle | Tip preferred | 4/4 | 2.517 s |

Both extra velocities preserved all outcomes (32/32). The eight gentle stay controls also passed. The maximum stay excursion was below 0.0063 rad. At 1.5 and 2.5 m/s, the pure POLLEN tip took 2.233–2.250 and 2.292 s respectively. Mixed tips took 2.325 and 2.317 s. Contact order makes the response nonmonotonic. Separate tests change position, vertical momentum and one-sided ballast at equal counts, oppose the load from the other end and tip back after release without resetting.

## Clock and numerical findings

Core retains a fixed 120 Hz tick, one Rapier step per tick, eight solver iterations and up to four CCD substeps. Identical full-field runs delivered as 30, 60 and 144 elapsed-time slices produced exactly equal state after one second. Two half ticks separated by a pause advanced exactly one tick on resume. A manual step advanced one tick while remaining paused. Repeated resets restored the initial state. These comparisons use the same engine and platform.

[Analytical fixtures](../../packages/physics/src/matter.test.ts) start at Z = 2 m with damping and aerodynamic forces disabled. Compare with p₀ + v₀t + gt²/2 and v₀ + gt for 0.5 s, including an oblique launch at (4, −2, 3) m/s. At 120 Hz, four, eight and twelve iterations produced 5.110, 2.556 and 1.705 mm of fall error. Eight was the smallest tested count meeting the 2.7 mm target. Halve that target and the 1.8 mm apex tolerance for each doubling of frequency. Vertical velocity error must remain below 0.0005 m/s.

| Hz | Iterations | Absolute fall / oblique Z / apex errors in mm | 7 POLLEN + toss | Mixed tipping trial |
| ---: | ---: | --- | ---: | ---: |
| 120 | 4 | 5.110 / — / — | 2.675 s | 2.342 s |
| 120 | 8 | 2.556 / 2.556 / 1.604 | 2.692 s | 2.333 s |
| 120 | 12 | 1.705 / — / — | 2.692 s | 2.375 s |
| 240 | 8 | 1.278 / 1.279 / 0.792 | 2.717 s | 2.342 s |
| 480 | 8 | 0.625 / 0.619 / 0.382 | 2.700 s | 2.398 s |

The red audience-side repeat used 2 m/s and all four necessary rows at each setting. All 20 decisions agreed. The largest timing spread was 64.6 ms, within the 100 ms regression bound. Use the timing for coarse comparisons. The higher rates are test worlds only.

- Rapier's original 5 mm allowance and 20 mm prediction distance produced premature contact in a centered FLOWER drop. A 0.2 mm allowance and 1 mm prediction let NECTAR and two POLLEN enter. Hard CCD alone left several millimeters of transient penetration on a thin plate. The model adds one tick of predictive sweep when travel exceeds one third of a radius.
- At 15 m/s, a 4 mm elastic plate reflected POLLEN at 14.9–15.01 m/s without crossing. Sampled center X stayed below −35 mm, limiting intrusion into the face at −2 mm to 2.56 mm. The test covers 120/240/480 Hz and 1/2/4 CCD substeps. A separate axial shot stopped at the moving CELL back. Faster, grazing and simultaneous corner impacts are outside this guarantee.
- The isolated unequal-mass elastic pair conserved axial momentum to six decimal places and kinetic energy within 0.5%. Five simultaneous collinear balls retained their order, finite states and over 65 mm center separation. Their sum of squared speeds stayed at or below 40.1 from an initial 40 m²/s².
- With rolling resistance alone, the fractions of planar kinetic energy remaining after one second were 0.80017, 0.80010 and 0.79992 at the three rates. With resistance disabled they were 1.00004, 1.00018 and 1.00038. The test includes spin and allows 0.001 absolute error against the rolling prediction. Enabling rolling in free flight left the result identical. A separate drag and spin trial lost speed monotonically.

## Practice scoring and diagnostics

See [TU14 coverage, exclusions and rest policy](../COMPETITION.md#rules-and-evidence) and the [integration fixtures](../../apps/studio/src/matter.test.ts). Timed awards cover only the selected alliance. HIVE assessment uses an observed launch, a swept center crossing with ball clearance through the raised opening, an impact with the assembly or occupants, and first contact at the opposite modeled damper. Passing horizontal alone earns nothing. Repeated samples do not repeat a tip. Unproven tips and detected interference require review. At rest a remaining ball's center must be inside the raised CELL.

FLOWER assessment uses sphere overlap with a finite cylinder, including the distance to its rim. Radius 50.8 mm and Z 135.89–546.1 mm approximate the region from the upper middle surface to the opening. Stack ownership and bonus use the highest and lowest qualifying NECTAR. Initial stack identity or observed entry from above is required. A side entry withholds that stack, and early top entry flags G410 review. GARDEN uses circle-to-tape rectangle intersection. Synthetic event sequences test both alliances and ambiguous awards separately from the physical drop and hinge tests. Interference detection, launch provenance, the region near a rim, robot legality, penalties and referee judgment limit practice scores.

The Studio collider diagnostic shows the pivot axes and mass centers. Use `node examples/field.ts --trace hive-red` or substitute `nectar-red-1` to stream 3,600 JSON lines, one per tick. [RapierBackend.inspect](../../packages/physics/src/index.ts) copies pose position, center, mass, principal inertia, velocity, angular velocity, applied user force and torque, hinge angle and speed, timestep, solver settings and cost. Force and torque exclude gravity, constraint reactions and contact impulses. Plot position against tick / 120 for trajectories. Debug samples stay out of the run format.

## Reproduction and performance

Run from TWIN with installed dependencies. Reference system was macOS arm64, Node 24.18, pnpm 11.25 and JDK 21.0.12.1. Times are local headless observations with other checks running. They exclude rendering and are unsuitable as laptop frame-rate guarantees.

```sh
pnpm exec vitest run packages/physics/src/matter.test.ts packages/physics/src/hive.test.ts apps/studio/src/matter.test.ts apps/studio/src/courses.test.ts
pnpm lint
pnpm test
pnpm build
node --expose-gc examples/physics.ts
node examples/field.ts
node examples/competition.ts
runtimes/java/gradlew -p runtimes/java build --offline
pnpm link:test
TWIN_LINK_E2E=1 pnpm e2e
```

| Run | Observed |
| --- | --- |
| Vitest, Biome, production build | 161/161 in 20 files. Lint, TypeScript and Vite passed. Vite reported chunks above 500 kB. |
| Java and browser | Gradle runtime checks and 24/24 Link tests passed including compiled RelayAuto. Playwright 58/58 with Link enabled. Inspected 1280 × 800 and 1440 × 900. Repeated the six field and competition cases after making the unchanged wall and floor defaults explicit. |
| Physics lifecycle | 500 worlds, 17.33 MiB post-GC JS heap at the last checkpoint. The 30 s sandbox recording contained 3,601 frames. |
| Default loaded field | 3,600 ticks, 37 bodies, 283 colliders. Foot contact on tick 82. Mean 0.187 ms and p95 0.228 ms per solver step against an 8.333 ms tick. |
| Relay trial | Launch tick 261, GARDEN entry 361. Final 4 points on tick 18,960. Recording parsed with 1,585 frames, 13,016,681 bytes. Mean 0.184 ms and p95 0.318 ms. |
| Separate idle match check | Starter, first wall preset per alliance, All staged, timed play, zero input. Red and blue each finished at tick 18,960 with three raised NECTAR worth 6 and four GARDEN pieces worth 4. |

## Physical acceptance still required

Follow the [F5 measurement plan](CALIBRATION_PLAN.md). Retain raw observations, setup photos, sample counts, units, uncertainty and independent trials outside the fitting set.

1. Weigh and gauge individual balls, measure shell inertia, and repeat drop and paired impact tests across ball, frame, tile and robot surfaces. Use incline, slide and roll-down trials to separate friction, rolling loss and spin decay.
2. Track marked spinning and non-spinning balls with synchronized video. Fit launch velocity, drag and spin response separately. Compare holdout flight paths and entry rates, including misses.
3. Survey both pivots, stop angles, loaded CELL floors, clearances, washer stacks and support reactions. Measure mass, center, inertia, breakaway torque, angular coast-down and damper force versus stroke and speed. Record both ends under mixed loads and repeat the official tosses with observed speed distributions.
4. Check installed floor and tape, FLOWER bore, ring heights, window clearance, extraction and scoring volume against physical assemblies and the live CAD revision. Compare held-out tip times, release trajectories, contact order and practice decisions with independent observations before assigning physical accuracy.
