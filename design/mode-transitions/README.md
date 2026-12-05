# design/mode-transitions

Mode transitions on the desktop (owner decision 2026-12-05): other-mode objects **auto-hide** through the Outliner eyes (Part hides sketches, Sketch hides bodies), an object turned back on is **drawn ghosted** (about 30%, no shading, edges kept), and cross-mode picking works like Fusion: **hover to select** with `Select other…` and **Project / Copy** in Sketch are built; sketch profiles picked in Part are next. Desktop frames (1280 × 720) in `mockups/`; source `mockups/mode_transitions_v2.py` (render with `../../mockup-kit/render_v2.py --size 1280x720 --scale 1`). Rules and RESOLVED guesses: `design/DESIGN.md` §4 (contract) and §15.

| Frame | Shows | Status |
| ----- | ----- | ------ |
| `mt-01-part-sketches-auto-hidden` | Part: every sketch auto-hidden (eye off, `auto-hidden` tag) | built (2026-12-05) |
| `mt-02-sketch-bodies-auto-hidden` | Sketch: the body auto-hidden, only the open sketch drawn | built (2026-12-05) |
| `mt-03-sketch-body-ghosted` | Sketch with the body's eye on: ghosted behind the sketch (shown once orbited) | built (2026-12-05) |
| `mt-14-part-sketch-ghosted` | Part with a sketch's eye on: faint lines over the bodies, no node dots | built (2026-12-05) |
| `mt-10-hover-ghost-body-in-sketch` | Sketch: a ghosted body lights white with a label that follows the pointer; a click does not pick it | built (2026-12-05) |
| `mt-11-hover-ghost-sketch-in-part` | Part: a ghosted sketch lights by its lines with a label (`Sketch 3 · sketch`) | built (2026-12-05) |
| `mt-12-ghost-selected-as-reference` | Part: the clicked ghost sketch turns turquoise; bodies deselect | built (2026-12-05) |
| `mt-13-select-other-stack` | `Select other…` (canvas menu, right-click or long-press): the list under the pointer, ghosts included | built (2026-12-05) |
| `mt-04-project-pick-ghosted-edge` | Sketch: Project (`Shift+P` or the rail button) picks ghosted body edges, faces, points or a body; the picks turn turquoise and the preview is dropped flat on the sketch plane (dashed violet) | built (2026-12-05) |
| `mt-05-linked-vs-copied` | After OK: linked lines (locked reference style, white dashed; amber when the edge is gone) beside a copy (ordinary lines) | built (2026-12-05) |
| `mt-06-part-pick-sketch-profile` | Part: Extrude taking a ghosted sketch's profile as its reference | not built (next) |
| `mt-07` to `mt-09` | Tool previews: Add (turquoise), Cut (red) and Move ghosts | built with panel apply rule v2 (see `design/panel-behaviour` for the built look; these frames keep the red Cut and tinted Move drawing, redrawn with the built Outliner) |

Built in `features/3d-view/src/outliner/modeView.ts` (which rows are other-mode and their tags), `app/src/modeView/` (the session store, the ghost scene, `useModeView`) and the ghost layers in `render/src/scene/` (`worldSolids`, `retainedSolids`, `worldSceneDiff`); e2e `e2e/journeys/mode-transitions.spec.ts`. Hover-to-select is in `app/src/selectOther/` (the list, the label, `useSelectOther`), `app/src/modeView/pickStore.ts` (hovered and picked ghost sketches, session only), `app/src/model/ghostPick.ts` (what is topmost under the pointer), `render/src/scene/ghostLinePick.ts`, `ui/src/model/SelectOtherMenu.tsx` and the hold-hover in `ui/src/model/ModelSelectLayer.tsx`; e2e `e2e/journeys/hover-select.spec.ts`. Project / Copy is in `app/src/machine/` (`useProjectSession`, `LazyProjectChrome`, `useProjectionSync`, loaded as one lazy chunk), `features/sketch-on-face/src/` (`projectEdges.ts` the pure projection, link and resync math, `ProjectPanel`, `ProjectOverlay`) and `core` (`projectedFrom` on sketch points and lines, `syncSketchProjectionsCommand`); e2e `e2e/journeys/project.spec.ts`. The frames are redrawn from `mode_transitions_v2.py` whenever behaviour changes.
