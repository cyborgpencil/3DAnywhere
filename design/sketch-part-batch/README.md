# Sketch and Part workflow batch (2026-12-07 — APPROVED)

Approved design for the 12 Sketch/Part workflow items and the UI items of the 17-item fix list (including full Schema 5 rewrite for `B3`), shipped in batches `B1`–`B5`.

## Frames

### Desktop (`1280 × 720`, `render_v2.py --size 1280x720 --scale 1`)

| Frame | Covers | Status |
| --- | --- | --- |
| `spb-01-sketch-idle-and-new-sketch.png` | Items 6 & 7: Sketch mode keeps current 3D camera (no Top snap), `New sketch` entry at top of Sketch rail, re-enter sketch via double-click, right-click `Edit sketch`, or Outliner | built (`B1`) |
| `spb-02-plane-picker-and-view-plane.png` | Items 2, 3 & 8 (`REWRITE SCOPE`): transparent 3D plane picker (XY/XZ/YZ), selected solid face option, and camera-facing translucent `View plane` centered on origin; auto-switch to Sketch on pick | not built (`B3`) |
| `spb-03-sketch-visibility-and-outliner.png` | Item 4 + Fix-list #2 (Fix C): sketches stay visible on mode switch until used by an operation (only consumed sketch group hides); Outliner eye on every object & folder, hidden parent overrides children, slashed eye, right-click Show/Hide, Show all | not built (`B2`) |
| `spb-04-part-all-sketches-and-boolean.png` | Items 5 & 8: Part Extrude with no sketch selected runs across all visible/available sketches; edges or closed profiles selectable; full boolean modifiers (`New`, `Join`, `Cut`, `Intersect`) | not built (`B3`/`B4`) |
| `spb-05-split-defaults-and-panel-autohide.png` | Items 1 & 12: `Part > Split` defaults to an axis, selected face, or closed sketch; tool panels autohide after Apply and return to `Select` | partial (`B1` panel autohide; `B4` Split defaults) |
| `spb-06-move-widget-plane-unlock-origin.png` | Items 9 & 10 (`REWRITE SCOPE`): standard CAD 3D Move widget (X/Y/Z arrows, plane squares, rotation rings) + `Unlock plane (Z)` button on sketches to move off original Z; visually distinct fixed world origin `(0,0,0)` and stationary X (red) / Y (green) axes | not built (`B3`) |
| `spb-07-locked-view-grid-and-settings.png` | Item 11: background grid shown only while view is locked (`Top locked · Ortho`), hidden by default, toggled via `Show locked-view grid` in `Settings` | built (`B1`) |
| `spb-08-ui-bugfixes-layout-and-anchors.png` | Fix-list #4 (`C42` context menu clears `SIZE`/`STR`), #5 (`C46` Snap menu anchored to right-rail `Snap`), #6 (`C43` focus ring clears `mm` suffix), #7 (Features/Pattern panels clear `SelectionBar` at `1280×720`), #16 (`C47` non-blocking Part empty state). Cross-references `design/errors/mockups/err-01..05` (Fix-list #14). | built (`B1`) |

### Inner screen (`752 × 835 CSS px at 3x`, fold crease at `x = 376`, `>= 44 px` touch targets, `render_v2.py --size 752x835 --scale 3`)

| Frame | Covers | Status |
| --- | --- | --- |
| `spb-inner-01-plane-picker-and-new-sketch.png` | Items 2, 3, 6, 7 on inner screen (`New sketch` `>= 44 px` at top of Sketch rail, crease-safe plane picker & `View plane`, 3D view preserved on Sketch entry) | partial (`B1` New sketch + 3D view preserved; `B3` 3D plane picker) |
| `spb-inner-02-move-gizmo-and-unlock.png` | Items 9, 10, 11 on inner screen (Move gizmo on sketch + `Unlock plane (Z)` `>= 44 px` in left half, fixed world origin/axes, locked-view grid note) | partial (`B1` locked-view grid; `B3` Move gizmo & unlock) |
| `spb-inner-03-outliner-and-long-press-fix.png` | Fix-list #1 (touch-and-hold `"Profile 1 · closed"` opens custom `>= 44 px` menu clear of `STR` without text highlight or Chrome Touch to Search), Fix-list #2 (Outliner eye/slashed-eye/parent-override on right half), Fix-list #4/#5 | partial (`B1` long-press text-select fix + #4/#5; `B2` Fix C Outliner) |

## Backlog (not mocked)

- **Fix-list #3 — Safe-area / camera-cutout on inner screen:** stays **BACKLOG** per owner priority; listed here for tracking and intentionally omitted from mockups.

## Open questions & official CAD help references

All `"like other CAD apps"` behaviours are restated as testable rules and recorded as `DECIDED-DEFAULT` (`Q-SP1`–`Q-SP12`) in `design/DESIGN.md` §15, citing Autodesk Fusion Help (*Create Sketch*, *Move/Copy*, *Extrude*, *Combine*, *Split Body*) and Onshape Help (*Split*, *Boolean*).

## How to render

```powershell
$env:PATH = 'C:\Program Files\Google\Chrome\Application;' + $env:PATH
python design\sketch-part-batch\mockups\sketch_part_batch_v2.py
python design\mockup-kit\render_v2.py --size 1280x720 --scale 1 design\sketch-part-batch\mockups\spb-0*.html
python design\mockup-kit\render_v2.py --size 752x835 --scale 3 design\sketch-part-batch\mockups\spb-inner-*.html
```
