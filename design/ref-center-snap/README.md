# Universal Reference Autosnap (`ref-center-snap`)

One shared reference-snap provider across Part > Measure, Align, Move/Rotate/Scale gizmos, Part > Hole, and Sketch that exposes **Part/Body Center**, **Face Center**, **Edge Midpoint**, **Circle/Arc Center**, **4 local-plane invisible Cross-Section Quadrants (`Top`, `Right`, `Bottom`, `Left`)** on cylinders/holes/circles, and **4 local-plane invisible Cross-Section Edge Midpoints (`Midpoint (Top/Right/Bottom/Left)`) + `Face Center`** on 3D rectangular/square faces and 2D sketch squares/rectangles — following local body/face orientation, with Measure `Hover Target` synchronized to the active snap target.

## Frames

| Frame                                  | Size             | Description                                                                                            | Status |
| -------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------ | ------ |
| `ref-snap-01-circle-quadrants-desktop` | `1280 × 720`     | Cylinder circle hover showing `Center` and `Quadrant (Top)` reticle with unit-synced coordinates       | Built  |
| `ref-snap-02-rotated-body-desktop`     | `1280 × 720`     | Rotated/tilted cylinder showing local-plane `Quadrant (Right)` aligned to the rotated face normal      | Built  |
| `ref-snap-03-face-part-center-desktop` | `1280 × 720`     | Measure / Align pick showing `Face Center` and `Part Center` reticles + live `Hover Target: Face Center` | Built  |
| `ref-snap-04-inner-screen`             | `752 × 835` (3×) | Inner screen layout: `>= 44 px` touch targets left of `x = 376 px` fold with `Quadrant (Left)` reticle | Built  |
| `ref-snap-05-square-cross-desktop`     | `1280 × 720`     | Rectangular/square face hover showing dashed cross-section axes, `Midpoint (Top)` reticle, and Measure `Hover Target` | Built  |
| `ref-snap-06-rotated-rect-desktop`     | `1280 × 720`     | Rotated rectangular box showing edge-aligned local-plane `Midpoint (Right)` and live Measure `Hover Target` | Built  |
| `ref-snap-07-sketch-rect-desktop`      | `1280 × 720`     | 2D Sketch mode hovering rectangle showing dashed cross-section axes and `Snap · Face Center` reticle   | Built  |
| `ref-snap-08-square-inner-screen`      | `752 × 835` (3×) | Inner screen layout left of `x = 376 px` fold with `18 px` touch snap on `Midpoint (Left)` and `>= 44 px` Measure `Hover Target` | Built  |

## Resolved Design Guesses (`RS1`–`RS6`)

- **RS1 (Active trigger & magnetic radius):** Universal reference snaps activate whenever `Snap` is ON (default ON) across reference-picking modes (2-point Measure, Align From/To, Part > Hole placement & Select Reference, Move/Transform hover, and Sketch 2D) with a `14 px` screen-space magnetic radius on desktop mouse and `18 px` on touch/pen.
- **RS2 (Overlap tie-break priority):** When multiple candidates fall within a `4 px` tie-band under the cursor, priority order is `circle-center` > `circle-quadrant` = `rect-midpoint` > `edge-midpoint` > `face-center` > `part-center`, breaking equal-priority ties toward camera-facing normals.
- **RS3 (Zero permanent visual clutter):** Quadrant, rectangular cross-section, and center targets remain invisible until pointer approach within the magnetic radius, then render a single crisp cyan (`#2ec4c6`) reticle, dashed cross-section guides, label pill (`Center`, `Quadrant (Top/Right/Bottom/Left)`, `Midpoint (Top/Right/Bottom/Left)`, `Midpoint`, `Face Center`, or `Part Center`), and unit-synced coordinate readout (`mm` / `in`).
- **RS4 (Local-plane quadrant frame):** For any 3D circular/arc edge with unit plane normal `n`, orthonormal basis `(u, v, n)` is derived from `upRef = |n.z| < 0.9 ? +Z : +Y`, `u = norm(cross(upRef, n))` (`Right`, 0°), `v = norm(cross(n, u))` (`Top`, 90°), ensuring all 4 quadrants remain strictly coplanar with the rotated circle/face.
- **RS5 (Rectangular & square cross-section frame):** Any planar 4-corner 3D face or closed 4-line 2D sketch rectangle/square (orthogonal within `3°`, opposite edges within `2%`, outer loop selected when faces contain inner holes) computes an edge-aligned orthonormal basis `(u, v, n)` exposing `Face Center` + 4 local-plane edge midpoints (`Midpoint (Top)`, `Midpoint (Right)`, `Midpoint (Bottom)`, `Midpoint (Left)`).
- **RS6 (Measure Hover Target sync):** The Measure card displays a live `Hover Target` row (`None` when idle or when Snap is OFF) driven directly by the active universal snap match so it always reflects the hovered target.
