# ADR 0002: Scan Engine Architecture & Optional C++ WASM Budget

- **Status:** Decided (2026-12-09)
- **Context:** Scan Mode (`Alt+5`) imports `PLY`, `OBJ`, and `XYZ` point clouds, performs bounding-box crop and statistical outlier removal, decimates clouds/meshes, reconstructs watertight triangle meshes from point clouds, and extracts planar section slices onto a `SketchNode`, while staying within `ARCHITECTURE.md` §16 budgets (`512,000 B` initial-load gzipped JS, `1,150,000 B` total precached gzipped JS, `12,000,000 B` gzipped WASM, MIT/Apache/BSD dependency license policy) and offline PWA precaching rules.

## Options Considered

1. **Bundle `CGAL` or GPL/AGPL surface reconstruction libraries:** Hard-excluded by the project's permissive MIT license policy (`npm run license-check`).
2. **Immediate Emscripten C++ WASM (`meshoptimizer` + `PoissonRecon`, MIT):**
   - `meshoptimizer` (MIT, ~`60–90 KB` gz) and Kazhdan `PoissonRecon` / Voxel SDF + Marching Cubes (MIT, ~`150–300 KB` gz) are license-compatible and fast, adding ~`250–400 KB` gz to the offline Workbox WASM precache alongside OCCT (~`7.44 MB` gz today).
   - Requires Emscripten toolchain setup and dedicated WASM heap/octree depth ceilings.
3. **Pure TypeScript `ScanComputeEngine` in `@3da/compute` worker (`scanEngine.worker.ts`) behind a swappable WASM boundary:**
   - Zero extra npm/WASM dependencies (`0 B` added to initial-load JS, `0 B` added to WASM precache), MIT-clean, runs entirely off the main thread via `JobManager` (`lane: 'job'`), transfers `Float32Array`/`Uint8Array`/`Uint32Array` buffers with zero copies, supports cooperative cancellation and progress events, and implements streaming ASCII/binary PLY, OBJ, and XYZ parsers, voxel-grid/quadric decimation, isotropic edge remeshing, voxel SDF + Surface Nets surface reconstruction, and triangle-plane section slicing.

## Decision

Implement **Option 3** now behind a typed `ScanComputeEngine` contract inside `app/packages/features/scan-mode/` + `scanEngine.worker.ts`, with explicit memory and point ceilings:

- **Import point cap:** `2,000,000` points maximum per scan (`SCAN_MAX_POINTS`). Files exceeding the cap fail fast with a clear, actionable message rather than exhausting browser memory.
- **Display LOD cap:** `500,000` points maximum uploaded to `THREE.Points` (`SCAN_MAX_DISPLAY_POINTS`) via deterministic stride sampling to preserve 60 fps orbit/pan.
- **Reconstruction grid cap:** Voxel SDF octree depth `5..8` with a hard grid ceiling of `96 × 96 × 96` cells (`<= 884,736` float samples, keeping worker peak heap well below `128 MB`).
- **Malformation & cancellation:** Reject malformed headers/truncated binaries up front, strip `NaN`/`Infinity` coordinates cleanly, and poll cooperative cancellation between voxel Z-slices and decimation passes.

## Future C++ WASM Drop-In

Reserve **`500,000 B` gzipped** in the WASM budget (`< 8.0 MB` of the `12.0 MB` gz WASM cap) for an optional Phase 2 MIT C++ WASM module (`meshoptimizer` + `PoissonRecon`) implementing `ScanComputeEngine` inside `scanEngine.worker.ts` with zero UI, schema, or test contract changes.
