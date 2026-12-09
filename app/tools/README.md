# tools

Scripts that are not part of the app:

- `new-tool.ts` (`npm run new-tool -- --feature <feature> --name <tool-name>`) — generates a feature tool skeleton (`params.ts`, `state.ts`, `tool.ts`, `README.md`) and its test-triple stubs (`<name>.test.ts`, `<name>.golden.test.ts`, `e2e\journeys\<feature>-<name>.spec.ts`).
- `lint-boundaries.test.ts` and `fixtures\lint\` — boundary, device-API ban, and size-cap proof tests.
- `check-budgets.ts` (`npm run budget`) and `check-budgets.test.ts` — checks four budgets (initial-load gzipped JS 512,000 B; total precached gzipped JS 1,150,000 B; largest WASM 24 MiB raw; total WASM 12 MB gzipped) and verifies all WASMs and the kernel worker are in the `sw.js` precache. Initial-load JS is the entry script and `modulepreload` chunks in `dist/index.html`, everything they import statically, and the kernel worker script; dynamic imports count only toward the total.
- `privacy-scan.ts` (`node tools/privacy-scan.ts <git-range>`, with `PR_TITLE` and `PR_BODY` in the environment) — CI job `privacy`, required: scans commit messages, author and committer identity, the PR title and body, the names of added or changed files, and the lines each commit adds. It flags emails, commit trailers, task ids, IP addresses, local paths, secret shapes (keys, tokens, JWTs, password assignments) and file names such as `.env`, key files and `*.local.*` notes. Extra private patterns (machine names, usernames) go in the git-ignored `.privacy-local.txt` and, in CI, the optional `PRIVACY_LOCAL_PATTERNS` repository secret (one regex per line).
- `license-check.ts` (`npm run license-check`) — CI job `licenses`, required, runs on every PR: reads `package-lock.json` and fails any package whose SPDX licence is not on the allow-list (permissive OSI licences; MPL-2.0 and CC-BY-4.0 for dev-only packages; the two named LGPL WASM libraries). Unknown, missing and copyleft licences fail (`ARCHITECTURE.md` §10).
- `spike-baseline.ts` (`npm run spike:baseline`) — builds `dist\`, serves it locally with isolation headers, runs `/spike.html` in headless Chromium, writes `test-results\spike-baseline.json`, and prints the JSON payload.

_See `ARCHITECTURE.md`, `TESTING.md`, and `TEST-COVERAGE.md` in the project / repo root._
