# TWIN by 10100 Labs

**Build it. Run it. Before it's real.**

TWIN is an open-source robotics simulation and digital prototyping environment from 10100 Labs, the R&D initiative of FIRST Tech Challenge Team 10100, Phoenix Force.

Phase 05C adds [autonomous execution and analysis](docs/AUTONOMOUS.md). Run four original Java OpModes with Pedro Core 3.0.1, compare the physical and estimated tracks against the plan, then load two recordings in Replay.

Phase 05B adds [single-robot practice](docs/COMPETITION.md) to the [competition environments](docs/ENVIRONMENTS.md). Configure piece handling, launch a ball under gravity and review supported BIOBUZZ points in Replay. This independent simulator covers part of the game.

[Studio Link](docs/LINK_STUDIO.md) connects trusted local FTC Java projects to the virtual drivetrain, servo joints and sensors. Compile an OpMode in Simulate, watch its telemetry and review a recording without running Java again. Studio includes physical contact, articulated mechanisms and recorded runs. Drive the supplied mecanum robot into a cube, try the arm and slide, or assign a collision shape to a CAD assembly. Inspect what happened one tick at a time in Replay.

![TWIN mechanism bench with the arm raised, slide extended and live sensor readings](docs/mechanisms.png)

The starter, Atlas, the sandbox and all actuator settings are illustrative. TWIN has no measured DAISY calibration. See the [measurement procedure](docs/CALIBRATION.md).

## Run locally

Use Node.js 24, pnpm 11.25.0 and a desktop browser with WebGL 2. From the repository root, run

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open the local URL printed by Vite. Everything runs on your computer. No accounts, external models or network services are needed at runtime.

## Run a Java OpMode

Link is optional. Install a full **JDK 21** and set `JAVA_HOME` to its root. Use Node 24 and the workspace dependencies above for the Core client. Java uses its own pinned Gradle 9.1.0 wrapper, which downloads Gradle and the checksum-pinned Pedro Core source archive on first use. From the repository root, start the launcher in a terminal.

```sh
./link
```

This builds Link and compiles the original [Drive.java](examples/java/Drive.java) with `javac`. Keep this terminal open. The supervisor prints its address and a private token. Use **one** of the following clients at a time.

