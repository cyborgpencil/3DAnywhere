# Scan-to-CAD Research and 3D Anywhere Scan Mode Reverse Engineering Specification

## Owner Decisions (2026-12-26)

These decisions override any conflicting wording in the original research notes below:

- **Scope:** Build all **25 P0 (MVP)** features first, then continue straight into all **15 P1 (Core RE)** features. **P2 (Advanced)** features are out of scope for this rollout.
- **Shared project across Scan Mode and Parts Mode:** Scan Mode and Parts Mode share one project document. Native Parts features (extrude, revolve, holes, fillets, sketches, Booleans, and others) and reverse-engineering features carry directly over between both modes, and imported scans stay available as reference geometry across both modes.
- **Backward compatibility:** Extend the saved project format (Schema 19) and Parts parametric timeline additively while keeping Schema 1–18 projects opening cleanly.
- **Dependencies:** Reuse already-installed libraries (`three-mesh-bvh`, `manifold-3d`, `clipper2-ts`, `replicad`/`opencascade`, `planegcs`, `fflate`) plus the approved **`meshoptimizer`** (MIT) direct dependency for fast mesh decimation and simplification.
- **Large scans (>2M points):** Accept scanner files over 2M points/triangles and auto-simplify a working copy on import while preserving the original raw file locally for final checks and reference.
- **Verification fixtures:** Skip the synthetic glasses-and-nose-bridge test model; verify each tool individually in Scan Mode and Parts Mode using simple generic fixtures.
- **Privacy default:** Reference scans stay on the device by default; sharing a `.3da` project strips reference scans and `scans/*` attachments unless the user explicitly opts in via **Include reference scans when sharing**.

---

## Summary

- **What Revo Design is:** Revopoint's separately sold Windows desktop reverse-engineering app, powered by **QUICKSURFACE**, which KVS Ltd develops on the **Siemens Parasolid** modeling kernel. The scan stays in the scene as a reference mesh while the user rebuilds editable curves, surfaces, and solids over it. [Revo Design](https://www.revopoint3d.com/products/revodesign), [QUICKSURFACE](https://www.quicksurface.com/)
- **License tiers are not a simple ladder:** Personal is non-commercial and exports STL only, but its current comparison table includes thickening, lofts, and Booleans. Standard Revo Design exports STEP/IGES but lacks those solid tools. Pro has the complete set.
- **Recommendation for 3DA:** Build a general **custom-fit adapter** workflow first: align several scans, extract a mechanical profile from one object, extract an organic patch from another, connect the two into one solid, check clearance, and export.
- **How to read this report:** Vendor behavior is cited. Where the vendor does not publish its internal algorithm, the text says so, and any suggested algorithm is an implementation proposal for 3DA. All numerical tolerances proposed for 3DA are starting values to tune, not vendor specifications.

## 1. Revopoint Revo Design / QUICKSURFACE Overview

### 1.1 Architecture

- **Separate capture and design apps:** Revo Scan captures and processes scans. Revo Design is separate software; Revo Scan 5 and Revo Scan 5 MetroX provide a quick transfer link into it.
- **Input:** Revo Design imports **STL, OBJ, and PLY meshes**. QUICKSURFACE Pro also lists **PTX** point clouds. QUICKSURFACE states that an imported mesh needs topology, and it offers polygon reduction for large meshes.
- **Reference-mesh approach:** Designed around noisy, imperfect scans and does not require watertight input. Focused on scan-to-CAD rather than being a full CAD platform, a metrology suite, or an artistic mesh editor.
- **Hybrid history:** Prismatic features (planes, cylinders, holes, extrusions) and freeform surfaces coexist in one parametric model. Earlier features, including freeform surfaces, can be revisited; features can be disabled in the object tree.
- **Kernel and output:** QUICKSURFACE uses Siemens Parasolid. Revo Design lists export to **STEP, IGES, and Parasolid**, subject to license.

### 1.2 Tool Categories

