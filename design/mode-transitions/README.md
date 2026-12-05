# design/mode-transitions

Mode transitions on the desktop (owner decision 2026-12-05): other-mode objects **auto-hide** through the Outliner eyes (Part hides sketches, Sketch hides bodies), an object turned back on is **drawn ghosted** (about 30%, no shading, edges kept), and cross-mode picking works like Fusion (Project in Sketch, sketch profiles picked in Part). Desktop frames (1280 × 720) in `mockups/`; source `mockups/mode_transitions_v2.py` (render with `../../mockup-kit/render_v2.py --size 1280x720 --scale 1`). Rules and RESOLVED guesses: `design/DESIGN.md` §4 (contract) and §15.

| Frame | Shows | Status |
| ----- | ----- | ------ |
| `mt-01-part-sketches-auto-hidden` | Part: every sketch auto-hidden (eye off, `auto-hidden` tag) | built (2026-12-05) |
| `mt-02-sketch-bodies-auto-hidden` | Sketch: the body auto-hidden, only the open sketch drawn | built (2026-12-05) |
| `mt-03-sketch-body-ghosted` | Sketch with the body's eye on: ghosted behind the sketch (shown once orbited) | built (2026-12-05) |
| `mt-14-part-sketch-ghosted` | Part with a sketch's eye on: faint lines over the bodies, no node dots | built (2026-12-05) |
| `mt-04` to `mt-13` | Project (linked or copied), sketch profiles picked in Part, tool previews, hover on ghosts, Select other | not built (next: hover-to-select with Select other, then Project / Copy); these still draw the earlier tree-style Outliner and are redrawn with the built one when each is built |

Built in `features/3d-view/src/outliner/modeView.ts` (which rows are other-mode and their tags), `app/src/modeView/` (the session store, the ghost scene, `useModeView`) and the ghost layers in `render/src/scene/` (`worldSolids`, `retainedSolids`, `worldSceneDiff`); e2e `e2e/journeys/mode-transitions.spec.ts`.
