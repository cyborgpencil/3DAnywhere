# 3DAnywhere Parallel Build Chunk Plan

Last updated: 2026-12-14

## 1. Live Baseline & Standing Rules

- **Current baseline (Schema 14):** `CURRENT_SCHEMA_VERSION = 14` in `app/packages/core/src/document/types.ts`. Schema 14 adds 3D sketch space. Schema 7 holds shell, draft, sweep, loft, circular pattern, mirror body, and direct edit. Schema 8 holds `ProjectDocument.cam`. Schema 12 is `ScanNode`. Schema 13 is mesh body geometry.
- **Completed prior roadmap & recent PRs:** Workspace schema 2 (`#154`), Project Images schema 3 (`#147`, `#162`, `#165`), Move panel v2 (`#159`), Break link (`#151`), Frame-check helper (`#156`), Data-driven Part rail & `RailFlyout` (`#161`), Planar face links (`#160`), 2D ghost outline (`#158`), Measure edge length & face area (`#157`), Sketch tools S1–S5 (`#164`, `#166`, `#167`, `#169`, `#171`; Offset in `svg-outputs`), `Change…` plane (`#163`), `SP1` Split Face/Body (`#183`), `SP3` Linear Pattern schema 4 (`#184`), L-bracket starter guide (`#168`), mockup refresh & stale redraws (`#170`), and UI/sketch fixes (`#173`–`#178`), plus approved design folders `add-plane` (`#148`), `errors` (`#149`), `settings` (`#150`), `shortcuts` & `command-search` (`#152`), `part-mode` (`#153`), and `assembly` (`#155`).
- **Standing architectural rules shaping these chunks:**
  1. **Chunk 0 (`CH0`) is fixed first:** Shared Mode Framework where every mode (`Sketch`, `Part`, `Materials`, `Mesh`, `SVG`, `Scan`, `CAM`, `Motion`) is its own lazy module (own folder, chunk, rail/tool data, panel registration), Mode drop-down & rails built from that data, per-mode workspace state (`modeStates`), and a self-registering contract so adding a mode or tool touches at most 1 new folder + 1 registry line. **Job Manager (`CH0-B`)** is split out immediately after `CH0` to minimize overlap and unblock parallel UI work earlier.
  2. **Zero "Coming soon" entries on the live site:** Mode drop-down and rails render only built modes/tools.
  3. **Heavy compute off the main thread (`@3da/compute` workers):** mesh Booleans, scan, and CAM toolpaths run in workers. CAM ships as TypeScript in the worker (ADR 0003), not as a C++ CAM WASM.
  4. **Mesh, SVG, Scan, CAM, and Motion are built modes** (`Alt+3` through `Alt+7`), each its own lazy module. Materials is `Alt+8`.
  5. **SVG is its own mode (`Alt+4`):** Sketch layers, Modify artwork tools, SVG import/export, `SVG to extrude`, `Export for machine`, 2.5D simulation, and `Trace` live in SVG mode reading the same `SketchNode` data.
  6. **Design before code:** Mockups and frames (`1280 × 720` desktop + `752 × 835` inner-screen checks) land before every new mode or unbuilt tool; rewrite-scope items stop for owner go-ahead.
  7. **Live-test priority:** Bugs and changes the owner finds while testing the live app go to the front of the queue, after the work in progress and any land in progress.
  8. **Bundle & size caps (`ARCHITECTURE.md` §9, §16):** Initial-load JS `<= 512,000 B` gz, total precached JS `<= 1,450,000 B` gz (`check-budgets.ts`), single WASM `< 24 MiB` raw, total WASM `<= 12 MB` gz, `500` lines/file, `80` lines/function, `AGENTS.md` `< 24,000` bytes.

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
| H9  | `app/packages/core/src/document/types.ts`, `app/packages/io/src/project/{migrations.ts,archive.ts,validateFeatures.ts}`                                                                     | Schema version (current **14**)                                        | Serialized per schema bump                                                 | Original plan mapped later chunks onto schemas 6–15. Shipped schema is 14; see the baseline above. |
| H10 | `app/packages/render/src/scene/{retainedSolids.ts,retainedWorldScene.ts,worldSceneDiff.ts,worldLook.ts}`                                                                                    | Retained 3D layers                   | Kernel edges/indexed geom in `CH0-C1`; `DisplayScene` in `CH0-C2`          | `CH0-C1` (W2) -> `CH-MESH-1B` (W3) -> `CH-SCAN-1` (W5) -> `CH-CAM-1` (W6) -> `CH0-C2` (W7)                                                                                                                                         |
| H11 | `app/packages/app/src/commandCatalog.ts`, `app/packages/input/src/keymap/keymap.ts`                                                                                                         | Command catalog & keymap             | Aggregated from `MODE_REGISTRY` in `CH0`                                   | `CH0` (W0)                                                                                                                                                                                                                         |
| H12 | `app/e2e/journeys/matrix/{tool-behaviour-contract.spec.ts,places.ts}`                                                                                                                       | E2E matrix tables                    | Serialized per tool/place row                                              | `CH-MESH-2A` (W3) -> `CH-PART-PLANE` (W8)                                                                                                                                                                                          |
| H13 | `app/e2e/frame-check/registry.ts`                                                                                                                                                           | Frame-check scenario list            | 1 entry per batch                                                          | `CH-TEST-OFFSET-CHECK` (W0) -> `CH-FC-1` (W1) -> `CH-FC-2` (W2) -> `CH-FC-3` (W3)                                                                                                                                                  |
| H14 | `design/README.md`, `design/DESIGN.md`, `TEST-COVERAGE.md`                                                                                                                                  | Live docs updated with changes       | Rebased cleanly                                                            | Every change                                                                                                                                                                                                                       |
| H15 | `app/tools/license-check.ts`, `licenses/NOTICE.md`, `app/package-lock.json`                                                                                                                 | New npm/WASM deps                    | Serialized on dep additions                                                | `CH-MESH-3` (W3) -> `CH-SCAN-2` (W5) -> `CH-CAM-1` (W6)                                                                                                                                                                            |
| H16 | `app/packages/ui/src/popups/popups.css`                                                                                                                                                     | Shared popup & field styles          | Serialized across popup fixes                                              | `CH-FIX-NUM-SUFFIX` (W0) -> `CH-FIX-SNAP-ANCHOR` (W1) -> `CH-UI-CMD-RECENT` (W2)                                                                                                                                                   |

