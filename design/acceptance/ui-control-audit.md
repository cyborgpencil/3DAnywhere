# UI control audit (2026-11-29, bug 6)

Every visible control was audited on this date. Status is **works** (e2e asserts the effect), **disabled / later** (visible, inert, reason recorded, e2e asserts disabled), **held / hidden** (not shown in Phase 1), or **status-only** (not a button). Fillet, chamfer, hole, and combine stay held.

## Top rail

| Control | testid | Status |
| --- | --- | --- |
| Project name (opens More) | `top-rail-project-name` | works (Step 6 e2e) |
| Breadcrumb | `top-rail-breadcrumb` | status-only |
| View status | `view-status` | status-only (updates with camera) |
| Mode menu button | `mode-menu-button` | works |
| Mode: Sketch | `mode-option-sketch` | works — looks at the sketch plane |
| Mode: 3D view | `mode-option-3d-view` | works — snaps to the default iso camera |
| Mode: Model | `mode-option-model` | works — badge reads MODEL |
| Mode: Assembly | `mode-option-assembly` | disabled / later |
| Constraint icons toggle | `top-rail-constraints` | works (Step 2 e2e) |
| Show sketch dimensions | `top-rail-sketch-dimensions` | works (dims visibility e2e) |
| Outliner | `top-rail-outliner` | works (Step 5 e2e) |
| Stylus / hand chips | `input-chip-pen`, `input-chip-hand` | status-only (not buttons) |
| View tools strip | `view-tools` | works (on the top rail) |
| Roll ↺ / ↻ | `view-cube-roll-left`, `view-cube-roll-right` | works — roll rotates camera `up` |
| Home | `view-cube-home` | works — returns to Top · Ortho |
| Fit all | `view-cube-fit` | works — re-frames the sketch after zoom and pan (view-cube-parity e2e) |
| Zoom + / − | `view-cube-zoom-in`, `view-cube-zoom-out` | works — changes `camera.zoom` instantly |
| Pan | `view-cube-pan` | works — toast explains two-finger / Shift+middle pan (no pan tool) |
| Persp / Ortho | `view-cube-projection` | works (view-navigation e2e) |
| Look at | `view-cube-look-at` | works — returns to the sketch-normal view |

## View cube

| Control | testid | Status |
| --- | --- | --- |
| Cube (drag to orbit) | `view-cube` | works — orbit after 4 px of travel, shorter press is a tap (view-navigation + view-cube-parity e2e) |
| Face / edge / corner snaps | `view-cube-face-*`, corners | works, 200 ms ease-out snap; instant with reduce motion (view-cube-parity e2e) |
| Satellite face buttons | `view-cube-sat-top` / `-bottom` / `-front` / `-back` / `-left` / `-right` | works — snap to that face, including faces hidden on the cube; 44 px targets (view-cube-parity e2e) |
| Move handle | `view-cube-drag-handle` (card `view-cube-card`) | works — moves the card only, never orbits; position saved on the device and kept inside the window after resize or fold (view-cube-parity e2e) |
| Axis-tinted edges | `view-cube-face-*` borders | works — X red, Y green, Z blue (view-cube-parity e2e) |

## Left thumb rail

| Control | testid | Status |
| --- | --- | --- |
| Construct | `rail-construct` | disabled / later |
| Finish sketch | `rail-finish-sketch` | works (Step 3 e2e) |
| Snap | `rail-snap` + `snap-menu` | works (sketch / snap e2e) |
| Undo / Redo | `rail-undo`, `rail-redo` | works (constraint e2e uses undo) |
| More | `rail-more` + `more-menu` | works |

## Right thumb rail (sketch open)

| Control | testid | Status |
| --- | --- | --- |
| Line, Rect, Circle, Node, Arc | `rail-tool-sketch.*` | works (tool journey e2e) |
| Dimension | `rail-tool-dimensions.dimension` | works |
| Constrain | `rail-tool-3d-view.constrain` | works |
| Spline | `rail-spline` | disabled / later |
| Extrude (closed profile) | `rail-extrude` | works (Step 4 e2e) |
| Fillet, chamfer, hole, combine | — | held / hidden |

## Right thumb rail (no sketch)

| Control | testid | Status |
| --- | --- | --- |
| New sketch | `rail-new-sketch` | works — opens the panel; XY / XZ / YZ start a sketch |
| Use selected face / Add plane | `new-sketch-use-face`, `new-sketch-add-plane` | disabled / later |
| Plane, Axis, Measure, Move | `rail-plane`, `rail-axis`, `rail-measure`, `rail-move` | disabled / later |
| Extrude | `rail-extrude` | works (opens the panel when a profile exists) |

## More menu

| Control | testid | Status |
| --- | --- | --- |
| New / Open / Rename / Duplicate / Delete | `more-*` | works (Step 6 e2e) |
| Export .3da / STL / 3MF / STEP | `more-export-*` | works (Step 6 e2e) |
| Share .3da | `more-share-3da` | works — system share sheet, or a download fallback |
| Show sketch dimensions | `more-show-sketch-dimensions` | works |
| Command search | `more-command-search` | disabled / later |
| Settings | `more-settings` | disabled / later |
| About | `more-about` | works (Step 7 e2e) |

## Other chrome

Outliner, Extrude panel, timeline, number pad, tool popup / pill, close-gap, recovery prompt, and file dialogs already have journey e2e that assert effects. Leave-app confirm, storage-full banner, and update prompt are conditional and already wired; they stay visible only when those conditions apply. The Phase 0 spike screen is not part of the product shell.

## Stale labels fixed in this sweep

- Mode: Assembly said "Step 5" (Outliner already shipped) — now "Later".
- Plane tooltip said "Step 4" — now "later".
- New sketch note said face / plane picking would come in Step 4 — now "later".
- A leftover "Extrude comes next (Step 4)" toast in `sketchControllerHelpers` was dead (the live path opens the Extrude panel) and is now a no-op override point.
