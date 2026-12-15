# 3D Anywhere architecture review and fix plan (2026-12-14)

Reviewed commit: `c56692f` on main (2026-12-14, "harden C36 solver worker and enable solverWorker by default").
Status update: `P1-A` (`frameScheduler`), `P1-B` (`adaptiveDpr`), `P1-C` (`bvhWorker`), `P1-D` (`crashContainment`), `P1-E` (start-up bundle trim, **`457,819 B`** initial-load gzip JS + `bundle-report.ts` CI treemap), `P1-F` (`memoryFlagGuards`), `P2-A` (`kernelSupervisor`), `P2-B` (GPU context loss handling, repeat-loss `1x`/AA-off fallback, hidden-view WebGL release), `P2-C` (worker geometry prep), `P2-D` (deterministic desktop + inner-screen viewport visual snapshot tests, report-only CI), `P2-E` (flag retirement: `38 -> 8` flags, dead branches removed, expiry dates in `FEATURE_FLAG_METADATA`), `P2-F` (single stock OCCT engine parity & `80%` storage quota warning), `P2-G` (3D canvas `role="img"` + live `aria-label`, visually-hidden `aria-live` announcer, Outliner `role="tree"` keyboard path), `P3-B` (`featureHostApi: true`), and `P3-C` (`renderBackend: true`) are built; `P3-A` (`imperativeCameraOverlays: false`) is built behind flag (`2026-12-15`).
Method: read-only shallow clone, code reading with grep and file reads, local production build (`vite build`, 11 s including `npm ci`), budget script, source-map breakdown of the entry chunk, and the recorded perf numbers in [`docs/reference/perf/README.md`](../perf/README.md).

## 1. Executive summary

**Overall:** the foundations are strong. Enforced package boundaries, a retained (kept-between-frames) renderer with dirty flags, BVH picking (a tree that makes clicking on big meshes fast), seven workers, OPFS storage with atomic writes, strict TypeScript, and perf budgets already exist. The problems are in the **hot paths** (the code that runs on every pointer move or every rebuild) and in **crash containment**.

**Top 5 issues**

1. **Camera moves go through React.** Every orbit or pan event writes the camera to the store, which re-renders the React view tree, and the 3D frame is drawn inside a React effect with no once-per-frame cap.
2. **Heavy geometry work on the main thread.** Scene rebuild costs 380 ms at 100k triangles and 2.24 s at 500k; BVH, edge lines and normals are built on the main thread.
3. **Start-up bundle is at its limit.** First-load JavaScript is 508,917 of 512,000 gzipped bytes (99.4 %); the entry chunk is 1.48 MB raw / 431 KB gzipped.
4. **No crash containment.** There is no React error boundary anywhere, the kernel worker is not restarted after a crash, and lost-GPU events have no user message.
5. **Unbounded undo history.** The store is created without an undo cap, so long sessions keep every patch in memory.

**Phase plan at a glance**

| Phase | What                         | Rewrite?                      | Chunks           |
| ----- | ---------------------------- | ----------------------------- | ---------------- |
| 1     | Quick safe wins behind flags | No                            | 6 (P1-A to P1-F) |
| 2     | Hardening                    | No                            | 7 (P2-A to P2-G) |
| 3     | Structural changes           | **Yes, needs the owner's OK** | 3 (P3-A to P3-C) |

## 2. Research: best practices for graphics-heavy web apps (2025-2026)

