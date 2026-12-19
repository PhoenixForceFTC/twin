# RELAY · Next coding agent

**Recommended next milestone:** continue F2 FORM, beginning with DAISY frame/placement reproduction and verification of the existing reduced geometry. Finish the F2 acceptance cases in the [FIDELITY roadmap](../fidelity/SPRINT_ROADMAP.md#f2--form). F3 Link implementation follows that device contract; feasibility research can proceed independently.

## Start here

1. Read [AGENTS.md](../../AGENTS.md), [STATUS](STATUS.md), [DECISIONS](DECISIONS.md) and the [F0 audit](../fidelity/AUDIT.md). Inspect the live TWIN tree before editing.
   ```sh
   git status --short --branch --untracked-files=all
   git log -1 --oneline
   git diff --stat
   git diff --cached
   ```
2. Review the F2 changes and untracked files before extending them. The tree changed during RELAY setup (see STATUS); check for concurrent work and rerun the baseline. Work in place and preserve their original intent. Keep the private DAISY package and converted derivatives out of source control.
3. Reconcile the original F0 geometry/placement failures with the new FORM profile. Reproduce both results, quantify the reference offset and clearance in both directions, and test whether changing the estimator seed leaves the physical spawn unchanged. Retain original failures as regression evidence. Use the [hardware map](../fidelity/DAISY_HARDWARE_MAP.md) for digest checks, frame formulas, original start cases and reproduction steps.
4. Verify the six authored V1 starts against the selected pinned V1 bundle, recording original rejections and any differences. Keep a distinct valid surveyed or explicitly synthetic fixture. Seek team approval for actual cable routing and stowed geometry; keep physical acceptance open until evidence exists. Follow [F2's exit criteria](../fidelity/SPRINT_ROADMAP.md#reference-geometry-and-reproduction-cases).
5. Once placement is established, implement and test the independent drive/odometry contract and proceed to F3 as specified by the roadmap. Coordinate V1 source repairs with its maintainers and keep generated outputs and team tuning under that repository's own rules.

## Relevant files

| Area | Entry points |
| --- | --- |
| FORM reconstruction and regressions | [daisy.ts](../../apps/studio/src/daisy.ts), [daisy.test.ts](../../apps/studio/src/daisy.test.ts), [private conversion](../../examples/daisy.mjs) |
| CAD and diagnostics | `apps/studio/src/asset.ts`, `library.ts`, `spatial.ts`, `Assembly.tsx`, `Scene.tsx`, `PhysicsPanel.tsx` |
| Core placement and motion | `packages/core/src/field.ts`, `drive.ts`, `physics.ts`, `replay.ts`; `packages/physics/src/index.ts` |
| F1 baseline | `packages/core/src/matter.ts`, `packages/physics/src/matter.ts`, `apps/studio/src/biobuzz.ts`, `courses.ts`, `fieldScoring.ts`; [MATTER evidence](../fidelity/MATTER.md) |
| Later device integration | `packages/protocol/src/pedro.ts`, `runtimes/java/`, [Link compatibility](../fidelity/LINK_COMPATIBILITY.md) |

## Checks

Run from the TWIN root (Node 24, pnpm 11.25.0). Install with `pnpm install --frozen-lockfile` if needed.

```sh
pnpm exec vitest run apps/studio/src/daisy.test.ts
pnpm exec vitest run packages/physics/src/matter.test.ts packages/physics/src/hive.test.ts apps/studio/src/matter.test.ts apps/studio/src/courses.test.ts
pnpm typecheck
pnpm lint
pnpm test
pnpm build
node --expose-gc examples/physics.ts
node examples/field.ts
node examples/competition.ts
pnpm e2e
```

For the optional local FORM package check, substitute authorized paths for the original exact-digest package and a new output filename. The converter checks source hashes and refuses to overwrite output.

```sh
node examples/daisy.mjs /path/to/DAISY.twin /path/to/new-DAISY-FORM.twin
```

An ad hoc `.form-browser.mjs` was present initially but disappeared during RELAY setup. If a concurrent agent retained it, it expected a Studio preview at `http://127.0.0.1:4178` and imported a private FORM package, saved/reloaded it and opened Dynamic diagnostics. Otherwise use the standard browser suite and verify that same import, reload and diagnostics flow manually with an authorized local package.

For Java/Link work use JDK 21 and free isolated ports 4178 and 10101.

```sh
runtimes/java/gradlew -p runtimes/java build --offline
pnpm link:test
TWIN_LINK_E2E=1 pnpm e2e
```

## Known failures and acceptance

- The implementation snapshot checked during setup passed typecheck, lint, build and all 168 tests. Rerun after the observed concurrent change. Bundle-size warnings are recorded in STATUS. Private conversion, browser and Link checks remain to be rerun on the current FORM tree.
- F0 observed original DAISY rear collision/placement errors, previous V1 Zenith validation and asset mismatches, and generated Java compilation failures. Use the exact revision-specific results and reproduction commands in [AUDIT](../fidelity/AUDIT.md#checks-performed), [DAISY_HARDWARE_MAP](../fidelity/DAISY_HARDWARE_MAP.md#reproducing-the-geometry-results) and [LINK_COMPATIBILITY](../fidelity/LINK_COMPATIBILITY.md). Do not treat those historical failures as newly reproduced.
- No physical acceptance for MATTER or FORM. Refer to [CALIBRATION_PLAN](../fidelity/CALIBRATION_PLAN.md) for measurements and independent validation.

At the end of the milestone, refresh all three RELAY documents per AGENTS.md. Include actual tree state, precise check results and the next concrete task.

## FORM implementation handoff · supersedes setup checks above

Start F3 — ACTUATE geometry work with the [shaft, aperture and child-frame table](../fidelity/FORM.md#f3-handoff) and apps/studio/src/daisy.ts. Verify gate identity, stow sweep, roller compression and release frame before implementing contact behavior. Run `pnpm exec vitest run apps/studio/src/daisy.test.ts` and the exact-package conversion above. The converter and private Chromium smoke succeeded. Final build, lint and 169 unit tests passed, plus 58 Link-enabled browser checks on the development preview. The temporary smoke script is outside the checkout. No new V1 route or Java qualification. Preserve earlier placement failures and survey requirements separately.
