# Wasm Phase 2 — plan only

Recorded 2026-12-14 on branch `grok/wasm-phases`. No Phase 2 code. Phase 3 is not approved. This plan uses the Phase 0 CPU ranking in `docs/reference/wasm-phase0/README.md`. Those times are from this cloud VM, not a phone or a desktop GPU.

Do one module at a time. Each one stays behind the existing worker contract (`@3da/compute` `JobManager`, or the worker that module already has). The TypeScript function stays in the tree and remains the test oracle. The default path stays the TypeScript one until a flag for that module is on.

## Order

1. **Edges, but not a new wasm walker.** `EdgesGeometry` on a 209,764-triangle sphere took 508 ms and found no creases. Copying 4 prepared edge vertices took 0.02 ms. The kernel already supplies `edgePositionsMm` for solids. The work is to make imported meshes (STL and scans) produce that buffer once, off the pointer path, and to keep the draw using it. A wasm edge walk is not the first move.

2. **CAM stock simulation over 200k triangles.** Median 168 ms, p95 208 ms, for 240,100 triangles on a 32×32 heightfield and 2 feed moves. This is the first compute offload. Run `simulateStockRemoval` in the CAM worker that already exists (`camEngine.worker.ts`), with progress and cancel on the job lane. Inputs: mesh, tool, segments, grid. Output: the heightfield and warnings. The main thread keeps the current function for tests.

3. **Scan decimate, then reconstruct.** Voxel decimate of 200,000 points took 71 ms. SDF reconstruct of 6,000 points at depth 4 took 35 ms. Scan already has `scanEngine.worker.ts`. Confirm those two calls run there and are not on a pointer move. Do not add a second scan wasm until that worker is the path the UI uses.

4. **Blocked drag stays on the main thread for now.** Exact search was 2.51 ms median at 96 entities and 8.76 ms median / 9.82 ms p95 at 245 entities, under one 16.7 ms frame on this VM. Move it only if the owner's phone ledger, or a phone run of the solver fixture, shows the p95 over the line already written in `ARCHITECTURE.md` (10 ms).

Frame time (orbit, pan, zoom) is still unknown on a real GPU. Do not rank a renderer rewrite from the SwiftShader ledger.

## Not in this plan

No new kernel, no Phase 3, no change to sketch tools, the right rail, or Align. Each item above needs its own flag, default off, and a test that the worker result matches the TypeScript oracle on a small input.
