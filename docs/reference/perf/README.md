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
| **250** |      249 | `solverWorker: false` (main thread)            |      4.07 / 5.55 (24.3% / 33.3%) |            3.49 / 21.80 (20.9% / 130.5%) |                                             — |
| **250** |      249 | `solverWorker: true` (`dispatch` / round-trip) |    **0.28 / 0.35 (1.6% / 2.1%)** |            **0.29 / 0.35 (1.7% / 2.1%)** |    4.35 / 4.69 (free), 4.03 / 23.73 (blocked) |
| **500** |      505 | `solverWorker: false` (main thread)            |    12.58 / 13.85 (75.3% / 82.9%) |          82.09 / 90.30 (491.6% / 540.7%) |                                             — |
| **500** |      505 | `solverWorker: true` (`dispatch` / round-trip) |    **0.51 / 0.68 (3.1% / 4.1%)** |            **0.55 / 0.74 (3.3% / 4.4%)** | 11.63 / 13.64 (free), 75.83 / 81.43 (blocked) |

Moving the solve into `planegcsSolver.worker.ts` cuts synchronous main-thread work at 250–500 entities from `4.07–82.09 ms` median (`21.80–90.30 ms` p95) down to **`0.28–0.55 ms` median (`0.35–0.74 ms` p95, `<= 4.4%` of a frame)** for structured-clone dispatch, while producing identical solved positions and `blockerIds`.

## 3. How to read these numbers & Phase 2 C36 solver-worker decision

1. **Frame times (`frame-time.json`):** Headless Chromium uses SwiftShader (software WebGL), so the absolute frame times (`83.34 ms` p95 at 100k triangles) reflect software rasterization rather than a real GPU. Use them only to catch relative regressions across runs; use `/spike` on a desktop GPU (`<= 16.7 ms` p95 at 100k) and the phone inner screen (`<= 33.3 ms` p95 guess at 50k; `docs/reference/wasm-phase0/README.md`) to evaluate real frame rate.
2. **BVH picking & retained updates (`fixtures.json`):** `pickMs` (`0.08–0.15 ms` median, `<= 0.34 ms` p95 up to 500k triangles) and `boxSelectMs` (`0.21–1.47 ms` median, `<= 1.99 ms` p95) are flat and well within the `4 ms` pick budget (`ARCHITECTURE.md` §16). `displayScene100Ticks` takes `0.19 ms` median (`0.26 ms` p95) across 100 transforms with zero geometry rebuilds. `sceneRebuildCpuMs` scales linearly with triangle count (`32.62 ms` at 10k, `380.16 ms` at 100k, `2,236.92 ms` at 500k) because `EdgesGeometry` still walks triangles on edge-less STLs, whereas kernel B-rep meshes carry `edgePositionsMm`.
3. **Sketch solver & Phase 2 `C36` rollout (`solver-time.json`):** `ARCHITECTURE.md` §16 and §19.3 move `planegcs` off the main thread (`C36` solver worker) when a per-pointer-move solve exceeds **30% of a 16.7 ms frame (`5.0 ms`) median** or **60% (`10.0 ms`) p95** on the reference phone (estimated at 2–3× slower than this desktop/VM run until measured on the device):
   - **Up to 100 entities:** Plain and drag solves stay under `1 ms` median (`1.69 ms` p95), and throttled live blocked drag stays at `1.35 ms` median / `9.06 ms` p95 (`8.1%` / `54.2%`). Even with a 2× phone factor, ordinary drags stay comfortably inside budget.
   - **At 250–500 entities:** With `solverWorker: false` (default), throttled live blocked drag reaches `22.84 ms` p95 (`136.7%`) at 250 entities and `79.48 ms` p95 (`475.9%`) at 500 entities, while unblocked 500-entity drag reaches `11.37 ms` median (`68.1%`).
   - **Phase 2 `C36` status (`solverWorker: false`):** `AsyncSketchSolver` (`createAsyncSketchSolver`), `planegcsSolver.worker.ts`, latest-wins drag coalescing (`SketchSolveSupersededError`), automatic `'main-thread-fallback'`, and the first consumer integrations (`runtimeSolver.ts` + `close-gap` live idle drag) are landed behind `solverWorker: false` (`?flag-solverWorker=1`), keeping synchronous callers unchanged while cutting main-thread drag dispatch under `0.8 ms` p95.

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
