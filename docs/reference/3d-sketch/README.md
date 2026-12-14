# 3D Sketch Architecture & Reference

Research and architecture baseline for full 3D sketching (lines, 3-point arcs, splines, and points placed freely in 3D space, coexisting alongside planar 2D sketches).

## 1. Coexistence & Data Model (Schema 14)

- **Additive fields only:** existing planar `SketchNode` instances remain unchanged (`space` omitted or `'2d'`, planar `(xMm, yMm)` resolved through `planeId`).
- A full 3D sketch sets `SketchNode.space = '3d'` and stores optional `SketchPointEntity.zMm?: number` (default `0` when absent).
- `SketchNode.planeId` stays populated with a valid fallback base plane ID so existing document validators, Outliner queries, and backward-compatible readers never break; when `space === '3d'`, entity coordinates represent world millimetres `(xMm, yMm, zMm ?? 0)` directly instead of planar UV coordinates.
- Additive 3D constraints (`SketchConstraintKind`): `'along-x'`, `'along-y'`, `'along-z'`, `'on-plane'`, alongside existing `'fix'`, `'coincident'`, `'parallel'`, `'perpendicular'`, `'equal'`, `'midpoint'`.
- Additive 3D dimension (`SketchDimensionKind`): `'distance-z'` alongside `'length'`, `'distance'`, `'distance-x'`, `'distance-y'`, `'angle'`, `'radius'`.

## 2. 3D Constraint Solver & Licence Check

All dependencies in `app/package-lock.json` are enforced by `app/tools/license-check.ts` against permissive OSI licences (MIT/BSD/Apache/ISC/Zlib), with only `@salusoft89/planegcs` (LGPL-2.0-or-later) and `replicad-opencascadejs` (LGPL-2.1-only) as named WASM exceptions.

| Candidate | Scope | Licence | Decision |
| --- | --- | --- | --- |
| SolveSpace / `libslvs` | 2D & 3D geometric constraint solver | **GPL-3.0** | **Rejected** — strong copyleft is incompatible with the MIT repository and fails the licence gate. |
| `@salusoft89/planegcs` | Planar 2D constraint solver | LGPL-2.0-or-later (existing exception) | **Kept for planar 2D sketches**; cannot solve 3D `(x, y, z)` constraints natively. |
| In-repo TypeScript LM solver | Damped Levenberg–Marquardt / Gauss–Newton in `features/sketch-3d` | **MIT (in-repo)** | **Chosen for Phase 1** — zero new dependencies, lazy-loaded chunk, `< 2 ms` solve on typical 3D sketches with `<= 150` variables. |
| `ceres-solver` (C++ -> WASM) | High-DOF non-linear least-squares | BSD-3-Clause | **Future Phase 2 option** behind the `solveSketch3D` adapter if large 3D sketches outgrow pure TS. |

## 3. Consuming 3D Curves in Part Mode

- **3D Wire Sweep:** `replicad` exposes `makeLine`, `makeThreePointArc` (argument order `(start, midPointOnArc, end)` matching OCCT `GC_MakeArcOfCircle`), `makeBSplineApproximation`, `assembleWire`, and `genericSweep`. Non-planar and planar 3D sketch chains emit `KernelCurve3D` entries on `KernelProfile2D.curves3dMm`, allowing `SweepFeature` to sweep any planar profile along an arbitrary 3D sketch path.
- **Coplanar Profile Extraction:** Connected closed loops in a 3D sketch are tested for planarity via Newell's normal and max out-of-plane deviation (`<= 0.05 mm`). Coplanar closed loops project onto their fitted `PlaneFrame` (`KernelProfile2D.loopsMm`), letting Extrude, Cut, Revolve, and Loft consume planar regions drawn inside a 3D sketch without changing B-Rep profile consumers.

## 4. Desktop & Inner-Screen Depth Input

- **Desktop:** Work-plane triad (`XY`, `XZ`, `YZ`, cycled via `Tab`), world-axis locks (`X`, `Y`, `Z`), pointer snap to existing 3D/planar points and solid vertices/faces, live XYZ triad + dashed Z drop-line cues, and direct XYZ coordinate entry.
- **Inner screen (`752 × 835` at 3x):** HUD docks strictly left of the `x = 376 px` fold crease (`max-width: 282 px`) with `>= 44 × 44 px` touch targets, tactile `XY / XZ / YZ` plane toggle, depth `− / +` stepper buttons along the active plane normal, and touch `X / Y / Z` inputs wired to the on-screen number pad.
