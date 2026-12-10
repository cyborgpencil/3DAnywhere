# design/scan-mode

**Scan Mode (`Alt+5`)** imports, cleans, decimates, remeshes, reconstructs, and section-slices 3D point clouds (`PLY`, `OBJ`, `XYZ`) inside a dedicated lazy-loaded mode (`app/packages/features/scan-mode/`) backed by `@3da/compute` workers and a retained `THREE.Points` scene layer in `@3da/render`.

Desktop frames (`1280 × 720`) and the inner-screen frame (`752 × 835` at `3x`) live in `design/scan-mode/mockups/`; source `scan_mode_v2.py`.

## Frames

| Frame                         | Viewport           | Status                                        | Shows                                                                                                                                      |
| ----------------------------- | ------------------ | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `scan-01-overview-import`     | `1280 × 720`       | built (`scanMode: true`, frame check registered) | Mode dropdown showing built modes (`Sketch`, `Part`, `SVG`, `Scan`, `CAM`, `Materials`), Scan left rail, and `Import Scan` dialog (`PLY`/`OBJ`/`XYZ`). |
| `scan-02-crop-clean`          | `1280 × 720`       | built (`frame-check` registered)              | `Crop` active on left rail with `Crop & Clean` card (`Crop Box` / `Outliers`), dashed turquoise crop box, and orange trimmed outlier dots. |
| `scan-03-decimate-reconstruct`| `1280 × 720`       | built (`frame-check` registered)              | `Reconstruct` active with `Reconstruct & Decimate` worker card (`Voxel SDF`, `Target faces`, `Depth`, progress bar, `Cancel Job` / `Apply Mesh`). |
| `scan-04-section-slice`       | `1280 × 720`       | built (`frame-check` registered)              | `Slice` active with `Section Slice` card (`XY`/`XZ`/`YZ`, `Offset`, closed loop count, `Flip` / `Send to Sketch`), slice plane & contour.  |
| `scan-05-inner-screen`        | `752 × 835` (`3x`) | built (`scan-mode.spec.ts` inner-screen check) | Inner-screen crease-safe Scan `Decimate` layout (`x = 376` center fold): card strictly left of crease with `>= 44 px` touch targets.       |

## Open Questions & Chosen Defaults

1. **Point-count cap:** Default import cap is **`2,000,000` points** per scan, with automatic **`<= 500,000` display LOD stride** on the canvas so interactive orbit stays smooth on desktop and mobile GPUs. *(Open for owner adjustment.)*
2. **`Convert to Mesh` coupling:** Ships standalone so `To Mesh` reconstructs (when needed) and exports clean binary `.stl` or `.3mf` meshes directly without waiting for a separate Mesh Mode `MeshNode`. *(Open for owner preference when Mesh Mode lands.)*
3. **WASM precaching:** Ships a zero-dependency MIT-clean pure TypeScript `ScanComputeEngine` inside the lazy `@3da/compute` worker (`0 B` extra WASM precached today), while `docs/decisions/0002-scan-wasm-engine.md` reserves a **`< 500 KB` gzipped** budget for an optional Phase 2 MIT C++ WASM (`meshoptimizer` + `PoissonRecon`) drop-in. *(Open for owner confirmation before adding a separate Scan WASM artifact.)*
