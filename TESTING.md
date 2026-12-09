# TESTING.md - how 3DAnywhere is tested

Last updated: 2026-12-09

Test policy and CI gates for 3DAnywhere. The single source of truth for the list of tests, their counts, and what each test asserts is `TEST-COVERAGE.md`. Tool and architecture rules are in `ARCHITECTURE.md`; the coding and landing flow is in `DEV-WORKFLOW.md`.

## 1. Why this shape

The old app had good tests (92 files, Vitest and Playwright) but tools still behaved differently on phone and desktop, and huge files made every change risky. The new tests aim at two things: **a tool gives the same result with any input device**, and **every tool is small enough to test alone**.

## 2. The test triple (every tool has all three)

Run `npm run new-tool -- --feature <feature> --name <tool>` in `app\` to scaffold a tool folder with these test-triple stubs (`<name>.test.ts`, `<name>.golden.test.ts`, and `e2e\journeys\<feature>-<name>.spec.ts`), or `npm run new-feature -- --feature <slug>` to scaffold a default-OFF feature flag, registry entry, `frame-check` stub, and test triple:

1. **State-machine unit test** (Vitest, Node). Script `ToolEvent`s into the tool with `FakeKernel` and `FakeSolver`, then assert the preview, the produced commands, ✓ Apply and ✗ Cancel behavior, and `canLeave()`. Runs in milliseconds, no browser.
2. **Document golden test** (Vitest, Node). Apply the tool's commands to a known document and compare the serialized result to a stored snapshot. Also covers undo and redo returning the exact previous document, and the file-format migrations (one golden per `schemaVersion`).
3. **Playwright journey** (`e2e\journeys\<tool>.spec.ts`). The journey is written once as semantic steps (tap here, drag from A to B, type a value) and run through all three input drivers.

Other test kinds:

- **Pure-logic tests** for `sketch` (loops, snapping, constraint policy), placement functions for overlays, and layout math.
- **Kernel tests with the real WASM** (Node): Extrude, cut, booleans, STEP round-trip (volume equal within tolerance), STL and 3MF validity, and a **rebuild-time budget** (`ARCHITECTURE.md` §16).
- **Solver tests:** each of the 11 constraint types, over-constraint detection and the conflict list.
- **Counting rule (2026-11-30):** one `it()` / `test()` or table loop (`for` loop) inside a test counts as one test; a Playwright test counts once even though it runs across all three projects; hand checks and CI gates do not count.

## 3. Input parity harness (mouse, touch, pen)

- Playwright has three projects (`app\playwright.config.ts`): **desktop-mouse** (1280 × 720), **inner-screen-touch** and **inner-screen-pen** (both the inner screen below).
- Drivers live in `e2e\drivers\`: **mouse** (`page.mouse`), **touch** and **pen** (Chrome DevTools Protocol input events, `Input.dispatchTouchEvent` and `Input.dispatchMouseEvent` with `pointerType: "pen"`).
- **The assertion:** after the same journey, the **serialized document is identical** across the three projects. Where a device legitimately differs (for example hover exists only for mouse and pen, or desktop `Ctrl+Z` / Blender navigation), the difference lives in the device profile or a project-guarded section inside a kept test (`TEST-COVERAGE.md` §2).
- A **recognizer-level** version of the same test runs headless in Vitest (`normalizer.test.ts`): scripted pointer sequences must produce the same `ToolEvent` meanings.

## 4. The inner screen viewport, desktop pass, and v2 screenshot comparisons

- **Inner screen:** 2256 × 2504 px, held upright like a book. Layout viewport **752 × 835 CSS px at device scale 3** (835 × 3 = 2505, trimmed to 2504), with touch on. The fold is at x = 376 (1128 px); popups and controls stay off the crease.
- **Inner-screen proof (phone back in scope 2026-12-05):** the phone projects run every journey and phone layouts are fixed like any other bug. An inner-screen change adds or extends an `inner-screen-touch` journey (and `inner-screen-pen` where pen differs) and attaches 752 × 835 screenshots beside its `design/inner-screen` frame. `inner-screen-layout.spec.ts` checks that no control crosses the crease and every control has a 44 × 44 CSS px hit area in the main states.
- **Desktop** (1280 × 720 in Playwright today; the desktop target is 2560 × 1600 at 100% scaling) is the **primary target since 2026-12-01**: mockups are 1280 × 720 and review screenshots come from `desktop-mouse` only. It is the same app, adapting by screen size. **Desktop pass (2026-11-30):** every change also gets `desktop-mouse` checks for the desktop-only behavior it touches (hover, 400 ms tooltips, right-click menus, keyboard shortcuts & `Ctrl+Z` parity, `Enter` / `Esc` / `Tab` & focus return in dialogs, Blender wheel/pinch navigation, `Esc` drag cancel, and non-overlapping fit at `1024 × 640`, `1280 × 720`, and `2560 × 1600`), following `design\DESIGN.md` §4 Desktop UI/UX rules, and desktop screenshots at 1280 × 720. Conversion rules are in `design\DESIGN.md` §4; the first desktop frame is `design\desktop\mockups\desk-01-sketch-main.png`.
- **v2 screenshot comparisons (2026-11-30):** key layout states (`app-shell`, Rectangle dialog, Part Extrude dialog, and ViewCube + fan) run `expectV2Screenshot` (`e2e\drivers\screenshot.ts`) with `animations: 'disabled'`, `maxDiffPixelRatio: 0.01`, and `world-view-canvas` / `<canvas>` masked. `snapshotPathTemplate` in `app\playwright.config.ts` is `{testDir}/__screenshots__/{testFilePath}/{arg}-{projectName}{ext}` (no platform suffix). **Baselines are owned by Linux CI:** `expectV2Screenshot` runs `toHaveScreenshot` only when `process.platform === 'linux'`, so local runs on other operating systems skip only the pixel compare (not the test) and never commit Windows baselines. On CI failure, `.github/workflows/ci.yml` uploads `app/test-results` and `app/playwright-report` as the `playwright-results` artifact.
- **Side-by-side frame check (`npm run frame-check -- <frame> [...]`):** helper in `app\e2e\frame-check\` (`frame-check.spec.ts` runs in Phase 1 CI as a smoke check, while `--all` full comparisons run locally and in Stage 2) that opens the committed `design\**\mockups\*.html` page at `1280 × 720`, drives the built app through the matching scenario with the `<canvas>` visible, compares pixels through `app\tools\frameCheckDiff.ts`, and writes `<frame>-side-by-side.png` (`frame | built | diff`) plus a region-checklist Markdown report into git-ignored `app\frame-check-results\` (no local paths). Run `npm run frame-check -- --list` in `app\` for registered frames (`--all` runs all, `--no-build` reuses `dist\`).
- The cover screen (360 wide) is out of scope, aside from view-cube card clamping/snap checks (`TEST-COVERAGE.md` §2).

## 5. Inner-screen automated coverage & retired physical-device checks

Physical-device-only manual checks (manual airplane-mode offline checks, hands-on stylus palm-rejection/hover checklists, OS gesture bar/Android back-gesture hand checks, PWA install/tab-eviction hand tests, and step 1–4 manual phone checklists) were retired on 2026-12-06 in favor of automated Playwright and live Stage 2 checks:

- **Automated inner-screen parity & layout:** **`inner-screen-touch`** and **`inner-screen-pen`** Playwright projects (`752 × 835` CSS px at `3×`, fold crease at `x = 376`), `inner-screen-layout.spec.ts` (44 × 44 CSS px touch targets and crease clearance), and `inner-screen-trace-glyph.spec.ts` (finger and pen pointer types, no cancel, no page scroll, glyph tap-through and hold menu).
- **Automated offline coverage:** `offline-engine.spec.ts` in Playwright plus Stage 2 live-site offline reload checks on production after each deploy (`DEV-WORKFLOW.md` §5).
- **Historical Phase 0 `/spike` baseline (2026-11-28, foldable inner screen 2256 × 2504, Chrome 158):** all five gates passed — cold start 1313.7 ms (limit <= 3000); ten-feature rebuild median 41.4 ms / max 285.8 ms (limit <= 1000 ms median); worker memory 100.0 MiB via `wasm-heap` (limit < 300); STEP relative volume difference 8.47e-15 (limit <= 1e-3); 10/10 rebuilds valid, no crash; `crossOriginIsolated` was true.

## 6. CI gates and what must pass before merge

Under the **two-phase Ship Loop** (`DEV-WORKFLOW.md` §5), CI runs **once per PR** (`pull_request` only; live Stage 2 replaces post-land `main` CI). Docs-only PRs skip heavy `checks` steps via path gating while keeping `privacy` and `licenses`. For code/CI PRs, `npm run gate` runs the minimal local gate (`typecheck`, `lint`, `build` + budget, `privacy-scan`, changed `frame-check`, `app-shell` smoke, and `npm run test:changed`), and `npm run gate -- --full` runs the full local suite (`npm run check` runs the full suite; `npm run test:e2e:phase1` runs the minimal Phase 1 E2E gate):

1. **Typecheck:** `tsc` for the main, worker and node projects (strict).
2. **Lint:** ESLint including the **boundary rules**, the **banned device APIs** (`pointerType`, window size, `matchMedia`, user agent, raw touch/mouse events outside `input\` and `ui\src\shell`), no `getElementById`/`querySelector`, no `window.__` globals (except the read-only URL-flagged `window.__3DA_TEST__` handle inside `testHarness.tsx` and its tests).
3. **Size caps:** file and function line limits (lint rules; `ARCHITECTURE.md` §9).
4. **Format:** Prettier check.
5. **Unit and golden tests** (Vitest, including kernel tests with the real WASM).
6. **Build & live test hook:** production build succeeds, with a bundle-size report, and **fails if the initial-load or total precached gzipped JS budget, or a WASM budget, in `ARCHITECTURE.md` §16 is exceeded** (`npm run budget`), or if the lazy `testHarness-*.js` chunk leaks into `sw.js` precache. Normal production visitors never fetch `testHarness-*.js`; Stage 2 runs against the live site with `?3da-test=1` (`PLAYWRIGHT_LIVE_URL=https://3danywhere.vercel.app/?3da-test=1`), and `npm run test:prod-hook` verifies absence at `/` and lazy mount at `/?3da-test=1` against the production `vite preview`.
7. **Playwright:** Phase 1 CI push gate runs `npm run test:e2e:phase1` (`frame-check.spec.ts` + `app-shell.spec.ts` boot-and-render smoke test on `desktop-mouse`); the kept journey suite (`npm run test:e2e` across all three projects in `TEST-COVERAGE.md`) runs locally / in Stage 2 / in Phase 2 hardening.
8. **Boundary fixture test:** a deliberately bad import must make lint fail (proves the rules are alive).
9. **Privacy scan** (CI job `privacy`, every PR, required): commit messages, author and committer identity, PR title and body, the names of the files the PR adds or changes and every line it adds (`app/tools/privacy-scan.ts`). Fails on emails, trailers, task ids, IPs, local paths, secret shapes, `.env` and key files and local-only notes.
10. **Licence check** (CI job `licenses`, every PR, required): `npm run license-check` reads `package-lock.json` and fails any licence that is not on the allow-list (`ARCHITECTURE.md` §10).
   Before a merge also: the PR has the test triple for every new or changed tool, desktop screenshots at 1280 × 720 (§4; plus a phone screenshot when the change touches phone behaviour), and no open question hidden in the code (guesses are listed). Steps 2–6 are squash-merged after green checks without a mid-roadmap review PR. Every PR by the project agent lands under the self-land rule (`DEV-WORKFLOW.md` §5); Phase 1 acceptance is the owner's walk (`AGENTS.md` §8).

