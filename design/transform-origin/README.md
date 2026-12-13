# Transform Origin / Pivot Point Design

## Scope

Selectable manipulation Origin / Pivot point shared across the **Move**, **Rotate**, and **Scale** tabs in the persistent **Transform** panel (`desktop 1280 × 720` and `inner screen 752 × 835` left of the `x = 376 px` fold).

Default manipulation origin is always **Selection center** (the bounding-box center of whatever is currently selected: single body, multi-body selection, or selected face/edge/vertex).

## Frames

| Frame | Screen | What it shows | Status |
| --- | --- | --- | --- |
| `transform-origin-01-pick-active-desktop` | Desktop `1280 × 720` | Transform panel **Origin** row with `Pick Origin` active (`Selection center` -> picking), inline hint, and cyan Universal Reference Autosnap reticle hovering a corner/circle target | built (`transform-origin.spec.ts`) |
| `transform-origin-02-custom-rotate-desktop` | Desktop `1280 × 720` | **Rotate** tab with custom corner origin (`Vertex · 20.00, 10.00, 0.00 mm`), amber 3D pivot marker & gizmo rings centered at the corner, cyan rotated ghost preview, and `Reset` button enabled | built (`transform-origin.spec.ts`) |
| `transform-origin-03-custom-scale-reset-desktop` | Desktop `1280 × 720` | **Scale** tab (`Uniform` ON) scaling outward from the custom corner origin with amber pivot marker, cyan scaled ghost preview, and one-tap `Reset` back to `Selection center` | built (`transform-origin.spec.ts`) |
| `transform-origin-04-inner-screen` | Inner screen `752 × 835` (3×) | Persistent Transform panel docked strictly left of fold (`x < 376 px`) with `>= 44 px` `Pick Origin` and `Reset` targets | built (`transform-origin.spec.ts`) |

## Resolved Design Decisions & Open Questions (RESOLVED 2026-12-12)

1. **`TO1` Tab switching preserves custom origin:** Switching between `Move`, `Rotate`, and `Scale` keeps any picked custom origin active while the current selection stays active.
2. **`TO2` Selection change resets to new selection center:** Switching to a different body or selection auto-applies any pending non-zero transform around its active pivot, then clears the custom origin and sets the gizmo to the new selection's bounding-box center (`Reset` and `Pick Origin` remain one tap away).
3. **`TO3` Pick Origin snapping & cancel behavior:** While `Pick Origin` is active, hover probes the shared Universal Reference Autosnap targets (`Circle Center`, `Quadrant`, `Midpoint`, `Face Center`, `Part Center`), plus `World origin (0, 0, 0)`, B-Rep vertices, and solid face/ground intersections without changing the active body selection. Pressing `Esc` exits `Pick Origin` first without closing Transform.
4. **Open question for owner:** Whether to allow locking/saving named custom pivot presets in a later phase (`Phase 2+`).
