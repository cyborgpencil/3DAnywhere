# Main UI mockup brief (confirmed by the owner, Nov 29 2026)

Rendered on the owner's "go" (2026-11-29, re-rendered 2026-11-30). Inner screen first: 2256 x 2504 (fold top to bottom). Frames: `mockups/main-ui-inner-v2.png`, `mockups/main-ui-inner-v2-outliner.png` (PNGs stay out of git; the HTML sources are committed).

## Inspirations
- Nomad Sculpt: vertical tool columns on both edges, size/strength sliders by the thumb, floating quick buttons on the canvas.
- Onshape: feature list panel, toolbar switching between sketch and part tools, feature dialog with typed values, bottom tabs for parts and files.

## Keep
- Two side thumb rails.
- Graphite dark theme, turquoise major accent, orange minor accent.

## Layout (all confirmed)
- No top bar for now; all tools live in the two rails.
- Mode switch (Sketch / Part) is a toggle at the top of the left rail; rail tools swap to match.
- View cube: bottom right, just left of the right rail (test placement).
- View tools (roll, Home, Fit all, Zoom, Persp/Ortho, Look at): small fan of quick buttons next to the view cube.
- Size/strength slider: vertical, on the inner edge of each rail.
- Undo and Redo live in the right rail (v2 change). No floating Apply/Cancel; the feature dialog's own confirm/cancel is the only pair (v2 change).
- Feature list: slide-out panel from the left, opened by a rail button, closed by default.
- Bottom tabs: thin strip along the bottom edge for parts and files.
- Feature dialog: floating card near the active rail with typed values and confirm/cancel. No title at the top of the dialog (for example no "Extrude" heading); the active rail button's combined icon + label already names the tool. Field row labels (Depth, Direction, Result) stay (v2 change).
- All rail buttons show icon + label combined, and no pop-up from any rail button repeats the tool name as a heading (v2 change).
- Outliner: slides out from the right (mirrors Features on the left). Holds the old app's Origin, Bodies and Sketches folders, groups, rename, show/hide, plus a new lock option. Tap a row selects it in 3D; long press opens actions. Bottom tabs stay for quick part switching (v2 change).
- Tooltips: one shared hint pill at the top center of the canvas names whatever button is being pressed, including the small view-cube fan buttons (v2 change).

## Open questions
- Guess: the hint pill shows the current status (part, mode, tool) when idle and switches to the pressed button's name during a press.
- Guess: the outliner opens from a pull tab on the inner edge of the right rail, matching the Features pull tab on the left, and is closed by default.
- App (2026-11-30): sketch mode uses the v2 side rails; a slim top rail (view tools, mode menu, Outliner, dimensions toggle) stays until the view-cube fan and Part screens are designed. Guess, in DESIGN.md §15.
