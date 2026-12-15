# Performance Harness & Phase 2 Ratchet Policy

Recorded 2026-12-14 for the CI perf reporting pipeline (`C35`).

## 1. Non-blocking ratchet policy (report-only, >10% threshold)

- **Non-blocking CI workflow:** `.github/workflows/perf-report.yml` runs on `workflow_run` after `CI` succeeds on `main` (and on `workflow_dispatch`). It runs `sceneCost.perf.test.ts`, `solverTime.perf.test.ts`, `frameTime.perf.spec.ts`, and `npm run perf:report`, uploading `app/perf-results` (`perf-report.md`, `perf-report.json`, and the raw JSONs) as a workflow artifact and writing the summary to `GITHUB_STEP_SUMMARY`.
- **Report-only baseline ratchet (`app/e2e/perf/baseline.json`):** `app/tools/perf-report.ts` compares every measured **median** and **p95** metric (frame time, scene rebuild, BVH pick, box select, `projectionSync200`, `displayScene100Ticks`, and `planegcs` 10–500-entity solver paths) against `app/e2e/perf/baseline.json`. Any metric slower by more than **10%** (`> 10%`) is flagged under `## 0. Baseline Ratchet (>10% Regression Check — Report Only)` in `perf-report.md` and `ratchet.regressions` in `perf-report.json` (`blocking: false`).
- **Never blocks merges (lean loop rule):** Perf jobs keep `continue-on-error: true`, `npm run perf:report` always exits `0`, and `.github/workflows/perf-report.yml` stays separate from `.github/workflows/ci.yml` so perf measurements warn without blocking pushes or merges.

## 2. Recorded baseline numbers (2026-12-14)

### 2.1 Frame time (orbit probe, headless Chromium software WebGL)

Run command: `npm run perf:frame` in `app/` (`1280 × 720`, 90 middle-drag orbit moves over a synthetic indexed sphere STL).

| Triangles | Frames | Median ms | p95 ms | Max ms | Long tasks | Long task total ms |
| --------: | -----: | --------: | -----: | -----: | ---------: | -----------------: |
|    10,000 |    108 |     33.33 |  50.00 |  50.01 |          0 |                  0 |
|    99,856 |     93 |     66.66 |  83.34 | 149.99 |         93 |              6,696 |
|   501,264 |     93 |    216.66 | 233.33 | 399.99 |         92 |             20,057 |

### 2.2 Scene rebuild, pick & box select (CPU fixtures)

Run command: `npm run perf:fixtures` in `app/` (`sceneCost.perf.test.ts`, Node/jsdom CPU timing without GPU upload).

| Triangles | Samples | Rebuild median / p95 ms | Pick median / p95 ms | Box select median / p95 ms |
| --------: | ------: | ----------------------: | -------------------: | -------------------------: |
|    10,000 |       7 |           32.62 / 43.66 |          0.15 / 0.27 |                0.21 / 0.27 |
|    99,856 |       7 |         380.16 / 467.70 |          0.12 / 0.34 |                0.38 / 0.92 |
|   501,264 |       3 |     2,236.92 / 2,243.20 |          0.08 / 0.18 |                1.47 / 1.99 |

- `projectionSync200` (7 samples): `0.68 ms` median / `1.60 ms` p95
- `displayScene100Ticks` (5 samples, 10k solid): `0.19 ms` median / `0.26 ms` p95
- Reference images (10 × 4096 × 4096): create `0.65 ms` median / `1.13 ms` p95 (`3` samples); opacity update `0.05 ms` median / `0.09 ms` p95 (`5` samples)

### 2.3 Sketch solver (`planegcs`, main thread, 10 to 500 entities)

Run command: `npm run perf:fixtures` in `app/` (`solverTime.perf.test.ts`, real `planegcs` WASM on the main thread in Node; share of a `16.7 ms` frame in parentheses).

