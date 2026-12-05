# design\selection

Phase 1 model selection (face, edge, body, box select). Frames: `selection\mockups\` (approved). Part mode defaults:

- Active when switching to **Part** mode on the left rail (`Select` stays highlighted on the right rail when no other right-rail tool is active), with **Face / Edge / Body** filters (more than one filter can be on; default Body) and a **Multi** toggle.
- Tap to select; tap empty space to clear. A second tap on another item replaces the selection. Shift (desktop) or Multi (touch) adds to the selection.
- Box select: drag a rectangle in Part mode with `Select` active. Left-to-right selects items fully inside; right-to-left selects items the box crosses.
- Selection highlight is turquoise, matching `design\DESIGN.md` §3.
- Used for Cut targets and, when a planar face is selected, as a sketch plane (Use selected face, built 2026-12-04). See `design\DESIGN.md` §§12, 15.

Desktop frames (drawn 2026-12-02; approved 2026-12-04 under the owner's self-approve rule): `selection\mockups\` (selection-01-face-filter-hover, selection-02-window-box); sources in the `*_v2.py` there. Guesses are listed in `design\DESIGN.md` §15.