---

## 3. Complete Chunk Catalog (52 Chunks)

### Group A — Chunk 0: Mode Framework, Job Manager & Render/Time Foundations (4 Chunks)

- **`C01` · `CH0` — Shared Mode Framework (Landed):** Design-first updates (`design/mode-dropdown/`, `design/mode-transitions/` removing `"Coming soon"` live and adding `mode-dropdown-04-all-modes`), `ModeId` & `ModeManifest`/`ModeModule` in `core/src/tools/modes.ts`, `modeStates` in `core/src/document/workspace.ts` (no schema bump), lazy `MODE_REGISTRY` (`sketchMode.ts`, `partMode.ts`) & `SessionHost`/`ToolPanelRegistry`, data-driven `ModeDropdown`/`LeftRail`/`RightRail`/`StatusPill`/`SketchScreen`, aggregated `commandCatalog`/`keymap`, and generalized `vite.config.ts`. Size `L` (~7–9h), build agent.
- **`C02` · `CH0-B` — Job Manager & Compute-Worker Contract (`@3da/compute`) (Landed):** Worker pool, progress, `Atomics` `SharedArrayBuffer` cancel + `terminate()` fallback, LRU `resultCache`, migrate `cncSimulation.worker.ts` onto `@3da/compute`. Depends on `CH0`. Size `M` (~5–6h), build agent.
- **`C03` · `CH0-C1` — Retained Renderer Remainder (Landed):** Kernel edges (`edgePositionsMm`), indexed `BufferGeometry` + `faceId` attribute/shader highlight, per-body `meshVersion` & batched tessellation. Depends on `CH0`. Size `M` (~5–6h), build agent.
- **`C04` · `CH0-C2` — Display-Scene & Time-Cursor Model (Landed):** `DisplayScene` transforms + ephemeral `TimeCursorStore` immediately before Motion. Depends on `CH0-C1`. Size `M` (~4–5h), build agent.