| Area                      | Best practice                                                                                                                                                                                                                    | Sources                                                                                                                                                                          |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Render loop               | Render on demand: mark the scene dirty and draw at most once per `requestAnimationFrame`; coalesce many input events into one frame. Keep fast updates (camera, drag) out of the UI framework and mutate scene objects directly. | three.js manual "Rendering on demand"; React Three Fiber "Performance pitfalls" (avoid setState in loops and fast events; mutate instead)                                        |
| Frame budget              | 16.7 ms per frame at 60 Hz (8.3 ms at 120 Hz). Split long tasks (>50 ms) and yield with `scheduler.yield()`.                                                                                                                     | web.dev "Optimize long tasks"; Chrome "Use scheduler.yield()"                                                                                                                    |
| State                     | One document model with commands and undo patches; scene graph is a projection of app state, not the source of truth. Cap undo memory.                                                                                           | Chili3D README (core interfaces, app wires, three is a view package); Immer patches docs                                                                                         |
| Workers                   | Kernel, solver, BVH and mesh prep in workers; transfer `ArrayBuffer`s instead of copying; `SharedArrayBuffer` needs COOP/COEP headers. OffscreenCanvas moves drawing off the main thread.                                        | web.dev "OffscreenCanvas"; three-mesh-bvh README (GenerateMeshBVHWorker, ParallelMeshBVHWorker with SharedArrayBuffer)                                                           |
| WASM kernels              | Lazy-load the kernel, run it in a worker, `.delete()` every OCCT object; Emscripten heaps only grow, so recycle the worker when memory climbs.                                                                                   | Emscripten settings reference (ALLOW_MEMORY_GROWTH); replicad / opencascade.js docs; Chili3D                                                                                     |
| GPU resources             | Dispose geometry, materials and textures; reuse buffers; instancing for repeated parts; BVH picking; LOD (simpler meshes when far or moving).                                                                                    | MDN WebGL best practices; three-mesh-bvh                                                                                                                                         |
| Mobile and touch          | Cap device pixel ratio, lower resolution while moving (adaptive quality), watch for thermal throttling, use pointer events with capture and coalesced events, handle `webglcontextlost` and restore.                             | MDN WebGL best practices ("lose contexts eagerly", flush); Khronos "HandlingContextLost"; mobile WebGL optimization guide (thermal throttling after minutes on mid-range phones) |
| Robustness                | Isolate failures: error boundaries per area, restart workers, fall back to another backend mid-session. Figma built a dynamic fallback from WebGPU to WebGL "similar to how we already handle WebGL context loss".               | Figma blog "Rendering: powered by WebGPU" (2025-09-18); React docs on error boundaries                                                                                           |
| Offline and storage       | Precache the engine atomically; OPFS for project files (fast, sync handles in workers); request persistent storage; handle quota errors.                                                                                         | web.dev "The origin private file system"; MDN OPFS                                                                                                                               |
| Code structure            | Small modules, enforced boundaries, plugin or mode registry, feature flags with an expiry, visual regression for the canvas, perf budgets in CI.                                                                                 | Chili3D monorepo layout; Playwright snapshot docs; Vite code-splitting discussions                                                                                               |
| Bundle                    | Keep the entry lean: lazy-load modes, exporters and big libraries; fix dynamic imports that are also imported statically.                                                                                                        | Vite docs and discussion #17730                                                                                                                                                  |
| Telemetry without servers | Keep a local error ring buffer and let the user copy a report.                                                                                                                                                                   | General practice; Figma uses fallback rates to blocklist devices (needs telemetry)                                                                                               |
| Accessibility             | Give the canvas an accessible name, mirror key state in DOM (Outliner), announce results with `aria-live`, honour reduced motion.                                                                                                | Chrome "Expose canvas content to browser features"; WICG html-in-canvas notes                                                                                                    |

Diagram check: the Figma post's figures are code-style diagrams of the old bind-then-draw interface versus the explicit `draw(vertexBuffer, framebuffer, ...)` call; the lesson is that an explicit, state-free draw interface fixed bugs in WebGL before any WebGPU work. The Chili3D README diagram shows `web -> builder -> app -> core + wasm` and `three -> core`, the same layering 3D Anywhere already enforces.

Source links:

