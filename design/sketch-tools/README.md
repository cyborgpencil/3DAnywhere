# Sketch Tools Design (`design/sketch-tools/`)

Desktop frames (1280 × 720, `mockups/sketch_tools_v2.py`) for planned sketch tools: **Polygon** (`sketch-tools-01-polygon`, **built**), **Ellipse** (`sketch-tools-02-ellipse`), **Spline** (`sketch-tools-03-spline`), **Offset** (`sketch-tools-04-offset`), **Trim** (`sketch-tools-05-trim`), and **Mirror** (`sketch-tools-06-mirror`).

## Built: Polygon (`sketch-tools-01-polygon`)

- Regular N-gon (`3` to `64` sides, `ArrowUp`/`ArrowDown` changes side count while active), created from `Shapes` flyout (`LeftRail`) or Command Search (`tool.polygon`, no single-key shortcut per `design/DESIGN.md` §15).
- Dialog parameters: `Radius`, `Sides`, `Center X`, `Center Y`, `Fit` (`Inscribed` / `Circumscribed`), `Type` (`Sketch` / `Construction`).
- Solver representation: dashed construction circumcircle + `N` vertices (`coincident` point-on-circle) + `N` edge lines + `N - 1` `equal` length constraints + locked `radius` (Inscribed) or center-to-edge `distance` (Circumscribed) dimension when `Radius` is typed.
