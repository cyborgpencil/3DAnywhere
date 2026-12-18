# design\mesh-mode

**Mesh Mode** (`Alt+3`, approved by the owner 2026-12-03; **built 2026-12-09** across `C05`–`C09` behind `meshMode: true` on Schema 13): a third mode next to Sketch and Part for editing polygon meshes. It covers vertex, edge and face selection, Mesh primitives & edits (`Add`, `Extrude`, `Subdivide`, `Merge`, `Delete`), and `manifold-3d` Boolean. Frames: `mesh-mode\mockups\` (`01..06` + `08` desktop `1280 × 720`, `07` inner screen `752 × 835 at 3x`; `mesh-relief-01..04` desktop & `05..06` inner screen B&W sketches). Source: `mesh_mode_v2.py` + `mesh-mode-07-inner-screen.html` + `mesh-mode-08-boolean-panel.html` + `mesh-relief-spec.json`. PNGs are git-ignored.

Decisions and open questions live in `DESIGN.md` §15 (single source). This file covers the frames, the architecture fit, the build dependency and the build status/open questions.

## Frames

| Frame                                   | Shows                                                                                                                                                                                                       |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mesh-mode-01-mode-switch`              | The Mode drop-down (`Mesh`), the empty state (no mesh body yet; Add primitive or Convert), and the solid dimmed and locked.                                                                                 |
| `mesh-mode-02-select-vertex`            | Vertex mode: the Select panel (Body · Vertex 1 · Edge 2 · Face 3 · X-ray), selected and hovered vertices, and tools enabled by selection.                                                                   |
| `mesh-mode-03-select-edge`              | Edge mode: an Alt+click edge loop and a hovered edge.                                                                                                                                                       |
| `mesh-mode-04-select-face`              | Face mode: face-centre dots, a selected face, a hovered face, and the face info label.                                                                                                                      |
| `mesh-mode-05-tools-add-primitive`      | The Mesh rail (`Add`, `Extrude`, `Subdiv`, `Merge`, `Delete`, `Bool`, `Relief`) and the Add menu (`Cube`, `Sphere`, `Cylinder`, `Plane`).                                                                 |
| `mesh-mode-06-extrude-face-in-progress` | Extrude face with its left slide-out panel (Distance, Direction, Faces, result counts, ✗ Cancel / ✓ OK), live preview and the orange distance arrow.                                                        |
| `mesh-mode-07-inner-screen`             | Inner screen (`752 × 835` at `3x`): crease-safe (`x = 376`) right-pane `Select` bar + `MeshExtrudePanel` with `>= 44 px` touch targets and `44 px` touch pick radius.                                       |
| `mesh-mode-08-boolean-panel`            | Mesh Boolean slide-out panel (`Union \| Subtract \| Intersect`, Target, Tool, Keep tool, manifold check, `@3da/compute` worker progress).                                                                   |
| `mesh-relief-01-import-desktop`         | Desktop (`1280 × 720`): Mesh LeftRail with `Relief` active; Tab `1. Depth Map` import (`PNG / JPG / WebP`), natural pixel readout, and aspect ratio lock (`built`).                                       |
| `mesh-relief-02-depth-map-desktop`      | Desktop (`1280 × 720`): Tab `1. Depth Map` filters (`Luma`/`Red`/`Green`/`Blue`/`Custom` weights, Brightness, Contrast, Gamma, Invert, Blur, Edge/detail, live grayscale preview, Export PNG).              |
| `mesh-relief-03-builder-desktop`        | Desktop (`1280 × 720`): Tab `2. 3D Mesh & CAM` watertight builder (`Size X`/`Y` mm, `Relief Depth Z`, `Base Thickness`, `Low`/`Med`/`High` grid, smoothing, border/frame, `Generate Mesh` + `Send to CAM Mode`). |
| `mesh-relief-04-send-cam-desktop`       | Desktop (`1280 × 720`): `Send to CAM Mode` result routing the relief mesh to CAM Mode fixed wood stock (`150 × 100 × 16 mm` default, hardwood/pine/plywood) for `3.175 mm` roughing + finishing.          |
| `mesh-relief-05-inner-depth`            | Inner screen (`752 × 835`): crease-safe (`<= 364 px`, `>= 44 px` targets) Image to Depth Map controls left of `x = 376` fold and live grayscale preview note right.                                         |
| `mesh-relief-06-inner-builder`          | Inner screen (`752 × 835`): crease-safe (`<= 364 px`, `>= 44 px` targets) 3D Relief Builder + `Send to CAM Mode` left of `x = 376` fold and plaque summary right.                                           |

The frames keep today's look: opaque menus and the current view cube.

## Build dependencies (met)