- **Stage A — Import and mesh cleanup:** Polygon reduction with deviation preview, interactive region selection (magic wand, paintbrush, lasso, expand/shrink, invert, hide, isolate), outlier/fragment removal, hole filling (tangent/curvature), de-feature, merge vs repolygonize, automatic segmentation.
- **Stage B — Alignment, datums, and symmetry:** 3-2-1 datum coordinate system, interactive alignment, selection-based symmetry plane with mirrored overlay, N-point (3+ pair) alignment, region-limited ICP fine alignment, global multi-scan fine alignment.
- **Stage C — Parametric and mechanical feature extraction:** Primitive extraction (plane, cylinder, cone, sphere) with design-intent constraints (parallel, perpendicular, coaxial, coincident, offset), interactive cross-sections, multiple/stacked sections & silhouettes, 2D sketch fitting (lines, arcs, circles, splines), clearance offsets.
- **Stage D — Organic freeform surfacing:** 3D sketching snapped to mesh (closest-point, normal-ray, off), fitted B-spline surface patches, trimming/boundary editing, manual quad freeform surfaces, basic and feature-aligned autosurfacing, fill/extend/blend surfaces.
- **Stage E — Hybrid solid modeling:** Extrude/revolve, loft/sweep/pipe, extend/trim/split, offset/thicken, shell, Boolean combine/cut/intersect, fillets/chamfers, mirror/patterns.
- **Stage F — Deviation analysis and export:** Signed deviation heatmap, clearance/interference/wall-thickness checks, zebra/curvature/draft/undercut/overhang analysis, watertight solid validation, STEP/IGES/STL/3MF export.

## 2. Comparable Scan-to-CAD Workflows

| Product or pipeline                | Approach                                                                                               | Lesson for 3DA                                                                                                          |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| **Geomagic Design X**              | Regions group mesh areas into editable features; auto-surfacing kept separate from parametric history. | Store every extraction as an editable feature and distinguish automatic surfacing from intentional parametric features. |
| **Autodesk Fusion Mesh**           | Faceted, prismatic, or organic conversion; mesh section sketches and curve fitting.                    | Offer direct conversion only as a fallback; reconstructed profiles and surfaces are easier to edit.                     |
| **Autodesk Fusion Form**           | T-spline subdivision with Pull to target body (control points vs surface points).                      | Let the user choose whether snapping applies to control points or the actual surface.                                   |
| **Custom-fit eyewear & orthotics** | Parametric models anchored to scan landmarks while preserving natural asymmetry and local relief.      | Use landmarks to position reusable parametric parts, keep asymmetry, and support local relief areas.                    |

## 3. Shared Interaction and Architecture Requirements (3DA)

- **Touch and stylus:** Stylus for precise selection and drawing, fingers for navigation. Every command works with fingers alone; no required hover, right-click, or keyboard modifiers.
- **Foldable inner screen:** One collapsible bottom or side panel at a time, kept clear of the center crease (`x = 376 px`), with `>= 44 px` touch targets; preserve camera and selection state across layout changes.
- **Consistent coordinates:** Viewport overlays (crop boxes, section planes, point pairs, deviation labels) remain accurately aligned after pan, zoom, and Top-locked orthographic view changes.
- **Responsiveness:** Heavy import, simplification, repair, registration, fitting, Booleans, and deviation run in Web Workers with progress and cancellation.
- **Non-destructive data:** Original scans, working meshes, and designed CAD stay separate objects with independent transforms.
- **Kernel roles:** **OCCT** for parametric B-rep solids and STEP; **Manifold** for robust closed-mesh Booleans and print checks. Mesh-only results remain clearly identified as meshes.
- **Licensing (MIT-compatible):**

| Library                  | Role                                                   | License                                            |
| ------------------------ | ------------------------------------------------------ | -------------------------------------------------- |
| `three-mesh-bvh`         | Raycasting, closest-point queries, snapping, deviation | MIT                                                |
| `manifold-3d`            | Mesh Booleans with guaranteed manifold output          | Apache-2.0                                         |
| `clipper2-ts`            | 2D polygon offsets and unions for clearance profiles   | Boost Software License 1.0                         |
| `meshoptimizer`          | Fast mesh simplification and optimization (direct dep) | MIT                                                |
| `replicad` / OpenCascade | B-rep modeling, surfacing, STEP                        | replicad MIT; OpenCascade LGPL-2.1 (separate WASM) |

## 4. Feature Matrix & Priorities

