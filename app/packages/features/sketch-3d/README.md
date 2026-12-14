# `features/sketch-3d`

Full 3D sketch feature package (behind `sketch3d` feature flag, lazy-loaded chunk):

- `src/solver3d.ts` — MIT pure-TypeScript damped Levenberg–Marquardt / Gauss–Newton 3D geometric constraint solver (`fix`, `coincident`, `along-x`, `along-y`, `along-z`, `parallel`, `perpendicular`, `equal`, `midpoint`, `on-plane`, plus `length`/`distance`/`distance-x/y/z`/`angle`/`radius` dimensions and soft drag targets).
- `src/worldRender3d.ts` — Converts a `'3d'` `SketchNode` to world-space 3D lines, 3-point arcs, splines, points, and optional dashed Z drop-lines.
- 3D curve & coplanar profile geometry helpers are shared from `@3da/sketch` (`sketch3dMath.ts`).