- https://threejs.org/manual/#en/rendering-on-demand
- https://github.com/pmndrs/react-three-fiber/blob/master/docs/advanced/pitfalls.mdx
- https://www.figma.com/blog/figma-rendering-powered-by-webgpu/
- https://github.com/gkjohnson/three-mesh-bvh
- https://github.com/xiangechen/chili3d
- https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices
- https://www.khronos.org/webgl/wiki/HandlingContextLost
- https://web.dev/articles/offscreen-canvas
- https://web.dev/articles/origin-private-file-system
- https://web.dev/articles/optimize-long-tasks
- https://developer.chrome.com/blog/use-scheduler-yield
- https://react.dev/reference/react/Component#catching-rendering-errors-with-an-error-boundary
- https://emscripten.org/docs/tools_reference/settings_reference.html
- https://github.com/vitejs/vite/discussions/17730
- https://playwright.dev/docs/test-snapshots
- https://developer.chrome.com/docs/modern-web-guidance/guides/visual-design/expose-canvas-content-to-browser-features
- https://www.mysimulator.uk/content/tutorials/mobile-webgl-optimization.html
- https://learn.onshape.com/learn/article/hardware-recommendations

## 3. What the app already does well

- **Boundaries:** `app/eslint.config.js` (lines 175-262) enforces package rules with eslint-plugin-boundaries; features may not import other features, kernel, render or input. `max-lines` 500 and `max-lines-per-function` 80. Only 1 `eslint-disable` in non-test code.
- **Retained renderer:** `app/packages/render/src/scene/WorldViewCanvas.tsx` keeps the scene between frames and only redraws when `plan.redraw` is true (lines 231-245). Dispose discipline in `render/src/scene/disposeObject.ts` and `retainedSolids.ts`.
- **Picking:** BVH per tessellation, cached (`render/src/scene/solidPickIndex.ts` lines 59-70). Pick 0.08-0.15 ms median up to 500k triangles.
- **Workers:** OCCT kernel, planegcs solver (now default), CAM engine, CAM GPU sim (OffscreenCanvas, checks `isContextLost` in `features/cam-mode/src/camGpuHeightfieldSim.ts`), mesh boolean, scan, trace, image decode. Kernel replies transfer buffers (`kernel/src/occt-worker/worker.ts` line 238).
- **Isolation headers:** COOP/COEP/CORP set in `app/vercel.json` and `vite.config.ts`, so SharedArrayBuffer is available.
- **Storage:** OPFS backend + IndexedDB index, atomic writes, persist request and quota events (`io/src/storage/projectStorage.ts`, `persistence.ts`, `opfsBackend.ts`).
- **PWA:** prompt-to-update with save-before-reload (`app/packages/app/src/main.tsx` lines 23-32); atomic engine precache.
- **Quality gates:** strict TS with `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`; 385 unit test files, 146 Playwright specs; build-time budgets (`app/tools/check-budgets.ts`); non-blocking perf ratchet (`.github/workflows/perf-report.yml`).
- **Mode registry:** `app/packages/app/src/modes/registry.ts` with one file pair per mode.
- **Reduced motion:** `ui/src/shell/reducedMotion.ts`; DPR capped at 2 (`render/src/scene/worldLook.ts` lines 79-81).

## 4. Measurements (local build of `c56692f`)

| Item                                 | Value                                                                                                                                        |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Entry chunk `main-*.js`              | 1,476,933 B raw / 425-431 KB gzip, 685 source modules                                                                                        |
| Initial-load gzip JS (budget script) | **508,917 / 512,000 B (99.4 %)**                                                                                                             |
| Total precached gzip JS              | 1,344,006 / 1,450,000 B (92.7 %)                                                                                                             |
| Largest WASM (stock OCCT)            | 22,942,327 B raw (budget 25,165,824)                                                                                                         |
| Service-worker precache              | 121 files, 28.2 MB                                                                                                                           |
| three.js chunk `worldSolids-*.js`    | 562 KB raw / 138 KB gzip (lazy)                                                                                                              |
| Kernel worker JS                     | 502 KB raw / 150 KB gzip                                                                                                                     |
| Entry source mix                     | packages/app ~2.38 MB source, ui 327 KB, sketch 275 KB, core 272 KB, io 175 KB, fflate 88 KB, immer 51 KB                                    |
| Build warnings                       | chunk >500 kB; INEFFECTIVE_DYNAMIC_IMPORT for `packages/app/src/images/projectImagesFeature.ts` (also imported statically by outliner files) |
| index.html preloads                  | `planegcs-*.js` (83 KB gzip) is modulepreloaded on the main thread even though the solver now runs in a worker                               |
| Perf (recorded, SwiftShader)         | frame median 33 / 67 / 217 ms at 10k / 100k / 500k triangles; scene rebuild CPU 33 / 380 / 2,237 ms                                          |
| Code size                            | ~249k lines non-test TS; packages/app 80k lines in 474 files; features 90k lines                                                             |