| Stage                               | P0 / MVP (25 features — build first)                                                                                                                                                                                                                                                                                               | P1 / Core RE (15 features — build next)                                                                         | P2 / Advanced (out of scope)                                              |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| **Stage 1 — Import & Cleanup**      | F1.1 Multi-scan import (binary/ASCII STL, OBJ, PLY, XYZ) & local project; >2M auto-simplify keeping original locally; layers (show/hide/lock/color/opacity)<br>F1.2 Interactive region selection<br>F1.3 Crop, delete, outlier removal<br>F1.4 Mesh diagnostics & repair<br>F1.5 Tolerance-controlled decimation (`meshoptimizer`) | F1.6 De-feature & boundary cleanup<br>F1.7 Merge & remesh overlapping scans<br>F1.8 Automatic mesh segmentation | F1.9 Point-cloud surface reconstruction                                   |
| **Stage 2 — Alignment & Datums**    | F2.1 Manual transform & 3-2-1 datum coordinate system<br>F2.2 Multi-scan registration (3+ point pairs + ICP)                                                                                                                                                                                                                       | F2.3 Symmetry plane<br>F2.4 Global alignment of several scans                                                   | F2.5 Automatic registration & scan-to-CAD                                 |
| **Stage 3 — Mechanical Extraction** | F3.1 Interactive cross-sections<br>F3.2 Fit & constrain 2D sketches<br>F3.3 Clearance offsets in sketches<br>F3.4 Basic primitive & axis extraction<br>F3.5 Measurement & caliper calibration                                                                                                                                      | F3.6 Multiple sections, silhouettes & stacked sections<br>F3.7 Extended primitives & design-intent constraints  | F3.8 Auto sketch recognition<br>F3.9 Roll/unroll & helix                  |
| **Stage 4 — Organic Surfacing**     | F4.1 3D sketch snapped to mesh<br>F4.2 Fitted surface patch<br>F4.3 Surface trimming & boundary editing                                                                                                                                                                                                                            | F4.4 Manual quad freeform surface<br>F4.5 Basic automatic surfacing<br>F4.6 Fill, extend & blend surfaces       | F4.7 Feature-aligned autosurfacing<br>F4.8 Flattening & Class-A surfacing |
| **Stage 5 — Hybrid Solids**         | F5.1 Extrude, revolve, holes/slots/bosses<br>F5.2 Offset & thicken surfaces<br>F5.4 Bridge & loft (exact selected nodes)<br>F5.5 Solid & mesh Booleans + clearance cuts<br>F5.6 Fillets & chamfers                                                                                                                                 | F5.3 Variable offset & local relief<br>F5.7 Sweep & pipe<br>F5.8 Shell & split body<br>F5.9 Mirror & patterns   | F5.10 Direct face edit & variable fillet<br>F5.11 Reusable templates      |
| **Stage 6 — Analysis & Export**     | F6.1 Deviation heatmap<br>F6.2 Clearance, interference & wall thickness<br>F6.3 Watertight validation & linked history<br>F6.4 STEP/STL/3MF export (lay-flat default)<br>F6.5 Offline saving/reopen & share privacy controls                                                                                                       | F6.6 Surface quality (zebra/curvature) & manufacturability (draft/undercuts/overhangs)                          | F6.7 Extra formats & reports                                              |

- **Totals:** 25 P0, 15 P1, 9 P2 (P2 out of scope).

## 5. Phased Implementation Plan

