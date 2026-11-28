# tools

Scripts that are not part of the app:

- `new-tool.ts` (`npm run new-tool -- --feature <feature> --name <tool-name>`) — generates a feature tool skeleton (`params.ts`, `state.ts`, `tool.ts`, `README.md`) and its test-triple stubs (`<name>.test.ts`, `<name>.golden.test.ts`, `e2e\journeys\<feature>-<name>.spec.ts`).
- `new-tool.test.ts` — Vitest suite running the generator in a temp folder and verifying files, boundary rules, ESLint, and Prettier.
- `lint-boundaries.test.ts` and `fixtures\lint\` — boundary, device-API ban, and size-cap proof tests.
- `spike-baseline.ts` (`npm run spike:baseline`) — builds `dist\`, serves it locally with isolation headers, runs `/spike.html` in headless Chromium, writes `test-results\spike-baseline.json`, and prints the JSON payload.
- `spike-results-api.test.ts` — Vitest suite for `api\spike-results.js`.

_See `ARCHITECTURE.md` and `TESTING.md` in the project / repo root._
