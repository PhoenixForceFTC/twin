# TWIN by 10100 Labs

**Build it. Run it. Before it's real.**

TWIN is an open-source robotics simulation and digital prototyping environment from 10100 Labs, the R&D initiative of FIRST Tech Challenge Team 10100, Phoenix Force.

Phase 02 adds a local Robot Builder to Studio. Import a mechanical assembly, map its wheels to virtual motors, and save a reusable robot. Simulate opens into a 12 × 12 ft sandbox. Drive a four-motor mecanum chassis, compare commanded and simulated velocity, or run a repeatable characterization script. Motor response and braking are illustrative. Physical predictions require calibration.

![Mapping the rear right axle and motor on an imported Atlas assembly](docs/builder.png)

## Run locally

Use Node.js 24, pnpm 11.25.0 and a desktop browser with WebGL 2. From the repository root, run

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open the local URL printed by Vite. Everything runs on your computer. No accounts, external models or network services are needed at runtime.

## Build a robot

Open **Build**. It pauses the current run, clears held commands and isolates a draft at the origin. Try **Open Atlas example** for the fully configured [original assembly](apps/studio/public/examples/atlas.glb), or import that GLB yourself to start with unmapped parts. Use the bottom tabs in any order.

1. **Import** with the file picker or drop a file anywhere in Build. Name the robot. Return to Import to record source and license or remove geometry. Replace keeps the profile and motor wiring but clears visual assignments, alignment and custom axles. New, load and import start fresh undo histories.
2. **Align** the whole model with the green +Y arrow. +X is right and +Z is up. Check measured width, length and height against known dimensions. glTF normally uses metres and Y up. Only use 0.001 scale if millimetres were exported as metres. **Center & ground model** places the visible bounds on the grid. **Use measured dimensions** explicitly copies those measurements into the simulation envelope. Review any overhanging parts first.
3. **Configure** by selecting the frame in Assembly and assigning Chassis. Pick each wheel group and assign front left, front right, rear left and rear right as seen from the driving position. Assign multiple sibling parts to one role as needed. Descendants inherit the role. A dash means unmapped. For Atlas, use Frame and the four Hub groups. A single mesh drives as a static body. Enable generated wheels for missing roles if useful.
4. For each wheel, check the cyan pivot marker. **Use mesh center** takes the center of its visible bounds. **Use layout** follows track, wheelbase and radius. Set the spin axis in robot XYZ, usually (1, 0, 0). Select a motor ID to swap assignments. Enter unique hardware names, direction and measured drivetrain values. Check any suggested layout before accepting it. Mechanism, servo and sensor mounts are descriptive only.
5. **Validate** or click **Simulate** to review errors and warnings. **Apply & simulate** resets the run, including pose, telemetry and script. Press **W** and inspect **Motors**. **Close** instead returns to the previous paused run. [Imported robot in motion](docs/imported-drive.png).

Pick a part on screen or in the tree. Double-click its row or press **F** to focus. Use the eye to hide it. Select the robot name to edit the whole assembly. Drag the [translation or rotation gizmo](docs/alignment.png), switch World/Local axes, or type values and press Enter. Numeric offsets use robot axes. Snap uses 5 mm or 15°. Escape exits the tool. Undo and redo use Ctrl or Cmd + Z and Shift + Ctrl or Cmd + Z outside inputs. Camera controls remain available in both modes.

**Save** writes the full robot to this browser's Library on the current origin. After refreshing, choose Build → Library and select the saved row. Rename in Robot name and save again. Duplicate creates an independent draft. Confirm deletion using the trash button. Applying a draft and exporting a package do not save it locally. Export a **.twin** backup before clearing browser data or changing hosts. Open that file with Import file in another workspace. It receives a fresh ID. Storage can be limited by quota or private browsing.

### Bring in an FTC assembly from Onshape