### Group B — Mode Thin Slices & Mode Tools (21 Chunks)

- **Mesh Mode (Landed 2026-12-09 on Schema 13, `meshMode: true`):**
  - `C05` · `CH-MESH-1A` (**Landed**, Schema `12 -> 13`): `@3da/mesh` package, `meshes/<id>.bin`, explicit `Convert to Mesh` copy (`importRegistry.ts` untouched until explicit convert).
  - `C06` · `CH-MESH-1B` (**Landed**): Lazy `features/mesh-mode/` (`Alt+3`), empty card, dimmed/locked B-rep solids, BVH vertex/edge/face overlay (`44 px` touch radius, `Alt+click` loops) & `Add` primitive (`Shift+A`).
  - `C07` · `CH-MESH-2A` (**Landed**): Mesh Extrude Face (`E`, panel + orange drag handle + atomic undo).
  - `C08` · `CH-MESH-2B` (**Landed**): Mesh Subdivide (500k warn / 2M hard cap), Merge (`Alt+M`: Center / By Distance) & Delete (`X` / body delete in Body mode).
  - `C09` · `CH-MESH-3` (**Landed**): Mesh Boolean (`manifold-3d` 4.0.0 Apache-2.0 WASM in lazy `@3da/compute` worker `meshBoolean.worker.ts`).
- **SVG Mode (Landed, `Alt+4`):**
  - `C10` · `CH-SVG-DES` (**Landed**): `design/svg-mode/` and `svg-outputs` frames.
  - `C11` · `CH-SVG-1` (**Landed**): Lazy `features/svg-mode/` (`Alt+4`).
  - `C12` · `CH-SVG-2` (**Landed**): Trace (Image-to-Sketch) in SVG Mode on `@3da/compute`.
- **Scan Mode (Landed 2026-12-09 on Schema 12):**
  - `C13` · `CH-SCAN-DES`: **Landed** — `design/scan-mode/` (`scan-01..05`) & `docs/decisions/0002-scan-wasm-engine.md`.
  - `C14` · `CH-SCAN-1`: **Landed** — Lazy `features/scan-mode/` (`Alt+5`, `scanMode: true`), Schema `11 -> 12` (`ScanNode` + `scans/<id>.bin`), `@3da/render` `retainedPoints.ts`, PLY/OBJ/XYZ import + Crop/Clean + standalone `To Mesh` STL/3MF export.
  - `C15` · `CH-SCAN-2`: **Landed** — Voxel point & surface Decimate + Isotropic Remesh in `scanEngine.worker.ts` (`0 B` extra WASM; pure-TS `ScanComputeEngine` per ADR `0002`).
  - `C16` · `CH-SCAN-3`: **Landed** — Voxel SDF + Surface Nets reconstruction & Planar Section Slice -> offset `SketchNode` (1 undo).
- **CAM Mode (Landed, `Alt+6`, pure TypeScript worker per ADR 0003):**
  - `C17` · `CH-CAM-DES` (**Landed**): `design/cam-mode/` and ADR `0003`.
  - `C18` · `CH-CAM-1` (**Landed**, Schema 8): Lazy `features/cam-mode/` (`Alt+6`), stock and tool library, 3D finishing, `.nc` export.
  - `C19` · `CH-CAM-2` (**Landed**): 3D roughing and contour.
  - `C20` · `CH-CAM-3` (**Landed**): Drilling and post.
  - `C21` · `CH-CAM-4` (**Landed**): Stock simulation panel.
