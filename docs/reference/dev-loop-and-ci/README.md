# Dev loop and CI

Technical reference for how 3DAnywhere work moves from request to live site: parallel chunk branches, the PR line, the lean Ship Loop, retry handling, budgets, and measured bottlenecks.

## Lean dev loop and PR line

- **Parallel chunk branches:** independent chunks or topic batches code concurrently in isolated worktrees, each on its own branch cut from the latest `main` (no shared integration branch). A PR opens only after the chunk is complete and verified locally.
- **One open PR at a time:** PRs to `main` are processed strictly one at a time, ordered by priority: owner hotfixes first, then features, then tests, tooling, and docs. A PR that fails checks or hits a merge conflict returns to its branch for fixes while the next ready PR advances.
- **Minimal gate & one CI run:** each code PR runs a minimal Phase 1 CI gate (`npm run gate`: typecheck, lint, build/budget, `privacy-scan`, changed `frame-check`, boot-and-render smoke, and `npm run test:changed`; `npm run gate -- --full` runs the full suite) with **one CI run per PR** and no post-land `main` CI run. Feature scaffolding and frame conversion use `npm run new-feature` and `npm run frame-to-component`. Docs-only PRs skip heavy build/E2E CI via path gating.
- **Live smoke & `LAST GOOD`:** every production deploy gets one live smoke check covering core modeling, sketch, save/load, and export before marking `LAST GOOD`. Full E2E journey suites and performance suites run once per cycle in the background and file non-blocking backlog issues rather than blocking PRs.
- **Quarantine flakes & local rebases:** a test that fails once for reasons unrelated to the change is quarantined and logged rather than retried blindly. Branches rebase onto `main` only on real conflicts. Feature documentation rides inside the feature PR.
- **Rollback policy:** roll back production to `LAST GOOD` only when the live site itself is broken (fails to load, offline fails, or data-loss risk). Degraded-but-running beats a clean rollback; red CI never triggers a rollback.
- **Retry until pass:** fix on the first failure, search documentation/sources on the second failure, record a blocker note on a third failure and switch to a fresh approach each round (moving repeated identical failures after three rounds to the stuck list so parallel streams keep moving).
- **Check-in cadence & public privacy scope:** project-manager check-ins follow a **10 / 30 / 45 / 60 minute** backoff ladder, holding at 60 minutes while no failures occur and resetting to 10 minutes after a failure. Privacy rules apply to all public surfaces (repository, commits, PRs, issues, public docs, guides, mockups, test data, and live site), leaving local developer-machine files outside the repo unaffected.
- **Budgets from measurement:** bundle caps and performance budgets are set strictly from measured build output plus headroom in the first PR that requires a cap adjustment. Large new features stay lazy-loaded with offline precaching intact.

## Measured bottlenecks (Dec 1, 2026 baseline)

| Share of a 206-minute build day | Activity |
| --- | --- |
| 40% | Agents building |
| 37% | Integration, merge, and rework |
| 17% | Idle gaps |
| 7% | CI and proof |

- **E2E suite:** accounted for 70–75% of every CI run (full test matrix × 3 input projects). Mitigation: Phase 1 fast push tier (`frame-check` + boot-and-render smoke + changed-file tests), cached browsers, and background full runs.
- **Serial launches & idle gaps:** launching independent chunks in isolated worktrees removes cross-stream waits.
- **Shared-file rework:** isolating shared hot files (such as `design/README.md` or schema bumps) and unioning rows at rebase keeps merge conflicts rare.
- **Build speed baseline:** production web build ~30 s; non-E2E CI checks ~75–95 s.

## Sources

- Project workflow and merge policy: [DEV-WORKFLOW.md](../../../DEV-WORKFLOW.md)
- Testing policy and CI gates: [TESTING.md](../../../TESTING.md)
- Performance architecture and bundle budgets: [ARCHITECTURE.md](../../../ARCHITECTURE.md)
