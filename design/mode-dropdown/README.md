# Mode drop-down (desktop, 1280 × 720)

Data-driven **Mode** drop-down at the top of the left rail (`MODE_REGISTRY`). Only enabled modes appear (no `"Coming soon"` entries). Status: **built**.

Live registry order (`app/packages/app/src/modes/registry.ts`), all `enabled: true`: `Sketch` `Alt+1`, `Part` `Alt+2`, `Materials` `Alt+8`, `Mesh` `Alt+3`, `SVG` `Alt+4`, `Scan` `Alt+5`, `CAM` `Alt+6`, `Motion` `Alt+7`. The `materialsMode`, `meshMode`, `svgMode`, `scanMode`, and `motionMode` flags default on. Each mode loads its runtime with a lazy `import()`.

| Frame | Shows |
| --- | --- |
| `mockups/mode-dropdown-01-closed-part.png` | Part mode: small "Mode" label above a drop-down button that reads "Part". |
| `mockups/mode-dropdown-02-open-built-modes.png` | The drawing shows the early two-mode menu (`Sketch` `Alt+1`, `Part ✓` `Alt+2`) and no "Coming soon" rows. The live menu is the eight modes above. |
| `mockups/mode-dropdown-03-sketch-keyboard.png` | Sketch mode, keyboard use: focus ring, highlight on `Part` (Up / Down cycle enabled modes). |
| `mockups/mode-dropdown-04-all-modes.png` | The drawing lists `Sketch` (`Alt+1`) through `Motion` (`Alt+7`). The live menu also includes `Materials` (`Alt+8`) between Part and Mesh. |

Render: `python mode_dropdown_v2.py`, then `python ../../mockup-kit/render_v2.py --size 1280x720 --scale 1 mode-dropdown-0*.html` (PNGs are git-ignored).

## Guesses (RESOLVED 2026-12-04, updated 2026-12-07 for Chunk 0 under the owner's self-approve rule; also in `design/DESIGN.md` §15)

1. **Shortcuts** are the manifest shortcuts above. Plain `1 / 2 / 3` stay free for Vertex / Edge / Face in Mesh Mode (`mesh-mode-02`). A mode with `enabled: false` stays out of the menu and its `Alt+N` key stays unbound. None of the eight modes are disabled by default, and there are no `"Coming soon"` rows.
2. **Small "Mode" label** above the button (owner idea 2026-12-03), uppercase 9.5 px, dim.
3. **One registry, one lazy chunk per mode:** every mode declares its own `ModeManifest` (id, label, shortcut, `ownObjectTypes`, `ghostableObjectTypes`, left-rail actions, command/key contributions, panel/session slots) in `app/packages/app/src/modes/` and loads its runtime lazily via Vite dynamic `import()`.
4. **Opening:** click, Enter, Space, Alt+Down or Down on the button. **In the menu:** Up / Down move the highlight across enabled items, Home / End jump, Enter or Space picks, Esc or a click outside closes and returns focus to the button. Standard listbox-style menu (`role="menu"` with `menuitemradio`).
5. **Switching** cancels or closes open tools, adapts outliner auto-hide and ghost tags from `ownObjectTypes` / `ghostableObjectTypes`, and saves active tool and panel UI state under `workspace.modeStates[modeId]`.
6. The menu opens to the right of the rail edge over the canvas, 214 px wide, and does not move the rail tools.
