# Measuring a reference robot

TWIN ships illustrative values. No DAISY measurements or comparisons are included. A reference entry is a record of one configuration and test condition. A measured entry alone does not validate the simulation.

## Record the setup

In **Build → Physics → Reference**, select **User estimate** for an assumption or **Measured** for observations from a physical trial. Enter only known fields. All values are nonnegative magnitudes. Put direction, units, hardware revision, load, test ID and a reference to the raw log in **Trial notes**. Save the robot to the Library or export a .twin file. Duplicate the project before changing conditions or mixing sources. The reference stays separate from the active profile. TWIN does not fit or apply it.

For DAISY, start with a revision-controlled parts list, battery state and voltage under load, wheels and gearing, firmware, test surface and payload. Record the date, operator, test area, robot origin and starting heading. Record what is installed for each trial. Use the team's normal supervised robot test procedures and a clear test area with room to stop.

Use a calibrated scale, measured field markers and a fixed camera with time stamps or an independent position tracker. Track two markers fixed to the chassis to recover the center and unwrapped yaw. Establish the floor scale and check perspective against a withheld distance. Align external time and robot logs to the same visible event. Report frame interval, timing offset and spatial uncertainty. Log commands, timestamps, motor velocities, counts, IMU and available voltage. Keep encoder estimates separate from measured chassis travel to reveal slip.

## Collect repeatable trials

Start at rest and use recorded, repeatable command steps. Repeat in both directions, at least three times per condition where practical. Keep trial traces and report median and spread. Discard a trial only with a recorded reason. Use matching direction, command magnitude, load and zero-power behavior in TWIN.

| Reference field                         | Procedure                                                                                                                                                                                                                                                         |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chassis mass in kg                      | Weigh the assembled robot in test condition. Subtract independently weighed links that will have their own simulated mass. Check the sum against total mass. Measure the support reactions at known locations to estimate horizontal center of mass if available. |
| Max speed in m/s                        | Track straight displacement along the initial forward axis. Fit a line over a sustained speed plateau with room to stop. Report the slope magnitude and command. Leave blank if there was no plateau.                                                             |
| Time to 95% in s                        | From the command edge to the first sustained crossing of 95% of that plateau. Record the window used to estimate speed and the hold interval. Keep observed time to plateau in the notes.                                                                         |
| Stop distance in m                      | At a repeatable initial speed command zero power. Measure displacement along travel from that edge to sustained rest. Define rest using tracker noise. Run brake and coast separately.                                                                            |
| Lateral accel in m/s²                   | Strafe without yaw. Measure the change in signed lateral velocity over a specified rise interval, such as 10–80% of steady lateral speed. Divide by elapsed time. Report heading drift separately.                                                                |
| Max yaw in rad/s and yaw rise time in s | Turn in place. Fit the slope of unwrapped yaw over steady rotation. Use the same 95% rule on angular speed. Compare the independent heading with the robot IMU.                                                                                                   |
| Mechanism travel in s                   | Log one joint command and track the physical output independently with known start and end references. Time to settle within a stated position tolerance. Record direction, load, travel range and joint ID.                                                      |

## Compare and validate

1. Reproduce mass distribution, envelope, wheel centers and ratios. For unobstructed runs, clear sandbox props and choose a command interval that avoids the walls in both traces. The built-in scripts are characterization inputs. Use their actual power and duration from [scenarios.ts](../packages/core/src/scenarios.ts) or schedule an identical tick trace in Node.
2. Export CSV for trends and .twinrun for every tick. Align to the command edge. A CSV interval spans 50 ms and a simulation tick spans about 8.33 ms. Interpolate comparisons onto a common time grid, retain the original measurements and report alignment uncertainty.
3. Compare steady speeds, rise times, stop distances, lateral acceleration, trajectory and mechanism endpoints. Record signed error (simulated minus measured), absolute error, and RMS position and heading errors over a common window. Use percentages only when the reference is well away from zero.
4. Tune a copy using a subset of trials. Check dimensions and encoder signs before changing reduction or speed. Then vary acceleration, braking, drive effort, grip and damping one at a time. Avoid fitting both grip and force from one launch because the smaller bound dominates. Record every change.
5. Freeze the profile. Test unseen runs at different demands, directions and loads. Publish the raw evidence, test conditions, profile, TWIN and solver versions, comparison plots, tolerances agreed in advance and failures. Claim calibration only for behavior and operating ranges supported by those results.
