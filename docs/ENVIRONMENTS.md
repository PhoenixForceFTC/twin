# Phase 05A · Competition environments

This report records Phase 05A. For current BIOBUZZ 1.3.0 geometry, see [F1 — MATTER](fidelity/MATTER.md) and the [TU14 practice evaluator](COMPETITION.md). Legacy fields still open in free simulation.

TWIN is an independent 10100 Labs project. The **BIOBUZZ 1.1.0** package supports single-robot driving and geometric clearance trials. Use the official game materials for competition decisions. No licensed artwork, CAD meshes, field manual pages or team robot assets ship with the package.

![Field setup with a top-down preview of the starting footprint](biobuzz-setup.png)

## A repeatable trial

1. Start Studio with `pnpm dev`. Keep the starter or apply a robot in Build. Open **Simulate → Explorer → Sandbox**. This pauses manual control and disconnects active Link execution. Cancel leaves the run paused.
2. Choose **BIOBUZZ** and **red-center**. Compare **Top** with **Perspective**. The white footprint shows configured width, length and heading. It excludes attachments. Loading checks the actual solid geometry too.
3. Leave **All staged** selected. **Save scenario** downloads an editable local file. **Load field** starts at tick zero in Dynamic mode. Use **Record**, hold **W**, pause, then stop recording. Look for the hull and foot-red contact in Replay. **R** restores initial positions, joint commands, velocities, encoders and time. **Blue** mirrors the trial.
4. For open driving select **None** under Pieces. Try X = 0 m, Y = −1.3 m, yaw = 0° to drive under the structure. Enable **Optional obstacles** for an additional practice barrier. Changing floor friction affects free props and links. The planar drivetrain retains the robot's own grip limit.
5. Reopen the selector to switch back. **Sandbox** restores the current robot's original Dynamic props and permits Kinematic mode again. **Drivetrain test** supplies the stock obstacles. **Mechanism bench** supplies its ball and block. Add the actual arm, roller and slide in Build if wanted. Neither practice layout rewrites the robot.

**Diagnostic layers** offers the metre scale, axes, robot bounding box, collider wireframes, contact points and event log. **Starts, zones and IDs** highlights tile seams, reference footprints and selected fixed IDs. The Inspector reports the live transform. **Clean view** hides overlays. The presentation maps TWIN (x, y, z) to Three (x, z, −y).

![Reference geometry, contact envelopes and starting positions](biobuzz-diagnostics.png)

## Source record

Reviewed 2026-12-17. FIRST updates the live resource URLs. Use the revision identifiers below for comparisons.