1. **Phase 1 (P0 Foundation — built):** F1.1, F6.5 — Schema 19 additive `ScanNode`/`scanRe` data model, binary/ASCII STL + OBJ + PLY + XYZ multi-scan import, units & scale confirmation, `meshoptimizer` direct dependency, >2M auto-simplify preserving original locally, Scan Layers panel (show/hide/lock/color/opacity/isolate), shared Scan+Parts reference visibility, offline save/reopen, and Share privacy toggle (exclude reference scans by default).
2. **Phase 2 (P0 Cleanup / Alignment & Sections — built):**
   - **Cleanup (F1.2–F1.5 — built):** F1.2 interactive region selection (tap-to-grow, brush, lasso, connected components, add/subtract, grow/shrink/invert, hide/isolate/show all, save set to Schema 19); F1.3 crop, delete selected triangles, plane clip splitting crossing triangles, outlier removal & floating fragment detection/removal with live camera-synced markers; F1.4 mesh diagnostics & repair (holes, non-manifold edges, flipped normals, disconnected pieces, fill small/single hole leaving large bores open, fix normals, boundary-locking Taubin smooth); F1.5 tolerance-controlled `meshoptimizer` decimation with Low/Medium/High presets and BVH deviation report (`maxErrorMm`, `rmsErrorMm`, `pctWithinTolerance`) keeping the original locally.
   - **F2.1 Manual transform & 3-2-1 datum alignment (built):** `scanAlignment.ts` + `ScanAlignPanel.tsx` provide rigid matrix compose/decompose, manual XYZ move/rotate, PCA auto-orient, Align to View, Reset, Gram-Schmidt 3-2-1 datum solver (primary plane 3 DOF, secondary axis 2 DOF, tertiary origin 1 DOF with DOF badges), and reusable Parts `PlaneNode` creation while preserving scan scale.
   - **F3.5 Scan measurement & caliper calibration (built):** `scanMeasure.ts` + `ScanMeasurePanel.tsx` provide BVH raycast surface picking, 3D distance, 3-point angle, 3-point circumcircle radius/diameter, scan-to-scan BVH minimum gap, pinned viewport-synced overlay badges (`ScanAlignMeasureOverlay.tsx`), and undoable caliper scale calibration preserving raw original bytes. Sibling Measure Mode `createScanScalePorts().scale` also enforces `node.locked` and updates `scaleFactor`.
   - **F3.1 Live interactive cross-section slicing linked to Parts sketches (built):** `scanSlice.ts` + `ScanSlicePanel.tsx` support transformed and multi-scan slicing, world (`XY`/`XZ`/`YZ`), datum `PlaneNode`, and 2-point normal planes, offset slider + draggable viewport normal handle, closed loops and open chains, saved selection-set filtering, and linked `scan-section-slice` records in `doc.scanRe.features` with **Update Sketch**.
3. **Phase 3 (P0 Registration, Sketch Fitting & 3D Surfacing — built):**
   - **F2.2 Multi-scan registration (built):** `scanRegistration.ts` + `ScanRegisterPanel.tsx` provide 3+ point-pair Kabsch SVD rigid fit (preserving scale, rejecting collinear points), region-filtered coarse-to-fine Huber point-to-plane ICP via `three-mesh-bvh`, RMS/overlap/inlier readouts, and viewport-synced `M`/`F` pair pins (`ScanAlignMeasureOverlay.tsx` + `ScanPhase3Overlay.tsx`).
   - **F3.4 Basic primitive & axis extraction (built):** `scanPrimitives.ts` + `ScanPrimitivesPanel.tsx` fit `Plane`, `Cylinder`, and `Circle` primitives via RANSAC + Gauss-Newton refinement, emitting native Parts `PlaneNode`, `AxisNode`, `PointNode`, and circle `SketchNode` references (sphere/cone stay in P1).
   - **F3.2 Fitted 2D sketches (built):** `scanSketchFit.ts` + `scanSketchFitCommands.ts` fit section closed loops and open chains into editable native `circle`, `line`, `arc`, and `spline` entities with `horizontal`/`vertical`/`concentric` constraints and `length`/`diameter`/`radius` dimensions.
   - **F3.3 Clearance offsets in sketches (built):** `scanClearanceOffset.ts` + `scanClearancePresets.ts` provide `clipper2-ts` inward/outward/dual-wall shell offsets (`Snug 0.15`, `Normal 0.25`, `Loose 0.40 mm`), collapse guards, and direct existing-sketch offsetting inside the lazy `scanModeFeature` chunk.
   - **F4.1 3D sketch snapped to mesh (`scanSketch3dSnap.ts` + `ScanSketch3dPanel.tsx` + `ScanSurfaceOverlay.tsx` — built):** BVH closest-point, normal-ray (leaving misses unchanged), and free-space `'off'` snapping; arc-length resampling, 3D Douglas-Peucker simplification, live distance & pass/fail badge synced across pan, zoom, and Top-locked Ortho; emits native `space: '3d'` `SketchNode` + `SketchSplineEntity` + `scan-3d-sketch` RE feature shared with Parts Mode.
   - **F4.2 Fitted organic surface patch (`scanSurfaceFit.ts` + `ScanSurfacePanel.tsx` — built):** Regularized tensor-product cubic B-spline heightfield fit over PCA local frame with `Smooth ↔ Detailed` control, optional auto grid (`5..12`) to target P95 tolerance, boundary extension (`10%` default), and RMS/P95/Max deviation metrics.
   - **F4.3 Surface trimming & boundary editing (`scanSurfaceTrim.ts` — built):** Exact UV polygon edge-crossing triangle split (`inside`/`outside`), self-intersection guard preserving the last valid surface, plane trimming, boundary loop extraction, anchor-pinned Taubin smoothing, and surface-projected point editing.
   - **F5.2 Offset & thicken surface (`scanSurfaceThicken.ts` — built):** Welded smooth area-weighted normal displacement (`outside`/`inside`/`both`, Taubin fairing), oriented side-wall stitching closing outer and inner bore boundaries watertight, inverted/self-intersecting triangle detection, signed volume & minimum thickness reporting, committed dynamically as shared `BodyNode` mesh solids (`scanSurfaceBridge.ts`).
