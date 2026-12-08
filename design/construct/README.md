# Construct beyond K (`design/construct/`)

Desktop frames (`1280 × 720`, `mockups/construct_v2.py`) for planned non-exporting **construction axes** (`construct-01-axis-panel`) and **construction points** (`construct-02-point-and-outliner`), complementing construction geometry (`K`) and construction planes (`design/add-plane/`).

## Frames

| Frame                             | Shows                                                      | Status      |
| --------------------------------- | ---------------------------------------------------------- | ----------- |
| `construct-01-axis-panel`         | Part mode slide-out `Add axis` card (`Method: Two points   | Edge / line | Cylindrical face | Plane intersection`, pick chips, `Name: Axis 1`) with a dashed amber axis line through the bracket's cylindrical bore.                        | built (`C31`) |
| `construct-02-point-and-outliner` | Part mode slide-out `Add point` card (`Method: Coordinates | Midpoint    | Center           | Intersection`, `X / Y / Z`, `Name: Point 1`) and the Outliner listing `Plane 1`, `Axis 1`, and `Point 1` as non-exporting construction items. | built (`C31`) |

## Guesses

- **C1 (entry point):** Construction planes, axes, and points share a `Construct` entry in Part mode / Outliner (`Add plane…`, `Add axis…`, `Add point…`) and Command search, keeping `K` in Sketch mode for toggling sketch construction lines.
- **C2 (non-exporting):** Construction axes and points live as Outliner nodes (with eye and lock), never appear on the feature timeline, and never export to STL / 3MF / STEP / SVG.
- **C3 (revolve & sketch alignment):** Any construction axis can be picked directly in Revolve (`Axis`), Linear/Circular Pattern (`Direction` / `Axis`), or Measure; any construction point can be snapped to or referenced via `Project`.
