# Performance architecture

Architecture review baseline for keeping 3DAnywhere fast with large models, animation playback, and CAM simulation.

## Verdict

- **Strong worker/UI foundation, with identifiable render and picking bottlenecks in early slices:** the OCCT kernel runs in a Web Worker with transferred typed arrays, immer undo patches, isolated render layer, and offline PWA storage.
- **Early gaps identified:** full-scene React re-renders rebuilding geometry, O(triangles) main-thread picking, main-thread sketch solver, single un-cancellable kernel queue, unsplit bundle caps, and missing frame-time harness.
- **Incremental path:** every bottleneck can be removed without discarding the existing layer architecture.

## Ranked architecture plan

| # | Change | When | Status notes |
| --- | --- | --- | --- |
| 1 | Perf harness (`npm run perf:fixtures`, `perf:frame`) | First | Built; Phase 2 CI ratchet |
| 2 | Split bundle budgets (initial-load JS + precached JS + WASM) | With plugin refactor | Built (`512,000 B` / `1,150,000 B`) |
| 3 | Feature-module manifest emitting lazy chunks | Refactor | Built |
| 4 | Retained renderer, kernel edges, indexed geometry, dirty-flag loop | Before direct editing | Built (retained layers + `faceHighlightShader` / `meshVersion`) |
| 5 | BVH picking (`three-mesh-bvh`) and batched tessellation | With or after #4 | Built |
| 6 | Compute worker contract & `JobManager` (lanes, progress, cancel) | Before CAM / animation | Built (`@3da/compute`) |
| 7 | Display-scene and time-cursor model | Before animation | Foundation built (`displaySceneCursor: false`); Motion Mode UI planned |
| 8–13 | Solver worker, two-tier precache, instancing/LOD, GPU heightfield sim, `OffscreenCanvas`, WebGPU | As harness proves need; last two deferred | Planned |

- **Non-goals:** WASM threads for OCCT (prioritize portability), second OCCT instance for CAM, CAD kernel swap, React UI rewrite, WebGPU-only dependencies.

## Sources

- [ARCHITECTURE.md](../../../ARCHITECTURE.md) (§8, §16, §19)
- [docs/decisions/0003-cam-wasm-engine.md](../../decisions/0003-cam-wasm-engine.md)
