# Mode drop-down (desktop, 1280 × 720)

Replaces the two-way **Sketch / Part** toggle at the top of the left rail, and the three-way **Sketch / Part / Mesh** switch drawn in `mesh-mode-01`, with one **Mode** drop-down: **Sketch**, **Part**, **Mesh**. Drawn 2026-12-04 after the owner lifted the design-only hold. Status: **proposed, built in the same change** (owner OK needed before landing).

| Frame | Shows |
| --- | --- |
| `mockups/mode-dropdown-01-closed-part.png` | Part mode: small "Mode" label above a drop-down button that reads "Part". |
| `mockups/mode-dropdown-02-open-mesh-soon.png` | Menu open: Sketch (Alt+1), Part ✓ (Alt+2), Mesh disabled with a "Coming soon" tag and a tooltip that says why. |
| `mockups/mode-dropdown-03-sketch-keyboard.png` | Sketch mode, keyboard use: focus ring, highlight on Part, Mesh skipped. |

Render: `python mode_dropdown_v2.py`, then `python ../../mockup-kit/render_v2.py --size 1280x720 --scale 1 mode-dropdown-0*.html` (PNGs are git-ignored).

## Guesses (open questions until the owner confirms; also in `design/DESIGN.md` §15)

1. **Shortcuts Alt+1 / Alt+2 / Alt+3** for Sketch / Part / Mesh. Plain 1 / 2 / 3 stay free for Vertex / Edge / Face in Mesh Mode (`mesh-mode-02`); Ctrl+1..3 are browser tab keys. On some Linux browsers Alt+1..3 also switch tabs; the app takes the key while it has focus.
2. **Small "Mode" label** above the button (owner idea 2026-12-03), uppercase 9.5 px, dim.
3. **Mesh is listed but disabled** with a "Coming soon" tag and the tooltip "Mesh mode: coming soon (needs mesh selection first)". Alt+3 does nothing while Mesh is not built. Mesh stays "not built" in the frame registry.
4. **Opening:** click, Enter, Space, Alt+Down or Down on the button. **In the menu:** Up / Down move the highlight and skip disabled items, Home / End jump, Enter or Space picks, Esc or a click outside closes and returns focus to the button. Standard listbox-style menu (`role="menu"` with `menuitemradio`).
5. **Switching behaves exactly like the old toggle** (same handlers: open tools end, Apply / Discard where needed; Sketch with no sketch opens the New sketch menu).
6. The menu opens to the right of the rail edge over the canvas, 214 px wide, and does not move the rail tools.
