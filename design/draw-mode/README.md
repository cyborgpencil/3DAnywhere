# design/draw-mode

**Draw Mode (`Alt+1`, planned behind `drawMode`)** consolidates **Sketch Mode** and **SVG Mode (`Alt+4`)** into a single mode built on one shared `SketchNode` vector/3D representation that converts to B-Rep solids, polygon meshes, SVG/DXF files, and machine toolpaths.

Reference spec: [docs/reference/draw-mode/README.md](../../docs/reference/draw-mode/README.md).

## Frames (B&W Sketches)

B&W wireframe plan frames (`1280 × 720` desktop and `752 × 835` crease-safe inner screen) generated via the B&W sketch kit:

| Frame                                    | Viewport           | Status                           | Shows                                                                                                                                                                      |
| ---------------------------------------- | ------------------ | -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `draw-mode-layers-01-desktop`            | `1280 × 720`       | built (behind `drawMode: false`) | Active sketch strip `Finish` button auto-sending sketches into Outliner `2D` folder, `DrawLayersPanel` (add/rename/reorder/eye/lock/delete/sketch assignment).             |
| `draw-mode-layers-02-inner`              | `752 × 835` (`3x`) | built (behind `drawMode: false`) | Crease-safe `2D Layers` panel (`92..360 px` clearing `x = 376 px` fold) with `>= 44 × 44 px` touch targets and `Finish` button.                                            |
| `draw-mode-01-desktop-overview`          | `1280 × 720`       | planned                          | Mode dropdown set to `Draw` (`Alt+1`), unified Sketch + SVG left rail, Outliner `2D` folder with add/remove/rename/reorder/hide/lock layers, `Document 1`, and `Sketch 1`. |
| `draw-mode-02-desktop-document-artboard` | `1280 × 720`       | planned                          | `SvgDocumentNode` artboard frame (`210 × 297 mm` A4) containing child sketches plus `Document Settings` panel (preset, W×H, units, viewBox, background, export stroke).    |
| `draw-mode-03-desktop-3d-and-convert`    | `1280 × 720`       | planned                          | Planar face sketch coexisting with plane-free `3D Sketch` inside the `2D` folder plus `Build / Convert` actions (`Extrude Solid`, `To Mesh`, `Export SVG`, `Machine`).     |
| `draw-mode-04-inner-screen`              | `752 × 835` (`3x`) | planned                          | Crease-safe inner-screen Draw Mode layout (`x = 376 px` fold): `>= 44 px` rail targets and `2D Folder & Document` sheet docked left of fold (`x <= 356 px`).               |

## Stated Design Guesses (`DM1`–`DM10`, Planned)

1. **`DM1` (Unified mode entry):** When `drawMode` is enabled, `ModeDropdown` replaces separate `Sketch` and `SVG` entries with **`Draw`** (`Alt+1`), while `Alt+4` and SVG commands route directly into Draw Mode's Document/Artwork tools.
2. **`DM2` (Non-breaking auto-send to `2D` folder):** Finishing any planar or 3D sketch automatically parents it into the Outliner **`2D` folder** (or active Layer/`Document`) without mutating sketch IDs referenced by downstream Part features.
3. **`DM3` (Document Layers + per-sketch entity intents):** `DrawLayerNode` organizes whole sketches (add/remove/rename/reorder/hide/lock/move), composing cleanly with per-sketch `SketchLayer` intents (`cut`, `engrave`, `score`, `draw`, `extrude`).
4. **`DM4` (`Document` artboard coordinate origin):** `SvgDocumentNode` defaults to center-origin `viewBox` (`-W/2, -H/2, W, H`) on its `planeId` so origin-centered sketches align cleanly with the page bounds.
5. **`DM5` (Inner-screen crease safety):** Below `1000 px` / coarse pointers, all Draw panels dock strictly left or right of `x = 376 px` with `>= 44 × 44 px` touch targets.
6. **`DM6` (Non-destructive Layer delete):** Deleting a `DrawLayerNode` promotes its child sketches up into the `2D` folder in the same undo step.
7. **`DM7` (Layer lock behavior):** Locking a `DrawLayerNode` or `SvgDocumentNode` blocks sketch edits/drags on descendants while allowing inspection and SVG/CAD export.
8. **`DM8` (Shared `To Mesh` conversion):** Converting a sketch creates an editable `@3da/mesh` `BodyNode` in one undo step without altering the source sketch.
9. **`DM9` (Flag-gated phased build):** Data model, Outliner `2D` folder/layers, `Document` object, and unified rail build behind `drawMode: false` before final parity enablement.
10. **`DM10` (Schema 16 lossless upgrade):** Schema `1..15` files migrate cleanly to Schema `16`, preserving existing sketches, 3D sketches, and Part feature references.
