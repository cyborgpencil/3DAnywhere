# Inner screen: the layout on the foldable inner screen

The same app as the desktop, laid out for the unfolded inner screen held upright like a book: **752 × 835 CSS px at 3x** (2256 × 2504 native), fold crease top to bottom at **x = 376**. Shell layout: `DESIGN.md` §2 and §4. The desktop layout does not change; every rule here applies only below 1000 px wide or on a coarse pointer (touch and pen).

## Frames

| Frame                           | What it decides                                                                                                                                                                                                                                                                        | Status             |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| `inner-01-part-select`          | Part mode: the Select options (Auto, Body, Vertex, Edge, Face, X-ray, Multi) are in the Select button press-and-hold menu (Q-259, 2026-12-16; the frame still draws the earlier always-on bar and is queued to redraw), left of the right rail and never over the fold. Touch shows no `Select` label and no key badges; every button is 44 × 44.            | built              |
| `inner-02-long-press-menu`      | A long-press on the canvas with no drawing tool opens the right-click menu: a turquoise ring closes around the finger, then the menu opens above the finger, centred on it and kept inside the finger's half of the fold. Shortcut hints are hidden on touch.                          | built              |
| `inner-03-panel-numpad`         | Panel rule v2 on the inner screen, as built: the tool panel floats in the left half beside the left rail, the app's number pad opens in the right half; `✓ OK` applies and closes, system Back = `✗ Cancel`.                                                                           | built              |
| `inner-04-extrude-profile-pick` | Inner screen, Part mode: Extrude card in the left half (clearing the x = 376 crease) with 44 px targets for `Sketch`, `Regions: All \| Pick`, `Filter: Profiles \| Curves \| Faces \| Bodies`, and removable picked-item chips; sketch regions stay pickable in the right canvas half. | built (2026-12-07) |

## Rules (resolved guesses, project agent, 2026-12-05)

- **Off the crease:** every interactive control, bar, menu and panel sits wholly in one half of the fold, at least 8 px from the crease. The read-only status pill stays top centre. Canvas geometry may cross the fold. The crease is half the window width on the inner screen (`foldCrease` in `ui/src/shell/layout.ts`).
- **Touch targets:** on a coarse pointer every control has a hit area of at least **44 × 44 CSS px** (WCAG 2.5.5 target size, 44 × 44 CSS px; Android's 48 dp stays the ideal for new controls). A control drawn smaller keeps its look and gets an invisible hit extension; where the extension would overlap a neighbour, the control itself grows (Mode drop-down, menu rows, panel fields, number pad keys). The bottom tab strip is 46 px tall on touch so its 44 px tabs fit.
- **Keyboard hints:** key badges and shortcut text are keyboard hints, so they are hidden on a coarse pointer (a plugged-in keyboard still works; command search and the shortcut help list the keys).
- **Long-press = right-click** (hover and selection rules, `DESIGN.md` §12): hold **450 ms** (the same hold as the glyph menu) with at most **8 px** of travel. The ring starts after 150 ms so a tap never flashes it. More travel before 450 ms is the normal drag (orbit, or drawing with a tool on), and lifting earlier is a tap (select). Touch has no hover, so a hover highlight under a held finger is not built yet; it belongs with the hover and selection rules (`DESIGN.md` §12). With a drawing tool on, one finger draws, so long-press opens no menu.
- **Menu placement on the inner screen:** above the finger (the finger hides what is below it), centred on it, clamped inside the finger's half (crease + 8 px to rail − 8 px) and inside the window; below the finger when there is no room above.
- **Constraint glyphs:** with Dimension or a drawing tool on, a tap on a glyph reaches the geometry under it (a mid-edge pick, a line started on a line). With no tool on, the glyph takes taps over a **44 × 44** hit area (drawn 24 px), and its hold menu (Delete, Swap) sits centred above it but shifts sideways to stay wholly inside the glyph's half of the fold and clear of the rails, with **44 px** buttons.
- **Checked by journeys** (`inner-screen-trace-glyph.spec.ts`, 752 × 835): finger and pen strokes on the `/spike` trace pad are recorded as the right pointer type with no cancel and no page scroll (pen pressure and tilt kept; a pen also reports its hover); glyph tap-through for Line and Dimension, and glyph tap and hold with no tool. Offline use is checked by automated Playwright offline reloads (`TESTING.md`).
- **Panels (panel rule v2):** tool panels in the left half beside the left rail, the number pad in the right half, the `Snap` menu beside the left-half panels (as built), the `Settings` and `Show` menus beside the right rail.

## Sources

- WCAG 2.2, Success Criterion 2.5.5 Target Size (Enhanced), 44 × 44 CSS px: https://www.w3.org/WAI/WCAG22/Understanding/target-size-enhanced.html
- Android touch target size (48 × 48 dp, invisible padding allowed): https://support.google.com/accessibility/android/answer/7101858
- Android, make your app fold aware (don't place controls too close to a fold or hinge): https://developer.android.com/develop/ui/compose/layouts/adaptive/foldables/make-your-app-fold-aware

## How to render

1. `node design/inner-screen/mockups/capture_base.mjs <app url>` (run from the repo root after `npm ci` in `app/`; writes the git-ignored `*.base.png`, the built app at 752 × 835 at 3x).
2. `python design/inner-screen/mockups/inner_screen_v1.py` (writes the frame HTML: the base plus what the frame decides) and `python design/inner-screen/mockups/missed_inner_v2.py` (writes supplemental inner-screen frames across built desktop-only feature areas).
3. `python design/mockup-kit/render_v2.py --size 752x835 --scale 3 design/inner-screen/mockups/inner-0*.html`.