|  Target | Entities | Constraints | Plain median / p95 ms | Drag median / p95 ms | Blocked exact median / p95 ms | Live blocked median / p95 ms (% of 16.7 ms) | Worker `structuredClone` median ms |
| ------: | -------: | ----------: | --------------------: | -------------------: | ----------------------------: | ------------------------------------------: | ---------------------------------: |
|      10 |       12 |           7 |           0.37 / 0.71 |          0.36 / 0.70 |                   1.33 / 3.99 |                  0.38 / 1.79 (2.3% / 10.7%) |                       0.042 (0.3%) |
|      40 |       41 |          25 |           0.58 / 1.44 |          0.50 / 0.72 |                   3.74 / 4.41 |                  0.57 / 3.37 (3.4% / 20.2%) |                       0.120 (0.7%) |
|     100 |      100 |          63 |           0.89 / 1.69 |          0.89 / 1.40 |                   7.37 / 8.95 |                  1.35 / 9.06 (8.1% / 54.2%) |                       0.164 (1.0%) |
| **250** |      249 |         160 |           2.72 / 3.95 |          2.95 / 3.43 |                 20.70 / 23.50 |               3.23 / 22.47 (19.3% / 134.6%) |                       0.388 (2.3%) |
| **500** |      505 |         328 |         11.19 / 13.36 |        11.08 / 12.48 |                 75.05 / 77.94 |              11.44 / 79.25 (68.5% / 474.5%) |                       0.983 (5.9%) |

Additional solver fixtures:

- `perf-solver-polygon100` (100 coincident + 99 equal constraints): `11.59 ms` median / `12.38 ms` p95 (`69.4%` / `74.1%` of `16.7 ms`)
- `perf-solver-spline20` (20-point spline): `0.28 ms` median / `0.30 ms` p95 (`1.7%` / `1.8%` of `16.7 ms`)

### 2.4 C36 Sketch solver worker (`250` and `500` entities, `solverWorker` OFF vs ON)

Run command: `npm run perf:fixtures` in `app/` (`solverTime.perf.test.ts`, comparing `createAsyncSketchSolver` with `useWorker: false` on the main thread vs `useWorker: true` over `MessageChannel` `structuredClone` + real `planegcs` WASM worker; share of a `16.7 ms` frame in parentheses).

|  Target | Entities | Mode                                           | Drag main-thread ms median / p95 | Blocked drag main-thread ms median / p95 |             Worker round-trip ms median / p95 |
| ------: | -------: | ---------------------------------------------- | -------------------------------: | ---------------------------------------: | --------------------------------------------: |
| **250** |      249 | `solverWorker: false` (main thread)            |      3.48 / 4.93 (20.9% / 29.5%) |             3.07 / 16.50 (18.4% / 98.8%) |                                             — |
| **250** |      249 | `solverWorker: true` (`dispatch` / round-trip) |    **0.28 / 0.32 (1.7% / 1.9%)** |            **0.22 / 0.30 (1.3% / 1.8%)** |    4.25 / 4.65 (free), 3.56 / 19.41 (blocked) |
| **500** |      505 | `solverWorker: false` (main thread)            |    11.99 / 13.28 (71.8% / 79.5%) |          78.66 / 87.66 (471.0% / 524.9%) |                                             — |
| **500** |      505 | `solverWorker: true` (`dispatch` / round-trip) |    **0.63 / 0.70 (3.8% / 4.2%)** |            **0.49 / 0.64 (2.9% / 3.9%)** | 13.75 / 15.45 (free), 72.86 / 82.61 (blocked) |

Moving the solve into `planegcsSolver.worker.ts` (now enabled by default with `solverWorker: true`) cuts synchronous main-thread work at 250–500 entities from `3.48–78.66 ms` median (`4.93–87.66 ms` p95) down to **`0.22–0.63 ms` median (`0.30–0.70 ms` p95, `<= 4.2%` of a frame)** for structured-clone dispatch, while producing identical solved positions and `blockerIds`.

### 2.5 Frame scheduler (`frameScheduler` OFF vs ON, headless Chromium SwiftShader)