- **Headless** — Run `pnpm link:demo` in another terminal and paste the token at the prompt. The demo drives the Dynamic starter at 50% forward stick for 120 ticks, prints Java telemetry and Rapier displacement, and stops at zero drive power. Expect roughly +0.73 m along Y. The prompt echoes locally. Keep the terminal private.
- **Studio** — Run `pnpm dev` and open [localhost:5173](http://localhost:5173). In **Simulate** select Kinematic or Dynamic, then **Link** in the lower bar. Paste the token, select **Connect → Init & reset → Start · 1 s**. INIT clears the current run. Watch Java output and encoder telemetry. **Stop** ends early. Disconnect, focus loss, closing the panel or manual playback aborts control. The run ends automatically after one simulated second. Reconnect for another run. [See the completed run](docs/link.png).

The starter names are `frontLeft`, `frontRight`, `rearLeft` and `rearRight`. Use Ctrl+C to shut down the launcher. For another **trusted**, self-contained Java source file, run `./link --trust path/to/MyDrive.java my.team.MyDrive`. This authorizes executable code with your account permissions. A child JVM is **not a sandbox**. Never run unreviewed code. Do not share the token or expose the port.

For Windows PowerShell with JDK 21 on PATH, use the following launcher equivalent.

```powershell
.\runtimes\java\gradlew.bat -p runtimes/java jar
java -jar runtimes/java/build/libs/twin-link.jar --trust examples/java/Drive.java examples.Drive
```

The [04A demo](docs/LINK.md) uses [protocol v1](docs/LINK_PROTOCOL.md) and four simulated drive motors. The rest of Studio works without a JDK or launcher.

## Connect a trusted FTC project

Use JDK 21 and the Node setup above. Stop the single-file launcher first. **Review the selected sources and helpers before granting trust.** The launcher reads them and compiles temporary copies. Java runs with your OS account permissions. Keep the token private. Studio, the CLI and Node API support project protocol 2. Studio also recognizes the original single-file launcher.

Start with the [five original examples](examples/ftc/TeamCode/src/main/java/labs) in terminal one.

```sh
./link --trust-project examples/ftc
```

In terminal two, run `pnpm dev`. Open [local Studio](http://localhost:5173) and choose **Simulate → Link**. Enter the token, select **Connect**, confirm the displayed source and choose **Authorize project**. Select **B · Half second**, **Compile**, **INIT**, then **START**. Keep Link open. Expect a 500 ms drive and automatic return. Choose **Replay** to inspect the 60 recorded ticks. INIT resets the robot and recording replaces the previous clip. [Setup, screenshots, hardware mapping and troubleshooting](docs/LINK_STUDIO.md).

For the CLI, disconnect Studio first. In terminal two, paste the token at each prompt. The prompt echoes locally.

```sh
pnpm link:project list
pnpm link:project inspect labs.Arm
pnpm link:project compile labs.Mecanum
pnpm link:project run labs.Timed
```

Each command opens a fresh session. `run` compiles the selected class, initializes, starts and steps a [Rapier test robot](examples/link-robot.ts). Expect 60 ticks, about +0.292 m along Y and four zero powers for Timed. Try `labs.Mecanum`, `labs.Encoder`, `labs.Obstacle` or `labs.Arm`. Add an optional tick limit after the class (default 120). Ctrl+C aborts. Stop the server with Ctrl+C in terminal one.

For team code, replace `examples/ftc` with a reviewed project root containing `TeamCode/src/main/java`, a source directory or selected Java files. Include any trusted helper sources as additional arguments. Use `TWIN_ROBOT=path/to/robot.json` on the client for a saved RobotDefinition v2. Use fully qualified names from `list`. See the [compatibility manifest, timing rules, diagnostics and verification report](docs/LINK_PROJECTS.md) before running team code. Link never invokes a connected project’s Gradle build or deploys to a robot.

## Follow a path with Pedro

1. Launch Studio with `pnpm dev`. In another terminal with JDK 21, run `./link --trust-project examples/pedro`. Keep the token private. The launcher executes trusted local Java with your account permissions.
2. Select **Simulate → Dynamic → Link**. Connect using the token and authorize the example source. Choose **Pedro · Cubic and turn**. **Plan view** sets a top-down orthographic camera. Use **Import path** to supply a [v1 trajectory](docs/AUTONOMOUS.md#trajectory-exchange), or keep the preset.
3. Choose **Ideal · truth** or **Encoders + IMU**. Check **Hardware**, then **Program → Compile → INIT → START** with **Record** enabled. The stock Dynamic sandbox has obstacles. A completed program can still miss the target.
4. Open **Replay → Export run**. Record a second trial. Choose **Compare run** in Replay and select the saved `.twinrun`. Inspect the layers, configuration differences and measured errors. Toggle **Actual** or **Estimate** to see coincident traces.
5. For a physical shot, open Relay in Build, apply it, then choose **Practice → Prepare trial → Initialize match**. In Link choose **Pedro · Collect and launch** with ideal localization. [Reference results and limits](docs/AUTONOMOUS.md#measured-results) distinguish early estimates from assessed points.

## Try a competition run

1. In **Build**, choose **Open Relay example**. Inspect **Physics → Piece transport**, then **Next · Validate → Apply & simulate**.
2. In **Practice**, choose **Prepare trial → Initialize match → Run & record**. The servo gates pick up one POLLEN, carry it and launch it toward the red GARDEN. Watch the estimate change after about three seconds. Let the clock finish for the assessed result. The three balls already there count too.
3. Select **Replay**. Choose the launch event and inspect **garden-red-4**. Return to **Simulate** and use **Reset to free** for manual driving. The **Physics** sliders control the two gates.
4. For a different trial, select BIOBUZZ in Explorer, configure the alliance and set piece positions. Move a tray NECTAR onto the floor by setting both coordinates. **Initialize match** resets to AUTO. Without a program, wait for TELEOP for manual control. **Record** arms capture independently of the Relay controller.

![Practice telemetry after a physical shot](docs/relay-practice.png)

Run `node examples/competition.ts --export` to produce a full `relay.twinrun` in a directory without that file. Use **Import recording** to review it. For Java, run `./link --trust-project examples/relay` with JDK 21 and use **Link** after preparing the trial. See the [Java procedure and limitations](docs/COMPETITION.md).

## Load a competition environment

In **Simulate → Explorer**, open **Sandbox** under Scene. Opening the chooser pauses driving and disconnects active Java control. Select **BIOBUZZ**, choose an alliance and start, and check **Top** or **Perspective**. The arrow shows the front of the robot footprint. **Load field** resets the run and enables Dynamic with your current robot. Hold **W** from red-center to reach the near frame foot at about X = 0.853 m with the starter. Press **R** to restore the scenario.

![Atlas on the TWIN BIOBUZZ reference field](docs/biobuzz.png)

- Edit X, Y and yaw, move loose pieces, change floor friction or enable an optional practice block. Use **Save scenario** to download JSON. **Open field or scenario** reads a local file. Inspect it before loading. Your robot is separate.
- Use **Diagnostic layers → Starts, zones and IDs**, **Field scale**, **Bounding box** or **Collider wireframes**. **Clean view** hides diagnostics.
- Select **Drivetrain test** or **Mechanism bench** for practice props. Add joints through Build. Choose **Sandbox** to restore the robot's own props or to switch back to Kinematic.
- BIOBUZZ 1.3.0 has independent pivoting HIVES and open CELLS. **All staged** includes three moving NECTAR in each raised CELL. **Loose only** leaves them out. FLOWER rings, pipes and backstops have collision surfaces. The tray and unassigned reserves stay visual until staged.
- **Collider wireframes** shows each hinge axis and mass center. For tick traces, run `node examples/field.ts --trace hive-red` or replace the ID with `nectar-red-1`. See the [F1 results and calibration limits](docs/fidelity/MATTER.md) before using these scenarios to evaluate autonomous code.

## Try the physical sandbox

1. In **Simulate**, choose **Dynamic** in the top bar. This loads the local Rapier WASM module and resets the 12 × 12 ft field. Hold **W** to push the yellow cube. The wall stops the chassis while the wheel encoders keep counting. Pause with **Space** and reset with **R**. [View an Atlas contact test](docs/physics.png).
2. Open **Physics** along the bottom to see applied drive force and torque, IMU, active bodies, step time and the collision log. Scroll across the panel for additional devices. **Diagnostic layers** toggles collider outlines, rigid-body bounds, center of mass, contact points, collision transitions, body activity, joint guides and distance rays. **Clean view** hides the overlays.
3. Click **Edit physics** or choose **Build → 04 Physics**. Select **Chassis → Load mechanism bench** to replace the draft layout with an original servo arm, motorized slide, continuous roller, range probe, ball and block. Choose **Next · Validate → Apply & simulate**. Open **Physics**, raise slide power to 1 and press Play. The slide pushes the block and changes the range. Press **F** for a close view. Power is −1 to 1, servo target is 0 to 1. Sliders hold their targets across pause. Reset restores the configured starting commands.
4. For your own layout, choose **Enable Dynamic mode** or edit a physical property. Add a collider, joint, sensor or sandbox body in Assembly. Set dimensions, parent, position, rotation and material in the Inspector. **+ Touch** adds a sensor-only pad. Set its position on the robot and point a distance probe with its direction vector. Set object centers high enough to clear the floor. Check for overlaps before applying. Use Undo to revert a change. [See the Physics editor](docs/collision-editor.png).
5. **Visual geometry** and **Collider preview** are independent. The initial box follows the configured envelope at creation. Later edits to CAD or dimensions leave existing volumes in place. **Replace with envelope box** discards custom volumes, including triggers. Reconnect affected touch sensors before applying. Save the robot to keep the full layout and [reference trial](docs/CALIBRATION.md).

Choose **Kinematic** for quick drive and wheel layout checks. This mode keeps the motor response and rectangular field constraint and omits contacts, mechanisms and probes. Switching modes resets the simulation. A saved physical layout remains available when switching back. Dynamic uses a planar force-limited chassis with three-dimensional props and links. Expect differences in acceleration, braking and wall response. Wheel traction, tipping, suspension, load transfer and electrical behavior are approximations or outside the model. The [architecture](ARCHITECTURE.md#phase-03--physical-simulation) describes the limits.

## Record and replay

- Select **Record** before driving, stepping or starting a Trajectory run. The button arms capture at the current tick. Starting a script while recording restarts capture at its reset. Choose **Stop recording**, then **Replay**. Recordings end on reset, reconfiguration, entering Build, or reaching 3,601 frames or 32 MiB, whichever comes first. Free runs record every tick for up to 30 simulated seconds. Timed practice retains 10 Hz samples and exact competition events to cover the match. The next recording replaces the in-memory clip.
- Use Play, pause, the rate menu, arrow keys, single-tick buttons, slider, timeline markers or the event list. Times are relative to the clip. Tick numbers retain the original clock. Select a body in **Recorded state** to inspect position, velocity and orientation. **Simulate** restores the paused live run. Seeking reads saved results and never advances the solver.
- **Export run** writes a versioned JSON `.twinrun`. Open it with **Import recording** next to Replay. With no clip, Replay also opens the file picker. The file includes the definition, settings, engine version, inputs, tick states, contact transitions and device measurements. It references CAD by digest. Apply the matching robot first to see its imported geometry, otherwise Studio uses a generated chassis. Save a separate `.twin` to transfer CAD. [Inspect a recorded contact](docs/replay.png).

## Build a robot

Open **Build**. It pauses the current run, clears held commands and isolates a draft at the origin. Try **Open Atlas example** for the fully configured [original assembly](apps/studio/public/examples/atlas.glb), or import that GLB yourself to start with unmapped parts. Use the bottom tabs in any order.

1. **Import** a STEP (`.step` or `.stp`), GLB or embedded glTF with the file picker, or drop it anywhere in Build. Name the robot. Return to Import to record source and license or remove geometry. Replace keeps the profile and motor wiring but clears visual assignments, alignment and custom axles. New, load and import start fresh undo histories.
2. **Align** the whole model with the green +Y arrow. +X is right and +Z is up. Check measured width, length and height against known dimensions. STEP uses the units declared in the file and starts with CAD Z up. glTF normally uses metres and Y up. For glTF, only use 0.001 scale if millimetres were exported as metres. **Center & ground model** places the visible bounds on the grid. **Use measured dimensions** explicitly copies those measurements into the simulation envelope. Review any overhanging parts first.
3. **Configure** by selecting the frame in Assembly and assigning Chassis. Pick each wheel group and assign front left, front right, rear left and rear right as seen from the driving position. Assign multiple sibling parts to one role as needed. Descendants inherit the role. A dash means unmapped. For Atlas, use Frame and the four Hub groups. A single mesh drives as a static body. Enable generated wheels for missing roles if useful. Once Physics has joints, **Moves with joint** binds a selected part (and its descendants) to a joint body so it turns or slides with it in Dynamic mode and in Replay. Model the part at joint position zero and place the joint anchor on the CAD pivot.
4. For each wheel, check the cyan pivot marker. **Use mesh center** takes the center of its visible bounds. **Use layout** follows track, wheelbase and radius. Set the spin axis in robot XYZ, usually (1, 0, 0). Select a motor ID to swap assignments. Enter unique hardware names, direction and measured drivetrain values. Check any suggested layout before accepting it. Mounts in Configure remain descriptive. Create working links and probes in Physics using unique hardware names.
5. **Validate** or click **Simulate** to review errors and warnings. **Apply & simulate** resets the run, including pose, telemetry and script. Press **W** and inspect **Motors**. **Close** instead returns to the previous paused run. [Imported robot in motion](docs/imported-drive.png).

Pick a part on screen or in the tree. Double-click its row or press **F** to focus. Use the eye to hide it. Select the robot name to edit the whole assembly. Drag the [translation or rotation gizmo](docs/alignment.png), switch World/Local axes, or type values and press Enter. Numeric offsets use robot axes. Snap uses 5 mm or 15°. Escape exits the tool. Undo and redo use Ctrl or Cmd + Z and Shift + Ctrl or Cmd + Z outside inputs. Camera controls remain available in both modes.

For DAISY, run `node examples/daisy.mjs /path/to/DAISY.twin /private/output/DAISY-FORM.twin` with the original F0 package and a new output path. Import the corrected copy. Use **Diagnostic layers → Collider wireframes**, **Hide robot meshes** and **Wheel contacts and mounts** independently. Expand **Physics → Robot geometry** for local coordinates and IDs. See the [FORM verification and F3 handoff](docs/fidelity/FORM.md).

For [F3 ACTUATE](docs/fidelity/ACTUATE.md), append a new private `ACTUATE.scenario.json` output path to that conversion command. Load it through **Choose environment** after applying the new robot. Under **Physics**, set intake +1 and linked transfer +0.70, spin up the wheel with **Target RPM**, then set **Gate open** to 1. Reverse both rollers to purge. Scroll to **descorer** and set 0 to deploy or 1 to stow. **Practice** lists held IDs. Pause releases roller demands and closes the gate on resumption. Existing geometry-only packages need reconversion.

**Save** writes the full robot to this browser's Library on the current origin. After refreshing, choose Build → Library and select the saved row. Rename in Robot name and save again. Duplicate creates an independent draft. Confirm deletion using the trash button. Applying a draft and exporting a package do not save it locally. Export a **.twin** backup before clearing browser data or changing hosts. Open that file with Import file in another workspace. It receives a fresh ID. Storage can be limited by quota or private browsing.

### Bring in an FTC assembly from Onshape

Start with CAD you have permission to use. Keep the chassis and each wheel in separate selectable groups. Remove unnecessary hardware detail. Right-click the Assembly tab, choose Export and select STEP. Open the downloaded file directly in Build. For GLB exports, use Y up where offered, start at medium or coarse resolution and turn compression off. See the [Onshape export guide](https://cad.onshape.com/help/Content/File/exporting_files.htm). Check the downloaded hierarchy and verify a known distance in Align before using any measured values. A flattened export needs separate wheel meshes for independent rotation. TWIN never signs into Onshape.

### Import limits

- STEP must be a self-contained Part 21 file with renderable faces. Studio tessellates solid and surface geometry locally and keeps the assembly hierarchy and available part colors. Face-level styling and metadata are omitted. Conversion stops after 60 seconds. Simplify large assemblies before retrying. The original STEP bytes travel with the robot in the Library and in .twin exports.
- Use a self-contained GLB 2.0 or glTF 2.0 with one embedded base64 binary buffer. Use one scene, triangle meshes and solid or vertex colors. No external resources, textures, sparse accessors, required extensions, compressed geometry, skins, morph targets, or animation clips. Optional extensions are stripped. Original bytes are preserved.
- For a STEP file over the limit, run `pnpm step:glb <file.step> [out.glb]` and import the GLB instead. It converts each part separately in Node with Studio's STEP decoder, rebuilds the assembly from the STEP placements and simplifies every part with the smallest error, from 0.1 mm up, that keeps the file within the GLB limits below. Deep subassemblies are merged into one mesh per colour when the part or node budget requires it; the summary reports the error and the hierarchy depth kept. `--exclude 'screw|sticker'` leaves out products by name and everything below them. `--detail` sets the tessellation deflection in millimetres (default 0.25). A 613 MiB Fusion export with 1,833 placed parts took about 4 minutes and 2.2 GB of memory and produced a 25 MiB GLB. Like Studio's STEP import, it keeps CAD Z up, so align Y-up exports such as Fusion's in Align.
- To see what makes a STEP file large, run `pnpm step:report <file.step>`. It reads the file in Node without converting geometry and lists the largest parts and subassemblies by stored bytes and B-rep faces. Add `--match 'screw|sticker'` to estimate what removing parts by name would save, `--depth` and `--top` to show more, or `--json` for the full report. CAD tools often store each copy or mirror of a part as separate geometry; the tree shows these as copies.
- Limits include 48 MiB per asset, 4 MiB of scene JSON, 3,000 nodes, depth 56, 1,500 drawn primitives, three million drawn vertices and one million triangles. Reduce detail for slower laptops. Cancellation stops STEP conversion and discards late results for other formats. glTF decoding can briefly occupy the main thread.
- JSON accepts v1 drive profiles and asset-free v2 definitions. Use a package for geometry. Studio currently supports one visual asset per definition. Phase 01 size and wheel-fit limits still apply. Dynamic uses the independent collision volumes in the optional physics section. Visual overhangs can pass through other objects if left outside the volumes. No triangle colliders or joints are inferred from CAD; parts bound to a joint move visually with it.
- The examples use original TWIN geometry. DAISY CAD was unavailable and remains untested. Regenerate the GLB fixtures with Node 24 by running `node apps/studio/fixtures/generate.ts` from the repository root.

## First drive

Press **W** from Ready. Release to brake or coast. Watch actual speed follow the dashed command in Telemetry. Press **Space** to pause. Hold **Q** and click Step once to inspect one turn tick. Press **R** to reset.

| Input                           | Action                                                                                                                                                         |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| W / S, A / D                    | Forward / reverse, strafe left / right                                                                                                                         |
| Q / E                           | Turn counterclockwise / clockwise                                                                                                                              |
| Shift                           | Hold for 30% speed                                                                                                                                             |
| V / I                           | Switch drive frame / zero IMU heading                                                                                                                          |
| Space                           | Play or pause                                                                                                                                                  |
| Step button                     | Advance 1/120 s and pause. While paused, press a fresh drive key for a single command                                                                          |
| R                               | Reset the world, time, commands, IMU, scenario and CSV history. Stop any capture and keep its clip. Keep profile, drive preferences, playback speed and camera |
| Left drag / right drag / scroll | Orbit / pan / zoom                                                                                                                                             |
| F or double-click in Explorer   | Focus selection                                                                                                                                                |
| Home / XYZ indicator            | Restore default camera / look down from above                                                                                                                  |

Select geometry in the viewport or Explorer. Click a selected robot body again for the chassis. Edit the envelope in Inspector, press Enter to commit or Escape to cancel. Smaller envelopes can reduce track or wheelbase. A committed profile change resets the run. Workspace settings remembers the Paper or Ink theme locally. The viewport stays in Ink.

## Driver Station

Open **Driver Station**, connect a controller and press a button. Release the buttons and center both sticks. Studio uses the first connected controller reporting the browser's standard mapping. Device names come from the browser. Xbox-style, DualShock and DualSense support varies with browser, OS and connection. An unsupported mapping is identified and ignored for driving. If the API is unavailable, use the keyboard. Use localhost or a secure browser context.

| Standard control       | Action                                |
| ---------------------- | ------------------------------------- |
| Left stick             | Forward and strafe                    |
| Right stick X          | Turn                                  |
| A / Cross              | Switch between robot and field frames |
| Y / Triangle           | Zero the IMU without moving the robot |
| LB / L1                | Hold slow mode                        |
| LT / RT, right stick Y | Live diagnostics only                 |

Adjust deadzone, sensitivity and latched slow mode in the panel. Field-centric forward follows the IMU reference. Robot-centric forward turns with the chassis. Pausing, losing focus or disconnecting the active controller during manual drive clears pending input. Resume with Play, then center the controller before driving. Readouts preserve the last completed tick including its applied powers. A fresh input is required to resume manual motion. Control loss does not remove simulated inertia. The [Driver Station capture](docs/driver.png) uses a simulated standard controller.

## Configure a robot

**Configuration** edits the [v1 starter](packages/core/src/config.ts). Apply resets the run with the new profile. Save locally also writes one versioned slot for this browser origin, replacing its previous contents. Load saved restores the slot after reload. Starter restores the illustrative defaults. Apply or save before leaving this tab. Invalid combinations are rejected before changing Core. See the [profile editor](docs/configuration.png).

| Starter property                           | Illustrative value                        |
| ------------------------------------------ | ----------------------------------------- |
| Outer width × length × height              | 0.450 × 0.450 × 0.145 m                   |
| Mass                                       | 12 kg, chassis only in Dynamic            |
| Wheel radius / track / wheelbase           | 0.050 / 0.386 / 0.320 m                   |
| Translation / yaw command limits           | 1.8 m/s / π rad/s                         |
| Motor shaft limit / reduction              | 360 rad/s / 10 motor turns per wheel turn |
| Encoder                                    | 28 ticks per motor turn                   |
| Rim acceleration / deceleration            | 4 / 6 m/s²                                |
| Powered or brake response / coast response | 0.08 / 0.65 s                             |
| Zero power / direction                     | Brake / all forward                       |

## Measure a run

1. In **Trajectory**, choose Straight acceleration, Straight braking, Lateral strafe, In-place rotation, Combined motion or Square trajectory. Run resets to center. Scripts use the current robot and fixed tick inputs. Speed changes wall time only. Pause, step or resume the script. Reset returns to manual control.
2. Open **Diagnostic layers** in the viewport. Toggle trajectory, local and world axes, commanded and actual velocity, heading, wheel rates, bounds and field references independently. Clean view hides instrumentation while preserving layer choices.
3. Open **Telemetry** and select channels and a 2–60 s window. Commands are dashed, actual values solid. Select **Motors** for logical power, signed shaft and wheel velocities and encoder positions in FL, FR, RL, RR order. The arrow button collapses the panel and the expand button changes its height.
4. Export **CSV** for up to 60 simulated seconds at 20 Hz. Clear history removes the CSV samples and trail. A captured replay stays available. The trajectory metrics cover the entire run. [Example outcome](docs/trajectory.png).

In Kinematic mode the starter square covers about 3.711 m over 5.8 simulated seconds. Its small closure error reflects the numerical response model only. See [Architecture](ARCHITECTURE.md) for assumptions and equations.

## Development

| Command                                              | Purpose                                                                             |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `pnpm headless`                                      | Run the [one-second Node example](examples/headless.ts) without a browser           |
| `node --expose-gc examples/physics.ts`               | Run the [physical validation and performance example](examples/physics.ts) in Node  |
| `pnpm step:glb <file.step> [out.glb]`                | [Convert a large STEP](examples/step-glb.ts) to a GLB within Studio's import limits |
| `pnpm step:report <file.step>`                       | Report where a [STEP file's bytes](examples/step-report.ts) go before importing it  |
| `pnpm typecheck`                                     | Check Core, Physics, Protocol, Studio and tooling with strict TypeScript            |
| `pnpm lint` / `pnpm format`                          | Lint or format with Biome                                                           |
| `pnpm test`                                          | Run Vitest in Node                                                                  |
| `pnpm exec playwright install chromium --only-shell` | Install the matching headless Chromium once                                         |
| `pnpm e2e`                                           | Build and test an isolated preview on port 4178 at 1280 × 800 and 1440 × 900        |
| `pnpm build`                                         | Type-check and build Studio into `apps/studio/dist`                                 |

For Link changes, set `JAVA_HOME` in the test terminal and keep preview ports 4178 and 10101 free. The Playwright preview uses a dedicated loopback test port so a student’s launcher on 10100 can keep running. The Java build includes dependency-free hardware, telemetry, codec and lifecycle checks. The Node tests exercise the built JAR. The last command includes the real Studio connection in both viewport sizes.

```sh
runtimes/java/gradlew -p runtimes/java clean build
pnpm link:test
TWIN_LINK_E2E=1 pnpm e2e
```

The default Link tests use repository fixtures only. To include the optional Phoenix Force gate check, explicitly authorize a reviewed team checkout with `TWIN_TEAM_ROOT=/path/to/BioBuzz10100 pnpm link:test`. It runs Java with your account permissions and checks source preservation.

See [Architecture](ARCHITECTURE.md) for conventions, equations and limitations, [Roadmap](ROADMAP.md) for upcoming phases and [Contributing](CONTRIBUTING.md) for the review process.

Original project code is available under the [MIT license](LICENSE). See [third-party assets](THIRD_PARTY.md) for Pedro, Gradle, Rapier, font and icon notices.
