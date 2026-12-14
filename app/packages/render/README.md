# packages/render

Three.js scene that mirrors the document, picking (returns document ids), camera sync, and preview drawing. No tool touches Three.js. The view cube lives in `packages/features/view-cube` and `packages/ui`, not here.

- **Public entry:** `src/index.ts` (consumers import `@3da/render` only).
- **Subfolders with source:** `scene/` (retained world scene, indexed solids, display scene, grid, lighting, BVH pick), `camera/` (Three.js camera sync), `gizmo/` (move-gizmo math).
- **Empty placeholders:** `picking/` and `preview/` (`.gitkeep` only). Picking and preview drawing live under `scene/`.

Sketch-normal views stay on the 2D canvas in `packages/ui`. Off-axis 3D uses the retained world scene. See `ARCHITECTURE.md` §8.