Run command: `npm run perf:frame` (`frameTime.perf.spec.ts`, `1280 × 720`, 90 middle-drag orbit moves over a synthetic indexed sphere STL) with `frameScheduler` off (`?flag-frameScheduler=0`) vs on (`?flag-frameScheduler=1`, now default `frameScheduler: true`):

| Triangles | Mode                                               |  Frames |                       Median ms |                          p95 ms | Max ms | Long tasks (total ms) |
| --------: | -------------------------------------------------- | ------: | ------------------------------: | ------------------------------: | -----: | --------------------: |
|    10,000 | `frameScheduler: false`                            |     108 |                           33.33 |                           50.00 |  50.00 |                1 (50) |
|    10,000 | `frameScheduler: true`                             | **182** |              **16.67 (-50.0%)** |              **33.34 (-33.3%)** |  33.34 |             **0 (0)** |
|    99,856 | `frameScheduler: false` (baseline `66.66 / 83.34`) |      92 |                           66.66 |                           99.99 | 133.32 |            93 (6,690) |
|    99,856 | `frameScheduler: true`                             | **182** |  **49.99 (-25.0% vs baseline)** |  **66.66 (-20.0% vs baseline)** | 116.66 |            92 (5,911) |
|   501,264 | `frameScheduler: false`                            |      93 |                          233.33 |                          249.99 | 449.98 |           93 (21,864) |
|   501,264 | `frameScheduler: true`                             | **182** | **166.65 (-23.1% vs baseline)** | **199.99 (-14.3% vs baseline)** | 349.98 |           93 (17,779) |

Coalescing `WorldViewCanvas` renders through `createFrameScheduler` (`invalidate()` / `flush()`) and batching `documentStore` camera notifications (`createCameraNotifyBatcher`) plus harness view-gesture notifications to at most once per animation frame limits WebGL draws to **`<= 1` draw per vsync** (`maxDrawsPerFrame <= 1` verified under a 30-event single-frame orbit burst in `e2e/journeys/frame-scheduler.spec.ts`) and cuts 100k-triangle orbit median frame time by **25.0%** (`66.66 ms -> 49.99 ms`).

### 2.6 Adaptive quality (`adaptiveDpr` OFF vs ON, HiDPI `2×` SwiftShader)

Run command: `PERF_DPR=2 npx playwright test --config playwright.perf.config.ts e2e/perf/frameTime.perf.spec.ts` (`1280 × 720` viewport at `deviceScaleFactor: 2`, 90 middle-drag orbit moves over a synthetic indexed sphere STL) comparing fixed `2×` (`?flag-adaptiveDpr=0`) vs `adaptiveDpr: true` (drops to `1.25×` while interacting, restores crisp `min(dpr, 2)` after `120 ms` settle or synchronously on `3da:prepare-capture`, and skips draws while `document.hidden`), alongside a fixed `1.25×` (`PERF_DPR=1.25`) control:

| Triangles | Mode                        | Frames |          Median ms |              p95 ms | Max ms |      Long tasks (total ms) |
| --------: | --------------------------- | -----: | -----------------: | ------------------: | -----: | -------------------------: |
|    10,000 | `adaptiveDpr: false` (`2×`) |    181 |              33.34 |              116.66 | 133.33 |                 90 (9,008) |
|    10,000 | `adaptiveDpr: true` (`2×`)  |     92 |              50.00 | **100.00 (-14.3%)** | 183.33 |  **42 (2,941 ms, -67.4%)** |
|    10,000 | Control (`1.25×` fixed)     |    181 |              33.33 |               50.00 |  66.67 |                 58 (3,114) |
|    99,856 | `adaptiveDpr: false` (`2×`) |    182 |             149.99 |              183.32 | 233.32 |                92 (15,613) |
|    99,856 | `adaptiveDpr: true` (`2×`)  |    141 | **83.33 (-44.4%)** | **133.33 (-27.3%)** | 199.99 | **93 (10,651 ms, -31.8%)** |
|    99,856 | Control (`1.25×` fixed)     |    182 |              83.32 |               99.99 | 149.99 |                 92 (8,618) |
|   501,264 | `adaptiveDpr: false` (`2×`) |    165 |             249.99 |              283.32 | 449.98 |                92 (25,461) |
|   501,264 | `adaptiveDpr: true` (`2×`)  |    153 |             266.65 |              299.98 | 449.99 |                93 (25,860) |
|   501,264 | Control (`1.25×` fixed)     |     93 |             266.66 |              316.65 | 399.98 |         93 (25,026, -1.7%) |

