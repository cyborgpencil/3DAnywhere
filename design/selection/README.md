# design\\selection

# design\selection

Phase 1 model selection (face, edge, body, box select). No owner frames yet; defaults used in Step 4:

- A Face / Edge / Body filter row appears on the right rail when no sketch is open (more than one filter can be on). Default: Body.
- Tap to select; tap empty space to clear. A second tap on another item replaces the selection. Shift (desktop) or a Multi toggle (touch) adds to the selection.
- Box select: drag a rectangle in 3D view with no sketch tool active. Left-to-right selects items fully inside; right-to-left selects items the box crosses.
- Selection highlight is turquoise, matching design\DESIGN.md §3.
- Used for Cut targets and, when a planar face is selected, as a sketch plane (Use selected face).
