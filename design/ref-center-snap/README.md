# Universal Reference Autosnap (`ref-center-snap`)

One shared reference-snap provider across Part > Measure, Align, Move/Rotate/Scale gizmos, Part > Hole, and Sketch that exposes **Part/Body Center**, **Face Center**, **Edge Midpoint**, **Circle/Arc Center**, and **4 local-plane invisible Cross-Section Quadrants (`Top`, `Right`, `Bottom`, `Left`)** on cylinders, holes, and circular/arc edges — following the circle's local plane on upright, angled, tilted, vertical, underside, and rotated bodies.

## Frames

| Frame                                  | Size             | Description                                                                                            | Status |
| -------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------ | ------ |
| `ref-snap-01-circle-quadrants-desktop` | `1280 × 720`     | Cylinder circle hover showing `Center` and `Quadrant (Top)` reticle with unit-synced coordinates       | Built  |
| `ref-snap-02-rotated-body-desktop`     | `1280 × 720`     | Rotated/tilted cylinder showing local-plane `Quadrant (Right)` aligned to the rotated face normal      | Built  |
| `ref-snap-03-face-part-center-desktop` | `1280 × 720`     | Measure / Align pick showing `Face Center` and `Part Center` reticles + priority rules                 | Built  |
| `ref-snap-04-inner-screen`             | `752 × 835` (3×) | Inner screen layout: `>= 44 px` touch targets left of `x = 376 px` fold with `Quadrant (Left)` reticle | Built  |

## Resolved Design Guesses (`RS1`–`RS4`)

- **RS1 (Active trigger & magnetic radius):** Universal reference snaps activate whenever `Snap` is ON (default ON) across reference-picking modes (2-point Measure, Align From/To, Part > Hole placement & Select Reference, Move/Transform hover, and Sketch 2D) with a `14 px` screen-space magnetic radius on desktop mouse and `18 px` on touch/pen.
- **RS2 (Overlap tie-break priority):** When multiple candidates fall within a `4 px` tie-band under the cursor, priority order is `circle-center` > `circle-quadrant` > `edge-midpoint` > `face-center` > `part-center`.
- **RS3 (Zero permanent visual clutter):** Quadrant and center targets remain invisible until pointer approach within the magnetic radius, then render a single crisp cyan (`#2ec4c6`) reticle, label pill (`Center`, `Quadrant (Top/Right/Bottom/Left)`, `Midpoint`, `Face Center`, or `Part Center`), and unit-synced coordinate readout (`mm` / `in`).
- **RS4 (Local-plane quadrant frame):** For any 3D circular/arc edge with unit plane normal `n`, orthonormal basis `(u, v, n)` is derived from `upRef = |n.z| < 0.9 ? +Z : +Y`, `u = norm(cross(upRef, n))` (`Right`, 0°), `v = norm(cross(n, u))` (`Top`, 90°), ensuring all 4 quadrants remain strictly coplanar with the rotated circle/face.
