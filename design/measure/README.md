# Measure tool visuals (desktop, 1280 × 720)

Visuals for the measure tool (`M`, right-rail Measure). Before this, Measure only wrote distance, ΔX and ΔY into the hint pill. Drawn 2026-12-04, from the owner's 2026-12-03 idea: simple nodes with a line between, the info readout on top, measurements on the object, distinct from sketch tools.

| Frame                                   | Shows                                                                                                                | Status                                                         |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `mockups/measure-01-point-to-point.png` | Two clicks: amber nodes, solid line, distance on the line, dashed ΔX / ΔY legs, angle from the X axis, readout pill. | built                                                          |
| `mockups/measure-02-live-readout.png`   | After the first click: dashed line follows the pointer with a live distance; the pill updates live.                  | built                                                          |
| `mockups/measure-03-edge-length.png`    | Part mode: click one edge for its length.                                                                            | built (2026-12-06; BVH edge picking + kernel `measureElement`) |
| `mockups/measure-04-face-area.png`      | Part mode: click a face for area and perimeter.                                                                      | built (2026-12-06; BVH face picking + kernel `measureElement`) |
| `mockups/measure-05-angle.png`          | Angle between two lines (or two linear solid edges via `Shift+click`), amber arc at the meeting point.               | built (2026-12-08; 2D line-to-line & 3D edge-to-edge angle)    |

Render: `python measure_v2.py`, then `python ../../mockup-kit/render_v2.py --size 1280x720 --scale 1 measure-0*.html` (PNGs are git-ignored).

## Guesses (RESOLVED 2026-12-04 by the agent under the owner's self-approve rule; also in `design/DESIGN.md` §15)

1. **Amber (`#f2c94c`)** for all measure visuals, so they never look like turquoise sketch geometry or the orange Move arrow.
2. **The result stays** after the second click until Esc, a new Measure, or the next first click; it is never saved and adds no undo step.
3. **Readout pill** sits just under the status pill with an amber edge (the frames draw it in place of the status pill; built under it so the status pill code is untouched). The status pill keeps the old hint text.
4. **Angle** is from the sketch X axis, −180° to 180°, one decimal; the ΔX / ΔY legs hide when a leg is shorter than 14 px.
5. **Edge length and face area are built (2026-12-06):** BVH picking (`edge` beats `face` at Auto priority) highlights on hover without waiting for the kernel; clicking runs `measureElement` on the `job` lane (exact replicad length / area / perimeter, tessellation fallback prefixed `about`). Imported STL/3MF meshes without kernel groups keep point-only Measure with tooltip `Edge length and face area need a modelled solid`. Line-to-line angle stays later.
6. The overlay is a lazy chunk that loads the first time Measure has a point to draw.
