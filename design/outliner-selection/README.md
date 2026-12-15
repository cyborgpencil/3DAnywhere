# Outliner Selection, Silhouette Outlines & Double-Tap — Design

**Scope (resolved decisions & stated guesses):**
1. **Universal screen-space selection silhouette outline (every path & 3D mode):**
   - Selected visible objects (solids, meshes, parametric parts, Boolean combos, reference images, and 3D-backdrop selected bodies in Sketch/Materials/Mesh/Motion/CAM/Scan) render with a Blender-style **orange screen-space silhouette outline** via `@3da/render` `selectionOutlinePass.ts` (`WebGLRenderTarget` occluder-depth + full-vs-visible mask composite, `0.0 ms` cost when nothing is selected) while preserving natural shaded surface contrast without internal wireframe clutter.
   - **Thickness (stated guess):** **`3 px`** on desktop (`viewport >= 1000 px`, fine pointer) and **`4 px`** on inner screen (`viewport < 1000 px` or coarse pointer).
   - **Occluded see-through silhouette (stated guess):** Segments of a selected object hidden behind another foreground solid stay visible as a dimmer see-through orange outline (`0.38` active, `0.26` secondary opacity).
   - **Active vs secondary selection distinction (stated guess):** The primary/most-recently-selected item draws at full bright `#ff9f1c` (`1.00` opacity), while other selected items in a group or multi-select draw slightly fainter (`#e88915` at `0.72` opacity) with crisp per-object separation boundaries.
   - **Every selection path:** Viewport click/tap, `Shift`/`Ctrl` multi-select, box/circle/lasso/paint select, Outliner single/group/multi-select, Command Search (`Select all`), parametric objects, components/assemblies/folders, Boolean combos, and reference images (both 3D world quads and `3 px` `#ff9f1c` border in 2D Sketch view).
   - Selecting a **group** (`Component`, `Folder`, `Assembly`, parametric group, or Boolean combo) selects **every object in the group** and outlines each one in the scene.
   - Selecting a **hidden object** (directly or inside a group, including hidden reference images) shows a **persistent orange ghost outline** (`#ff9f1c` dashed wireframe + faint silhouette) in the viewport **without unhiding** the object. The ghost outline has **no timer** and stays until the object is unhidden or something else is selected (or selection is cleared).
2. **Double-tap on an Outliner row** (object, multi-select, or group):
   - Performs the exact same selection (and preserves an active multi-select when double-tapping a member row), **AND** runs **Look at**:
     - Single selected object: aims the camera at that object's bounding-box center.
     - Multiple selected objects / group: aims the camera at the **average of the individual bounding-box centers**.

## Frames
B&W sketch frames (`outliner-sel-bw-01..04`, generated via `B&W sketch kit`) capture the thick screen-space silhouette, occluded see-through pass, active vs secondary contrast, group/multi-select, and hidden dashed ghost; earlier HTML sources (`outliner-sel-01..04`) live in [mockups/](mockups/). PNGs render git-ignored (`1280 × 720` desktop; `752 × 835 @ 3x` inner screen).

| Frame | Size | Status | Covers |
| --- | --- | --- | --- |
| `outliner-sel-bw-01-single-occluded-desktop` | 1280 × 720 (`B&W sketch kit`) | Built | Desktop `3 px` silhouette, dimmer `0.38` occluded see-through segment behind foreground body, hidden dashed ghost unchanged |
| `outliner-sel-bw-02-group-multiselect-desktop` | 1280 × 720 (`B&W sketch kit`) | Built | Group / multi-select across parametric, Boolean, and image items (`#ff9f1c` `1.0` active vs `#e88915` `0.72` secondary) |
| `outliner-sel-bw-03-single-inner` | 752 × 835 (`B&W sketch kit`) | Built | Inner-screen `4 px` silhouette + occluded see-through segment with crease-safe Outliner (`>= 44 px`) |
| `outliner-sel-bw-04-group-multiselect-inner` | 752 × 835 (`B&W sketch kit`) | Built | Inner-screen `4 px` group & multi-select active vs secondary distinction |

## Open Questions (stated guesses)
- Silhouette thickness (`3 px` desktop, `4 px` inner screen), active vs secondary contrast (`#ff9f1c` `1.00` vs `#e88915` `0.72`), and occluded see-through opacity (`0.38` active, `0.26` secondary) are stated guesses ready for live visual review.
