# Mirror (`sketch.mirror`)

Desktop frame: [`design/sketch-tools/mockups/sketch-tools-06-mirror.html`](../../../../../design/sketch-tools/mockups/sketch-tools-06-mirror.html).

- Mirrors selected sketch entities (lines, circles, 3-point arcs, splines, points) across a picked line (`Line N`) or coordinate axis (`X axis`, `Y axis`).
- Options: `Pick` (`Shapes` | `Mirror line`), `Axis` (`Line` | `X axis` | `Y axis`), `Keep original` (`Yes` | `No`), `Keep symmetric` (`Yes` | `No`), `Type` (`Sketch` | `Construction`).
- Reference entities (`reference: true`) and the mirror line itself are never mirrored; points lying on the mirror axis are reused without duplicate points or self-constraints.
- With `Keep original: Yes`, `Keep symmetric: Yes`, and `Axis: Line`, adds `symmetric` constraints on every copied point and `equal` constraints on copied circles; commits in a single undo step and stays active after apply.
