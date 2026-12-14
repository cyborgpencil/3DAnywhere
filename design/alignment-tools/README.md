# Alignment Tools (`RightRail` › `Align`)

Right-rail **Align** tool for Part mode supporting Edge-to-Edge, Face-to-Face, Vertex/Point-to-Target, and Body-to-Body alignment with live cyan ghost preview, dashed guide overlay, real-time `mm | in` Offset input, `?` help tooltips, single-step Undo, desktop (`1280 × 720`), and inner-screen (`752 × 835`, left of the `x = 376 px` fold, `>= 44 px` touch targets).

## Frames
| Frame | Size | Description | Status |
|---|---|---|---|
| `align-01-edge-to-edge-desktop` | `1280 × 720` | Edge-to-Edge align active (`Keep rotation` / `Match angle`, `Flip`, `Offset`), live cyan ghost & dashed guide line | Built |
| `align-02-face-to-face-desktop` | `1280 × 720` | Face-to-Face `Mate` / `Flush (Flip)` toggle, live coplanar ghost, unit-synced Offset | Built |
| `align-03-body-to-body-desktop` | `1280 × 720` | Body-to-Body bounding-box axis align (`X: Left/Center/Right`, `Y: Front/Center/Back`, `Z: Bottom/Center/Top`) | Built |
| `align-04-inner-screen` | `752 × 835` (3×) | Inner screen layout: Align panel clear of `x = 376 px` fold, `>= 44 px` targets | Built |
| `align-05-sketch-rail-desktop` | `1280 × 720` | Sketch mode: Align stays on the right rail (also in 3D Sketch) | Built |
| `align-06-circle-edge-ghost-desktop` | `1280 × 720` | Circle-to-face-edge: nearest quadrant, cyan ghost, dashed guide, Offset | Built |
| `align-07-circle-edge-result-desktop` | `1280 × 720` | Applied tangent: circle bottom sits on the face edge, radius unchanged | Built |
| `align-08-circle-edge-inner` | `752 × 835` (3×) | Inner screen: Align on the right rail, panel left of the fold, `>= 44 px` targets | Built |

## Resolved Design Guesses (`AL1`–`AL4`)
- **AL1 (Edge-to-Edge default):** Defaults to `Keep rotation` (translate midpoint-to-midpoint without spinning parts unexpectedly) with a one-click `Match angle` toggle and `Flip`.
- **AL2 (Face-to-Face default):** Defaults to `Mate` (opposing face normals projected onto target face plane) with `Flush` (`Flip`) for same-direction coplanar alignment.
- **AL3 (Same-body selection guard):** Picking two elements belonging to the same body shows an inline warning banner (`Pick a second body to align to.`) without losing the already chosen slot.
- **AL4 (Body-to-Body initial axis):** Opening Align with 2+ whole bodies pre-selected defaults `Z` to `Bottom` so a live cyan ghost previews immediately while X/Y/Z axis chips can be toggled independently.

## Sketch circle-to-edge (`SKA1`–`SKA3`, RESOLVED 2026-12-14)

The Align button disappeared in Sketch and 3D Sketch because the right rail only received `onAlign` in Part mode (`buildAlignRailCallbacks`). 3D Sketch stays in Sketch mode, so the button was absent for the whole live test. The rail component already draws Align whenever `onAlign` is set; Sketch now passes that callback. No other right-rail buttons change.

- **SKA1 (Nearest quadrant):** A circle or arc against a straight edge defaults to the quadrant (`Bottom`, `Top`, `Left`, `Right`) that points toward the edge. `Center` is the other choice. The radius does not change. Ties keep Bottom, then Top, Left, Right.
- **SKA2 (First pick moves):** The first pick moves. The second pick, including a face-outline or projected edge (`reference: true`), stays fixed. Picking a locked edge first shows `That edge stays fixed. Pick the circle or line that should move.`
- **SKA3 (Inline hint):** Two items that cannot align (for example a circle and a point, or a spline) show a short inline hint and Apply stays off.
- **Phase 1 constraints:** Offset `0` on a quadrant records a `tangent` constraint. Center-to-edge and point-to-edge record `coincident`. A non-zero offset records a locked `distance` dimension. A line that is not parallel to the target is a one-time move (the solver has no keep-rotation line constraint). The sketch solver is not rewritten.
- **Move after Align:** Selecting that drawn circle or arc and choosing Move uses the existing sketch Move gizmo. Position constraints on it (tangent, coincident, distance, fix) are suspended for the drag and the typed offset, so they do not hold the circle back. The radius does not change, and other entities stay put. On release, a constraint that still holds stays; one the move broke is removed and a short note names it (`Tangent to Line 1 removed`). One undo restores the position and the removed constraints.
