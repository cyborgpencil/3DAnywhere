# Global right rail

The right rail is one component, visible in every mode and workspace (Part, Sketch, 3D Sketch, Mesh, Materials, SVG, Scan, CAM, Motion). Every rail tool stays in the rail. A tool that does not apply in the current mode stays in its slot, disabled, with a short tooltip that says why.

## Frames

| Frame | Size | What it shows |
| --- | --- | --- |
| `global-rail-01-part-desktop` | 1280 × 720 | Part. Spline and Align stay on the rail, disabled. Tooltips: `Spline: Sketch mode only`, `Align: create at least 2 bodies first`. |
| `global-rail-02-sketch-desktop` | 1280 × 720 | Sketch. Spline is live. Align stays put and is live: `Align sketch geometry to an edge`. |
| `global-rail-03-3d-sketch-desktop` | 1280 × 720 | 3D Sketch (still Sketch). Same rail as Sketch. Align live: `Align sketch geometry to an edge`. |
| `global-rail-04-part-inner` | 752 × 835 at 3x | Part on the inner screen. Rail wholly right of the fold (`x >= 384`), buttons at least 44 px, same Part disabled tooltips. |
| `global-rail-05-sketch-inner` | 752 × 835 at 3x | Sketch, same inner-screen rail, Align live. |
| `global-rail-06-3d-sketch-inner` | 752 × 835 at 3x | 3D Sketch, same inner-screen rail, Align live. |

Rebuild:

```
python design/global-rail/mockups/global_rail_v2.py
python design/mockup-kit/render_v2.py --size 1280x720 --scale 1 design/global-rail/mockups/global-rail-01-part-desktop.html design/global-rail/mockups/global-rail-02-sketch-desktop.html design/global-rail/mockups/global-rail-03-3d-sketch-desktop.html
python design/mockup-kit/render_v2.py --size 752x835 --scale 3 design/global-rail/mockups/global-rail-04-part-inner.html design/global-rail/mockups/global-rail-05-sketch-inner.html design/global-rail/mockups/global-rail-06-3d-sketch-inner.html
```

PNGs are git-ignored.

## Guesses logged as open questions (`design/DESIGN.md` §15)

- **Rail order.** The order stays consistent across all modes: Select, Spline, Move, Rotate, Scale, Array, Align, Measure, Snap, Show, mm/in, Undo, Redo (`Settings` moved to the far right end of the bottom rail next to `Files`).
- **Stable slots.** Disabled tools keep their position so the rail does not jump between modes.

Each tool keeps its existing behaviour. This change is mounting and visibility only. The rail stays on the right edge, in the right half of the inner screen, clear of the fold.