## 5. Findings ranked by impact

### F1. Camera moves go through React, frames are not capped to one per vsync — HIGH (user-visible perf)

- **Evidence:** `app/packages/app/src/runtimeDispatch.ts` lines 78 and 92 call `store.setCamera` for every pan/orbit gesture event. `app/packages/app/src/model/useModelSubscriptions.ts` line 61 and `app/packages/app/src/sketchControllerHelpers.ts` line 35 read the camera with `useSyncExternalStore`, so each move re-renders the view tree (`useSketchViewChrome.tsx` passes `camera` down to `LazyWorldViewCanvas`). `WorldViewCanvas.tsx` lines 231-245 then calls `renderer.render` inside `useEffect([props])`, so a 120 Hz touch stream can trigger React work and a draw per event, with no `requestAnimationFrame` gate. 127 `useSyncExternalStore` uses in packages/app.
- **Best practice:** fast updates bypass the UI framework and are drawn at most once per frame (R3F pitfalls, three.js on-demand rendering).
- **Fix (phase 1):** a frame scheduler in `render`: `invalidate()` sets a flag and one rAF draws; camera listeners notified at most once per frame. **Fix (phase 3, REWRITE SCOPE):** move the camera and HTML overlays (dimension labels, gizmos) to an imperative projector so React re-renders only on real state changes.

### F2. Heavy geometry prep on the main thread — HIGH (user-visible perf, long tasks)

- **Evidence:** perf README §2.2: scene rebuild CPU 380 ms (100k) and 2,237 ms (500k); frame probe 93 long tasks at 100k. BVH built synchronously on first pick (`solidPickIndex.ts` line 66 `new MeshBVH(...)`); edge lines via `new EdgesGeometry` (`selectionMarksData.ts` line 50, `toolPreviewSolids.ts` line 69); `computeVertexNormals` fallback and seam-vertex splitting (`worldSolids.ts` lines 190-223).
- **Best practice:** build BVH in a worker (`GenerateMeshBVHWorker` / `ParallelMeshBVHWorker`, SAB available here); compute normals and edges where the mesh is made and transfer the buffers; yield during big rebuilds.
- **Fix:** phase 1 BVH worker behind a flag; phase 2 move normals, B-rep edges and seam split into the kernel worker output.

### F3. Start-up bundle at its budget limit — HIGH (load time on phone, blocks new features)

- **Evidence:** budget script output 508,917 / 512,000 B; build warning for chunks >500 kB; ineffective dynamic import of `projectImagesFeature.ts`; fflate (88 KB source, only for 3MF/zip export) in the entry; `planegcs` JS preloaded in `index.html`.
- **Best practice:** lean entry, lazy modes and exporters, a bundle report in CI.
- **Fix (phase 1):** fix the ineffective dynamic import, lazy-load fflate and exporters, stop preloading planegcs when `solverWorker` is on, lazy-load mode workspaces beyond Sketch/Part, add a bundle treemap artifact. Target >=10 % headroom.

### F4. No crash containment — HIGH (crashes)

