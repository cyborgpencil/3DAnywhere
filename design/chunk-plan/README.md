# 3DAnywhere Parallel Build Chunk Plan

Last updated: 2026-12-07

## 1. Live Baseline & Standing Rules

- **Current baseline (`B3` Schema 5):** `CURRENT_SCHEMA_VERSION = 5` (Schema 5 adds `camera`/`free` `PlaneSource`, `ExtrudeFeature.operation` `join`/`intersect`, `RevolveOperation` `intersect`, and `MoveFeature.rotationDeg`; shifts `C05`–`C32` schema numbers by +1).
- **Completed prior roadmap & recent PRs:** Workspace schema 2 (`#154`), Project Images schema 3 (`#147`, `#162`, `#165`), Move panel v2 (`#159`), Break link (`#151`), Frame-check helper (`#156`), Data-driven Part rail & `RailFlyout` (`#161`), Planar face links (`#160`), 2D ghost outline (`#158`), Measure edge length & face area (`#157`), Sketch tools S1–S5 (`#164`, `#166`, `#167`, `#169`, `#171`; Offset in `svg-outputs`), `Change…` plane (`#163`), `SP1` Split Face/Body (`#183`), `SP3` Linear Pattern schema 4 (`#184`), L-bracket starter guide (`#168`), mockup refresh & stale redraws (`#170`), and UI/sketch fixes (`#173`–`#178`), plus approved design folders `add-plane` (`#148`), `errors` (`#149`), `settings` (`#150`), `shortcuts` & `command-search` (`#152`), `part-mode` (`#153`), and `assembly` (`#155`).
- **Standing architectural rules shaping these chunks:**
  1. **Chunk 0 (`CH0`) is fixed first:** Shared Mode Framework where every mode (`Sketch`, `Part`, `Mesh`, `SVG`, `Scan`, `CAM`, `Motion`) is its own lazy module (own folder, chunk, rail/tool data, panel registration), Mode drop-down & rails built from that data, per-mode workspace state (`modeStates`), and a self-registering contract so adding a mode or tool touches at most 1 new folder + 1 registry line. **Job Manager (`CH0-B`)** is split out immediately after `CH0` to minimize overlap and unblock parallel UI work earlier.
  2. **Zero "Coming soon" entries on the live site:** Mode drop-down and rails render only built modes/tools.
  3. **Heavy compute in C++ WASM (`@3da/compute` workers):** `manifold-3d`, scan decimation/reconstruction, 3D CAM toolpaths, and stock simulation run off the main thread (`AGENTS.md` §1 & §4a).
  4. **Mesh Mode completed in full (M1–M3)** ahead of SVG, Scan, CAM, and Motion, with zero placeholders.
  5. **SVG is its own mode (`Alt+4`):** Sketch layers, Modify artwork tools, SVG import/export, `SVG to extrude`, `Export for machine`, 2.5D simulation, and `Trace` live in SVG mode reading the same `SketchNode` data.
  6. **Design before code & two-phase loop:** Mockups and frames (`1280 × 720` desktop + `752 × 835` inner-screen checks) land before every new mode or unbuilt tool; features are built in **batches** under the two-phase Ship Loop (Phase 1 minimal gate: frame check + boot-and-render smoke test; one CI run per PR; ship partial over perfect; no standalone deploys; rewrite-scope items stop for owner go-ahead).
  7. **Live-test priority:** Bugs and changes the owner finds while testing the live app go to the front of the queue, after the work in progress and any land in progress.
  8. **Session ownership rules:**
     - **Build agent:** takes `C01`–`C37` AND `C42`–`C52` in plan/wave order (`CH0`, `CH0-B`, `CH0-C1`, `CH0-C2`, shared core/renderer/kernel work, mode slices, and isolated UI/test/frame batches).
     - **Docs agent:** docs-only guides, ADRs (`C38`), doc syncs (`C39`), mockup refreshes (`C40`), and design README sync (`C41`) on non-overlapping files.
     - **Cloud agent:** used only when the owner asks (`DEV-WORKFLOW.md` §1); small isolated tasks (`<= 300` lines, 1 PR, no shared hot-file conflict, clear unit + e2e tests, PR-only).
  9. **Bundle & size caps (`ARCHITECTURE.md` §9, §16):** Initial-load JS `<= 512,000 B` gz, total precached JS `<= 1,150,000 B` gz (raised from `900,000 B` from measured builds), single WASM `< 24 MiB` raw, total WASM `<= 12 MB` gz, `500` lines/file, `80` lines/function, `AGENTS.md` `< 24,000` bytes.

