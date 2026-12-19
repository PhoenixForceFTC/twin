# FIDELITY F2 · FORM · 05.5c

DAISY now has a reproducible private RobotDefinition v2 for geometry trials. The software result supports F3 — ACTUATE development. As-built approval, competition starts and physical calibration remain open. No team Java changes or CAD redistribution.

The current converter includes [F3 ACTUATE](ACTUATE.md). The hash and geometry-only behavior below describe F2. The derivative GLB is unchanged. F3 checks F2 extents at CAD zero and starts live yaw at robot-right home.

## Build and inspect

Use Node 24 in TWIN with the exact original package identified in the [F0 map](DAISY_HARDWARE_MAP.md). Both packages are private. Keep outputs outside the repository.

```sh
node examples/daisy.mjs "$HOME/Downloads/DAISY.twin" "$HOME/Downloads/DAISY-FORM.twin"
pnpm exec vitest run apps/studio/src/daisy.test.ts
```

Omit the output argument for verification only. The [converter](../../examples/daisy.mjs) rejects another revision and refuses to overwrite a file. Import the new file through Build, save, reload through Library and apply in Dynamic. The original file always reproduces F0. Studio does no automatic migration.

1. Focus the robot with F. Inspect the rear panel, intake and upper throat. Under Diagnostic layers enable Robot axes, Collider wireframes, Center of mass, Wheel contacts and mounts, and Joint anchors and axes. Toggle Hide robot meshes independently. Cyan points show calculated wheel bottoms. Gold points show **bind** stations, including the camera at zero turret yaw. Contact points show actual solver contacts.
2. Expand Physics → Robot geometry for dimensions and local centers in mm. Match a collision event ID to a solid. Select it in Build → Physics to highlight it, then compare the corresponding assembly in Explorer. Build alignment shows CAD zero. Physics preview and simulation use joint initial positions until solved values arrive.
3. Reverse to the sandbox south wall, reset, turn and repeat. With a fresh start and no props in the path, expect center Y near −1.61036 m facing +Y. For BIOBUZZ choose each standard wall start. These are synthetic placement tests. Keep the six authored placement failures in F0 open. Never substitute this centered pose for a Pinpoint seed.

## Rear cause and provenance

F0 identified STEP occurrence #74240, root n0 → n1291, goBILDA 3100-0012-0020. The long narrow end is consistent with a flexible lead and plug in the battery's single mesh. Actual routing is unknown. It is present in the vertices at −269.49 mm. No duplicate, hierarchy, unit or pivot correction is indicated. Independent saved Dynamic box rear −269 mm and centered Kinematic rear −300 mm both exceeded the n1519 rear plate at −185.175 mm.

In GLB mesh 302 the signed F0 coordinate is Y = −145.1874424 mm − local X. The converter drops only triangles touching vertices behind the rear plate on that mesh. It compacts indices, normals and positions in a copy, recalculates bounds and SHA-256, and retains all 1,535 node records, bind matrices, materials, the battery pack and its holder. This leaves a cut cable end. No rigid cable projection or invented rerouting. 882,357 triangles become 881,337. The n348 am-5851 reference ball stays in the hierarchy hidden and has no collider. The derived asset has its own digest. Use the original for historical recordings.

## Frames and solids

[DAISY profile](../../apps/studio/src/daisy.ts) uses [F1](MATTER.md) SI axes. CAD is already in metres. Preserve saved scale 1, rotation (−π/2,0,−π), pod edits and nested transforms. In the F0 mm frame, right is +X, intake +Y, up +Z. Subtract 33.2635 mm along local Y once from alignment, pivots and mounting coordinates for a centered stowed envelope. World center equals world Pinpoint plus 0.0332635 × (−sin θ, cos θ) m. Rotate the vector before translation. This changes the point whose velocity is controlled. Do not apply another offset to child-local coordinates.

| Item | Evidence and representation |
| --- | --- |
| Stowed | Transformed vertices X −163.525…161.850, Y −218.4385…218.4390, Z 0…355.239 mm in the new frame. Symmetric 328 × 436.877 × 355.24 mm config rounds outward in width. Front/rear use team planes, within 1 µm of mesh. Height ceiling in drive.ts raised from 350 to 357 mm. |
| Wheels | n579/415/596/434, FL/FR/RL/RR. X ±124.175, F0 Y ±126, Z 52 mm. Saved pivots within 0.1 mm. Axles +X, 104 mm diameter and 35 mm axial solids. Sills start at Z 8. Planar constraints support the robot. Zero-height contact is geometric, with no tire load or slip measurement. |
| Structure | Rear skin, split sills, side plates, number panels, inner rails, deck halves, motor block, battery holder, covers and camera. Plates thinner than the 10 mm schema minimum thicken inward where possible. Curves, fasteners, internal electronics, cables and compliant details are reduced or omitted. |
| Collision | 32 explicit zero-density volumes plus three mass-bearing link bases. Four mobile robot bodies. Existing robot group excludes internal pairs. External wall, obstacle and piece contacts remain enabled. No triangle collision, automatic pickup or inventory. Kinematic, staging, scoring and inertia use the centered envelope. Only Dynamic resolves openings and moving projections. |