Lowering interactive DPR from `2.0` to `1.25` cuts shaded framebuffer pixels by **60.9%** (`3.69M -> 1.44M` px on `1280 × 720` `2×` desktop; `2.51M -> 0.98M` px on `752 × 835` `3× -> 2×` inner screen), reducing `10k` HiDPI long-task time by **67.4%** and `100k` HiDPI median/p95 by **44.4% / 27.3%**. At `501,264` triangles under CPU SwiftShader, geometry is sub-pixel vertex-transform bound (~98% of frame cost in both `adaptiveDpr` and the fixed `1.25×` control). Resting frames restore to full `min(dpr, 2)` and match `?flag-adaptiveDpr=0` pixel-for-pixel (`e2e/journeys/adaptive-dpr.spec.ts`), while standard `1×` orbit median stays identical (`16.67 / 49.99 / 166.66 ms`).

### 2.7 BVH pick worker (`bvhWorker` OFF vs ON, first-pick main-thread latency)

Measured in Vitest against `makeSphereMesh(triangles)` (`pickSolidElement` with `{ body: true, face: true, edge: false }`) comparing synchronous `MeshBVH` build on first pick (`bvhWorker: false`) vs background `bvhPick.worker.ts` scheduling + bounding-box fallback (`bvhWorker: true`, now default ON, `?flag-bvhWorker=0` opt-out):

| Triangles | Mode               | First pick main-thread ms median / p95 | Schedule + first pick ms median / p95 |
| --------: | ------------------ | -------------------------------------: | ------------------------------------: |
|    99,856 | `bvhWorker: false` |                          32.52 / 51.99 |                                     — |
|    99,856 | `bvhWorker: true`  |           **0.28 / 0.78** (**-99.1%**) |          **0.80 / 1.38** (**-97.5%**) |
|   501,264 | `bvhWorker: false` |                        171.09 / 176.23 |                                     — |
|   501,264 | `bvhWorker: true`  |           **0.18 / 0.27** (**-99.9%**) |          **2.36 / 2.65** (**-98.6%**) |

`bvhPick.worker.ts` builds `{ indirect: true }` `MeshBVH` in a FIFO persistent Web Worker right after each tessellation (`retainedSolids.ts`), copying buffers into `SharedArrayBuffer` when `crossOriginIsolated` (or cloned transferables otherwise) so retained `WorldSolidMeshData` buffers are never detached, and falls back to synchronous main-thread build on worker error. While pending, `solidPickMetadata` supplies cached bounding boxes (`fallbackBoxPickCount`) without stalling the main thread (`0.18 ms` first pick / `2.36 ms` incl. worker dispatch at 500k triangles, well under `16 ms`); once ready, exact face/body/stack picks match synchronously built BVH results (`0.08–0.15 ms` warm median).

### 2.8 P2-C Worker geometry prep & zero-copy upload (`sceneCost.perf.test.ts`)

Moving seam splitting, per-vertex `vertexFaceIds`, and normal validation/computation into the kernel worker (`meshPrep.ts` + `solidIo.ts` + `kernelDispatch.ts` transferables), switching Three.js solid/edge attribute binding (`worldSolids.ts`, `worldLook.ts`, `toolPreviewSolids.ts`) from cloning `Float32BufferAttribute`/`Uint32BufferAttribute` wrappers to zero-copy `BufferAttribute`, preferring worker `edgePositionsMm` on tool previews, and capping main-thread `EdgesGeometry` fallbacks at `8,000` triangles (`MAX_MAIN_THREAD_EDGES_TRIANGLES`; large edge-less body outlines use cached bounding-box wireframes in `selectionMarksData.ts`) drops CPU scene-rebuild time at 100k triangles well below the `<= 100 ms` target (`npm run perf:fixtures`):

