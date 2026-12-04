# Design folders and the frame registry: 3DAnywhere on the inner screen and the desktop

**Main UI v2 (2026-11-29; every frame re-rendered 2026-11-30 with the owner's control mapping):** side rails only, no top bar. Rules and design decisions: `DESIGN.md` (single source for design decisions and open questions in its §15).

- **One folder per feature area** under `design\`. A `mockups\` folder holds its frames (PNGs, git-ignored) and the committed sources that make them:
  | Folder | Frames | Source |
  |---|---|---|
  | `main-ui\mockups\` | `main-ui-inner-v2*.png` (2) | hand-written HTML `main-ui-inner-v2.html`, `main-ui-inner-v2-outliner.html` (the shared v2 shell and its CSS) |
  | `sketch\mockups\` | `sketch-N-<step>-vN.png` (16) | `sketch_v2.py` → `sketch-N-*.html` (reuses the shell CSS) |
  | `desktop\mockups\` | `desk-01-sketch-main.png` (1) | `desktop_v2.py` → `desk-01-sketch-main.html` (reuses the shell CSS) |
  | `view-cube\mockups\` | `view-cube-01-rotate-lock.png` (1) | `view_cube_v2.py` → `view-cube-01-rotate-lock.html` (reuses the shell CSS; part and cube projected with the same camera) |
  | `viewport\mockups\` | `viewport-0N-*.png` (3, desktop) | `viewport_v2.py` (proposal: today's flat 3D view vs lit view, split before/after) |
  | `view-sync\mockups\` | `view-sync-0N-*.png` (3, desktop) | `view_sync_v2.py` (Ortho / Persp keeps framing; two-way cube sync) |
  | `move-gizmo\mockups\` | `move-gizmo-0N-*.png` (2, desktop) | `move_gizmo_v2.py` (axis arrows, plane squares, snapping, numeric entry) |
  | `move\mockups\` | `move-0N-*.png` (2, desktop) | `move_v2.py` (one Move tool for solids, sketches, sketch entities and planes; the Features row) |
  | `svg\mockups\` | `svg-0N-*.png` (3, desktop) | `svg_v2.py` (import dialog, drag and drop, export from Settings) |
  | `feature-audit\mockups\` | `feature-audit-0N-*.png` (2, desktop) | `feature_audit_v2.py` ("coming later" controls turned on: Measure, Construct, Command search) |
  | `desktop-extras\mockups\` | `desktop-extras-0N-*.png` (3, desktop) | `desktop_extras_v2.py` (shortcut help, box select + hover + cursor coordinates, selection right-click menu) |
  | `extrude\mockups\` | `extrude-0N-*.png` (2, desktop) | `extrude_v2.py` (closed profile with Result row; open sketch with Thickness) |
  | `selection\mockups\` | `selection-0N-*.png` (2, desktop) | `selection_v2.py` (filters, hover, selected face; window box) |
  | `timeline\mockups\` | `timeline-0N-*.png` (1, desktop) | `timeline_v2.py` (Features panel rows, rollback line, row menu) |
  | `project-files\mockups\` | `project-files-0N-*.png` (2, desktop) | `project_files_v2.py` (Files menu; restore confirm and import-rejected toast) |
  | `sketch-tools\mockups\` | `sketch-tools-0N-*.png` (6, desktop) | `sketch_tools_v2.py` (planned: Polygon, Ellipse, Spline, Offset, Trim, Mirror; the Shapes and Modify rail groups) |
  | `svg-wider\mockups\` | `svg-wider-0N-*.png` (3, desktop) | `svg_wider_v2.py` (planned: wider SVG import options, import report, richer export; the built SVG frames stay in `svg\`) |
  | `motion\mockups\` | `motion-0N-*.png` (3, desktop) | `motion_v2.py` (planned: Motion playback panel, Joint dialog, pose sliders and keys) |
  | `mode-dropdown\mockups\` | `mode-dropdown-0N-*.png` (3, desktop) | `mode_dropdown_v2.py` (Mode drop-down: Sketch, Part, Mesh disabled until built) |
  | `measure\mockups\` | `measure-0N-*.png` (5, desktop) | `measure_v2.py` (measure visuals: point-to-point and live built; edge, face, line angle later) |
  | `mesh-mode\mockups\` | `mesh-mode-0N-*.png` (6, desktop) | `mesh_mode_v2.py` (approved, not built: Sketch / Part / Mesh switch, vertex / edge / face selection, mesh tools, Extrude face slide-out) |
  | `solid-tools\mockups\` | `solid-0N-*.png` (9, desktop) | `solid_tools_v2.py` + `mesh_kit.py` (working design 2026-12-04, build approved: Part tool groups, solid and mesh Boolean, sketch on face, split body, fillet, linear pattern, hole) |
  | `mockup-kit\` | — | `view_cube_kit.py`: the view cube + fan block shared by every frame (cube drawn with the frame's camera: FRONT, RIGHT, TOP in Part / 3D view, TOP only on the XY sketch plane); running it rewrites that block in the two `main-ui-inner-v2*.html` pages in place. `desktop_kit.py`: shared desktop 1280 × 720 frame parts for the frames (reads the shell CSS, desktop density and icons from the existing pages, so nothing is copied) and a small painter's renderer for the 3D part in today's flat look or the proposed lit look. `render_v2.py`: headless Chrome + Pillow. Inner screen: 868 × 964 CSS px at 2.6x, cropped to 2256 × 2504. Desktop: `--size 1280x720 --scale 1`. |
- Inner-screen frames are one full app screen at the native size of the **inner screen**, **2256 × 2504 px** (unfolded and held upright like a book, fold top to bottom). The desktop frame is **1280 × 720 CSS px** (the `desktop-mouse` test size), following `DESIGN.md` §4 Desktop UI/UX rules.
- `-v1` / `-v2` in a sketch frame name is the frame's revision inside the v2 set, not the old layout.
- **Look:** graphite `#1b1e21`, turquoise `#2ec4c6` (major accent), orange `#ff8a3d` (minor accent). The shared look and layout rules every screen follows are the UI consistency checklist in `DESIGN.md` §4.
- **How to re-render** (Python 3, Google Chrome or Chromium, Pillow): `python mockup-kit\view_cube_kit.py` (after a view cube change), `python sketch\mockups\sketch_v2.py`, `python desktop\mockups\desktop_v2.py` `python view-cube\mockups\view_cube_v2.py` and the desktop generators (`viewport_v2.py`, `view_sync_v2.py`, `move_gizmo_v2.py`, `move_v2.py`, `svg_v2.py`, `feature_audit_v2.py`, `desktop_extras_v2.py` in their `mockups\` folders), then `python mockup-kit\render_v2.py <page>.html …` (add `--size 1280x720 --scale 1` for desktop pages). PNGs are written next to the HTML and replace the old ones in place (no copies).
- **One frame per screen state.** When a frame changes, re-render it in place; when a frame is retired, delete its source and remove its row here. Retired frames are not listed (history is in `CHANGELOG.md`). A frame change triggers the docs-and-tests sweep in `DEV-WORKFLOW.md`.

## Frame registry

Every frame, what it shows, its build status (**built** / **partial** / **not built** / **proposed**: owner request drawn, not yet decided) and the code that owns it. Briefs and PRs cite frames by file name; the PR review compares the build side by side with each cited frame (`DEV-WORKFLOW.md`).

| Frame | What it shows | Status | Owner (code) / gap |
|---|---|---|---|
| `main-ui\mockups\main-ui-inner-v2.png` | Part mode: Sketch / Part switch, Part rail (Extrude … Pattern, Features at the foot), right rail (Select … Show, Undo, Redo, Settings), SIZE / STR sliders, pull tabs, the Extrude dialog (no title; Depth, Direction with flip, Result), the view cube at the bottom right with its fan, bottom tabs with Files and the project name, and the one-line hint pill "Bracket · Part 1 · Extrude". | partial | shell: `LeftRail`, `RightRail`, `StatusPill`, `BottomTabs`, `128 px` SVG (`72 px` edge) `ViewCubeCluster` + `ViewCubeFan`, `ExtrudePanel`, `AxisTriad`; gap: 3D solid look (shading/material) |
| `main-ui\mockups\main-ui-inner-v2-outliner.png` | The same screen with Features active and the Outliner slid out from the right: Origin, Bodies and Sketches folders, groups, eye and lock per row. | built | `OutlinerPanel` |
| `view-cube\mockups\view-cube-01-rotate-lock.png` | View cube redesign (owner-approved 2026-11-30), phone inner screen, Part mode: the cube turns with the camera and the canvas shows the same view (oblique); FRONT tapped = view locked + Ortho (face lit, lock badge) while a thumb drag on the cube still rotates; fan = Ortho / Persp toggle, 90° CCW, 90° CW, Fit, Look at… (Iso, Zoom and Home removed); pill "Bracket · Front locked · Ortho"; numbered design notes (not UI). Reference for the cube and fan region of every other frame (drawn there by `mockup-kit\view_cube_kit.py`). | partial | `ViewCubeCluster`, `ViewCubeSvg`, `ViewCubeFan`, `StatusPill`, `fit.ts`; built: fan (`Ortho \| Persp`, `90° CCW`, `90° CW`, `Fit`, `Look at…` + `Looking at <target>` hint), camera-synced `128 px` SVG cube (`72 px` edge, `13 px` bold labels), `iso-se` default 3D view (`FRONT`/`RIGHT`/`TOP`), full-scene `Fit` for solids + sketches, and per-tab face lock in `Ortho` (guesses in `DESIGN.md` §15); gap: 3D solid look (shading / material). |
| `sketch\mockups\sketch-1-draw-snap-loupe-v1.png` | Drawing a line: loupe above the finger, offset crosshair, snap ring; the hint says "Snap: On X axis · lift to place". | built | sketch tools, `ToolPopup`, rails |
| `sketch\mockups\sketch-2-auto-constraints-v1.png` | Auto constraints after drawing (H, V, ⊥ glyphs); a tapped glyph is named in the hint ("Horizontal · auto · hold for options"). | built | sketch tools, `ConstraintIcons`, rails |
| `sketch\mockups\sketch-3-close-open-sketch-v1.png` | Closing an open sketch by snapping onto its first point. | built | `sketch.line`, `SketchCanvas` |
| `sketch\mockups\sketch-4-extrude-open-sketch-v2.png` | Extrude on an open sketch: Thickness 0.00 mm, Result Surface, a flip button on the Direction row; the hint says "Open sketch · 0 mm thickness makes a surface". | built | `ExtrudePanel`, `useExtrudeSession` |
| `sketch\mockups\sketch-5-blocked-move-autofix-v1.png` | Blocked move: the blocking glyph glows orange, the one-line hint says "Blocked: 360 mm on Line 1 holds this node", and Apply fix / Not now sits above the bottom tabs. | built | `blockedFix.ts`, `BlockedMovePrompt`, `BlockedDragIndicator`, `idleController.ts`, `StatusPill`, `DimensionLeaders`, `ConstraintIcons`, `SketchCanvas` |
| `sketch\mockups\sketch-6-extrude-open-thicken-v1.png` | The same open sketch with a 2 mm thickness: Result Solid (no on-canvas depth arrow yet). | built | `ExtrudePanel`, `useExtrudeSession` |
| `sketch\mockups\sketch-7-number-pad-math-v1.png` | The app number pad with the + − × ÷ row; `20+5` shows 25.00; Next jumps to Height. | built | `NumberPad`, `ToolPopup` |
| `sketch\mockups\sketch-8-dimension-stays-on-v1.png` | Dimension stays on after ✓; the label went to its default spot; glyphs dimmed and not tappable. | built | `dimensions.dimension`, `DimensionLeaders` |
| `sketch\mockups\sketch-9-over-constraint-v1.png` | Over-constrained dimension: the conflict in orange, the hint names the size that already sets it, ✓ greyed, ✗ Cancel. | built | `dimensions.dimension`, `StatusPill` |
| `sketch\mockups\sketch-10-empty-tap-pill-v1.png` | After the last point, an empty tap shrinks the dialog to a pill; the tool stays on. | built | `ToolPill`, `ToolPopup` |
| `sketch\mockups\sketch-11-show-constraints-off-v1.png` | The right rail Show menu open (Sketch dimensions on, Constraints off): glyphs hidden (they always show in Constrain). | built | `ShowMenu`, `RightRail` |
| `sketch\mockups\sketch-12-circle-arc-v1.png` | Circle and 3-point arc; auto tangent when an arc starts on a line end. | built | `sketch.circle`, `sketch.arc` |
| `sketch\mockups\sketch-13-dimension-label-styles-v1.png` | Dimension label styles: locked, unlocked, reference, live. | built | `DimensionLeaders` |
| `sketch\mockups\sketch-14-close-gap-drag-v1.png` | Close gap by dragging an open end: green node snap, "lift to merge". | built | `close-gap`, `SketchCanvas` |
| `sketch\mockups\sketch-15-sketch-in-3d-view-v1.png` | Sketch 1 in the 3D view, still editable on its plane. | partial | `WorldViewCanvas`, `overlayProjector.ts`; gap: 3D solid look (shading / material) |
| `sketch\mockups\sketch-16-new-sketch-on-face-v1.png` | New sketch on a selected body face. | partial | `NewSketchPanel`; gap: Use selected face not built |
| `desktop\mockups\desk-01-sketch-main.png` | Desktop, 1280 × 720: the same rails at desktop density (labels at least 11 px), Rectangle dialog, a hover tooltip on a disabled control ("Measure: coming later"), the empty-canvas right-click menu (Undo Ctrl+Z, Redo Ctrl+Y, Fit all, Leave tool Esc), the crosshair while drawing, the camera-synced cube (TOP only, the canvas looks down at XY) with the `Ortho | Persp` fan at the bottom right, and the bottom tabs. | built | `LeftRail`, `RightRail`, `DesktopTooltip`, `CanvasContextMenu`, `ViewCubeCluster` |
| `viewport\mockups\viewport-01-before.png` | Desktop, Part mode: today's 3D view (flat grey faces, mesh diagonals visible, hard grid edge). Reference only. | built | `WorldViewCanvas` |
| `viewport\mockups\viewport-02-after.png` | Proposed 3D view look: key + fill + sky/ground light, matte faces, thin edge lines, soft contact shadow, grid fading with distance, subtle background gradient; numbered notes. | proposed | `WorldViewCanvas` |
| `viewport\mockups\viewport-03-before-after.png` | The same view split: left today, right proposed. | proposed | `WorldViewCanvas` |
| `view-sync\mockups\view-sync-01-persp.png` | Persp: target and on-screen size marked (dashed box) for the Ortho / Persp switch. | proposed | camera, `ViewCubeFan`, `StatusPill` |
| `view-sync\mockups\view-sync-02-ortho.png` | The same view in Ortho with the same framing; fan, pill and cube agree. | proposed | camera, `ViewCubeFan` |
| `view-sync\mockups\view-sync-03-cube-drag.png` | Dragging the cube orbits the view (grab cursor); cube and canvas share the camera. | proposed | `ViewCubeCluster` |
| `move-gizmo\mockups\move-gizmo-01-drag-axis-snap.png` | Move gizmo on a selected body: X arrow dragged with 1 mm snap dots, ghost of the start position, live readout, Move panel (X, Y, Z, Snap, Cancel, OK). | proposed | move gizmo |
| `move-gizmo\mockups\move-gizmo-02-plane-numeric.png` | XY plane square dragged while typing an exact X value in the Move panel. | proposed | move gizmo |
| `move\mockups\move-01-sketch-in-3d-timeline.png` | The one Move tool on a whole sketch in the 3D view (`G` or the right-rail Move), with the Features list showing the new `Move 1` row; moving a sketch moves its geometry and dimensions and the extrude built on it rebuilds. | partial | `features/move` (`applyMoveDelta`), `useMoveSession`, `MovePanel`, `TimelineStrip`; built: `G` / rail Move, X / Y / Z numeric card, Move row; gap: 3D gizmo handles, the `X +10.00 mm` drag chip and the Snap row (gizmo job, `move-gizmo-0N`) |
| `move\mockups\move-02-sketch-entities-in-plane.png` | Move inside an open sketch: picked entities move in the sketch plane, Z is greyed in the card, constraints solve as they move and a locked size that blocks the move is named. | partial | `features/move` (`solveEntityMove`), `useMoveSession`, `MovePanel`; built: tap / Shift+tap picks, X / Y entry, blocked-move wording in the pill; gap: in-sketch gizmo handles, box select of entities, the Snap row, the blocked-move `Apply fix` prompt |
| `svg\mockups\svg-01-import-dialog.png` | Import SVG dialog: preview, units in file, scale, size, place on, curves, join tolerance. | proposed | SVG import |
| `svg\mockups\svg-02-drag-drop.png` | Dropping an .svg file on the canvas. | proposed | SVG import |
| `svg\mockups\svg-03-export-menu.png` | Settings menu with Import SVG… / Export sketch as SVG… (and Keyboard shortcuts), and the Export dialog. | proposed | `SettingsMenu`, SVG export |
| `feature-audit\mockups\feature-audit-01-measure-construct.png` | Measure in use (distance, ΔX, ΔY) and a construction line; note lists which "coming later" controls turn on. | proposed | `RightRail`, `LeftRail`; re-check against the feature audit |
| `feature-audit\mockups\feature-audit-02-command-search.png` | Command search (Ctrl+K or /) over the 3D view. | proposed | command search |
| `desktop-extras\mockups\desktop-extras-01-shortcut-help.png` | Keyboard shortcut overlay (? or F1). | proposed | shortcut help |
| `desktop-extras\mockups\desktop-extras-02-box-select-hover-status.png` | Crossing box select, hover highlight, cursor coordinates in the bottom bar. | proposed | selection, `BottomTabs` |
| `desktop-extras\mockups\desktop-extras-03-selection-context-menu.png` | Right-click menu on a selection (Move, Duplicate, Copy, Paste, Construct, Hide, Delete). | proposed | `CanvasContextMenu` |
| `extrude\mockups\extrude-01-closed-profile.png` | Extrude on a closed profile: Depth, Direction + flip, Result (Add, Cut, New), live ghost preview; Enter / Esc. | proposed | `ExtrudeDialog` |
| `extrude\mockups\extrude-02-open-sketch-thickness.png` | Extrude on an open sketch: Thickness 0 = surface, above 0 = solid wall, Body row. | proposed | `ExtrudeDialog` |
| `selection\mockups\selection-01-face-filter-hover.png` | Part-mode selection: Face / Edge / Body filters, Multi, hover, selected face. | proposed | selection, filter bar |
| `selection\mockups\selection-02-window-box.png` | Window box (left to right, fully inside) with the selection count chip. | proposed | selection |
| `timeline\mockups\timeline-01-rollback-suppress-menu.png` | Features panel: suppressed row, rollback line, dimmed rows, row menu, drag handle. | proposed | `FeaturesPanel` |
| `project-files\mockups\project-files-01-files-menu.png` | Files menu with every project command and the Ctrl+O / Ctrl+S guesses. | proposed | `FilesMenu` |
| `project-files\mockups\project-files-02-restore-and-import-rejected.png` | Snapshot restore confirm and the import-rejected toast. | proposed | `FilesMenu`, toasts |
| `sketch-tools\mockups\sketch-tools-01-polygon.png` | Polygon tool: Shapes flyout on the left rail, a regular hexagon with radius, equal-length glyphs, and the tool dialog (Radius, Sides, Center, Fit, Type). | not built | planned Polygon tool, `LeftRail` |
| `sketch-tools\mockups\sketch-tools-02-ellipse.png` | Ellipse tool: centre, dashed major and minor axes, angle chip, dialog (Major, Minor, Angle, Center, Type). | not built | planned Ellipse tool |
| `sketch-tools\mockups\sketch-tools-03-spline.png` | Spline tool: five through-points, a selected point with tangent handles, dialog (Point X / Y, Through or Control points, Closed, Curvature). | not built | planned Spline tool, right-rail `Spline` |
| `sketch-tools\mockups\sketch-tools-04-offset.png` | Offset: a rounded rectangle with a dashed turquoise offset preview and the Modify flyout; dialog (Distance, Side, Chain, Corners, Keep original). | not built | planned Offset tool |
| `sketch-tools\mockups\sketch-tools-05-trim.png` | Trim: the hovered piece between two crossings turns orange; dialog (Mode Trim / Extend, Remove, Clean up). | not built | planned Trim tool |
| `sketch-tools\mockups\sketch-tools-06-mirror.png` | Mirror: five selected lines, an orange mirror line, a dashed mirrored copy and symmetric glyphs; dialog (Mirror line, Keep original, Keep symmetric). | not built | planned Mirror tool |
| `svg-wider\mockups\svg-wider-01-import-dialog.png` | Import SVG with the wider options: what was found, Curves Auto / Arcs + lines / Splines, Ellipses, expanded `<use>` copies. | not built | SVG import (`packages\io`), `ImportSvgDialog` |
| `svg-wider\mockups\svg-wider-02-import-report.png` | After an import: the drawing stays selected and a report lists what was made, skipped and not read. | not built | SVG import |
| `svg-wider\mockups\svg-wider-03-export-dialog.png` | Export SVG with the wider options: All visible sketches, native curves and ellipses, construction as dashed or its own layer, one group per sketch. | not built | SVG export, `ExportSvgDialog` |
| `motion\mockups\motion-01-timeline-playback.png` | Motion panel at the bottom: transport, time, speed, one track per joint with keys, playhead; the model in the pose at the playhead with dashed first and last poses. | not built | planned Motion panel (no document time or pose yet) |
| `motion\mockups\motion-02-joint-revolute.png` | Joint tool (Part rail): Type Fixed / Revolute / Slider, Part A and Part B picks, hinge axis from an edge, limits, a live pose test. | not built | planned Joint tool |
| `motion\mockups\motion-03-pose-and-keys.png` | Joints list with a pose slider and a key button per joint; the Motion panel collapsed to a strip. | not built | planned Joints panel |
| `mode-dropdown\mockups\mode-dropdown-02-open-mesh-soon.png` | Menu open: Sketch Alt+1, Part ✓ Alt+2, Mesh disabled with Coming soon and a tooltip. | built (proposed, PR open) | `ModeDropdownMenu` |
| `mode-dropdown\mockups\mode-dropdown-03-sketch-keyboard.png` | Sketch mode with keyboard focus: highlight on Part, Mesh skipped. | built (proposed, PR open) | `useModeDropdown` |
| `measure\mockups\measure-01-point-to-point.png` | Measure done: amber nodes and line, distance on the line, ΔX / ΔY legs, angle, readout pill. | built (proposed, PR open) | `MeasureOverlay`, `MeasureLayer` |
| `measure\mockups\measure-02-live-readout.png` | Measure live: dashed line to the pointer with a live distance and pill. | built (proposed, PR open) | `MeasureLayer` |
| `measure\mockups\measure-03-edge-length-later.png` | Part mode: edge length on one clicked edge. | not built | planned (needs edge picking) |
| `measure\mockups\measure-04-face-area-later.png` | Part mode: face area and perimeter. | not built | planned (needs face picking) |
| `measure\mockups\measure-05-angle.png` | Angle between two lines with an amber arc. | partly built (angle from X axis only) | `MeasureOverlay` |
| `mode-dropdown\mockups\mode-dropdown-01-closed-part.png` | Part mode: "Mode" label over a drop-down button that reads Part (replaces the Sketch / Part toggle and the three-way switch in `mesh-mode-01`). | built (proposed, PR open) | `ModeDropdown` in `LeftRail` |
| `mesh-mode\mockups\mesh-mode-01-mode-switch.png` | Mesh Mode entered: `Sketch / Part / Mesh` switch (the switch is replaced by `mode-dropdown`), no-mesh hint card (Add primitive, Convert Part to a mesh copy), solid dimmed and locked. | not built | `LeftRail` mode switch, planned Mesh Mode |
| `mesh-mode\mockups\mesh-mode-02-select-vertex.png` | Vertex mode: Select panel (Body, Vertex 1, Edge 2, Face 3, X-ray), selected and hovered vertices, tools enabled by selection. | not built | planned mesh selection |
| `mesh-mode\mockups\mesh-mode-03-select-edge.png` | Edge mode: Alt+click edge loop (12 edges), hovered edge with halo. | not built | planned mesh selection |
| `mesh-mode\mockups\mesh-mode-04-select-face.png` | Face mode: face-centre dots, selected face (turquoise), hovered face, face info label. | not built | planned mesh selection |
| `mesh-mode\mockups\mesh-mode-05-tools-add-primitive.png` | Mesh rail (Add, Extrude, Subdivide, Merge, Delete; Inset, Bevel, Loop cut, Bridge later) and the Add menu (Cube, Sphere, Cylinder, Plane) placing a sphere. | not built | planned Mesh tools |
| `mesh-mode\mockups\mesh-mode-06-extrude-face-in-progress.png` | Extrude face: left slide-out panel (Distance, Direction, Faces, result counts, ✗ Cancel / ✓ OK), turquoise preview, orange distance arrow. | not built | planned Mesh Extrude |
| `solid-tools\mockups\solid-01-part-tools-menu.png` | Part rail in 4 groups (Create, Modify, Combine, Pattern) with Extrude direct; Combine flyout open. | not built | planned Part rail groups |
| `solid-tools\mockups\solid-02-boolean-in-progress.png` | Solid Boolean card (Union / Subtract / Intersect, Target, Tools, Keep tools); real result preview, tool as orange dashed ghost. | not built | planned `features/boolean` |
| `solid-tools\mockups\solid-03-mesh-boolean-in-progress.png` | Mesh Boolean card in Mesh Mode with watertight checks; all-triangle result. | not built | planned mesh Boolean (after Mesh Mode) |
| `solid-tools\mockups\solid-04-sketch-on-face-pick.png` | New sketch picker with Selected face on; right-click New sketch on face; key S. | not built | planned sketch on face |
| `solid-tools\mockups\solid-05-sketch-on-face-active.png` | Sketch open on a face: plane sheet, dashed source outline, plane strip (Look at plane, Change…). | not built | planned sketch on face |
| `solid-tools\mockups\solid-06-split-body.png` | Split body card (Plane / Face / Body tool, Offset, Keep Both / A / B); sides A and B tinted. | not built | planned `features/split` |
| `solid-tools\mockups\solid-07-fillet-panel.png` | Fillet card (Radius, Type, Tangent chain) with picked edges and round preview. | not built | planned `features/fillet` |
| `solid-tools\mockups\solid-08-linear-pattern.png` | Linear pattern card (Direction, Count, Spacing, Join / New bodies) with ghost copies. | not built | planned `features/pattern` |
| `solid-tools\mockups\solid-09-hole-panel.png` | Hole card (Simple / Counterbore / Countersink, Diameter, Through all / Distance, Points) with holes clicked onto a face. | not built | planned `features/hole` |

## Outdated frames (not re-rendered)

These existing frames stay as they are; the parts listed are superseded by the desktop frames above once that work lands:
- `desktop\mockups\desk-01-sketch-main.png`: the "Measure: coming later" tooltip and greyed Construct / Spline (turned on in `feature-audit-01`); the empty-canvas right-click menu lacks Paste, Grid and Snap (`desktop-extras-03`).
- `main-ui\mockups\main-ui-inner-v2.png` and `sketch\mockups\sketch-15-sketch-in-3d-view-v1.png`: the 3D solid look (lighting, edges, shadow) follows `viewport-02-after`; Move / Rotate / Scale / Measure on the right rail are live (`move-gizmo-01`).
- `sketch\mockups\sketch-16-new-sketch-on-face-v1.png`: Use selected face and Add plane were "coming later" (turned on per the audit).
- `view-cube\mockups\view-cube-01-rotate-lock.png`: still the reference for the cube and fan; the drag-to-orbit and Ortho / Persp framing details are in `view-sync-0N`.

## Frames still to draw (2026-12-02)

Drawn 2026-12-02 as proposals (owner to confirm; guesses in `DESIGN.md` §15): `extrude`, `selection`, `timeline`, `project-files`. Approved 2026-12-03 (not built): `sketch-tools` (Polygon, Ellipse, Spline, Offset, Trim, Mirror), `svg-wider`, and `motion` (playback, joints, pose and keys). Drawn and approved 2026-12-03 (not built): `mesh-mode` (Mesh Mode, mesh vertex / edge / face selection, simple mesh tools; built after the plugin refactor). Still to draw before their code is touched: `errors`, `settings`, `shortcuts`, `command-search`, then every unbuilt feature (Part-mode screens, Assembly, Construct, Use selected face, Add plane, fillet, chamfer, hole, combine, 3MF export, node / edge / face editing, imported meshes). Order and rules: `AGENTS.md` §2 and §3. Every old desktop frame is refreshed in place when a decision touches it; phone frames only where a current decision needs them.
