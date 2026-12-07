# design/shortcuts

**Keyboard shortcuts** (1 desktop frame at 1280 × 720, drawn 2026-12-06; design approved under the project agent's self-approve rule). Frames live in `design/shortcuts/mockups/`; source `mockups/shortcuts_v2.py` (reuses `design/mockup-kit/desktop_kit.py` and `sketch_tools_kit.py`). PNGs are git-ignored; rebuild with:

```powershell
python design/shortcuts/mockups/shortcuts_v2.py
python design/mockup-kit/render_v2.py --size 1280x720 --scale 1 design/shortcuts/mockups/short-01-help.html
```

Replaces and removes the older superseded `desktop-extras-01-shortcut-help` frame with the full §14 shortcut map and the 2026-12-06 resolved tool keys (`S`, `T`, `Alt+M`, `Shift+P`, `B`, `X`, `Shift+F`, `Shift+C`). Key remapping is out of Phase 1 scope, so `short-02-conflict-note` is skipped (`SC1`). Rules and RESOLVED guesses (`SC1`, `SC2`): `design/DESIGN.md` §14 and §15.

## Frames

| Frame           | Shows                                                                                                                                                                                                                                                                                                                                                              | Status                                                                             |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- |
| `short-01-help` | Keyboard shortcuts overlay (`?`, `Shift+/`, or `F1` opens; `Esc` closes): General & Edit, Sketch & Project (`S` Spline, `T` Trim, `Shift+P` Project), Part & Mesh (`E`, `B`, `X`, `Shift+F`, `Shift+C`, `S` New sketch on face, `Alt+M` Mesh Merge), View & Select (`P / Num 5`, `Num 1/3/7`, `= / -`, `F / Home`, `1/2/3`, `Tab`, `Alt+1/2/3`), and While moving. | partial (`ShortcutHelp.tsx` built; grouped columns and planned-key badges aligned) |

## Resolved guesses (SC1, SC2)

All RESOLVED 2026-12-06 by the project agent under the self-approve rule; also recorded in `design/DESIGN.md` §15:

- **SC1 (No key remapping):** Phase 1 uses the single non-remappable `DEFAULT_KEYMAP`, so a conflict-resolution frame (`short-02-conflict-note`) is skipped; manifest checks prevent collisions at build time.
- **SC2 (Help display of planned keys):** `short-01-help` groups built §14 bindings alongside resolved planned keys (`S` Spline in Sketch, `T` Trim, `Alt+M` Merge in Mesh) tagged `when built`; runtime keys are bound only once each tool ships.