| Triangles | Mode / Revision            |   Rebuild median / p95 ms | Pick median / p95 ms | Box select median / p95 ms |
| --------: | -------------------------- | ------------------------: | -------------------: | -------------------------: |
|    10,000 | Before `P2-C` (`e5e3230e`) |             25.95 / 32.64 |          0.20 / 0.27 |                0.17 / 0.25 |
|    10,000 | After `P2-C`               |  **0.40 / 0.64 (-98.5%)** |          0.23 / 0.49 |                0.36 / 0.42 |
|    99,856 | Baseline (`baseline.json`) |           380.16 / 467.70 |          0.12 / 0.34 |                0.38 / 0.92 |
|    99,856 | Before `P2-C` (`e5e3230e`) |           300.16 / 400.15 |          0.12 / 0.34 |                0.32 / 0.40 |
|    99,856 | After `P2-C`               |  **0.33 / 0.57 (-99.9%)** |          0.18 / 0.47 |                1.15 / 2.52 |
|   501,264 | Baseline (`baseline.json`) |       2,236.92 / 2,243.20 |          0.08 / 0.18 |                1.47 / 1.99 |
|   501,264 | Before `P2-C` (`e5e3230e`) |       2,002.58 / 2,051.86 |          0.12 / 0.24 |                2.40 / 2.60 |
|   501,264 | After `P2-C`               | **0.95 / 1.02 (-99.95%)** |          0.08 / 0.18 |                1.51 / 1.91 |

### 2.9 P3-C Render Backend Spike (`WebGPURenderer` & `OffscreenCanvas` vs `WebGL2`)

Measured locally on Three.js `0.187.0` (`1280 × 720`, `1×` DPR, 45-frame sphere orbit, `MeshStandardMaterial` + `onBeforeCompile` hook) comparing existing `WebGLRenderer` (`WebGL2`), `WebGPURenderer` (`three/webgpu`) with `forceWebGL: true`, and `WebGPURenderer` native WebGPU (headless Chromium with `--enable-unsafe-webgpu`, since default headless Chromium reports `navigator.gpu` present without an adapter):

- **Artifact bundle sizes (`three@0.187.0`):**
  - `three.module.js`: `658,900 B` raw / `130,086 B` gz (`three.core.js`: `1,474,799 B` raw / `291,505 B` gz)
  - `three.webgpu.js`: **`1,350,894 B` raw / `266,022 B` gz** (`three.tsl.js`: `1,065,544 B` raw / `212,005 B` gz; `three.webgpu.nodes.js`: `2,390,925 B` raw / `471,709 B` gz)
  - With total precached JS at `1,447,386 / 1,450,000 B` gz (`~2.6 KB` headroom), adding `three.webgpu.js` would blow past the precache cap by **> 260 KB gz**.
- **Frame timing & shader compatibility (`45`-frame orbit, `1280 × 720`):**

| Triangles | Backend                               | Init ms | First frame ms | Orbit median / p95 ms | `onBeforeCompile` called? |
| --------: | ------------------------------------- | ------: | -------------: | --------------------: | ------------------------- |
|     9,940 | `WebGLRenderer` (`WebGL2`)            |  `15.9` |         `27.8` |         `16.7 / 17.9` | **Yes**                   |
|     9,940 | `WebGPURenderer` (`forceWebGL: true`) |  `10.6` |         `61.0` |       `107.2 / 121.8` | **No (ignored)**          |
|     9,940 | `WebGPURenderer` (native WebGPU)      |   `4.4` |         `19.3` |         `16.6 / 18.1` | **No (ignored)**          |
|    99,904 | `WebGLRenderer` (`WebGL2`)            |   `8.9` |         `12.6` |         `34.5 / 38.9` | **Yes**                   |
|    99,904 | `WebGPURenderer` (`forceWebGL: true`) |  `10.6` |         `34.1` |       `131.4 / 152.6` | **No (ignored)**          |
|    99,904 | `WebGPURenderer` (native WebGPU)      |  `45.4` |         `13.9` |         `16.7 / 18.4` | **No (ignored)**          |
|   499,000 | `WebGLRenderer` (`WebGL2`)            |  `34.9` |         `42.4` |       `136.4 / 147.4` | **Yes**                   |
|   499,000 | `WebGPURenderer` (`forceWebGL: true`) |  `13.1` |         `74.5` |       `233.9 / 259.8` | **No (ignored)**          |
|   499,000 | `WebGPURenderer` (native WebGPU)      | `161.7` |         `53.4` |         `16.5 / 17.7` | **No (ignored)**          |

