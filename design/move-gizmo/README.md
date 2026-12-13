# Move, Rotate & Scale Transform Gizmo Design

## Scope

Separated single-mode 3D Transform gizmos (`Move`, `Rotate`, `Scale`) driven by a persistent floating **Transform** panel (`move-panel`) across Part and 3D views.

## Frames

| Frame                               | Screen                        | What it shows                                                                                                                                              |
| ----------------------------------- | ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `move-gizmo-01-drag-axis-snap`      | Desktop `1280 × 720`          | Axis drag & snap readout chip                                                                                                                              |
| `move-gizmo-02-plane-numeric`       | Desktop `1280 × 720`          | Plane handle & numeric panel entry                                                                                                                         |
| `move-gizmo-03-move-mode-desktop`   | Desktop `1280 × 720`          | Persistent Transform panel on **Move** tab (`X/Y/Z` + `Snap` + `?` help + target badge + `×`) with Move-only arrows, planes, and center dot                |
| `move-gizmo-04-rotate-mode-desktop` | Desktop `1280 × 720`          | **Rotate** tab (`Rx/Ry/Rz` + `Snap`) showing Rotate-only torus rings after switching target body (`Body 2`) with the panel remaining open                  |
| `move-gizmo-05-scale-mode-desktop`  | Desktop `1280 × 720`          | **Scale** tab (`Uniform` toggle ON by default + `Sx/Sy/Sz` + `Snap` + `?` help) showing Scale-only axis cubes, center uniform cube, and cyan ghost preview |
| `move-gizmo-06-transform-inner`     | Inner screen `752 × 835` (3×) | Persistent Transform panel docked strictly left of center crease (`x < 376 px`) with `>= 44 px` touch targets                                              |

## Resolved Design Decisions & Open Questions (RESOLVED 2026-12-12)

1. **Separated gizmo handles per mode:**
   - **Move (`move`):** translation arrows (`axis-x/y/z`), orthogonal planes (`plane-xy/yz/zx`), and center view-plane dot (`center`). Rotation rings and scale cubes are hidden and unpickable.
   - **Rotate (`rotate`):** rotation rings (`rot-x/y/z`) plus a small non-interactive center pivot dot. Translation arrows/planes and scale cubes are hidden and unpickable.
   - **Scale (`scale`):** axis shafts with colored end cubes (`scale-x/y/z`) and central uniform cube (`scale-uniform`). Translation cones/planes and rotation rings are hidden and unpickable.
2. **Persistent panel across body selection changes:**
   - Clicking `Move`, `Rotate`, or `Scale` on the Right Rail (or `G` shortcut) opens the shared Transform panel in that mode.
   - While open, clicking another body (or Shift/Ctrl multi-selecting) in the viewport or Outliner keeps the Transform panel open in the same mode tab, auto-applies any pending non-zero transform on the previous body as **one Undoable step**, resets live inputs (`0.00 mm/in`, `0.0°`, `1.00×`), and moves the gizmo to the newly selected body(s).
   - Clicking empty canvas auto-applies any pending transform and keeps the panel open with a `"Select a body in the viewport or Outliner"` prompt until another body is picked or the user closes it.
   - Closes only on explicit `Cancel` (`move-cancel`), header `×` (`move-close`), `OK` (`move-apply` / `Enter`), `Esc`, activating another tool, or switching into Sketch mode.
3. **Uniform scale & Phase 1 non-uniform gate (RESOLVED):**
   - `Uniform` lock defaults to **ON** (`Sx = Sy = Sz` linked via exact OCCT `shape.scale(factor, center)` B-Rep transform).
   - Toggling `Uniform` **OFF** previews per-axis scaling immediately via the cyan Three.js ghost overlay; direct B-Rep non-uniform solid commit is gated behind `nonUniformBrepScale: false` (Phase 1 flag) with an inline reminder to turn `Uniform` back ON before committing.
   - **Open question for owner:** whether to add a mesh-fallback / OCCT `gp_GTrsf` affinity path later when `Uniform` is OFF on CAD solids.
4. **Right Rail entry points:** `rail-move`, `rail-rotate`, and `rail-scale` all open the persistent Transform panel directly in their matching tab (`Move`, `Rotate`, or `Scale`), or switch tabs when already open in another mode.
5. **Real-time units & help:** Move distance fields (`X/Y/Z`) and readout chips convert live with `mm | in`; concise `?` help badges open a non-overlapping popover (`OptionHelpPopover`) on hover/tap/hold.
