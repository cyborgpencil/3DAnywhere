# photo-calibration

Shared photo-calibration math: turn a camera photo into true-scale millimetres. Plain TypeScript, no
dependencies (no OpenCV), deterministic and DOM-free. Used first by Measure Mode and reused later by
Shaper Trace.

## Units and conventions

- **Image space:** pixels, origin at the photo's top-left corner, x right, y down. Pixel `(i, j)` covers
  `[i, i+1] x [j, j+1]` (so its centre is `i + 0.5`).
- **Plane space:** millimetres on the measured plane (table or sheet), y down like the photo.
- A `Homography` is row-major `[h11..h33]` with `h33 = 1`, mapping image px to plane mm.

## Modules

| File                                                   | Purpose                                                                                         |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| `homography.ts`                                        | DLT solve (Hartley normalised), apply, invert, compose, residual RMS                            |
| `calibration.ts`                                       | Two-point, known-object preset and fiducial calibrations, `imageToMm`, `distanceMm`, confidence |
| `markers.ts`                                           | `DICT_3DA_4X4` marker dictionary, bit rotation and decoding                                     |
| `detector.ts`, `quadFit.ts`                            | Fiducial marker detector (adaptive threshold, components, quad fit, decode)                     |
| `sheet.ts`                                             | Printable A4/Letter SVG calibration sheet and its layout                                        |
| `rectify.ts`                                           | Warp a photo to a straight-on true-scale image (gray or RGBA)                                   |
| `grayscale.ts`                                         | RGBA to gray, box downscale                                                                     |
| `markerProtocol.ts`, `markerWorker.ts`, `markerJob.ts` | Lazy module worker with inline fallback                                                         |
| `testRaster.ts`                                        | Test-only synthetic marker rasteriser (not exported)                                            |

## Marker dictionary note

`DICT_3DA_4X4` is our own ArUco-STYLE dictionary: 16 markers, each 6x6 cells (1-cell black border plus a
4x4 bit grid). It is not byte-compatible with OpenCV's tables. All four rotations of every marker are
at least 6 bits apart from every other (marker, rotation) pair, so one wrong bit is corrected and two are
rejected. `generateMarkerCodes(16, 6, 1)` re-derives `MARKER_CODES`.

## Typical flow

1. Print the sheet from `buildFiducialSheet` at 100% scale (check the 100 mm bar).
2. `rgbaToGray` then (for big photos) `downscaleGray`; divide results by `scale` to get original pixels.
3. `detectMarkersAsync` (worker) or `detectMarkers` (inline).
4. `calibrationFromFiducials(markers, layout)`, then `imageToMm` / `distanceMm`, or `rectifyRgba` for a
   flat true-scale view. Without a sheet use `calibrationFromTwoPoints` or `calibrationFromPreset`.

`confidenceMm` is the estimated 1-sigma length error of a measurement in mm, so the UI can show it.

## Shaper Trace reuse

Shaper Trace needs the same step: rectify a photo of a tool or part on a marked sheet into millimetres,
then trace the outline. It imports `calibrationFromFiducials`, `rectifyGray` and the marker detector
from this package instead of re-implementing them.

## Worker registration

`markerJob.ts` creates `new Worker(new URL('./markerWorker.ts', import.meta.url), { type: 'module' })`.
Add that file to `SHARED_MODULE_WORKERS` in `app/tools/sharedWorkersPlugin.ts` so production builds
bundle it with shared chunks.
