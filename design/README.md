# Design folders and frame lists: 3DAnywhere on the inner screen and the desktop

**Main UI v2 (2026-11-29, re-rendered 2026-11-30):** side rails only, no top bar. Briefs: `main-ui\main-ui-brief.md` and `sketch\sketch-brief.md`. Rules: `DESIGN.md`.

- **One folder per feature area** under `design\`. A `mockups\` folder holds its frames (PNGs) and the sources that make them:
  | Folder | Frames | Source |
  |---|---|---|
  | `main-ui\mockups\` | `main-ui-inner-v2*.png` (2) | hand-written HTML `main-ui-inner-v2.html`, `main-ui-inner-v2-outliner.html` (the shared v2 shell) |
  | `sketch\mockups\` | `sketch-N-<step>-vN.png` (16) | `sketch_v2.py` → `sketch-N-*.html` (reuses `main-ui\mockups\main-ui-inner-v2.html`) |
  | `desktop\mockups\` | `desk-NN-*.png` (1) | `desktop.py` → `desktop.html` |
  | `mockup-kit\` | — | `render_v2.py` (v2 renderer: headless Chrome at 2.6x, 868 × 964 CSS px, cropped to 2256 × 2504 with Pillow); `base.py`, `common.py`, `chrome.py`, `render.py` (used by the desktop frame only) |
- Inner-screen frames are one full app screen at the exact native size of the **inner screen**, **2256 × 2504 px** (unfolded and held upright like a book, fold top to bottom). Desktop frames are **2560 × 1600 px** (100% scaling).
- **Look:** graphite `#1b1e21`, turquoise `#2ec4c6` (major accent), orange `#ff8a3d` (minor accent).
- **How to re-render** (Python 3, Google Chrome or Chromium, Pillow): `python sketch\mockups\sketch_v2.py`, then `python mockup-kit\render_v2.py <page>.html …` for each page; PNGs are written next to the HTML. Desktop: `python desktop\mockups\desktop.py`, then `python mockup-kit\render.py desktop.html` (Playwright). Design PNG frames stay out of git; the sources and docs are committed.
- **Render only what the current decision needs.** Frames that stop matching `DESIGN.md` go in an outdated list here until the owner says "go".

## Outdated frames

- `desktop\mockups\desk-01-sketch-main.png` still shows the v1 top rail and tool bar (the desktop conversion is set aside until it is re-decided).

## main-ui\mockups\ — the v2 shell

| File | What it shows |
|---|---|
| `main-ui-inner-v2.png` | Part mode: Sketch / Part toggle on the left rail, side rails with icon + label buttons, inner-edge sliders, Feature list pull tab, the feature dialog (no title), the view cube at the bottom right with its fan of view tools, bottom tabs, and the hint pill at the top. |
| `main-ui-inner-v2-outliner.png` | The same screen with the Outliner slid out from the right: Origin, Bodies and Sketches folders, groups, eye and lock per row. |

## sketch\mockups\ — sketching, constraints, dimensions and open-sketch Extrude

| # | File | What it shows |
|---|---|---|
| 1 | `sketch-1-draw-snap-loupe-v1.png` | Drawing a line: loupe above the finger, offset crosshair, snap ring; the hint says "Snap: On X axis · lift to place". |
| 2 | `sketch-2-auto-constraints-v1.png` | Auto constraints after drawing (H, V, ⊥ glyphs); a tapped glyph is named in the hint ("Horizontal · auto · hold for options"). |
| 3 | `sketch-3-close-open-sketch-v1.png` | Closing an open sketch by snapping onto its first point. |
| 4 | `sketch-4-extrude-open-sketch-v2.png` | Extrude on an open sketch: Thickness 0.00 mm, Result Surface ("0 mm makes a surface · type a thickness for a solid"). |
| 5 | `sketch-5-blocked-move-autofix-v1.png` | Blocked move: the blocking glyph glows orange, the hint explains, and Apply fix / Not now sits above the bottom tabs. |
| 6 | `sketch-6-extrude-open-thicken-v1.png` | The same open sketch with a 2 mm thickness: Result Solid. |
| 7 | `sketch-7-number-pad-math-v1.png` | The app number pad with the + − × ÷ row; `20+5` shows 25.00; Next jumps to Height. |
| 8 | `sketch-8-dimension-stays-on-v1.png` | Dimension stays on after ✓; the label went to its default spot; glyphs dimmed and not tappable. |
| 9 | `sketch-9-over-constraint-v1.png` | Over-constrained dimension: the conflict in orange, the hint names the size that already sets it, ✓ greyed, ✗ Cancel. |
| 10 | `sketch-10-empty-tap-pill-v1.png` | After the last point, an empty tap shrinks the dialog to a pill; the tool stays on. |
| 11 | `sketch-11-show-constraints-off-v1.png` | Show constraints off: glyphs hidden (they always show in Constrain). |
| 12 | `sketch-12-circle-arc-v1.png` | Circle and 3-point arc; auto tangent when an arc starts on a line end. |
| 13 | `sketch-13-dimension-label-styles-v1.png` | Dimension label styles: locked, unlocked, reference, live. |
| 14 | `sketch-14-close-gap-drag-v1.png` | Close gap by dragging an open end: green node snap, "lift to merge". |
| 15 | `sketch-15-sketch-in-3d-view-v1.png` | Sketch 1 in the 3D view, still editable on its plane. |
| 16 | `sketch-16-new-sketch-on-face-v1.png` | New sketch on a selected body face. |

## desktop\mockups\ — desktop layout (2560 × 1600)

| # | File | What it shows |
|---|---|---|
| 01 | `desk-01-sketch-main.png` | The v1 desktop conversion: slim top rail, a horizontal tool bar, the view cube at the top right and a finished sketch on a 5 mm grid. Outdated (see above). |

## Superseded v1 frames (replaced 2026-11-30)

The v1 frames and their generators were removed from the repo on 2026-11-30 and replaced by the consolidated v2 set above (the owner keeps the old files outside the repo):

| v1 frames | Now covered by |
|---|---|
| `sketch-01` … `sketch-22` (node, line, rectangle, circle, arc flow) | `sketch-1`, `sketch-7`, `sketch-10`, `sketch-12`, `sketch-13` |
| `dim-01` … `dim-11` (dimensions, over-constraint, reference) | `sketch-8`, `sketch-9`, `sketch-13` |
| `gap-01` … `gap-10` (closing an open shape) | `sketch-3`, `sketch-14` |
| `vc-01` (view cube and top rail) | the cube and fan in `main-ui-inner-v2` |
| `3dv-01` … `3dv-06` (3D view, mode menu, Outliner, Constrain, sketch planes) | `main-ui-inner-v2-outliner`, `sketch-2`, `sketch-15`, `sketch-16` |