| Primary source | Revision used | Application |
| --- | --- | --- |
| [Season manual index](https://ftc-resources.firstinspires.org/ftc/archive/2027/game) and [combined updates](https://ftc-resources.firstinspires.org/ftc/archive/2027/game/tu-combined) | TU13, Dec 10 2026 | TU01 corrected the low lip height. TU03 and TU07 clarified preloads and setup. |
| [§9 ARENA](https://ftc-resources.firstinspires.org/ftc/archive/2027/game/manual-09) | TU06, Oct 22 | Figures 9-2 to 9-4 and 9-8 to 9-14, dimensions, orientation and tolerances |
| [§10 Game Details](https://ftc-resources.firstinspires.org/ftc/archive/2027/game/manual-10) and [§11 Game Rules](https://ftc-resources.firstinspires.org/ftc/archive/2027/game/manual-11) | TU10, Nov 19 and TU13, section posted Dec 11 | §10.3.1, §10.3.4 and G304 |
| [Initial assembly](https://ftc-resources.firstinspires.org/ftc/field/initialfieldguide) and [event setup](https://ftc-resources.firstinspires.org/ftc/field/eventfieldguide) | Both V1.0, Sep 12 | Flower rings and pipes, CELL construction, setup §§8–11, centering and tilt |
| [Field reset](https://ftc-resources.firstinspires.org/ftc/archive/2027/event/field-reset) | 26-27.1 | Initial inventory, garden bias, upward CELLS and tray staging |
| [Field acceptance](https://ftc-resources.firstinspires.org/ftc/field/field-check) and [mitigation](https://ftc-resources.firstinspires.org/ftc/field/field-mitigation-guide) | 26-27.3 and 26-27.2, posted Nov 12 | Opening heights, placement checks and assembly variation |
| [Official field resources](https://ftc-resources.firstinspires.org/ftc/field) and [STEP archive](https://ftc-resources.firstinspires.org/ftc/field/field-cad-step) | v26-27.2, Sep 15 | Read assembly placements and panel dimensions from the AP242 file for independent primitive construction |

Archive SHA-256 `5e768b731f1ec8dcd14debba53225c43718877923c351ce08504305f68f7fe00`. STEP header timestamp 2026-09-09T15:05:36Z. Research used numeric assembly and part records in temporary storage. No field STEP parser or converted CAD was added to TWIN. Redistribution permission was not established. See [notices](../THIRD_PARTY.md).

## Coordinate and geometry audit

[Package source](../apps/studio/src/courses.ts) uses metres and radians. Convert archive (X, Y, Z) to TWIN (−X, Z, Y). Red is +X, audience is +Y, and tile top is z = 0. Look toward −Y from the audience to compare with FIRST diagrams. The default plan camera has +Y at the top, a half-turn from those diagrams. Zero yaw faces +Y and positive yaw turns left. One inch is 0.0254 m.

| Feature | Numerical check | Representation and limits |
| --- | --- | --- |
| Playable square | Side glass placement 1.7981168 m minus 0.0029972 m inward thickness gives 1.7951196 m half-width. The outer garden ball center 1.7595596 plus radius 0.03556 agrees. | 3.59024 m between faces. §9.2 rounds to approximately 144 in. The sandbox remains 3.6576 m. Six equal visual subdivisions per side approximate the actual interlocking seams. |
| Perimeter | Upper rail origin 0.28724766 plus 0.008509 m gives 0.295757 m rounded. | Four wall slabs use the glass plane. Rail protrusions, fasteners, join gaps and tile compression are omitted. Floor contact is flat. |
| HIVE frame | 49.46 × 38.95 in base, 43.95 in pivot, 25.5 in HIVE spacing. Foot bars centered at x = ±0.57785 m. Lower bolt coordinates have magnitudes 0.60325 and 0.419894 m. | Two 4 mm foot slabs, four inclined struts, central support and four tilted collision boxes leave the middle lane open. Leg sections and junctions are simplified. A floor-level hull cannot climb a foot slab. A higher custom hull can clear it. |
| CELLS | Centers at x = ±0.32385 m. 20 × 14 in opening, 7.61 in shoulder, 12.04 in depth. Red audience and blue far start high. Lip heights 53.5 and 30.6 in. | The 30° drawing tilt puts the high peak at about 65.62 in. Longitudinal projection uses half of 42.91 in. Fixed envelopes overfill the tapered roof and openings. Pivot motion, tags, dampers and scoring are omitted. |
| FLOWERS | CAD ring centers (1.728216, 0.5941695) and (0.5941695, −1.728216) m plus their opposites. Top at 21.5 in, visual bore 4 in. Base ring 123 mm outer and 71 mm bore, 12 mm high. Four 17 mm rods from 0.1025 to 0.5375 m at ±43.815 mm. Backstop post 24 mm by 105 mm, 48 mm outboard. | Since revision 1.1.0 each FLOWER collides as four rod cylinders, the backstop post and a hexagon of six 24 × 50 × 12 mm boxes (36.2 mm inner and 60.2 mm outer apothem) in place of the base ring. The lower and top rings and petals are visual only. The window between the base ring and the 4 in lower ring is open, so the bottom POLLEN can be reached. Top entry is not modeled. |
| Markings | Red A1 and blue F6 gardens, nominal 23 × 2 in. Red A5 and blue F2 loading zones, nominal 11 × 23 in, centered at y = ∓0.895425 m. | Tape uses nominal dimensions. The external alliance areas are indicated by colored rails and reserves. Human stations and the full off-field footprint are omitted. |
| Inventory | 40 POLLEN at 2.8 in diameter and 16 NECTAR at 3.6 in. Each side has four garden balls, two FLOWERS holding four each, three NECTAR in its raised CELL and five in reserve. | The selected robot takes four of its side's eight preloads. The other twelve stay staged outside. Garden and robot preloads are dynamic 40 g illustrative spheres. FLOWER POLLEN are dynamic 40 g spheres stacked at CAD-derived heights. They settle about 10 mm and sleep. CELL contents, trays and reserves use CAD-derived positions and are visual only. |

The four wall presets are examples for the 0.45 m square starter and Atlas envelope. They place the robot on its own side touching the wall, outside the loading zone and FLOWERS, with four balls tangent to its right edge. Center and outer offsets (0 and ±1.13 m) are TWIN choices within the permitted region. The preset shifts X to fit the rotated footprint when selected. Saved poses are absolute. Re-select the preset after dimensional changes. The chooser allows practice anywhere physically clear. It does not check custom geometry against all starting-size rules, check actual preload contact for a modified hull, model other robots or certify a legal match.

## Local package contract

Use Node 24 from the root to produce an editable example or run the benchmark.

```sh
node examples/field.ts --json > biobuzz.field.json
node examples/field.ts
```

**Open field or scenario** reads one UTF-8 JSON document. A field can be up to 256 KiB. A scenario can be up to 512 KiB and embeds the complete field plus scenario data. No archives, scripts, path lookup, remote fetches, CAD assets or executable rules are supported. Treat source and license text as author claims.

- [Core schema](../packages/core/src/field.ts) v1 accepts square fields from 2 to 3.6576 m, walls 0.15 to 0.5 m high, 2–12 tiles per side, 1–16 starts, up to 24 zones, 320 entities, 16 labels, 256 visual primitives and up to four passive hinges with 32 panels each. The 256 KiB serialized field cap still applies. Use unique identifiers, explicit surface data and a three-part revision. Unknown properties fail validation.
- Static visuals use box, cylinder or tube references with size, position, intrinsic XYZ rotation and RGB hex color. Tube size is outer diameter, inner diameter and thickness. Structure colliders are separate. Optional props can be fixed or free. Loose spheres can be repositioned. Role `right` places a ball tangent to the right edge at the specified local Y. Retained pieces are display-only. A reserve allocation is hidden when that alliance uses its preloads.
- Scenario v1 stores a field ID and revision, scenario ID, alliance, absolute pose, piece mode, per-piece XY overrides, optional obstacle flag and floor friction. Save and Load check robot compatibility. A headless Rapier candidate rejects initial solid penetrations deeper than 10 micrometres. Sensors, internal robot pairs and intersecting fixed components are excluded. Invalid candidates are freed without advancing or replacing the paused world.
- The robot, embedded CAD, Java programs and credentials stay outside the scenario. Use the same robot definition and solver version to reproduce a trial. A Run recording additionally stores historical samples. Reviewing a Run never executes a field script or restores a running solver.

## Verification on 2026-12-17

![Atlas at the red center start, with the four FLOWERS and the HIVE frame in view](biobuzz.png)

The [field tests](../apps/studio/src/courses.test.ts) check the numerical references above, reject malformed and oversized documents, and exercise the actual solver. The [browser tests](../tests/environment.spec.ts) use the Atlas example from Build. They save a scenario, drive the imported robot into the red foot, find the hull contact in Replay, reset, return Atlas to Sandbox, reject an invalid local pose and reopen the saved trial. A separate test starts real Java motion, opens the chooser and verifies that the new field stays at tick zero. The screenshots here show the 1440 × 900 layout. Both 1280 × 800 and 1440 × 900 were inspected.

| Trial | Observation |
| --- | --- |
| Red and blue center, 0.45 m starter, full forward | Initial X = ±1.57012 m. At tick 160 the magnitude was 0.853109 m. The foot edge plus half the hull predicts 0.853142 m, a difference of about 0.033 mm. This measures agreement with the modeled slab only. |
| Outer lanes and resets | Both outer starts passed the frame at Y = ±1.13 m. Reset after 160 ticks reproduced the entire initial snapshot for all four starts. Fifty field-to-sandbox cycles created and disposed 100 worlds without errors. |
| Clearance and pieces | A low robot traversed the middle to Y ≈ 1.57012 m. The FLOWER base stopped an approaching hull. A low arm displaced bottom POLLEN through the window. Reset restored displaced pieces. Solid overlaps involving the robot, a link or a ball were rejected with the previous world intact. |
| Sandbox | Wall test stopped at Y = 1.603832 m against the geometric limit of 1.603800 m. The original props and Kinematic mode were available again after exiting the field. |

### Performance

Node 24.18.0, macOS arm64, Rapier 0.21.0. The [field benchmark](../examples/field.ts) drove the red-center starter at full forward and reverse, switching every second for 3,600 ticks at 120 Hz. First red foot contact occurred at tick 82. Field timings cover the adapter step including queries and state extraction. The separate sandbox benchmark times the entire simulation advance with three mechanisms and a distance probe. Both exclude rendering, Java and serialization. The workloads and timing boundaries differ.

| Headless trial | Reported bodies | Colliders | Mean per tick | 95th percentile |
| --- | ---: | ---: | ---: | ---: |
| BIOBUZZ 1.1.0, all staged | 29 | 89 | 0.094 ms | 0.173 ms |
| [Sandbox benchmark](../examples/physics.ts) | 9 | 14 | 0.054 ms | 0.108 ms |

A separate capture of the field trial round-tripped 3,601 frames in 27,313,531 bytes under the 32 MiB Run limit. Larger assemblies can hit that limit earlier. With `node --expose-gc examples/physics.ts`, sampled sandbox heap was 17.24, 16.96 and 17.16 MiB after 100, 200 and 500 worlds. Resident memory grew from 276 to 349 MiB over those samples. These observations do not establish a long-term memory bound or a browser frame rate.

### Build and test record

- `pnpm lint`, `pnpm test` and `pnpm build` passed. The TypeScript suite ran 105 tests in 14 files. Vite warned about chunks above 500 kB.
- The JDK 21 offline Gradle clean build passed including `checkRuntime`. All 16 bundled `pnpm link:test` integrations passed. No external team project or physical robot was run.
- `TWIN_LINK_E2E=1 pnpm e2e` passed all 52 Chromium tests in 4 minutes with the built companion. This includes both field workflows at both viewport sizes.
