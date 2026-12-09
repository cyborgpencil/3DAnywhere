# design/command-search

**Command search** (2 desktop frames at 1280 × 720, drawn 2026-12-06; design approved under the project agent's self-approve rule). Frames live in `design/command-search/mockups/`; source `mockups/command_search_v2.py` (reuses `design/mockup-kit/desktop_kit.py` and `sketch_tools_kit.py`). PNGs are git-ignored; rebuild with:

```powershell
python design/command-search/mockups/command_search_v2.py
python design/mockup-kit/render_v2.py --size 1280x720 --scale 1 design/command-search/mockups/cmd-0*.html
```

Replaces and removes the older superseded `feature-audit-02-command-search` frame and covers recent commands plus disabled-command presentation with reasons. Rules and RESOLVED guesses (`SC3` to `SC5`): `design/DESIGN.md` §14 and §15.

## Frames

| Frame                            | Shows                                                                                                                                                                                                                                                                                       | Status                                                                                |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `cmd-01-search`                  | Command search palette (`/` or `Ctrl+K` or `Settings › Command search`): query input, pinned `RECENT` commands (`Extrude`, `Export .3da`, `Fit all`), matching `COMMANDS` list with shortcut badges, and keyboard hint (`↑ ↓ move · Enter runs · Esc closes`).                              | built (`CommandSearch.tsx`, `sketchAux.ts`, registered in `frame-check`)              |
| `cmd-02-search-results-disabled` | Command search showing enabled vs context-disabled and coming-soon commands with inline reasons (`Boolean: Needs 2 solid bodies`, `Fillet: Select an edge in Part mode`, `Split body: Select a body in Part mode`, `Mesh mode: Coming soon`); disabled rows cannot run on `Enter` or click. | built (`CommandSearch.tsx`, `sketchControllerWiring.ts`, registered in `frame-check`) |
| `cmd-03-inner-screen`            | Inner-screen (`752 × 835` at `3x`) crease-safe Command search palette docked right of the `x = 376` fold with `>= 44 px` touch rows and inline disabled reasons (`missed_inner_v2.py`).                                                                                                     | approved, frame check pending                                                         |

## Resolved guesses (SC3 to SC5)

All RESOLVED 2026-12-06 by the project agent under the self-approve rule; also recorded in `design/DESIGN.md` §15:

- **SC3 (Recent commands):** When the query is empty, Command search pins up to 3 recently executed commands under `RECENT` (session-only in memory, never saved in `.3da`).
- **SC4 (Disabled commands with reasons):** Context-disabled and coming-soon commands remain searchable with their shortcut badge and muted reason (`Needs 2 solid bodies`, `Select an edge in Part mode`, `Coming soon`); `Enter` or clicking a disabled row leaves the palette open without running it.
- **SC5 (Empty state):** A query with no matches renders `"No matching commands"` inside the palette while keeping focus on the input.