---

## 2. Shared Hot-Files Table (`H1`–`H16`, Single Owner Per Wave)

| #   | Hot File Path                                                                                                                                                                               | Why Hot                              | Status After `CH0`                                                         | Owner by Wave (Serialized)                                                                                                                                                                                                         |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ | -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| H1  | `app/packages/core/src/tools/types.ts` & `modes.ts`                                                                                                                                         | `AppMode`, `ModeId`, mode contract   | Finalized in `CH0`                                                         | `CH0` (W0) — locked afterward                                                                                                                                                                                                      |
| H2  | `app/packages/ui/src/rails/modeDropdownModel.ts`, `ModeDropdown*.tsx`, `useModeDropdown.ts`                                                                                                 | Mode list & shortcuts                | **De-hotted by `CH0`** (renders `modes` prop)                              | `CH0` (W0) — never edited by later modes                                                                                                                                                                                           |
| H3  | `app/packages/ui/src/rails/LeftRail.tsx`, `RightRail.tsx`, `StatusPill.tsx`                                                                                                                 | Rail actions & session hint          | **De-hotted by `CH0`** (`modeActions`, `activeSessionPill`)                | `CH0` (W0) -> `CH-FIX-SNAP-ANCHOR` (W1)                                                                                                                                                                                            |
| H4  | `app/packages/ui/src/shell/SketchScreen.tsx`, `sketchScreenTypes.ts`                                                                                                                        | Screen shell prop bag                | **De-hotted by `CH0`** (`modeChrome`, `toolPanelOpen`)                     | `CH0` (W0) -> `CH-FIX-SNAP-ANCHOR` (W1)                                                                                                                                                                                            |
| H5  | `app/packages/app/src/modes/registry.ts` (new in `CH0`)                                                                                                                                     | Central lazy mode registry           | 1 line per new mode                                                        | `CH0` (W0) -> `CH-MESH-1B` (W3) -> `CH-SVG-1` (W4) -> `CH-SCAN-1` (W5) -> `CH-CAM-1` (W6) -> `CH-MOT-1` (W7)                                                                                                                       |
| H6  | `app/packages/app/src/useSketchAppController.ts`, `model/composeModelScreen.ts`, `overlayActionArgs.ts`, `sketchControllerWiring.ts`, `panels/SketchScreenPanels.tsx`, `modeTabHandlers.ts` | Controller & panel wiring            | **De-hotted by `CH0`** (`SessionHost` + `ToolPanelRegistry`)               | `CH0` (W0) -> `CH-UI-CMD-RECENT` (W2) -> `CH-SVG-1` (W4 cleanup)                                                                                                                                                                   |
| H7  | `app/packages/app/src/workspaceState/*`, `core/src/document/workspace.ts`                                                                                                                   | Per-mode & panel persistence         | **De-hotted by `CH0`** (`modeStates` + self-registration)                  | `CH0` (W0) — never edited by later modes                                                                                                                                                                                           |
| H8  | `app/vite.config.ts`, `app/tsconfig.json`, `app/eslint.config.js`                                                                                                                           | Package aliases & chunk tree-shaking | `vite.config.ts` generalized in `CH0`; aliases added only for new packages | `CH0` (W0) -> `CH0-B` (W1) -> `CH-MESH-1A` (W2)                                                                                                                                                                                    |
| H9  | `app/packages/core/src/document/types.ts`, `app/packages/io/src/project/{migrations.ts,archive.ts,validateFeatures.ts}`                                                                     | Schema version (`5` -> `6..15`, after `B3` Schema 5)      | Serialized per schema bump                                                 | `CH-MESH-1A` (S6) -> `CH-SCAN-1` (S7) -> `CH-CAM-1` (S8) -> `CH-MOT-1` (S9) -> `CH-PART-PLANE` (S10) -> `CH-PART-SHELL` (S11) -> `CH-PART-SWEEP` (S12) -> `CH-PART-CIRC` (S13) -> `CH-CAD-CONSTRUCT` (S14) -> `CH-CAD-DIRECT` (S15) |
| H10 | `app/packages/render/src/scene/{retainedSolids.ts,retainedWorldScene.ts,worldSceneDiff.ts,worldLook.ts}`                                                                                    | Retained 3D layers                   | Kernel edges/indexed geom in `CH0-C1`; `DisplayScene` in `CH0-C2`          | `CH0-C1` (W2) -> `CH-MESH-1B` (W3) -> `CH-SCAN-1` (W5) -> `CH-CAM-1` (W6) -> `CH0-C2` (W7)                                                                                                                                         |
| H11 | `app/packages/app/src/commandCatalog.ts`, `app/packages/input/src/keymap/keymap.ts`                                                                                                         | Command catalog & keymap             | Aggregated from `MODE_REGISTRY` in `CH0`                                   | `CH0` (W0)                                                                                                                                                                                                                         |
| H12 | `app/e2e/journeys/matrix/{tool-behaviour-contract.spec.ts,places.ts}`                                                                                                                       | E2E matrix tables                    | Serialized per tool/place row                                              | `CH-MESH-2A` (W3) -> `CH-PART-PLANE` (W8)                                                                                                                                                                                          |
| H13 | `app/e2e/frame-check/registry.ts`                                                                                                                                                           | Frame-check scenario list            | 1 entry per batch                                                          | `CH-TEST-OFFSET-CHECK` (W0) -> `CH-FC-1` (W1) -> `CH-FC-2` (W2) -> `CH-FC-3` (W3)                                                                                                                                                  |
| H14 | `design/README.md`, `design/DESIGN.md`, `TEST-COVERAGE.md`                                                                                                                                  | Live docs updated per PR             | Rebased cleanly at landing                                                 | Every PR at landing                                                                                                                                                                                                                |
| H15 | `app/tools/license-check.ts`, `licenses/NOTICE.md`, `app/package-lock.json`                                                                                                                 | New npm/WASM deps                    | Serialized on dep additions                                                | `CH-MESH-3` (W3) -> `CH-SCAN-2` (W5) -> `CH-CAM-1` (W6)                                                                                                                                                                            |
| H16 | `app/packages/ui/src/popups/popups.css`                                                                                                                                                     | Shared popup & field styles          | Serialized across popup fixes                                              | `CH-FIX-NUM-SUFFIX` (W0) -> `CH-FIX-SNAP-ANCHOR` (W1) -> `CH-UI-CMD-RECENT` (W2)                                                                                                                                                   |

