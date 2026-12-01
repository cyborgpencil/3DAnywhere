# TESTING.md - how 3DAnywhere is tested

Last updated: 2026-11-28

What must pass, and how tests are organized. **Step 0 toolchain smoke, lint boundary fixtures, `packages\core` unit tests (document model, tree & sketch commands, transactions, undo/redo, session undo, tool plugin interface and dummy tool, events, units), `packages\kernel` unit tests (`FakeKernel`, 3-lane request queue, rebuild/rollback, volume sanity check, tessellation, STEP/STL/3MF stand-in, and `OcctWorkerKernel` spike client), `packages\sketch` unit tests (geometry math, snapping engine, closed-profile/open-end loop detection, `FakeSolver` solved/under-constrained/conflict cases, `ToolSolverFacade`, and `planegcsSpike`), Step 1 Part A `packages\features\sketch` (`node`, `line`, `rect`, `circle`, `arc` state-machine + golden tests) and `packages\features\close-gap` (Option A merge & idle node select/drag/hover tests), Step 1 Part B `packages\ui` unit tests (`layout.test.ts`, `backController.test.ts`, `numberPadLogic.test.ts`, `canvasGeometry.test.ts`) & `packages\app` sketch UI tests (`App.test.tsx`), `packages\io` storage/autosave/recovery unit tests, `packages\app` sketch autosave integration + unit-level mouse/touch/pen input parity tests, `tools\new-tool.test.ts`, `tools\spike-results-api.test.ts`, `packages\input` unit tests (intent normalizer including selected-node drag, palm rejection, keymap, DOM pointer adapter with `onDeviceChange`, `pointerTrace`), Step 2 `packages\sketch` planegcs solver tests, `packages\features\dimensions` unit/golden tests, `packages\app` `Step2.test.tsx`, and the Playwright app-shell + input parity + Step 1 sketch/close-gap journeys (`sketch-rect`, `sketch-line`, `sketch-circle`, `sketch-arc`, `sketch-node`, `close-gap`) + Step 2 journeys (`step2-bracket`, `dimensions-dimension`, `3d-view-constrain`) + Step 3 journeys (`step3-3d-view`) + Step 4 journeys (`step4-extrude`) + Step 5 journeys (`step5-outliner`) + Step 6 journeys (`step6-io`) + Step 7 journeys (`step7-hardening`) + launch recovery + light `/spike.html` smoke suites (all three Chromium projects) are running**; Step 7 adds the gzipped-JS budget check (`npm run budget` after `vite build`) and the inner-screen acceptance checklist in `design\acceptance\README.md`. Tool and architecture rules are in `ARCHITECTURE.md`; the flow is in `DEV-WORKFLOW.md`.

## 1. Why this shape

The old app had good tests (92 files, Vitest and Playwright) but tools still behaved differently on phone and desktop, and huge files made every change risky. The new tests aim at two things: **a tool gives the same result with any input device**, and **every tool is small enough to test alone**.

## 2. The test triple (every tool has all three)