## 7. Recovery, import-safety, budget, and acceptance policy

- **File-format goldens:** already in §2 (one golden per `schemaVersion`). Also test: opening an older file migrates and keeps a pre-migration snapshot; opening a newer file is refused and does not write.
- **Recovery:** Vitest (`storage.test.ts`, `App.test.tsx`) simulates a tab going hidden mid-edit (`visibilitychange`) and a later launch, and asserts the **Restore / Discard** prompt, both choices, 10-snapshot eviction, and `QuotaExceededError` handling.
- **Import safety:** fixtures for an oversized file, a zip bomb, a path-traversal zip member, and XML with a DOCTYPE/entity must be rejected (`caps.test.ts`). Caps are the guesses in `ARCHITECTURE.md` §15 until confirmed.
- **Budgets:** cold start, ten-feature rebuild time, worker memory, gzipped JS size (no WASM; initial-load cap 512,000 B and a total precached cap, the spike entry is not counted, `ARCHITECTURE.md` §16), the perf harness numbers (frame, pick, rebuild and sketch solver time; recorded first, then ratcheted down by the project agent once stable; `ARCHITECTURE.md` §19), and precache verification (`check-budgets.test.ts`, `npm run budget`). Phase 0 gate limits in `DEV-WORKFLOW.md` §6 are confirmed starting numbers and were met on both the headless Chromium baseline and the 2026-11-28 foldable inner screen (2256 × 2504), Chrome 158 measurement (numbers in `ARCHITECTURE.md` §8 and this file §5). Other figures in `ARCHITECTURE.md` §16 stay guesses until they are separately measured and ratcheted. Run `npm run spike:baseline` locally in `app\` for the full headless Chromium OCCT + planegcs baseline (writes `app\test-results\spike-baseline.json`, kept out of default `test:e2e` and CI). CI fails a PR over a budget.
- **Acceptance & regression policy:** the kept Playwright suite (`TEST-COVERAGE.md` §2) covers the five final extruded shapes with the real OCCT worker (`final-extrude-shapes.spec.ts`, verifying exact analytic volumes within ±0.1% and face counts: 3 for cylinder, 4 for D-profile), offline first-visit modeling (`offline-engine.spec.ts`), and sketch-to-solid rebuilds + `.3da` round trip + holed-profile extrusion (`sketch-to-solid.spec.ts`, verifying a 30 × 20 rect with centred 10 mm true circle extruded 10 mm to ~5214.6 mm³ within ±0.1%, 7 faces, 30 × 20 × 10 bbox, 1 solid, undo/redo, and desktop keyboard/hover checks; `step4-extrude.spec.ts`).
- **Timeline and selection journeys** are added when those design folders exist (edit, suppress, rollback, reorder; face / edge / body and box select).
- No telemetry is collected in any test.

## 8. Guesses and open items

- Pen and two-finger touch gestures through CDP are proved at step 0 (`e2e\drivers\touch.ts`, `e2e\drivers\pen.ts`).
- Coverage targets are not set; start with "no new tool without its triple". The written set and its counts are in `TEST-COVERAGE.md` only; do not state counts anywhere else.
- Phase 0 gate limits in `DEV-WORKFLOW.md` §6 are confirmed and were met on the 2026-11-28 inner-screen measurement (§5). The gzipped JS (no WASM) cap is enforced in CI (`npm run budget`). Other budget numbers in §7 (frame-time / INP) stay guesses until measured and ratcheted.
- Linux-only screenshot comparisons (`expectV2Screenshot`) skip pixel assertions on non-Linux hosts so local runs stay fast and Windows baselines are never committed; Linux CI owns the baseline PNGs.
