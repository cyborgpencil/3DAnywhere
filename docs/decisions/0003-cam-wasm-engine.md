# ADR 0003 — CAM Engine Architecture & `@3da/compute` Contract

- **Status:** Decided (2026-12-08, Night Ops C17)
- **Context:** CAM Mode (`Alt+6`) requires 3D Parallel/Waterline Finishing, 3D Step-Down Pocket Roughing, Drilling/Contouring, `.nc` G-code generation (Carvera Air, GRBL, LinuxCNC), and 3D Material-Removal Simulation over solid meshes built by the OCCT kernel, while staying strictly within `ARCHITECTURE.md` §16 budgets (`900,000 B` total precached gzipped JS, `12,000,000 B` gzipped WASM, MIT/Apache/BSD dependency license policy) and offline PWA precache rules.
- **Options considered:**
  1. **Bundle `OpenCAMLib` (LGPL-2.1) C++ WASM directly:** adds LGPL-2.1 compliance/relinking obligations and multi-MB WASM beside OCCT (`7.26 MB` gz already used of `12 MB`).
  2. **Pure TypeScript triangle-soup Drop-Cutter + Z-level slicer + Z-map heightfield simulator behind `@3da/compute` `JobManager`:** MIT-clean zero-dependency engine (< 8 KB gz JS), transfers `Float32Array`/`Uint32Array` mesh & heightfield buffers with zero copies, supports `Atomics` cooperative cancellation and progress events, and defines a clean `CamComputeEngine` interface so a custom BSD/MIT C++ WASM module can drop in later without changing UI, document schema, or tests.
- **Decision:** Implement Option 2 now as `features/cam-mode` + `camEngine.worker.ts` on `@3da/compute`. Evaluate optional C++ WASM acceleration separately under Phase 2 hardening only if large >200k-triangle models exceed interactive frame/job targets.
