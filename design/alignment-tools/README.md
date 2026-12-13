# Alignment Tools (`RightRail` › `Align`)

Right-rail **Align** tool for Part mode supporting Edge-to-Edge, Face-to-Face, Vertex/Point-to-Target, and Body-to-Body alignment with live cyan ghost preview, dashed guide overlay, real-time `mm | in` Offset input, `?` help tooltips, single-step Undo, desktop (`1280 × 720`), and inner-screen (`752 × 835`, left of the `x = 376 px` fold, `>= 44 px` touch targets).

## Frames
| Frame | Size | Description | Status |
|---|---|---|---|
| `align-01-edge-to-edge-desktop` | `1280 × 720` | Edge-to-Edge align active (`Keep rotation` / `Match angle`, `Flip`, `Offset`), live cyan ghost & dashed guide line | Built |
| `align-02-face-to-face-desktop` | `1280 × 720` | Face-to-Face `Mate` / `Flush (Flip)` toggle, live coplanar ghost, unit-synced Offset | Built |
| `align-03-body-to-body-desktop` | `1280 × 720` | Body-to-Body bounding-box axis align (`X: Left/Center/Right`, `Y: Front/Center/Back`, `Z: Bottom/Center/Top`) | Built |
| `align-04-inner-screen` | `752 × 835` (3×) | Zfold8U inner screen layout: Align panel clear of `x = 376 px` fold, `>= 44 px` targets | Built |

## Resolved Design Guesses (`AL1`–`AL4`)
- **AL1 (Edge-to-Edge default):** Defaults to `Keep rotation` (translate midpoint-to-midpoint without spinning parts unexpectedly) with a one-click `Match angle` toggle and `Flip`.
- **AL2 (Face-to-Face default):** Defaults to `Mate` (opposing face normals projected onto target face plane) with `Flush` (`Flip`) for same-direction coplanar alignment.
- **AL3 (Same-body selection guard):** Picking two elements belonging to the same body shows an inline warning banner (`Pick a second body to align to.`) without losing the already chosen slot.
- **AL4 (Body-to-Body initial axis):** Opening Align with 2+ whole bodies pre-selected defaults `Z` to `Bottom` so a live cyan ghost previews immediately while X/Y/Z axis chips can be toggled independently.
