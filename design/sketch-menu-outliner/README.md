# Sketch Menu & Outliner Batch — Design

**Scope:**
1. Restore **New sketch** at the top of the Part mode `Sketch` flyout menu (`part-sketch-new`) while keeping Sketch mode's `New sketch` button (`rail-new-sketch`) intact.
2. Add **Send sketch…** (`sketch.send`) from Sketch tools, Part `Sketch` flyout, Canvas context menu, and Command Search: opens a target popup (`SendSketchPopup`) listing **New sketch** (moves selected sketch entities into a newly created sketch on the same plane/space) plus every valid item listed in the **Outliner** (moves selected entities directly into an existing sketch with 3D world-to-target-plane projection, clones shared endpoints so remaining unselected geometry stays intact, or creates a new sketch inside/on/beside a container, plane, or sibling Outliner item). Single undoable step.
3. Support touch **long-press (press and hold)** and right-click on any Outliner row without replacing the active scene/sketch selection, and show **Add here** when a scene object/body or sketch entity selection is active (`outliner-menu-add-here-<id>`). Applying **Add here** either sends selected sketch entities to that Outliner row or re-parents the selected object/body under the held container (or right after a non-container row in its parent) in one undoable step.

## Frames
All HTML sources live in [mockups/](mockups/) (`sketch-menu-01`..`04`). PNGs render git-ignored via `design/mockup-kit/` (`1280 × 720` desktop; `752 × 835 @ 3x` inner screen).

| Frame | Size | Covers |
| --- | --- | --- |
| `sketch-menu-01-part-flyout` | 1280 × 720 | Part mode `Sketch` flyout with `New sketch` at top and `Send sketch…` action |
| `sketch-menu-02-send-popup` | 1280 × 720 | `Send sketch` popup listing `New sketch` and Outliner targets |
| `sketch-menu-03-outliner-add-here` | 1280 × 720 | Outliner row hold/context menu showing `Add here` while a scene object is selected |
| `sketch-menu-04-inner` | 752 × 835 (`3x`) | Inner screen (`< 376 px` / `> 384 px` crease-safe, `>= 44 px` touch targets) Outliner long-press `Add here` + `Send sketch` |

## Guesses & Open Questions (RESOLVED defaults built now)
- **Open (guess):** `Send sketch` **moves** the selected sketch entities (and owned points, internal constraints, and internal dimensions, cloning shared endpoints if still used by unselected geometry) out of the source sketch instead of copying them. Recorded here and in `design/DESIGN.md` §15.
- **Open (guess):** Outliner **`Add here`** re-parents the selected scene object/body under the held container row (`Component` / `Folder` / `Assembly`), or right after a held non-container row inside its parent (and routes active sketch-entity selections to `Send sketch` targeting that row). Recorded here and in `design/DESIGN.md` §15.
