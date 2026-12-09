# Sketch Tools Design (`design/sketch-tools/`)

Desktop frames (1280 × 720, `mockups/sketch_tools_v2.py`) and inner-screen frame (`752 × 835` at `3x`, `design/inner-screen/mockups/missed_inner_v2.py`) for planned and built sketch tools: **Polygon** (`sketch-tools-01-polygon`, **built**), **Ellipse** (`sketch-tools-02-ellipse`, **built**), **Spline** (`sketch-tools-03-spline`, **built**), **Offset** (`sketch-tools-04-offset`), **Trim** (`sketch-tools-05-trim`, **built**), **Mirror** (`sketch-tools-06-mirror`, **built**), and **Sketch Tools Inner Screen** (`sketch-tools-07-inner-screen`, **approved, frame check pending**).

## Built: Polygon (`sketch-tools-01-polygon`)

- Regular N-gon (`3` to `64` sides, `ArrowUp`/`ArrowDown` changes side count while active), created from `Shapes` flyout (`LeftRail`) or Command Search (`tool.polygon`, no single-key shortcut per `design/DESIGN.md` §15).
- Dialog parameters: `Radius`, `Sides`, `Center X`, `Center Y`, `Fit` (`Inscribed` / `Circumscribed`), `Type` (`Sketch` / `Construction`).
- Solver representation: dashed construction circumcircle + `N` vertices (`coincident` point-on-circle) + `N` edge lines + `N - 1` `equal` length constraints + locked `radius` (Inscribed) or center-to-edge `distance` (Circumscribed) dimension when `Radius` is typed.

## Built: Mirror (`sketch-tools-06-mirror`)

- Mirrors selected non-reference sketch entities (lines, circles, 3-point arcs, splines, points) across a picked line (`Line N`) or coordinate axis (`X axis`, `Y axis`), created from `Modify` flyout (`LeftRail`) or Command Search (`tool.mirror`, no single-key shortcut per `design/DESIGN.md` §15).
- Dialog parameters: `Mirror line` & `Selected` pick readouts, `Pick` (`Shapes` | `Mirror line`), `Axis` (`Line` | `X axis` | `Y axis`), `Keep original` (`Yes` | `No`), `Keep symmetric` (`Yes` | `No`), `Type` (`Sketch` | `Construction`).
- Reference entities (`reference: true`) and the mirror line itself are excluded; points on the mirror axis are reused; `Keep original: Yes` + `Keep symmetric: Yes` + `Axis: Line` emits `symmetric` constraints per copied point and `equal` constraints per copied circle in one undo step.

## Built: Trim (`sketch-tools-05-trim`)

- Trims or extends non-reference sketch lines, 3-point arcs, and circles against crossing or boundary sketch entities (including `reference: true` cutters), created from `Modify` flyout (`LeftRail`), `T` shortcut (Sketch mode only), or Command search (`tool.trim`).
- Dialog parameters: `Mode` (`Trim` | `Extend`; holding `Shift` temporarily switches `Trim` to `Extend`), `Remove` (`One piece` | `Drag across`), `Clean up` (`Merge nodes` | `Keep nodes`).
- Hover highlights the bounded piece (`#fb923c` remove / dashed `#1fd1c1` extend) with grey intersection dots; clicking/dragging commits one atomic `applySketchTrimCommand` step (`coincident` cut constraint at fresh points, orphaned endpoints and invalidated `equal`/dimension constraints cleaned up, tool stays active, `Esc` leaves cleanly).

## Built: Spline (`sketch-tools-03-spline`)

- Draws open or closed Catmull-Rom interpolation (`Through points`) or uniform cubic B-spline (`Control points`) curves in Sketch mode, launched from the right rail (`Spline`), `Shapes` flyout (`LeftRail`), Sketch-mode `S` shortcut (Part-mode `S` stays New sketch on face), or Command search (`tool.spline`).
- Dialog parameters: `Point X`, `Point Y` (for the selected or active placed point), `Type` (`Through points` | `Control points`), `Closed` (`Off` | `On`), `Curvature` (`Hide` | `Show`), `Kind` (`Sketch` | `Construction`).
- Clicking an existing placed point selects it and renders orange tangent handles (`#fb923c`); clicking point 1 with `>= 3` points closes the loop (`closedPolygonMm` profile for Extrude); double-clicking or pressing `Enter` commits in one undo step (`SketchSplineEntity` + point entities) while keeping Spline active; `@salusoft89/planegcs@1.3.0` exposes no `SketchBSpline` primitive in `SketchGeometry`, so spline points map as solver `point` primitives.

## Built: Ellipse (`sketch-tools-02-ellipse`)

- Native `SketchEllipseEntity` (`centerPointId`, `majorRadiusMm`, `minorRadiusMm`, `angleDeg`, `construction`), launched from `Shapes` flyout (`LeftRail`) or Command search (`tool.ellipse`, no single-key shortcut per `design/DESIGN.md` §15), lazily loaded in `ellipseToolFeature`.
- Dialog parameters: `Major (full)`, `Minor (full)`, `Angle`, `Center X`, `Center Y`, `Type` (`Center + axes` | `Corner box`), `Kind` (`Sketch` | `Construction`).
- Maps into real `@salusoft89/planegcs` `SketchEllipse` (`c_id`, `focus1_id` fixed relative to center by linear `difference` constraints, `radmin` constrained via `equal`) with `point_on_ellipse` (`coincident`) and `concentric` support; closes via sampled 64-segment `detectSketchProfiles` loop for Extrude; enables native SVG `<ellipse>` import (`svg-ellipses-ellipse`) and export (`rotate(...)` + Y-flip).
