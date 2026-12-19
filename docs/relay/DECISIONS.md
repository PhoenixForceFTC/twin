# RELAY · Architectural decisions

These summarize established constraints and their consequences for the current work. [AGENTS.md](../../AGENTS.md) is canonical for engineering instructions. [ARCHITECTURE.md](../../ARCHITECTURE.md) describes the implemented contracts. Detailed FIDELITY decisions, alternatives and scientific evidence are in the [sprint roadmap](../fidelity/SPRINT_ROADMAP.md#architectural-decisions).

| Decision | Reason and rejected alternatives | Reference |
| --- | --- | --- |
| Core owns one 120 Hz simulation clock and one motion backend per tick. Rapier solves Dynamic motion. Studio renders and supplies input. | Headless repeatability and a single physical truth. Reject render-driven stepping, simultaneous integration and solver pose overrides. | [Architecture](../../ARCHITECTURE.md) |
| Keep SI contracts and explicit transforms for V1, TWIN, CAD and sensors. Retain distinct physical origin, COM, Pinpoint datum and estimator seed. | Centre offsets and different heading conventions affect contact and localization. Reject naive reuse of the demo Pedro transform or automatic pose corrections. | [DAISY frames](../fidelity/DAISY_HARDWARE_MAP.md#frames-and-start-placement) |
| Preserve immutable imported assets and author separate bounded collision primitives, with versioned metadata. | Visual edits and CAD extents alone cannot define physics. Reject triangle-mesh collision as the default and unverified rescaling or removal of mass. The current FORM profile is digest-bound and provisional. | [DAISY geometry](../fidelity/DAISY_HARDWARE_MAP.md#cad-identity-and-rear-clearance) |
| Keep original team Java in control through an authorized, supervised Link worker. Core supplies observed device state. | Allows actual team decisions and timing to be tested. Reject a route interpreter, replacement controller or parallel Java physics plant. Negotiate device support and expose failures. | [Link compatibility](../fidelity/LINK_COMPATIBILITY.md) |
| Physics supplies contacts and motion; trusted season rules own scoring; replay is passive. | Scoring needs event provenance and repeat-safe assessment. Reject scripted score based on commanded shots or replaying commands during review. | [MATTER](../fidelity/MATTER.md) |
| Keep specification, derivation, estimate and physical measurement distinct. | Numerical checks establish behavior of a model; held-out physical trials establish its calibrated validity. Reject guessed measurement claims, tuning changes to hide differences and relaxed acceptance assertions. | [Calibration plan](../fidelity/CALIBRATION_PLAN.md) |

At each milestone, record new decisions or mark an existing decision superseded with the reason and reference. No new application architecture decision was made in establishing RELAY.

## FORM · 2026-12-18

[Use an offline digest-locked derivative](../fidelity/FORM.md) for DAISY. Removing the entire battery loses real structure. Hiding the wire alone leaves the independently authored solid unchanged. Center the v2 profile on the stowed footprint and preserve the Pinpoint offset as a named datum so existing placement, scoring and inertia consumers agree. Do not silently rewrite estimator seeds.
