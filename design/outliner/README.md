# Outliner (Step 5)

Right slide-out hierarchy panel (`OutlinerPanel`). Opens from the right pull tab (`rail-pull-right`) or from **Features → Outliner**. Frame: `design\main-ui\mockups\main-ui-inner-v2-outliner.png`.

## Decided (2026-11-27; v2 right slide-out 2026-11-29)

- Slides out from the **right** next to the right rail, mirroring `Features` on the left; starts closed, and hides the right `STR` slider while open. Can also be undocked and moved.
- Holds **Origin**, **Bodies**, and **Sketches** folders, plus groups, show/hide (eye), isolate, lock (orange when on), rename, delete, duplicate, drag to reorder or regroup, search and filter.
- Each sketch lists its **constraints**. Hierarchy is **Assembly › Component (nestable) › Body and Sketch**, plus folders, planes, and axes.
- Tap a row selects it in 3D; long press (or right-click on desktop) opens actions. Bottom tabs stay for quick part/sketch switching.
- **Mode tags (2026-12-05):** rows of the other mode carry a small tag: `auto-hidden` (eye off, name dimmed) or `ghosted` (eye turned on, drawn faint). Part marks sketches and Sketch marks bodies; the state is session-only and resets on a Part ↔ Sketch change (`design/mode-transitions` mt-01 to mt-03, mt-14).

See `design\DESIGN.md` §§8 and 15 for current open guesses.