- **`OffscreenCanvas` capability:** `transferControlToOffscreen` is supported (`true`), and CAM heightfield sim already runs in a WebGL2 `OffscreenCanvas` worker (`C37`). Moving the main interactive viewport off-thread was not adopted because Three.js `OrbitControls`/DOM pointer gizmos, `readPixels`/visual capture, and `faceHighlightShader.ts` GLSL hooks (`onBeforeCompile`) remain tightly coupled to the main canvas; the lightweight `renderBackend.ts` seam leaves that path clean for a future `NodeMaterial`/TSL migration.
- **Decision (`P3-C`):** **Keep `WebGL2` (`WebGLRenderer`)** in production. While native WebGPU cuts `100k–500k` triangle rasterization down to `16.5–16.7 ms` median when a WebGPU adapter exists, `WebGPURenderer`'s `forceWebGL` fallback is **3.8×–6.4× slower** (`107–131 ms` vs `16.7–34.5 ms`) when WebGPU adapters are unavailable, `WebGPURenderer` ignores `faceHighlightShader.ts`'s `onBeforeCompile` GLSL shader hook (`false`), and `three.webgpu.js` (`266,022 B` gz) exceeds the `1,450,000 B` precached JS budget. Shipped the lean `renderBackend.ts` backend abstraction, capability probe, and Figma-style mid-session WebGL2 fallback seam (`worldCanvasMount.ts`) behind `renderBackend` with zero Three.js WebGPU bundle weight.

### 2.10 P3-A Imperative camera & overlays (`imperativeCameraOverlays: true` default)

Routing camera moves through `@3da/core` `ImperativeCameraHost` (`world` then `overlay` lanes), `@3da/render` `retainedWorldScene.updateCamera` + `WorldViewCanvas`, and imperative `@3da/ui` overlay DOM/SVG updates eliminates React root (`App`) re-renders during continuous orbit, pan, and wheel zoom (`0` `App` re-renders per gesture pass verified by default in Vitest `imperativeCameraApp.test.tsx` and Playwright `imperative-camera-overlays.spec.ts`, with `?flag-imperativeCameraOverlays=0` kill-switch opt-out), while keeping `maxDrawsPerFrame <= 1` and discrete `projection` / `viewMode` React updates intact.

## 3. How to read these numbers & Phase 2 C36 solver-worker decision