---

## 3. Complete Chunk Catalog (52 Chunks)

### Group A — Chunk 0: Mode Framework, Job Manager & Render/Time Foundations (4 Chunks)

- **`C01` · `CH0` — Shared Mode Framework:** Design-first updates (`design/mode-dropdown/`, `design/mode-transitions/` removing `"Coming soon"` live and adding `mode-dropdown-04-all-modes`), `ModeId` & `ModeManifest`/`ModeModule` in `core/src/tools/modes.ts`, `modeStates` in `core/src/document/workspace.ts` (no schema bump), lazy `MODE_REGISTRY` (`sketchMode.ts`, `partMode.ts`) & `SessionHost`/`ToolPanelRegistry`, data-driven `ModeDropdown`/`LeftRail`/`RightRail`/`StatusPill`/`SketchScreen`, aggregated `commandCatalog`/`keymap`, and generalized `vite.config.ts`. Size `L` (~7–9h), build agent.
- **`C02` · `CH0-B` — Job Manager & Compute-Worker Contract (`@3da/compute`):** Worker pool, progress, `Atomics` `SharedArrayBuffer` cancel + `terminate()` fallback, LRU `resultCache`, migrate `cncSimulation.worker.ts` onto `@3da/compute`. Depends on `CH0`. Size `M` (~5–6h), build agent.
- **`C03` · `CH0-C1` — Retained Renderer Remainder:** Kernel edges (`edgePositionsMm`), indexed `BufferGeometry` + `faceId` attribute/shader highlight, per-body `meshVersion` & batched tessellation. Depends on `CH0`. Size `M` (~5–6h), build agent.
- **`C04` · `CH0-C2` — Display-Scene & Time-Cursor Model:** `DisplayScene` transforms + ephemeral `TimeCursorStore` immediately before Motion. Depends on `CH0-C1`. Size `M` (~4–5h), build agent.

