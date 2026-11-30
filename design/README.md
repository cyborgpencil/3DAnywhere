# Design folders and frame lists: 3DAnywhere on the inner screen and the desktop

**Main UI v2 (2026-11-29):** side rails only, no top bar. Briefs: `main-ui\main-ui-brief.md` and `sketch\sketch-brief.md`. Every frame listed below was drawn with the v1 top rail (M1 Thumb Rails) and is outdated.

- **One folder per feature area** under `design\`. Each holds a `mockups\` folder with its frames (PNGs) and the generator that makes them:
  | Folder | Frames | Generator |
  |---|---|---|
  | `sketch\mockups\` | `sketch-NN-*.png` (22) | `sketch.py` → `sketch.html` |
  | `dimensions\mockups\` | `dim-NN-*.png` (11) | `dims.py` → `dims.html` (reuses `sketch\mockups\sketch.py`) |
  | `close-gap\mockups\` | `gap-NN-*.png` (10) | `gap.py` → `close-gap.html` (reuses the dimension label styles from `dims.py`) |
  | `3d-view\mockups\` | `3dv-NN-*.png` (6) | `view3d.py` → `3d-view.html` (reuses `sketch\mockups\sketch.py`) |
  | `view-cube\mockups\` | `vc-NN-*.png` (1) | `viewcube.py` → `view-cube.html` (reuses `sketch\mockups\sketch.py`) |
  | `desktop\mockups\` | `desk-NN-*.png` (1) | `desktop.py` → `desktop.html` |
  | `mockup-kit\` | — | shared code: `base.py` (layout, rails, popup), `common.py` (icons, CSS), `chrome.py` (the shared v1 top rail, input chips, view cube and left rail used by every v1 inner-screen frame; outdated by main UI v2), `render.py` (screenshots and trims) |
- Inner-screen frames are one full app screen at the exact native size of the **inner screen**, **2256 × 2504 px** (unfolded and held upright like a book, fold top to bottom). Desktop frames are **2560 × 1600 px** (100% scaling). Open a frame at its native size to see it as the app would look.
- **How to re-render** (Python 3 with Playwright + Chromium and Pillow): in a feature's `mockups\` folder run the generator (e.g. `python gap.py` or `python desktop.py`), then `python ..\..\mockup-kit\render.py <page>.html`. Inner-screen pages are written at exactly 2256 × 2504; desktop pages at exactly 2560 × 1600, next to the HTML. Design PNG frames stay out of git; the generators and docs are committed.
- **Render only what the current decision needs.** Frames that no longer match `DESIGN.md` go in the outdated list below instead of being re-rendered; all frames get one full re-render before app work starts.

## Outdated frames (re-render before app work)

**All v1 frames are outdated as of 2026-11-29.** They show the v1 top rail (breadcrumb, `MODE ▾`, view tools), the view cube below the top zone, the Outliner docked on the left half and Undo / Redo on the left rail. Main UI v2 removes the top bar (`DESIGN.md` §§2, 4, 8). Don't re-render them one by one; they get one full re-render against `DESIGN.md` before app work resumes.

- `sketch\mockups\sketch-01` … `sketch-22`
- `dimensions\mockups\dim-01` … `dim-11`
- `close-gap\mockups\gap-01` … `gap-10` (also: an open shape no longer blocks Extrude)
- `view-cube\mockups\vc-01-view-cube-top-rail.png`
- `3d-view\mockups\3dv-01` … `3dv-06` (mode menu, docked Outliner and top-rail constraint toggle replaced)
- `desktop\mockups\desk-01-sketch-main.png` (desktop conversion to be re-decided)
- `mockup-kit\chrome.py` draws the v1 top rail; update it before any re-render.

## sketch\mockups\ — one sketch from start to finish: node → line → rectangle → circle → arc → finished

| # | File | What it shows |
|---|---|---|
| 01 | `sketch-01-empty-sketch-snap-menu.png` | Sketch 1 on the Top plane, no tool (one finger orbits). The Snap menu is open from the left rail: master switch on, Grid 5 mm, Node/Endpoint, Midpoint, Center, Intersection on; On curve, Perpendicular, Tangent, H/V alignment off. |
| 02 | `sketch-02-node-pick.png` | Node is tapped on the right rail. The popup opens with empty X / Y and Type; typed X / Y lock as dimensions from the origin. |
| 03 | `sketch-03-node-drag-snap.png` | Dragging the node snaps it to the 5 mm grid (green ring, badge, guides). Live X / Y fields on the axes. |
| 04 | `sketch-04-node-type-y.png` | The node is dropped at 25, 80. Y is typed as 85 on the canvas with the app number pad; X stays plain (only typed values lock). |
| 05 | `sketch-05-node-apply.png` | The node is at 25, 85 and ✓ Apply is tapped; Y shows as a locked orange dimension from the origin, X is plain. |
| 06 | `sketch-06-line-first-node.png` | Line is tapped on the rail; the first node snaps to the grid (green). |
| 07 | `sketch-07-line-second-node.png` | Dragging to the second node: dashed preview, live L 40.00 / ∠ 0 on the canvas and in the popup, grid snap. |
| 08 | `sketch-08-line-type-length.png` | Segment 2 starts at node 2; L is typed as 30 on the canvas (number pad), the popup mirrors it. |
| 09 | `sketch-09-line-more-segments.png` | Segment 3 (55.00) follows the finger; the tool stays on until ✓ Apply. |
| 10 | `sketch-10-line-close-loop.png` | Tapping the first node closes the loop (green snap); the closing segment 33.54 is locked. The tool is still on; ✓ Apply is highlighted. |
| 11 | `sketch-11-line-apply.png` | After ✓: the closed loop is applied (typed 30 and the closing 33.54 locked); Line stays on, toast "tap Line again to leave". |
| 12 | `sketch-12-rect-start-drag.png` | Rectangle (2-point corner): start node at 0, 0, dashed preview with live W / H. |
| 13 | `sketch-13-rect-type-sizes.png` | W is locked at 60 and H is typed as 40 on the canvas. The popup is synced. |
| 14 | `sketch-14-rect-end-apply.png` | The end node is placed (60 × 40) and ✓ Apply is tapped. |
| 15 | `sketch-15-rect-empty-tap-pill.png` | Side branch: tapping empty space only shrinks the popup to a pill. Nothing is applied. |
| 16 | `sketch-16-circle-center-on-node.png` | Circle: the center snaps onto Node 1 (green); live Ø field; the popup has Diameter only. |
| 17 | `sketch-17-circle-type-diameter.png` | Ø is typed as 30 on the canvas and in the popup (Center + diameter). |
| 18 | `sketch-18-circle-end-apply.png` | The rim node is at Ø 30 and ✓ Apply is tapped. |
| 19 | `sketch-19-arc-start-end.png` | Arc (3-point): start and end nodes placed, dashed 42 mm chord. |
| 20 | `sketch-20-arc-bend-middle-node.png` | The middle node (same node style) bends the arc, live R 24.25 and 120°. |
| 21 | `sketch-21-arc-apply.png` | The arc is locked at R 24.25 and 120°, and ✓ Apply is tapped. |
| 22 | `sketch-22-finished-sketch-ready.png` | Arc is tapped again to leave the tool (tool off). Finished sketch: three closed profiles (loop, rectangle, circle Ø 30), Node 1 and an open arc. Extrude shows on the rail. |

## dimensions\mockups\ — the same finished sketch, now with dimensions

| # | File | What it shows |
|---|---|---|
| 01 | `dim-01-auto-locked-after-drawing.png` | Every size typed while drawing shows as a locked (orange) dimension with a lock button: Node 1 X/Y from the origin, the loop's 30 and closing 33.54, W 60, H 40, Ø 30, the arc. Snapped sizes (40, 55) have none. |
| 02 | `dim-02-unlock-toggle.png` | One tap on the lock unlocks H 40.00 (dashed grey, open lock). |
| 03 | `dim-03-tool-pick-line.png` | Dimension tool on the rail; tapping Line 3 (the bottom segment, no dimension yet) picks it (turquoise). |
| 04 | `dim-04-place-length.png` | Dragging the label places the length dimension; it measures 55.00. |
| 05 | `dim-05-type-value.png` | 50 is typed on the label and in the popup (number pad); ✓ Apply keeps it locked. |
| 06 | `dim-06-circle-diameter.png` | Tapping the circle picks its Ø 30.00; the popup measures the diameter only. |
| 07 | `dim-07-arc-radius-angle.png` | Tapping the arc shows R 24.25 and ∠ 120.00°, each with its own lock. |
| 08 | `dim-08-node-to-line-distance.png` | Two picks (Node 1, then Line 2) give a 40.00 node-to-line distance. |
| 09 | `dim-09-overconstrained-warning.png` | A second width on the rectangle: orange warning; ✓ Apply (enabled) adds it as a reference; orange "Use this one · unlock 60.00"; ✗ cancels. |
| 10 | `dim-10-reference-dimension.png` | After ✓ Apply in dim-09: (60.00) as a grey reference dimension in parentheses. |
| 11 | `dim-11-edit-value-later.png` | Tapping a value later opens the popup on its number; 32 is typed. |

## close-gap\mockups\ — closing an open shape (Option A: drag a node · Option B: add a line)

| # | File | What it shows |
|---|---|---|
| 01 | `gap-01-open-shape.png` | A Line chain with a gap: both open ends have dashed orange rings and "open end" tags; "Shape is open · 2 open ends"; no fill, no Extrude. |
| 02 | `gap-02-tap-select-open-end.png` | Option A, no tool on: a tap selects the open end ("Selected"); its segment (35.47) is unlocked. One finger elsewhere still orbits. |
| 03 | `gap-03-drag-toward-other-end.png` | Dragging the selected node toward the other open end; the segment stretches (live) and a loupe shows what's under the finger. |
| 04 | `gap-04-snap-node-merge.png` | Green node snap on the other end: "Snap · node · closes". |
| 05 | `gap-05-merged-closed.png` | Released: the nodes merge with no ✓, the shape fills (Profile 1 · closed), Extrude shows; the stretched segment is now 50.00, still unlocked. |
| 06 | `gap-06-drag-locked-segment-unlocks.png` | Branch: if that segment was locked (35.47), dragging its node unlocks it; mid-drag with the loupe, the label turns unlocked and follows the drag. |
| 07 | `gap-07-line-tap-open-end.png` | Option B: Line on the rail, tap one open end; it snaps green; the popup opens. |
| 08 | `gap-08-line-rubberband-to-end.png` | Rubber band to the other open end, green snap, live L 27.17 on the canvas and in the popup. |
| 09 | `gap-09-closing-length-locked.png` | The shape closes; the closing length 27.17 is locked (orange with lock); ✓ Apply is highlighted. |
| 10 | `gap-10-applied-line-stays-on.png` | After ✓: closed and filled, Line stays on, toast "tap Line again to leave". |

## view-cube\mockups\ — the view cube and the top rail

| # | File | What it shows |
|---|---|---|
| 01 | `vc-01-view-cube-top-rail.png` | The slim tappable top rail (Outliner, constraint-icons toggle, view, `SKETCH ▾` mode), and the view cube on the right below the top zone with roll, Home, Fit, Zoom +/−, Pan, Persp/Ortho and Look at; a 3× callout labels each option. |

## 3d-view\mockups\ — 3D view, mode menu, Outliner, constraints and sketch planes

| # | File | What it shows |
|---|---|---|
| 01 | `3dv-01-rotate-into-3d-view.png` | One finger orbits the open Sketch 1; the top-rail mode switches to `3D VIEW ▾`. The sketch stays on the Top plane, open and editable; the sketch tools stay on the rails. |
| 02 | `3dv-02-mode-dropdown.png` | Tapping the mode opens the dropdown: Sketch · 3D view (current, ✓) · Model · Assembly, each with a one-line description. |
| 03 | `3dv-03-outliner-docked.png` | Outliner docked on the left half: search and filter, Bracket assembly › Bracket (component) › Planes & axes, Body 1, Sketch 1 › Constraints (Parallel, Perpendicular, Vertical, Coincident), nested Hinge component (Body 2 locked, Sketch 2 hidden), a plain folder. Each row has a ⋮⋮ drag handle, eye and lock; Body 1's row menu is open: Isolate · Rename · Duplicate · Delete. |
| 04 | `3dv-04-outliner-floating-move.png` | The Outliner undocked and floating, dragged by its header; a dashed zone on the left half says "Drop here to dock on the left half"; the header has a dock button. |
| 05 | `3dv-05-constrain-parallel-icons.png` | Constrain on the right rail: Line 1 and Line 3 picked, the popup's 11 types with Parallel chosen (types that don't fit two lines greyed). Constraint icons show on the sketch; the Vertical icon on Line 2 is tapped and shows Delete. |
| 06 | `3dv-06-sketch-plane-face-or-new.png` | 3D view, New sketch on the right rail: Body 1's top face is selected; the popup offers Use selected face, Add plane (Offset · At angle · 3 nodes) and the base planes XY · XZ · YZ. |

## desktop\mockups\ — desktop layout (2560 × 1600)

| # | File | What it shows |
|---|---|---|
| 01 | `desk-01-sketch-main.png` | The main sketch view on the desktop: a slim top rail (breadcrumb, Outliner, constraint-icons toggle, view status, SKETCH ▾, mouse-shortcut chip), a horizontal tool bar under it with the same tools as the inner-screen rails (labels and shortcut badges; Extrude in turquoise because the sketch has closed profiles), the view cube and its button cluster at the top-right of the canvas, and Sketch 1 finished (three closed profiles, Node 1, an open arc) on a 5 mm grid. No tool is active. |
