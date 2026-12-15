# Contributing

Use the Node and pnpm versions in [README.md](README.md). Read [AGENTS.md](AGENTS.md) and [ARCHITECTURE.md](ARCHITECTURE.md) before modifying shared behavior.

1. Describe the behavior you expect. For a simulation problem, include initial dimensions, tick-indexed commands, units and expected tolerances.
2. Keep changes focused. Add a regression in Core for math and in Playwright for workspace behavior. Document new controls and assumptions.
3. Run `pnpm format`, review the diff, then run `pnpm lint`, `pnpm test` and `pnpm build`. The build includes type checking. Run `pnpm e2e` for browser changes and inspect screenshots in `test-results`.
4. In the pull request, summarize the user-visible effect, checks performed, limitations and relevant screenshots. Explain how any measured calibration data was collected.

Contribute original code under the MIT license. Include the source, license and attribution of redistributable assets in [THIRD_PARTY.md](THIRD_PARTY.md). Exclude secrets, generated build output and private team data.