- **Motion Mode (Landed, `Alt+7`):**
  - `C22` · `CH-MOT-DES` (**Landed**): `design/motion/` as the `Alt+7` mode.
  - `C23` · `CH-MOT-1` (**Landed**): Lazy `features/motion-mode/` (`Alt+7`), joint tool and live pose.
  - `C24` · `CH-MOT-2` (**Landed**): Pose sliders and keyframes (`MotionJointPanel`).
  - `C25` · `CH-MOT-3` (**Landed**): Timeline playback (`MotionTransport`).

### Group C — Remaining Part, Full CAD, Shell UI, Perf & Speed Work (12 Chunks)

- `C26` · `CH-PART-PLANE` (**Landed**): Add Plane (`features/add-plane`). The planned schema number in this row was 10; shipped planes are in the current schema 14 document.
- `C27` · `CH-PART-ASM`: Assembly container UI (nested components, reparenting, `activeComponentId` scoping). Not marked shipped: Assembly remains an organizing container.
- `C28` · `CH-PART-SHELL` (**Landed**): Shell and Draft (`ShellDraftPanels`).
- `C29` · `CH-PART-SWEEP` (**Landed**): Sweep and Loft (`SweepLoftPanels`).
- `C30` · `CH-PART-CIRC` (**Landed**): Circular pattern and mirror body (schema 7 feature kinds).
- `C31` · `CH-CAD-CONSTRUCT` (**Landed**): Construction axes and points (`features/construct`).
- `C32` · `CH-CAD-DIRECT` (**Landed**): Direct edit (`DirectEditPanel`). The planned schema bump to 15 did not happen; schema is 14.
- `C33` · `CH-UI-ERRORS` (**Landed**): Errors and recovery (`features/errors`).
- `C34` · `CH-UI-SETTINGS` (**Landed**): Settings (`features/settings`).
- `C35` · `CH-PERF-CI`: Perf harness exists. Phase-2 gating and the baseline ratchet are not marked shipped.
- `C36` · `CH-SPEED-SOLVER`: Sketch solver web worker. Not marked shipped (no solver worker in the tree).
- `C37` · `CH-SPEED-GPU`: GPU WebGL2 heightfield simulation worker. Not marked shipped.

### Group D — 15 Docs (`C38`–`C41`) & Isolated Build/Test/Frame Chunks (`C42`–`C52`)

- **Docs chunks:** `C38` `CH-CADMVP-DEC` (ADR `0001`), `C39` `CH-DOC-SHIPLOP` (`TESTING.md` sync), `C40` `CH-KEEPER-REFRESH` (inner-screen spacing & Spline mockups), `C41` `CH-DOC-READMES` (`design/svg/README.md`, `design/motion/README.md`, registry sync).
- **Isolated build/test/frame chunks:** `C42` `CH-FIX-CTX-SLIDER`, `C43` `CH-FIX-NUM-SUFFIX`, `C44` `CH-TEST-SAFETY-FUZZ`, `C45` `CH-TEST-OFFSET-CHECK`, `C46` `CH-FIX-SNAP-ANCHOR` (after `CH0` + `CH-FIX-NUM-SUFFIX`), `C47` `CH-UI-PART-EMPTY` (after `CH0`), `C48` `CH-UI-CMD-RECENT` (after `CH0` + `CH-FIX-SNAP-ANCHOR`), `C49` `CH-MEAS-ANGLE` (after `CH0`), plus frame-check scenario batches `C50` `CH-FC-1`, `C51` `CH-FC-2`, `C52` `CH-FC-3`.

---

- **Queue:** bugs found while testing the live app go to the front of the queue. A broader architectural or data-model rewrite stops for owner go-ahead (`REWRITE SCOPE`).
- **Shipped path:** `C01`–`C26` and `C28`–`C34` (mode framework through settings), including Mesh, SVG, Scan, CAM, and Motion. `C27`, `C35`, `C36`, and `C37` are the rows above that are not marked shipped.
- **`C38`–`C52`:** one-off doc and fix tasks from the 2026-12-07 queue. This file no longer tracks them as upcoming waves.
