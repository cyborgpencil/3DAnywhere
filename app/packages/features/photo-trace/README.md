# @3da/feature-photo-trace

Lazy-loaded **2D Photo Trace (Shaper Trace)** module for Draw Mode, enabled by default via `photoTrace: true` (`?flag-photoTrace=0` opt-out) under Draw `Convert › Photo trace`.

Reuses the shared `packages/features/photo-calibration` library (`DICT_3DA_4X4` 4-corner fiducial marker detection, homography solver, bilinear rectification, parallax scale helper, and printable A4/Letter marker sheets) without importing `svg-mode` or `measure-mode`.

## Pipeline

1. **Capture or import photo:** rear camera frame capture (`freezePhotoFrame`) or image file load (`photoFromBlob`), capped at `3200 px` on the long side.
2. **Calibrate, kits & multi-shot (`photoTraceCalibrate.ts`, `photoTraceCalibrationKits.ts`, `photoTraceKitExport.ts`, `photoTraceStitch.ts`):**
   - `Saved Calibration Kits`: persists built-in and custom caliper-verified `scale-bar`, `corner-tiles`, and `multi-shot-grid` profiles in `localStorage` (`3da.photoTrace.calibrationKits.v1`), and exports `1:1` mm printable SVG + watertight `Z = 0` lay-flat binary STL kits.
   - `Multi-shot stitch`: aligns 2+ overlapping `DICT_3DA_4X4` photos via saved mat coordinates or BFS chained pairwise homographies onto one weighted-average `1:1` mm canvas for objects larger than a single camera frame.
   - `Markers`: detects the 4 corner `DICT_3DA_4X4` markers in a lazy worker (`<= 1800 px`) and solves perspective homography + reprojection RMS (`px`) + estimated `± mm` error.
   - `4 Corners`: manual 4-corner quad (`TL → TR → BR → BL`) against `A4`, `Letter`, `Credit card`, or `Custom (W × H mm)`.
   - `Scale bar`: two clicked points with a typed `knownMm` distance for uniform `1:1` scaling.
   - `rectifyPhotoToMm`: warps the RGBA photo to a straight-on `1:1` mm canvas (`<= 2000 px`, `<= 8 px/mm`).
   - **Parallax Z-offset (`photoTraceCurveFit.ts`):** radial parallax scale compensation (`applyParallaxScale`) from `Face Z offset mm` and `Camera height mm` for raised part faces.
3. **Opt-in AI foreground outlining (`photoTraceAiPack.ts`, `photoTraceForeground.ts`):** separately cached on-demand Cache Storage pack (`3da-photo-trace-ai-pack-v1`, outside Workbox precache caps) with border background modelling, chromaticity shadow/glare suppression, `+ Object` / `- Bg` seed pins, and hole preservation.
4. **Extract contours & fit CAD curves (`photoTraceContours.ts`, `photoTraceThinning.ts`, `photoTraceCurveFit.ts`):** contrast + luminance threshold + despeckle + marching-squares loops (`outside` / `inside` / `all`) or Zhang-Suen `centerline`, Ramer-Douglas-Peucker simplification, and smart CAD `circle`, `arc`, `line`, and `spline` fitting (`Curves` mode with `Polyline` fallback).
5. **Output (`photoTraceExport.ts`):** clean `1:1` mm SVG (`<circle>`, `A`, `Q`, `M/L` at `width="…mm" height="…mm"`) or atomic undoable `Photo Trace` sketch layer emitting real CAD `circle`, `arc`, `line`, and `spline` `SketchEntity` records in the active Draw sketch.
