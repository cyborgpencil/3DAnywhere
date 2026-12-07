# Mode drop-down (desktop, 1280 × 720)

Data-driven **Mode** drop-down at the top of the left rail (`MODE_REGISTRY`, Chunk 0). Only built/enabled modes appear in the live menu (no `"Coming soon"` entries live; updated 2026-12-07). Status: **built** (`01`–`03`), **not built** (`04`, target all-modes view).

| Frame | Shows |
| --- | --- |
| `mockups/mode-dropdown-01-closed-part.png` | Part mode: small "Mode" label above a drop-down button that reads "Part". |
| `mockups/mode-dropdown-02-open-built-modes.png` | Menu open: built modes only (`Sketch` `Alt+1`, `Part ✓` `Alt+2`), zero "Coming soon" entries. |
| `mockups/mode-dropdown-03-sketch-keyboard.png` | Sketch mode, keyboard use: focus ring, highlight on `Part` (Up / Down cycle enabled modes). |
| `mockups/mode-dropdown-04-all-modes.png` | Target state once all thin-slice modes register and enable: `Sketch` (`Alt+1`) through `Motion` (`Alt+7`), one lazy `@vite` chunk per mode. |

Render: `python mode_dropdown_v2.py`, then `python ../../mockup-kit/render_v2.py --size 1280x720 --scale 1 mode-dropdown-0*.html` (PNGs are git-ignored).

## Guesses (RESOLVED 2026-12-04, updated 2026-12-07 for Chunk 0 under the owner's self-approve rule; also in `design/DESIGN.md` §15)

1. **Shortcuts Alt+1..Alt+7** map dynamically in `MODE_REGISTRY` order (`Sketch Alt+1`, `Part Alt+2`, and `Alt+3..Alt+7` for `Mesh`, `SVG`, `Scan`, `CAM`, `Motion` as each mode enables). Plain `1 / 2 / 3` stay free for Vertex / Edge / Face in Mesh Mode (`mesh-mode-02`). Unbuilt modes are hidden from the live dropdown and their `Alt+N` keys stay unbound until built (no `"Coming soon"` placeholders live).
2. **Small "Mode" label** above the button (owner idea 2026-12-03), uppercase 9.5 px, dim.
3. **One registry, one lazy chunk per mode:** every mode declares its own `ModeManifest` (id, label, shortcut, `ownObjectTypes`, `ghostableObjectTypes`, left-rail actions, command/key contributions, panel/session slots) in `app/src/modes/` and loads its runtime lazily via Vite dynamic `import()`.
4. **Opening:** click, Enter, Space, Alt+Down or Down on the button. **In the menu:** Up / Down move the highlight across enabled items, Home / End jump, Enter or Space picks, Esc or a click outside closes and returns focus to the button. Standard listbox-style menu (`role="menu"` with `menuitemradio`).
5. **Switching behaves like the legacy toggle plus per-mode state preservation:** open tools cancel/close cleanly, outliner auto-hide / ghost tags adapt using `ownObjectTypes` / `ghostableObjectTypes`, and active tool/panel UI state saves under `workspace.modeStates[modeId]` (backward-compatible schema 4).
6. The menu opens to the right of the rail edge over the canvas, 214 px wide, and does not move the rail tools.
