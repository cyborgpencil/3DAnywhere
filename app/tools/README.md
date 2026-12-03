# tools

Scripts that are not part of the app:

- `new-tool.ts` (`npm run new-tool -- --feature <feature> --name <tool-name>`) — generates a feature tool skeleton (`params.ts`, `state.ts`, `tool.ts`, `README.md`) and its test-triple stubs (`<name>.test.ts`, `<name>.golden.test.ts`, `e2e\journeys\<feature>-<name>.spec.ts`).
- `lint-boundaries.test.ts` and `fixtures\lint\` — boundary, device-API ban, and size-cap proof tests.
- `check-budgets.ts` (`npm run budget`) and `check-budgets.test.ts` — checks four budgets (initial-load gzipped JS 512,000 B; total precached gzipped JS 900,000 B; largest WASM 24 MiB raw; total WASM 12 MB gzipped) and verifies all WASMs and the kernel worker are in the `sw.js` precache. Initial-load JS is the entry script and `modulepreload` chunks in `dist/index.html`, everything they import statically, and the kernel worker script; dynamic imports count only toward the total.
- `privacy-scan.ts` (`node tools/privacy-scan.ts <git-range>`, with `PR_TITLE` and `PR_BODY` in the environment) — CI job `privacy`: scans commit messages, author and committer identity, and the PR title and body for emails, commit trailers, task ids, IP addresses and local paths. Extra private patterns go in the git-ignored `.privacy-local.txt` (one regex per line).
- `spike-baseline.ts` (`npm run spike:baseline`) — builds `dist\`, serves it locally with isolation headers, runs `/spike.html` in headless Chromium, writes `test-results\spike-baseline.json`, and prints the JSON payload.

_See `ARCHITECTURE.md`, `TESTING.md`, and `TEST-COVERAGE.md` in the project / repo root._
