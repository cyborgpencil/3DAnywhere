# Right-Rail `mm / in` Toggle & Real-Time Panel Units

One-tap `mm / in` unit toggle directly on the right rail (`RightRail`), synchronized with `Settings › Units` (`ProjectDocument.units`) and updating every open panel, field, table, and canvas readout in real time with zero reload and no lost edits.

## Frames

| Frame | Description | Status |
| --- | --- | --- |
| `unit-toggle-01-desktop-mm.png` | Desktop (`1280 × 720`): Right rail `mm \| in` pill (`mm` active) below `Show`, Parametric Enclosure form & Cut List (`mm (in)`), Snap `5 mm`, Measure readout in `mm`, and bottom status bar cursor coordinates in `mm`. | draft |
| `unit-toggle-02-desktop-in.png` | Desktop (`1280 × 720`): Same screen immediately after clicking `mm \| in` (`in` active) — Parametric Enclosure live-updated to `Width W (in) = 27.559`, `Actual sheet t (in) = 0.719`, Cut List primary `in (mm)`, Snap `0.197 in`, Measure readout in `in`, and bottom status bar coordinates in `in` with zero reload and open panels preserved. | draft |
| `unit-toggle-03-inner-in.png` | Inner screen (`752 × 835` at 3x): Crease-safe split around `x = 376 px` showing the `>= 44 × 44 px` right-rail `mm \| in` pill (`in` active) in the right half and open Parametric Enclosure / Snap panel updated to inches in the left half. | draft |

## Decided Guesses & Open Questions (2026-12-12)

- **UT1 — Right-rail placement (RESOLVED guess):** A compact two-segment `mm | in` pill button (`data-testid="rail-units-toggle"`) sits on `.rail--right` directly below `Show` (above the spacer, `Undo`/`Redo`, and `Settings`), showing the active unit in turquoise and staying synced to the same `ProjectDocument.units` store state as `Settings › Units`.
- **UT2 — Canonical mm storage & rounding (RESOLVED guess):** All document geometry, sketch entities, snap grid sizes, and parametric object values remain stored canonically in millimetres so toggling `mm <-> in` never introduces cumulative rounding drift. Display inputs convert cleanly (`0.01` / 2 decimals for `mm`, `0.001` / 3 decimals for `in`) and convert any in-progress uncommitted field edits in place.
- **UT3 — Non-dismissing toggle (RESOLVED guess):** Clicking `rail-units-toggle` is ignored by `useOutsideClickClose` so open popups, menus, and slide-out panels (`SnapMenu`, `SettingsMenu`, `ParamAddonPanel`, `MeasureCard`, `ToolPopup`, `MovePanel`, `OutlinerPanel`) stay open while their values convert live.
- **UT4 — Persistence (RESOLVED guess):** Unit selection persists with the project document and autosave (`ProjectDocument.units`) identically to `Settings › Units`.
