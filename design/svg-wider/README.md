# design/svg-wider

Wider SVG import options, import report, and richer export dialogs (built 2026-12-05). Desktop frames (`1280 × 720`) and inner-screen frame (`752 × 835` at `3x`) live in `design/svg-wider/mockups/`.

## Frames

| Frame                        | Viewport           | Status                        | Shows                                                                                                               |
| ---------------------------- | ------------------ | ----------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `svg-wider-01-import-dialog` | `1280 × 720`       | built                         | Import SVG dialog with detected items (`Curves: Auto                                                                | Arcs + lines | Splines`, `Ellipses`, expanded `<use>` copies). |
| `svg-wider-02-import-report` | `1280 × 720`       | built                         | Post-import summary report keeping imported entities selected and listing created/skipped/unhandled counts.         |
| `svg-wider-03-export-dialog` | `1280 × 720`       | built                         | Export SVG dialog (`What`, `File name`, `Units`, `Curves`, `Construction`, `Layers`, `Stroke width`, `View box`).   |
| `svg-wider-04-inner-screen`  | `752 × 835` (`3x`) | approved, frame check pending | Inner-screen crease-safe SVG export options card docked right of the `x = 376` fold with `>= 44 px` touch controls. |