### Group B — Mode Thin Slices & Mode Tools (21 Chunks)

- **Mesh Mode (FULL M1–M3):**
  - `C05` · `CH-MESH-1A`: `@3da/mesh` package, Schema `5 -> 6` (`meshes/<id>.bin`, STL/3MF migration, `Convert Part N to mesh…`), size `L` (~6–7h), build agent.
  - `C06` · `CH-MESH-1B`: Lazy `features/mesh-mode/` (`Alt+3`), empty card, BVH vertex/edge/face overlay & `Add` primitive (`Shift+A`), zero placeholders, size `L` (~6–7h), build agent.
  - `C07` · `CH-MESH-2A`: Mesh Extrude Face (Panel v2 + contract matrix), size `M` (~4–5h), build agent.
  - `C08` · `CH-MESH-2B`: Mesh Subdivide, Merge (`Alt+M`) & Delete, size `M` (~4–5h), build agent.
  - `C09` · `CH-MESH-3`: Mesh Boolean (`manifold-3d` C++ WASM in `@3da/compute` worker), size `M` (~5–6h), build agent.
- **SVG Mode:**
  - `C10` · `CH-SVG-DES`: Design `design/svg-mode/` & redraw `svg-outputs` frames, size `S` (~2h), build agent.
  - `C11` · `CH-SVG-1`: Lazy `features/svg-mode/` (`Alt+4`) moving Sketch layers, Modify artwork tools, Export for machine, SVG to extrude & 2.5D simulation out of Sketch, size `M` (~5–6h), build agent.
  - `C12` · `CH-SVG-2`: Trace (Image-to-Sketch) in SVG Mode on `@3da/compute`, size `M` (~5–6h), build agent.
- **Scan Mode:**
  - `C13` · `CH-SCAN-DES`: Design `design/scan-mode/` & C++ WASM ADR `0002`, size `S` (~2.5h), build agent.
  - `C14` · `CH-SCAN-1`: Lazy `features/scan-mode/` (`Alt+5`), Schema `6 -> 7`, PLY/OBJ/XYZ import + crop/clean + Convert to Mesh, size `L` (~6–7h), build agent.
  - `C15` · `CH-SCAN-2`: Scan Decimate & Remesh (C++ WASM), size `M` (~4–5h), build agent.
  - `C16` · `CH-SCAN-3`: Scan Surface Reconstruction & Section Slice to Sketch, size `M` (~5–6h), build agent.
- **CAM Mode:**
  - `C17` · `CH-CAM-DES`: Design `design/cam-mode/` & C++ WASM Engine ADR `0003`, size `S` (~3h), build agent.
  - `C18` · `CH-CAM-1`: Lazy `features/cam-mode/` (`Alt+6`), Schema `7 -> 8`, Stock/Tool Library, 3D Finishing (C++ WASM) & `.nc` Export, size `L` (~7–8h), build agent.
  - `C19` · `CH-CAM-2`: 3D Adaptive / Pocket Roughing, size `M` (~5h), build agent.
  - `C20` · `CH-CAM-3`: 3D Drilling, Contouring & Multi-Setup Post, size `M` (~4h), build agent.
  - `C21` · `CH-CAM-4`: 3D Material-Removal Simulation Panel, size `M` (~5h), build agent.
