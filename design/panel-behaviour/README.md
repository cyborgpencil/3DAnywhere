# design/panel-behaviour

Owner-approved 2026-12-04. Desktop frames (1280 × 720) in `mockups/`; source `mockups/panel_behaviour_v2.py` (render with `../../mockup-kit/render_v2.py --size 1280x720 --scale 1`).

- `pb-01-one-click-opens-panel`: one click on a tool opens its slide-out panel with a ghost preview and an on-canvas depth handle.
- `pb-02-drag-handle-live-preview`: dragging the handle previews live and fills Depth; nothing is saved until Enter or ✓ OK; Esc / ✗ drops the preview.
- `pb-03-applied-select-panel-open`: Enter / ✓ OK applies (one undo step); the panel stays open on the new feature (✗ Close / ✓ Update) and the tool switches to Select.

Built: Extrude panel stays open after apply, Close / Update, Select lit after the first apply, and the on-canvas depth handle (`pb-01`, `pb-02`; 0.1 mm steps, at least 0.1 mm, half reach for symmetric). Guesses: `design/DESIGN.md` §15 "Panel behaviour guesses".
