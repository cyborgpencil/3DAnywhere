# Reference Topics

Technical reference documents for 3DAnywhere. Before researching, planning, or designing a specialized area, search this index first and reuse what is already documented; file new technical research under `docs/reference/<topic>/README.md`.

| Topic                          | Summary                                                                                                       | File                                                                     |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Architecture                   | 2026-12-14 graphics-app best-practices research, F1–F12 findings, phased plan, current vs target diagram      | [architecture/README.md](architecture/README.md)                         |
| 3D Sketch                      | Schema 14 3D sketches, MIT TypeScript LM 3D solver, coplanar profiles, OCCT 3D wire sweeps                    | [3d-sketch/README.md](3d-sketch/README.md)                               |
| CAM Mode                       | CAM Mode requirements, architecture, kernel/post rules, and license notes                                     | [cam-mode/README.md](cam-mode/README.md)                                 |
| Carvera Air machine & fixtures | Published and measured dimensions for Carvera Air, fixtures, and probes                                       | [carvera-air/README.md](carvera-air/README.md)                           |
| Carvera Air connection         | USB FT232R, Wi-Fi `:2222` WS relay, Makera framed `0x8668`, status parser & Air controller                    | [carvera-air-connection/README.md](carvera-air-connection/README.md)     |
| Clamps (3D-printed)            | Community clamp variants (C-clamp, spring, hose, corner, bar jaw, toggle) & FDM design                        | [clamps/README.md](clamps/README.md)                                     |
| Draw Mode                      | Unified Sketch + SVG Draw Mode (`Alt+1`), `2D` Outliner folder layers, `Document` artboards, Schema 16        | [draw-mode/README.md](draw-mode/README.md)                               |
| Engine readiness               | Geometry, CAM, Automation, and Motion readiness and rewrite-scope seams                                       | [engine-readiness/README.md](engine-readiness/README.md)                 |
| Hosting                        | Static PWA hosting decision, isolation headers, and bundle transfer guardrails                                | [hosting/README.md](hosting/README.md)                                   |
| MCP for agents                 | Stdio Playwright+scripting MCP vs WebMCP (`navigator.modelContext`) vs headless runtime                       | [mcp-for-agents/README.md](mcp-for-agents/README.md)                     |
| Part Bridge tool               | Straight two-node Bridge v1, same-body auto-Join, and single-node Support mode                                | [part-bridge-tool/README.md](part-bridge-tool/README.md)                 |
| Parametric enclosure           | Sheet-goods carcass joinery, doors/Euro hinges, glazing, vents, base drawers/casters, cut list & BOM          | [parametric-enclosure/README.md](parametric-enclosure/README.md)         |
| Performance architecture       | Retained rendering, BVH picking, worker jobs, and ranked speedups                                             | [performance-architecture/README.md](performance-architecture/README.md) |
| Plugins & feature editing      | Manifest/registry boundaries, element editing priorities, and edit-gap findings                               | [plugins-and-editing/README.md](plugins-and-editing/README.md)           |
| SVG features & outputs         | Shared 2D path model, Clipper2 offsets, CNC/laser/drag-knife outputs, 2.5D sim                                | [svg-features/README.md](svg-features/README.md)                         |
| Wasm Phase 0                   | Spike Wasm probe, COOP/COEP, `/spike` frame-time ledger, CPU hot-path ranking. Device frame times still open. | [wasm-phase0/README.md](wasm-phase0/README.md)                           |
| Wasm Phase 1                   | Pinned emscripten image, lean OCCT behind `?leanOcct=1` (off by default). Size gate not met (4.2% smaller).   | [wasm-phase1/README.md](wasm-phase1/README.md)                           |
| Wasm Phase 2                   | Plan only: edge buffers, then CAM sim, then scan, using the Phase 0 ranking. No code.                         | [wasm-phase2/README.md](wasm-phase2/README.md)                           |
| xTool D1 Pro laser             | Machine profile, USB CH340 230400 baud, Wi-Fi HTTP :8080 / WS :8081, safety rules                             | [xtool-d1/README.md](xtool-d1/README.md)                                 |
| Parametric Hooks (Phase 1A)    | Flat-stock S-Hook & J-Hook geometry, End A/B controls, presets, and watertight invariants                     | [parametric-hooks/README.md](parametric-hooks/README.md)                 |
| Threads and fasteners          | Analytical OCCT helical sweep engine (`solidHelix.ts`) & ISO/UN/Tr/ACME/Custom profiles (`paramThreadsPlus`)  | [threads-and-fasteners/README.md](threads-and-fasteners/README.md)       |