- **Motion Mode:**
  - `C22` · `CH-MOT-DES`: Design Update (`design/motion/` as `Alt+7` mode & data-model resolution), size `S` (~1.5h), build agent.
  - `C23` · `CH-MOT-1`: Lazy `features/motion-mode/` (`Alt+7`), Schema `8 -> 9`, Joint tool & live `Pose now`, size `L` (~6h), build agent.
  - `C24` · `CH-MOT-2`: Pose Sliders & Keyframes Panel, size `M` (~4h), build agent.
  - `C25` · `CH-MOT-3`: Motion Timeline Playback Panel, size `M` (~4h), build agent.

### Group C — Remaining Part, Full CAD, Shell UI, Perf & Speed Work (12 Chunks)

- `C26` · `CH-PART-PLANE`: Add Plane (`Offset` & `Angle`, Schema 10) + matrix `added-plane`, size `M`, build agent.
- `C27` · `CH-PART-ASM`: Assembly Container UI (nested components, reparenting, `activeComponentId` scoping), size `M`, build agent.
- `C28` · `CH-PART-SHELL`: Shell & Draft solid tools (`solid-12` + new Draft frame, Schema 11), size `M`, build agent.
- `C29` · `CH-PART-SWEEP`: Sweep & Loft solid tools (frames + Schema 12), size `L`, build agent.
- `C30` · `CH-PART-CIRC`: Circular Pattern & Mirror Body (frames + Schema 13), size `M`, build agent.
- `C31` · `CH-CAD-CONSTRUCT`: Construction Axes & Points (`construct-01/02`, Schema 14), size `M`, build agent.
- `C32` · `CH-CAD-DIRECT`: Direct Editing (`direct-edit-01/02`, Push/Pull, Move face/edge, broken-ref re-pick, Schema 15), size `L`, build agent.
- `C33` · `CH-UI-ERRORS`: Errors, Recovery Modals & Local Diagnostics Share (`err-01..05`), size `M`, build agent.
- `C34` · `CH-UI-SETTINGS`: Settings Storage & Diagnostics Panel + Update Prompt (`set-01..03`), size `S`, build agent.
- `C35` · `CH-PERF-CI`: Enforcing Perf Harness Gating & Baseline Ratchet (Phase 2), size `S`, build agent.
- `C36` · `CH-SPEED-SOLVER`: Sketch Solver Web Worker (harness-gated), size `M`, build agent.
- `C37` · `CH-SPEED-GPU`: GPU WebGL2 Heightfield Simulation Worker (harness-gated), size `M`, build agent.

### Group D — 15 Docs (`C38`–`C41`, Docs Agent) & Isolated Build/Test/Frame Chunks (`C42`–`C52`, Build Agent; Cloud Agent Only on Owner Ask)