- **Evidence:** no `getDerivedStateFromError` / `componentDidCatch` / ErrorBoundary in any `.tsx` file; root render in `main.tsx` lines 34-38 has only StrictMode. In React 19 an uncaught render error unmounts the whole root. `kernel/src/api/occtWorkerBridge.ts` lines 98-105 reject all pending calls on worker error; no respawn path found in `kernel/src/api`. `WorldViewCanvas.tsx` lines 209-218 handle `webglcontextrestored` only; no message to the user while the context is lost. `app/src/errors/AppErrorsOverlay.tsx` shows window errors but does not keep a log.
- **Best practice:** error boundaries per area; worker supervisor; context-loss UX; Figma-style dynamic fallback; local error log.
- **Fix:** phase 1 error boundaries + local crash log; phase 2 kernel supervisor and context-loss banner.

### F5. Undo history has no cap — MEDIUM-HIGH (memory on phone)

- **Evidence:** `core/src/store/documentStore.ts` lines 170-173 trim only when `maxUndoDepth` is set; line 480 takes it from options; `app/src/runtime.ts` line 278 calls `createDocumentStore(createInitialSketchDocument())` with no options.
- **Fix (phase 1):** default cap (for example 200 entries) plus a patch-size estimate cap.

### F6. Feature-flag debt and per-call flag parsing — MEDIUM (maintainability, small hot-path cost)

- **Evidence:** `core/src/featureFlags.ts` lines 2-61: 28 flags, 25 default on; 79 `isFeatureEnabled` call sites; lines 90-98 parse `URLSearchParams` and read `localStorage` on every call (used inside render effects, e.g. `WorldViewCanvas.tsx` line 163).
- **Fix:** **Built 2026-12-15 (`P1-F` + `P2-E`):** flags read once at startup into a frozen snapshot (`getFeatureFlagSnapshot()`); 30 settled flags retired (`38 -> 8`), dead `false` branches removed across callers, and every active flag carries `expiresOn` ISO expiry metadata in `FEATURE_FLAG_METADATA`.

### F7. packages/app is becoming the "god package" — MEDIUM (maintainability) — REWRITE SCOPE

- **Evidence:** packages/app 80k lines, 474 files, 34 `use*Session` hooks (CAM, hole, split, extrude, revolve...) live in app because features may not import render or kernel (`eslint.config.js` feature policy). Entry chunk is 2.38 MB of packages/app source.
- **Fix (phase 3):** a feature host API (ports in core for viewport, picking, kernel jobs) so each feature owns its session and is lazy-loaded with its mode.

### F8. No visual regression for the 3D viewport — MEDIUM (quality)

- **Evidence:** no `toHaveScreenshot` or pixel comparison in `app/e2e` (only `e2e/drivers/screenshot.ts`); frame-check covers mockups, not the WebGL output.
- **Fix (phase 2):** deterministic viewport snapshots on fixture scenes (fixed DPR, fixed camera), report-only first.

### F9. No adaptive quality for mobile — MEDIUM (phone perf, heat)

- **Evidence:** `antialias: true` always (`WorldViewCanvas.tsx` line 199), DPR fixed at min(dpr, 2) (`worldLook.ts` line 80); no lower resolution while orbiting; no pause on hidden tab in the render layer (only thumbnail autosave and PWA use `visibilitychange`).
- **Fix (phase 1):** drop pixel ratio to about 1.25 during interaction and restore when still; skip draws when hidden.

### F10. Offline engine size and duplicate OCCT builds — LOW-MEDIUM

- **Built (P2-F, 2026-12-15):** Stock `replicad-opencascadejs` 1.2.1 (`22,942,327 B` raw / `7,263,957 B` gz) matched lean `wasm-opt -Oz` (`21,986,786 B` / `7,161,748 B`) identically on parity tests (`5101.604777 mm³`, `relDiff 5.88e-15`, `736` tris, `28/28` kernel test files) with only `-1.41%` gz savings, so `app/public/lean-occt/` & `?leanOcct=1` were removed, `assertSingleOcctEngine` guards `dist` & `sw.js` precache, and `StorageQuotaWarningNotice` alerts at `>= 80%` `navigator.storage.estimate()`.
- **Fix (phase 2):** run a parity test and pick one build; stop deploying the unused one; warn at 80 % storage use.

