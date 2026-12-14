# Face-Picked Sketch Move & Extrude Follow (`design/sketch-face-move/`)

## Frames
- `mockups/sketch-face-move-01-extrude-moved.html` (1280 × 720 desktop)
- `mockups/sketch-face-move-02-inner.html` (752 × 835 inner screen)

## Root Cause & Decided Behaviour
- **Root cause:** Picking a solid face to create a sketch stored `plane.source = { kind: 'face', featureId, role }`, and `resolvePlaneNodeFrame` / `frameForSketch` always snapped the plane's origin back to the live host face on every render and kernel rebuild. When `Move` ran on the sketch, an earlier workaround (`shiftSketchPoints`) left `plane.source.kind === 'face'` intact, blocking out-of-plane normal offsets and causing `Extrude` / preview / reference-outline logic to leave a ghost or conflict with the host face.
- **Behaviour (RESOLVED 2026-12-14):**
  1. Picking a face initializes the sketch plane's origin, normal, and X axis from that face.
  2. Moving, rotating, or offsetting the sketch (or its plane) detaches `plane.source` to `{ kind: 'free' }`, updates `plane.originMm` / `normal` / `xAxis` from the live resolved face frame, clears host face-outline projection links, and removes host face reference entities so no ghost remains on the face.
  3. Any previously saved project that already has a `MoveFeature` targeting a `face`-source sketch or plane honours `plane.originMm` directly instead of re-snapping to the face.
  4. Extrude preview, tool preview, region overlay, depth handle, and the applied solid all read the exact moved plane frame (`toolPreview` does not re-run convergence against an incomplete feature list without the host solid).
