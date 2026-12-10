# design\mesh-mode

**Mesh Mode** (approved by the owner 2026-12-03; foundation built 2026-12-09 behind `meshMode` (default off); the mode, tools and Boolean are in the build queue: designed means build, owner 2026-12-04): a third mode next to Sketch and Part for editing polygon meshes. It covers vertex, edge and face selection and a small set of mesh tools. Frames: `mesh-mode\mockups\` (desktop 1280 × 720). Source: `mesh_mode_v2.py`. PNGs are git-ignored; rebuild them with `python mesh_mode_v2.py`, then `python ../../mockup-kit/render_v2.py --size 1280x720 --scale 1 mesh-mode-0*.html`.

Decisions and open questions live in `DESIGN.md` §15 (single source). This file covers the frames, the architecture fit, the build dependency and the follow-ups.

## Frames

| Frame | Shows |
| --- | --- |
| `mesh-mode-01-mode-switch` | The `Sketch / Part / Mesh` switch (superseded by the Mode drop-down, `design/mode-dropdown`), the empty state (no mesh body yet; Add primitive or Convert), and the solid dimmed and locked. |
| `mesh-mode-02-select-vertex` | Vertex mode: the Select panel (Body · Vertex 1 · Edge 2 · Face 3 · X-ray), selected and hovered vertices, and tools enabled by selection. |
| `mesh-mode-03-select-edge` | Edge mode: an Alt+click edge loop and a hovered edge. |
| `mesh-mode-04-select-face` | Face mode: face-centre dots, a selected face, a hovered face, and the face info label. |
| `mesh-mode-05-tools-add-primitive` | The Mesh rail (Add, Extrude, Subdivide, Merge, Delete; Inset, Bevel, Loop cut and Bridge later) and the Add menu (Cube, Sphere, Cylinder, Plane), with a sphere being placed. |
| `mesh-mode-06-extrude-face-in-progress` | Extrude face with its left slide-out panel (Distance, Direction, Faces, result counts, ✗ Cancel / ✓ OK), live preview and the orange distance arrow. |

The frames keep today's look: opaque menus and the current view cube.

## Build dependency

- **Mesh Mode cannot be built before the plugin refactor** (`ARCHITECTURE.md` §19.3 step 3, approved 2026-12-03, in progress since 2026-12-04). Mesh Mode must ship as its own lazy chunk; initial-load headroom is in `AGENTS.md` (Bundle caps).
- **It also needs these steps first:**
  - **The retained renderer (step 4):** a per-element highlight attribute and drag preview. A full scene rebuild is too slow for dragging vertices.
  - **BVH picking and per-body mesh versions (step 5):** vertex and edge picks need a screen-space nearest-element query on top of the BVH.
- **Vertex, edge and face selection is built first** (its own lazy chunk; BVH picking is built). It shares its sub-element highlight and picking code with node, edge and face editing (step 6; `AGENTS.md` §2 step 4, "imported meshes with the same editing as solids"), so plan the two together.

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
- **`AppMode`:** the `AppMode` list in the `ARCHITECTURE.md` §6 `Tool` interface is stale and needs `mesh`.
- **Architecture docs:** move the data model, the new package and the undo storage into `ARCHITECTURE.md` (§4 layers, §11 folders, §14 file format, §18 open questions).
- **Inner-screen items:** the Mode drop-down has a 44 × 44 touch target on the inner screen (built, `design/inner-screen`); a touch hit radius of about 44 px for vertices comes with the Mesh Mode build.
- **No app code until the plugin refactor lands.**

## Build status (2026-12-09)

- **Built (C05, no visible change):** `@3da/mesh` (polygon mesh with kept quads and n-gons, ear-clip triangulation with a triangle-to-face map, edge table, quad edge loops, watertight and manifold diagnostics, vertex weld, Cube/Plane/Cylinder/Sphere builders, binary codec, copy-on-write `MeshBinaryStore`, selection remap tables), Schema `12 -> 13` (optional `BodyNode.geometry`, `meshRef`, `sourceKind`; payloads in `meshes/<id>.bin`), `addMeshBodyCommand` and `setMeshRefCommand` (an edit is one undo step that swaps the `MeshRef`), the app mesh registry that saves and reloads payloads with the project, and the `meshMode` flag (default off).
- **Not built yet:** the Mode dropdown entry (`Alt+3`), selection, `Add`, `Extrude`, `Subdivide`, `Merge`, `Delete` and Boolean (C06 to C09), and the `Convert to Mesh` action. STL and 3MF imports stay in `importRegistry` until the explicit convert action lands; moving them into the document needs a REWRITE SCOPE note first.
- **Resolved defaults (2026-12-09):** triangle warning at 500,000 and hard cap at 2,000,000 (same as the import caps), at most 64 mesh bodies and 128 MB per mesh payload, mesh edits are destructive and undo-only (never in the parametric feature list).
