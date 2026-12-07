# 3DAnywhere Parallel Build Chunk Plan

Last updated: 2026-12-06

## 1. Live Baseline & Standing Rules

- **Current baseline:** `origin/main` = `35b1195` (PR #171 `feat/sketch-tools-ellipse`).
- **Completed prior roadmap items:** Workspace schema 2 (#154), Project Images schema 3 (#147, #162, #165), Move panel v2 (#159), Break link (#151), Frame-check helper & `offset-03`/`-04` journeys (#156), Data-driven Part rail & `RailFlyout` (#161), Planar face links (#160), 2D ghost outline (#158), Measure edge length & face area (#157), Sketch tools S1–S5 Polygon (#164), Mirror (#166), Trim (#167), Spline (#169), Ellipse (#171) (Offset already built in `svg-outputs` step 4), `Change…` plane re-pick (#163), plus approved design folders `add-plane` (#148), `errors` (#149), `settings` (#150), `shortcuts` & `command-search` (#152), `part-mode` (#153), and `assembly` (#155).
- **Standing architectural rules shaping these chunks:**
  1. Every mode (`Sketch`, `Part`, `Mesh`, `SVG`, `Scan`, `CAM`, `Motion`) is a lazy module with its own folder, chunk, rail/tool data, and panel registration.
  2. The Mode drop-down and rails are built dynamically from mode/feature data — **no "Coming soon" entries or inert placeholders on the live site**.
  3. Heavy compute (`manifold-3d`, scan decimation/reconstruction, 3D CAM toolpaths, simulation) runs in C++ compiled to WASM inside `@3da/compute` workers (`AGENTS.md` §1 & §4a).
  4. **Mesh Mode must be completed in full (M1 to M3)** ahead of Scan, CAM, and Motion, with zero placeholders.
  5. **SVG is its own mode:** Sketch layers, Modify artwork tools (`Offset`, `Hatch fill`, `Stroke to outline`, `Combine regions`), SVG import/export, `SVG to extrude`, `Export for machine`, 2.5D simulation, and `Trace` live in SVG mode reading the same `SketchNode` data (no second drawing system).
  6. **Design before code:** Every new mode or unbuilt feature lands its design folder and 1280 × 720 frames (plus inner-screen 752 × 835 checks) before code.
  7. **One feature per PR through the two-stage Ship Loop**, updating live docs (`DESIGN.md`, `design/README.md`, folder READMEs, `TEST-COVERAGE.md`, `ARCHITECTURE.md`) and redrawing affected mockups in the same PR.
  8. **Session ownership rules:**
     - **Build agent:** takes Chunk 0, anything touching the shared core/renderer/kernel, and critical-path mode slices.
     - **Docs agent:** guides/docs/mockups first; may take a dev/doc/mockup chunk only if its files never overlap the build agent's active chunk.
     - **Cloud agent:** takes only small isolated tasks (one area, `<= 300` lines, 1 PR, no shared hot file, clear tests, PR-only).
  9. **Bundle & size caps (`ARCHITECTURE.md` §9, §16):** Initial-load JS `<= 512,000 B` gzipped, total precached JS `<= 900,000 B` gzipped, single WASM `< 24 MiB` raw, total WASM `<= 12 MB` gzipped, `500` lines/file, `80` lines/function, `AGENTS.md` `< 24,000` bytes.

---

## 2. Shared Hot-Files Table (Single Owner Per Wave)

Files marked `[HOT]` in chunk specs have strict single-chunk ownership at any moment. Chunk 0 (`CH0-A`, `CH0-B`, `CH0-C`) specifically refactors the worst hotspots so later modes/tools stop touching them.

| # | Hot File Path | Why Hot | Status After Chunk 0 | Owner by Wave (Serialized) |
| --- | --- | --- | --- | --- |
| H1 | `app/packages/core/src/tools/types.ts` & `events.ts` | `AppMode`, `AppActionId` unions | `AppMode` finalized in `CH0-A`; `AppActionId` extensible per mode | `CH0-A` (W1) |
| H2 | `app/packages/ui/src/rails/modeDropdownModel.ts`, `ModeDropdown*.tsx`, `useModeDropdown.ts` | Mode list & shortcuts | **De-hotted by `CH0-A`** (renders `modes` prop from registry) | `CH0-A` (W1) — never edited by later modes |
| H3 | `app/packages/ui/src/rails/LeftRail.tsx`, `RightRail.tsx`, `StatusPill.tsx` | Per-tool props & hints | **De-hotted by `CH0-A`** (data-driven `modeActions` & session pill descriptor) | `CH0-A` (W1) — never edited by later modes |
| H4 | `app/packages/ui/src/shell/SketchScreen.tsx`, `sketchScreenTypes.ts` | Prop bag | **De-hotted by `CH0-A`** (generic `modeChrome` & `toolPanelOpen`) | `CH0-A` (W1) — never edited by later modes |
| H5 | `app/packages/app/src/modes/registry.ts` (new in `CH0-A`) | Central mode list | 1 line per new mode (lazy loader + eager manifest) | `CH0-A` (W1) -> `CH-MESH-1B` (W3) -> `CH-SVG-1` (W4) -> `CH-SCAN-1` (W5) -> `CH-CAM-1` (W6) -> `CH-MOT-1` (W7) |
| H6 | `app/packages/app/src/useSketchAppController.ts`, `composeModelScreen.ts`, `overlayActionArgs.ts`, `sketchControllerWiring.ts`, `SketchScreenPanels.tsx`, `modeTabHandlers.ts` | App controller wiring | **De-hotted by `CH0-B`** (replaced by `sessionHost.ts` + `toolPanelRegistry.ts`) | `CH0-A` (W1) -> `CH0-B` (W1) -> `CH-SVG-1` (W4, cleanup) |
| H7 | `app/packages/app/src/workspaceState/toolPanelState.ts`, `extraToolAdapters.ts`, `captureWorkspace.ts`, `workspaceRestore.ts`, `app/packages/core/src/document/workspace.ts` | Per-panel persistence | **De-hotted by `CH0-B`** (`modeStates` + self-registration) | `CH0-B` (W1) — never edited by later modes |
| H8 | `app/vite.config.ts`, `app/tsconfig.json`, `app/eslint.config.js` | Package aliases & chunk tree-shaking | `vite.config.ts` generalized in `CH0-A`; aliases added only for new `@3da/*` packages | `CH0-A` (W1) -> `CH0-C` (W1) -> `CH-MESH-1A` (W2) |
| H9 | `app/packages/core/src/document/types.ts`, `app/packages/io/src/project/migrations.ts`, `archive.ts`, `validateFeatures.ts` | Schema version & persisted unions | Remains serialized per schema bump (`D-SCHEMA` rule) | `CH-MESH-1A` (W2) -> `CH-SCAN-1` (W5) -> `CH-CAM-1` (W6) -> `CH-MOT-1` (W7) -> `CH-PART-SPLIT` (W8) -> `CH-PART-PAT` (W8) -> `CH-PART-PLANE` (W8) -> `CH-PART-SHELL..` (W9) |
| H10 | `app/packages/render/src/scene/retainedSolids.ts`, `retainedWorldScene.ts`, `worldSceneDiff.ts`, `worldLook.ts` | Retained 3D scene layers | Kernel edges/indexed geom in `CH0-D1`; `DisplayScene` in `CH0-D2` | `CH0-D1` (W2) -> `CH0-D2` (W7) -> `CH-MESH-1B` (W3) -> `CH-SCAN-1` (W5) -> `CH-CAM-1` (W6) |
| H11 | `app/packages/app/src/commandCatalog.ts`, `app/packages/input/src/keymap/keymap.ts` | Command list & keymap | Aggregated from mode registry after `CH0-A` | `CH0-A` (W1) -> `CH-UI-CMD-RECENT` (W2) |
| H12 | `app/e2e/journeys/matrix/tool-behaviour-contract.spec.ts`, `places.ts` | E2E matrix tables | Serialized per tool/place addition | `CH-MESH-2A` (W3) -> `CH-PART-PLANE` (W8) |
| H13 | `app/e2e/frame-check/registry.ts` | Frame-check scenario list | 1 import + 1 array entry per batch | `CH-TEST-OFFSET-CHECK` (W0) -> `CH-FC-1` (W1) -> `CH-FC-2` (W2) -> `CH-FC-3` (W3) |
| H14 | `design/README.md`, `design/DESIGN.md`, `TEST-COVERAGE.md` | Live docs updated per PR | Serialized at Ship Loop landing (rebase before push) | Every PR at landing |
| H15 | `app/tools/license-check.ts`, `licenses/NOTICE.md`, `app/package-lock.json` | New npm/WASM deps | Only when adding a new dependency | `CH-MESH-3` (W3) -> `CH-SCAN-2` (W5) -> `CH-CAM-1` (W6) |

---

## 3. Complete Chunk Catalog (53 Chunks)

### Group A — Chunk 0: Mode Framework, Job Manager & Render/Time Foundations (6 Chunks)

#### `C01` · `CH-MODE-DES` — Design: Expanded Mode List & Mode Transitions
- **Scope:** Update `design/mode-dropdown/` and `design/mode-transitions/` with desktop 1280 × 720 mockups and resolved guesses covering all 7 modes (`Sketch`, `Part`, `Mesh`, `SVG`, `Scan`, `CAM`, `Motion`), `Alt+1`..`Alt+7` shortcuts, the standing rule that **only built modes appear in the live drop-down (zero "Coming soon" entries)**, and cross-mode ghost/auto-hide transitions (`SVG` keeps Sketch geometry visible; `Mesh`/`Scan`/`CAM`/`Motion` dim or scope bodies appropriately).
- **Files & areas:** Creates `design/mode-dropdown/mockups/mode-dropdown-04-all-modes.html`, `design/mode-transitions/mockups/mt-18-mode-list-transitions.html`. Edits `design/mode-dropdown/mockups/mode_dropdown_v2.py`, `design/mode-dropdown/README.md`, `design/mode-transitions/README.md`, `design/DESIGN.md` `[HOT:H14]`, `design/README.md` `[HOT:H14]`.
- **Depends on:** none. **Size:** `S` (~2h). **Session & why:** `build agent` — defines the exact mode list and transition semantics that `CH0-A` implements immediately after.
- **Parallel-safe with:** `CH0-C`, `CH-CADMVP-DEC`, `CH-DOC-SHIPLOP`, `CH-TEST-SAFETY-FUZZ`, `CH-TEST-OFFSET-CHECK`, `CH-FC-1`.
- **Tests:** Render frames with `design/mockup-kit/render_v2.py --size 1280x720 --scale 1`; `node tools/privacy-scan.ts origin/main..HEAD` from `app/`.
- **Frames:** `mode-dropdown-01..04`, `mt-18`. **Live docs updated:** `design/mode-dropdown/README.md`, `design/mode-transitions/README.md`, `design/DESIGN.md`, `design/README.md`.

#### `C02` · `CH0-A` — Mode Framework Core: Lazy Mode Registry, Data-Driven Mode Drop-down & Rails
- **Scope:** Build the extensible Mode Framework so adding a mode or tool never edits shared UI shell/rail/manifest/vite hot files: define `ModeId`, `ModeManifest`, `ModeModule`, `ModeRailAction`, `ModeCommandContribution`, and `ModeKeyBinding` in `core/src/tools/modes.ts`; create `app/packages/app/src/modes/registry.ts` (`MODE_REGISTRY`) registering built modes (`Sketch`, `Part` first) with eager metadata + lazy `loadModule` chunk loader (`enabledModes()` filters out unbuilt modes, zero "Coming soon" entries); make `ModeDropdown`, `LeftRail`, `RightRail`, `StatusPill`, `SketchScreen`, `commandCatalog`, and `keymap` aggregate dynamically from mode data; generalize `app/vite.config.ts` `treeshake.moduleSideEffects` regex (`packages[\\/]features[\\/][^\\/]+[\\/]src[\\/]index\.ts$`).
- **Files & areas:** Creates `app/packages/core/src/tools/modes.ts`, `modes.test.ts`, `app/packages/app/src/modes/{registry.ts [HOT:H5],sketchMode.ts,partMode.ts,registry.test.ts}`. Edits `app/packages/core/src/tools/types.ts` `[HOT:H1]`, `app/packages/core/src/index.ts`, `app/packages/ui/src/rails/{modeDropdownModel.ts,ModeDropdown.tsx,ModeDropdownMenu.tsx,useModeDropdown.ts}` `[HOT:H2]`, `LeftRail.tsx` `[HOT:H3]`, `RightRail.tsx` `[HOT:H3]`, `StatusPill.tsx` `[HOT:H3]`, `app/packages/ui/src/shell/{SketchScreen.tsx,sketchScreenTypes.ts}` `[HOT:H4]`, `app/packages/app/src/{modeTabHandlers.ts,modeView/modeViewStore.ts,manifest/index.ts}` `[HOT:H6]`, `commandCatalog.ts` `[HOT:H11]`, `app/packages/input/src/keymap/keymap.ts` `[HOT:H11]`, `app/vite.config.ts` `[HOT:H8]`.
- **Depends on:** `CH-MODE-DES`. **Size:** `L` (~6–8h). **Session & why:** `build agent` — core architectural refactor touching shared core, UI shell, input, and Vite config.
- **Parallel-safe with:** `CH-CADMVP-DEC`, `CH-DOC-SHIPLOP`, `CH-TEST-SAFETY-FUZZ`, `CH-FC-1`.
- **Tests:** `modes.test.ts`, `ModeDropdown.test.tsx`, `rails.test.tsx`, `registry.test.ts`, `npm run check`, `npm run budget`.
- **Frames:** `mode-dropdown-01..04`, `desk-01-sketch-main`, `solid-01-part-rail`. **Live docs updated:** `ARCHITECTURE.md` §4/§6/§8, `design/DESIGN.md` §4/§14/§15, `design/README.md`, `TEST-COVERAGE.md`.

#### `C03` · `CH0-B` — Per-Mode Workspace State & Self-Registering Panel/Session Contract
- **Scope:** Extend `ProjectWorkspace` in `core/src/document/workspace.ts` to store `mode: ModeId` and optional `modeStates?: Readonly<Record<string, WorkspaceJson>>` (tolerant parser, schema 2/3 backward-compatible). Create `toolPanelRegistry.ts` and `sessionHost.ts` so each mode/tool registers its `ToolPanelAdapter`, `CustomNumberPadBridge`, `cancel()`, `onTap()`, `dialogScopeKey`, and `viewChrome` slot declaratively without editing `useSketchAppController.ts`, `composeModelScreen.ts`, `overlayActionArgs.ts`, `SketchScreenPanels.tsx`, `toolPanelState.ts`, or `extraToolAdapters.ts`. After `CH0-B`, adding a new mode or tool touches at most 1 new folder + 1 registry line.
- **Files & areas:** Creates `app/packages/app/src/modes/{sessionHost.ts,sessionHost.test.ts}`, `app/packages/app/src/workspaceState/toolPanelRegistry.ts`. Edits `app/packages/core/src/document/{workspace.ts [HOT:H7],workspace.test.ts}`, `app/packages/app/src/{useSketchAppController.ts,model/composeModelScreen.ts,overlayActionArgs.ts,sketchControllerWiring.ts,panels/SketchScreenPanels.tsx}` `[HOT:H6]`, `app/packages/app/src/workspaceState/{toolPanelState.ts,extraToolAdapters.ts,captureWorkspace.ts,workspaceRestore.ts,workspaceDeps.ts}` `[HOT:H7]`.
- **Depends on:** `CH0-A`. **Size:** `M` (~4–6h). **Session & why:** `build agent` — touches core workspace persistence and app controller wiring.
- **Parallel-safe with:** `CH-CADMVP-DEC`, `CH-DOC-READMES`, `CH-DOC-SHIPLOP`, `CH-TEST-SAFETY-FUZZ`, `CH-FC-1`, `CH-UI-CMD-RECENT`.
- **Tests:** `workspace.test.ts`, `sessionHost.test.ts`, `captureWorkspace.test.ts`, `workspace-restore.spec.ts` (3-project), `npm run check`.
- **Frames:** `project-files-01`, `project-files-02`. **Live docs updated:** `ARCHITECTURE.md` §14, `design/DESIGN.md` §10, `TEST-COVERAGE.md`.

#### `C04` · `CH0-C` — Job Manager & Compute-Worker Contract (`@3da/compute`)
- **Scope:** Implement `AGENTS.md` §2 step 5 (`ARCHITECTURE.md` §19.3 step 7): new package `app/packages/compute/` (`@3da/compute`, imports `core` only) with `protocol.ts` (`JobSpec`, `JobHandle`, lanes `'preview' | 'commit' | 'job'`, transferables), `jobManager.ts` (worker pool, progress callbacks, `Atomics` cancel flag on `SharedArrayBuffer` when `crossOriginIsolated` + `terminate()` fallback for blocking WASM), `resultCache.ts` (memory LRU keyed by `inputHash`, derived data never in undo/autosave), `fakeWorker.ts`. Migrate `features/svg-outputs/src/cncSimulation.worker.ts` & `useCncSimulation.ts` onto `@3da/compute` with byte-identical output and cancel latency `<= 100 ms`; verify `check-budgets.ts` precache & `crossOriginIsolated` offline.
- **Files & areas:** Creates `app/packages/compute/src/{index.ts,protocol.ts,jobManager.ts,resultCache.ts,fakeWorker.ts,jobManager.test.ts}`. Edits `app/{tsconfig.json,vite.config.ts,eslint.config.js}` `[HOT:H8]`, `app/packages/features/svg-outputs/src/{cncSimulation.worker.ts,useCncSimulation.ts}`, `app/packages/app/src/runtime.ts`.
- **Depends on:** `CH0-B`. **Size:** `M` (~5–6h). **Session & why:** `build agent` — new core-level worker infrastructure, ESLint boundary & offline precache critical path.
- **Parallel-safe with:** `CH-CADMVP-DEC`, `CH-DOC-READMES`, `CH-REDRAW-STALE`, `CH-TEST-SAFETY-FUZZ`, `CH-FC-2`, `CH-UI-PART-EMPTY`, `CH-UI-CMD-RECENT`.
- **Tests:** `jobManager.test.ts`, `cncSimulationJob.test.ts`, `useCncSimulation.test.tsx`, `svg-outputs-sim.spec.ts`, `offline-engine.spec.ts`, `lint-boundaries.test.ts`, `npm run budget`.
- **Frames:** none (infrastructure). **Live docs updated:** `ARCHITECTURE.md` §4/§11/§16/§19.3, `TEST-COVERAGE.md`.

#### `C05` · `CH0-D1` — Retained Renderer Remainder: Kernel Edges, Indexed Geometry & Mesh Versions
- **Scope:** Complete `ARCHITECTURE.md` §19.3 rows 4 & 5: use kernel-returned `edgePositionsMm` instead of main-thread `EdgesGeometry`, switch solid meshes from triangle soup to indexed `BufferGeometry` with per-vertex `faceId` attribute/uniform lookup for hover/selection highlighting, and add per-body `meshVersion` + batched tessellation in kernel protocol & `rebuildController.ts`.
- **Files & areas:** Creates `app/packages/render/src/scene/faceHighlightShader.ts` + test. Edits `app/packages/render/src/scene/{worldLook.ts,worldSolids.ts,retainedSolids.ts,worldSceneDiff.ts}` `[HOT:H10]`, `app/packages/kernel/src/protocol/types.ts`, `app/packages/kernel/src/occt-worker/solidIo.ts`, `app/packages/app/src/model/rebuildController.ts`.
- **Depends on:** `CH0-B`. **Size:** `M` (~5–6h). **Session & why:** `build agent` — hot-path render/kernel contract; prerequisite for Mesh Mode & Direct Edit.
- **Parallel-safe with:** `CH-SVG-DES`, `CH-DOC-READMES`, `CH-REDRAW-STALE`, `CH-TEST-SAFETY-FUZZ`, `CH-FC-2`, `CH-UI-PART-EMPTY`, `CH-MEAS-ANGLE`.
- **Tests:** `retainedSolids.test.ts`, `retainedWorldScene.test.ts`, `worldSceneDiff.test.ts`, `occtWorkerKernel.test.ts`, `npm run perf:fixtures`, `npm run perf:frame`.
- **Frames:** `viewport-02-after`, `selection-01`, `selection-02`. **Live docs updated:** `ARCHITECTURE.md` §8/§19.2/§19.3/§19.9, `TEST-COVERAGE.md`.

#### `C06` · `CH0-D2` — Display-Scene & Time-Cursor Model
- **Scope:** Implement `AGENTS.md` §2 step 6 (`ARCHITECTURE.md` §19.3 row 8) right before Motion: add `DisplayScene` (per-body typed-array mesh ref, `mat4` transform, visibility) in `render/src/scene/displayScene.ts` wired into `retainedWorldScene.ts`, plus `TimeCursorStore` in `core/src/store/timeCursor.ts` (ephemeral view state outside undo/autosave). Continuous render loop runs only while playing; scrubbing mutates `mat4` transforms in place with zero React renders and zero geometry rebuilds.
- **Files & areas:** Creates `app/packages/core/src/store/timeCursor.ts`, `timeCursor.test.ts`, `app/packages/render/src/scene/displayScene.ts`, `displayScene.test.ts`. Edits `app/packages/core/src/index.ts`, `app/packages/render/src/scene/{retainedWorldScene.ts,worldSceneDiff.ts}` `[HOT:H10]`, `app/packages/render/src/index.ts`.
- **Depends on:** `CH0-D1`. **Size:** `M` (~4–5h). **Session & why:** `build agent` — hot render & core store path; prerequisite for Motion Mode.
- **Parallel-safe with:** `CH-CAM-DES`, `CH-MOT-DES`, `CH-DOC-READMES`, `CH-TEST-SAFETY-FUZZ`.
- **Tests:** `timeCursor.test.ts`, `displayScene.test.ts`, perf test asserting `0` geometry rebuilds across 100 ticks, `npm run perf:fixtures`.
- **Frames:** none (infrastructure for `motion-01..03`). **Live docs updated:** `ARCHITECTURE.md` §19.2/§19.3/§19.6, `TEST-COVERAGE.md`.

---

### Group B — Mode Thin Slices & Mode Tools (21 Chunks: Mesh FULL M1–M3 -> SVG -> Scan -> CAM -> Motion)

#### Mode 1: Mesh Mode (FULL M1 to M3 — No Placeholders, No "Coming Soon")

#### `C07` · `CH-MESH-1A` — Mesh Data Model (`@3da/mesh`), Schema 4 & STL/3MF Migration
- **Scope:** New core-level `@3da/mesh` package (plain TS, imports `core` only: indexed polygon mesh with face offsets, copy-on-write versions, index remap, `addPrimitive` Cube/Sphere/Cylinder/Plane, `fromTriangles`, export triangulation). Add `BodyNode.geometry?: 'brep' | 'mesh'` + `meshRef`, `meshCommands.ts`, schema `3 -> 4` migration + `meshes/<id>.bin` codec + `schema-4.project.json` golden in `io/`, migrate STL/3MF imports to document-backed mesh bodies, `Convert Part N to mesh…`, Outliner mesh badge.
- **Files & areas:** Creates `app/packages/mesh/src/{index.ts,meshData.ts,primitives.ts,topology.ts,meshData.test.ts}`, `app/packages/core/src/commands/meshCommands.ts`, `app/packages/io/src/project/meshCodec.ts`, `app/packages/io/src/project/golden/schema-4.project.json`. Edits `app/{tsconfig.json,vite.config.ts,eslint.config.js}` `[HOT:H8]`, `app/packages/core/src/document/types.ts` `[HOT:H9]`, `app/packages/io/src/project/{migrations.ts,archive.ts,validateFeatures.ts}` `[HOT:H9]`, `app/packages/app/src/files/importRegistry.ts`, `app/packages/ui/src/outliner/OutlinerPanel.tsx`.
- **Depends on:** `CH0-B`, `CH0-D1`. **Size:** `L` (~6–7h). **Session & why:** `build agent` — new `@3da/mesh` package, schema 4 file format bump, ESLint boundary registration.
- **Parallel-safe with:** `CH-SVG-DES`, `CH-REDRAW-STALE`, `CH-FC-2`, `CH-UI-PART-EMPTY`, `CH-MEAS-ANGLE`.
- **Tests:** `meshData.test.ts`, `migrations.test.ts`, `archive.test.ts`, `stl`/`threemf` round-trip tests, `npm run check`.
- **Frames:** none (data model for `mesh-mode-01`). **Live docs updated:** `ARCHITECTURE.md` §4/§11/§14, `design/mesh-mode/README.md`, `TEST-COVERAGE.md`.

#### `C08` · `CH-MESH-1B` — Mesh Mode Lazy Module, Empty State & Vertex/Edge/Face Selection
- **Scope:** New lazy module `app/packages/features/mesh-mode/` registered in `modes/registry.ts` (`Alt+3`, Mesh live in Mode drop-down). Empty-state hint card (`mesh-mode-01` redrawn), solids dimmed 30% & locked, shared `SelectionBar` (`Body · Vertex 1 · Edge 2 · Face 3 · X-ray`, `Tab` toggle, `Alt+click` edge loop, box select, `Ctrl+A`), instanced vertex/edge/face-centre overlay in `render/src/scene/meshOverlay.ts` using BVH picking, `Add` primitive tool (`Shift+A`). Omit unbuilt Inset/Bevel/Loop-cut/Bridge from live rail.
- **Files & areas:** Creates `app/packages/features/mesh-mode/src/{index.ts,manifest.ts,selection.ts,addPrimitive.ts,MeshEmptyCard.tsx,AddPrimitivePanel.tsx,*.test.ts}`, `app/packages/render/src/scene/{meshOverlay.ts,meshOverlay.test.ts}`, `app/e2e/journeys/mesh-select.spec.ts`. Edits `app/packages/app/src/modes/registry.ts` `[HOT:H5]`, `app/packages/render/src/scene/{retainedWorldScene.ts,worldSceneDiff.ts,solidPickIndex.ts}` `[HOT:H10]`, `design/mesh-mode/mockups/mesh_mode_v2.py`, `design/DESIGN.md` `[HOT:H14]`, `design/README.md` `[HOT:H14]`.
- **Depends on:** `CH-MESH-1A`. **Size:** `L` (~6–7h). **Session & why:** `build agent` — activates Mesh Mode in registry and wires BVH sub-element render/picking overlay.
- **Parallel-safe with:** `CH-SVG-DES`, `CH-SCAN-DES`, `CH-FC-3`, `CH-UI-PART-EMPTY`, `CH-MEAS-ANGLE`.
- **Tests:** Mesh selection conversion unit tests, BVH vertex/edge/face pick tests, `mesh-select.spec.ts` (3 drivers), `npm run budget`, `npm run perf:fixtures`.
- **Frames:** `mesh-mode-01` (redrawn), `mesh-mode-02..05`. **Live docs updated:** `design/DESIGN.md` §4/§15, `design/mesh-mode/README.md`, `design/mode-dropdown/README.md`, `design/README.md`, `TEST-COVERAGE.md`.

#### `C09` · `CH-MESH-2A` — Mesh Extrude Face (Panel v2 & Contract Matrix)
- **Scope:** Implement `extrudeFaces` in `@3da/mesh` (Region/Each, Normal/Z, index remap; 50k-tri main-thread cap / `@3da/compute` worker path above 50k), `features/mesh-mode/src/extrude/` panel v2 (live translucent turquoise preview, orange distance arrow, Enter/OK applies 1 undo & closes to Select, Esc cancels). Flip Mesh rows in `tool-behaviour-contract.spec.ts` to `built`.
- **Files & areas:** Creates `app/packages/mesh/src/{extrudeFaces.ts,extrudeFaces.test.ts}`, `app/packages/features/mesh-mode/src/extrude/*`, `app/e2e/journeys/mesh-extrude.spec.ts`. Edits `app/packages/mesh/src/index.ts`, `app/packages/features/mesh-mode/src/index.ts`, `app/e2e/journeys/matrix/tool-behaviour-contract.spec.ts` `[HOT:H12]`.
- **Depends on:** `CH-MESH-1B`, `CH0-C`. **Size:** `M` (~4–5h). **Session & why:** `build agent` — modifies `@3da/mesh` & contract matrix on Mesh critical path.
- **Parallel-safe with:** `CH-SVG-DES`, `CH-SCAN-DES`, `CH-CAM-DES`, `CH-UI-PART-EMPTY`, `CH-UI-CMD-RECENT`.
- **Tests:** `extrudeFaces.test.ts`, `extrude.golden.test.ts`, `mesh-extrude.spec.ts` (3 drivers), `tool-behaviour-contract.spec.ts`.
- **Frames:** `mesh-mode-06`, `pb-01..03`. **Live docs updated:** `design/DESIGN.md` §4/§15, `design/panel-behaviour/README.md`, `design/README.md`, `TEST-COVERAGE.md`.

#### `C10` · `CH-MESH-2B` — Mesh Subdivide, Merge (`Alt+M`) & Delete
- **Scope:** Complete all remaining M2 Mesh tools: Subdivide (Cuts 1–3, checks 500k warn / 2M hard cap), Merge (`Alt+M`: At centre, At first, By distance `0.01 mm`), Delete (vertex/edge removes incident faces; face removes face; 1-step undo).
- **Files & areas:** Creates `app/packages/mesh/src/{subdivide.ts,mergeVertices.ts,deleteElements.ts,*.test.ts}`, `app/packages/features/mesh-mode/src/{subdivide,merge,delete}/*`, `app/e2e/journeys/mesh-tools.spec.ts`. Edits `app/packages/mesh/src/index.ts`, `app/packages/features/mesh-mode/src/{index.ts,manifest.ts}`.
- **Depends on:** `CH-MESH-2A`. **Size:** `M` (~4–5h). **Session & why:** `build agent` — completes M2 in `@3da/mesh` & `features/mesh-mode` before Scan.
- **Parallel-safe with:** `CH-SVG-DES`, `CH-SCAN-DES`, `CH-CAM-DES`, `CH-DOC-READMES`, `CH-TEST-SAFETY-FUZZ`.
- **Tests:** Pure op + remap unit tests, cap refusal tests, `mesh-tools.spec.ts` (3 drivers).
- **Frames:** `mesh-mode-05`. **Live docs updated:** `design/DESIGN.md` §14/§15, `design/mesh-mode/README.md`, `design/README.md`, `TEST-COVERAGE.md`.

#### `C11` · `CH-MESH-3` — Mesh Boolean (`manifold-3d` C++ WASM in Lazy Compute Worker)
- **Scope:** Add pinned `manifold-3d` (Apache-2.0, verify `license-check.ts`, `licenses/NOTICE.md`, `npm run budget`, offline precache), lazy worker `meshBoolean.worker.ts` on `@3da/compute` (transferable typed arrays), watertight check naming failing body, Union/Subtract/Intersect panel matching `solid-03-mesh-boolean-in-progress`, all-triangle output notice, no mesh+solid mixing. Completes Mesh Mode M1–M3 in full.
- **Files & areas:** Creates `app/packages/features/mesh-mode/src/boolean/{meshBoolean.worker.ts,MeshBooleanPanel.tsx,useMeshBoolean.ts,meshBoolean.test.ts}`, `app/e2e/journeys/mesh-boolean.spec.ts`. Edits `app/package.json` & `app/package-lock.json` `[HOT:H15]`, `app/tools/license-check.ts` `[HOT:H15]`, `licenses/NOTICE.md` `[HOT:H15]`, `app/packages/features/mesh-mode/src/{index.ts,manifest.ts}`.
- **Depends on:** `CH-MESH-2B`, `CH0-C`. **Size:** `M` (~5–6h). **Session & why:** `build agent` — adds C++ WASM dependency, licence/budget verification, and worker precache check.
- **Parallel-safe with:** `CH-SVG-DES`, `CH-SCAN-DES`, `CH-CAM-DES`, `CH-FC-3`, `CH-MEAS-ANGLE`.
- **Tests:** `meshBoolean.test.ts`, `mesh-boolean.spec.ts`, `offline-engine.spec.ts`, `npm run license-check`, `npm run budget`.
- **Frames:** `solid-03-mesh-boolean-in-progress`. **Live docs updated:** `ARCHITECTURE.md` §16/§18 Q19, `design/DESIGN.md` §15, `design/mesh-mode/README.md`, `design/solid-tools/README.md`, `design/README.md`, `TEST-COVERAGE.md`.

#### Mode 2: SVG Mode (Design First -> Thin Slice -> Trace)

#### `C12` · `CH-SVG-DES` — Design: SVG Mode (`design/svg-mode/`) & Redrawn `svg-outputs` Frames
- **Scope:** Create `design/svg-mode/` (README + 4 desktop 1280 × 720 frames: SVG mode rail & Mode drop-down `Alt+4`, active sketch opened in SVG mode with layers & Modify artwork tools, Export for machine / 2.5D simulation inside SVG mode, Trace entry point in SVG mode), redraw affected `design/svg-outputs/` frames to show SVG mode instead of Sketch mode, and document what remains in Sketch mode (`Trim`, `Mirror`, `Project`, `Shapes`).
- **Files & areas:** Creates `design/svg-mode/README.md`, `design/svg-mode/mockups/{svg_mode_v2.py,svg-mode-01..04.html}`. Edits `design/svg-outputs/mockups/svg_outputs_v2.py`, `design/svg-outputs/README.md`, `design/DESIGN.md` `[HOT:H14]`, `design/README.md` `[HOT:H14]`.
- **Depends on:** `CH-MODE-DES`. **Size:** `S` (~2h). **Session & why:** `build agent` (design PR scheduled alongside Mesh M2/M3).
- **Parallel-safe with:** `CH0-D1`, `CH-MESH-1A..3`, `CH-TEST-SAFETY-FUZZ`, `CH-UI-PART-EMPTY`, `CH-MEAS-ANGLE`.
- **Tests:** Render frames with `render_v2.py`; `node tools/privacy-scan.ts origin/main..HEAD`.
- **Frames:** `svg-mode-01..04`, `svg-out-01..11`. **Live docs updated:** `design/svg-mode/README.md`, `design/svg-outputs/README.md`, `design/DESIGN.md`, `design/README.md`.

#### `C13` · `CH-SVG-1` — SVG Mode Thin Slice: Move Artwork, Layers, Machine Export & 2.5D Sim Out of Sketch
- **Scope:** Create lazy module `app/packages/features/svg-mode/` registered in `modes/registry.ts` (`Alt+4`). Reads active/selected `SketchNode` directly (zero second drawing system). Moves Sketch layers, Modify artwork tools (`Offset`, `Hatch fill`, `Stroke to outline`, `Combine regions`), `Import SVG…`/`Export SVG…`, `SVG to extrude`, `Export for machine…`, and `2.5D CNC simulation` into SVG mode's left rail & panels (reusing lazy `features/svg-outputs` chunk). Removes artwork tools from Sketch mode's `ModifyFlyout` (keeping `Trim` and `Mirror` in Sketch). Updates `svg-outputs-*.spec.ts` and `rails.spec.ts`.
- **Files & areas:** Creates `app/packages/features/svg-mode/src/{index.ts,manifest.ts,SvgModeController.tsx,svgMode.test.ts}`, `app/e2e/journeys/svg-mode.spec.ts`. Edits `app/packages/app/src/modes/registry.ts` `[HOT:H5]`, `app/packages/app/src/modes/sketchMode.ts`, `app/packages/app/src/machine/*`, `app/packages/ui/src/rails/ModifyFlyout.tsx`, `app/e2e/journeys/{rails.spec.ts,svg-outputs-*.spec.ts}`.
- **Depends on:** `CH0-B`, `CH0-C`, `CH-SVG-DES`. **Size:** `M` (~5–6h). **Session & why:** `build agent` — moves existing multi-package SVG outputs cleanly into the new SVG mode registry slot.
- **Parallel-safe with:** `CH-SCAN-DES`, `CH-CAM-DES`, `CH-DOC-READMES`, `CH-REDRAW-STALE`, `CH-FC-3`, `CH-UI-PART-EMPTY`, `CH-MEAS-ANGLE`.
- **Tests:** `svgMode.test.ts`, `rails.test.tsx`, `svg-mode.spec.ts`, all `svg-outputs-*.spec.ts`, `npm run check`, `npm run budget`.
- **Frames:** `svg-mode-01..03`, `svg-out-01..11`. **Live docs updated:** `design/DESIGN.md` §4/§14/§15, `design/svg-mode/README.md`, `design/svg-outputs/README.md`, `design/README.md`, `TEST-COVERAGE.md`.

#### `C14` · `CH-SVG-2` — Trace (Image-to-Sketch) in SVG Mode
- **Scope:** Integrate scrubbed `design/trace/` frames updated for SVG mode (`Alt+4`), then implement lazy `app/packages/features/svg-mode/src/trace/` running vectorization (thresholding, contour extraction, Douglas-Peucker, arc/spline fitting) in a `@3da/compute` worker reading `ImageNode` from `project-images`, prompting for two-point scale if `mmPerPixel === null`, previewing live vector paths over the image, and committing plain sketch entities to the active `SketchNode` in one undo step.
- **Files & areas:** Creates `design/trace/{README.md,mockups/*}`, `app/packages/features/svg-mode/src/trace/{trace.worker.ts,traceMath.ts,TracePanel.tsx,traceCommands.ts,*.test.ts}`, `app/e2e/journeys/svg-trace.spec.ts`. Edits `app/packages/features/svg-mode/src/{index.ts,manifest.ts}`, `design/svg-mode/README.md`, `design/DESIGN.md` `[HOT:H14]`, `design/README.md` `[HOT:H14]`.
- **Depends on:** `CH-SVG-1`. **Size:** `M` (~5–6h). **Session & why:** `build agent` — adds compute worker asset (needs precache verification) and SVG mode tool integration.
- **Parallel-safe with:** `CH-SCAN-DES`, `CH-CAM-DES`, `CH-MOT-DES`, `CH-UI-PART-EMPTY`, `CH-UI-CMD-RECENT`.
- **Tests:** `traceMath.test.ts`, `trace.golden.test.ts`, `svg-trace.spec.ts` (3 drivers, scale prompt fallback, undo/redo), `npm run budget`.
- **Frames:** `trace-1-boundary`, `trace-2-*`, `svg-mode-04`. **Live docs updated:** `design/trace/README.md`, `design/svg-mode/README.md`, `design/DESIGN.md`, `design/README.md`, `TEST-COVERAGE.md`.

#### Mode 3: Scan Mode (Design First -> Thin Slice -> Follow-up Tools)

#### `C15` · `CH-SCAN-DES` — Design: Scan Mode (`design/scan-mode/`) & C++ WASM Library ADR
- **Scope:** Create `design/scan-mode/` (README + 4 desktop 1280 × 720 frames: Scan mode empty/import `Alt+5`, point-cloud & scan-mesh inspection with bounding box/crop, Clean/Decimate panel, Convert to Mesh / Section Slice) + ADR `docs/decisions/0002-scan-wasm-library.md` evaluating MIT/Apache/BSD C++ WASM candidates for decimation/reconstruction against licence and WASM budget caps.
- **Files & areas:** Creates `design/scan-mode/README.md`, `design/scan-mode/mockups/{scan_mode_v2.py,scan-mode-01..04.html}`, `docs/decisions/0002-scan-wasm-library.md`. Edits `design/DESIGN.md` `[HOT:H14]`, `design/README.md` `[HOT:H14]`.
- **Depends on:** `CH-MODE-DES`, `CH-MESH-1B`. **Size:** `S` (~2.5h). **Session & why:** `build agent` — settles Scan WASM dependency ADR & mode frames right before `CH-SCAN-1`.
- **Parallel-safe with:** `CH-SVG-1`, `CH-SVG-2`, `CH-PART-SPLIT`, `CH-PART-PAT`.
- **Tests:** Render frames; `node tools/privacy-scan.ts origin/main..HEAD`.
- **Frames:** `scan-mode-01..04`. **Live docs updated:** `design/scan-mode/README.md`, `design/DESIGN.md`, `design/README.md`, `ARCHITECTURE.md` §18.

#### `C16` · `CH-SCAN-1` — Scan Mode Thin Slice: PLY/OBJ/XYZ Import, Point-Cloud Viewer, Crop & Convert to Mesh
- **Scope:** Lazy module `app/packages/features/scan-mode/` registered in `modes/registry.ts` (`Alt+5`). Add `ScanNode` in `core/src/document/types.ts` + schema bump + `scans/<id>.bin` attachment codec in `io/` with hostile-file safety caps (50 MiB, 5M points / 2M tris, 30 s worker parse timeout). Retained `THREE.Points` / scan-mesh layer in `render/src/scene/retainedScans.ts`. First working tools: **Import Scan (PLY/OBJ/XYZ)**, **Box Crop / Outlier Clean** (via `@3da/compute` worker), and **Convert Scan to Mesh Body** (hands off to Mesh mode).
- **Files & areas:** Creates `app/packages/features/scan-mode/src/{index.ts,manifest.ts,scanParser.worker.ts,ScanCropPanel.tsx,*.test.ts}`, `app/packages/io/src/scan/{scanCodec.ts,scanSafety.ts,scanCodec.test.ts}`, `app/packages/render/src/scene/retainedScans.ts`, `app/packages/io/src/project/golden/schema-5.project.json`, `app/e2e/journeys/scan-import-crop.spec.ts`. Edits `app/packages/app/src/modes/registry.ts` `[HOT:H5]`, `app/packages/core/src/document/types.ts` `[HOT:H9]`, `app/packages/io/src/project/{migrations.ts,archive.ts,validateFeatures.ts}` `[HOT:H9]`, `app/packages/render/src/scene/{retainedWorldScene.ts,worldSceneDiff.ts}` `[HOT:H10]`.
- **Depends on:** `CH-SCAN-DES`, `CH-MESH-1B`, `CH0-C`. **Size:** `L` (~6–7h). **Session & why:** `build agent` — touches schema bump, `render/` retained layer, `io/` safety caps, and `modes/registry.ts`.
- **Parallel-safe with:** `CH-CAM-DES`, `CH-MOT-DES`, `CH-UI-ERRORS`, `CH-UI-SETTINGS`.
- **Tests:** `scanCodec.test.ts`, crop unit test, `migrations.test.ts`, `scan-import-crop.spec.ts`, `npm run budget`.
- **Frames:** `scan-mode-01`, `scan-mode-02`. **Live docs updated:** `ARCHITECTURE.md` §14/§15, `design/scan-mode/README.md`, `design/DESIGN.md`, `design/README.md`, `TEST-COVERAGE.md`.

#### `C17` · `CH-SCAN-2` — Scan Decimate & Remesh Tool (C++ WASM)
- **Scope:** Lazy C++ WASM quadric decimation worker on `@3da/compute` + `DecimatePanel` inside `features/scan-mode/src/decimate/` (target triangle count / ratio, live preview, 1-step undo).
- **Files & areas:** Creates `app/packages/features/scan-mode/src/decimate/{decimate.worker.ts,DecimatePanel.tsx,decimate.test.ts}`, `app/e2e/journeys/scan-decimate.spec.ts`. Edits `app/packages/features/scan-mode/src/{index.ts,manifest.ts}`, `app/package.json`, `app/package-lock.json`, `app/tools/license-check.ts`, `licenses/NOTICE.md` `[HOT:H15]`.
- **Depends on:** `CH-SCAN-1`. **Size:** `M` (~4–5h). **Session & why:** `build agent` — C++ WASM dependency + licence/budget verification.
- **Parallel-safe with:** `CH-CAM-DES`, `CH-MOT-DES`, `CH-UI-ERRORS`, `CH-UI-SETTINGS`, `CH-PART-ASM`.
- **Tests:** Decimate reduction & bounding tests, `scan-decimate.spec.ts`, `npm run license-check`, `npm run budget`.
- **Frames:** `scan-mode-03`. **Live docs updated:** `design/scan-mode/README.md`, `design/README.md`, `TEST-COVERAGE.md`.

#### `C18` · `CH-SCAN-3` — Scan Surface Reconstruction & Section Slice to Sketch
- **Scope:** Point-cloud-to-mesh surface reconstruction (C++ WASM via `@3da/compute`) and planar section slice extracting a `SketchNode` polyline/spline loop from a scan or mesh cross-section (`features/scan-mode/src/{reconstruct,slice}/`).
- **Files & areas:** Creates `app/packages/features/scan-mode/src/{reconstruct,slice}/*`, `app/e2e/journeys/scan-slice.spec.ts`. Edits `app/packages/features/scan-mode/src/{index.ts,manifest.ts}`.
- **Depends on:** `CH-SCAN-1`. **Size:** `M` (~5–6h). **Session & why:** `build agent` — WASM surface reconstruction & sketch command integration.
- **Parallel-safe with:** `CH-CAM-DES`, `CH-MOT-DES`, `CH-UI-ERRORS`, `CH-UI-SETTINGS`, `CH-PART-ASM`.
- **Tests:** Reconstruction manifoldness & slice loop tests, `scan-slice.spec.ts`, `npm run check`.
- **Frames:** `scan-mode-04`. **Live docs updated:** `design/scan-mode/README.md`, `design/README.md`, `TEST-COVERAGE.md`.

#### Mode 4: CAM Mode (Design First -> Thin Slice -> Follow-up Tools)

#### `C19` · `CH-CAM-DES` — Design: 3D CAM Mode (`design/cam-mode/`) & C++ WASM Engine ADR
- **Scope:** Create `design/cam-mode/` (README + 5 desktop 1280 × 720 frames: CAM mode `Alt+6` stock/WCS setup on solid body, Tool Library for Carvera Air, 3D Finishing toolpath panel & preview, 3D Adaptive/Pocket Roughing, 3D Material-Removal Simulation & `.nc` post-export) + ADR `docs/decisions/0003-cam-wasm-engine.md` finalizing C++ WASM engine choice (`OpenCAMLib` LGPL-2.1 separate swappable WASM + `Clipper2` WASM sizes vs 12 MB WASM budget).
- **Files & areas:** Creates `design/cam-mode/README.md`, `design/cam-mode/mockups/{cam_mode_v2.py,cam-mode-01..05.html}`, `docs/decisions/0003-cam-wasm-engine.md`. Edits `design/DESIGN.md` `[HOT:H14]`, `design/README.md` `[HOT:H14]`, `ARCHITECTURE.md` §18 item 15.
- **Depends on:** `CH-MODE-DES`. **Size:** `S` (~3h). **Session & why:** `build agent` — resolves open technical ADR (`ARCHITECTURE.md` §18 item 15) and designs CAM mode frames.
- **Parallel-safe with:** `CH-SCAN-1..3`, `CH-PART-SPLIT`, `CH-PART-PAT`.
- **Tests:** Render frames; `node tools/privacy-scan.ts origin/main..HEAD`.
- **Frames:** `cam-mode-01..05`. **Live docs updated:** `design/cam-mode/README.md`, `design/DESIGN.md`, `design/README.md`, `ARCHITECTURE.md` §18.

#### `C20` · `CH-CAM-1` — CAM Mode Thin Slice: Stock Setup, Tool Library, 3D Finishing (C++ WASM) & Carvera Air `.nc` Export
- **Scope:** Lazy module `app/packages/features/cam-mode/` registered in `modes/registry.ts` (`Alt+6`). Add `CamSetup` / `CamOperation` document types (`core/src/document/camTypes.ts`) + schema bump + golden. C++ WASM engine (separate precached `.wasm` asset, `licenses/NOTICE.md`, `license-check.ts`) running in `@3da/compute` worker (progress, SAB `Atomics` cancel, `inputHash` cache). First working tools: **CAM Setup** (stock from solid, WCS, Carvera Air profile, flat/ball/V-bit tools) + **3D Parallel/Waterline Finishing** + toolpath polyline overlay in `render/src/scene/camToolpathLayer.ts` + `.nc` G-code export.
- **Files & areas:** Creates `app/packages/core/src/document/camTypes.ts`, `app/packages/core/src/commands/camCommands.ts`, `app/packages/features/cam-mode/src/{index.ts,manifest.ts,camEngine.worker.ts,CamSetupPanel.tsx,CamFinishingPanel.tsx,gcodePost.ts,*.test.ts}`, `app/packages/render/src/scene/camToolpathLayer.ts`, `app/packages/io/src/project/golden/schema-6.project.json`, `app/e2e/journeys/cam-finishing.spec.ts`. Edits `app/packages/app/src/modes/registry.ts` `[HOT:H5]`, `app/packages/core/src/document/types.ts` `[HOT:H9]`, `app/packages/io/src/project/{migrations.ts,archive.ts,validateFeatures.ts}` `[HOT:H9]`, `app/packages/render/src/scene/{retainedWorldScene.ts,worldSceneDiff.ts}` `[HOT:H10]`, `app/package.json`, `app/package-lock.json`, `app/tools/license-check.ts`, `licenses/NOTICE.md` `[HOT:H15]`.
- **Depends on:** `CH-CAM-DES`, `CH0-C`, `CH0-D1`. **Size:** `L` (~7–8h). **Session & why:** `build agent` — C++ WASM integration, schema bump, render overlay, offline precache & licence gate.
- **Parallel-safe with:** `CH-MOT-DES`, `CH-UI-ERRORS`, `CH-UI-SETTINGS`, `CH-PART-ASM`.
- **Tests:** Cam setup/toolpath golden G-code tests, SAB cancel & cache tests, `cam-finishing.spec.ts`, `npm run license-check`, `npm run budget`, `offline-engine.spec.ts`.
- **Frames:** `cam-mode-01`, `cam-mode-02`, `cam-mode-03`. **Live docs updated:** `ARCHITECTURE.md` §14/§16/§19.4, `design/cam-mode/README.md`, `design/DESIGN.md`, `design/README.md`, `TEST-COVERAGE.md`.

#### `C21` · `CH-CAM-2` — CAM 3D Adaptive / Pocket Roughing Toolpath
- **Scope:** Step-down 3D roughing operation in `features/cam-mode/src/roughing/` using C++ WASM compute worker (stock-aware Z levels, stepover, climb/conventional, helical/ramp lead-in, live polyline preview & `.nc` output).
- **Files & areas:** Creates `app/packages/features/cam-mode/src/roughing/{roughingPanel.tsx,roughingParams.ts,roughing.test.ts}`, `app/e2e/journeys/cam-roughing.spec.ts`. Edits `app/packages/features/cam-mode/src/{index.ts,manifest.ts,camEngine.worker.ts}`, `app/packages/core/src/document/camTypes.ts`.
- **Depends on:** `CH-CAM-1`. **Size:** `M` (~5h). **Session & why:** `build agent` — extends C++ WASM CAM worker & `camTypes.ts`.
- **Parallel-safe with:** `CH-MOT-DES`, `CH-PART-ASM`, `CH-UI-ERRORS`, `CH-UI-SETTINGS`.
- **Tests:** Gouge-free height clearance & G-code tests, `cam-roughing.spec.ts`, `npm run check`.
- **Frames:** `cam-mode-04`. **Live docs updated:** `design/cam-mode/README.md`, `design/README.md`, `TEST-COVERAGE.md`.

#### `C22` · `CH-CAM-3` — CAM 3D Drilling, Contouring & Multi-Setup Post
- **Scope:** Drilling cycles (reading `HoleFeature` centers or picked cylindrical faces), 3D contour passes, and multi-setup WCS post-processing for Carvera Air & GRBL/LinuxCNC.
- **Files & areas:** Creates `app/packages/features/cam-mode/src/drilling/*`, `app/e2e/journeys/cam-drilling.spec.ts`. Edits `app/packages/features/cam-mode/src/{index.ts,manifest.ts,gcodePost.ts}`, `app/packages/core/src/document/camTypes.ts`.
- **Depends on:** `CH-CAM-1`. **Size:** `M` (~4h). **Session & why:** `build agent` — builds on CAM setup & post pipeline.
- **Parallel-safe with:** `CH-MOT-DES`, `CH-PART-ASM`, `CH-UI-ERRORS`, `CH-UI-SETTINGS`.
- **Tests:** Drill cycle & multi-WCS G-code unit tests, `cam-drilling.spec.ts`, `npm run check`.
- **Frames:** `cam-mode-02`, `cam-mode-03`. **Live docs updated:** `design/cam-mode/README.md`, `TEST-COVERAGE.md`.

#### `C23` · `CH-CAM-4` — CAM 3D Material-Removal Simulation Panel
- **Scope:** 3D stock heightfield simulation panel inside `features/cam-mode/src/simulation/` (parses `.nc` G-code, visualizes remaining stock heightfield in 3D, flags gouges & rapid-in-material collisions, scrub player; runs on `@3da/compute` worker and upgrades to `CH-SPEED-GPU` WebGL2 heightfield when enabled).
- **Files & areas:** Creates `app/packages/features/cam-mode/src/simulation/*`, `app/e2e/journeys/cam-simulation.spec.ts`. Edits `app/packages/features/cam-mode/src/{index.ts,manifest.ts}`.
- **Depends on:** `CH-CAM-1`. **Size:** `M` (~5h). **Session & why:** `build agent` — coordinates 3D simulation heightfield & `@3da/compute` worker.
- **Parallel-safe with:** `CH-MOT-DES`, `CH-PART-ASM`, `CH-UI-ERRORS`, `CH-UI-SETTINGS`.
- **Tests:** Simulation accuracy & collision detection tests, `cam-simulation.spec.ts`, `npm run check`.
- **Frames:** `cam-mode-05`. **Live docs updated:** `design/cam-mode/README.md`, `design/README.md`, `TEST-COVERAGE.md`.

#### Mode 5: Motion Mode (Time-Cursor `CH0-D2` -> Design Update -> Thin Slice -> Panels)

#### `C24` · `CH-MOT-DES` — Design Update: Motion as Mode (`Alt+7`) & Data Model Resolution
- **Scope:** Update `design/motion/` frames & `design/motion/README.md` for Motion as its own mode (`Alt+7`) in the Mode drop-down, and resolve document storage (`ProjectDocument.motion` holds undoable joints & keyframes beside `ComponentNode.features`, while poses & `TimeCursorStore` stay view state).
- **Files & areas:** Edits `design/motion/mockups/motion_v2.py` (`motion-01..03`), `design/motion/README.md`, `design/DESIGN.md` §15 `[HOT:H14]`, `design/README.md` `[HOT:H14]`, `ARCHITECTURE.md` §19.6.
- **Depends on:** `CH-MODE-DES`. **Size:** `S` (~1.5h). **Session & why:** `build agent` — resolves `ARCHITECTURE.md` §19.6 vs `design/motion` before Motion code.
- **Parallel-safe with:** `CH0-D2`, `CH-CAM-1..4`, `CH-PART-SPLIT`, `CH-PART-PAT`.
- **Tests:** Render `motion-01..03`; `node tools/privacy-scan.ts origin/main..HEAD`.
- **Frames:** `motion-01..03`. **Live docs updated:** `design/motion/README.md`, `design/DESIGN.md`, `design/README.md`, `ARCHITECTURE.md`.

#### `C25` · `CH-MOT-1` — Motion Mode Thin Slice: Motion Schema, Joint Tool & Live `Pose now`
- **Scope:** Lazy module `app/packages/features/motion-mode/` registered in `modes/registry.ts` (`Alt+7`). Add `ProjectDocument.motion` (`JointNode`, `MotionKeyframe`) + commands + schema bump + golden. Build **Joint tool** (`motion-02`: Fixed, Revolute, Slider; Part A stays, Part B moves; BVH edge/face axis pick; limits Off/On; live `Pose now` driving `DisplayScene` `mat4` transforms with zero kernel rebuilds and zero undo entries).
- **Files & areas:** Creates `app/packages/core/src/document/motionTypes.ts`, `app/packages/core/src/commands/motionCommands.ts`, `app/packages/features/motion-mode/src/{index.ts,manifest.ts,kinematics.ts,JointPanel.tsx,kinematics.test.ts}`, `app/packages/io/src/project/golden/schema-7.project.json`, `app/e2e/journeys/motion-joint.spec.ts`. Edits `app/packages/app/src/modes/registry.ts` `[HOT:H5]`, `app/packages/core/src/document/types.ts` `[HOT:H9]`, `app/packages/io/src/project/{migrations.ts,archive.ts,validateFeatures.ts}` `[HOT:H9]`.
- **Depends on:** `CH0-D2`, `CH-MOT-DES`. **Size:** `L` (~6h). **Session & why:** `build agent` — schema bump, kinematics transforms wired to `DisplayScene`, mode registry.
- **Parallel-safe with:** `CH-UI-ERRORS`, `CH-UI-SETTINGS`, `CH-PART-ASM`.
- **Tests:** Revolute/Slider kinematics & limit tests, `migrations.test.ts`, `motion-joint.spec.ts`, `npm run check`.
- **Frames:** `motion-02-joint-revolute`. **Live docs updated:** `design/DESIGN.md` §14/§15, `design/motion/README.md`, `design/README.md`, `TEST-COVERAGE.md`.

#### `C26` · `CH-MOT-2` — Motion Pose Sliders & Keyframes Panel
- **Scope:** Joints list with per-joint pose sliders and keyframe add/remove buttons (`motion-03`) inside `features/motion-mode/src/joints/`.
- **Files & areas:** Creates `app/packages/features/motion-mode/src/joints/{JointsListPanel.tsx,joints.test.ts}`, `app/e2e/journeys/motion-poses.spec.ts`. Edits `app/packages/features/motion-mode/src/{index.ts,manifest.ts}`.
- **Depends on:** `CH-MOT-1`. **Size:** `M` (~4h). **Session & why:** `build agent` — builds directly on `motion-mode` state.
- **Parallel-safe with:** `CH-PART-PLANE`, `CH-PART-ASM`, `CH-UI-ERRORS`.
- **Tests:** Keyframe command undo/redo tests, `motion-poses.spec.ts`, `npm run check`.
- **Frames:** `motion-03-pose-and-keys`. **Live docs updated:** `design/motion/README.md`, `design/README.md`, `TEST-COVERAGE.md`.

#### `C27` · `CH-MOT-3` — Motion Timeline Playback Panel
- **Scope:** Bottom playback panel (`motion-01`: Play/Pause `Space`, step Left/Right `0.1 s`, Home, Loop, `0.5× / 1× / 2×`, scrub bar, linear interpolation) driving `TimeCursorStore` + `DisplayScene` at 60 fps with zero undo or autosave writes during playback/scrubbing.
- **Files & areas:** Creates `app/packages/features/motion-mode/src/playback/{MotionPlaybackPanel.tsx,playback.ts,playback.test.ts}`, `app/e2e/journeys/motion-playback.spec.ts`. Edits `app/packages/features/motion-mode/src/{index.ts,manifest.ts}`.
- **Depends on:** `CH-MOT-2`. **Size:** `M` (~4h). **Session & why:** `build agent` — real-time playback loop integration with `DisplayScene` & `TimeCursorStore`.
- **Parallel-safe with:** `CH-PART-SHELL`, `CH-PART-SWEEP`, `CH-UI-SETTINGS`.
- **Tests:** Linear interpolation determinism, zero autosave/undo during scrub, `motion-playback.spec.ts`, `npm run perf:frame`.
- **Frames:** `motion-01-timeline-playback`. **Live docs updated:** `design/motion/README.md`, `design/README.md`, `TEST-COVERAGE.md`.

---

### Group C — Remaining Part, Full CAD, Shell UI, Perf & Speed Work (14 Chunks)

#### `C28` · `CH-PART-SPLIT` — Split Body: `Face` & `Body` Cutting Tools (`SP1`)
- **Scope:** Extend `SplitTool` union in `core` with `{ kind: 'face', face: FacePlaneSource, offsetMm }` and `{ kind: 'body', toolBodyId }` (`solid-06-split-body`), update `occt-worker/solidSplit.ts` & `FakeKernel`, `validateSplitFeature` in `io/`, schema bump + golden, and `SplitPanel.tsx` Face/Body pickers.
- **Files & areas:** Creates golden json. Edits `app/packages/core/src/document/types.ts` `[HOT:H9]`, `app/packages/io/src/project/{migrations.ts,archive.ts,validateFeatures.ts}` `[HOT:H9]`, `app/packages/kernel/src/{occt-worker/solidSplit.ts,fake/featureShapes.ts}`, `app/packages/features/split/src/*`, `app/e2e/journeys/split.spec.ts`.
- **Depends on:** `CH0-B` (serialized on `[HOT:H9]`). **Size:** `M` (~4h). **Session & why:** `build agent` — touches OCCT kernel worker & schema bump.
- **Parallel-safe with:** `CH-SCAN-DES`, `CH-CAM-DES`, `CH-MOT-DES`, `CH-UI-ERRORS`, `CH-UI-SETTINGS`.
- **Tests:** Kernel Face/Body split unit tests, `split.spec.ts`, `tool-behaviour-contract.spec.ts`.
- **Frames:** `solid-06-split-body`. **Live docs updated:** `design/solid-tools/README.md`, `design/README.md`, `TEST-COVERAGE.md`.

#### `C29` · `CH-PART-PAT` — Linear Pattern (`SP3`)
- **Scope:** Add `LinearPatternFeature` + schema bump + golden, new lazy `features/pattern/` (`solid-08-linear-pattern`: Direction X/Y/Z/edge/line + flip, Count `<= 200`, Spacing, `Join | New bodies`, preview capped at 20 copies), `occt-worker/solidPattern.ts` + `FakeKernel`, register manifest on Part rail (removes disabled Pattern placeholder).
- **Files & areas:** Creates `app/packages/features/pattern/src/{index.ts,manifest.ts,PatternPanel.tsx,pattern.test.ts}`, `app/packages/kernel/src/occt-worker/solidPattern.ts`, `app/e2e/journeys/linear-pattern.spec.ts`. Edits `app/packages/core/src/document/types.ts` `[HOT:H9]`, `app/packages/io/src/project/{migrations.ts,archive.ts,validateFeatures.ts}` `[HOT:H9]`, `app/packages/kernel/src/{occt-worker/solidRebuildFeatures.ts,fake/featureShapes.ts}`, `app/packages/app/src/modes/partMode.ts`.
- **Depends on:** `CH0-B` (serialized on `[HOT:H9]`). **Size:** `M` (~4–5h). **Session & why:** `build agent` — touches OCCT kernel worker & schema bump.
- **Parallel-safe with:** `CH-CAM-DES`, `CH-MOT-DES`, `CH-UI-ERRORS`, `CH-UI-SETTINGS`.
- **Tests:** Kernel Join/New bodies volume tests, `linear-pattern.spec.ts`, `tool-behaviour-contract.spec.ts`, `solid-tools-on-body.spec.ts`.
- **Frames:** `solid-08-linear-pattern`, `solid-01-part-rail`. **Live docs updated:** `design/DESIGN.md` §15, `design/solid-tools/README.md`, `design/README.md`, `TEST-COVERAGE.md`.

#### `C30` · `CH-PART-PLANE` — Add Plane (`Offset` & `Angle`) + Matrix `added-plane` Place
- **Scope:** Implement approved `design/add-plane/` (`plane-01..04`): extend `PlaneSource` with `'angle'` + schema bump + golden, `addPlaneCommand`/`updatePlaneCommand`, angled plane resolution in `features/sketch-on-face/src/resolve.ts`, lazy `features/add-plane/`, live `Add plane…` in `NewSketchPanel` & Outliner `+`, `PLACES` row `added-plane` in `e2e/journeys/matrix/places.ts`, and redraw `sketch-16`.
- **Files & areas:** Creates `app/packages/features/add-plane/src/*`, `app/e2e/journeys/add-plane.spec.ts`. Edits `app/packages/core/src/document/types.ts` `[HOT:H9]`, `app/packages/core/src/commands/sketchCommands.ts`, `app/packages/io/src/project/{migrations.ts,archive.ts,validateFeatures.ts}` `[HOT:H9]`, `app/packages/features/sketch-on-face/src/resolve.ts`, `app/e2e/journeys/matrix/places.ts` `[HOT:H12]`, `design/sketch/mockups/sketch_v2.py`.
- **Depends on:** `CH0-B` (serialized on `[HOT:H9]`). **Size:** `M` (~4–5h). **Session & why:** `build agent` — schema bump + matrix `PLACES` expansion.
- **Parallel-safe with:** `CH-MOT-2`, `CH-UI-ERRORS`, `CH-UI-SETTINGS`.
- **Tests:** Offset/angle/face-follow/amber-warning tests, `add-plane.spec.ts`, `sketch-tools-by-place.spec.ts` on `added-plane`.
- **Frames:** `plane-01..04`, `sketch-16` (redrawn). **Live docs updated:** `design/add-plane/README.md`, `design/DESIGN.md` §8/§15, `design/README.md`, `TEST-COVERAGE.md`.

#### `C31` · `CH-PART-ASM` — Assembly Container UI (Nested Components, Reparenting, Active Scoping)
- **Scope:** Implement approved `design/assembly/` (`asm-01..03`): `NewComponentCard`, drag-to-reparent & `Move to…` command across nested `ComponentNode`s, `Active` badge in Outliner, `StatusPill` active component name, and `FeaturesPanel` timeline scoped to `activeComponentId`.
- **Files & areas:** Creates `app/packages/ui/src/outliner/NewComponentCard.tsx`, `app/e2e/journeys/assembly-container.spec.ts`. Edits `app/packages/core/src/commands/treeCommands.ts`, `app/packages/features/3d-view/src/outliner/*`, `app/packages/ui/src/outliner/OutlinerPanel.tsx`, `app/packages/app/src/outliner/useOutliner.tsx`.
- **Depends on:** `CH0-B`. **Size:** `M` (~4h). **Session & why:** `build agent` — touches Outliner tree commands & active component scoping.
- **Parallel-safe with:** `CH-SCAN-2`, `CH-SCAN-3`, `CH-CAM-2..4`, `CH-MOT-1..2`, `CH-UI-ERRORS`.
- **Tests:** Reparenting cycle checks, undo/redo, `assembly-container.spec.ts`.
- **Frames:** `asm-01..03`. **Live docs updated:** `design/assembly/README.md`, `design/README.md`, `TEST-COVERAGE.md`.

#### `C32` · `CH-PART-SHELL` — Shell & Draft Solid Tools (Design First + Build)
- **Scope:** Draw `solid-11-shell-panel` & `solid-12-draft-panel` in `design/solid-tools/`, then add `ShellFeature` & `DraftFeature` + schema bump + `occt-worker/solidShellDraft.ts` + `FakeKernel` + lazy `features/shell/` & `features/draft/` (removes disabled Shell placeholder).
- **Files & areas:** Creates `design/solid-tools/mockups/solid-11..12.html`, `app/packages/features/{shell,draft}/src/*`, `app/packages/kernel/src/occt-worker/solidShellDraft.ts`, `app/e2e/journeys/shell-draft.spec.ts`. Edits `app/packages/core/src/document/types.ts` `[HOT:H9]`, `app/packages/io/src/project/{migrations.ts,archive.ts,validateFeatures.ts}` `[HOT:H9]`, `app/packages/app/src/modes/partMode.ts`.
- **Depends on:** `CH0-B` (serialized on `[HOT:H9]`). **Size:** `M` (~5h). **Session & why:** `build agent` — OCCT shell/draft kernel work + schema bump.
- **Parallel-safe with:** `CH-MOT-3`, `CH-UI-ERRORS`, `CH-UI-SETTINGS`.
- **Tests:** Kernel volume sanity check, `shell-draft.spec.ts`, `tool-behaviour-contract.spec.ts`.
- **Frames:** `solid-11-shell-panel`, `solid-12-draft-panel`, `solid-01-part-rail`. **Live docs updated:** `design/solid-tools/README.md`, `design/DESIGN.md`, `design/README.md`, `TEST-COVERAGE.md`.

#### `C33` · `CH-PART-SWEEP` — Sweep & Loft Solid Tools (Design First + Build)
- **Scope:** Draw `solid-13-sweep-panel` & `solid-14-loft-panel` in `design/solid-tools/`, then add `SweepFeature` & `LoftFeature` + schema bump + `occt-worker/solidSweepLoft.ts` + lazy `features/sweep/` & `features/loft/`.
- **Files & areas:** Creates `design/solid-tools/mockups/solid-13..14.html`, `app/packages/features/{sweep,loft}/src/*`, `app/packages/kernel/src/occt-worker/solidSweepLoft.ts`, `app/e2e/journeys/sweep-loft.spec.ts`. Edits `app/packages/core/src/document/types.ts` `[HOT:H9]`, `app/packages/io/src/project/{migrations.ts,archive.ts,validateFeatures.ts}` `[HOT:H9]`, `app/packages/app/src/modes/partMode.ts`.
- **Depends on:** `CH0-B` (serialized on `[HOT:H9]`). **Size:** `L` (~6h). **Session & why:** `build agent` — OCCT B-rep sweep/loft + schema bump.
- **Parallel-safe with:** `CH-MOT-3`, `CH-UI-SETTINGS`.
- **Tests:** Real OCCT sweep/loft volume & face tests, `sweep-loft.spec.ts`, `tool-behaviour-contract.spec.ts`.
- **Frames:** `solid-13-sweep-panel`, `solid-14-loft-panel`. **Live docs updated:** `design/solid-tools/README.md`, `design/DESIGN.md`, `design/README.md`, `TEST-COVERAGE.md`.

#### `C34` · `CH-PART-CIRC` — Circular Pattern & Mirror Body (Design First + Build)
- **Scope:** Draw `solid-15-circular-pattern` & `solid-16-mirror-body` in `design/solid-tools/`, then add `CircularPatternFeature` & `MirrorBodyFeature` + schema bump + `occt-worker` ops + lazy `features/circular-pattern/` & `features/mirror-body/`.
- **Files & areas:** Creates `design/solid-tools/mockups/solid-15..16.html`, `app/packages/features/{circular-pattern,mirror-body}/src/*`, `app/e2e/journeys/circular-mirror.spec.ts`. Edits `app/packages/core/src/document/types.ts` `[HOT:H9]`, `app/packages/io/src/project/{migrations.ts,archive.ts,validateFeatures.ts}` `[HOT:H9]`, `app/packages/kernel/src/occt-worker/*`, `app/packages/app/src/modes/partMode.ts`.
- **Depends on:** `CH-PART-PAT`. **Size:** `M` (~4h). **Session & why:** `build agent` — OCCT kernel ops + schema bump.
- **Parallel-safe with:** `CH-UI-SETTINGS`, `CH-PERF-CI`.
- **Tests:** Kernel transform & fuse volume tests, `circular-mirror.spec.ts`, `tool-behaviour-contract.spec.ts`.
- **Frames:** `solid-15-circular-pattern`, `solid-16-mirror-body`. **Live docs updated:** `design/solid-tools/README.md`, `design/DESIGN.md`, `design/README.md`, `TEST-COVERAGE.md`.

#### `C35` · `CH-CAD-CONSTRUCT` — Construct Beyond `K`: Construction Axes & Points (Design First + Build)
- **Scope:** Create `design/construct/` (README + 3 frames: Axis through 2 points / edge / cylinder, Point at vertex / intersection / mid-edge, Outliner rows), then implement `AxisSource` & construction point nodes/commands + lazy `features/construct/`.
- **Files & areas:** Creates `design/construct/{README.md,mockups/*}`, `app/packages/features/construct/src/*`, `app/e2e/journeys/construct-axes.spec.ts`. Edits `app/packages/core/src/document/types.ts` `[HOT:H9]`, `app/packages/io/src/project/{migrations.ts,validateFeatures.ts}` `[HOT:H9]`, `app/packages/app/src/modes/partMode.ts`.
- **Depends on:** `CH-PART-PLANE`. **Size:** `M` (~4h). **Session & why:** `build agent` — extends `AxisNode` persistence & plane/revolve axis pickers.
- **Parallel-safe with:** `CH-UI-SETTINGS`, `CH-PERF-CI`.
- **Tests:** Axis/point resolve & Revolve axis pick tests, `construct-axes.spec.ts`.
- **Frames:** `construct-01..03`. **Live docs updated:** `design/construct/README.md`, `design/DESIGN.md`, `design/README.md`, `TEST-COVERAGE.md`.

#### `C36` · `CH-CAD-DIRECT` — Direct Editing: Face Push/Pull, Move Face/Edge & Broken-Ref Re-pick (`AGENTS.md` §2 Step 4)
- **Scope:** Create `design/direct-edit/` (`edit-01..04`: Face Push/Pull switch, Move face/edge via gizmo, Broken-reference `Pick again` error card, Imported mesh parity), then implement `DirectEditFeature` + OCCT local offset/move-face ops + lazy `features/direct-edit/` reusing `CH0-D1` & Mesh BVH sub-element picking.
- **Files & areas:** Creates `design/direct-edit/{README.md,mockups/*}`, `app/packages/features/direct-edit/src/*`, `app/packages/kernel/src/occt-worker/solidDirectEdit.ts`, `app/e2e/journeys/direct-edit.spec.ts`. Edits `app/packages/core/src/document/types.ts` `[HOT:H9]`, `app/packages/io/src/project/{migrations.ts,validateFeatures.ts}` `[HOT:H9]`, `app/packages/app/src/modes/partMode.ts`.
- **Depends on:** `CH0-D1`, `CH-MESH-1B`. **Size:** `L` (~6–7h). **Session & why:** `build agent` — OCCT B-rep local operations + schema bump + sub-element picking integration.
- **Parallel-safe with:** `CH-PERF-CI`, `CH-SPEED-GPU`.
- **Tests:** Kernel push/pull & broken-ref re-pick tests, `direct-edit.spec.ts`, `tool-behaviour-contract.spec.ts`.
- **Frames:** `edit-01..04`. **Live docs updated:** `design/direct-edit/README.md`, `design/DESIGN.md`, `design/README.md`, `TEST-COVERAGE.md`.

#### `C37` · `CH-UI-ERRORS` — Errors, Recovery Modals & Local Diagnostics Share
- **Scope:** Implement approved `design/errors/` (`err-01..05`): scrubbed OPFS ring-buffer log (`<= 200 entries / 64 KiB`), canvas-only screenshot capture, rebuild-failed banner (`Retry`, `Edit`, `Diagnostics…`), kernel crash/storage-full/corrupt-file recovery modals, and local Diagnostics Share/Copy/Download modal inside lazy `features/errors/`.
- **Files & areas:** Creates `app/packages/io/src/storage/{diagnosticsLog.ts,diagnosticsLog.test.ts}`, `app/packages/features/errors/src/*`, `app/e2e/journeys/errors-diagnostics.spec.ts`. Edits `app/packages/ui/src/shell/{RecoveryPrompt.tsx,StorageFullBanner.tsx}`, `app/packages/app/src/panels/LazyPanels.tsx`.
- **Depends on:** `CH0-B`. **Size:** `M` (~4h). **Session & why:** `build agent` — integrates OPFS ring buffer & canvas-only privacy-safe screenshot across shell/io/kernel errors.
- **Parallel-safe with:** `CH-SCAN-1..3`, `CH-CAM-1..4`, `CH-MOT-1..3`, `CH-PART-*`.
- **Tests:** Ring-buffer cap & path scrubbing unit tests, `errors-diagnostics.spec.ts`, `npm run budget`.
- **Frames:** `err-01..05`. **Live docs updated:** `design/errors/README.md`, `design/DESIGN.md` §13, `design/README.md`, `ARCHITECTURE.md` §17, `TEST-COVERAGE.md`.

#### `C38` · `CH-UI-SETTINGS` — Settings Storage & Diagnostics Panel + Update Prompt Polish
- **Scope:** Implement approved `design/settings/` (`set-01..03`): `Storage & diagnostics…` panel (`navigator.storage.estimate()`, project/snapshot counts, last `.3da` export time, `Export log (.json)`, `Open Diagnostics…`) and polish `Update available` wording (`Later | Save & update`) in `UpdatePrompt.tsx`.
- **Files & areas:** Creates `app/packages/ui/src/popups/{StorageDiagnosticsPanel.tsx,StorageDiagnosticsPanel.test.tsx}`, `app/e2e/journeys/settings-storage.spec.ts`. Edits `app/packages/ui/src/popups/SettingsMenu.tsx`, `app/packages/ui/src/shell/UpdatePrompt.tsx`, `app/packages/app/src/files/useProjectFiles.ts`.
- **Depends on:** `CH-UI-ERRORS`. **Size:** `S` (~3h). **Session & why:** `build agent` — wires storage estimates and `CH-UI-ERRORS` log export.
- **Parallel-safe with:** `CH-SCAN-*`, `CH-CAM-*`, `CH-MOT-*`, `CH-PART-*`.
- **Tests:** `StorageDiagnosticsPanel.test.tsx`, `SettingsMenu.test.tsx`, `settings-storage.spec.ts`.
- **Frames:** `set-01..03`. **Live docs updated:** `design/settings/README.md`, `design/README.md`, `TEST-COVERAGE.md`.

#### `C39` · `CH-PERF-CI` — Activate Long-Running Perf Harness in CI & Baseline Ratchet
- **Scope:** Enable enforced perf harness in `.github/workflows/ci.yml` (`npm run perf:fixtures` + `npm run perf:frame` without `continue-on-error: true`), add regression thresholds in `e2e/perf/`, and update `ARCHITECTURE.md` §16/§19.9 with measured numbers and ratcheted caps.
- **Files & areas:** Edits `.github/workflows/ci.yml`, `app/e2e/perf/{frameTime.perf.spec.ts,sceneCost.perf.test.ts,solverTime.perf.test.ts}`, `ARCHITECTURE.md` `[HOT:H14]`.
- **Depends on:** `CH0-D1`, `CH0-D2`. **Size:** `S` (~2–3h). **Session & why:** `build agent` — modifies CI workflow and sets perf ratchet caps.
- **Parallel-safe with:** `CH-PART-CIRC`, `CH-CAD-CONSTRUCT`, `CH-CAD-DIRECT`, `CH-UI-SETTINGS`.
- **Tests:** `npm run perf:fixtures`, `npm run perf:frame`. **Frames:** none. **Live docs updated:** `ARCHITECTURE.md` §16/§19.9, `DEV-WORKFLOW.md` §8.

#### `C40` · `CH-SPEED-SOLVER` — Sketch Solver Web Worker (Harness-Gated)
- **Scope:** **Run ONLY if `CH-PERF-CI` shows main-thread `planegcs` p95 > 10 ms or median > 5 ms.** Implement `solveAsync` in `sketch/src/solver/planegcs-worker/` on `@3da/compute`, keep main-thread sync solver as test oracle, migrate committed solves -> tool previews -> rAF-throttled idle drag.
- **Files & areas:** Creates `app/packages/sketch/src/solver/planegcs-worker/{worker.ts,asyncSolver.ts,asyncSolver.test.ts}`. Edits `app/tsconfig.worker.json`, `app/packages/app/src/runtimeSolver.ts`, `app/packages/features/close-gap/src/merge/solvedDrag.ts`.
- **Depends on:** `CH0-C`, `CH-PERF-CI`. **Size:** `M` (~5h). **Session & why:** `build agent` — workerizes `planegcs` WASM & verifies initial-load JS + parity oracle.
- **Parallel-safe with:** `CH-SPEED-GPU`.
- **Tests:** Sync-vs-async oracle parity tests, `solverTime.perf.test.ts`, `npm run check`, `npm run budget`. **Frames:** none. **Live docs updated:** `ARCHITECTURE.md` §16/§19.3/§19.9, `TEST-COVERAGE.md`.

#### `C41` · `CH-SPEED-GPU` — GPU WebGL2 Heightfield Stock Removal Worker (Harness-Gated)
- **Scope:** **Run ONLY if `CH-PERF-CI` shows CPU heightfield simulation exceeds 50 ms budget.** Implement WebGL2 `OffscreenCanvas` render-to-texture heightfield kernel inside `@3da/compute` worker, keeping CPU heightfield fallback when unavailable (zero WebGPU dependency).
- **Files & areas:** Creates `app/packages/features/cam-mode/src/simulation/{gpuHeightfield.ts,gpuHeightfield.test.ts}`. Edits `app/packages/features/cam-mode/src/simulation/*`, `app/packages/features/svg-outputs/src/cncSimHeightfield.ts`.
- **Depends on:** `CH0-C`, `CH-CAM-4`, `CH-PERF-CI`. **Size:** `M` (~5h). **Session & why:** `build agent` — GPU WebGL2 `OffscreenCanvas` compute & CPU parity check.
- **Parallel-safe with:** `CH-SPEED-SOLVER`, `CH-CAD-DIRECT`.
- **Tests:** CPU-vs-WebGL2 heightfield parity within `0.02 mm`, `npm run check`, `npm run budget`. **Frames:** `cam-mode-05`, `svg-out-06`. **Live docs updated:** `ARCHITECTURE.md` §19.3/§19.4, `TEST-COVERAGE.md`.

---

### Group D — 12 Isolated Chunks for Docs Agent (4) & Cloud Agent (8)

#### `C42` · `CH-CADMVP-DEC` — `.cadmvp` Import Decision ADR (`Docs agent`)
- **Scope:** Record formal decision **NO `.cadmvp` import** and close `ARCHITECTURE.md` §18 item 7.
- **Files & areas:** Creates `docs/decisions/0001-no-cadmvp-import.md`. Edits `ARCHITECTURE.md` `[HOT:H14]`.
- **Depends on:** none. **Size:** `S` (~0.5h). **Session & why:** `Docs agent` — pure docs ADR, zero app code.
- **Parallel-safe with:** ALL Wave 0–2 code chunks. **Tests:** `node tools/privacy-scan.ts origin/main..HEAD`. **Frames:** none. **Live docs updated:** `ARCHITECTURE.md` §18.

#### `C43` · `CH-DOC-READMES` — Missing Design READMEs & Registry Sync (`Docs agent`)
- **Scope:** Create missing `design/svg/README.md` & `design/motion/README.md` and sync `design/README.md` built statuses for landed features.
- **Files & areas:** Creates `design/svg/README.md`, `design/motion/README.md`. Edits `design/README.md` `[HOT:H14]`.
- **Depends on:** none (after active doc pass PR). **Size:** `S` (~1h). **Session & why:** `Docs agent` — design docs hygiene, zero app code.
- **Parallel-safe with:** `CH0-A`, `CH0-B`, `CH0-C`, `CH0-D1`, `CH-MESH-1A`. **Tests:** `node tools/privacy-scan.ts origin/main..HEAD`. **Frames:** none. **Live docs updated:** `design/svg/README.md`, `design/motion/README.md`, `design/README.md`.

#### `C44` · `CH-DOC-SHIPLOP` — Sync `DEV-WORKFLOW.md` & `TESTING.md` (`Docs agent`)
- **Scope:** Update `DEV-WORKFLOW.md` (two-stage Ship Loop without preview, generic `"Who handles what"`, retry ladder, remove automatic cloud-agent fallback switch) and `TESTING.md` (remove physical-phone-only manual airplane-mode check lines while keeping automated `inner-screen-touch`/`pen` tests). Do NOT edit `AGENTS.md`.
- **Files & areas:** Edits `DEV-WORKFLOW.md` `[HOT:H14]`, `TESTING.md` `[HOT:H14]`.
- **Depends on:** none. **Size:** `S` (~1h). **Session & why:** `Docs agent` — pure repo policy docs sync.
- **Parallel-safe with:** ALL Wave 0–2 code chunks. **Tests:** `node tools/privacy-scan.ts origin/main..HEAD`. **Frames:** none. **Live docs updated:** `DEV-WORKFLOW.md`, `TESTING.md`.

#### `C45` · `CH-REDRAW-STALE` — Redraw Stale Design Mockups (`Docs agent`)
- **Scope:** Redraw `solid-09-hole-panel`, `sketch-15`, `sketch-16`, `extrude-01`, `extrude-02` in `design/*/mockups/` and clear from `design/README.md` `"Frames to redraw"`.
- **Files & areas:** Edits `design/solid-tools/mockups/solid_tools_v2.py`, `design/sketch/mockups/sketch_v2.py`, `design/extrude/mockups/extrude_v2.py`, `design/README.md` `[HOT:H14]`.
- **Depends on:** none. **Size:** `S` (~1.5h). **Session & why:** `Docs agent` — mockup generator/HTML redraw only.
- **Parallel-safe with:** `CH0-C`, `CH0-D1`, `CH-MESH-1A`, `CH-SVG-1`. **Tests:** `render_v2.py --size 1280x720 --scale 1`, `privacy-scan`. **Frames:** `solid-09`, `sketch-15`, `sketch-16`, `extrude-01`, `extrude-02`. **Live docs updated:** `design/README.md`.

#### `C46` · `CH-TEST-SAFETY-FUZZ` — Hostile Import & Degenerate Geometry Test Hardening (`Cloud agent`)
- **Scope:** Pure test-only additions (`<= 220` lines): hostile zip/XML/ratio fuzz in `io/src/safety/caps.test.ts`, hostile workspace keys/NaN in `core/src/document/workspace.test.ts`, and new `sketch/src/geometry/degenerate.test.ts`.
- **Files & areas:** Creates `app/packages/sketch/src/geometry/degenerate.test.ts`. Edits `app/packages/io/src/safety/caps.test.ts`, `app/packages/core/src/document/workspace.test.ts`, `TEST-COVERAGE.md` `[HOT:H14]`.
- **Depends on:** none. **Size:** `S` (~1.5h, ~220 lines). **Session & why:** `Cloud agent` — isolated test-only PR, zero hot files.
- **Parallel-safe with:** ALL Wave 0–2 chunks (avoid concurrent `workspace.test.ts` edits with `CH0-B`). **Tests:** `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test`, `privacy-scan`. **Frames:** none. **Live docs updated:** `TEST-COVERAGE.md`.

#### `C47` · `CH-TEST-OFFSET-CHECK` — Frame-Check Scenario for `sketch-tools-04-offset` (`Cloud agent`)
- **Scope:** Add `runSketchTools04OffsetScenario` in `app/e2e/frame-check/scenarios/sketchTools.ts` (`<= 180` lines) + 1 registry entry.
- **Files & areas:** Creates `app/e2e/frame-check/scenarios/sketchTools.ts`. Edits `app/e2e/frame-check/registry.ts` `[HOT:H13]`, `design/sketch-tools/README.md`, `design/README.md` `[HOT:H14]`, `TEST-COVERAGE.md` `[HOT:H14]`.
- **Depends on:** none. **Size:** `S` (~1h, ~180 lines). **Session & why:** `Cloud agent` — small isolated scenario file + 1 registry entry.
- **Parallel-safe with:** ALL `build agent` chunks (serialized ahead of `CH-FC-1` on `registry.ts`). **Tests:** `npm run check`, `npm run frame-check -- sketch-tools-04-offset`. **Frames:** `sketch-tools-04-offset`. **Live docs updated:** `design/sketch-tools/README.md`, `design/README.md`, `TEST-COVERAGE.md`.

#### `C48` · `CH-FC-1` — Frame-Check Scenarios Batch 1 (`Cloud agent`)
- **Scope:** Add scenarios (`<= 240` lines) for `project-files-01/02`, `timeline-01`, `selection-01/02`, `extrude-01/02`.
- **Files & areas:** Creates `app/e2e/frame-check/scenarios/projectTimeline.ts`. Edits `app/e2e/frame-check/registry.ts` `[HOT:H13]`, `design/README.md` `[HOT:H14]`, `TEST-COVERAGE.md` `[HOT:H14]`.
- **Depends on:** `CH-TEST-OFFSET-CHECK`. **Size:** `S` (~1.5h, ~240 lines). **Session & why:** `Cloud agent` — isolated e2e scenario file.
- **Parallel-safe with:** `CH0-A`, `CH0-B`, `CH0-C`, `CH0-D1`. **Tests:** `npm run check`, `npm run frame-check`. **Frames:** `project-files-01/02`, `timeline-01`, `selection-01/02`, `extrude-01/02`. **Live docs updated:** `design/README.md`, `TEST-COVERAGE.md`.

#### `C49` · `CH-FC-2` — Frame-Check Scenarios Batch 2 (`Cloud agent`)
- **Scope:** Add scenarios (`<= 240` lines) for `desktop-extras-01..03`, `feature-audit-01/02`, `svg-01..03`.
- **Files & areas:** Creates `app/e2e/frame-check/scenarios/menusAndSvg.ts`. Edits `app/e2e/frame-check/registry.ts` `[HOT:H13]`, `design/README.md` `[HOT:H14]`, `TEST-COVERAGE.md` `[HOT:H14]`.
- **Depends on:** `CH-FC-1`. **Size:** `S` (~1.5h, ~240 lines). **Session & why:** `Cloud agent` — isolated e2e scenario file.
- **Parallel-safe with:** `CH0-C`, `CH0-D1`, `CH-MESH-1A`. **Tests:** `npm run check`, `npm run frame-check`. **Frames:** `desktop-extras-01..03`, `feature-audit-01/02`, `svg-01..03`. **Live docs updated:** `design/README.md`, `TEST-COVERAGE.md`.

#### `C50` · `CH-FC-3` — Frame-Check Scenarios Batch 3 (`Cloud agent`)
- **Scope:** Add scenarios (`<= 240` lines) for `viewport-02-after`, `view-sync-01..03`, `move-gizmo-01/02`, `view-cube-01`.
- **Files & areas:** Creates `app/e2e/frame-check/scenarios/view3d.ts`. Edits `app/e2e/frame-check/registry.ts` `[HOT:H13]`, `design/README.md` `[HOT:H14]`, `TEST-COVERAGE.md` `[HOT:H14]`.
- **Depends on:** `CH-FC-2`. **Size:** `S` (~1.5h, ~240 lines). **Session & why:** `Cloud agent` — isolated e2e scenario file.
- **Parallel-safe with:** `CH-MESH-1B`, `CH-MESH-3`, `CH-SVG-1`. **Tests:** `npm run check`, `npm run frame-check`. **Frames:** `viewport-02-after`, `view-sync-01..03`, `move-gizmo-01/02`, `view-cube-01`. **Live docs updated:** `design/README.md`, `TEST-COVERAGE.md`.

#### `C51` · `CH-UI-PART-EMPTY` — Part-Mode Non-Blocking Empty-State Hint Card (`Cloud agent`)
- **Scope:** Implement `part-01-empty-state` (`Switch to Sketch`, `Open / Import…`) in `PartEmptyCard.tsx` (`<= 220` lines).
- **Files & areas:** Creates `app/packages/ui/src/model/{PartEmptyCard.tsx,PartEmptyCard.test.tsx}`, `app/e2e/journeys/part-empty.spec.ts`. Edits `app/packages/ui/src/model/index.ts`, `app/packages/app/src/model/ModelWorkspaceChrome.tsx`, `design/README.md` `[HOT:H14]`, `TEST-COVERAGE.md` `[HOT:H14]`.
- **Depends on:** `CH0-B`. **Size:** `S` (~2h, ~220 lines). **Session & why:** `Cloud agent` — single isolated UI component + tests, zero hot files.
- **Parallel-safe with:** `CH0-C`, `CH0-D1`, `CH-MESH-1A..2A`, `CH-SVG-1..2`. **Tests:** `PartEmptyCard.test.tsx`, `part-empty.spec.ts`, `npm run check`. **Frames:** `part-01-empty-state`. **Live docs updated:** `design/part-mode/README.md`, `design/README.md`, `TEST-COVERAGE.md`.

#### `C52` · `CH-UI-CMD-RECENT` — Command Search `RECENT` & Disabled-Reason Rows (`Cloud agent`)
- **Scope:** Implement `cmd-01-search` & `cmd-02-search-results-disabled` (up to 3 session-only `RECENT` commands, disabled reason rows, `'No matching commands'`, `<= 260` lines).
- **Files & areas:** Creates `app/packages/ui/src/popups/CommandSearch.test.tsx`, `app/e2e/journeys/command-search.spec.ts`. Edits `app/packages/ui/src/popups/{CommandSearch.tsx,popups.css}`, `app/packages/app/src/sketchControllerWiring.ts`, `design/README.md` `[HOT:H14]`, `TEST-COVERAGE.md` `[HOT:H14]`.
- **Depends on:** `CH0-B`. **Size:** `S` (~2h, ~260 lines). **Session & why:** `Cloud agent` — isolated popup component + tests.
- **Parallel-safe with:** `CH0-C`, `CH-MESH-2A`, `CH-SVG-2`, `CH-PART-*`. **Tests:** `CommandSearch.test.tsx`, `command-search.spec.ts`, `npm run check`. **Frames:** `cmd-01-search`, `cmd-02-search-results-disabled`. **Live docs updated:** `design/command-search/README.md`, `design/README.md`, `TEST-COVERAGE.md`.

#### `C53` · `CH-MEAS-ANGLE` — Line-to-Line Angle Measurement (`Cloud agent`)
- **Scope:** Implement `measure-05-angle` (amber angle arc + degree readout between two picked sketch lines or 3D edges, `<= 260` lines).
- **Files & areas:** Creates `app/packages/app/src/measure/{measureAngle.ts,measureAngle.test.ts}`. Edits `app/packages/app/src/measure/measureGeometry.ts`, `app/packages/ui/src/overlays/MeasureOverlay.tsx`, `app/e2e/journeys/measure.spec.ts`, `design/README.md` `[HOT:H14]`, `TEST-COVERAGE.md` `[HOT:H14]`.
- **Depends on:** `CH0-B`. **Size:** `S` (~2h, ~260 lines). **Session & why:** `Cloud agent` — isolated `measure/` math & overlay.
- **Parallel-safe with:** `CH0-D1`, `CH-MESH-1A..3`, `CH-SVG-1`, `CH-UI-PART-EMPTY`. **Tests:** `measureAngle.test.ts`, `MeasureOverlay.test.tsx`, `measure.spec.ts`, `npm run check`. **Frames:** `measure-05-angle`. **Live docs updated:** `design/measure/README.md`, `design/DESIGN.md` §15, `design/README.md`, `TEST-COVERAGE.md`.

---

## 4. Chunk-by-Chunk Overlap Matrix (53 × 53)

Legend: `.` = parallel-safe | `D` = sequential dependency | `H` = shared hot code file | `R` = serialized frame-check/design registry | `X` = self.

Key (`01..53`): `01` CH-MODE-DES, `02` CH0-A, `03` CH0-B, `04` CH0-C, `05` CH0-D1, `06` CH0-D2, `07` CH-MESH-1A, `08` CH-MESH-1B, `09` CH-MESH-2A, `10` CH-MESH-2B, `11` CH-MESH-3, `12` CH-SVG-DES, `13` CH-SVG-1, `14` CH-SVG-2, `15` CH-SCAN-DES, `16` CH-SCAN-1, `17` CH-SCAN-2, `18` CH-SCAN-3, `19` CH-CAM-DES, `20` CH-CAM-1, `21` CH-CAM-2, `22` CH-CAM-3, `23` CH-CAM-4, `24` CH-MOT-DES, `25` CH-MOT-1, `26` CH-MOT-2, `27` CH-MOT-3, `28` CH-PART-SPLIT, `29` CH-PART-PAT, `30` CH-PART-PLANE, `31` CH-PART-ASM, `32` CH-PART-SHELL, `33` CH-PART-SWEEP, `34` CH-PART-CIRC, `35` CH-CAD-CONSTRUCT, `36` CH-CAD-DIRECT, `37` CH-UI-ERRORS, `38` CH-UI-SETTINGS, `39` CH-PERF-CI, `40` CH-SPEED-SOLVER, `41` CH-SPEED-GPU, `42` CH-CADMVP-DEC, `43` CH-DOC-READMES, `44` CH-DOC-SHIPLOP, `45` CH-REDRAW-STALE, `46` CH-TEST-SAFETY-FUZZ, `47` CH-TEST-OFFSET-CHECK, `48` CH-FC-1, `49` CH-FC-2, `50` CH-FC-3, `51` CH-UI-PART-EMPTY, `52` CH-UI-CMD-RECENT, `53` CH-MEAS-ANGLE.

```
     |01 02 03 04 05 06|07 08 09 10 11|12 13 14|15 16 17 18|19 20 21 22 23|24 25 26 27|28 29 30 31 32 33 34 35 36|37 38 39 40 41|42 43 44 45 46 47 48 49 50 51 52 53
-----+-----------------+--------------+--------+-----------+--------------+-----------+--------------------------+--------------+-----------------------------------
01   | X  D  D  .  .  . |D  D  D  D  D |D  D  D |D  D  D  D |D  D  D  D  D |D  D  D  D | .  .  .  .  .  .  .  .  . | .  .  .  .  . | .  R  .  R  .  .  .  .  .  .  .  .
02   | D  X  D  H  .  . |D  D  D  D  D |D  D  D |D  D  D  D |D  D  D  D  D |D  D  D  D | .  .  .  .  .  .  .  .  . | .  .  .  .  . | .  .  .  .  .  .  .  .  .  .  D  .
03   | D  D  X  H  D  . |D  D  D  D  D | . D  D | . D  D  D | . D  D  D  D | . D  D  D |D  D  D  D  D  D  D  .  . |D  .  .  .  . | .  .  .  .  H  .  .  .  .  D  D  D
04   | .  H  H  X  .  . |H  .  D  .  D | . D  D | . D  D  D | . D  D  D  D | . .  .  . | .  .  .  .  .  .  .  .  . | .  .  .  D  D | .  .  .  .  .  .  .  .  .  .  .  .
05   | .  .  D  .  X  D |D  H  .  .  . | . .  . | . H  .  . | . D  .  .  . | . .  .  . | .  .  .  .  .  .  .  .  D | .  .  D  .  . | .  .  .  .  .  .  .  .  .  .  .  .
06   | .  .  .  .  D  X | . H  .  .  . | . .  . | . H  .  . | . H  .  .  . | . D  D  D | .  .  .  .  .  .  .  .  . | .  .  D  .  . | .  .  .  .  .  .  .  .  .  .  .  .
-----+-----------------+--------------+--------+-----------+--------------+-----------+--------------------------+--------------+-----------------------------------
07   | D  D  D  H  D  . | X  D  D  D  D | . .  . | . H  .  . | . H  .  .  . | . H  .  . |H  H  H  .  H  H  H  H  H | .  .  .  .  . | .  .  .  .  .  .  .  .  .  .  .  .
08   | D  D  D  .  H  H |D  X  D  D  D | . H  . |D  D  D  D | . H  .  .  . | . H  .  . | .  .  .  .  .  .  .  .  D | .  .  .  .  . | .  .  .  .  .  .  .  .  .  .  .  .
09   | D  D  D  D  .  . |D  D  X  D  D | . .  . | . .  .  . | . .  .  .  . | . .  .  . |H  H  H  .  H  H  H  .  H | .  .  .  .  . | .  .  .  .  .  .  .  .  .  .  .  .
10   | D  D  D  .  .  . |D  D  D  X  D | . .  . | . .  .  . | . .  .  .  . | . .  .  . | .  .  .  .  .  .  .  .  . | .  .  .  .  . | .  .  .  .  .  .  .  .  .  .  .  .
11   | D  D  D  D  .  . |D  D  D  D  X | . .  . | . .  .  . | . H  .  .  . | . .  .  . | .  .  .  .  .  .  .  .  . | .  .  .  .  . | .  .  .  .  .  .  .  .  .  .  .  .
-----+-----------------+--------------+--------+-----------+--------------+-----------+--------------------------+--------------+-----------------------------------
12   | D  D  .  .  .  . | . .  .  .  . | X  D  D |R  .  .  . |R  .  .  .  . |R  .  .  . | .  .  .  .  .  .  .  .  . | .  .  .  .  . | .  R  .  R  .  .  .  .  .  .  .  .
13   | D  D  D  D  .  . | . H  .  .  . |D  X  D | . H  .  . | . H  .  .  . | . H  .  . | .  .  .  .  .  .  .  .  . | .  .  .  .  . | .  .  .  .  .  .  .  .  .  .  .  .
14   | D  D  D  D  .  . | . .  .  .  . |D  D  X | . .  .  . | . .  .  .  . | . .  .  . | .  .  .  .  .  .  .  .  . | .  .  .  .  . | .  .  .  .  .  .  .  .  .  .  .  .
-----+-----------------+--------------+--------+-----------+--------------+-----------+--------------------------+--------------+-----------------------------------
15   | D  D  .  .  .  . | . D  .  .  . |R  .  . | X  D  D  D |R  .  .  .  . |R  .  .  . | .  .  .  .  .  .  .  .  . | .  .  .  .  . | .  R  .  R  .  .  .  .  .  .  .  .
16   | D  D  D  D  H  H |H  D  .  .  . | . H  . |D  X  D  D | . H  .  .  . | . H  .  . |H  H  H  .  H  H  H  H  H | .  .  .  .  . | .  .  .  .  .  .  .  .  .  .  .  .
17   | D  D  D  D  .  . | . D  .  .  . | . .  . |D  D  X  H | . H  .  .  . | . .  .  . | .  .  .  .  .  .  .  .  . | .  .  .  .  . | .  .  .  .  .  .  .  .  .  .  .  .
18   | D  D  D  D  .  . | . D  .  .  . | . .  . |D  D  H  X | . .  .  .  . | . .  .  . | .  .  .  .  .  .  .  .  . | .  .  .  .  . | .  .  .  .  .  .  .  .  .  .  .  .
-----+-----------------+--------------+--------+-----------+--------------+-----------+--------------------------+--------------+-----------------------------------
19   | D  D  .  .  .  . | . .  .  .  . |R  .  . |R  .  .  . | X  D  D  D  D |R  .  .  . | .  .  .  .  .  .  .  .  . | .  .  .  .  . | .  R  .  R  .  .  .  .  .  .  .  .
20   | D  D  D  D  D  H |H  H  .  .  H | . H  . | . H  H  . |D  X  D  D  D | . H  .  . |H  H  H  .  H  H  H  H  H | .  .  .  .  . | .  .  .  .  .  .  .  .  .  .  .  .
21   | D  D  D  D  .  . | . .  .  .  . | . .  . | . .  .  . |D  D  X  H  . | . .  .  . | .  .  .  .  .  .  .  .  . | .  .  .  .  . | .  .  .  .  .  .  .  .  .  .  .  .
22   | D  D  D  D  .  . | . .  .  .  . | . .  . | . .  .  . |D  D  H  X  . | . .  .  . | .  .  .  .  .  .  .  .  . | .  .  .  .  . | .  .  .  .  .  .  .  .  .  .  .  .
23   | D  D  D  D  .  . | . .  .  .  . | . .  . | . .  .  . |D  D  .  .  X | . .  .  . | .  .  .  .  .  .  .  .  . | .  .  D  .  D | .  .  .  .  .  .  .  .  .  .  .  .
-----+-----------------+--------------+--------+-----------+--------------+-----------+--------------------------+--------------+-----------------------------------
24   | D  D  .  .  .  . | . .  .  .  . |R  .  . |R  .  .  . |R  .  .  .  . | X  D  D  D | .  .  .  .  .  .  .  .  . | .  .  .  .  . | .  R  .  R  .  .  .  .  .  .  .  .
25   | D  D  D  .  .  D |H  H  .  .  . | . H  . | . H  .  . | . H  .  .  . |D  X  D  D |H  H  H  .  H  H  H  H  H | .  .  .  .  . | .  .  .  .  .  .  .  .  .  .  .  .
26   | D  D  D  .  .  D | . .  .  .  . | . .  . | . .  .  . | . .  .  .  . |D  D  X  D | .  .  .  .  .  .  .  .  . | .  .  .  .  . | .  .  .  .  .  .  .  .  .  .  .  .
27   | D  D  D  .  .  D | . .  .  .  . | . .  . | . .  .  . | . .  .  .  . |D  D  D  X | .  .  .  .  .  .  .  .  . | .  .  .  .  . | .  .  .  .  .  .  .  .  .  .  .  .
-----+-----------------+--------------+--------+-----------+--------------+-----------+--------------------------+--------------+-----------------------------------
28   | .  .  D  .  .  . |H  .  H  .  . | . .  . | . H  .  . | . H  .  .  . | . H  .  . | X  H  H  .  H  H  H  H  H | .  .  .  .  . | .  .  .  .  .  .  .  .  .  .  .  .
29   | .  .  D  .  .  . |H  .  H  .  . | . .  . | . H  .  . | . H  .  .  . | . H  .  . |H  X  H  .  H  H  D  H  H | .  .  .  .  . | .  .  .  .  .  .  .  .  .  .  .  .
30   | .  .  D  .  .  . |H  .  H  .  . | . .  . | . H  .  . | . H  .  .  . | . H  .  . |H  H  X  .  H  H  H  D  H | .  .  .  .  . | .  .  .  .  .  .  .  .  .  .  .  .
31   | .  .  D  .  .  . | . .  .  .  . | . .  . | . .  .  . | . .  .  .  . | . .  .  . | .  .  .  X  .  .  .  .  . | .  .  .  .  . | .  .  .  .  .  .  .  .  .  .  .  .
32   | .  .  D  .  .  . |H  .  H  .  . | . .  . | . H  .  . | . H  .  .  . | . H  .  . |H  H  H  .  X  H  H  H  H | .  .  .  .  . | .  .  .  .  .  .  .  .  .  .  .  .
33   | .  .  D  .  .  . |H  .  H  .  . | . .  . | . H  .  . | . H  .  .  . | . H  .  . |H  H  H  .  H  X  H  H  H | .  .  .  .  . | .  .  .  .  .  .  .  .  .  .  .  .
34   | .  .  D  .  .  . |H  .  H  .  . | . .  . | . H  .  . | . H  .  .  . | . H  .  . |H  H  H  .  H  H  X  H  H | .  .  .  .  . | .  .  .  .  .  .  .  .  .  .  .  .
35   | .  .  .  .  .  . |H  .  .  .  . | . .  . | . H  .  . | . H  .  .  . | . H  .  . |H  H  D  .  H  H  H  X  H | .  .  .  .  . | .  .  .  .  .  .  .  .  .  .  .  .
36   | .  .  .  .  D  . |H  D  H  .  . | . .  . | . H  .  . | . H  .  .  . | . H  .  . |H  H  H  .  H  H  H  H  X | .  .  .  .  . | .  .  .  .  .  .  .  .  .  .  .  .
-----+-----------------+--------------+--------+-----------+--------------+-----------+--------------------------+--------------+-----------------------------------
37   | .  .  D  .  .  . | . .  .  .  . | . .  . | . .  .  . | . .  .  .  . | . .  .  . | .  .  .  .  .  .  .  .  . | X  D  .  .  . | .  .  .  .  .  .  .  .  .  .  .  .
38   | .  .  .  .  .  . | . .  .  .  . | . .  . | . .  .  . | . .  .  .  . | . .  .  . | .  .  .  .  .  .  .  .  . |D  X  .  .  . | .  .  .  .  .  .  .  .  .  .  .  .
39   | .  .  .  .  D  D | . .  .  .  . | . .  . | . .  .  . | . .  .  .  . | . .  .  . | .  .  .  .  .  .  .  .  . | .  .  X  D  D | .  .  .  .  .  .  .  .  .  .  .  .
40   | .  .  .  D  .  . | . .  .  .  . | . .  . | . .  .  . | . .  .  .  . | . .  .  . | .  .  .  .  .  .  .  .  . | .  .  D  X  . | .  .  .  .  .  .  .  .  .  .  .  .
41   | .  .  .  D  .  . | . .  .  .  . | . .  . | . .  .  . | . .  .  .  . | . .  .  . | .  .  .  .  .  .  .  .  . | .  .  D  .  X | .  .  .  .  .  .  .  .  .  .  .  .
-----+-----------------+--------------+--------+-----------+--------------+-----------+--------------------------+--------------+-----------------------------------
42   | .  .  .  .  .  . | . .  .  .  . | . .  . | . .  .  . | . .  .  .  . | . .  .  . | .  .  .  .  .  .  .  .  . | .  .  .  .  . | X  R  R  .  .  .  .  .  .  .  .  .
43   | R  .  .  .  .  . | . .  .  .  . |R  .  . |R  .  .  . |R  .  .  .  . |R  .  .  . | .  .  .  .  .  .  .  .  . | .  .  .  .  . |R  X  .  R  .  .  .  .  .  .  .  .
44   | .  .  .  .  .  . | . .  .  .  . | . .  . | . .  .  . | . .  .  .  . | . .  .  . | .  .  .  .  .  .  .  .  . | .  .  .  .  . |R  .  X  .  .  .  .  .  .  .  .  .
45   | R  .  .  .  .  . | . .  .  .  . |R  .  . |R  .  .  . |R  .  .  .  . |R  .  .  . | .  .  .  .  .  .  .  .  . | .  .  .  .  . | .  R  .  X  .  .  .  .  .  .  .  .
46   | .  .  H  .  .  . | . .  .  .  . | . .  . | . .  .  . | . .  .  .  . | . .  .  . | .  .  .  .  .  .  .  .  . | .  .  .  .  . | .  .  .  .  X  .  .  .  .  .  .  .
47   | .  .  .  .  .  . | . .  .  .  . | . .  . | . .  .  . | . .  .  .  . | . .  .  . | .  .  .  .  .  .  .  .  . | .  .  .  .  . | .  .  .  .  .  X  R  R  R  .  .  .
48   | .  .  .  .  .  . | . .  .  .  . | . .  . | . .  .  . | . .  .  .  . | . .  .  . | .  .  .  .  .  .  .  .  . | .  .  .  .  . | .  .  .  .  .  R  X  R  R  .  .  .
49   | .  .  .  .  .  . | . .  .  .  . | . .  . | . .  .  . | . .  .  .  . | . .  .  . | .  .  .  .  .  .  .  .  . | .  .  .  .  . | .  .  .  .  .  R  R  X  R  .  .  .
50   | .  .  .  .  .  . | . .  .  .  . | . .  . | . .  .  . | . .  .  .  . | . .  .  . | .  .  .  .  .  .  .  .  . | .  .  .  .  . | .  .  .  .  .  R  R  R  X  .  .  .
51   | .  .  D  .  .  . | . .  .  .  . | . .  . | . .  .  . | . .  .  .  . | . .  .  . | .  .  .  .  .  .  .  .  . | .  .  .  .  . | .  .  .  .  .  .  .  .  .  X  .  .
52   | .  D  D  .  .  . | . .  .  .  . | . .  . | . .  .  . | . .  .  .  . | . .  .  . | .  .  .  .  .  .  .  .  . | .  .  .  .  . | .  .  .  .  .  .  .  .  .  .  X  .
53   | .  .  D  .  .  . | . .  .  .  . | . .  . | . .  .  . | . .  .  .  . | . .  .  . | .  .  .  .  .  .  .  .  . | .  .  .  .  . | .  .  .  .  .  .  .  .  .  .  .  X
```

---

## 5. Recommended Build Order & Parallel Waves

The build agent executes sequentially down the critical path, landing one PR at a time through the two-stage Ship Loop. The docs agent and cloud agents run in parallel on strictly non-overlapping files (rebased onto `main` before opening/landing PRs).

| Wave | Build Agent Critical Path | Safe Parallel Docs Agent Chunks | Safe Parallel Cloud Agent Chunks |
| --- | --- | --- | --- |
| **W0** | `CH-MODE-DES` (Mode list + transition frames) | `CH-CADMVP-DEC`, `CH-DOC-SHIPLOP` | `CH-TEST-SAFETY-FUZZ`, `CH-TEST-OFFSET-CHECK` |
| **W1** | `CH0-A` -> `CH0-B` -> `CH0-C` (Mode framework, workspace adapters, `@3da/compute`) | `CH-DOC-READMES` | `CH-FC-1` |
| **W2** | `CH0-D1` -> `CH-MESH-1A` (Retained renderer remainder + Mesh data model/schema 4) | `CH-REDRAW-STALE` | `CH-FC-2`, `CH-UI-PART-EMPTY`, `CH-UI-CMD-RECENT` (after `CH0-B`) |
| **W3** | `CH-MESH-1B` -> `CH-MESH-2A` -> `CH-MESH-2B` -> `CH-MESH-3` (Complete Mesh Mode M1–M3) | — | `CH-FC-3`, `CH-MEAS-ANGLE` |
| **W4** | `CH-SVG-DES` -> `CH-SVG-1` -> `CH-SVG-2` (SVG Mode thin slice + move SVG outputs + Trace) | — | — |
| **W5** | `CH-SCAN-DES` -> `CH-SCAN-1` -> `CH-SCAN-2` -> `CH-SCAN-3` (Scan Mode thin slice + decimate + reconstruct/slice) | — | — |
| **W6** | `CH-CAM-DES` -> `CH-CAM-1` -> `CH-CAM-2` -> `CH-CAM-3` -> `CH-CAM-4` (CAM Mode thin slice + roughing/drilling/3D sim) | — | — |
| **W7** | `CH0-D2` -> `CH-MOT-DES` -> `CH-MOT-1` -> `CH-MOT-2` -> `CH-MOT-3` (DisplayScene/TimeCursor + Motion Mode) | — | — |
| **W8** | `CH-PART-SPLIT` -> `CH-PART-PAT` -> `CH-PART-PLANE` -> `CH-PART-ASM` + `CH-UI-ERRORS` -> `CH-UI-SETTINGS` | — | — |
| **W9** | `CH-PART-SHELL` -> `CH-PART-SWEEP` -> `CH-PART-CIRC` -> `CH-CAD-CONSTRUCT` -> `CH-CAD-DIRECT` | — | — |
| **W10** | `CH-PERF-CI` -> (if harness triggers) `CH-SPEED-SOLVER`, `CH-SPEED-GPU` | — | — |

---

## 6. How This Order Differs from the Earlier Phase 1/2 Order (and Why)

1. **All Phase 1 and Sketch S1–S5 items are complete on `main`:** Workspace schema 2 (#154), Project Images (#147/#162/#165), Move panel v2 (#159), Break link (#151), Frame-check helper (#156), Rails (#161), Planar face links (#160), 2D ghost (#158), Measure edge/face (#157), all 5 Sketch tools (`Polygon`, `Mirror`, `Trim`, `Spline`, `Ellipse`), `Change…` plane re-pick (#163), and the approved design PRs (#148/#149/#150/#152/#153/#155) have landed.
2. **Chunk 0 (`CH0-A/B/C/D1`) precedes Mesh Mode:** Every released feature gets its own lazy mode in the Mode drop-down with zero "Coming soon" entries. Building `CH0-A/B` first removes `LeftRail.tsx`, `ModeDropdown.tsx`, `SketchScreen.tsx`, `useSketchAppController.ts`, and `vite.config.ts` as shared bottlenecks across Mesh, SVG, Scan, CAM, and Motion.
3. **Mesh Mode (M1–M3 in full) moves ahead of remaining Part tools and new modes:** Scan Mode builds directly on document-backed Mesh bodies, and the Mode drop-down must never ship a dimmed/placeholder mode.
4. **Job Manager (`CH0-C`) moves into Chunk 0:** Placing `@3da/compute` in Chunk 0 gives `Mesh`, `Trace`, `Scan`, `CAM`, and `2.5D simulation` one worker pool, `Atomics` cancel, and `inputHash` cache.
5. **Display-Scene & Time-Cursor (`CH0-D2`) sits right before Motion (`W7`), not Wave 1:** Mesh, SVG, Scan, and CAM do not require animation transforms, so keeping `CH0-D1` (kernel edges + indexed geometry) in Wave 2 unblocks Mesh while `CH0-D2` arrives right before Motion.

---

## 7. Open Technical Decisions & Guesses

1. **`.cadmvp` import (`CH-CADMVP-DEC`):** Recommended decision = **NO** (record ADR `0001`, keep STL/3MF/STEP/SVG import).
2. **Scan C++ WASM library (`CH-SCAN-DES`):** Evaluate permissive-licence C++ WASM libraries (e.g., `meshoptimizer` MIT for decimation + reconstruction candidate) before `CH-SCAN-2`/`CH-SCAN-3`, verifying SPDX licence in `license-check.ts` and total WASM cap (`<= 12 MB` gzipped).
3. **CAM C++ WASM engine (`CH-CAM-DES`):** Evaluate `OpenCAMLib` (`LGPL-2.1` as separate swappable `.wasm` with `license-check.ts` exception + `licenses/NOTICE.md`) and `Clipper2` WASM sizes against the `12 MB` total gzipped WASM cap (currently ~`7.4 MB` gzipped with OCCT + planegcs).
4. **`manifold-3d` budget check (`CH-MESH-3`):** Verify exact `npm run budget` output for `manifold.js` and `manifold.wasm` against `900,000 B` JS and `12 MB` WASM caps.
5. **`D-SCHEMA` bump policy:** Every PR adding a persisted node kind or union member increments `CURRENT_SCHEMA_VERSION` by 1 with an in-memory migration and golden file so older apps fail cleanly with `"needs a newer app"`.
