# design/scan-mode

**Scan Mode (`Alt+5`)** imports, manages layers for, cleans, decimates (via `meshoptimizer`), remeshes, reconstructs, and section-slices 3D point clouds and meshes (`STL` binary/ASCII, `OBJ`, `PLY`, `XYZ`) inside a dedicated lazy-loaded mode (`app/packages/features/scan-mode/`) backed by `@3da/compute` workers and a retained Three.js scene layer in `@3da/render`.

Desktop frames (`1280 × 720`) and inner-screen frames (`752 × 835`) live in `design/scan-mode/mockups/`; source `scan_mode_v2.py`. New UI screens use black-and-white wireframe sketches (`scan-re-p1-01..04`, `scan-re-p2-01..04`).

## Frames

| Frame                         | Viewport           | Status                                        | Shows                                                                                                                                      |
| ----------------------------- | ------------------ | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `scan-01-overview-import`     | `1280 × 720`       | built (`scanMode: true`, frame check registered) | Mode dropdown showing built modes, Scan left rail, and `Import Scan` dialog (`STL`/`OBJ`/`PLY`/`XYZ`). |
| `scan-02-crop-clean`          | `1280 × 720`       | built (`frame-check` registered)              | `Crop` active on left rail with `Crop & Clean` card (`Crop Box` / `Outliers`), dashed turquoise crop box, and orange trimmed outlier dots. |
| `scan-03-decimate-reconstruct`| `1280 × 720`       | built (`frame-check` registered)              | `Reconstruct` active with `Reconstruct & Decimate` worker card (`Voxel SDF`, `Target faces`, `Depth`, progress bar, `Cancel Job` / `Apply Mesh`). |
| `scan-04-section-slice`       | `1280 × 720`       | built (`frame-check` registered)              | `Slice` active with `Section Slice` card (`XY`/`XZ`/`YZ`, `Offset`, closed loop count, `Flip` / `Send to Sketch`), slice plane & contour.  |
| `scan-05-inner-screen`        | `752 × 835` (`3x`) | built (`scan-mode.spec.ts` inner-screen check) | Inner-screen crease-safe Scan `Decimate` layout (`x = 376` center fold): card strictly left of crease with `>= 44 px` touch targets.       |
| `scan-re-p1-01-import-desktop` | `1280 × 720`    | built (B&W sketch)                            | Multi-file `STL`/`OBJ`/`PLY`/`XYZ` import, `Units` + `Scale` confirmation, and `>2M` auto-simplify badge preserving original locally.      |
| `scan-re-p1-02-layers-desktop` | `1280 × 720`    | built (B&W sketch)                            | `Scan Layers` panel: show/hide, lock, color swatch, opacity slider, hold-to-isolate, `Show All`, and shared `Show scans in Parts Mode`.    |
| `scan-re-p1-03-inner-screen`   | `752 × 835`     | built (B&W sketch)                            | Inner-screen crease-safe `Scan Layers` panel strictly left of `x = 376` with `>= 44 px` touch targets.                                     |
| `scan-re-p1-04-share-privacy-desktop` | `1280 × 720` | built (B&W sketch)                       | `Share` choices sheet & Export menu privacy toggle `Include reference scans when sharing` (default OFF).                                   |
| `scan-re-p2-01-select-desktop`        | `1280 × 720` | built (B&W sketch)                       | Interactive `Scan · Select` panel (`Grow`/`Brush`/`Lasso`/`Piece`, `Add`/`Remove`, `Visible only`, mask & visibility actions, `Save Set`, `Delete`). |
| `scan-re-p2-02-repair-desktop`        | `1280 × 720` | built (B&W sketch)                       | `Scan · Repair` diagnostics (holes, non-manifold, flipped normals, pieces, watertight), hole list with projected pins, `Max hole edges`, `Fill Small`, `Fix Normals`, Taubin smooth. |
| `scan-re-p2-03-decimate-desktop`      | `1280 × 720` | built (B&W sketch)                       | `Scan · Decimate` with `Low`/`Med`/`High` presets, `Tolerance (mm)`, `Preview`, and `meshoptimizer` + BVH deviation readout keeping original locally. |
| `scan-re-p2-04-inner-screen`          | `752 × 835`  | built (B&W sketch)                       | Inner-screen crease-safe `Scan · Select` / `Scan · Repair` panel strictly left of `x = 376` with `>= 44 px` touch targets.                 |

## Open Questions & Chosen Defaults

1. **Working vs original caps (resolved for Phase 1):** Working copy cap is **`2,000,000` points/triangles** with automatic **`<= 500,000` display LOD stride** on the canvas; raw scanner files over `2M` (up to **`20,000,000`** points/triangles) are accepted and auto-simplified on import via `meshoptimizer/simplifier` (or voxel decimation for raw clouds) while keeping the original file locally in OPFS (`scans/<id>.orig.<ext>`). *(Open for real-device foldable memory profiling.)*
2. **Shared Scan & Parts reference visibility:** Reference scans remain visible in Parts Mode by default (toggleable via `Show scans in Parts Mode` in `Scan Layers`). *(Resolved guess.)*
3. **Offline backup vs Share privacy:** Local saves and direct `.3da` backup exports keep reference scans and originals offline; **Share…** strips `ScanNode`s, `scans/*` attachments, and scan-linked selections/RE features by default unless the user opts in with **Include reference scans when sharing**. *(Resolved owner decision.)*
4. **Mesh decimation engine:** Ships **`meshoptimizer`** (`meshoptimizer/simplifier`, MIT, direct dependency) inside the lazy Scan compute worker for indexed mesh simplification and auto-simplify. *(Resolved owner decision.)*
5. **Cleanup selection & repair defaults (resolved for Phase 2):** Region `Select` (`lasso` icon) defaults to `Add` + `Visible only` ON; `Crop & Clean` keeps all box/outlier controls and adds `Plane Clip` + `Floating Fragments` (default max `24` tris); `Repair` (`modify` icon) defaults `Max hole edges` to `8` so large intentional openings (tube bores) stay open, locks boundary vertices during Taubin smoothing (`3` iters), and projects hole/fragment marker pins via `useViewportProjector()`. *(Resolved guesses; open for tuning from real scanner captures.)*