Run `npm run new-tool -- --feature <feature> --name <tool>` in `app\` to scaffold a tool folder with these test-triple stubs (`<name>.test.ts`, `<name>.golden.test.ts`, and `e2e\journeys\<feature>-<name>.spec.ts`):

1. **State-machine unit test** (Vitest, Node). Script `ToolEvent`s into the tool with `FakeKernel` and `FakeSolver`, then assert the preview, the produced commands, ✓ Apply and ✗ Cancel behavior, and `canLeave()`. Runs in milliseconds, no browser.
2. **Document golden test** (Vitest, Node). Apply the tool's commands to a known document and compare the serialized result to a stored snapshot. Also covers undo and redo returning the exact previous document, and the file-format migrations (one golden per `schemaVersion`).
3. **Playwright journey** (`e2e\journeys\<tool>.spec.ts`). The journey is written once as semantic steps (tap here, drag from A to B, type a value) and run through all three input drivers.

Other test kinds:

- **Pure-logic tests** for `sketch` (loops, snapping, constraint policy), placement functions for overlays, and the Outliner tree commands.
- **Kernel tests with the real WASM** (Node): Extrude, cut, booleans, STEP round-trip (volume equal within tolerance), STL and 3MF validity, and a **rebuild-time budget** (`ARCHITECTURE.md` §16).
- **Solver tests:** each of the 11 constraint types, over-constraint detection and the conflict list.

## 3. Input parity harness (mouse, touch, pen)

- Playwright has three projects (`app\playwright.config.ts`): **desktop-mouse** (1280 × 720), **inner-screen-touch** and **inner-screen-pen** (both the inner screen below).
- Drivers live in `e2e\drivers\`: **mouse** (`page.mouse`), **touch** and **pen** (Chrome DevTools Protocol input events, `Input.dispatchTouchEvent` and `Input.dispatchMouseEvent` with `pointerType: "pen"`), proved at step 0 in `e2e\journeys\input-parity.spec.ts`.
- **The assertion:** after the same journey, the **serialized document is identical** across the three projects. Where a device legitimately differs (for example hover exists only for mouse and pen), the difference lives in the device profile and has its own test, not inside a tool.
- A **recognizer-level** version of the same test runs headless in Vitest: scripted pointer sequences must produce the same `ToolEvent` meanings.

## 4. The inner screen viewport

- **Inner screen:** 2256 × 2504 px, held upright like a book. Layout viewport **752 × 835 CSS px at device scale 3** (835 × 3 = 2505, trimmed to 2504), with touch on. The fold is at x = 376 (1128 px); popups and controls stay off the crease.
- **Parked since 2026-12-01** (desktop first, `design\DESIGN.md` §15): the phone inner screen projects still run in CI so nothing breaks silently, but no phone screenshots are made and phone layouts are not fixed until the owner asks.
- When unparked, screenshots for review are taken at this size and compared by eye with the matching mockup in `design\<feature>\mockups\`. A pixel diff is only a hint, never a pass/fail gate.
- The old app tested 752 × 782; the design uses 835 dp tall (immersive mode, a design guess). If Chrome shows system bars, the real usable height is smaller; test both once on the phone in step 0.
- **Desktop** (1280 × 720 in Playwright today; the desktop target is 2560 × 1600 at 100% scaling) is the **primary target since 2026-12-01**: mockups are 1280 × 720 and review screenshots come from `desktop-mouse` only. It is the same app, adapting by screen size. **Desktop pass (2026-11-30):** every change also gets `desktop-mouse` tests for the desktop-only behavior it touches (hover, tooltips, right-click, keyboard shortcuts, Enter / Esc / Tab in dialogs, wheel), following `design\DESIGN.md` §4 Desktop UI/UX rules, and desktop screenshots at 1280 × 720. Conversion rules are in `design\DESIGN.md` §4; the first desktop frame is `design\desktop\mockups\desk-01-sketch-main.png`.
- The cover screen (360 wide) is out of scope.

## 5. Real-device checks (cannot be emulated)

Done by hand on the inner-screen device, recorded in the PR: Stylus hover and palm rejection (no side-button action, pressure ignored, 2026-11-28), edge swipes and the **Android back gesture** (close panels, leave tool, then ask before leaving), crease placement, cold start / rebuild / STEP round-trip / memory / pointer-trace checks on **`/spike`** (Phase 0 spike and again at step 7; use `Send results`, `Download JSON`, or `Copy JSON`), offline use (airplane mode), install as a PWA, the **update-available** prompt, **export / share** of a project file, the **recovery prompt** after Android evicts the tab, and the error popup (screenshot + log, share). _Step 1–2 note:_ **Stylus palm rejection, stylus hover previews, and the Android back gesture still need the owner's hands-on check on the inner screen** (CDP emulation cannot validate real hardware palm rejection or OS gesture bar behavior). Step 2 also needs a hands-on check that mid-edge dimension picks and constraint-icon deletion feel right on the inner screen, recorded on the step 7 review PR. Step 3 also needs a hands-on check of the view cube, orbit, Look at, Finish sketch, and New sketch on XZ/YZ on the inner screen, recorded on the step 7 review PR. Step 4 also needs a hands-on check of Extrude add/cut, timeline rollback/suppress, model selection (Face/Edge/Body, Multi, box select), and kernel load on the inner screen, recorded on the step 7 review PR. _Guess of cadence:_ at the end of each build-order step and at step 7, not on every PR. **Phase 0 `/spike` (2026-11-28, foldable inner screen 2256 × 2504, Chrome 158):** all five gates passed — cold start 1313.7 ms (limit <= 3000); ten-feature rebuild median 41.4 ms / max 285.8 ms (limit <= 1000 ms median); worker memory 100.0 MiB via `wasm-heap` (limit < 300); STEP relative volume difference 8.47e-15 (limit <= 1e-3); 10/10 rebuilds valid, no crash. `crossOriginIsolated` was true. Formal pointer-trace capture was deferred; remaining §5 items are still outstanding.

## 6. CI gates and what must pass before merge

Every gate below runs in CI on every PR (`npm run check` runs them locally). **All must be green.**

1. **Typecheck:** `tsc` for the main, worker and node projects (strict).
2. **Lint:** ESLint including the **boundary rules**, the **banned device APIs** (`pointerType`, window size, `matchMedia`, user agent, raw touch/mouse events outside `input\` and `ui\src\shell`), no `getElementById`/`querySelector`, no `window.__` globals.
3. **Size caps:** file and function line limits (lint rules; `ARCHITECTURE.md` §9).
4. **Format:** Prettier check.
5. **Unit and golden tests** (Vitest, including kernel tests with the real WASM).
6. **Build:** production build succeeds, with a bundle-size report, and **fails if the gzipped JS (no WASM) budget in `ARCHITECTURE.md` §16 is exceeded** (`npm run budget`). Other §16 figures stay guesses until measured on the inner-screen device.
7. **Playwright:** all journeys, all three projects.
8. **Boundary fixture test:** a deliberately bad import must make lint fail (proves the rules are alive).
   Before a merge also: the PR has the test triple for every new or changed tool, screenshots at the inner screen size and on the desktop (§4), a `CHANGELOG.md` entry, and no open question hidden in the code (guesses are listed). Steps 2–6 are squash-merged after green checks without a mid-roadmap review PR. Only the step 7 hardening/acceptance PR is left open for the owner's approval (`DEV-WORKFLOW.md` §6).

## 7. Recovery, import-safety and budget tests

- **File-format goldens:** already in §2 (one golden per `schemaVersion`). Also test: opening an older file migrates and keeps a pre-migration snapshot; opening a newer file is refused and does not write.
- **Recovery:** Vitest (`packages\io\src\storage\storage.test.ts`, `packages\app\src\App.test.tsx`) and Playwright (`e2e\journeys\recovery.spec.ts`) simulate a tab going hidden mid-edit (`visibilitychange`) and a later launch, and assert the **Restore / Discard** prompt, both choices, 10-snapshot eviction, and `QuotaExceededError` handling. A real Android tab discard is a real-device check (§5).
- **Import safety:** fixtures for an oversized file, a zip bomb, a path-traversal zip member, and XML with a DOCTYPE must be rejected, leave the document unchanged, and surface the import-rejected error. Caps are the guesses in `ARCHITECTURE.md` §15 until confirmed.
- **Budgets:** a suite that records cold start, ten-feature rebuild time, worker memory, gzipped JS size (no WASM), and a frame-time / INP proxy. Phase 0 gate limits in `DEV-WORKFLOW.md` §6 are confirmed starting numbers and were met on both the headless Chromium baseline and the 2026-11-28 foldable inner screen (2256 × 2504), Chrome 158 measurement (numbers in `ARCHITECTURE.md` §8 and this file §5). Other figures in `ARCHITECTURE.md` §16 stay guesses until they are separately measured and ratcheted. Run `npm run spike:baseline` locally in `app\` for the full headless Chromium OCCT + planegcs baseline (writes `app\test-results\spike-baseline.json`, kept out of default `test:e2e` and CI). CI fails a PR over a budget.
- **Final extrude shapes** (`e2e\journeys\final-extrude-shapes.spec.ts`, added 2026-11-30): five shapes are drawn with the real tools and extruded 10 mm with the real OCCT worker, in all three projects. Each test checks the harness `model.shapes` summary (volume, bounding box, face count) and waits for `data-solid-count` before a screenshot (`shape-N-*.png`, attached to the Playwright report in `test-results\`):
  | # | Shape | Expected |
  |---|---|---|
  | 1 | Rectangle 30 × 20 | box, 6000 mm³, 30 × 20 × 10, 6 faces |
  | 2 | Circle Ø 30 | cylinder, about 7069 mm³, 30 × 30 × 10 |
  | 3 | Triangle (line chain 40 × 30) | prism, 6000 mm³, 40 × 30 × 10, 5 faces |
  | 4 | Line + arc closed profile | about 6283 mm³, 40 × 20 × 10 |
  | 5 | Open L (40 + 20) | surface at 0 mm (volume 0), then edited on the timeline to a 2 mm wall: 1200 mm³, 41 × 21 × 10 |
- **Offline engine** (`e2e/journeys/offline-engine.spec.ts`, added 2026-11-30): load once online and wait for the service worker to activate (the kernel is not started online), check that both WASM files and the kernel worker are in the precache, then `context.setOffline(true)`, prove a network fetch fails, reload, start the kernel and Extrude a 30 × 20 rectangle 10 mm (6000 mm³) in all three projects. A real airplane-mode check on the phone stays in §5.
- **Sketch to solid** (`e2e/journeys/sketch-to-solid.spec.ts`, added 2026-11-30, real OCCT worker, all three projects): a node dragged after Extrude rebuilds the solid (triangle 6000 → 9000 mm³); undoing the last Extrude, redo and New project clear or restore the solid (`model.shapes` and `data-solid-count`); a line started on an existing line makes a T-stem (twice); Back to Sketch after Extrude hides the 3D canvas, Look at keeps it hidden, and the mode menu brings the 3D view back; a `.3da` round trip of a sketch + Extrude project reopens with the same features and sketch and a freshly rebuilt solid.
- The suite today: 50 journeys × 3 projects = 150 Playwright tests, plus the Vitest unit and golden tests.
- **Timeline and selection journeys** are added when those design folders exist (edit, suppress, rollback, reorder; face / edge / body and box select).
- No telemetry is collected in any test.

## 8. Guesses and open items

- Pen and two-finger touch gestures through CDP are proved at step 0 (`e2e\drivers\touch.ts`, `e2e\drivers\pen.ts`).
- Coverage targets are not set; start with "no new tool without its triple".
- Phase 0 gate limits in `DEV-WORKFLOW.md` §6 are confirmed and were met on the 2026-11-28 phone measurement (§5). The gzipped JS (no WASM) cap is enforced in CI (`npm run budget`). Other budget numbers in §7 (frame-time / INP, and the remaining real-device checks) stay guesses. Real-device cadence is a guess (§5).
- Storage persist and quota behavior cannot be fully emulated; check them on the phone.
