# @3da/feature-photo-trace

Lazy-loaded **2D Photo Trace (Shaper Trace)** module for Draw Mode, gated behind the default-OFF `photoTrace` feature flag (`?flag-photoTrace=1`).

Reuses the shared `packages/features/photo-calibration` library (`DICT_3DA_4X4` 4-corner fiducial marker detection, homography solver, bilinear rectification, and printable A4/Letter marker sheets) without importing `svg-mode` or `measure-mode`.

## Phase 1 Pipeline

1. **Capture or import photo:** rear camera frame capture (`freezePhotoFrame`) or image file load (`photoFromBlob`), capped at `3200 px` on the long side.
2. **Calibrate & rectify (`photoTraceCalibrate.ts`):**
   - `Markers`: detects the 4 corner `DICT_3DA_4X4` markers in a lazy worker (`<= 1800 px`) and solves perspective homography + reprojection RMS (`px`) + estimated `± mm` error.
   - `4 Corners`: manual 4-corner quad (`TL → TR → BR → BL`) against `A4`, `Letter`, `Credit card`, or `Custom (W × H mm)`.
   - `Scale bar`: two clicked points with a typed `knownMm` distance for uniform `1:1` scaling.
   - `rectifyPhotoToMm`: warps the RGBA photo to a straight-on `1:1` mm canvas (`<= 2000 px`, `<= 8 px/mm`).
3. **Extract contours (`photoTraceContours.ts`, `photoTraceThinning.ts`):** contrast + luminance threshold + despeckle + marching-squares loops (nesting-depth classified into `outside` / `inside` / `all`) or Zhang-Suen skeleton polylines (`centerline`), simplified in mm via Ramer-Douglas-Peucker.
4. **Output (`photoTraceExport.ts`):** clean `1:1` mm SVG (`width="…mm" height="…mm"`) or atomic undoable `Photo Trace` sketch layer of `1:1` mm `point` + `line` `SketchEntity` records in the active Draw sketch.
