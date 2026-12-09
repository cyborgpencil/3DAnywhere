# Measure tool visuals (desktop, 1280 × 720)

Visuals for the measure tool (`M`, right-rail Measure). Before this, Measure only wrote distance, ΔX and ΔY into the hint pill. Drawn 2026-12-04, from the owner's 2026-12-03 idea: simple nodes with a line between, the info readout on top, measurements on the object, distinct from sketch tools.

| Frame                                   | Shows                                                                                                                | Status                                                         |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `mockups/measure-01-point-to-point.png` | Two clicks: amber nodes, solid line, distance on the line, dashed ΔX / ΔY legs, angle from the X axis, readout pill. | built                                                          |
| `mockups/measure-02-live-readout.png`   | After the first click: dashed line follows the pointer with a live distance; the pill updates live.                  | built                                                          |
| `mockups/measure-03-edge-length.png`    | Part mode: click one edge for its length.                                                                            | built (2026-12-06; BVH edge picking + kernel `measureElement`) |
| `mockups/measure-04-face-area.png`      | Part mode: click a face for area and perimeter.                                                                      | built (2026-12-06; BVH face picking + kernel `measureElement`) |
| `mockups/measure-05-angle.png`          | Angle between two lines (or two linear solid edges via `Shift+click`), amber arc at the meeting point.               | built (2026-12-08; 2D line-to-line & 3D edge-to-edge angle)    |
| `mockups/measure-06-inner-screen.png`   | Inner screen (`752 × 835` at `3x`): Part Measure `Auto \| 2 points` & saved list left of fold, 3D part + M1 right.   | approved, frame check pending                                  |

Render: `python measure_v2.py`, then `python ../../mockup-kit/render_v2.py --size 1280x720 --scale 1 measure-0*.html` (PNGs are git-ignored).

## Guesses (RESOLVED 2026-12-04 by the agent under the owner's self-approve rule; also in `design/DESIGN.md` §15)

1. **Amber (`#f2c94c`)** for all measure visuals, so they never look like turquoise sketch geometry or the orange Move arrow.
2. **The result stays** after the second click until Esc, a new Measure, or the next first click; it is never saved and adds no undo step.
3. **Readout pill** sits just under the status pill with an amber edge (the frames draw it in place of the status pill; built under it so the status pill code is untouched). The status pill keeps the old hint text.
4. **Angle** is from the sketch X axis, −180° to 180°, one decimal; the ΔX / ΔY legs hide when a leg is shorter than 14 px.
5. **Edge length and face area are built (2026-12-06):** BVH picking (`edge` beats `face` at Auto priority) highlights on hover without waiting for the kernel; clicking runs `measureElement` on the `job` lane (exact replicad length / area / perimeter, tessellation fallback prefixed `about`). Imported STL/3MF meshes without kernel groups keep point-only Measure with tooltip `Edge length and face area need a modelled solid`. Line-to-line angle stays later.
6. The overlay is a lazy chunk that loads the first time Measure has a point to draw.

## Part-mode 2-point Measure and saved list (frame `spb2-09`, built 2026-12-08)

Frame: `../sketch-part-batch2/mockups/spb2-09-measure-two-point-saved-list.png` (registered with the `sketch-part-batch2` folder).

- **Measure card** (`measure-card`, 248 px, beside the right rail) opens while Part Measure is armed. Mode `Auto | 2 points`: Auto is the edge-length / face-area behaviour above, unchanged. Sketch mode keeps its own two-click Measure and has no card.
- **2 points:** click point A, then point B in the 3D view; a third click starts a new pair. Snap toggle with chips `Vertex`, `Midpoint`, `Edge` (on) and `Grid` (off; rounds a surface point to the project snap grid). A vertex hit snaps to the vertex; an edge hit snaps to the edge midpoint when the pointer is in the middle 35% of the edge, otherwise to the nearest edge point; a face or body hit gives the surface point. Imported meshes without kernel edges only give surface points. The hint pill says `Measure: click point A` / `click point B`; there is no live rubber band or hover preview of B yet.
- **Drawing:** the live pair is a solid 2 px light line with round amber nodes and a distance chip; visible saved measurements stay drawn as thinner dashed amber lines with an `M<n> . distance` label, also after Measure is closed, while in Part mode. A lazy chunk, re-projected only when the camera, viewport or list changes.
- **Readout and Save:** the card shows distance plus dX, dY, dZ in the project display unit; `Save` adds the pair as `M1`, `M2`, ... (a deleted number is not reused in a session).
- **Saved measurements:** rows with an eye (show / hide the drawn line), the name `M<n> - distance` and a trash button; `Clear all` empties the list. Esc clears a pending point first, then leaves Measure.
- **Persistence:** the list lives in a small external store (`runtime.measureTwoPoint`), survives mode switches and is autosaved with the workspace (`workspace.measurements`). It is left out of exported `.3da` files, adds no undo entries and never touches the document.

Guesses (RESOLVED 2026-12-08, project agent): midpoint window is 35% of the edge length centred on its middle; Grid rounds only surface points (vertex, midpoint and edge snaps stay exact); Save clears the live pair; the Auto mode shows only the Mode row and the saved list (no Snap row, readout or Save); distances in the card are absolute per-axis deltas; Save is disabled until both points exist; a project opened without a saved workspace starts with an empty list.