Start with CAD you have permission to use. Keep the chassis and each wheel in separate selectable groups. Remove unnecessary hardware detail. Right-click the Assembly tab, choose Export and select GLB. Use Y up where offered, start at medium or coarse resolution, turn compression off and download the file. See the [Onshape export guide](https://cad.onshape.com/help/Content/File/exporting_files.htm). Check the downloaded hierarchy and verify a known distance in Align before using any measured values. A flattened export needs separate wheel meshes for independent rotation. TWIN never signs into Onshape.

### Import limits

- Use a self-contained GLB 2.0 or glTF 2.0 with one embedded base64 binary buffer. Use one scene, triangle meshes and solid or vertex colors. No external resources, textures, sparse accessors, required extensions, compressed geometry, skins, morph targets, animation clips or STEP conversion. Optional extensions are stripped. Original bytes are preserved.
- Limits include 48 MiB per asset, 4 MiB of scene JSON, 3,000 nodes, depth 56, 1,500 drawn primitives, three million drawn vertices and one million triangles. Reduce detail for slower laptops. Cancellation discards late results. Decoding can briefly occupy the main thread.
- JSON accepts v1 drive profiles and asset-free v2 definitions. Use a package for geometry. Studio currently supports one visual asset per definition. The footprint stays rectangular, with the Phase 01 size and wheel-fit limits. Meshes can extend beyond the simulated footprint. No new collision or mechanism physics is implied.
- The examples use original TWIN geometry. DAISY CAD was unavailable and remains untested. Regenerate fixtures with Node 24 by running `node apps/studio/fixtures/generate.ts` from the repository root.

## First drive

Press **W** from Ready. Release to brake or coast. Watch actual speed follow the dashed command in Telemetry. Press **Space** to pause. Hold **Q** and click Step once to inspect one turn tick. Press **R** to reset.

| Input | Action |
| --- | --- |
| W / S, A / D | Forward / reverse, strafe left / right |
| Q / E | Turn counterclockwise / clockwise |
| Shift | Hold for 30% speed |
| V / I | Switch drive frame / zero IMU heading |
| Space | Play or pause |
| Step button | Advance 1/120 s and pause. While paused, press a fresh drive key for a single command |
| R | Clear motion, time, commands, IMU, scenario and recorded data. Keep profile, drive preferences, playback speed and camera |
| Left drag / right drag / scroll | Orbit / pan / zoom |
| F or double-click in Explorer | Focus selection |
| Home / XYZ indicator | Restore default camera / look down from above |

Select geometry in the viewport or Explorer. Click a selected robot body again for the chassis. Edit the envelope in Inspector, press Enter to commit or Escape to cancel. Smaller envelopes can reduce track or wheelbase. A committed profile change resets the run. Workspace settings remembers the Paper or Ink theme locally. The viewport stays in Ink.

## Driver Station

Open **Driver Station**, connect a controller and press a button. Release the buttons and center both sticks. Studio uses the first connected controller reporting the browser's standard mapping. Device names come from the browser. Xbox-style, DualShock and DualSense support varies with browser, OS and connection. An unsupported mapping is identified and ignored for driving. If the API is unavailable, use the keyboard. Use localhost or a secure browser context.

| Standard control | Action |
| --- | --- |
| Left stick | Forward and strafe |
| Right stick X | Turn |
| A / Cross | Switch between robot and field frames |
| Y / Triangle | Zero the IMU without moving the robot |
| LB / L1 | Hold slow mode |
| LT / RT, right stick Y | Live diagnostics only |

Adjust deadzone, sensitivity and latched slow mode in the panel. Field-centric forward follows the IMU reference. Robot-centric forward turns with the chassis. Pausing, losing focus or disconnecting the active controller during manual drive clears pending input. Resume with Play, then center the controller before driving. Readouts preserve the last completed tick including its applied powers. A fresh input is required to resume manual motion. Control loss does not remove simulated inertia. The [Driver Station capture](docs/driver.png) uses a simulated standard controller.

## Configure a robot

**Configuration** edits the [v1 starter](packages/core/src/config.ts). Apply resets the run with the new profile. Save locally also writes one versioned slot for this browser origin, replacing its previous contents. Load saved restores the slot after reload. Starter restores the illustrative defaults. Apply or save before leaving this tab. Invalid combinations are rejected before changing Core. See the [profile editor](docs/configuration.png).

| Starter property | Illustrative value |
| --- | --- |
| Outer width × length × height | 0.450 × 0.450 × 0.145 m |
| Mass | 12 kg, metadata only |
| Wheel radius / track / wheelbase | 0.050 / 0.386 / 0.320 m |
| Translation / yaw command limits | 1.8 m/s / π rad/s |
| Motor shaft limit / reduction | 360 rad/s / 10 motor turns per wheel turn |
| Encoder | 28 ticks per motor turn |
| Rim acceleration / deceleration | 4 / 6 m/s² |
| Powered or brake response / coast response | 0.08 / 0.65 s |
| Zero power / direction | Brake / all forward |

## Measure a run

1. In **Trajectory**, choose Straight acceleration, Straight braking, Lateral strafe, In-place rotation, Combined motion or Square trajectory. Run resets to center. Scripts use the current robot and fixed tick inputs. Speed changes wall time only. Pause, step or resume the script. Reset returns to manual control.
2. Open **Diagnostic layers** in the viewport. Toggle trajectory, local and world axes, commanded and actual velocity, heading, wheel rates, bounds and field references independently. Clean view hides instrumentation while preserving layer choices.
3. Open **Telemetry** and select channels and a 2–60 s window. Commands are dashed, actual values solid. Select **Motors** for logical power, signed shaft and wheel velocities and encoder positions in FL, FR, RL, RR order. The arrow button collapses the panel and the expand button changes its height.
4. Export **CSV** for up to 60 simulated seconds at 20 Hz. Clear history removes the recording and trail. The trajectory metrics cover the entire run. [Example outcome](docs/trajectory.png).

The starter square covers about 3.711 m over 5.8 simulated seconds. Its small closure error reflects the numerical response model only. See [Architecture](ARCHITECTURE.md) for assumptions and equations.

## Development

| Command | Purpose |
| --- | --- |
| `pnpm headless` | Run the [one-second Node example](examples/headless.ts) without a browser |
| `pnpm typecheck` | Check Core, Studio and tooling with strict TypeScript |
| `pnpm lint` / `pnpm format` | Lint or format with Biome |
| `pnpm test` | Run Vitest in Node |
| `pnpm exec playwright install chromium --only-shell` | Install the matching headless Chromium once |
| `pnpm e2e` | Build and test an isolated preview on port 4178 at 1280 × 800 and 1440 × 900 |
| `pnpm build` | Type-check and build Studio into `apps/studio/dist` |

See [Architecture](ARCHITECTURE.md) for conventions, equations and limitations, [Roadmap](ROADMAP.md) for upcoming phases and [Contributing](CONTRIBUTING.md) for the review process.

Original project code is available under the [MIT license](LICENSE). See [third-party assets](THIRD_PARTY.md) for font and icon notices.
