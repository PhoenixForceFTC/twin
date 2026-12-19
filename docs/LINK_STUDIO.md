# TWIN Link in Studio · Phase 04C

Use the Link panel in **Simulate** to run one reviewed Java OpMode with the robot already in the viewport. Build edits the same robot. Replay reads recorded state and can run with Java shut down. The ordinary browser simulator works without the companion.

![Studio connection instructions on a 1280 × 800 display](link-setup.png)

## First run

1. Install Node 24, pnpm 11.25.0 and a full JDK 21. Set `JAVA_HOME` to the JDK root. Check `java -version` and `javac -version`. Open two terminals in the TWIN checkout. In the first, run `pnpm install --frozen-lockfile` once and then `pnpm dev`.
2. Open [local Studio](http://localhost:5173), choose **Simulate → Link** and keep that tab open. In the second terminal run the following command after reviewing the [bundled examples](../examples/ftc/TeamCode/src/main/java/labs). The first launch may download Gradle and the pinned Pedro Core sources for TWIN. See the [autonomous workflow](AUTONOMOUS.md) for the Pedro examples.

   ```sh
   ./link --trust-project examples/ftc
   ```

   On Windows with JDK 21 on PATH use PowerShell.

   ```powershell
   .\runtimes\java\gradlew.bat -p runtimes/java jar
   java -jar runtimes/java/build/libs/twin-link.jar --trust-project examples/ftc
   ```

3. Paste the terminal’s 64-character token into **Local token**. Select **Connect**. Check the source displayed by Studio against the terminal selection. Select **Authorize project**. The terminal command grants trust to the selected files. This second step confirms which source Studio is about to discover.
4. In **Program**, select **B · Half second** under Autonomous. The starter’s four mapped motors are sufficient. Leave **No controller** selected and **Record** checked. Select **Compile**, then check **Compatibility** and return to Program. A successful build confirms desktop compilation. The worker checks additional lookups when they execute.
5. Export any previous clip you want to keep. **INIT** resets the world and history. Recording starts a new clip. Wait for the Java telemetry key **Waiting**, then select **START**. The robot drives forward for half a simulated second. At 60 ticks, the OpMode reports the elapsed time and returns. Power is released automatically. A slower laptop can take longer than half a second of wall time.
6. Open **Replay**. Select START or RETURN in Run events and step through the recorded motion. **Export run** saves a portable `.twinrun`. Importing the clip never connects to Java. Return to Simulate and reconnect for another run.

## Driver Station

![Compiled Mecanum TeleOp moving a Dynamic robot in Studio](link-running.png)

| Example | Robot and input | What to observe |
| --- | --- | --- |
| A · Mecanum | Starter, **Example** or centered standard gamepads | The scripted example supplies 50% forward stick and operator right trigger. Check both IDs and encoder speed, then press STOP. |
| B · Half second | Starter, no controller | Waiting at INIT, 0.5 s on completion. |
| C · Encoder threshold | Starter, no controller | The OpMode decides when to stop using shaft counts. |
| D · Approach cube | Hardware → Load example bench | The forward ray measures the cube. The program stops below 20 cm or on an unavailable reading. |
| E · Arm joint | Example bench, **Example** input | The reversed, scaled servo command moves the arm. Compare the logical position with the solved angle in Replay. |

**Program**, **Hardware**, **Compatibility** and **Console** are tabs in one session. Choose a different OpMode before INIT without reconnecting. Selecting a new class requires a new compile. Disabled candidates remain in the list. Use the refresh button after saving edits in your IDE. The list also refreshes about every five seconds while connected or ready. A changed fingerprint invalidates the build. Running code stays on its compiled snapshot. Rebuilding never starts a program.

Java takes exclusive ownership at INIT. Manual driving and scenario playback are suspended. Choose **Standard gamepads 1 + 2** before INIT to sample browser slots 0 and 1. Center sticks and release triggers and buttons to arm. Disconnected inputs go neutral. OpMode code determines how the robot reacts to neutral inputs. Use STOP for a guaranteed cutout.

Each accepted active LOOP advances exactly one 120 Hz tick. **Pause** holds the world and keeps the session alive. **Step** issues one LOOP. A returning program consumes no extra step. **Resume** continues execution. There is no speed multiplier for Java. Supported timers use simulation time. Blocking Java I/O and system clocks use wall time. The displayed exchange duration includes the browser, transport, Java and Core work for the last sampled LOOP. It is separate from the Physics solver timing.

**STOP** requests cooperative termination and releases control. The top toolbar stop aborts immediately. Leaving Link, collapsing the panel, entering Build or Replay, changing the world, losing focus or pressing reset also cancels execution. Live drive powers go to zero. Positional joints hold the last measured position. Momentum and previous recording frames are preserved. Reconnecting requires authorization, compilation, INIT and START again. Ctrl+C closes the launcher.

## Your project and mappings

Stop the previous launcher and run `./link --trust-project /path/to/reviewed/project`. A conventional root selects `TeamCode/src/main/java`. You can supply reviewed source folders or individual Java files, including helper sources, as additional arguments. The browser never chooses arbitrary local paths. Studio shows shortened source labels. Check the actual directories at launch, especially when two projects have the same folder name.

![Hardware table and servo inspector](link-mapping.png)

- **Hardware** derives devices from RobotDefinition v2 and the live simulation. Select a device to locate its wheel, joint, probe or chassis and inspect its operations. Required literal lookups appear first. Names are case sensitive. Helper and computed lookups can surface only at INIT or later.
- Assign a missing name to a compatible device, edit a name, or swap names between supported devices of the same type. **Clear mapping** frees the FTC name and leaves a unique slot name because the robot definition requires named devices. The IMU name is fixed. Applying changes resets the simulation. Validation runs on every change.
- Save your robot before loading the example bench, which replaces the physics layout. Use **Edit physical devices** to add a working joint or probe in Build. A descriptive attachment alone cannot provide data. **Save robot copy** writes an independent entry to **Build → Library** on the current browser origin. No edit changes TeamCode.
- A runtime lookup failure returns you to Hardware for repair. After editing, reconnect and rebuild. For an unsupported type or missing SDK method, choose another program or adapt your own project in your IDE. See the [versioned compatibility matrix](LINK_PROJECTS.md#compatibility-manifest--link-041--protocol-2).

## Logs, recordings and recovery

**Console** keeps the last 200 entries. Filter by severity, search text, toggle auto-scroll, copy the filtered entries or clear history. Timestamps use simulation time. Java stdout and stderr are bounded separately from telemetry. Review diagnostics before sharing. Link shortens paths and masks token-shaped strings, but code can print arbitrary private information.

![Replay of a Java run after the launcher closed](link-replay.png)

Java captures include the robot, engine, program class, source fingerprint, protocol, companion version, FTC layer version, lifecycle events, exceptions, telemetry and solved states. A frame’s drive powers and joint commands describe the completed tick. A STOP marker at that index represents the subsequent cutout. Java source and credentials are excluded by the recorder. Limits are 30 simulated seconds, 32 MiB or 8192 Java annotations. CSV continues to export the existing sampled Core channels. Use a run file for Java telemetry.

| Symptom | Recovery |
| --- | --- |
| Java or javac unavailable | Install the full JDK 21 and point JAVA_HOME at its root. Restart the launcher. |
| Missing project or no enabled OpModes | Check the reviewed path, UTF-8 Java files, package and public class, FTC annotations and Disabled markers. Narrow the selection for oversized trees. |
| Connection refused or already in use | Start one launcher on 10100. Close another client or wait for its lease to expire. Use the documented local Studio origin. |
| 401 or incompatible runtime | Use the latest terminal token. Rebuild Link 0.5.3 for project identification, FTC layer reporting and the Pedro extension. The original `./link` selects the protocol 1 single-file demo. |
| Compilation failed | Open Console. Check the named file, line and symbol. Authorize missing local helper sources by relaunching. No team build or dependency download runs. |
| Missing device, wrong type or unavailable measurement | Check the active layout and mapping. A no-hit reading differs from a missing device. Load a physical layout for joints and probes. |
| Exception, watchdog or lost JVM | Inspect Console and Replay. Remove blocking loops and yield from linear code using idle or a supported active check. Restart a crashed launcher, reconnect and explicitly run again. |
| Session expires | Sessions have a five-second idle lease and a two-minute total limit. The client cuts out after 3.5 seconds between calls. A worker callback has 1.5 seconds. STOP allows 250 ms before local abort. |

### Trust boundary

Run only code you have reviewed. **The worker runs with your operating-system permissions. There is no OS sandbox.** User code can read files, access the network or start subprocesses. TWIN reads approved sources, uses temporary copies and disables annotation processing. It never launches the team's build or deploys hardware. The local supervisor requires an exact loopback Host, an allowed browser Origin when present and a private bearer credential for every POST. Native clients can omit Origin and still require the token. Do not share it, expose the port, use a public deployment or run untrusted downloads. The [wire contract](LINK_PROTOCOL.md#local-http-binding) and [project bounds](LINK_PROJECTS.md#trust-and-bounds) document the detailed limits.

## Phase 04C verification

The [reference matrix](LINK_PROJECTS.md#verification-record) was reproduced on the Dynamic example bench with Link 0.4.2 and the FTC 0.4.1 layer. The original Drive demo also advanced 0.729 m. The external GateTestOpMode check used an illustrative joint with the name `gate_servo`. The three reviewed source files matched their original bytes afterward. These checks establish simulated behavior only.

| Check | Evidence |
| --- | --- |
| Java 21 offline clean build | JAR and hardware, telemetry, lifecycle and codec assertions passed |
| `TWIN_TEAM_ROOT=../BioBuzz10100 pnpm link:test` | 17 passed, covering both protocols, the five bundled programs and the optional team gate check |
| `pnpm test`, `pnpm lint`, `pnpm build` | 73 unit tests, lint, strict type checks and production compilation passed. Vite warned about the Rapier chunk. |
| `TWIN_LINK_E2E=1 pnpm e2e` | 46 Chromium checks passed in 3.5 minutes across 1280 × 800 and 1440 × 900. |
| Launcher diagnostics | Missing JDK and invalid project paths failed before launch with recovery instructions. |
| `node --expose-gc examples/physics.ts` | After 500 world cycles, heap was 17.1 MiB and process RSS was 348.5 MiB. Mean solver time was 0.049 ms and p95 was 0.082 ms. The 3601-frame clip occupied 15,122,628 bytes. These measurements exclude Java and transport. |

On this host the Dynamic bench rendered at 46.7 and 39.9 frames/s respectively under Chromium with SwiftShader. Atlas retained 47 WebGL buffers across four repeated load checks at each size. Java recordings occupied 278,648 bytes for 80 frames and 197,071 bytes for 56 frames. STOP timing varies with the browser. The desktop screenshot shows a single 2.0 ms exchange. These observations do not establish a real-time guarantee.

[Browser tests](../tests/projects.spec.ts) launch the real companion and worker. A negative compatibility test removes one feature from the supervisor response. All successful sessions use the original replies. The tests compile Java, swap and clear mappings, save a robot, measure forward motion, pause and step, exercise STOP and inspect a downloaded run after closing Java. Other cases cover source edits, authentication, unsupported methods, missing computed lookups, exceptions, watchdog expiry, reconnection and transfer to Build. An integration check replaced a source file during motion. The running worker retained its original power, stale INIT failed, and a fresh build applied the edited value only after START. The [original demo](../tests/link.spec.ts) checks focus loss. The isolated preview uses a separate build directory and loopback port 10101 so an existing session on 10100 remains untouched.
