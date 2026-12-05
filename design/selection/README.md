# design\selection

Phase 1 model selection (face, edge, body, box select). Frames: `selection\mockups\` (approved). Part mode defaults:

- Active when switching to **Part** mode on the left rail (`Select` stays highlighted on the right rail when no other right-rail tool is active), with the **Select bar**: **Auto** (vertex, edge and face together), **Body** (the default), **Vertex** `1`, **Edge** `2`, **Face** `3` and **X-ray**; more than one level can be on, and a **Multi** toggle joins it on touch.
- **Hover** lights the topmost element under the pointer (vertex, then edge, then face, then body, with eye-on ghosts too) and a small label names it (`Extrude 1 · top face`); a finger held on the canvas does the same on touch and lifting picks it. `Select other…` in the canvas menu (right-click or long-press) lists everything under the pointer. See `design\DESIGN.md` §12 and §15 (Hover-to-select guesses).
- Tap to select; tap empty space to clear. A second tap on another item replaces the selection. Shift (desktop) or Multi (touch) adds to the selection, or removes an element that is already selected; Ctrl / Cmd+click toggles.
- Box select: drag a rectangle in Part mode with `Select` active. Left-to-right selects items fully inside; right-to-left selects items the box crosses. A Shift box only adds.
- Selection highlight is turquoise, matching `design\DESIGN.md` §3.
- Used for Cut targets and, when a planar face is selected, as a sketch plane (Use selected face, built 2026-12-04). See `design\DESIGN.md` §§12, 15.

Desktop frames (drawn 2026-12-02, redrawn to the built Select bar and hover label 2026-12-05; approved 2026-12-04 under the owner's self-approve rule): `selection\mockups\` (selection-01-face-filter-hover, selection-02-window-box); sources in the `*_v2.py` there. Guesses are listed in `design\DESIGN.md` §15.