- **Plugin refactor, retained renderer, BVH picking, and `@3da/compute` worker contract (`ARCHITECTURE.md` §19.3 steps 3–7)** have all landed on `main`, allowing Mesh Mode to ship cleanly as its own lazy feature chunk (`meshModeFeature`) with a lazy `manifold-3d` Boolean worker (`meshBoolean.worker`) while staying under bundle caps (`AGENTS.md` §2).
- **Vertex, edge, and face sub-element selection** uses BVH raycasting (`three-mesh-bvh`) with `44 px` touch hit radius and `Tab` / `1` / `2` / `3` level switching.

## Architecture fit (notes for the build, not decisions)

- **Today:**
  - `BodyNode` (`core`) is only `{ kind: 'body', sourceFeatureId }` and carries no geometry.
  - Imported STL and 3MF meshes are triangle soup kept outside the document, in the app's import registry.
  - Kernel solids come from the timeline in the OCCT worker.
- **Mesh vs B-rep:** a solid's truth is its timeline in the kernel; a mesh's truth is the mesh itself. Mesh edits are destructive, with undo only and no timeline rows, which matches the STL import rule. There is no mesh-to-solid conversion. Solid to mesh is a one-way tessellated copy.
- **Data model:**
  - **`BodyNode` field (approved guess):** `geometry: 'brep' | 'mesh'`.
  - **Mesh storage:**
    - Typed arrays: positions in mm, face offsets and face indices (so quads and n-gons survive), plus a `meshVersion`.
    - Stored in the project file's mesh cache (`ARCHITECTURE.md` §14) and referenced by id and version.
    - Kept out of immer patches.
  - **Derived on demand:** adjacency and loops, picking buffers and render triangles.
  - **Selection references:**
    - B-rep `{ bodyId, faceId }`, or mesh `{ bodyId, element, index, meshVersion }`.
    - Every op returns an index remap so the selection survives.
  - **File format:** this is a file-format change: `schemaVersion` bump, migration and golden test.
- **Layers:**
  - Pure topology and ops go in a new core-level package (`@3da/mesh`, Q13 RESOLVED), with plain TypeScript and imports from `core` only.
  - The UI and tools go in `features/mesh-mode`, importing `core`, the mesh package and `ui`.
  - `render` gets a mesh overlay fed by commands and typed arrays.
  - Mesh edits never go through the OCCT worker. Large meshes use the compute-worker contract (§19.3 step 7).
- **Budgets (`ARCHITECTURE.md` §16):**
  - **Bundle:** the lazy chunk is estimated, not measured, at 15 to 30 KB gzipped, out of about 291 KB left under the 900,000 B total cap (608,820 B precached on `main`, 2026-12-04). The initial-load cost is only the Mesh row in the Mode drop-down; measure it with `tools/check-budgets.ts`.
  - **Mesh cap:** Subdivide refuses results over the mesh cap (warn at 500k, hard cap 2 million triangles).
  - **Undo memory:** copy-on-write geometry versions cost about 6 MB per step at 500k triangles.
- **Export:** STL and 3MF are triangulated at export; STEP keeps refusing mesh bodies.

## Follow-ups (not in this change)

- **Mode switch:** replaced 2026-12-04 by the Mode drop-down (`design/mode-dropdown`); when Mesh Mode is built, its Mesh row turns on. Older frames that still show the two-way toggle (`main-ui-inner-v2*`, `desk-01-sketch-main`, `selection-*`, `extrude-*`, `move-*`) are refreshed when a decision touches them.
- **Architecture docs:** the data model, Schema 13, `@3da/mesh`, and lazy `features/mesh-mode` are documented in `ARCHITECTURE.md` (§§4, 11, 14, 18).
- **Inner-screen items:** the Mode drop-down and Mesh panels enforce `>= 44 px` touch targets (`mesh-mode-07-inner-screen`) and `44 px` vertex/edge touch pick radius.

## Build status (2026-12-09)

