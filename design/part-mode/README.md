# design/part-mode

**Part-mode screens** (2 desktop frames at 1280 × 720, drawn 2026-12-06; design approved under the project agent's self-approve rule). Frames live in `design/part-mode/mockups/`; source `mockups/part_mode_v2.py` (reuses `design/mockup-kit/desktop_kit.py` and `sketch_tools_kit.py`). PNGs are git-ignored; rebuild with:

```powershell
python design/part-mode/mockups/part_mode_v2.py
python design/mockup-kit/render_v2.py --size 1280x720 --scale 1 design/part-mode/mockups/part-0*.html
```

Covers selected body with right-click context actions, and multi-body selection summary. The empty-state card (`part-01`) was removed with the `PartEmptyState` popup. Rules and RESOLVED guesses (`PM1` to `PM4`): `design/DESIGN.md` §4, §12 and §15.

## Frames

| Frame | Shows | Status |
| --- | --- | --- |
| `part-02-selected-body-actions` | Single selected body (turquoise), `Select` bar (`Body` default), selection summary chip, live single-body Part tools, and right-click context menu (`Move`, `Duplicate`, `Copy`, `Paste`, `Construct`, `Hide`, `Delete`). | built (`CanvasContextMenu`, `SelectionBar`, `LeftRail` Part mode) |
| `part-03-multi-body-selection` | Two solid bodies selected via `Shift+click` (both turquoise), multi-body selection summary chip (count + combined volume), status pill count, and `Boolean (B)` / `Move (G)` enabled on the rails. | built (`SelectionBar`, `useBooleanSession`, `useMoveSession`; combined-volume chip planned) |

## Resolved guesses (PM1 to PM4)

All RESOLVED 2026-12-06 by the project agent under the self-approve rule; also recorded in `design/DESIGN.md` §15:

- **PM1 (Part empty state):** superseded. The "No bodies yet" card is gone. An empty Part view shows the grid with no popup (`DESIGN.md` `SP2-4`).
- **PM2 (Single-body actions):** `Body` stays the default `Select` bar level; clicking a solid highlights it turquoise, enables single-body Part tools, and right-click opens `Move`, `Duplicate`, `Copy`, `Paste`, `Construct` (disabled on solids), `Hide`, and `Delete`.
- **PM3 (Multi-body selection summary):** Selecting 2+ bodies (`Shift+click`, `Ctrl+click`, or box select) shows the count and combined volume in the selection chip/pill and enables `Boolean (B)` and `Move (G)`.
- **PM4 (Flat Part rail):** Left rail stays flat under `Mode: Part` (`Extrude`, `Revolve`, `Fillet`, `Chamfer`, `Hole`, `Boolean`, `Split` enabled by context; `Shell` and `Pattern` disabled until built).