### F11. WASM kernel memory in long sessions — LOW-MEDIUM

- **Evidence:** 143 manual `.delete()`/heap references across `kernel/src/occt-worker/*`; no heap watermark or worker recycling.
- **Fix (phase 2, with F4 supervisor):** report heap size after each job; recycle the worker between jobs past a threshold and replay the document.

### F12. Canvas accessibility — LOW

- **Evidence:** 526 `aria-*` attributes and reduced-motion support exist, but the 3D `<canvas>` has no role or label (`WorldViewCanvas.tsx` lines 258-267) and only 3 `aria-live` regions.
- **Fix (phase 2):** `role="img"` with a live label (mode, selection count), announce tool results, document the Outliner as the keyboard path.

## 6. Phased plan

### Phase 1: quick safe wins (flags, no rewrites)

| Chunk                       | Scope                                                                                                                                        | Areas                  | Mockup  | Success check                                                                                   |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- | ------- | ----------------------------------------------------------------------------------------------- |
| P1-A Frame scheduler        | rAF-coalesced `invalidate()`, camera notify once per frame, flag `frameScheduler`                                                            | render, app runtime    | No      | <=1 draw per vsync in perf ledger; orbit frame median at 100k improves >=15 % vs baseline       |
| P1-B Adaptive quality       | lower DPR while moving, restore at rest, skip draws when hidden, flag `adaptiveDpr`                                                          | render, input          | No      | 500k orbit p95 improves; still frame unchanged                                                  |
| P1-C BVH in a worker        | `bvhPick.worker.ts` + `bvhWorkerClient.ts` after tessellation, `solidPickMetadata` bbox fallback until ready, flag `bvhWorker` (`true`)      | render                 | No      | **Built 2026-12-14:** 500k first pick `171.09 -> 0.18 ms` (`2.36 ms` incl. dispatch, `< 16 ms`) |
| P1-D Crash containment      | error boundaries per mode workspace and panel group with "Reload this panel"; local crash log (last 50) with "Copy error report" in Settings | app shell, ui, io      | **Yes** | forced throw in a panel leaves the app usable and autosave runs                                 |
| P1-E Bundle trim            | fix ineffective dynamic import, lazy fflate/exporters/mode workspaces, no planegcs preload with `solverWorker`, bundle report artifact       | app, io, vite config   | No      | **Built 2026-12-14:** initial gzip JS **457,819 B** (`<= 460 KB`), `bundle-treemap` CI artifact |
| P1-F Memory and flag guards | undo cap 200 + size cap; flags snapshot at start                                                                                             | core store, core flags | No      | 1,000-command session memory flat; tests pass                                                   |

### Phase 2: hardening

| Chunk                         | Scope                                                                                          | Areas                | Mockup                                    | Success check                                                                                                                         |
| ----------------------------- | ---------------------------------------------------------------------------------------------- | -------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| P2-A Kernel supervisor        | respawn OCCT worker on crash/timeout, replay doc, heap watermark + recycle                     | kernel, app          | **Yes** (small "Engine restarted" notice) | killed worker recovers with no lost work                                                                                              |
| P2-B GPU loss handling        | `webglcontextlost` notice with retry, lower quality fallback, release context when view hidden | render, app shell    | **Yes**                                   | forced context loss recovers                                                                                                          |
| P2-C Geometry prep in workers | normals, B-rep edges, seam split in kernel output, transferred                                 | kernel, render       | No                                        | rebuild CPU <=100 ms at 100k                                                                                                          |
| P2-D Viewport visual tests    | fixture snapshots desktop + inner screen, report-only                                          | e2e, CI              | No                                        | **Built 2026-12-14:** 6 deterministic `antialias=0`/1x-DPR snapshots, `diffPx=0` across 3 consecutive runs                            |
| P2-E Flag retirement          | remove flags on >=2 weeks, delete dead branches, add expiry dates                              | core flags + callers | No                                        | **Built 2026-12-15:** `38 -> 8` flags (`<= 8`), dead branches removed, expiry dates in `FEATURE_FLAG_METADATA`                        |
| P2-F Engine and storage       | lean vs stock OCCT parity, ship one; 80 % storage warning                                      | kernel, vite, io, ui | **Yes** (warning)                         | precache down by the unused build; warning shows at 80 %                                                                              |
| P2-G Canvas accessibility     | canvas role/label, aria-live results, Outliner keyboard path                                   | render, ui           | No                                        | **Built 2026-12-15:** `<canvas role="img">` live `aria-label`, `.sr-only` `aria-live` announcer, Outliner `role="tree"` keyboard path |