Proxy fits bound the main external surfaces, not every recess. Tests bound all stowed solids to CAD extrema with 2 µm numerical allowance. Roller and guide fits are estimates. The intake has a 40 mm effective rigid core inside nominal 48 mm rubber. Full rubber would pinch a rigid 71.12 mm ball at the floor. The rising bend represents the n1055 shaft with a 10 mm core and omits the compliant pinch surfaces at n1052/55/58. Revisit deformation and contact forces in F3. A clear path through this reduction does not predict a successful feed.

## F3 handoff

Coordinates below use F0 mm. Use station() for chassis locations. Attachments are reference points. Live child locations follow restBodies and joint displacement. See [hardware map](DAISY_HARDWARE_MAP.md) for device names, signs, limits and timing.

| Assembly | Bind references and outstanding work |
| --- | --- |
| Intake | n700, n746 → n747, intake hinge +X at (0,218,92). Entry between n701/702 at Y 252, nominal clear central width 134. Sensor n1272 board near (68,156,48). C270 n708–711 near (−16,227,189). Survey actual optics. |
| Single linked transfer | n831/832 guides. +X shafts n1046/1049/1052/1055/1058/1163 at (Y,Z) ≈ (166,95), (128,101), (92,112), (80,148), (90,185), (−13,185). n1120/1294 motor mapping unresolved. Use one mechanical command. Confirm gate body, servo axis and slide group before binding. |
| Turret | Preserve selected n1 descendants, leaving stationary deck fixed. Paired yaw around +Z at (0,55,238). Existing ±90° preview cannot model the full real winding range. n272 enclosure near (0,164,333) moves with yaw. Verify home against robot-right and the inverted optical frame. |
| Shooter | Throat n348 (0,55,234). n349/365/367 flywheel +X through (0,108,294), 72 mm diameter. Turret body centered on wheel, child anchor (0,−53,−56). At CAD zero the geometric exit is toward −Y and +Z. Clearance probe passes (0,33,282) toward (0,−35,420). This is a test ray. Measure actual release point, pitch and hood travel. Separate wheel spin from yaw in F3. |
| Descorer | n1527/1531/1532/1534. +X about saved (0,216,159). Bar center (−1,315.5,31), deployed tip Y ≈351 vs team 357.283. Initial 2.48 rad fits the reported front envelope. Saved 2 rad left vertices at Y 315. This fit is provisional and cannot stand in for a measured 120° servo stroke or full sweep. |

## Mass and checks

F1 ESTIMATED values retain 12 kg chassis including battery, 1.2 kg turret, 0.3 kg intake and 0.2 kg descorer. Total modeled 13.7 kg. No verified CAD mass breakdown. Chassis COM (0,0,175) mm in centered frame. Box yaw inertia changes from 0.465625 to 0.298446 kg·m² with corrected dimensions. Link inertias derive from their base solids. Drive gains, gearing and response remain those of the saved profile. Adjust config.mass, physics.center and individual link masses separately. F5 needs scale and corner loads, loaded and empty COM, inertia, wheel compression and drive traces, cable routing, actual width/height, joint sweeps and contact data.

On Node 24.18.0, Rapier 0.21, 120 Hz, 3,600 reverse ticks in the empty sandbox during browser checks, solver mean/p95 went from 0.054/0.111 to 0.142/0.315 ms. World collider count rose from 10 to 40. Timing varies by machine. Original center Y −1.559821 m, new −1.610385 m, equivalent Pinpoint Y −1.643649 m. Rear error relative to the team plane was under 0.03 mm in this run.

The converter checks the complete node table, wheel registration, nested shaft and flywheel vertices, visible extrema, digest and original 480-tick stop. [Regression cases](../../apps/studio/src/daisy.test.ts) check both wall directions within 2 mm, both F1 starts within 1 mm, reset, turning, mass, positive inertia, absence of self contacts, the four floor tangencies and a falling F1 POLLEN on the deck. The clearance test subtracts half the sample spacing from each sphere-to-solid gap to cover the entire polyline at CAD zero yaw. No ball is driven along that line in simulation.

### Execution record · 2026-12-18

Type check and production build passed with Vite chunk-size warnings. Lint passed. All 169 Vitest cases passed across 21 files including F1 and eight FORM cases. The 500-world physics lifecycle example completed. The Link-enabled Playwright suite passed 58/58, including the new diagnostic toggles at 1280 × 800 and 1440 × 900. Both viewport screenshots were inspected. Separate Chromium smoke testing imported the private copy, saved and reloaded it from Library, applied Dynamic and displayed mesh and wire views without page errors. Rebuilding produced byte-identical output (SHA-256 `3be48eb13e959bc4ee9c05db77161df99c5dc833fc5fc3c78301fddfc6a04afe`). Browser checks used the preview built during development. Final build and headless checks include the later preview fallback simplification and collision refinements.
