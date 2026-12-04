# ARCHITECTURE.md - 3DAnywhere code architecture

Last updated: 2026-12-02

How the app is built. **Building started 2026-11-28** (repo https://github.com/cyborgpencil/3DAnywhere). Design and UX/UI are in `design\DESIGN.md`. Project info, status and rules for bots are in `AGENTS.md`. How work flows is in `DEV-WORKFLOW.md`, and how it is tested in `TESTING.md`. The research behind these choices is on the agent's private workspace in private research (not part of the project; see `AGENTS.local.md`).

## 1. Goals and what went wrong before

- **Phase 1 goal:** everything needed to design and 3D-print one's own part: sketch (lines, circles, dimensions, 11 constraint types, snapping), 3D view, Model (Extrude first), a **full timeline** (rollback, reorder, edit, suppress), Model selection (face, edge, body, box select), the Assembly › Component › Body/Sketch hierarchy with an Outliner, local project files (10 snapshots, manual export; no cloud), and import/export of STL, 3MF and STEP.
- **Later phases:** full CAD, CAM, scanning. The structure must let them be added without rewriting Phase 1.
- **The old app** (an earlier prototype, not in this repo) used almost the same stack. It struggled because of structure and scope, not the stack: `src\main.ts` about 9,000 lines, 278 KB single feature files, 1,150 `getElementById`/`querySelector` calls, 145 `pointerdown`/`touchstart` references spread over 23 files, a plugin system added late with 73 cross-feature imports left, a fat `ExtrudeOp` struct, a hand-written solver, and a feature list far beyond Phase 1.
- **So the new rules are structural:** small files, enforced boundaries from the first commit, one input layer, one kernel adapter, one command system, and a closed Phase 1 scope.

## 2. Decisions (2026-11-28)

| Topic               | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| App type            | **TypeScript PWA in Chrome.** First target: the inner-screen device **inner screen** (2256 × 2504 px, 752 × 835 dp at 3x). **One app** for mobile and desktop that adapts by screen size; inner-screen navigation and tools convert automatically to desktop equivalents. PWA only for now (no APK, no installer).                                                                                                                                                                                                                                                                    |
| Kernel              | **OpenCascade 8 (C++) compiled to WebAssembly**, in a **Web Worker**, behind a **kernel adapter**.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Sketch solver       | **planegcs** (FreeCAD's 2D solver, C++ to WASM) behind a **solver adapter**.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Render              | **Three.js** (WebGL2 first).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| UI                  | **React** (chosen because AI coding agents know it best).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Tooling             | **Vite**, **Vitest**, **Playwright**.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Repo                | **Fresh repo, and its root is the project folder (the repo root)** (not `app\`; the owner, 2026-11-28). The docs, `design\` and `app\` all sit in the one repo; code and configs stay in `app\`. _Why:_ Antigravity loads `AGENTS.md` / `GEMINI.md` from the workspace folder and its parents only up to the repo root, never from subfolders (https://antigravity.google/docs/rules/, checked 2026-11-28), so the root `AGENTS.md` has to be at the repo root. The old app is a reference only. Small clean modules may be salvaged after review and a CHANGELOG entry (section 12). |
| Package layout      | **One `package.json` with path aliases.** `package.json`, code, npm and CI stay in `app\` (2026-11-28).                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Git                 | **Created 2026-11-28:** https://github.com/cyborgpencil/3DAnywhere, default branch `main`. A **root `.gitignore`** plus the nested `app\.gitignore`. **Design PNG frames stay out of git**; generators and docs are committed. `_superseded\` stays out of git _(guess)_. **Never commit secrets, `.env` files, or personal data** (the repo is public). `LICENSE` is MIT (copyright as in LICENSE).                                                                                                                                                                                  |
| Agent workspace     | The git repo exists, so the repo root bounds what Antigravity / `agy` reads; start `agy` from the repo root. **No `AGENTS.md` may live above a project's repo root**; the owner will build multiple apps, and each app has its own folder, repo and `AGENTS.md` (2026-11-28).                                                                                                                                                                                                                                                                                                         |
| Repo host           | **GitHub, public**, on this GitHub account (2026-11-28). CI is **GitHub Actions** (standard runners are free and unlimited for public repos).                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Work tracking       | Work is tracked in **a private Notion tracker only, for now** (decided 2026-11-30). No public GitHub Issues, no GitHub Projects and no other public tracking surface. GitHub tracking can be added later, when the project is open-sourced.                                                                                                                                                                                                                                                                                                                                           |
| Hosting             | **Vercel Hobby now** (re-checked 2026-11-30): a preview URL per PR; production deploy from `main` after checks pass. _Why:_ it already serves the COOP/COEP/CORP headers, the `/spike` rewrite and `/api/spike-results`, so moving gains nothing at today's traffic. The engine (`replicad_single.wasm`) is single-threaded and does not need cross-origin isolation; only `/spike` uses it for `measureUserAgentSpecificMemory()`. Hobby allows only personal or non-commercial use (Vercel Terms §4, https://vercel.com/legal/terms). **Move to Cloudflare Workers static assets** (free, unlimited static requests, commercial use allowed; https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/), or to Vercel Pro, when any of these happens: commercial use, Fast Data Transfer above ~70 of the 100 GB/month, or Vercel pauses the project. Cloudflare caps each file at 25 MiB (https://developers.cloudflare.com/workers/platform/limits/), and the OCCT wasm is 21.9 MiB, so keep each built file under 24 MiB. |
| Browsers            | **Current Chrome on Android 14+ and current desktop Chrome** (2026-11-28).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Security            | **Content Security Policy**, a committed lockfile, and `npm audit` in CI, all from step 0 (2026-11-28).                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Builds              | **Only the owner gets builds for now** (2026-11-28).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Licence             | **MIT**, copyright as in LICENSE (2026-11-28), in `LICENSE` at the repo root. Libraries must stay **MIT-compatible**: LGPL libraries (OpenCascade, planegcs) are used as separate, swappable modules; **no GPL-only libraries** (section 10).                                                                                                                                                                                                                                                                                                                                         |
| Phase 1 scope       | Sketch, dimensions, 11 constraints, 3D view, Outliner, Extrude, **full timeline** (rollback, reorder, edit, suppress), **Model selection** (face, edge, body, box select). Then, **held until Extrude is solid:** fillet/chamfer, hole, combine. Import/export STL, 3MF, STEP. Local-first project files (10 snapshots, manual export; no cloud). **Assembly is an organizing container in Phase 1** (motion, joints and mates come after a motion design folder is approved, section 19).                                                                                                                                                                  |
| Storage             | **Local-first, no cloud** (2026-11-28). Projects live on each device and move by exporting and importing a project file (including the phone share sheet). 10 automatic snapshots per project, plus manual export as the backup.                                                                                                                                                                                                                                                                                                                                                      |
| Launch and recovery | Opens the last project. First launch: empty canvas (no tutorial, no sample). **Ask** before restoring unsaved work.                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Diagnostics         | Local log only. No remote reporting, no telemetry. On an error, a popup with a screenshot and the log, which can be shared.                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Units               | Store mm always. Display default mm; **inches is a display setting**. Unitless STL imports treated as mm _(guess)_.                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Keyboard            | Fusion / Blender-like shortcut map, keyboard on the phone, and a command search box.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| stylus              | Hover previews and palm rejection. No side-button action; pressure ignored (2026-11-28).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Old projects        | No `.cadmvp` import (assumption).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |

## 3. Stack and verified versions

Versions were read from the npm registry on **2026-11-28**, installed in `app\`, and locked in `app\package-lock.json`. Exact pins are in `app\package.json`.

| Part         | Choice                                                                                                           | Version       | Note                                                                                                                                                    |
| ------------ | ---------------------------------------------------------------------------------------------------------------- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Language     | TypeScript                                                                                                       | **6.0.3**     | Pinned below 7: `typescript-eslint` 8.74 supports TypeScript `>=4.8.4 <6.1.0`. Move to 7 when typescript-eslint supports it.                            |
| Build        | Vite                                                                                                             | 8.4.0         | Needs Node `^20.19 \|\| >=22.12`.                                                                                                                       |
| UI           | React / React DOM                                                                                                | 19.3.1        | `@vitejs/plugin-react` 6.3.0.                                                                                                                           |
| 3D           | three                                                                                                            | 0.187.0       | `@types/three` 0.187.0.                                                                                                                                 |
| Solver       | `@salusoft89/planegcs`                                                                                           | 1.3.0         | LGPL, loaded as its own `.wasm` file.                                                                                                                   |
| Undo patches | immer                                                                                                            | 11.2.13       | MIT. Patches and inverse patches for undo.                                                                                                              |
| 3MF zip      | fflate                                                                                                           | 0.8.3         | MIT.                                                                                                                                                    |
| PWA          | vite-plugin-pwa (+ workbox-build, workbox-window)                                                                | 2.0.0 (7.4.1) | Offline cache of app and WASM.                                                                                                                          |
| Unit tests   | Vitest                                                                                                           | 5.1.2         | Node `^22.12 \|\| ^24 \|\| >=26`; `jsdom` 31.0.1 for UI tests.                                                                                          |
| E2E          | @playwright/test                                                                                                 | 1.65.1        | Chromium only.                                                                                                                                          |
| Lint         | ESLint 10.16.0, typescript-eslint 8.74.0, eslint-plugin-boundaries 7.4.5, react-hooks 7.1.1, react-refresh 0.5.8 |               | Boundary and ban rules in `app\eslint.config.js`.                                                                                                       |
| Format       | Prettier                                                                                                         | 3.10.1        |                                                                                                                                                         |
| Kernel WASM  | `replicad` + `replicad-opencascadejs`                                                                            | 1.2.1 / 1.2.1 | MIT (`replicad`), LGPL-2.1-only (`replicad-opencascadejs`). Chosen candidate for the Phase 0 spike; loaded as a separate single-threaded `.wasm` asset. |

the development machine's installed versions are in `AGENTS.local.md`.

## 4. Layers and dependency direction

```
            app            (composition root; manifest of features)
        /    |    \
   features/*  ui  render  io  kernel          features never import each other
        \    |    /        \    |
         sketch   input     core ... (kernel and io use core)
              \    |
               core          (plain TypeScript: no DOM, no React, no Three.js, no kernel)
```

Allowed imports (enforced by `eslint-plugin-boundaries`, default is **disallow**):

- **core:** nothing from the other packages.
- **sketch, kernel, render, input:** `core`.
- **io:** `core`, `kernel`.
- **ui:** `core`, `input`.
- **features/\*:** `core`, `sketch`, `ui`. **Never another feature, and never `kernel`, `render` or `input` directly.** A feature asks for work through commands and the tool context.
- **app:** everything. It is the only place that imports features.
- **Tests, e2e, tools:** may import across packages.
- Other packages are reached **only through their public entry** (`@3da/<name>`), never deep paths.

## 5. Document model, commands, transactions

- **Tree** (package `core`): `Project › Assembly › Component (nestable) › Body | Sketch | Plane | Axis | Folder`, plus an ordered **feature list per Component** (Extrude, Cut, Move, and later fillet/chamfer, hole, combine). That list is the **Phase 1 timeline** (rollback, reorder, edit, suppress; the owner, 2026-11-28). Construction planes and axes belong to a Component. The Outliner is a **view** of this tree; the timeline is a **view** of the active component's feature list.
- **Assembly in Phase 1 is a container for organizing**: no joints, no mates, no moving components relative to each other. Motion (animation, kinematics, joints, mates) is in scope later (owner, 2026-12-02): a motion design folder first, then the display-scene and time-cursor model (section 19). Animation poses are display data, not kernel features.
- **Ids:** a stable UUID for every node. References use ids, never array positions.
- **One type per feature** (a discriminated union such as `ExtrudeFeature`), each with only its own fields. This replaces the old fat `ExtrudeOp` in `cad-mvp-automation\src\kernel\types.ts`.
- **Units:** store millimetres, always. Display default is mm; **inches is a display setting** (2026-11-28). Precision is a UI setting only. Unitless STL imports are treated as mm _(guess)_. Display unit is stored **per project** (2026-11-28).
- **Reactive store:** a read-only store with per-node subscriptions (React binds with `useSyncExternalStore`). UI and renderer never mutate the document directly.
- **Commands:** `Command { id; label; apply(doc) → patches }`. Every edit, including show/hide, lock, rename, reorder and constraint delete, is a command. Undo and redo apply inverse patches (immer), not whole-document snapshots.
- **Transactions = a tool session:** the first input opens a transaction, live preview works on a scratch copy, **✓ Apply commits it as one undo step, ✗ Cancel aborts it** and leaves the document untouched. "The tool stays active after ✓ Apply" and "leaving a tool with unapplied work shows Apply/Discard" are transaction rules (`canLeave()`).
- **Persistence:** a versioned project file (section 14), automatic snapshots and recovery (section 13), a golden test per `schemaVersion` (`TESTING.md`).
- **Rebuild:** the timeline is replayed in the kernel worker with a cache keyed by a hash of each feature and its inputs. Suppressed features and features after the rollback marker are skipped. Each feature reports `ok | warning | failed` to the timeline and the Outliner. A failed rebuild keeps the **last good** result.
- **Persistent references** (selecting a face and attaching to it across rebuilds, the "topological naming" problem) are limited in Phase 1 to: the sketch plane, and a planar face identified by feature id + role. Study the old `src\featureAnchor.ts` and `src\topologyRefs.ts` and Chili3D's tracked ids (read-only) before the Model phase.

## 6. Tool plugins and feature folders

```ts
interface Tool {
  id: string; // "sketch.line"
  modes: AppMode[]; // Sketch | 3D view | Model | Assembly
  rail: { group: RailGroup; icon: IconId; order: number };
  params: ParamSchema; // fields (length mm, angle deg, diameter mm...) that drive the popup, number pad and hint
  start(ctx: ToolContext): ToolSession;
}
interface ToolSession {
  onInput(e: ToolEvent): void; // normalized events, section 7
  preview(): PreviewGeometry | null; // drawn by the render layer, not by the tool
  apply(): Command[]; // one transaction
  cancel(): void;
  canLeave(): "ok" | "needs-apply-or-discard";
}
```

- **`ToolContext` is a narrow facade:** read-only document view, `snap(point)`, `pick(point)`, `emit(command)`, `solver`, `units`. No DOM, no Three.js, no other tool.
- **Registration:** one manifest file in `packages\app`, one line per feature. Rail layout is generated from each tool's `rail` data, so adding a tool does not edit shared UI code.
- **Feature folders mirror the design folders:** `packages\features\<name>\` has the same name as `design\<name>\` (`sketch`, `dimensions`, `close-gap`, `view-cube`, `3d-view`, `move`). A feature with no design folder (`extrude`, `import-export` today; planned: `project-files`, `timeline`, `selection`, `errors`, names guessed) gets **no code** until its design folder exists and the owner approved the frames.
- **Inside a feature:** one folder per tool under `src\`, each with `tool.ts`, `params.ts`, `state.ts`, optional `ui.tsx`, `*.test.ts`, and a journey spec in `e2e\journeys\`. A `new-tool` generator (step 0) creates this set.
- **Shared logic** (for example rectangle corner math) goes into `sketch` or `core` as a pure function, never imported from a sibling feature.

## 7. Input layer (one code path for mouse, touch and stylus)

- **Pointer Events only** (MDN: https://developer.mozilla.org/en-US/docs/Web/API/Pointer_events). `touch-action: none` on the canvas. The stylus arrives as `pointerType: "pen"` with hover (and pressure, which is ignored, 2026-11-28).
- A **gesture recognizer** turns raw pointers into `ToolEvent`s: `tap`, `doubleTap`, `dragStart/dragMove/dragEnd`, `longPress`, `hover`, `twoFingerTap` (undo), `threeFingerTap` (redo) _(guess, from the design research)_, `pinch`, `twoFingerPan`, `wheel`, with modifiers and a `pointerKind` field.
- **Device profiles** (one table): which gesture means what. Examples from the decided design: with no tool on, one finger on empty space orbits; tap a node to select it, then drag it. For the mouse: middle-drag orbits (Blender-like), wheel zooms, Shift+middle pans. **Tools receive meanings, never `pointerType`.** Hover previews and palm rejection are on for the stylus (2026-11-28). No side-button binding _(guess)_.
- **Keyboard:** a Fusion / Blender-like shortcut map, on the desktop and when a keyboard is plugged into the phone, plus **command search** (2026-11-28). The map lives in `packages\input` (`keymap`). Tools receive command meanings, never raw key codes. The visible map is in `design\DESIGN.md` §14.
- **Banned outside `packages\input\` and `packages\ui\src\shell\`** (lint errors): `pointerType`, `innerWidth`/`innerHeight`, `matchMedia`, `navigator.userAgent`, and raw `touch*`/`mouse*` event names. The e2e input drivers are the one other exception.
- **No `getElementById`/`querySelector` and no `window.__` globals anywhere.** Use React props and refs.
- **Number entry** goes through one `NumberPad` service driven by the tool's `ParamSchema` (the app's own pad on touch, the keyboard on desktop).
- **Parity rule:** the same journey through the mouse, touch and pen drivers must give the **identical document** (`TESTING.md`).

## 8. Adapters, render, io, UI

- **Kernel adapter** (`packages\kernel`): a coarse, serializable API in millimetres: `extrude`, `boolean`, `rebuild(featureList)`, `tessellate`, `importStep`, `exportStep`, `exportMesh`. Implementations: `createOcctAppKernel` / the OCCT worker (real, used in the browser app and Playwright) and `FakeKernel` (instant, for Vitest). The Phase 0 `OcctWorkerKernel` spike client remains for `/spike`.
  - **Protocol ideas kept from the old app** (`cad-mvp-automation\src\kernel\protocol.ts`, `requestQueue.ts`): request lanes (`preview` latest-wins, `commit` ordered, `job` for STEP and export), cancel, progress, keep-last-good rollback, plain structured-clone types, and a **volume sanity check** after shell-like operations (OCCT 8 can report success with an unchanged volume).
  - **Kernel binding chosen for the Phase 0 spike: `replicad@1.2.1` + `replicad-opencascadejs@1.2.1`** (single-threaded OCCT 8 WASM, LGPL-2.1-only, loaded as a separate `?url` `.wasm` module inside `packages\kernel\src\occt-worker\worker.ts` behind `OcctWorkerKernel`). Spike status: worker, 10-feature rebuild benchmark, STEP round-trip, planegcs solve, and `/spike` measurement page built. The desktop headless Chromium baseline (`npm run spike:baseline`) and the 2026-11-28 manual measurement on a foldable inner screen (2256 × 2504), Chrome 158 (https://3danywhere.vercel.app/spike) both **passed all 5 Phase 0 gates**. Phone numbers: cold start 1313.7 ms (limit <= 3000; fetch 1209.3 ms, compile 37.5 ms, init 66.9 ms); ten-feature rebuild median 41.4 ms / max 285.8 ms / min 31.2 ms (limit <= 1000 ms median; 10/10 valid, no crash); worker memory 100.0 MiB via `wasm-heap` (limit < 300; `crossOriginIsolated`: true; the browser memory API was not the method used); STEP volume 65,259.46 mm3 both ways, relative difference 8.47e-15 (limit <= 1e-3). Warm start 259.0 ms. Formal pointer-trace capture was deferred. Check the missing-class list against Phase 1 before finalizing for production; the adapter keeps the choice reversible.
  - **Single-threaded OCCT by design.** The replicad build is single-threaded and a threaded OCCT build is a non-goal. `SharedArrayBuffer` is available in Chrome (desktop and Android) when the page is cross-origin isolated, which the app already is (section 19.5), so it may carry job flags, pose buffers and simulation data between workers. The old app used about 100 to 128 MiB of WASM heap without threads.
- **Solver adapter** (`packages\sketch\src\solver`): `SketchSolver.solve()` returns positions, degrees of freedom and **conflicts**, so the UI can run the decided over-constraint flow (the conflict is highlighted and named in the hint pill, ✓ Apply is greyed out until a value change resolves it, ✗ Cancel drops the new dimension; `ToolManager.applyCurrentSession` also refuses to commit while `preview().overConstraint` is set, so the sketch never stays over-constrained). Auto constraints come from `packages\sketch\src\constraints\autoConstraints.ts` (H / V within 1°, else ⊥ to the previous segment; arc tangent within 2°). A `FakeSolver` is used for tool tests.
- **Render** (`packages\render`): sketch-normal views stay on the 2D SVG canvas in `packages\ui`. Off-axis 3D view uses `WorldViewCanvas`, a raw Three.js (`three@0.187.0`, MIT, already pinned; no `@react-three/fiber`) projection of the active sketch plane, grid, axes, and entities. Camera state (including a 50° vertical perspective FOV) is synchronized from `CameraState`. As of Step 4, tessellated bodies are drawn in the world view; model pick and box-select use CPU ray/box tests against the tessellation (not GPU id picking). WebGL2 first; keep the renderer behind a small interface so `WebGPURenderer` (automatic WebGL2 fallback) can be tried later. The planned retained renderer, BVH picking and display-scene model are in section 19.
- **io** (`packages\io`): project file (`.3da`) and migrations (section 14), snapshots and recovery (section 13), binary STL, 3MF (zip via fflate), STEP through the kernel adapter, SVG sketch import/export (`packages\io\src\svg`, DOMParser in the browser), **hostile-file limits** on import (section 15). Autosave uses the browser's origin storage. There is **no cloud** (2026-11-28).
- **UI** (`packages\ui`): React components in the regions of `design\DESIGN.md` §4 (main UI v2, side rails only — no top bar): top-center `StatusPill` (`<Project> · <Part or Sketch> · <Tool>` idle format, `<Project> · <Face> locked · Ortho` when view-locked, press/hover hints, toasts, warnings, engine loading), `LeftRail` (`Sketch`/`Part` toggle, Sketch tools, Part `Extrude` + coming-later tools, `Features`), `RightRail` (`Select`, `Node`/`Spline` in Sketch mode, transforms, `Snap`, `Show`, `Undo`/`Redo`, `Settings`), `RailSliders` (`SIZE`/`STR`), `RailPullTabs` (`Features`/`Outliner`), `BottomTabs` (`Part`/`Sketch` tabs, `+` New sketch, `Files · <Project>`), `FeaturesPanel` (embedding `TimelineStrip` + `Outliner` entry), right slide-out `OutlinerPanel`, `DialogControls`, `ToolPopup`, `ToolPill`, `ExtrudePanel`, `ShowMenu`, `SettingsMenu`, `FilesMenu`, `SnapMenu`, `NumberPad` (digits plus `+ − × ÷`), `DesktopTooltip`, `CanvasContextMenu`, bottom-right `128 px` SVG (`72 px` edge) camera-synced `ViewCubeCluster` (`ViewCubeSvg` + `cubeProjection`, face tap locks in Ortho) + redesigned `ViewCubeFan` (`Ortho | Persp` toggle, `90° CCW`, `90° CW`, `Fit`, `Look at…`), bottom-left `AxisTriad`, and `SketchCanvas` / `CanvasOverlays` / `ConstraintIcons` / `DimensionLeaders`. Constraint glyphs select on tap and open a Delete / Swap menu on a 450 ms hold (or right-click). **Density, not different apps:** the same components lay out at desktop sizes through container queries and `--shell-scale` in `ui\src\shell` (the only place allowed to read window size and the fold crease); tools contain no layout or device logic. Canvas overlays are fed by **pure placement functions** tested in Node.
- **Desktop** is the same app, adapting by screen size (2026-11-28). Inner-screen navigation and tools convert automatically to desktop equivalents (`design\DESIGN.md` §4). The v2 desktop reference frame is `design\desktop\mockups\desk-01-sketch-main.png` (`1280 × 720` CSS px; live shell scales smoothly up to `1.5×` at `2560 × 1600`).

## 9. Boundaries and size caps (enforced from the first commit, zero baseline)

- Boundaries and bans: `app\eslint.config.js` (rules in sections 4 and 7), proven against deliberate-violation fixtures in `app\tools\fixtures\lint\` via `app\tools\lint-boundaries.test.ts`.
- **Size caps** (guess, tune at step 0): at most **500 lines per file** and **80 lines per function** (blank lines and comments not counted). CI fails above the cap. The old app's problem files were 4,000 to 9,000 lines.
- `app\packages\app\src` (the composition root) stays under about 300 lines.
- No feature may be added unless it is in the Phase 1 list in section 2 and has a design folder (scope ledger: ideas for later go to a `backlog` note, not code).
- `AGENTS.md` stays short. Long reasoning goes into ADRs: `docs\decisions\NNNN-title.md`.

## 10. Licensing approach (MIT)

- **Own code:** **MIT**, copyright as in LICENSE (2026-11-28). The `LICENSE` file at the repo root holds that text, and the `package.json` licence field is MIT.
- **Libraries must stay MIT-compatible. No GPL-only libraries.** Chili3D (AGPL-3.0 TypeScript, LGPL C++) stays **read-only reference**: read ideas, never copy code.
- **LGPL libraries** (OpenCascade and planegcs; npm lists planegcs as LGPL-2.0-or-later, its GitHub page says LGPL-2.1; `replicad-opencascadejs` is LGPL-2.1-only) are used as **separate, dynamically loaded, swappable WASM modules** in `public\wasm\`, never merged into the app bundle. Keep their source/version pointers and licence texts with the files, and allow replacing them. OpenCascade 8.0's exact licence terms were **not checked**. This is not legal advice.
- Record every third-party package and licence in `CHANGELOG.md` when it is added. Check before any release or sale.

## 11. Folder layout

Project root the repo root (the PC is master):

```
AGENTS.md  CHANGELOG.md  ARCHITECTURE.md  DEV-WORKFLOW.md  TESTING.md  LICENSE  .gitignore
design\    (feature folders with mockups; DESIGN.md; README.md)   <- unchanged, design only
app\       (code and configs, part of the repo but not its root; PWA app shell, core document model/store/commands/tools, kernel interface/protocol/FakeKernel/Phase 0 OCCT worker & spike client, sketch geometry/snapping/closed-profile detection/solver interface/FakeSolver/planegcs spike runner, Step 1 Part A sketch tools & close-gap merge/idle node drag logic, main UI v2 shell in `packages\ui` — `StatusPill`, `LeftRail` (`Sketch`/`Part` toggle, tools, `Features`), `RightRail` (`Select`/`Node`/`Spline`/transforms, `Snap`/`Show`, `Undo`/`Redo`, `Settings`), `RailSliders` (`SIZE`/`STR`), `RailPullTabs`, `BottomTabs`, `FeaturesPanel` (timeline + `Outliner` entry), right-docked `OutlinerPanel`, `DialogControls`/`ToolPopup`/`ToolPill`/`ExtrudePanel`/`ShowMenu`/`SettingsMenu`/`FilesMenu`, `4x4` app number pad (hidden on desktop mouse/keyboard focus with a `28 × 28 px` `FieldKeypadButton` toggle on the active field row, plus desktop single-`Enter` dialog apply and `Tab`/`Shift+Tab` full-dialog visual-order wrapping; unchanged on touch/pen), bottom-right `128 px` SVG (`72 px` edge) camera-synced `ViewCubeCluster` (`ViewCubeSvg`, `cubeProjection`) + redesigned `ViewCubeFan` (`Ortho | Persp`, `90° CCW`, `90° CW`, `Fit`, `Look at…`) with `VIEW_CUBE_CORNER`, per-tab face lock (`viewLock`, `viewLockStore`), desktop view keys (`view.zoomIn`, `view.fitAll`), and full-scene `Fit` (`fit.ts`), `AxisTriad` at bottom-left, `DesktopTooltip`, `CanvasContextMenu`, 2D SVG sketch canvas, interactive overlays, touch loupe, back-order navigation — wired on `/`, io local-first storage/autosave/recovery/codecs, input layer, new-tool generator, `/spike` measurement page + `api\spike-results.js` + `vercel.json`, Step 2 planegcs solver adapter plus Dimension/Constrain tools (over-constraint flow, constraint-icon overlays, dimension leaders), Step 3 view-cube / unified plane-aware overlay projection / Three.js world view / New sketch on XY·XZ·YZ, Step 4 real OCCT Extrude add/cut, rebuild/preview, timeline, and model selection, Step 5 Outliner hierarchy, Step 6 `.3da` / STL / 3MF / STEP import & export + offline precache, Step 5 of 5 v2 shell docs & hygiene sweep, and full 74-test parity + tool-journey E2E suite running)
_superseded\<YYYY-MM-DD>\   (only while a change is in progress)
```

The project root also holds `.git\`, `.github\pull_request_template.md`, a root `.gitignore` and `LICENSE` (MIT (copyright as in LICENSE)), alongside the nested `app\.gitignore`. Design PNG frames stay out of git; the generators and docs are committed. Never commit secrets, `.env` files, or personal data. Outside the project, next to it, is the history folder (outside the repo) with `superseded\superseded-<YYYY-MM-DD>.zip` (one zip per day), `archive\` (older material, for reference only) and a `README.md`.

`app\` (installed; PWA app shell + desktop UI/UX polish + main UI v2 `packages\ui` (`shell\`, `rails\`, `popups\` including `BlockedMovePrompt`, `numberpad\`, `overlays\` including `BlockedDragIndicator`, `components\`, `outliner\`, `model\`, `files\`, `view-cube\`), `packages\core` document model/store/sketch & tree commands/tools, `packages\kernel` API/protocol/lanes/rebuild helpers/`FakeKernel`/Phase 0 `occt-worker` & `OcctWorkerKernel` (analytic curve segments + `Drawing.cut` holed-face OCCT extrusion in `solidGeometry.ts`, keeping `pointsMm` fallback), `packages\sketch` `geometry`/`snapping`/`loops` (including `profileSegments.ts` typed line/3-point-arc/circle segments & exact areas, plus `profileRegions.ts` even-odd hole grouping)/`dimensions`/`constraints`/`SketchSolver`/`FakeSolver` (`fakeDragSolver.ts`)/planegcs adapter (`dragTarget` + `dragBlockers.ts`)/`planegcsSpike`, `packages\features\sketch` (`node`, `line`, `rect`, `circle`, `arc`), `packages\features\close-gap` (`merge` Option A, `solvedDrag.ts` rAF-throttled solver-driven drag, `blockedFix.ts` Q6.1 blocked-move fix builder & descriptions, & idle node select/drag/hover), `packages\features\dimensions` (Dimension tool & over-constraint), `packages\features\3d-view` (Constrain tool), `packages\io` (`.3da`, STL, 3MF, STEP, safety caps, persist hook, atomic OPFS+IndexedDB+memory backends, 1 s+`visibilitychange` autosave, 10-snapshot cap, recovery controller), `packages\input` normalizer/profiles/keymap, `packages\app\src` v2 shell wiring & `manifest`, `packages\render` Three.js world view + solid tessellation, `packages\features\view-cube`, `packages\features\extrude`, `tools\new-tool.ts` & `tools\spike-baseline.ts` & `tools\check-budgets.ts`, `index.html`, `spike.html`, `api\spike-results.js`, `vercel.json`, `public\icons\icon.svg`, boundary fixtures, and the 74-test suite listed in `TEST-COVERAGE.md` — 52 Vitest unit/golden tests and 22 Playwright journeys across 3 projects):

```
app\
  package.json  tsconfig.json  tsconfig.worker.json  tsconfig.node.json
  eslint.config.js  vite.config.ts  vitest.config.ts  playwright.config.ts
  .prettierrc.json  .prettierignore  .editorconfig  .gitignore
  AGENTS.md (short pointer to the root AGENTS.md)  README.md
  packages\
    core\src\      document  commands  tools  store  units  events
    sketch\src\    geometry  loops  snapping  dimensions  constraints  solver
    kernel\src\    api  rebuild  protocol  fake  occt-worker
    io\src\        project  migrations  snapshots  stl  threemf  step  storage  safety
    render\src\    scene  picking  camera  preview
    input\src\     pointer  gestures  profiles  keymap
    ui\src\        shell  rails  popups  numberpad  overlays  components  outliner  model  files  view-cube
    features\
      sketch\src\       node line rect circle arc shared snap spline
      dimensions\src\   dimension over-constraint
      close-gap\src\    merge
      view-cube\src\    cube
      3d-view\src\      constrain outliner planes
      extrude\src\      (Step 4 Extrude commands & defaults)
      import-export\    (not designed yet)
    app\src\       manifest  files  model  outliner  spike
  e2e\         drivers  journeys  fixtures
  tools\       fixtures
  public\      wasm  icons
```

**Why `app\`:** the name says what it is and keeps the code apart from `design\`, which stays design only. **It is not the repo root:** the repo root is the project folder (decided 2026-11-28, reason in section 2), so the dev docs and `design\` need no copying. `app\AGENTS.md` is only a short pointer to the root file, because Antigravity combines AGENTS.md files cumulatively and the rules must not be repeated. Why single `package.json`: path aliases (`@3da/<name>`) give package boundaries without npm workspaces, so fewer moving parts for AI agents (2026-11-28). `package.json` and the other configs stay in `app\`, so npm and CI run from `app\` (2026-11-28).

## 12. Salvage list from the old app (candidates only; none copied; each needs review and a CHANGELOG entry)

Paths are in the earlier prototype (not in this repo). "Idea" = reimplement from the design; "Module" = may be ported after review.

| Candidate                                                                                                                                                            | Kind                  | Why                                                                                               |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------- |
| `src\kernel\protocol.ts`, `requestQueue.ts`, lane/cancel/keep-last-good logic in `client.ts` and `kernel.worker.ts`                                                  | Module (after review) | Clean, typed worker protocol; the `client.ts` file is 35 KB, so port only the queue and protocol. |
| `src\kernel\types.ts` (plain serializable types)                                                                                                                     | Idea                  | Keep the "no OCCT imports, mm only" rule; do not keep the fat `ExtrudeOp`.                        |
| `src\units.ts`                                                                                                                                                       | Module (after review) | Millimetre storage and display formatting.                                                        |
| `src\core\snap\`, `src\core\plane.ts`, `src\core\labelPlacement.ts`                                                                                                  | Module or spec        | Pure geometry with tests; check the dependencies first.                                           |
| `src\mesh\stl.ts`, `threemf.ts`, `xml.ts`                                                                                                                            | Module (after review) | Binary STL and named-object 3MF writers.                                                          |
| `src\sketchConstraintRules.ts`                                                                                                                                       | Spec only             | Names, degrees of freedom removed and accepted inputs for the 11 constraints.                     |
| `docs\reference\backlog\occt-engine-evaluation-20261119.md`                                                                                                          | Reference             | Benchmarks and the list of 58 OCCT classes used.                                                  |
| `src\featureAnchor.ts`, `topologyRefs.ts`                                                                                                                            | Reference             | The problem statement for persistent references.                                                  |
| **Do not salvage:** `main.ts`, `state.ts`, `sketch.ts`, `features\*`, `ui\layoutPolicy.ts`, the `window.__cad*` globals, the DOM-id wiring, the `automation\` swarm. |

## 13. Project files, storage and recovery

- **Local-first, no cloud** (2026-11-28). Each device keeps its own copy of a project. Moving a project between the phone and the desktop is done by **exporting and importing a project file**, including the phone's share sheet.
- **10 automatic snapshots** per project (2026-11-28), plus **manual export as the backup**. Browser storage can be evicted as one origin bucket, so an exported file is the only durable backup.
- **Storage** (2026-11-28): project files and snapshots in **OPFS**; a small index (project id, name, last opened, last exported) in **IndexedDB**. Request `navigator.storage.persist()` on first launch and check `persisted()` and `estimate()`. On `QuotaExceededError`, surface the storage-full error (`design\DESIGN.md` §13) and prompt to export.
- **When to save** _(guess)_: write a snapshot after every committed command, **debounced about 1 s**, and **immediately** when `document.visibilitychange` becomes `hidden`. Do not rely on `beforeunload`, `unload` or `pagehide` (Chrome can discard a tab with no event). Writes are atomic: write to a temporary file, then replace _(guess)_.
- **Launch:** open the last project; first launch is an empty canvas (2026-11-28). If a snapshot is newer than the last acknowledged state, **ask** before restoring (Restore or Discard).
- **Export / import:** write a `.3da` file through a download or `navigator.share` (Chrome Android does not reliably expose the File System Access save picker). Opening is a file input _(guess: a file input is enough in Phase 1; a Web Share Target can wait)_.
- Implementation lives in `packages\io`. UX is in `design\DESIGN.md` §10.

## 14. File format and versioning

- **Extension `.3da`**, shown in the status pill and `Files` (`design\DESIGN.md` §10).
- **Container** _(guess)_: a zip with `project.json` (the document, `schemaVersion`, and the app version that last saved it) and an optional mesh-cache folder. A zip stays consistent with 3MF and leaves room for meshes.
- **`schemaVersion`:** an integer. One migration function per version, one golden test per version (`TESTING.md`). Migrations run when opening an older file.
- **Opening an older file** _(guess)_: migrate in memory; before overwriting the stored project, keep a pre-migration snapshot (it counts toward the 10). Warn that saving stores the new format, which older app versions may not open.
- **Opening a newer file in an older app** _(guess)_: refuse, with a message to update the app. Never write a partial or downgraded file.
- **App version** in the file is still an open question (`DEV-WORKFLOW.md` §8 and §18). SemVer, shown in Settings › About, is decided (2026-11-28).
- Units in the file are always mm. The display unit is stored in the project (2026-11-28).

## 15. Import safety

Treat every imported STL, 3MF and STEP file as untrusted. The figures below are **guesses**, to be confirmed at step 6 (or at the Phase 0 spike for the worker timeout).

- Parse in a **terminable worker** with a timeout _(guess: 30 s)_.
- Cap **input size** _(guess: 50 MiB)_ and, for 3MF, **decompressed size** _(guess: 200 MiB)_ and **compression ratio** _(guess: 20:1)_.
- Reject zip **path traversal**, and reject XML **DOCTYPE / external entities**.
- Cap **triangles** _(guess: 2 million)_ and 3MF **component nesting depth** _(guess: 16)_.
- On any violation: reject the import, keep the current document, show the import-rejected error (`design\DESIGN.md` §13).
- No imported file is passed to the kernel until these checks pass.

## 16. Performance and memory budgets

The Phase 0 gate numbers in `DEV-WORKFLOW.md` §6 (cold start, ten-feature rebuild, worker memory) stay the first bar. This section is the **only place budget numbers are stated**. Figures marked _(guess)_ are replaced by numbers measured by the CI perf harness (section 19, step 1), then **ratcheted down** in CI, never relaxed without the owner.

- **Responsiveness:** INP ≤ 200 ms (p75). **Desktop (owner, 2026-12-02): 60 fps at 100k triangles, p95 frame time ≤ 16.7 ms** for orbit, pan and playback. **Inner screen: 30 fps at 50k triangles** _(guess; open until a real-device run)_.
- **Load, two caps:** **initial-load JS ≤ 512,000 B gzipped** (unchanged; never raised without the owner) and **total precached JS ≤ 900,000 B gzipped** (owner-approved 2026-12-03). Initial-load JS is the entry chunk and every chunk it imports statically; the kernel worker script (about 127 KB) starts on the first Part-mode entry or kernel use (owner-approved 2026-12-04), so it counts only toward the total. Dynamic imports are lazy and count only toward the total. On 2026-12-02 the entry graph plus the worker measured 509,236 B and the total 511,816 B (the 2.6 KB difference was the dynamically imported service-worker registration helper and two stub chunks); after plugin-refactor slices 1 to 6 (2026-12-04) they measured 325,077 B and 520,651 B, and with the kernel worker started on first use they measure **198,292 B** and **521,180 B** (§16 has the history). The spike diagnostics page's own entry (`spike-*.js`) is counted in neither (§18 item 22).
- **WASM:** each file stays under 24 MiB raw (hosting rule, §18 item 23); total WASM ≤ **12 MB gzipped** _(guess)_. Today about 7.4 MB gzipped.
- **Rebuild and pick:** scene rebuild after one feature edit ≤ **100 ms** main-thread time at 50k triangles; pick or hover ≤ **4 ms** per query at 200k triangles; no main-thread task longer than 50 ms during playback or simulation _(all guesses)_.
- **Mesh:** warn at **500k** triangles; hard cap **2 million** (same as the import cap) _(guess)_. Drop tessellation quality before hitting the memory ceiling.
- **Memory:** the OCCT worker stays under the Phase 0 figure (under about 300 MiB; confirmed, `DEV-WORKFLOW.md` §6). A compute worker (CAM, simulation) stays under 150 MiB and the whole tab under 600 MiB _(guesses)_. If the tab is close to being killed, keep last-good geometry, show the out-of-memory error, and offer to export.
- **Cancel latency** of a compute-worker job ≤ 100 ms _(guess)_.
- **Offline:** `crossOriginIsolated` is true after an offline reload (section 19.5).
- CI fails a PR that goes over a budget (`TESTING.md` §7, `DEV-WORKFLOW.md` §8).

**Bundle policy (owner-approved 2026-12-02; split and offline decisions 2026-12-02):**

- The **initial-load cap is 512,000 B gzipped JS** (500 KiB) and stays. The budget split is built (2026-12-02): `tools/check-budgets.ts` measures initial-load JS from `dist/index.html` (entry script and `modulepreload` links), and their static imports (the kernel worker script counted too until it moved to first use on 2026-12-04), and sums every chunk for the total cap, so lazy chunks count only toward the total.
- Three trims are approved and kept: the FakeKernel stays out of production builds, the e2e test harness stays out of production builds (`import.meta.env` checks in `createModelKernel`, `App.tsx`, `runtime.ts`), and `tools/check-budgets.ts` does not count the spike diagnostics page's own entry (`spike-*.js`, about 6 KB gz; the app never loads it). The spike-entry exclusion is policy.
- With the three trims the desktop build measured 511,816 B of JS in total. After the split, initial-load JS measured 509,236 B; after the owner-approved view cube, menu transparency and grid change (2026-12-04) it measured 510,688 B, and after the first plugin-refactor slice (SVG import/export moved to a lazy chunk, 2026-12-04) it measured 502,215 B, and after slice 2 (`.3da`, STL, 3MF and STEP file transfer moved to a lazy chunk, with `fflate`) it measured 491,424 B, and after slice 3 (the three.js 3D view, `packages/render`, moved to a lazy chunk that preloads when the app is idle or enters 3D view or Part mode) it measured 353,500 B, and after slice 4 (panels, menus and dialogs that render only while open moved to a lazy chunk that preloads when idle) it measured 341,602 B, and after slice 5 (Move apply code, the outliner tree and actions, gizmo math and the OCCT kernel client moved behind loaders; tool activation stays synchronous) it measured 331,205 B, and after slice 6 (the Node, Line, Rectangle, Circle and Arc tool sessions moved to a lazy chunk behind an eager manifest) it measured 325,077 B (total precached 520,651 B), and after the kernel worker moved to the first Part-mode entry or kernel use (owner-approved 2026-12-04; the worker script, about 127 KB, now counts only toward the total) it measures **198,292 B, 313,708 B under the cap** (total precached 521,180 B); the 2.6 KB that stopped counting is the lazy registration helper and stub chunks, not new room for features. **No new feature code lands until the plugin refactor, which now emits one lazy chunk per feature module, makes room.** The cap is never raised without the owner.
- **Everything is precached at install, CAM included** (owner, 2026-12-02). CAM is not an on-demand download. An "available offline" indicator is out of scope unless it is needed.

## 17. Diagnostics

- **Local log only. No remote reporting and no telemetry in Phase 1** (2026-11-28). Agents must not add any.
- On an error, the UI shows a popup with a **screenshot and the log**, which can be shared (share sheet or copy / download) so they can be sent to the project agent (`design\DESIGN.md` §13).
- _Guess:_ a rolling log in OPFS (about 1 MiB), including a diagnostic trail (last commands, last rebuild status, memory estimate). Heartbeats are written so a next-launch recovery can tell that the tab was killed.
- _Guess:_ Settings (or the error popup) also has "Copy diagnostics" / "Export log" when there is no current error.

## 18. Open questions and guesses

**Decided (2026-11-28):**

- **Where to track work** (resolved 2026-11-30): **a private Notion tracker only, for now**. No public GitHub Issues, no GitHub Projects and no other public tracking surface. GitHub tracking can be added later, when the project is open-sourced. See `DEV-WORKFLOW.md` §9.
- The step-1 sketch UI is merged. The owner later directed remaining Phase 1 steps to continue without mid-roadmap review PRs; only step 7 is left open for review (see `DEV-WORKFLOW.md` §5–§6).
- **Storage mechanics:** OPFS for projects and snapshots, IndexedDB for the index, 1 s debounce, `storage.persist()` on first launch, atomic write-then-replace.
- **Display unit:** stored per project in the file.
- **Main UI v2 shell (2026-11-30):** side rails only (no top rail, no thumb rail), bottom-right view cube + fan, v2 desktop reference `desk-01-sketch-main.png` (`1280 × 720`, scaling up to `1.5×` at `2560 × 1600`), Extrude dialog defaults, and single source of truth (`design\DESIGN.md` §15).

**Decided (2026-12-02, owner): the desktop guesses below are confirmed as built** (numbers are kept so references still resolve; detail belongs in the feature design folders and moves there as each folder is refreshed):

- 13. **Desktop view keys (`2026-12-01`):** `F` and `Home` for Fit all (`Fit all (F)` tooltip/aria-label), `=` and `+` (any Shift, no Ctrl/Alt) for zoom in around canvas centre mirroring `-` zoom out, and leaving `Ctrl`/`Cmd` + `=`/`-` with the browser for page zoom — OK?

- 14. **Desktop prompt shortcut badges** (2026-12-01): on desktop (`rt.lastInputDevice === 'mouse'`, matching the keypad rule), prompt action buttons (`BlockedMovePrompt`: `Not now [Esc]`, `Apply fix [Enter]`) show inline `<kbd>` badges (`>= 11 px`, `aria-hidden="true"`) with `aria-keyshortcuts="Escape"` / `"Enter"` and omit `data-tooltip` so hover/focus tooltips never cover the prompt message, while touch and pen keep plain buttons without badges.

- 15. **3D viewport studio look** (2026-12-01, aligned to the desktop viewport mockup): world-fixed key from the upper front-right, mostly overhead (direction about `0.25, −0.45, 0.86`), softer fill from the upper front-left (about `−0.75, −0.35, 0.2`), hemisphere sky `#d7dde3` / ground `#2a3036` (no flat ambient). Matte `MeshStandardMaterial` roughness `0.6`, metalness `0`, solid grey `#c8ced4`. Feature edges from `EdgesGeometry` at `30°`, colour `#22272b`, opacity `0.75`. Grid lines fade out by about 80% of the grid extent (axes a little later); there is no ground disc. Contact shadow is a blurred footprint texture on the ground under the part, nudged away from the key (toward `−X`, `+Y`), not a shadow map. Background is a radial ellipse, bright at 38% from the top (`#2a3036` → `#1f2327` → `#17191c`). WebGL antialias stays on and `devicePixelRatio` stays capped at 2. The 2D sketch canvas is unchanged.

- 16. **Projection framing** (2026-12-01): switching Ortho / Persp keeps position, target, and up, and sets zoom so the vertical size at the target matches (`distance * tan(25°) / zoom` in perspective, `viewportHeight / (2 * zoom * 4 px/mm)` in ortho). Face lock to Ortho uses that same zoom when coming from Persp. Near is `max(0.01, min(1, distance * 0.002))` and far is `max(50000, distance * 100)`.

- 17. **View cube two-way** (2026-12-01): the cube is drawn from the camera basis (Z-up, front is `−Y`), so orbit, pan, zoom, Fit, Look at, roll, and projection changes keep the faces matched, including up/roll. Dragging the cube uses the same orbit deltas as the canvas and shows a grab / grabbing cursor. A click in the centre 56% of a face still locks that face in Ortho (`Shift` locks the opposite). A click in the outer 22% band snaps to the 45° edge or iso corner, keeps the current projection, and clears a face lock. `Shift` on an edge or corner does not flip the face.

- 18. **Command search, measure, construction** (2026-12-01): `/` with no modifiers and `Ctrl`/`Cmd+K` open command search. `Shift+/` opens shortcut help (item 20). `M` starts measure. Measure is the sketch-plane distance between two clicks, shown in the hint pill as distance plus ΔX and ΔY in the project display unit, not a 3D edge length. `K` with no modifiers toggles construction on the selected sketch point or curve; otherwise the next click toggles the picked point or curve. Construction stays dashed and is excluded from profiles. Settings → Units toggles the per-project display unit between mm and inches (storage stays millimetres). Spline, Rotate, and Scale stay disabled; Move is live (see the Move command layer guesses below and item 22).

- 19. **SVG import and export** (2026-12-01): desktop only, when the canvas is at least 1000 CSS px wide (same cut as desktop rail density). `Ctrl+I` / Settings or Files **Import SVG…** opens a file picker (`showOpenFilePicker` when it succeeds, otherwise `<input type="file">`). `Ctrl+Shift+E` exports the Outliner-selected node when that node is a sketch, otherwise the active sketch. Dropping an `.svg` on the canvas opens the same import dialog. Curves become a 3-point arc when every sample stays within `max(0.001 mm, 0.01% of the radius)` of one circle; otherwise they are polylines flattened to a 0.05 mm chord (depth at most 6). Splines stay unused because they are not drawn or extruded; the dialog's Splines segment is disabled. Construction is omitted on export by default (the dialog can choose dashed). `<use>` is not expanded. Text, image, use, and foreignObject count as skipped. defs, gradients, filters, and similar containers are skipped quietly. `<switch>` imports every child. Only the `transform` attribute is read (not CSS transforms). Geometry is imported even when fill and stroke are none. A nested `svg` maps its viewBox with translate and scale. With no viewBox, user units stay CSS px at 96 dpi even if `width` is in mm. A missing width and height treats 1 user unit as 1 CSS px. `pc` is accepted (25.4/6 mm) even though the unit row lists px, mm, in, and pt unless the file's unit is something else. Join tolerance is 0.01 mm. Parsing runs on the main thread (DOMParser), rejects DOCTYPE/ENTITY, and stops above 2,000,000 characters, 5,000 elements, or depth 24. Part mode (Extrude open, or no active sketch) defaults to a new XY sketch. Exported splines, if any, become polylines through their control points. The view box fits sampled geometry plus 2 mm.

- 20. **Desktop edit extras** (2026-12-01): `?`, `Shift+/`, and `F1` open a shortcut list from the keymap; `Esc` closes it. The list prints `Ctrl` (`Cmd` also matches via `ctrlOrMeta`). `Shift+G` toggles the drawn grid and grid snap together. `Shift+S` toggles master snap. Bare `G` is Move (`tool.move`, item 22) and bare `S` stays unbound. Box select is desktop mouse only, in Select: left-to-right is inside (solid box), right-to-left is crossing (dashed). Phone empty drag still orbits. `Shift+click` adds, `Ctrl`/`Cmd+click` toggles, a plain click replaces, and `Ctrl`/`Cmd+A` selects all in the current mode (sketch entities, or visible bodies when no sketch is open). Multi-select and box select run only when the last pointer is a mouse, so phone taps stay single-point. Duplicate and paste offset `+10 mm` in X and Y per paste. The clipboard is in memory, not in the `.3da` file. Sketch copies omit constraints and dimensions. A solid duplicate is a new sketch with translated geometry plus a cloned feature and body. Hide on a body toggles that body; Hide on a sketch selection hides the sketch node. The context-menu Move item and the rail Move button start Move (item 22). The empty-canvas menu keeps Undo, Redo, Fit all, and Leave tool, and adds Paste, Toggle grid, and Toggle snap. The selection menu is Move, Duplicate, Copy, Paste, Construct, Hide, Delete. Right-click on an unselected solid replaces the selection with that solid. While a tool is on, right-click stays the canvas menu. Cursor coordinates sit in the bottom-tab spacer in the project display unit, for the mouse only, and hide while a tool, the extrude panel, or a menu is open. Circle crossing uses 8 screen samples; arcs use start, mid, and end only.

- 21. **Guess: move command layer / gizmo split** (2026-12-01): the 3D Move gizmo calls `applyMoveDelta(selection, delta)` in placeholder `app/packages/app/src/model/moveAdapter.ts` (solids only, committing an undoable timeline `MoveFeature` `{ kind: 'move', targetBodyIds, deltaMm }` rebuilt via `source.clone().translate(dx, dy, dz)` in OCCT and offset bounds in `FakeKernel` while preserving the originating `featureId`); at the integration merge the placeholder became a thin bridge to the shared `features/move` `applyMoveDelta` (item 22), so the `targetBodyIds` shape above is gone; gizmo moves are `targetKind: 'solid'` rows. The Three.js translate gizmo (`packages/render/src/gizmo/moveGizmoMath.ts`, `moveGizmoThree.ts`) maintains constant screen size (`GIZMO_SCREEN_LENGTH_PX = 104`, X `#e5534b`, Y `#57ab5a`, Z `#539bf5`, XY/YZ/ZX squares at `0.18..0.34`, centre view-plane dot, `#ffd166` highlight/guide/ticks, `#2ec4c6` dashed start-position wireframe ghost via `EdgesGeometry` + `LineDashedMaterial`, live mesh offset during drag). `G` (no modifiers) and the right-rail `Move` button toggle Move; `Snap` defaults to `1 mm` (`Off | 1 mm | Grid`), `Ctrl` toggles snap, `Shift` steps `0.1 mm`, typing during drag sets the active axis distance directly, `Esc` / right-click cancels, the readout chip clamps clear of the bottom-right view-cube cluster, and rotate rings are omitted (not in mockups).

- 22. **One Move, two entry points** (2026-12-01; confirmed as built 2026-12-02): `MoveFeature` is `{ targetKind, targetIds, sketchId?, deltaMm }`; kernel replay and undo/timeline come from `features/move`, and the gizmo's `model/moveAdapter.ts` resolves its selected meshes to shape feature ids and calls that `applyMoveDelta` (with the runtime solver). `G` and the right-rail Move go through `routeMoveStart` (`composeModelScreen.ts`): with solids selected in Part / 3D view and no open sketch they open the 3D gizmo (handles, ghost, Snap row); anything else (whole sketch, sketch entities, plane, Outliner / Features row) opens the Move card; with nothing selected the Move card's "Select something to move" pill shows and nothing opens. Enter / OK and Esc / Cancel go to whichever is open; pressing `G` again closes it. One `MovePanel` serves both: the gizmo passes `deltaMm` and the Snap row, the card passes display-unit X / Y / Z, `zEnabled` (greyed in a sketch) and the target name. Duplicate / copy-paste skips Move rows (they are not sketch features). The three bundle trims that this merge needed are budget policy, recorded in §16.

**Decided (2026-12-02, owner): process and landing:**

- **Desktop first is the one live process** (mockups 1280 × 720, desktop-only proof, phone parked). One live document per topic; no backup copies.
- **Landing:** outside night ops nothing lands without the owner's explicit OK. Night ops, activated by the owner for a run, pre-approves landing everything in that run after green CI and a clean privacy scan (the condition is an unconfirmed reading; see `AGENTS.md` §8). Method: `DEV-WORKFLOW.md` §5.
- **Privacy:** the scan covers commit messages and PR text; `main` history is accepted as is (not rewritten); the rule wording is "generic specs are fine".
- **Mockup rule:** an `AGENTS.md` rule plus a PR template line naming the frame or the stated guess; no CI check.

**Open questions (need an answer before the step that uses them):**

1. **Hold order** after Extrude: fillet/chamfer, hole, combine in that order, or another?
2. **File format container** (zip vs a single JSON) and the older-file / newer-file policy in section 14: OK?
3. **Import safety caps** in section 15: OK, or different numbers?
4. **Performance budgets** in section 16 (besides the Phase 0 gate): the guesses stay until the CI perf harness has recorded numbers; the ratchet starts only after the owner confirms them. Open guesses: the inner-screen frame targets (30 fps at 50k triangles), and the rebuild, pick, memory and WASM figures.
5. **Stamp the app version in the project file?** SemVer, shown in Settings › About, is decided (2026-11-28). Stamping it in the file was not chosen yet. (Guess: yes.)
6. **Opening a `.3da` from the phone share sheet** in Phase 1 (Web Share Target), or a file-open picker only? (Guess: file picker in Phase 1.)
7. **No `.cadmvp` import** (assumption): old-app projects are not imported. OK, or is an importer wanted later?
8. **Repo name and ignores:** the repo is `cyborgpencil/3DAnywhere`, and `_superseded\` is kept out of git (its history is in a folder next to the project, outside the repo). OK? (Guess: yes.)
9. **PR reviews and cloud agents** (resolved 2026-11-30): Gemini 4 Carbon via `agy` is the second-model reviewer; Bugbot is not used. Grok Build Cloud Agents (formerly Cursor) are allowed as a **backup coder, only when the owner asks**; they open a PR only and land the same way as `agy` work (`DEV-WORKFLOW.md` §1 Switching to a cloud agent, §5).
10. **Step 0 split:** step 0 ships as several PRs (toolchain, lint fixtures and CI first; then app shell, document model, input layer; the phone spike last). OK? (Guess: yes.)
11. **Phase 0 gate stop rule:** if any Phase 0 spike limit fails, stop and bring the numbers to the owner before building anything else. Still apply this? (Guess: yes.)
12. **Step 1 orbit gestures before Step 3 3D view:** resolved in Step 3 — orbit is live (one-finger empty drag, middle-mouse, and view-cube drag) when the camera is off-axis; sketch-normal views keep the 2D pan/zoom path.
23. **Hosting exit plan:** add a per-file build budget (fail at ≥ 24 MiB) to keep the Cloudflare option open, and remove `/api/spike-results` after Phase 0 so the site is fully static? (Guess: yes to both.)

24. **Picking implementation** (section 19, step 5): a BVH in C++ compiled to WASM (the languages decision), or the MIT-licensed JS library `three-mesh-bvh` first? (Guess: build the BVH behind a picking interface; start with whichever the harness shows is fast enough, JS first only if it meets the pick budget.)
25. **CAM libraries** (section 19.4): which existing C++ libraries to compile for CAM (OpenCAMLib, Clipper2, Manifold are the candidates)? Each needs its own decision on licence, size and offline cost before it is added.
26. **Motion scope details:** joint and mate types, simulation depth and collision checks are decided in the motion design folder, not here.
27. **Install size and time:** with everything precached at install, the first-install download grows with CAM. The total WASM and total JS caps in section 16 are the guard; is a first-install size limit also wanted?

Design-side questions (timeline placement, box-select convention, settings placement, desktop conversion) are in `design\DESIGN.md` §15.

**Desktop-first process guesses (2026-12-01, change them if wrong):**

- **Review batches:** related PRs are reviewed together, one batch per group of features (for example view and shell, then sketch), with one question per feature inside the batch.
- **CI keeps the phone tests:** the `inner-screen-touch` and `inner-screen-pen` Playwright projects keep running in CI so nothing breaks silently, but a phone-only layout regression is logged as a parked item rather than fixed while phone work is parked.
- **No desktop checklist in reviews:** the agent checks mouse, keyboard (shortcuts, Esc, Enter) and window resizing itself and reports only gaps; the owner is not asked to walk a desktop checklist.

**Guesses I made in these docs (change them if wrong):**

- Size caps 500 lines per file and 80 per function.
- TypeScript pinned to 6.0.3 until typescript-eslint supports 7.
- Own store + immer patches, no extra state library; plain CSS with design tokens, no UI component library.
- PWA `background_color`/`theme_color` `#141619` (graphite, from the mockup kit) and `display: standalone` (immersive mode is a design guess).
- Playwright pen input via the Chrome DevTools Protocol (proved at step 0 with `Input.dispatchMouseEvent` `pointerType: 'pen'` and `Input.dispatchTouchEvent` for multi-touch).
- All `app\` configs (`tsconfig*.json`, `eslint.config.js`, `vite.config.ts`, `vitest.config.ts`, `playwright.config.ts`, Prettier) are verified.
- Update-available banner sits lower-left (`16 px` inset, max `320 px` wide, left of the `x = 376` fold crease) with `"Save & reload"` and `"Later"` actions.
- Step 0 uses a single SVG PWA icon (`app\public\icons\icon.svg`); sized PNG icons can be added when packaging/install polish runs.
- Vercel Hobby Fast Data Transfer (100 GB/month) covers roughly 10k+ cold installs a month (about 7 MB of compressed wasm each) once the full engine is cached offline; no per-file static size limit on Vercel was found in its docs (2026-11-30).
- CSP meta tag uses `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'` (`frame-ancestors` deferred to hosting HTTP headers).
- Project file is a `.3da` zip of `project.json` plus an optional mesh cache; refuse newer files; warn and snapshot before saving a migrated older file.
- Import caps: 50 MiB input, 200 MiB decompressed, 20:1 ratio, 30 s timeout, 2 million triangles, 3MF depth 16.
- Budgets: the numbers are in section 16 only.
- Unitless STL imports as mm; inches precision 0.001 in.
- Stamp the app version in the project file (SemVer and showing it in About are decided); file picker only (no Share Target) in Phase 1.
- Normalized `nodes: Record<NodeId, DocumentNode>` map with `parentId`/`childIds` references and per-node subscriptions derived from Immer patch paths.
- Default initial document seeds root `Assembly 1`, active `Component 1`, and base planes `XY`, `XZ`, `YZ`.
- `RollbackTarget` represented as `{ mode: 'end' | 'start' } | { mode: 'after'; featureId }` instead of an array index.
- `SessionUndoStack` returns `'cancelled'` on exhausted undo when an `onExhausted` cancel hook is provided, or `'pass-through'` to fall back directly to the document undo stack.
- Palm rejection uses a `350 ms` cooldown after pen activity (alongside active pen down/hover) and cancels active touch drags when a pen touches down.
- Test-only document state hook is gated to dev/test modes (`vite build --mode test` for E2E), reading a hidden DOM element and dispatching `3da:test-command` `CustomEvent`s without `window.__` globals.
- Fallback canvas-to-sketch projection before the 3D renderer is wired uses `4 CSS px/mm` around the integer canvas center (`Y` up).
- `Enter` maps to `session.apply` in the starter `DEFAULT_KEYMAP` alongside `Escape` (`tool.leave`).
- `Kernel` default request lanes map `extrude`/`boolean`/`rebuild` to `'commit'`, `tessellate` to `'preview'`, and `importStep`/`exportStep`/`exportMesh` to `'job'`, with `DEFAULT_VOLUME_TOLERANCE_MM3 = 1e-6` for the volume sanity check.
- `FakeKernel` models extrusions and booleans via deterministic axis-aligned bounding boxes, tessellates boxes at 12/48/192 triangles (`preview`/`standard`/`fine`), and round-trips STEP through a deterministic `ISO-10303-21` stand-in envelope.
- `FakeSolver` computes 2 DOF per point and 1 DOF per circle, applies geometric adjustments for `coincident`/`horizontal`/`vertical`, and detects duplicate/contradictory constraints, duplicate driving dimensions, and excess DOF.
- `app\tools\new-tool.ts` runs directly under Node 26 native TypeScript execution (`node tools/new-tool.ts`) and verifies `design\<feature>` exists before writing the tool skeleton and test-triple stubs.
- `packages\io\src\storage\` stores per-project state under `projects/<id>/project.json`, `snapshots/manifest.json`, and `snapshots/<id>.json` in OPFS (`3da` root directory) via temp-file write + `move()`/`replace()` (with copy+remove fallback when `move()` is unavailable), and the project index + `StorageMeta` in IndexedDB (`3da-storage-index`), falling back to in-memory backends when OPFS/IndexedDB are absent (e.g., Node/jsdom).
- First-launch edits flushed before an explicit save initialize `project.json` at `acknowledgedSequence: 0` using the pre-edit baseline document so `Discard` always has a clean acknowledged state to revert to.
- Minimal `RecoveryPrompt` (`Restore` / `Discard`) and `StorageFullBanner` stub stack with `UpdatePrompt` in a lower-left container left of the `x = 376` fold crease until the dedicated `project-files` and `errors` UIs are built.
- Phase 0 spike benchmark part uses 10 deterministic `replicad` features (80 × 60 × 12 mm base box, central cylindrical boss, central through-hole, 4 corner holes, side rectangular boss, 4 base vertical fillets, and central-boss top chamfer) with explicit `.delete()` disposal of intermediate shapes.
- Phase 0 spike pointer trace trims retained raw events to 3,000 alongside full summary counts, and `api\spike-results.js` caps POST JSON payloads at 512 KB.
- `vercel.json` and Vite dev/preview set `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Embedder-Policy: require-corp`, and `Cross-Origin-Resource-Policy: same-origin` globally; the PWA Workbox precache holds the **full engine** (OCCT `replicad_single-*.wasm` about 23 MB, planegcs WASM and the kernel worker; `maximumFileSizeToCacheInBytes: 40 MiB`; decided 2026-11-30, offline-first) and skips only `spike.html`, and `/spike` and `/api/` are in `navigateFallbackDenylist`. `npm run budget` fails the build if any WASM or the kernel worker is missing from `sw.js`.
- Phase 0 spike memory measurement uses `performance.measureUserAgentSpecificMemory()` with a 5 s timeout when `crossOriginIsolated`, falling back to the worker's WASM heap buffer size while always reporting WASM heap bytes.
- `SketchDimensionKind` adds `'distance-x'` and `'distance-y'` for typed node origin coordinates so X and Y dimension locks remain distinct in the solver.
- Default snap and idle-node pick radii use `14 CSS px` (`DEFAULT_SNAP_RADIUS_PX`, `DEFAULT_PICK_RADIUS_PX`) converted via `viewScalePxPerMm`; all four off-by-default snap types (`onCurve`, `perpendicular`, `tangent`, `alignment`) are implemented behind disabled toggles; snap priority order is node/endpoint > midpoint > center > intersection > perpendicular/tangent > on-curve > H/V alignment > grid.
- `ToolSession` adds optional `setParam`, `unlockParam`, and `getParamValues` hooks, `ToolContext.snap` adds optional `SnapQueryOptions`, and `InputNormalizerOptions` adds optional `canDragSelectionAt` so single-finger touch drag moves a selected node when starting on it and orbits on empty or unselected space.
- Idle node drags route through `SketchSolver` via `dragTarget` (`temporary: true` planegcs coordinate constraints in `planegcsMapper.ts`, `fakeDragSolver.ts` in `FakeSolver`) and `features/close-gap/src/merge/solvedDrag.ts` (rAF-throttled live preview, one-undo commit on lift via `buildApplySolveCommands`); locked dimensions are never unlocked and constraints are never deleted on a plain drag, while `mergeSketchPointsCommand` still rewires entity/dimension/constraint references and prunes degenerate lines and collapsed multi-point records on Option A merges when solvable.
- Closed-profile detection uses planar half-edge face-walk over non-construction line/arc edges (positive-area bounded faces) plus non-construction circles, deterministically labeled `Profile N · closed`; standalone arcs report `open path` (`Arc N · open path`) and open line chains report `Shape is open · N open ends`.
- **V2 UI & feature guesses (Steps 1–7):**
  - Sketch-normal views stay on the 2D SVG canvas (`SketchCanvas` + `CanvasOverlays`). Off-axis 3D view uses the Three.js world view (`WorldViewCanvas`). `StatusPill` shows `<Project> · <Part or Sketch> · <Tool>` when idle, plus hover/press hints, toasts, warnings, and engine loading status.
  - Orbit (idle one-finger drag on empty/unselected space, mouse middle-drag, and view-cube drag) is live in 3D; sketch-normal views keep two-finger / `Shift`+middle pan and wheel zoom-at-cursor.
  - Vertical rail and popup `top` offsets use CSS `clamp(...)` anchored to the 752 × 835 dp inner-screen values so controls remain unclipped on shorter viewports such as 1280 × 720, while `.shell-prompts` shifts to `left: 84px` (`max-width: 280px`) to clear the left rail and stay left of the `x = 376` fold crease.
  - The 4×4 app number pad places a 2-column `Done` button in the bottom-right row (`Next ⇥` sits above `−` in column 4), clears the initial display buffer on the first digit press, and accepts hardware keyboard digits/`.`, `−`, `Backspace`, `Tab`, `Enter` when open (via `<input inputMode="none">` on focused popup fields or window key fallback).
  - Tapping empty canvas shrinks an expanded tool popup to a pill only once the active session has committed shape geometry (not during hover or rubber-band placement), leaving active chaining or mid-placement taps uninterrupted.
  - Back navigation uses a single `history.pushState` sentinel (`threeDaBackGuard`) and lets a second Back press exit normally once the "Leave 3DAnywhere?" prompt is visible so the user is never trapped; `Delete`/`Backspace` when idle deletes the selected node and incident entities/dimensions/constraints in one undoable batch.
  - Inert coming-later placeholders (`Spline`, `Revolve`/`Fillet`/`Chamfer`/`Hole`/`Shell`/`Boolean`/`Pattern`, `Rotate`/`Scale`, `Use selected face`, `Add plane`) stay dimmed/disabled. `Extrude`, `Dimension`, `Constrain`, `Construct`, `Move`, `Measure`, `Command search`, `Show`, `New sketch` on XY/XZ/YZ, the view cube + fan, 3D view, `Part` mode, `Features` timeline, model selection, and `Outliner` are live.

- **Step 2 guesses:**
  - Canvas scale stays **4 CSS px per mm** at zoom 1 (integer canvas-center origin, Y up).
  - Constraint icons are shown by default, always shown while Constrain is active, and hidden/shown by `Show cons.` on the left rail and `Show` menu on the right rail (`design\DESIGN.md` §8 / §15).
  - While the Dimension tool is active, constraint icons stay visible but are not tappable (`pointer-events: none`) so mid-edge picks reach the line; tap-to-delete works when Dimension is not the active tool. Existing dimension pills also become non-interactive once Dimension has an active pick, so a placement tap is not stolen by a label.
  - Auto-added constraints while drawing are horizontal / vertical on axis-aligned rectangle and line segments.
  - Dimension stays on after ✓ OK (tap Dimension again or press `Esc` to leave). A complete pick can be applied without a second label-placement tap; the default label offset from `computeDimensionGeometry` is used.
  - The 11 constraint types, the over-constraint flow (✓ greyed out until resolved, ✗ Cancel drops it) and driving/reference types follow `design\DESIGN.md` §§7–8.
  - Unit tests use `FakeSolver` where WASM is not required; the browser app and Playwright journeys use the real planegcs adapter.

- **Step 3 guesses:**
  - Perspective uses a 50° vertical field of view. Fit-all frames the AABB of sketch points in the active plane.
  - Switching to `Part` mode (or opening Extrude) discards an in-progress tool and frames default iso. New sketch (`+` on `BottomTabs`) supports the three base planes fully; `Use selected face` and `Add plane` stay disabled.
  - XZ sketch Y is −Z in world space (`yAxis = normalize(cross(normal, xAxis))`, right-handed). Factory base-plane normals are not changed.
  - Sketch-normal stays on the 2D SVG canvas; off-axis 3D uses the Three.js world view, including tessellated solids.

- **Step 4 guesses:**
  - Default Extrude distance is 10 mm; default direction is positive along the sketch-plane normal (with `One side | Both` and `extrude-direction-flip`). Operation is Add / Cut / New when another body exists (cut subtracts from the selected body, or the previous body if none is selected).
  - All closed profiles in the active sketch are extruded together as one feature (`profileId` is null). Opening Extrude frames default iso. Preview uses the kernel `preview` lane (latest-wins, does not replace last-good). Apply uses `commit` and tessellates at `standard` quality (0.15 mm; preview 0.5 mm, fine 0.05 mm).
  - Timeline lives inside the left slide-out `FeaturesPanel` (`TimelineStrip`). The top-center `StatusPill` shows hints, toasts, and status.
  - Face / Edge / Body filters appear in Part mode (more than one can be on). Default: Body. Tap replaces; Shift or the Multi toggle adds. Box select: in Part mode (`Select` active), one-pointer canvas drag is box select (left-to-right fully inside, right-to-left crossing).
  - Selection highlight is turquoise. Model selection uses CPU ray/box tests against the tessellation in `WorldViewCanvas`.
  - Fillet, chamfer, hole, and combine remain held.
  - Vitest uses `FakeKernel`. The production app and Playwright (`vite build --mode test`) use the real OCCT worker.

- **Step 5 guesses:**
  - `OutlinerPanel` starts closed and slides out from the right via `rail-pull-right` or `Features → Outliner` (hiding `STR` while open). Undock by dragging the header or tapping Dock; drop back to redock. Floating position is session-only.
  - Search filters by name substring and keeps ancestors visible. Eye and lock sit on each row. The row menu is Isolate, Rename, Duplicate, Delete, Move up, and Move down (Move up/down are for accessibility and tests; the handle still drags).
  - Isolate hides every other body/sketch/folder/component under the same parent in one undo batch. Show all unhides every node. Duplicate is enabled for component, folder, and sketch only. Delete has no confirmation (undo is enough) and is blocked for the root assembly, the last component, and locked nodes. Lock blocks rename/delete/reparent/reorder; show/hide still works.
  - Single selection. Tapping a sketch opens it and looks at its plane. Tapping a component makes it active. Header actions add a folder or a component (with XY/XZ/YZ planes) under the selected container. Hidden nodes or hidden ancestors are omitted from the 3D solid view.

- **Step 6 guesses:**
- A `.3da` file is a zip with `project.json` (document, `schemaVersion`, stamped `appVersion`, `savedAt`) and optional `imports/` attachments. Schema 1 is current (identity migration). Newer schemas are refused. File picker only (no Web Share Target).
- File commands live in `Files` (`FilesMenu` on `BottomTabs`) and `Settings` (`SettingsMenu` on `RightRail`). New project flushes autosave and replaces the session. Delete always confirms. Duplicate copies the document and attachments under a new id and a numeric name suffix.
- Unitless STL is treated as mm; 3MF `unit` is converted to mm; there is no import-units prompt. Safety caps stay as §15 (50 MiB / 200 MiB / 20:1 / 2M triangles / nesting 16 / 30 s / no path traversal / no DOCTYPE).
- STL and 3MF import create mesh bodies under the active component (`sourceFeatureId` is null), listed in the Outliner but not on the feature timeline. STEP import goes through the kernel after safety checks and keeps source bytes for re-export.
- Export STL/3MF includes every visible body (tessellated kernel solids plus imported meshes). Export STEP includes kernel solids only; a mesh-only project is told to use STL or 3MF. Share uses `navigator.share` when available, otherwise a download.
- Offline use is the PWA precache of the app shell and the full engine (both WASM files and the kernel worker): one online visit is enough to model offline (`e2e/journeys/offline-engine.spec.ts`). The 10-snapshot store and launch recovery prompt are unchanged; `Files` / `Settings` can restore a snapshot (with confirm).

- **Main UI v2 sketch update guesses (2026-11-30):**
- Open-sketch Extrude: `thicknessMm` 0 makes a surface (a face prism, `volumeMm3` 0); a thickness offsets the open path into a wall centred on it, then extrudes a solid. The FakeKernel mirrors this in `kernel\src\fake\featureShapes.ts`.
- The OCCT build bundled with `replicad-opencascadejs@1.2.1` exposes unsuffixed constructors (`new oc.gp_Vec(x, y, z)`, `new oc.BRepPrimAPI_MakePrism(shape, vec, false, true)`); `solidGeometry.ts` uses those names.
- Bodies draw in the off-axis world view: `useSketchViewChrome` passes `solids` and `selectedSolids` to `WorldViewCanvas`, which reports `data-solid-count` for tests.
- Close gap: when a merge makes an H / V / ∥ / ⊥ constraint impossible, the merge removes it in the same command (`removedConstraintIds`), so one undo restores both.
- The test harness reports `model: { status, error, shapes[{ featureId, volumeMm3, boundingBoxMm, faceCount }] }` for e2e checks.
- The internal `swapConflictDimId` path in the dimension tool is no longer reachable from the UI; remove it in a later cleanup.

- **Main UI v2 shell rebuild step 2 guesses (2026-11-30):**
  - `SIZE` slider scales node and glyph display (`0.7–1.6×`, default `1.0`, driven via CSS `--node-size-scale` and `SketchCanvas` node radii) and `STR` slider sets `snapRadiusPx` (`4–32 px`, default `14 px`); both persist in device-only `localStorage` (`3da.ui.deviceSettings.v1`), never in `.3da` project files; `STR` hides while the Outliner or right-edge menus (`Show`, `Settings`, `Files`) are open.
  - View cube placement reads one exported constant (`VIEW_CUBE_CORNER = 'bottom-right'` in `packages\ui\src\view-cube\viewCubeLayout.ts`), superseded by step 3c's `84 px` cube + 6-button fan below.
  - Open-sketch Extrude renders a secondary `Body` segmented row (`Add | Cut | New`) only when thickened (`thicknessMm > 0`) and another body already exists, while keeping the read-only `Result` (`Surface | Solid`) row (`ExtrudePanel.tsx`).
  - `NumberPad` sits left of the `STR` slider and above the bottom-right view-cube fan (`bottom: clamp(292px, 42vh, 326px)`) so it never overlaps the fan on inner-screen or desktop viewports.
  - `sketch.rect` currently exposes only `2-point corner` in its `Type` segmented row (Center rectangle mode is not yet implemented).

- **Main UI v2 shell rebuild step 3 guesses (2026-11-30):**
  - `computeShellScale` scales desktop chrome smoothly above `1600 × 960` (`clamp(min(width / 1600, height / 960), 1, 1.5)`, yielding `1.5×` at `2560 × 1600`) via CSS `--shell-scale`, keeping `1` on the inner screen and `1024 × 640` / `1280 × 720`.
  - `Ctrl+wheel` (trackpad pinch) uses wheel sensitivity `0.008` compared to `0.0015` for regular scroll-wheel zoom.
  - `DesktopTooltip` triggers after `400 ms` on mouse hover and keyboard `Tab`/`Arrow` focus, shows disabled reasons from `data-tooltip`, ignores touch and pen pointers, and hides immediately on `Escape` (stopping propagation only when a tooltip was visible).
  - `Ctrl+S` invokes the `.3da` project export action directly (with `/` and `Ctrl+K` left unbound until Command search ships).
  - Empty-canvas tap after placing the last point collapses the v2 tool card into the restored `ToolPill` (`data-testid="tool-popup-pill"`, `×` / `✓` / expand) at the popup position while keeping the tool active.

- **Main UI v2 shell rebuild step 3c guesses (2026-11-30):**
  - `ViewCubeCluster` uses an `84 px` CSS 3D cube (`TOP`/`FRT`/`RGT` toward the viewer, `Shift+click` on a face snaps to its opposite back/left/bottom face).
  - `StatusPill` idle text formats `<Project> · <Part or Sketch> · <Tool>` (`Untitled` when project name is empty, `Part N` in Part mode, active sketch name in Sketch mode, `Select` when no tool or Extrude is active).
  - `AxisTriad` renders a static screen-fixed bottom-left SVG triad (`X` `#e5534b`, `Y` `#57ab5a`, `Z` `#539bf5`, `pointer-events: none`), placed clear of the left rail, `SIZE` slider, and `Features` pull tab across `752×835`, `1024×640`, `1280×720`, and `2560×1600`.

- **View cube rotate-and-lock Slice 1 guesses (2026-11-30):**
  - `ViewCubeFan` card size is `224 × 204 px` (`CUBE_ORIGIN_IN_CARD = { x: 96, y: 118 }`, `VIEW_CUBE_PROJECTION_SLOT = { x: 80, y: 2, width: 118, height: 36 }`, 4 round `40 px` fan buttons `look-at`, `fit`, `roll-left`, `roll-right`), keeping `P` (`view.toggleProjection`) and `-` (`view.zoomOut`) in `DEFAULT_KEYMAP`.
  - `resolveLookAtTarget` priority order is: (1) single selected model face/edge/body (`Face N` / `Edge N` 1-based from 0-based kernel ids, or body name), (2) multi-selection model AABB centre (`selection`), (3) active idle sketch point (`Point`), (4) Outliner-selected sketch, body, or plane (`node.name`), (5) origin `0,0,0` (`origin`). Face-group lookup supports both triangle-index and index-buffer-offset conventions and uses summed vertex normals with triangle cross-product fallback.
  - `Looking at <target>` displays through the existing `3.2 s` transient toast in `StatusPill` (highlighting `<target>` in turquoise) and reuses `animateCameraTo` (`SNAP_DURATION_MS = 250 ms`, instant under `prefers-reduced-motion: reduce`).
  - Fan button text captions shown in the reference frame are omitted on-canvas and provided via `400 ms` desktop tooltips (with shortcuts) and `StatusPill` hover/press hints.

- **View cube rotate-and-lock Slice 2 guesses (2026-11-30):**
  - `ViewCubeSvg` projects the unit cube as an orthographic SVG (`CUBE_FACE_VISIBLE_DOT = 0.02`, updated in the 2026-12-01 fixes below from `84 px` / scale `24` to `128 px` / scale `36`) sorted back-to-front in painter's order and memoized by quantized camera orientation quaternion (`cameraRotationKey`) + `lockedFace`, with no second WebGL context.
  - Ephemeral per-tab view lock (`createViewLockStore` in `packages/app/src/viewLockStore.ts`) is keyed by `sketch:<id>` / `part:<id>` and is not persisted in `ProjectDocument` or `.3da` files; entering or switching into a sketch clears that sketch tab's lock, while `Fit`, `Look at…`, `90° CCW`, `90° CW`, and cube drag preserve the lock.
  - On desktop, clicking a cube face locks the same way as touch/pen, `Shift+click` targets the opposite face, left-drag on canvas never orbits, and middle-drag (`Shift+middle-drag` pan) still orbits/pans while locked (Blender style).
  - Switching to `Persp` via the fan toggle or `P` shortcut unlocks; switching projection to `Ortho` on a face tap applies immediately before the `250 ms` eased snap animation.

- **View cube fixes guesses (2026-12-01):**
  - `defaultIsoCamera` in `packages/features/view-cube/src/cube/views.ts` uses `'iso-se'` (`1, -1, 1`) so entering 3D / Part view or opening Extrude displays `FRONT`, `RIGHT`, and `TOP` matching `view-cube-01-rotate-lock.png`.
  - `ViewCubeSvg` renders at `CUBE_SVG_SIZE = 128` (`CUBE_SVG_CENTER = 64`, `CUBE_SVG_SCALE = 36` → `72 px` edge, `labelFontSize = 13` bold on all 6 faces, `9 px` lock badge) inside a `226 × 222 px` card (`CUBE_ORIGIN_IN_CARD = { x: 76, y: 94 }`, `VIEW_CUBE_PROJECTION_SLOT` at `{ x: 82, y: 0, width: 118, height: 36 }`, 4 round `40 px` fan buttons `look-at`, `fit`, `roll-left`, `roll-right`). `getViewCubeLayout` uses `0` extra bottom gap on the inner screen (`752 × 835`) so the card clears `STR` above and bottom tabs below, and `8 * scale` bottom gap on desktop (`1024 × 640`, `1280 × 720`, `2560 × 1600`) to clear `STR`, `NumberPad`, and bottom tabs.
  - Pure `collectVisibleSceneBounds` / `fitCameraToBounds` / `fitCameraToScene` in `packages/features/view-cube/src/cube/fit.ts` frame the world AABB of all visible solid meshes plus visible sketch geometry (points and circle bounds) projected onto the active camera's right/up axes (`0.72` fill of the smaller viewport side, `20 mm` minimum span), adjusting Persp camera distance (`halfD + (reqHalf * zoom) / (0.72 * tan(fov/2))` for 50° vertical FOV and aspect ratio) and keeping empty scenes on the `20 mm` fallback at the active plane origin. Desktop canvas right-click `Fit all` passes `solids` through `buildRailAndMenuCallbacks` for parity with the fan `Fit` button.

- **Desktop hidden number pad guesses (2026-12-01):**
  - Desktop vs touch/pen is determined from `AppRuntime.getLastInputDevice()` (default `'mouse'`), updated by `attachCanvasInput` (`mouse` / `touch` / `pen` on canvas) and `AppShell` `onPointerDownCapture` (promoting `'touch'` / `'pen'` only, so UI clicks in touch/pen E2E drivers never overwrite touch/pen with `'mouse'`, and no device APIs live outside `packages/input` and `packages/ui/src/shell`).
  - `FieldKeypadButton` (`28 × 28 px`, `.dlg-keypad`, `data-testid="field-keypad-toggle"`, `aria-label` + `data-tooltip="Show number pad"`, no shortcut) sits at the right end of the active editing row (`DialogEditingField` and `SnapMenu`'s active grid-size control) and renders only when `lastInputDevice === 'mouse'`.
  - `useNumberPadControls` separates `padState` (active field editing) from `padVisible` and a per-dialog `padPinnedRef` (reset when `dialogScopeKey`, `clearPad`, or `flushPad` runs), so once opened on desktop the pad stays visible for the rest of that dialog across `Tab`/`Next` and field switches.
  - On desktop while `padVisible` is true, `Esc` runs `hidePadOnly()` (hides the pad and restores focus to the `<input>` without leaving the field); when `padVisible` is false and `padOpen` is true, `Esc` runs `cancelPad()` (restores `NumberPadState.initialValue` if edited and exits the field without closing the dialog).
  - `handleDialogFieldKeyDown` skips `Ctrl`/`Meta`/`Alt` chords; focused non-editing numeric buttons in `DialogNumericRow` start field editing immediately when a digit/operator key is pressed.
- **Desktop dialog Enter and Tab guesses (2026-12-01):**
  - Desktop dialog keyboard rules reuse `showKeypadButton` (`lastInputDevice === 'mouse'`) in `DialogControls`, `ToolPopup`, and `ExtrudePanel` (`SnapMenu` keeps commit-only `Enter` since it has no OK/Cancel pair), leaving touch and pen unchanged.
  - `handleDialogFieldKeyDown` commits and applies on desktop `Enter` when `OK` is enabled (`!applyDisabled`) and commits only when disabled; `handleDialogClosedFieldKeyDown` applies on desktop `Enter` on a focused closed field button; `handleDialogContainerKeyDown` stops native event propagation on focused buttons/inputs so `NumberPad` and window `session.apply` never double-fire.
  - `useDialogAutoFocus` stores `trapFocus` (`isDesktop && !padVisible`) in a ref so toggling `padVisible` never triggers effect cleanup focus theft, and `stepTrappedTabFocus` skips `<input data-dialog-field-key>` so `handleDialogFieldKeyDown` owns editing-field `Tab`/`Shift+Tab` (while `FieldKeypadButton` uses `tabIndex={-1}` and `DialogNumericRow` restores focus to its button when an editing `<input>` unmounts onto `document.body`).
  - `useNumberPadControls` (`padStateRef`, skipping untouched `replaceOnFirstDigit` buffers in `commitPadBuffer`) and `useExtrudeSession` (`draftRef` + `.catch(() => undefined)` on superseded `rebuild.preview`) keep synchronous `onPadDone(); onApply();` atomic in a single tick without stale closures or unhandled preview rejections.
- **Desktop view keys guesses (2026-12-01):**
  - `DEFAULT_KEYMAP` (`packages/input/src/keymap/keymap.ts`) binds `=` and `+` (`ctrlOrMeta: false, alt: false`, any `shift`) to `'view.zoomIn'` and `f` and `Home` (no modifiers) to `'view.fitAll'`, keeping `Ctrl`/`Cmd` + `=`/`-` unbound so Chrome keeps browser page zoom, and keeping all view keys suppressed when typing in editable fields (`isEditableTarget`) or while `NumberPad` is open (`padOpen`).
  - `useSketchNumberPad` (`handleViewKeyboardAction`) routes `'view.zoomIn'` to `applyClusterZoom(runtime, false)` (same `1.15×` step around canvas centre as `view.zoomOut`) and `'view.fitAll'` to `applyFitAll(runtime, solids)` across Sketch, 3D view, and Part modes.
  - `ViewCubeFan` (`view-cube-fit`) displays `'Fit all (F)'` for `aria-label`, `data-tooltip`, and status-pill hints, and `CanvasContextMenu` (`canvas-ctx-fit-all`) shows `'F'` alongside the `'Fit all'` label.

- **Main UI v2 shell rebuild step 4 guesses (2026-11-30):**
  - Linux-owned v2 screenshot comparisons (`expectV2Screenshot` in `app\e2e\drivers\screenshot.ts`, `snapshotPathTemplate` in `app\playwright.config.ts`) run `toHaveScreenshot` only when `process.platform === 'linux'`, masking `world-view-canvas` and `<canvas>` with `animations: 'disabled'` and `maxDiffPixelRatio: 0.01`, so local non-Linux runs skip only the pixel compare without committing Windows baselines, and CI uploads `app/test-results` + `app/playwright-report` on failure.

- **Overlay projection guesses (2026-12-01):**
  - `createOverlayProjector` (`app/packages/app/src/overlayProjector.ts`) wraps `projectSketchToCanvas` for all sketch overlays (`sketchOverlayBuilders.ts`, `sketchDimOverlayBuilders.ts`, `sketchViewModel.ts`), keeping the Top · Ortho XY fast path pixel-identical to `sketchToScreen`.
  - Tags are projected (not hidden) in the off-axis 3D view while a sketch is open; glyphs, profile tags, open-end rings/tags, and the selected-node pill hide when no sketch is open even if `Show sketch dimensions` is on; off-axis open-end and snap rings render in `OffAxisSketchOverlay` (`packages/ui/src/overlays/OffAxisSketchOverlay.tsx`).
  - Anchors behind the camera (`depth <= 0.1 mm`, matching Three.js `camera.near`) or outside the viewport are hidden rather than clamped; constraint glyphs keep their screen size and 44 px touch target in 3D.
  - Test-mode-only harness anchor ground truth lives in `app/packages/app/src/testHarnessOverlays.ts` (mounted only in `TestHarnessBridge` for dev/test builds) and computes independent `projectSketchToCanvas` anchors + `viewport` for E2E checks.

- **Profile holes guesses (2026-12-01):**
  - Inner loops are always holes using even-odd nesting depth (depth 0 outer, 1 hole, 2 island; no region picking).
  - Overlapping or boundary-touching loops stay separate outer loops fused together, not XORed or cut as holes.
  - A thickened open wall inside a closed profile is not a hole.
  - Cut with a holed profile removes only the ring (leaving the inner hole material intact).
  - Profile fills render with SVG `fill-rule="evenodd"` so holes stay unfilled at rest and on hover; hovering inside a hole does not highlight the outer profile.

- **True arcs and circles guesses (2026-12-01):**
  - Thickened open walls keep the sampled polygonal outline (`thickenOpenPolylineMm`) rather than analytic offset arcs.
  - Display tessellation keeps the existing `standard` quality (`0.15 mm` linear deflection).
  - Only Center + diameter circles and 3-point arcs are covered by `profileSegments.ts` and the kernel segment protocol.
  - Full circles use `replicad`'s `drawSingleCircle` (single `Geom2d_Circle`, giving 3 faces for a cylinder and 7 faces for a holed rectangle) rather than `drawCircle` (which emits two half-arcs and gives 4 / 8 faces), and holes use `Drawing.cut` with `pointsMm` retained as the fallback.
  - Test numbers and tolerances updated for true analytic curves:
    - `detectLoops.test.ts` & `rebuildController.test.ts` single-hole 30 × 20 + Ø10 mm net area: `~522.35 mm²` (1 decimal) → `~521.46 mm²` (`600 - π × 25`, 2 decimals), `rebuildController` volume `~5223.5 mm³` → `~5214.6 mm³` and `faceCount` `6` → `7`.
    - `occtWorkerKernel.test.ts` real OCCT WASM 30 × 20 + Ø10 mm hole (10 mm deep): 24-gon area (~`5223.3 mm³`, `30` faces) → true circle (`~5214.60 mm³`, `7` faces, within `0.1%`), plus true Ø10 cylinder (`~785.40 mm³`, `3` faces, within `0.1%`) and true 3-point arc D-profile (`~6283.19 mm³`, `4` faces, within `0.1%`).
    - `final-extrude-shapes.spec.ts`: volume tolerance tightened `±2%` → `±0.1%`; Shape 2 cylinder adds `faceCount === 3`; Shape 4 D-profile adds `faceCount === 4`.
    - `sketch-to-solid.spec.ts`: volume tolerance tightened `±0.5%` (min 1 mm³) → `±0.1%` (min 0.5 mm³); holed 30 × 20 + Ø10 mm volume `5223.3 mm³` → `~5214.60 mm³` and adds `faceCount === 7`.

- **Solver-driven node drags guesses (2026-12-01):**
  - `SketchSolveInput.dragTarget` pushes temporary (`temporary: true`) `coordinate_x` and `coordinate_y` primitives in `planegcsMapper.ts` (never added to `constraintRefs`), and `FakeSolver` mirrors drag solving via iterative constraint relaxation in `fakeDragSolver.ts`.
  - Blocked-move detection (`dragBlockers.ts`) compares `distanceMm(reachedMm, targetMm) > DRAG_REACH_TOL_MM` (`0.01 mm`) and collects a greedy minimal blocking set up to `MAX_BLOCKER_RESOLVES = 20` re-solves (prioritizing locked driving dimensions over constraints).
  - `features/close-gap/src/merge/solvedDrag.ts` solves once per `requestAnimationFrame` (`createDragFrameThrottler`, synchronous fallback in Node tests), enforces blocked-move priority over Option A open-end merges, and exposes blocked state on `app-canvas` (`data-drag-blocked`, `data-drag-blockers`) and `test-harness-state` (`idleDrag`, including `pendingBlockedFix`).
- **Blocked-move auto-fix prompt guesses (2026-12-01):**
  - `BlockedMovePrompt` (`packages/ui/src/popups/BlockedMovePrompt.tsx`) shows on lift (not mid-drag) with no timeout, positioned above bottom tabs and clear of the `x = 376` fold crease (`left: var(--popup-left)` on inner screen; centered `316 px` card on desktop `>= 1000 px`), with `44 px` `Not now` and `✓ Apply fix` targets and no heading.
  - `buildBlockedMoveFixCommands` (`features/close-gap/src/merge/blockedFix.ts`) applies Q6.1 to `blockerIds[0]` (sets a blocking dimension to `reference: true, locked: false`, or deletes a blocking constraint), re-solves to `targetMm`, and `executePendingBlockedFix` rolls back any partial lift move before dispatching so fix + move land as one undo step; with multiple blockers, `StatusPill` appends `(+N more)`.
  - `Enter` triggers `Apply fix` and `Esc` / phone `Back` (`resolveBackAction` / `resolveEscapeAction` `'close-blocked-move-prompt'`) triggers `Not now`; hover events preserve `pendingBlockedFix` while taps, drags, menus, and tool activations dismiss it.
  - Desktop shortcut badges: `buildBlockedMovePromptProps` passes `showShortcutBadges: rt.lastInputDevice === 'mouse'`; `BlockedMovePrompt` renders `11 px` inline `<kbd>` badges (`Esc` / `Enter`, `aria-hidden="true"`) on desktop only (with `white-space: nowrap` buttons in the `316 px` desktop card), keeps `aria-keyshortcuts="Escape"` / `"Enter"` on all devices, and drops `data-tooltip` from both prompt buttons so focus/hover tooltips never cover the prompt text.
- **Move command layer guesses (2026-12-01):**
  - **Guess: move command layer / gizmo split:** `packages/features/move` owns the shared command layer and exports `applyMoveDelta(selection, delta, env)`; `env` is `{ store, solver, nextId }` and the app binds it (`useMoveSession`). The gizmo job owns only the 3D handles, hover, drag, snapping and its own numeric entry, and calls `applyMoveDelta(selection, delta)`; its placeholder solid-only adapter is replaced by this module when the branches merge. `MoveSelection = { solids, sketches, planes, entities: { sketchId, entityIds } | null }` where `solids` are shape feature ids (what the canvas and the Features list select), and `delta` is a world vector (entity moves read only its sketch-plane X / Y). The result is `{ ok, featureIds, label }` or a refusal (`empty`, `locked`, `blocked`, `missing`, `rejected`) with the blocker ids of a blocked entity move.
  - **Guess:** a move is a `MoveFeature` row on the Component timeline (`kind: 'move'`, `targetKind` `solid | sketch | plane | entity`, `targetIds`, `deltaMm`, `sketchId` for entities, entity deltas in sketch-plane X / Y). `applyMoveDelta` dispatches the per-type document edits and one row per moved kind as one `dispatchBatch`, so it is one undo step. Rows are named `Move N · <what moved>`. A `MoveFeature` is part of the `Feature` union; kernel code narrows to `GeometryFeature` (`extrude | cut`). Move rows alone never start the kernel (the auto-rebuild counts geometry features only).
  - **Guess:** solid moves are replayed by the kernel in timeline order (`rebuild/helpers.ts` `movedShapeIndexes`; FakeKernel shifts the bounding box, the OCCT worker calls `Shape3D.translate` and caches the result per upstream handle), so suppress, rollback and reorder work on them; the moved shape keeps its feature id so later cuts and moves still find it. Rows for sketches, planes and entities are records: the geometry is changed by the same command, so suppress or rollback on such a row does not undo it (Undo does). Imported mesh bodies (not on the timeline) cannot be moved yet.
  - **Guess:** a whole sketch moves by offsetting its plane. A sketch on a base plane, or on a plane other sketches use, gets its own hidden plane node `<Sketch> plane` (`source: offset`, true origin in `originMm`) and `setSketchPlaneCommand`; a sketch that owns a non-base plane just translates it. Base planes are locked and refuse to move. `rebuildSignature` now includes plane frames and each sketch's `planeId`, and the 2D canvas fast path (`isDefaultXyFrame`) also requires a zero in-plane origin, so a moved sketch projects through the general plane path.
  - **Guess:** entity moves translate the picked points (lines, arcs and circles bring their points) rigidly. Only relations that tie moved points to points that stay are solved, with the moved points pinned as temporary locked `distance-x` / `distance-y` dimensions at their targets (no `SketchSolver` change); relations among moved points are translation-invariant and left out. A `fix` or a typed X / Y position on a moved point blocks the move at once; otherwise the solver must reach every target within `DRAG_REACH_TOL_MM`, else the move is blocked and the first single relation whose removal would let it through is named. The pill uses the existing `describeBlockedMove` wording; the `Apply fix` prompt is not offered for Move yet.
  - **Guess:** selection sources feed one `readMoveSelection`: in an open sketch the entities picked with a tap (`Shift`+tap adds or removes, empty tap clears) or the whole sketch when none are picked; otherwise selected solids (canvas, box, Multi), the Outliner row (body, sketch or plane) and the Features row (a new Extrude is selected there, so `G` right after Extrude moves it). Box select of sketch entities is not built.
  - **Guess:** `G` is `tool.move` in `DEFAULT_KEYMAP` and the command catalog; the right-rail `Move` enables with tooltip `Move (G)`; opening Move closes side menus and the number pad. The `MovePanel` card (`dlg-card pop move-panel`) has X / Y / Z (Z greyed inside a sketch), `OK` / `Cancel`, goes through the shared NumberPad controls (keyboard on desktop, pad on touch and pen) and has no Snap row or live preview until the gizmo lands.
- **Plugin refactor guesses (2026-12-04, to confirm):** idle preload delays (panels ~1.2 s, Move ~1.5 s, kernel client ~2 s, 3D view ~2.5 s after launch) are guesses; a panel opened before its chunk arrives shows nothing until it loads (normally well under a frame from the precache); the 3D view canvas stays mounted after the first open; the kernel worker spawned at launch until 2026-12-04 (slice 5 had moved it to the first Extrude by mistake and it was restored the same night; it now starts on first use on purpose, see the next item); the pure re-export barrels of `@3da/io`, `@3da/ui`, `@3da/render`, `@3da/kernel`, `@3da/sketch` and two feature packages are marked side-effect free in `vite.config.ts` so lazy-only exports split out (a module that needs a side effect must not be re-exported only through these barrels). Slice 6: an `Apply` pressed before the sketch tools chunk arrives commits nothing (the pending session has no geometry yet); the window is guessed to be a few milliseconds after launch, so it is accepted. Decided 2026-12-04 (owner): the kernel worker starts only on the first Part-mode entry or first kernel use (next item).
- **Deferred kernel start guesses (2026-12-04, to confirm):** entering Part mode starts both the worker and the OCCT WASM load (not just the worker), so the first Extrude usually finds the engine ready; any kernel call (Extrude, rebuild, import or export) also starts it. While it starts, the status pill says `Starting 3D engine…` and the Extrude card shows a `Starting 3D engine…` row with OK disabled. A start failure shows plain words with a `Retry` button in the pill and the Extrude card: `3D engine is taking too long to start` after the 120 s timeout, otherwise `3D engine couldn't start`; the technical error goes to the console only. Wording follows desktop conventions (short sentence, no codes, one action) and is listed in `design/DESIGN.md` §15 Open questions. The #60 retry (a failed start can be retried) and #62 WASM re-download stay. Measured on a local production preview (no network throttling): worker spawn 36 to 60 ms after Part entry; Part entry to ready 0.43 to 0.81 s; Extrude open to ready 0.09 to 0.44 s. On a real first visit the 23 MB WASM download is added; later visits load it from the precache.
- **Step 7 guesses:**
- CI enforces the §16 gzipped JS cap (no WASM, no source maps). Phase 0 kernel gates stay the first performance bar and are not re-measured in this step. Other §16 figures stay guesses until measured.
- `About` in `Settings` (`SettingsMenu`) summarizes MIT / LGPL modules and points at `licenses/NOTICE.md`. LGPL WASM stays a separate Vite asset and can be replaced by upgrading the npm package or swapping the `.wasm` file.

## 19. Performance architecture and plan (2026-12-02)

Written from a review of `main` at `5704000` (production build, source maps, a synthetic CPU micro-benchmark, and the vendor documentation linked in 19.8). No live frame-time number for the app exists yet; the harness (step 1) produces the first. Numbers for budgets live only in section 16.

### 19.1 Verdict

Good foundation for editing; **not good enough yet for animation, simulation or CAM**. Nothing found is a dead end: every change below is incremental and fits the current layers. The costly mistake would be building face highlight, push/pull drags and playback on today's render path.

**Good now:** the OCCT kernel runs in a Web Worker behind a coarse serializable adapter (lanes, progress, keep-last-good, transferred typed-array meshes); undo is immer patches; camera and pointer state are outside the undoable document; the renderer draws only when something changes; storage is OPFS plus IndexedDB; the isolation headers are deployed and the phone spike measured `crossOriginIsolated: true`.

**Bottlenecks (code as of `5704000`):**

1. **Whole-scene rebuild per tick.** `WorldViewCanvas` (`render/src/scene/WorldViewCanvas.tsx`, effect on `[props]`) disposes and recreates every geometry, material and light on each React render. `animateCameraTo` writes the store camera each animation frame (`app/src/cameraAnimation.ts`), and `useSyncExternalStore` subscribers re-render the app tree, so orbit, view snaps and any playback rebuild the scene each frame. Per rebuild it un-indexes triangles into position and colour arrays and runs three's `EdgesGeometry` (`render/src/scene/worldSolids.ts`, `worldLook.ts`). Indicative CPU cost on a shared 8-core VM in Node, synthetic sphere, best of three: 10k triangles about 11 ms plus 94 ms for edges; 50k about 15 ms plus 136 ms; 249k about 25 ms plus 846 ms (a phone will be slower).
2. **No mesh cache and no per-body versions.** After each committed rebuild all shapes are tessellated again, one worker round trip per shape (`app/src/model/rebuildController.ts`); the kernel already returns true B-rep edges (`kernel/src/occt-worker/solidIo.ts`) that the renderer ignores.
3. **Triangle soup, 108 B per triangle** in render buffers (positions, colours, normals; `worldSolids.ts`): about 54 MB at the 500k warn level and about 216 MB at the 2M hard cap, beside a worker near 100 MiB.
4. **Highlighting by repainting vertex colours**, per hover change.
5. **Picking is brute force** in JS on the main thread: every triangle of every solid (`render/src/scene/worldPick.ts`); box select projects vertices.
6. **One OCCT worker serialises everything**; cancel is only checked before and after an operation (`kernel/src/occt-worker/kernelDispatch.ts`), so a running WASM call cannot be interrupted. Hard cancel is `terminate()` plus re-init (spike: cold 1.3 s, warm 259 ms).
7. **The sketch solver runs on the main thread** (`app/src/runtimeSolver.ts`).
8. **No code splitting at all**, and the old budget summed every chunk including the kernel worker (the split in 19.3 step 2 is now built; the first lazy feature chunk, SVG import/export, landed 2026-12-04).
9. **Nothing in CI measures frame, pick or rebuild time**, and nothing asserts `crossOriginIsolated` after an offline reload.
10. **The document has no time or pose concept**; Move is a kernel-replayed timeline feature.

**Bundle composition (measured gzip, `5704000`):** `main` 275,551 B (three.js is the largest part, plus app code, UI, io, fflate); `src` 106,773 B (react-dom, sketch, planegcs glue, core, immer); kernel `worker` 126,912 B (replicad and OCCT glue); about 2.6 KB of helpers; total 511,816 B. WASM: OCCT 22.9 MB raw, 7.26 MB gzipped; planegcs 484 KB raw, 174 KB gzipped.

### 19.2 Architecture rules (the short form is `AGENTS.md` §4a)

- **Retained-mode renderer:** build the Three scene once; keep a map from body id to mesh, edges and version; update only what changed (add or remove on a version change, set the matrix for moves, update a selection attribute). Camera changes call the camera sync and `render()` directly: no React render, no disposal.
- **Kernel edges** for silhouette lines instead of `EdgesGeometry`. **Indexed geometry with a per-vertex face id**; highlight by attribute or uniform lookup, not repainted colours.
- **Dirty-flag rendering:** `invalidate()` schedules one frame; a continuous loop runs only during playback or simulation.
- **Display scene separate from kernel truth:** per body, a typed-array mesh, a mat4 transform and visibility. Animation and kinematics write only transforms (no kernel call, no document edit, no undo entry). The kernel is called to commit or to check interference. The time cursor is view state like the camera: scrubbing creates no undo entries and no autosave writes.
- **Picking** uses a BVH (built off the main thread or lazily), with the brute-force code kept as the test oracle.
- **Per-body mesh versions** from the kernel (handle id plus hash) and **batched tessellation** (one request, many meshes).
- **Many parts:** instancing for repeated parts, `BatchedMesh` for many geometries sharing a material, and `preview`-quality meshes while orbiting or playing a heavy scene (swap to `standard` when idle). A cited desktop measurement: 10,000 separate meshes about 26 ms per frame, instanced about 2 ms, batched about 3 to 5 ms (RTX 4060 laptop, Chrome, three r180); no phone number was verified.
- **Typed-array scene data**, never arrays of `Vec3` objects, and no per-point geometry objects.
- **Heavy compute in workers**; the OCCT worker keeps B-rep work. CAM and simulation get their own compute worker without OCCT (about 100 MiB each from the spike, so a second OCCT instance is a non-goal), fed meshes by transfer, returning typed arrays (toolpath polylines, G-code text, heightfields).
- **Job manager:** `submit(job, inputHash)` returns progress, cancel and a cached result; shared by import and export, CAM and simulation. Cancel for JS or WASM loops that poll uses an `Atomics` flag in a `SharedArrayBuffer`; a single running OCCT call is stopped only by `terminate()` and warm re-init.
- **Not recommended:** WASM threads for OCCT, a second OCCT instance for CAM, replacing the kernel, rewriting React (the problem is the scene rebuild and data flow), WebGPU-only features.

### 19.3 Order and effort

Rough effort in project-agent sessions (S 1, M 2 to 4, L 5 or more). The owner set this order on 2026-12-02.

| # | Step | Effort | Note |
| --- | --- | --- | --- |
| 1 | Perf harness in CI: frame-time probe, pick-time and scene-rebuild fixtures at 10k, 100k and 500k triangles; numbers recorded, no ratchet yet (built 2026-12-02, 19.9) | S–M | Proves everything after it |
| 2 | Budget split in `tools/check-budgets.ts`: initial-load JS (512,000 B) and total precached JS (900,000 B, owner-approved 2026-12-03); WASM budgets (built 2026-12-02) | S | Lets lazy chunks count correctly |
| 3 | Plugin refactor emitting one lazy chunk per feature module (in progress: slice 1 SVG import/export, slice 2 file transfer, slice 3 three.js 3D view, slice 4 open-only panels and slice 5 Move apply, outliner tree and kernel client built 2026-12-04) | M | The only way to create bundle headroom |
| 4 | Retained renderer: kernel edges, indexed geometry, dirty-flag loop | M–L | Before node, edge and face editing, which adds drag preview and per-face highlight |
| 5 | BVH picking, per-body mesh versions, batched tessellation | M | Picking in C++ WASM or JS is open (§18 item 24) |
| 6 | Node, edge and face editing | L | `AGENTS.md` §2 step 4 |
| 7 | Job manager and compute-worker contract | M | Infrastructure only |
| 8 | Display-scene and time-cursor model | M | After the motion design folder is approved |
| later | Sketch solver in its own worker; instancing and `BatchedMesh`; LOD by quality tier; GPU heightfield material-removal simulation; render in an `OffscreenCanvas` worker; `WebGPURenderer` option | S–L each | When the harness shows the need; keep the render API as commands plus typed arrays so a render worker stays possible |

**Plugin refactor progress (step 3, 2026-12-04).** Six behavior-preserving slices landed, each with its own cached loader (`import()` once, retry after a failure) and an idle preload so first use is normally instant; every lazy chunk is in the service-worker precache.

| Slice | Lazy chunk | Loads on | Initial-load JS after |
| --- | --- | --- | --- |
| 1 | `svgFeature`: SVG parser, exporter, dialogs, drop overlay | Import or export SVG, `.svg` dragged over the canvas | 502,215 B |
| 2 | `fileTransferFeature`: `.3da` open, export and share, STL, 3MF, STEP, `fflate` | File open, import or export | 491,424 B |
| 3 | `worldViewFeature`: three.js, `packages/render` scene, picking and gizmo | Idle (~2.5 s), 3D view, Part mode, Move | 353,500 B |
| 4 | `lazyPanelsFeature`: panels, menus and dialogs that render only while open | Idle (~1.2 s), first open | 341,602 B |
| 5 | `moveFeature`, `modelEngineFeature`, plus outliner tree and gizmo math in the chunks above | Move start or gizmo, kernel start or Part mode, idle | 331,201 B |
| 6 | `sketchToolsFeature`: Node, Line, Rectangle, Circle and Arc sessions (ids, labels, rail entries and params stay eager in `features/sketch/src/manifest.ts`) | First idle moment after launch, or the first tool start | 324,877 B |
| — | Kernel worker start on first use (owner-approved 2026-12-04; not a chunk: `worker-*.js` stops counting toward initial load) | First Part-mode entry or kernel use | 198,292 B |

What is left in the entry graph is what must run synchronously or at first paint: React, the shell, rails and status pill, the SVG sketch canvas and overlays, the view cube, the sketch tool manifest, dimensions and constrain tools, close-gap, the solver (`planegcs`), storage and autosave, and the eager halves of Move and Extrude. The kernel worker script (about 127 KB gzipped) was the largest single item; it stopped counting on 2026-12-04, when it moved to the first Part-mode entry or kernel use. Slice 6 keeps the first click synchronous once the chunk is in (normally within a frame of launch, from the precache); a tool started before that gets a pending session that queues input and parameter edits and replays them when the chunk arrives (`app/src/sketch/lazySketchTools.ts`, `ToolSession.subscribe` lets the tool manager refresh), and never starts late after a tool switch or Cancel. Remaining candidates (none started): the sketch solver in its own worker (§19.3 "later"; plan below, needs harness numbers first).

**Sketch solver in its own worker: plan (guess, 2026-12-04, not started).** Today `planegcs` (82 KB gzipped JS plus 174 KB WASM) runs on the main thread and every caller is synchronous: `ToolSolverFacade.solveSketch` and `solveInput` (tool previews), the rAF-throttled idle drag (`close-gap/src/merge/solvedDrag.ts`), the Dimension and Constrain tools, entity Move (`features/move/src/entityMove.ts`) and `runtimeSolver.ts` after each command. Moving it needs, in order:

1. A frame-time and solve-time probe in the perf harness first (§19.3 "later": only when the harness shows the need); without numbers the worker may add latency (one `postMessage` round trip per solve) instead of removing jank.
2. An async solver interface beside the sync one (`solveAsync` returning a promise with a request id; stale results dropped by id), and a main-thread fallback kept as the test oracle.
3. Callers moved one at a time: committed-document solves first (they can land a frame later), then tool previews (show the last good preview until the reply), then the idle drag last (it needs latest-wins coalescing per frame and must keep the blocked-move check exact).
4. The worker script would count toward initial-load JS if it starts at launch, so the 82 KB does not disappear from the budget unless the solver starts on first sketch use, which is a startup-timing change for the owner, as the kernel worker's move to first use was (owner-approved 2026-12-04).

Guess: worth doing only if the harness shows drag solves taking a real share of the 16.7 ms frame on the reference phones (threshold to set with the owner); until then the solver stays on the main thread.

### 19.4 Languages and heavy compute (owner, 2026-12-02)

- **TypeScript** for the app, UI and rendering. **C++ compiled to WASM** for heavy compute (CAM, material-removal simulation, solver, picking), reusing existing C++ libraries rather than writing new kernels. **Never hand-written assembly** (WASM SIMD covers vector work). **Rust only if the owner asks later.**
- Existing: OpenCascade (LGPL-2.1) and planegcs (LGPL) are already separate, swappable WASM files (§10). Each new module follows the same rule: its own file, version and licence pointers, replaceable.
- Candidate libraries for CAM, checked online (not built or measured here): OpenCAMLib (LGPL-2.1; its README documents an npm package that works in Node.js and the browser through emscripten and WASM), Manifold (Apache-2.0; mesh booleans, WASM API), Clipper2 or a WASM Clipper port (2D offsets and pockets). Sizes, API fit and phone performance are unverified; each library needs a decision before it is added (§18 item 25).
- **Material-removal simulation:** 3-axis can be a GPU heightfield on WebGL2 (render-to-texture), which also works inside an `OffscreenCanvas` worker. Multi-axis or true boolean stock removal is much heavier and is postponed. WebGPU compute cannot be a dependency: Chrome ships WebGPU on Android 12 or later with ARM and Qualcomm GPUs (Chrome 121) and Imagination GPUs on Android 16 or later (Chrome 139), Samsung Xclipse GPUs were still listed as to be decided, three's `WebGPURenderer` falls back to WebGL2 for plain rendering but compute is not available on that fallback, and the inner-screen device's GPU was not verified.

### 19.5 Offline and cross-origin isolation

- The kernel, solver and every CAM module are precached at install (§16). Precache is all-or-nothing and versioned by hashed file names.
- `SharedArrayBuffer` needs cross-origin isolation (Chrome Android since 88, desktop since 92). The headers are set in `vercel.json` and in the Vite dev and preview servers, and CSP is `self`-only, so `require-corp` has nothing cross-origin to break.
- **Tested (step 1, 2026-12-02):** the offline journey asserts `crossOriginIsolated === true` after an offline reload with the service worker in control (headless desktop Chromium; it passes). The installed phone PWA is not verified.

### 19.6 Persistence and history

Immer patches, 10 snapshots and OPFS plus IndexedDB stay. Animation keyframes and CAM operations are small document data and go in the timeline and history. Playback state, simulation results, toolpath previews and G-code text are derived data, cached by input hash, never part of undo and never written by autosave while they run. The optional mesh cache in the `.3da` file is the place for a derived-data cache if one is needed.

### 19.7 Not verified

No GPU or phone run of the app (the harness numbers in 19.9 use software WebGL on a Linux VM); whether an installed phone PWA keeps cross-origin isolation when the service worker serves the shell offline (headless desktop Chromium does); the inner-screen GPU and therefore WebGPU support; phone-class numbers for instancing and edge computation; size and API fit of the CAM libraries; effort figures are judgement.

### 19.8 Sources (checked 2026-12-02)

- Cross-origin isolation and `SharedArrayBuffer`: https://web.dev/articles/coop-coep and https://developer.chrome.com/blog/enabling-shared-array-buffer
- WebGPU: https://developer.chrome.com/blog/new-in-webgpu-121 , https://github.com/gpuweb/gpuweb/wiki/implementation-status and https://caniuse.com/webgpu
- `OffscreenCanvas`: https://developer.mozilla.org/en-US/docs/Web/API/OffscreenCanvas and https://caniuse.com/offscreencanvas
- three.js `WebGPURenderer`: https://threejs.org/manual/pages/webgpurenderer ; `BatchedMesh`: https://threejs.org/docs/pages/BatchedMesh.html ; instancing versus batching measurement: https://3d-asset.com/guides/instancedmesh-vs-merged-geometry-vs-batchedmesh/ ; BVH picking: https://github.com/gkjohnson/three-mesh-bvh/
- OpenCAMLib: https://github.com/aewallin/opencamlib ; Manifold: https://manifoldcad.org/docs/jsapi/documents/Using_Manifold.html ; Clipper WASM port: https://github.com/xaviergonz/js-angusj-clipper/

### 19.9 First recorded harness numbers (2026-12-02)

Headless Chromium with software WebGL and Node 24 on a shared 8-core Linux VM, so these are for trend and comparison only; a real GPU and a phone will differ. Recorded by `npm run perf:fixtures` and `npm run perf:frame`; nothing is enforced.

| Triangles | Scene rebuild, CPU only | Pick (centre, face filter) | Box select | Orbit frame, median / p95 (software WebGL) |
| --- | --- | --- | --- | --- |
| 10k | 35 ms | 0.7 ms | 0.2 ms | 150 ms / 183 ms |
| 100k | 344 ms | 4.0 ms | 0.6 ms | 383 ms / 433 ms |
| 500k | 2,097 ms | 20 ms | 3.6 ms | 1,850 ms / 2,033 ms |

Reading: the scene rebuild dominates (it runs on every camera tick), which confirms bottleneck 1. Brute-force picking is cheaper than first estimated (roughly 8 ms at 200k triangles by interpolation, under one frame) but still above the 4 ms guess at 200k and grows linearly. The frame numbers include software rasterization, so only their growth with triangle count and the long-task counts (about one per pointer move) matter now.

