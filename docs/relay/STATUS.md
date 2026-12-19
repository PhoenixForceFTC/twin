# RELAY · Status

**Snapshot:** 2026-12-18 (local) · **Branch:** `main`, tracking `origin/main` · **HEAD:** `9f59d86` (Phase 05 Finished). The local tracking ref matches HEAD. No fetch was performed.

## Current phase

FIDELITY Phase 05.5b / F1 MATTER is software-verified per [MATTER](../fidelity/MATTER.md). F2 FORM is in progress in the working tree. Neither phase's uncommitted work is in HEAD. The [FIDELITY roadmap](../fidelity/SPRINT_ROADMAP.md) defines the remaining milestones and acceptance criteria.

## Completed or present in the tree

- Committed phases 00–05C cover Studio, robot builder, Rapier simulation/replay, FTC Java Link, BIOBUZZ competition practice and demo Pedro integration.
- F1 MATTER implementation includes the physical parameter registry, BIOBUZZ 1.3.0 field, passive HIVE hinges, ball dynamics, scoring observations, replay and diagnostics. F1's earlier numerical and official-scenario results are recorded in [MATTER](../fidelity/MATTER.md#reproduction-and-performance). Physical acceptance is open.
- Early F2 FORM implementation includes a digest-bound DAISY reconstruction, provisional reduced collision solids and articulated links, geometry tests, a private package conversion script, initial joint-pose preview and geometry diagnostics. These are present as unfinished changes.

## Working tree at RELAY creation

Before RELAY, there were 25 modified tracked files, 18 untracked files and no staged changes. The following is the complete pre-existing inventory, grouped by directory.

| State | Files |
| --- | --- |
| Modified | `ARCHITECTURE.md`, `README.md`, `ROADMAP.md`, `docs/COMPETITION.md`, `docs/ENVIRONMENTS.md`, `examples/field.ts`, `tests/environment.spec.ts` |
| Modified · `apps/studio/src/` | `Assembly.tsx`, `Course.tsx`, `Physics.module.css`, `PhysicsPanel.tsx`, `Practice.tsx`, `Scene.tsx`, `competition.ts`, `courses.test.ts`, `courses.ts`, `spatial.ts`, `studio.ts` |
| Modified · `packages/core/src/` | `drive.ts`, `field.ts`, `index.ts`, `physics.ts`, `replay.ts` |
| Modified · `packages/physics/src/` | `index.ts`, `transport.ts` |
| Untracked · root/examples | `.form-browser.mjs`, `examples/daisy.mjs` |
| Untracked · `apps/studio/src/` | `biobuzz.ts`, `daisy.test.ts`, `daisy.ts`, `fieldScoring.ts`, `matter.test.ts` |
| Untracked · `packages/core/src/` | `matter.ts` |
| Untracked · `packages/physics/src/` | `hive.test.ts`, `matter.test.ts`, `matter.ts` |
| Untracked · `docs/fidelity/` | `AUDIT.md`, `CALIBRATION_PLAN.md`, `DAISY_HARDWARE_MAP.md`, `LINK_COMPATIBILITY.md`, `MATTER.md`, `PHYSICS_REFERENCE.md`, `SPRINT_ROADMAP.md` |

RELAY adds an unstaged change to `AGENTS.md` and four untracked files (`CLAUDE.md` and the three RELAY documents). During setup, `.form-browser.mjs` disappeared and `spatial.ts` changed outside the RELAY edits. Final observed tree: 26 modified tracked files, 21 untracked files, no staged changes. Recheck the tree and coordinate with any concurrent agent before continuing. RELAY did not stage, commit or edit existing application code.

## Verification of this implementation snapshot

macOS, Node 24.18.0, pnpm 11.25.0, existing dependencies.

| Check | Result |
| --- | --- |
| `pnpm typecheck` | Passed |
| `pnpm lint` | Passed (168 files, no fixes) |
| `pnpm test` | 168/168 passed, 21 files |
| `pnpm build` | Passed; Vite warns about chunks over 500 kB |

The private DAISY conversion, FORM browser script, full browser suite, Java runtime, Link integrations and physical experiments were not rerun during RELAY setup. Earlier F1 results apply to the earlier F1 snapshot. The checks above preceded the final observed concurrent change; rerun the baseline before closing FORM.

## Unfinished work and blockers

- Complete F2 geometry and coordinate-frame reproduction including exact V1 starts, Pinpoint datum versus physical spawn and estimator seed, clearance and measured/synthetic fixtures. The current reduced hull and mass/COM are provisional. Drive and independent odometry evidence remain open.
- F0 identified incompatible V1 source/generated assets and planner parity, as well as generated autonomous compilation failures in TWIN Link. These are historical audited revisions. Recheck the selected team revision before relying on them. See [audit](../fidelity/AUDIT.md), [Link compatibility](../fidelity/LINK_COMPATIBILITY.md) and [priority blockers](../fidelity/SPRINT_ROADMAP.md#blockers-in-priority-order).
- Preserve independent physical validation for F5 and exact-routine qualification for F6. The currently available simulation evidence does not establish as-built DAISY or match accuracy.

## FORM implementation update · supersedes the setup snapshot above

2026-12-18, main 9f59d86 tracking origin/main. No staged files. Existing F1, concurrent RELAY and F2 changes remain unstaged or untracked. [Geometry software and evidence](../fidelity/FORM.md) completed for 05.5c. Final typecheck/build, lint, 169 unit tests, physics lifecycle example and deterministic private conversion passed. Link-enabled browser suite passed 58 cases on the development preview and the private import/save/reload smoke passed. Physical acceptance, six V1 start reconciliation and independent odometry remain open.
