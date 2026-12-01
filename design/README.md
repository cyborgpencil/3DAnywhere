# Design folders and the frame registry: 3DAnywhere on the inner screen and the desktop

**Main UI v2 (2026-11-29; every frame re-rendered 2026-11-30 with the owner's control mapping):** side rails only, no top bar. Rules and design decisions: `DESIGN.md` (single source for design decisions and open questions in its §15).

- **One folder per feature area** under `design\`. A `mockups\` folder holds its frames (PNGs, git-ignored) and the committed sources that make them:
  | Folder | Frames | Source |
  |---|---|---|
  | `main-ui\mockups\` | `main-ui-inner-v2*.png` (2) | hand-written HTML `main-ui-inner-v2.html`, `main-ui-inner-v2-outliner.html` (the shared v2 shell and its CSS) |
  | `sketch\mockups\` | `sketch-N-<step>-vN.png` (16) | `sketch_v2.py` → `sketch-N-*.html` (reuses the shell CSS) |
  | `desktop\mockups\` | `desk-01-sketch-main.png` (1) | `desktop_v2.py` → `desk-01-sketch-main.html` (reuses the shell CSS) |
  | `view-cube\mockups\` | `view-cube-01-rotate-lock.png` (1) | `view_cube_v2.py` → `view-cube-01-rotate-lock.html` (reuses the shell CSS; part and cube projected with the same camera) |
  | `mockup-kit\` | — | `render_v2.py`: headless Chrome + Pillow. Inner screen: 868 × 964 CSS px at 2.6x, cropped to 2256 × 2504. Desktop: `--size 1280x720 --scale 1`. |
- Inner-screen frames are one full app screen at the native size of the **inner screen**, **2256 × 2504 px** (unfolded and held upright like a book, fold top to bottom). The desktop frame is **1280 × 720 CSS px** (the `desktop-mouse` test size), following `DESIGN.md` §4 Desktop UI/UX rules.
- `-v1` / `-v2` in a sketch frame name is the frame's revision inside the v2 set, not the old layout.
- **Look:** graphite `#1b1e21`, turquoise `#2ec4c6` (major accent), orange `#ff8a3d` (minor accent). The shared look and layout rules every screen follows are the UI consistency checklist in `DESIGN.md` §4.
- **How to re-render** (Python 3, Google Chrome or Chromium, Pillow): `python sketch\mockups\sketch_v2.py`, `python desktop\mockups\desktop_v2.py` and `python view-cube\mockups\view_cube_v2.py`, then `python mockup-kit\render_v2.py <page>.html …` (add `--size 1280x720 --scale 1` for the desktop page). PNGs are written next to the HTML and replace the old ones in place (no copies).
- **One frame per screen state.** When a frame changes, re-render it in place; when a frame is retired, delete its source and remove its row here. Retired frames are not listed (history is in `CHANGELOG.md`). A frame change triggers the docs-and-tests sweep in `DEV-WORKFLOW.md`.

## Frame registry

Every frame, what it shows, its build status (**built** / **partial** / **not built** / **proposed**: owner request drawn, not yet decided) and the code that owns it. Briefs and PRs cite frames by file name; the PR review compares the build side by side with each cited frame (`DEV-WORKFLOW.md`).

| Frame | What it shows | Status | Owner (code) / gap |
|---|---|---|---|
| `main-ui\mockups\main-ui-inner-v2.png` | Part mode: Sketch / Part switch, Part rail (Extrude … Pattern, Features at the foot), right rail (Select … Show, Undo, Redo, Settings), SIZE / STR sliders, pull tabs, the Extrude dialog (no title; Depth, Direction with flip, Result), the view cube at the bottom right with its fan, bottom tabs with Files and the project name, and the one-line hint pill "Bracket · Part 1 · Extrude". | partial | shell: `LeftRail`, `RightRail`, `StatusPill`, `BottomTabs`, `128 px` SVG (`72 px` edge) `ViewCubeCluster` + `ViewCubeFan`, `ExtrudePanel`, `AxisTriad`; gap: 3D solid look (shading/material) |
| `main-ui\mockups\main-ui-inner-v2-outliner.png` | The same screen with Features active and the Outliner slid out from the right: Origin, Bodies and Sketches folders, groups, eye and lock per row. | built | `OutlinerPanel` |
| `view-cube\mockups\view-cube-01-rotate-lock.png` | View cube redesign (owner-approved 2026-11-30), phone inner screen, Part mode: the cube turns with the camera and the canvas shows the same view (oblique); FRONT tapped = view locked + Ortho (face lit, lock badge) while a thumb drag on the cube still rotates; fan = Ortho / Persp toggle, 90° CCW, 90° CW, Fit, Look at… (Iso, Zoom and Home removed); pill "Bracket · Front locked · Ortho"; numbered design notes (not UI). Supersedes the cube and fan region of `main-ui-inner-v2`, `desk-01-sketch-main` and the sketch frames. | partial | `ViewCubeCluster`, `ViewCubeSvg`, `ViewCubeFan`, `StatusPill`, `fit.ts`; built: fan (`Ortho \| Persp`, `90° CCW`, `90° CW`, `Fit`, `Look at…` + `Looking at <target>` hint), camera-synced `128 px` SVG cube (`72 px` edge, `13 px` bold labels), `iso-se` default 3D view (`FRONT`/`RIGHT`/`TOP`), full-scene `Fit` for solids + sketches, and per-tab face lock in `Ortho` (guesses in `DESIGN.md` §15); gap: 3D solid look (shading / material). The older frames still draw the previous cube and fan in that region (follow-up: redraw them in place) |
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
| `desktop\mockups\desk-01-sketch-main.png` | Desktop, 1280 × 720: the same rails at desktop density (labels at least 11 px), Rectangle dialog, a hover tooltip on a disabled control ("Measure: coming later"), the empty-canvas right-click menu (Undo Ctrl+Z, Redo Ctrl+Y, Fit all, Leave tool Esc), the crosshair while drawing, the cube and fan at the bottom right and the bottom tabs. | built | `LeftRail`, `RightRail`, `DesktopTooltip`, `CanvasContextMenu`, `ViewCubeCluster` |
