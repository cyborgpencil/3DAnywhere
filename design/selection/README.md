# design\selection

Phase 1 model and sketch selection (face, edge, body, vertex, box, circle, lasso, paint, and Sketch select linked). Frames: `selection\mockups\` (approved).

- **Right-rail `Select` & press-and-hold pop-up (`selection-03`):** active when no drawing tool or feature panel is open (`Select` highlighted on the right rail). Pressing and holding the `Select` rail icon (450 ms, <= 8 px drift; or right-clicking it on desktop) opens the Select tool pop-up with **Click**, **Box**, **Circle**, **Lasso** (distinct freeform loop icon), and **Paint** (Blender-style brush over items to add/subtract them; `Click`/`Box`/`Circle`/`Lasso` map right slider to `SNAP` orange, while `Paint` maps to `RAD` turquoise `8–96 px`, default `24 px`). A short tap activates `Select` keeping the **last-used select tool**.
- **Modifiers (Blender-style):** on desktop, `Shift` adds to selection and `Ctrl` (or `Cmd`) subtracts; on touch, the Select pop-up provides a **Replace | Add | Subtract** modifier toggle alongside the `Multi` toggle on the Part Select bar.
- **Sketch select linked (`selection-05`):** in Sketch mode, a double-click (desktop) or double-tap (inner screen) on a sketch edge selects all connected edges — the entire connected chain or closed loop (via shared endpoints and `coincident` constraints), leaving disconnected islands untouched.
- **Part-mode Select bar (`selection-01`):** **Auto** (vertex, edge and face together), **Body** (default), **Vertex** `1`, **Edge** `2`, **Face** `3`, and **X-ray** (`Multi` joins it on touch).
- **Hover:** lights the topmost element under the pointer (vertex, then edge, then face, then body, with eye-on ghosts too) and a small label names it (`Extrude 1 · top face`); a finger held on the canvas does the same on touch and lifting picks it. `Select other…` in the canvas menu (right-click or long-press) lists everything under the pointer. See `design\DESIGN.md` §§12, 15.
- **Box select (`selection-02`):** drag left-to-right to select items fully inside; right-to-left to select items the box crosses.
- Selection highlight is turquoise, matching `design\DESIGN.md` §3.

Desktop frames (`1280 × 720`, approved under the owner's self-approve rule): `selection\mockups\` (`selection-01-face-filter-hover`, `selection-02-window-box`, `selection-03-select-tool-popup`, `selection-04-paint-select`, `selection-05-sketch-select-linked`); sources in `selection_v2.py`. Guesses are listed in `design\DESIGN.md` §15.
