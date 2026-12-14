# Full 3D Sketch (`design/3d-sketch/`)

Fusion / SolidWorks-style full 3D sketch: points, lines, 3-point arcs, and splines placed freely in 3D space, coexisting alongside planar sketches behind feature flag `sketch3d`.

## Frames (`mockups/`)

- `3d-sketch-01-draw-triad-desktop.html` (`1280×720`, Planned): Active 3D Sketch drawing off-plane polyline, 3-point 3D arc, and spline with live XYZ triad, `XY / XZ / YZ` work-plane selector, `Axis: Z` lock, dashed Z drop-lines, and dimmed pickable solids.
- `3d-sketch-02-constraints-and-coplanar-desktop.html` (`1280×720`, Planned): 3D constraints (`Along X/Y/Z`, `Length`, `Perp`, `Fix`), DOF pill, coplanar tilted closed loop shaded cyan for Extrude alongside a non-planar 3D spline.
- `3d-sketch-03-sweep-3d-path-desktop.html` (`1280×720`, Planned): Part mode `Sweep` sweeping planar circle `Sketch 1` along non-planar `3D Sketch 1` spine, Outliner showing planar + `3D` sketches coexisting.
- `3d-sketch-04-inner-screen.html` (`752×835` at 3x, Planned): Crease-safe (`< 376 px`) inner-screen 3D Sketch HUD with `>= 44 × 44 px` `XY / XZ / YZ` buttons, `Depth − / value / +` stepper, and `X / Y / Z` coordinate inputs.

## Stated Design Guesses (`S3D1`–`S3D8`, RESOLVED 2026-12-13)

- **S3D1 (Coexisting `SketchNode.space`):** 3D sketches share `SketchNode` (`space: '3d'`, `SketchPointEntity.zMm`) rather than a separate node kind so Outliner, Layers, Copy/Paste, Delete, History, and Undo/Redo work uniformly across 2D and 3D sketches.
- **S3D2 (Fallback base `planeId`):** Every `'3d'` sketch keeps `planeId` pointing at the active component's XY base plane as a fallback grid frame so document invariants and older tooling stay intact while 3D rendering reads `(xMm, yMm, zMm ?? 0)` directly.
- **S3D3 (MIT Pure-TS LM 3D solver):** `libslvs`/SolveSpace is GPLv3 and disallowed; `@salusoft89/planegcs` is 2D-only; Phase 1 ships a lazy-loaded MIT Levenberg–Marquardt 3D constraint solver (`solveSketch3D`) inside `features/sketch-3d`.
- **S3D4 (Work-plane triad + depth offset):** Moving in 3D space on a 2D pointer uses a camera-compatible reference work plane (`XY`, `XZ`, `YZ`, cycled with `Tab`) anchored to the last placed point plus an adjustable depth offset and `X/Y/Z` axis locks, with point/vertex snap taking priority.
- **S3D5 (Inner-screen depth stepper + NumberPad):** On touch (`< 1000 px` or coarse pointer), depth adjustment uses explicit `Depth − / +` (`>= 44 px`) step buttons plus tappable `X / Y / Z` chips into `NumberPad` and a `Place` button, docked left of the `376 px` fold crease.
- **S3D6 (Coplanar profile extraction tolerance):** Any closed loop in a 3D sketch whose points have max out-of-plane distance `<= 0.05 mm` from its Newell best-fit plane emits a real `KernelProfile2D` for Extrude, Cut, Revolve, and Loft.
- **S3D7 (3D Sweep wire path):** Open and closed 3D sketch chains emit `KernelCurve3D` (`line`, `arc3`, `spline`) on `KernelProfile2D.curves3dMm`, built via `replicad` `makeLine`/`makeThreePointArc`/`makeBSplineApproximation` + `assembleWire` for true 3D `genericSweep`.
- **S3D8 (Entry points without cluttering Mode dropdown):** Keep Mode dropdown unchanged (`Sketch`, `Part`, `Mesh`, ...); enter `3D Sketch` from the Sketch Anywhere strip (`3D Sketch`), `New sketch` panel (`3D Sketch`), Part `Sketch` flyout, or Command Search (`New 3D Sketch`).
