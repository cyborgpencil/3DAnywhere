# design/panel-behaviour

Panel behaviour **v2** (owner decision 2026-12-05; replaces the 2026-12-04 rule where the panel stayed open with Close / Update). Desktop frames (1280 × 720) in `mockups/`; source `mockups/panel_behaviour_v2.py` (render with `../../mockup-kit/render_v2.py --size 1280x720 --scale 1`).

- `pb-01-one-click-opens-panel`: one click on a tool opens its slide-out panel; the tool body previews at once as a translucent turquoise body over the unchanged original, with the on-canvas depth handle.
- `pb-02-drag-handle-live-preview`: dragging the handle or changing any field updates the preview live (red for Cut); nothing is saved until Enter or ✓ OK; Esc / ✗ Cancel discards it and closes the panel.
- `pb-03-applied-panel-closed-select`: Enter / ✓ OK applies one undo step, turns the preview into the real solid, closes the panel and Select is active; double-click the feature (Features row or its body) to edit it again.

Built: Extrude, Revolve, Fillet, Chamfer, Hole, Split, Boolean (2026-12-05; Revolve previews the revolved body, red for Cut; Fillet, Chamfer, Hole, Split and Boolean preview the whole changed result in turquoise over the unchanged original, drawn in `solid-tools/mockups/solid-07-fillet-panel`, `solid-09-hole-panel`, `solid-06-split-body` and `solid-02-boolean-in-progress`). Next, one PR each: Move, then the Mesh tools. Sketch tools stay active after ✓ OK. Rules and guesses: `design/DESIGN.md` §8 "Panel behaviour v2" and §15 "Panel behaviour v2 guesses".