- **Built (`C05`–`C09`, `meshMode: true`, `Alt+3`, Schema 13):**
  - **Foundation (`C05`):** `@3da/mesh` (polygon mesh with kept quads and n-gons, ear-clip triangulation + `triToFace`, edge table, quad edge loops, watertight and manifold diagnostics, `extrudeFaces`, `subdivideMesh`, `mergeVerticesAtCenter`, `mergeVerticesByDistance`, `deleteMeshElements`, `polygonMeshFromTessellation`, primitives Cube/Plane/Cylinder/Sphere, binary codec, CoW `MeshBinaryStore`, selection remap), Schema 13 (`BodyNode.geometry`, `meshRef`, `sourceKind`, `meshes/<id>.bin`), undoable `addMeshBodyCommand` / `setMeshRefCommand` / `removeMeshBodyCommand`, `.3da` archive + STL/3MF export + STEP refusal.
  - **Mode & Selection (`C06`):** lazy `features/mesh-mode` (`3,502 B` gz JS + `1,130 B` gz CSS) registered in `MODE_REGISTRY` (`Alt+3`), empty state hint card (`+ Add primitive` & `Convert Solid` copy), dimmed/locked B-rep solids (`ghost`), BVH sub-element picking (`44 px` touch tolerance, `Alt+click` edge loop, `Ctrl+A` select all, `Tab` Body↔sub toggle, face-center dots), and `Add` (`Shift+A`).
  - **Tools & Boolean (`C07`–`C09`):** `Extrude` (`E`, Region/Each + Normal/Z + orange drag handle overlay), `Subdivide` (`Cuts 1..4`, `Smoothness %`, `500k` warn / `2M` cap), `Merge` (`Alt+M`, At Center / By Distance), `Delete` (`X` / `Delete` elements or whole mesh body in Body mode), and `Boolean` (`meshBoolean.worker.ts` `17,924 B` gz JS + `manifold.wasm` `227,011 B` gz WASM, Apache-2.0, precached in `sw.js`).
- **Resolved defaults & open questions recorded (owner-notified defaults):**
  1. `meshMode` enabled default-ON (`true`) after all of `C05`–`C09` built cleanly within budget.
  2. Imported `.stl`/`.3mf` files stay in `importRegistry.ts` unchanged until converted via explicit `Convert` action (unifying `importRegistry` into the document waits as REWRITE-SCOPE).
  3. `Subdivide` defaults to `Flat midpoint` (`0%` smoothness) with an explicit `Smoothness (%)` field (`0–100%`) in the panel.
  4. Official `manifold-3d@4.0.0` WASM measures `227,011 B` gz (`601,953 B` raw), well inside budget without custom C++ trimming.
  5. `mesh-mode-07-inner-screen` (`752 × 835`, crease-safe `>= 44 px`) and `mesh-mode-08-boolean-panel` (`1280 × 720`) match built layouts.

## Mesh 3D Relief from Depth Maps (Built — `Relief` tool in Mesh Mode)

- **Frames:** `mockups/mesh-relief-spec.json` (`mesh-relief-01..06`, B&W sketches; 4 desktop `1280 × 720`, 2 inner screen `752 × 835`).
- **Resolved design decisions (`MESH-RELIEF-G1..G5`):**
  - `MESH-RELIEF-G1` (Rail & lazy chunk, RESOLVED): Added `Relief` (`tool.meshRelief`) on the Mesh Mode LeftRail and `MeshEmptyCard`; default-ON like Mesh Mode, hosted inside the lazy `features/mesh-mode` chunk (`meshReliefHandlers.ts`, `useMeshReliefState.ts`, `MeshReliefPanel.tsx`) so eager startup JS stays flat.
  - `MESH-RELIEF-G2` (Color-to-depth processing, RESOLVED): `decodeImageFileToRgba` (`PNG`/`JPG`/`WebP`) composites transparent alpha onto white; `computeDepthMapFromRgba` (`@3da/mesh`) maps RGB to `[0..1]` via `Luma` (BT.709), `Red`, `Green`, `Blue`, or `Custom` RGB weights, followed by Brightness (`-1..1`), Contrast (`-1..1`), Gamma (`0.2..3`), Invert, separable Gaussian blur (`0..8 px`), and unsharp edge/detail boost (`0..2`), rendering a live grayscale canvas preview with `Export PNG`.
  - `MESH-RELIEF-G3` (Watertight 3D solid builder, RESOLVED): `buildReliefPolygonMesh` (`@3da/mesh`) generates a closed manifold `PolygonMesh` (`Z = baseThicknessMm + reliefDepthMm * depth` top quad grid + stitched vertical walls + bottom triangle fan to `(0, 0, 0)`), Laplacian smoothing (`0..5` passes), `None`/`Flat`/`Raised` border, default `150 × 100 mm`, `6 mm` relief / `10 mm` base, `160 × 108` grid capped `<= 480k` tris, committed via `MeshBinaryStore`.
  - `MESH-RELIEF-G4` (`Send to CAM Mode`, RESOLVED): Commits the relief `BodyNode` (`geometry: 'mesh'` automatically fed into CAM `meshes`), dispatches fixed wood `CamStockSetup` (`widthX × heightY × (base + reliefZ) mm`, `G54` top-center, `carvera-air`), pre-populates wood `3.175 mm` roughing defaults, and enters CAM Mode (`Alt+6`).
  - `MESH-RELIEF-G5` (Inner screen, RESOLVED): `.mesh-panel--relief` docks at `left: 70px; width: 294px` (`right = 364px < 376px` crease) on `< 1000 px` with `>= 44 px` touch targets.
