# design/photo-trace

**Photo Trace (`Convert › Photo trace` in Draw Mode `Alt+1`)** brings real-world flat parts and sketches into Draw Mode at true `1:1` millimetre scale from a camera photo or imported image: capture or open a photo, rectify perspective and scale (`Fiducial markers`, `4 Corners`, or `Scale bar`), tune threshold/contrast and contour extraction (`Outside`, `Inside`, `All`, `Centerline`), then insert crisp `1:1` `SketchEntity` paths onto the active Draw artboard or export a `1:1` mm SVG. It runs fully offline inside a lazy module (`app/packages/features/photo-trace/`) reusing the shared `photo-calibration` library (`app/packages/features/photo-calibration/`), behind the default-OFF `photoTrace` flag (`?flag-photoTrace=1` preview) until Phase 2 lands. Research and the phased plan: `docs/reference/shaper-trace/README.md`.

Black-and-white wireframe sketches (`1280 × 720` desktop, `752 × 835` inner screen with the Fold crease at `x = 376`) live in `design/photo-trace/mockups/`; the sketch spec is `photo-trace-p1.json` (PNGs are git-ignored).

## Frames

| Frame                              | Viewport           | Status | Shows                                                                                                                                                                                                                                                                                                                                                                    |
| ---------------------------------- | ------------------ | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `photo-trace-01-desktop-calibrate` | `1280 × 720`       | built  | Draw Mode active with Photo Trace workspace open: stage showing angled photo of a bracket inside four corner fiducial markers, left panel `1 Photo` (`Camera`, `Open photo`, `Freeze`) & `2 Calibrate` (`Markers` / `4 Corners` / `Scale bar`, preset `A4` / `Letter` / `Card` / `Custom`, `Detect markers`, `Print sheet…`, `Rectify`, `mm/px` + RMS + `± mm` readout). |
| `photo-trace-02-desktop-trace`     | `1280 × 720`       | built  | Rectified `1:1` mm preview with overlaid vector contours, `3 Trace` controls (`Threshold`, `Contrast`, `Invert`, `Outside` / `Inside` / `All` / `Centerline`, `Simplify mm`), live path/size summary, and `Add to Draw` + `Export 1:1 SVG` actions.                                                                                                                      |
| `photo-trace-03-inner-calibrate`   | `752 × 835` (`3x`) | built  | Inner screen: photo stage left of the Fold crease (`x < 372`), Photo Trace calibrate panel docked right of `x = 384`, `>= 44 px` touch targets.                                                                                                                                                                                                                          |
| `photo-trace-04-inner-trace`       | `752 × 835` (`3x`) | built  | Inner screen: rectified photo + contour preview left of crease, trace sliders + contour mode buttons + `Add to Draw` / `Export 1:1 SVG` docked right of `x = 384`, `>= 44 px` targets.                                                                                                                                                                                   |

## Phase 1 behaviour (RESOLVED 2026-12-17)

- **Entry point & flag:** `photoTrace` defaults to `false` until Phase 2 (AI outlining + curve fitting) lands. When enabled (`?flag-photoTrace=1`), Draw Mode's `Convert` flyout shows `Photo trace` right below `Trace image`.
- **Calibration modes:**
  1. `Markers` (default): detects the shared `DICT_3DA_4X4` four-corner marker sheet (`A4` or `Letter` printable SVG via `Print sheet…`) in a lazy worker, computes homography, reprojection RMS (`px`), and `± mm` confidence.
  2. `4 Corners` (manual fallback): click 4 corners (`TL → TR → BR → BL`) on a known `A4`, `Letter`, `Credit card`, or `Custom (W × H mm)` rectangle to rectify perspective without printed markers.
  3. `Scale bar` (known-length fallback): click 2 points on a ruler, calipered bar, or known edge and enter `Length (mm)` for uniform `1:1` scaling on straight-on shots.
- **Contour modes & output:** `Outside` (outer silhouette loops only), `Inside` (cutouts/holes only), `All` (both), and `Centerline` (Zhang-Suen skeleton polylines). Outputs either a standalone `1:1` mm SVG (`width="…mm" height="…mm"`) or an atomic undoable `Photo Trace` layer of `point` + `line` `SketchEntity` records in the active Draw sketch.

## Open Questions & Chosen Defaults

1. **Flag gating:** `photoTrace` is default-OFF (`false`) until Phase 2 adds AI foreground segmentation and arc/spline curve fitting. _(Reversible in `featureFlags.ts`.)_
2. **Fiducial kit:** Phase 1 reuses the shared `DICT_3DA_4X4` ArUco-style sheet from `photo-calibration` alongside manual 4-corner quad and single scale-bar modes so no extra WASM or OpenCV.js dependency is shipped. _(AprilTag `tag36h11` can be added as an optional preset if third-party sheets are required.)_
3. **Rectification cap:** photos are capped at `3200 px` on load and rectified to at most `2000 px` on the long side (`<= 8 px/mm`) for fast offline tracing on desktop and inner screens.