- **Docs agent:** `C38` `CH-CADMVP-DEC` (ADR `0001`), `C39` `CH-DOC-SHIPLOP` (`DEV-WORKFLOW.md` & `TESTING.md` sync), `C40` `CH-KEEPER-REFRESH` (inner-screen spacing & Spline mockups), `C41` `CH-DOC-READMES` (`design/svg/README.md`, `design/motion/README.md`, registry sync).
- **Build agent (cloud agent only on owner's ask):** `C42` `CH-FIX-CTX-SLIDER`, `C43` `CH-FIX-NUM-SUFFIX`, `C44` `CH-TEST-SAFETY-FUZZ`, `C45` `CH-TEST-OFFSET-CHECK`, `C46` `CH-FIX-SNAP-ANCHOR` (after `CH0` + `CH-FIX-NUM-SUFFIX`), `C47` `CH-UI-PART-EMPTY` (after `CH0`), `C48` `CH-UI-CMD-RECENT` (after `CH0` + `CH-FIX-SNAP-ANCHOR`), `C49` `CH-MEAS-ANGLE` (after `CH0`), plus frame-check scenario batches `C50` `CH-FC-1`, `C51` `CH-FC-2`, `C52` `CH-FC-3`.

---

- **Superseded PRs (`#172`, `#179`–`#182`):** Closed without merging (`#172` -> `C40` landed `#187`; `#179` -> `C46`; `#180` -> `C42`; `#181` -> `C43`; `#182` -> `docs/chunk-plan-redo` landed `#185`).
- **Session ownership & active build queue (2026-12-08):** `build agy` owns `C01`–`C37` and `C42`–`C52` (`Grok Build` is used only on explicit owner ask). **Live-test priority:** bugs and changes the owner finds while testing the live app go to the front of the queue, after the work in progress and any land in progress. **Topic batches:** queued work is grouped by topic and built in parallel streams, each in its own worktree and branch with one PR per topic batch (not per chunk); topics sharing a hot file stay serialized in one stream; landing is serial (one CI run per PR, land lock, deploy, live Stage 2); and new requests join the single queue without interrupting running streams. Any item needing a broader architectural/data-model rewrite stops for owner go-ahead (`REWRITE SCOPE`).

| Wave   | `build agy` Critical Path                                                                                                                              | Parallel `Keeper` (Docs Only)                                                     | Small `build agy` Chunks Fitting This Wave (No Hot-File Overlap)               |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| **W0** | `CH0` (`C01`, landed) -> **Next after Issue C:** `C42`–`C45` (`CH-FIX-CTX-SLIDER`, `CH-FIX-NUM-SUFFIX`, `CH-TEST-SAFETY-FUZZ`, `CH-TEST-OFFSET-CHECK`) | `C38` `CH-CADMVP-DEC`, `C39` `CH-DOC-SHIPLOP`, `C40` `CH-KEEPER-REFRESH` (landed) | Grouped by topic batch (one PR per topic batch)                                |
| **W1** | `CH0-B` (`C02`, landed) -> **After W0:** `C46`, `C47`, `C50` (`CH-FIX-SNAP-ANCHOR`, `CH-UI-PART-EMPTY`, `CH-FC-1`)                                     | `C41` `CH-DOC-READMES` (landed)                                                   | Grouped by topic batch (one PR per topic batch)                                |
| **W2** | **`CH0-C1` (`C03`, landed)** -> `CH-MESH-1A` (`C05`)                                                                                                           | — (Keeper continues user guides)                                                  | `CH-UI-CMD-RECENT` (`C48`), `CH-MEAS-ANGLE` (`C49`), `CH-FC-2` (`C51`)         |

- **W3:** `CH-MESH-1B` -> `CH-MESH-2A` -> `CH-MESH-2B` -> `CH-MESH-3` || `CH-FC-3` (`C52`)
- **W4:** `CH-SVG-DES` -> `CH-SVG-1` -> `CH-SVG-2`
- **W5:** `CH-SCAN-DES` -> `CH-SCAN-1` -> `CH-SCAN-2` -> `CH-SCAN-3`
- **W6:** `CH-CAM-DES` -> `CH-CAM-1` -> `CH-CAM-2` -> `CH-CAM-3` -> `CH-CAM-4`
- **W7:** `CH0-C2` -> `CH-MOT-DES` -> `CH-MOT-1` -> `CH-MOT-2` -> `CH-MOT-3`
- **W8:** `CH-PART-PLANE` -> `CH-PART-ASM` + `CH-UI-ERRORS` -> `CH-UI-SETTINGS`
- **W9:** `CH-PART-SHELL` -> `CH-PART-SWEEP` -> `CH-PART-CIRC` -> `CH-CAD-CONSTRUCT` -> `CH-CAD-DIRECT`
- **W10:** `CH-PERF-CI` -> (if triggered) `CH-SPEED-SOLVER`, `CH-SPEED-GPU`
