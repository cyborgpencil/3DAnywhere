# Sketch Trim (`sketch.trim`)

Lazy Sketch Modify tool implementing the `design/sketch-tools` Trim / Extend workflow (`sketch-tools-05-trim`).

- **Mode:** `Trim` (default) or `Extend` (also triggered transiently while holding `Shift`).
- **Remove:** `One piece` (click/tap individual spans) or `Drag across` (drag across multiple pieces to remove in one undo step).
- **Clean up:** `Merge nodes` (default, reuses existing endpoints within `0.05 mm`) or `Keep nodes`.
- **Behaviour:** hovering highlights the target span (`tone: 'remove'` or `tone: 'extend'`) and cut dots (`tone: 'muted'`), clicking/dragging commits one atomic `applySketchTrimCommand` step, and `Esc` leaves cleanly (`canLeave: 'ok'`).