1. **Frame times (`frame-time.json`):** Headless Chromium uses SwiftShader (software WebGL), so the absolute frame times (`83.34 ms` p95 at 100k triangles) reflect software rasterization rather than a real GPU. Use them only to catch relative regressions across runs; use `/spike` on a desktop GPU (`<= 16.7 ms` p95 at 100k) and the phone inner screen (`<= 33.3 ms` p95 guess at 50k; `docs/reference/wasm-phase0/README.md`) to evaluate real frame rate.
2. **BVH picking & retained updates (`fixtures.json`):** `pickMs` (`0.08–0.18 ms` median, `<= 0.47 ms` p95 up to 500k triangles) and `boxSelectMs` (`0.21–1.51 ms` median, `<= 2.52 ms` p95) are flat and well within the `4 ms` pick budget (`ARCHITECTURE.md` §16). `displayScene100Ticks` takes `0.19–0.20 ms` median (`0.21–0.26 ms` p95) across 100 transforms with zero geometry rebuilds. After `P2-C`, `sceneRebuildCpuMs` stays **<= 1 ms** (`0.33–0.95 ms` median across 10k–500k triangles) because kernel meshes prepare normals/edges/`vertexFaceIds` off-thread, Three.js attributes bind typed arrays without copying (`BufferAttribute`), and large edge-less imports (`> 8,000` triangles) skip main-thread `EdgesGeometry`.
3. **Sketch solver & Phase 2 `C36` rollout (`solver-time.json`):** `ARCHITECTURE.md` §16 and §19.3 move `planegcs` off the main thread (`C36` solver worker) when a per-pointer-move solve exceeds **30% of a 16.7 ms frame (`5.0 ms`) median** or **60% (`10.0 ms`) p95** on the reference phone (estimated at 2–3× slower than this desktop/VM run until measured on the device):
   - **Up to 100 entities:** Plain and drag solves stay under `1 ms` median (`1.69 ms` p95), and throttled live blocked drag stays at `1.35 ms` median / `9.06 ms` p95 (`8.1%` / `54.2%`). Even with a 2× phone factor, ordinary drags stay comfortably inside budget.
   - **At 250–500 entities:** On the main thread (`solverWorker: false`), throttled live blocked drag reaches `22.09 ms` p95 (`132.3%`) at 250 entities and `83.86 ms` p95 (`502.2%`) at 500 entities, while unblocked 500-entity drag reaches `11.31 ms` median (`67.7%`).
   - **Phase 3 `C36` status (`solverWorker: true` default):** Hardened `AsyncSketchSolver` / `planegcsWorkerClient.ts` (init timeout + `postMessage`/runtime error auto-fallback), `runtimeSolver.ts` (`'commit'` lane so drag cancels never drop doc status recomputes), and `idleController.ts` (off-main-thread `dragStart` + `dragMove`) with `solverWorker: true` enabled by default (`?flag-solverWorker=0` opt-out), keeping main-thread drag dispatch at `<= 0.70 ms` p95 (`<= 4.2%` of a frame) across desktop and inner screen.

## 4. Local commands

Run inside `app/`:

- `npm run perf:fixtures` — runs `sceneCost.perf.test.ts` and `solverTime.perf.test.ts`, writing `perf-results/fixtures.json` and `perf-results/solver-time.json`
- `npm run perf:frame` — runs `frameTime.perf.spec.ts` against a production test preview, writing `perf-results/frame-time.json`
- `npm run perf:report` — compares `perf-results/*.json` against `e2e/perf/baseline.json` (`> 10%` report-only ratchet) and generates `perf-results/perf-report.md` and `perf-results/perf-report.json` (always exits `0`)
- `npm run perf:baseline:update` — refreshes `e2e/perf/baseline.json` from any JSON files present in `perf-results/` (preserves uncollected sections when only `perf:fixtures` or `perf:frame` ran)
- `npm run perf:ledger` — full `/spike` gesture ledger (`perf-results/frame-ledger.json`)
- `npm run perf:hotpaths` — CPU hot-path ranking (`perf-results/hot-paths.json`)

### How to refresh the baseline

1. Run `npm run perf:fixtures` and (when updating GPU/SwiftShader frame numbers on CI-equivalent Chromium) `npm run perf:frame` inside `app/`.
2. Run `npm run perf:baseline:update` inside `app/` to update `app/e2e/perf/baseline.json` from `app/perf-results/` (only raise or relax thresholds after a genuine hardware/runner shift, or ratchet down after sustained wins).
3. Inspect `git diff app/e2e/perf/baseline.json`, update the recorded tables in §2 above to match, and run `npm test -- tools/perf-report.test.ts`.

## 5. Sources

- [ARCHITECTURE.md](../../../ARCHITECTURE.md) (§16, §19)
- [TESTING.md](../../../TESTING.md) (§7)
- [Performance architecture](../performance-architecture/README.md)
- [Wasm Phase 0 — measure and prep](../wasm-phase0/README.md)
