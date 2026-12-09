# Sketch and Part batch 2 (CH-SKETCH-PART-BATCH, 2026-12-08)

One batch of live-app fixes and tools asked for by the owner on 2026-12-08: CAM lighting, sketch selection and fill in the 3D view, the Cut error flow, six base planes, Node on the Sketch rail, double-click select, auto X-ray, Measure 2-point with a saved list, and the Array tool, followed in CH-REWRITE-SPB3 by items 11 (sketches as Part-mode inputs), 13 (navigation presets), and 16 (Materials mode).

Decisions and guesses are in `design/DESIGN.md` section 15 (`SP2-1` to `SP2-16`). Code folders: `app/packages/app/src/array/` (Array), `app/packages/app/src/measure/` (Measure), `app/packages/core/src/document/basePlanes.ts` (six base planes).

## Frames (desktop `1280 × 720`; inner-screen frames `752 × 835` at 3x)

| Frame                                   | Item                                                                                                            | Status                           |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| `spb2-01-six-base-planes`               | 7: New sketch lists six base planes; coplanar pairs picked by camera side; orientation table                    | built                            |
| `spb2-02-node-in-sketch-rail`           | 8: Node is the first Sketch left-rail tool; right rail has Array and no Node                                    | built                            |
| `spb2-03-context-menu-delete`           | 9: selection menu with Delete as the last (red) row                                                             | built                            |
| `spb2-inner-01-long-press-menu-delete`  | 9: inner-screen press-and-hold menu with a 44 px Delete row                                                     | built                            |
| `spb2-inner-02-materials-and-array`     | 16: inner-screen crease-safe Materials mode card (`Mat.` `Alt+8`, 44 px swatch targets) left of `x = 376`       | approved, frame check pending    |
| `spb2-04-double-click-select-connected` | 10: double-click an edge, node or fill selects the connected chain or loop (Part edge-loop note is a follow-up) | built (Sketch)                   |
| `spb2-05-sketch-ok-deactivates-tool`    | 6: OK in a Sketch tool commits then returns to Select                                                           | built                            |
| `spb2-06-part-xray-while-editing`       | 12: X-ray turns on by itself while a Part tool preview or the Move gizmo is open                                | built                            |
| `spb2-07-extrude-cut-editing-no-error`  | 5: Cut while editing runs into the body; no Rebuild failed toast                                                | built                            |
| `spb2-08-extrude-cut-error-on-ok`       | 5: Rebuild failed only after OK; panel stays open                                                               | built                            |
| `spb2-09-measure-two-point-saved-list`  | 14: Part-mode Measure 2 points, snap chips, saved list                                                          | built                            |
| `spb2-10-array-tool-sketch`             | 15: Array on sketch geometry (Linear built; Circular inset is later)                                            | built (Linear)                   |
| `spb2-11-array-tool-part`               | 15: Array on a body opens the Linear pattern (Circular inset is later)                                          | built (Linear)                   |
| `spb2-12-sketches-as-part-inputs`       | 11: sketches as Part-mode inputs                                                                                | built (`partSketchInputs` flag)  |
| `spb2-13-navigation-presets-settings`   | 13: Default / Blender navigation presets (mouse & touch)                                                        | built (`navigationPresets` flag) |
| `spb2-14-materials-mode`                | 16: Materials mode (`Mat.` / `Alt+8`, Schema 9)                                                                 | built (`materialsMode` flag)     |

Not drawn (no visible change to draw): CAM lighting (existing `cam-mode-*` frames already show shaded shapes), sketch selection after rotating, closed-shape fill while rotating, the removed "No bodies yet" popup.

## How to render

```powershell
$env:PATH = 'C:\Program Files\Google\Chrome\Application;' + $env:PATH
python design\sketch-part-batch2\mockups\sketch_part_batch2_a.py
python design\sketch-part-batch2\mockups\sketch_part_batch2_b.py
python design\sketch-part-batch2\mockups\sketch_part_batch2_c.py
python design\mockup-kit\render_v2.py --size 1280x720 --scale 1 design\sketch-part-batch2\mockups\spb2-0*.html design\sketch-part-batch2\mockups\spb2-1*.html
python design\mockup-kit\render_v2.py --size 752x835 --scale 3 design\sketch-part-batch2\mockups\spb2-inner-01-long-press-menu-delete.html
```

`spb2_kit.py` holds the shared helpers. `design/mockup-kit/desktop_kit.py` now draws Node on the left Sketch rail and an Array button on the right rail.
