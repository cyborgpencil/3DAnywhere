# Draw Mode (`Alt+1`) Architecture & Requirements

Technical specification and consolidation plan for merging **Sketch** and **SVG** modes into a single unified **Draw** mode (`drawMode` feature flag).

## 1. Core Requirements

1. **Shared Building Blocks (`SketchNode` + `SketchEntity`):** Lines, nodes, arcs, circles, rectangles, splines, polygons, ellipses, text outlines, dimensions, and constraints share one unified data representation that converts into **B-Rep Solids**, **Polygon Meshes**, and **SVG / DXF / Machine (CNC, Laser, Drag-knife) outputs**.
2. **Plane-Optional Drawing (Planar + 3D Sketch):** Drawing works equally on any auto-detected or picked plane / solid face (`Auto plane`, `Pick plane…`, `Change…`, `View plane`) **or** free in 3D space with no plane (`SketchNode.space = '3d'`, live XYZ triad and depth input).
3. **Outliner `2D` Folder & Document-Level Layers:**
   - Every finished planar or 3D sketch auto-routes into a built-in **`2D` folder** (`FolderNode.role = '2d'`) in the Outliner unless already parented inside a `Document` or Layer.
   - The `2D` folder hosts ordered **Layer** objects (`DrawLayerNode`) supporting **add, remove, rename, reorder, hide/show, and lock/unlock**, plus **adding, moving between, and removing sketches** in single-step undoable commands.
   - Composes cleanly with per-sketch entity intents (`SketchLayerIntent`: `cut`, `engrave`, `score`, `draw`, `extrude`) for CNC/Laser/Drag-knife workflows.
4. **SVG `Document` Object (Artboard Container):**
   - First-class `SvgDocumentNode` inside the `2D` folder acting as a drawable container for sketches with dedicated SVG settings: **size (`widthMm`, `heightMm`) & page presets, units (`mm`, `in`, `px`), `viewBox` (`x`, `y`, `width`, `height`, auto-sync toggle), background (`white`, `grid`, `transparent`, custom colour), and per-document SVG/Machine export defaults**.
5. **100% Sketch & SVG Parity:** Every existing Sketch tool, constraint, dimension, 3D Sketch capability, SVG artwork tool (`Offset`, `Hatch fill`, `Stroke to outline`, `Combine regions`, worker-backed `Trace image`), `SVG to extrude`, `Import/Export SVG & DXF`, and `Export for machine…` (`2.5D Simulate`) stays intact on the shared Draw base.

## 2. Schema 16 Data Model & Migration Contract

- **Schema version bump (`15 -> 16`, additive):**
  - `FolderNode.role?: 'images' | '2d'` identifies the single built-in `2D` folder under `rootAssemblyId`.
  - `DrawLayerNode` (`kind: 'draw-layer'`) stores ordered `childIds`, `color`, `intent`, `visible` (cascades to descendant sketches), and `locked` (blocks sketch edits while preserving export).
  - `SvgDocumentNode` (`kind: 'svg-document'`) stores artboard geometry (`planeId`, `widthMm`, `heightMm`, `preset`, `units`, `viewBox`, `background`, `exportSettings`) and ordered child sketches/layers (`childIds`).
- **Backwards compatibility:** Schema `1..15` projects upgrade cleanly via `migrateDocument`; `ExtrudeFeature.sketchId`, `CutFeature.sketchId`, `RevolveFeature.sketchId`, `SweepFeature`, `LoftFeature`, and `SplitFeature` continue resolving `doc.nodes[sketchId]` by ID so moving a sketch into the `2D` folder, a layer, or a `Document` never breaks parametric rebuilds.
- **Workspace normalization:** When `drawMode` is enabled, saved `'sketch'` / `'svg'` workspace mode entries map cleanly to `'draw'`.

## 3. Shared Conversion Pipeline & Lazy Bundle Strategy

- **Outputs from one `SketchNode`:**
  - **Solid:** Part `Extrude`, `Cut`, `Revolve`, `Sweep`, `Loft`, `Split`, `Bridge`, and `SVG to extrude` closed-region extraction (`extrudeRegions.ts`).
  - **Mesh:** Direct `Sketch -> Mesh` tessellation/extrusion producing editable `@3da/mesh` `BodyNode` geometry (Schema 13).
  - **2D / Machine:** Wider SVG export (layer-aware & `SvgDocumentNode`-aware), DXF, HPGL, and CNC/Laser/Drag-knife G-code + worker 2.5D heightfield simulation.
- **Bundle cap discipline:** Draw mode (`app/packages/features/draw-mode/`) loads as a lazy chunk under `MODE_REGISTRY`, reusing existing `features/svg-outputs`, `features/svg-mode` (Image Trace + `@3da/compute`), `features/sketch-3d`, and `@3da/io` SVG codecs to stay within the `512,000 B` initial-load and `1,450,000 B` total precached gzip JS budgets.

## 4. Phased Delivery & Parity Checklist

1. **Phase 1 — Core Schema 16, `2D` folder/layer/Document commands & `drawMode: false` flag** (built behind `drawMode: false`).
2. **Phase 2 — Outliner `2D` folder, Layer controls (add/remove/rename/reorder/hide/lock/move) & auto-send on sketch finish** (built behind `drawMode: false`).
3. **Phase 3 — `SvgDocumentNode` artboard rendering, Document Settings panel & SVG import/export binding** (built behind `drawMode: false`).
4. **Phase 4 — Unified lazy `features/draw-mode/` rail (Sketch + SVG + `Trace` + `To Mesh` conversion) under `?flag-drawMode=1`** (built behind `drawMode: false`: `DRAW_MODE_MANIFEST` in `MODE_REGISTRY` (`Alt+1` Draw, `Alt+4` Document Settings shortcut via `AppDrawLayersOverlay`), `@3da/ui` `'draw'` support across `LeftRail`/`RightRail`/`StatusPill`/`SketchScreen`/`useModeDropdown`, `withDrawModeScreenProps.tsx` exposing the `Convert` flyout and Trace chrome alongside unified `Modify` tools, and lazy `drawConvertLoader.ts` -> `drawConvertFeature.ts` -> `buildPolygonMeshFromSketch` + `triangulatePolygonWithHoles` creating watertight `@3da/mesh` bodies).
5. **Phase 5 — Flip `drawMode: true` default-ON (`?flag-drawMode=0` opt-out) with full Sketch + SVG Playwright parity.**

## 5. Sources

- [design/draw-mode/README.md](../../../design/draw-mode/README.md)
- [docs/reference/svg-features/README.md](../svg-features/README.md)
- [docs/reference/3d-sketch/README.md](../3d-sketch/README.md)
- [ARCHITECTURE.md](../../../ARCHITECTURE.md)