### Phase 3: structural (REWRITE SCOPE, needs the owner's OK)

| Chunk                               | Scope                                                                                                           | Areas                    | Mockup | Why rewrite scope                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------ | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P3-A Imperative camera and overlays | camera and HTML overlays projected outside React in one rAF pass                                                | render, app, ui overlays | No     | **Built 2026-12-15 behind `imperativeCameraOverlays: false`:** `createImperativeCameraHost` (`world` -> `overlay` lanes), `retainedWorldScene.updateCamera` + `WorldViewCanvas` sync, imperative `CanvasOverlays`/`MoveGizmoOverlay`/`SketchMoveGizmo`/`LiveViewCube`/`StatusPill`, `useDiscreteCameraState` (`projection` + `viewMode` only), `LiveSketchSceneSlot`, and event-time `store.getCamera()` reads (`0` `App` re-renders during continuous orbit/pan/zoom under `?flag-imperativeCameraOverlays=1`) |
| P3-B Feature host API               | ports in core for viewport/picking/kernel jobs; move sessions from packages/app into features; lazy per mode    | core, app, all features  | No     | **Built 2026-12-15 (`featureHostApi: true`):** `@3da/core/featureHost` ports (`ViewportPort`, `PickingPort`, `KernelJobsPort`, `FeatureHostContext`, `FeatureHostRegistry`) bridged by `packages/app/src/featureHost/`, shared `createLazyFeatureLoader.ts` & `features/svg-outputs` `useArtworkSession.ts`, all `31` sessions owned under `packages/features/*` (`20` lazy), `?flag-featureHostApi=0` opt-out                                                                                                  |
| P3-C Render backend spike           | three.js WebGPURenderer with WebGL2 fallback (Figma-style dynamic fallback), optional OffscreenCanvas main view | render                   | No     | **Built 2026-12-15 (`renderBackend: true`):** kept `WebGL2` per measured spike (`three.webgpu.js` `+266 KB` gz over precache budget, `forceWebGL` `3.8–6.4×` slower, `onBeforeCompile` ignored; native WebGPU `16.5–16.7 ms` at `100k–500k` tris recorded in `docs/reference/perf/README.md` §2.9); shipped `renderBackend.ts` seam & mid-session fallback                                                                                                                                                      |

## 7. Architecture diagram (current vs target)

Current:

```mermaid
flowchart LR
  Input["Pointer events"] --> Store["Document store + camera"]
  Store -->|useSyncExternalStore| ReactTree["React view tree"]
  ReactTree -->|"props, useEffect"| Render["three.js render"]
  Store --> Kernel["OCCT worker"]
  Kernel -->|mesh buffers| MainPrep["Main thread: normals, edges, BVH"]
  MainPrep --> Render
```

Target:

```mermaid
flowchart LR
  Input["Pointer events"] --> Store["Document store"]
  Input --> Cam["Camera controller"]
  Cam -->|invalidate| Sched["Frame scheduler, 1 draw per vsync"]
  Store -->|real changes only| ReactTree["React UI panels"]
  Store --> Sup["Kernel supervisor"] --> Kernel["OCCT worker: mesh + normals + edges"]
  Kernel --> BVH["BVH worker"]
  Kernel -->|transfer| Scene["Retained scene"]
  BVH --> Scene
  Scene --> Sched --> Render["three.js render"]
  Boundary["Error boundaries + local crash log"] -.-> ReactTree
```
