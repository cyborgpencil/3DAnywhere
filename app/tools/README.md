# tools

Scripts that are not part of the app:

- `new-tool.ts` (`npm run new-tool -- --feature <feature> --name <tool-name>`) — generates a feature tool skeleton (`params.ts`, `state.ts`, `tool.ts`, `README.md`) and its test-triple stubs (`<name>.test.ts`, `<name>.golden.test.ts`, `e2e\journeys\<feature>-<name>.spec.ts`).
- `lint-boundaries.test.ts` and `fixtures\lint\` — boundary, device-API ban, and size-cap proof tests.
- `check-budgets.ts` (`npm run budget`) and `check-budgets.test.ts` — checks the gzipped JS bundle cap (500 KiB, no WASM) and verifies all WASMs and the kernel worker are in the `sw.js` precache.
- `spike-baseline.ts` (`npm run spike:baseline`) — builds `dist\`, serves it locally with isolation headers, runs `/spike.html` in headless Chromium, writes `test-results\spike-baseline.json`, and prints the JSON payload.

_See `ARCHITECTURE.md`, `TESTING.md`, and `TEST-COVERAGE.md` in the project / repo root._