4. **Phase 4 (P0 Solids, Hybrid Booleans & Deviation/Clearance):**
   - **Solids & Hybrid Booleans (F5.1, F5.4–F5.6 — built):** `scanSolidCommands.ts` + `ScanSolidsPanel.tsx` (`Build` / `Join / Finish` tabs) emit native Parts `ExtrudeFeature`, `RevolveFeature`, mounting `HoleFeature` (M3–M6/custom, simple/cbore/csink), obround slot, hollow/solid boss, exact-point `BridgeFeature` (2D, offset construction plane, and 3D scan sketches; zero proximity auto-pick), multi-profile `LoftFeature`, and `FilletFeature` (fillet/chamfer retaining previous valid solid on failure), with `Open in Parts` carry-over and `2D`-folder support in `collectClosedBridgeSketches`. `scanHybridBoolean.ts` + `ScanHybridBooleanPanel.tsx` + `scanSolidsBridge.ts` (mirrored in Parts `Boolean`) route B-rep ↔ B-rep (0 clearance) to native OCCT and any `Mesh`/`Scan` operand or clearance cut (`> 0 mm`) lazily to `manifold-3d` in the compute worker, clearly tagging results as `Mesh-only`, requiring an explicit closed-cutter build for open scans, and syncing markers/badges across pan, zoom, and Top-locked Ortho via `ScanSolidsOverlay.tsx`. `stepExport.ts` / `fileTransfer.ts` emit clear mesh-only warnings for download, Share, and Google Drive save on both mesh-only and mixed projects.
   - **Deviation & Clearance Analysis (F6.1–F6.2):** parallel Phase 4 track.
5. **Phase 5 (P0 Validation, History & Export):** F6.3–F6.4 plus full individual-tool verification of all 25 P0 features.
6. **Phase 6 (P1 Core Mesh, Alignment & Sketching):** F1.6–F1.8 and F2.3–F2.4, F3.6–F3.7.
7. **Phase 7 (P1 Core Surfacing, Solids & Analysis):** F4.4–F4.6 and F5.3, F5.7–F5.9, F6.6.

## 6. Open Questions & Assumptions

- **Assumed defaults:** Reference scans are visible in Parts Mode by default (toggleable in Scan Layers). Local `.3da` save/backup exports include reference scans and originals; Share choices sheet defaults **Include reference scans when sharing** to **OFF**.
- **Scanner formats:** Binary/ASCII STL, OBJ, PLY, and XYZ are supported today; point-cloud surface reconstruction (F1.9) remains out of scope (P2).
- **Large-scan memory budget:** Working copy cap is `2,000,000` points/triangles (auto-simplified on import); original raw cap is `20,000,000` points/triangles, kept locally. Real-device foldable memory limits remain open for profiling.
- **STEP import for mating CAD:** Already available via `Files › Import 3D…`; tighter scan-to-STEP alignment (F2.5) is P2.
