# SVG Drag-and-Drop Import (`design/svg/`)

Desktop frame (`1280 × 720`, `mockups/svg_v2.py`) covering drag-and-drop `.svg` import onto the canvas.

## Frame

| Frame | Shows | Status |
| --- | --- | --- |
| `svg-02-drag-drop.png` | Dragging an `.svg` file onto the canvas opens the SVG import options dialog first; in **Sketch** mode it targets the active sketch, and in **Part** mode it creates a new sketch on `XY`. | built (`useSvgDrop`, `svgTransfer`) |

## Related Design Folders

- **Wider SVG Import & Export:** [`design/svg-wider/mockups/`](../svg-wider/mockups/) (`svg-wider-01-import-dialog`, `svg-wider-02-import-report`, `svg-wider-03-export-dialog`, replacing retired `svg-01` and `svg-03`).
- **SVG Outputs:** [`design/svg-outputs/`](../svg-outputs/README.md) (sketch layers, **Export for machine…**, artwork tools including `Offset`, `Hatch fill`, `Stroke to outline`, `Combine regions`, `SVG to extrude`, CNC toolpaths, and 2.5D simulation).
