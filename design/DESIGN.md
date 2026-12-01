# DESIGN.md - 3DAnywhere design and UX/UI

Last updated: 2026-11-30

**Main UI v2 (2026-11-29):** the inner-screen layout is now **side rails only, with no top bar** (inspired by Nomad Sculpt rails and Onshape's feature list, feature dialog and bottom tabs). It replaces the v1 top rail and M1 Thumb Rails layout in §§2, 4 and 8. Briefs: `main-ui\main-ui-brief.md` and `sketch\sketch-brief.md`. Coding resumed on 2026-11-30 (the owner's go): the app's sketch mode uses the v2 side rails. A slim top rail (view tools, mode menu, Outliner, dimensions toggle) stays in the app until the view-cube fan and Part screens are designed _(open question in §15)_.

This file holds design and UX/UI only: screen, layout, look, tools, interactions, snapping, dimensions, frame conventions, planned Phase 1 screens (projects, timeline, selection, errors, settings, shortcuts), desktop conversion and desktop UI/UX rules (§4) and open design questions. Project info, status, folders and working rules are in `..\AGENTS.md`. Code, storage and format plans are in `..\ARCHITECTURE.md`.

## 1. What is designed

- **In:** Sketch mode on a plane. Add nodes, lines, rectangles, circles and arcs, type exact sizes, add dimensions and constraints, and finish with a sketch that has closed profiles, ready for Extrude.
- **Also drawn:** the 3D view around the open sketch, the mode switch, the Outliner, the Constrain tool and new sketch planes (§8, frames `sketch-15`, `sketch-16` and `main-ui-inner-v2-outliner`).
- **Extrude:** offered on the rail inside Sketch mode, on closed and open sketches (§8 Open sketches and features; frames `sketch-4`, `sketch-6`).
- **Planned for Phase 1, written in §§10–14, no frames yet:** project files and launch, the full timeline, Model selection, errors and diagnostics, system back, settings, shortcuts, command search and stylus behavior. Each needs a design folder and frames before any code (see `..\AGENTS.md`). Folder names _guessed:_ `project-files`, `timeline`, `selection`, `errors`.
- **Desktop:** one app for mobile and desktop that adapts by screen size. Inner-screen navigation and tools convert automatically to desktop equivalents (2026-11-28). The conversion rules are in §4. One desktop frame so far: `design\desktop\mockups\desk-01-sketch-main.png` (the main sketch view with the tool bar, at 2560 × 1600).
- **Out:** everything else, including the cover screen, other devices, cloud accounts and sync.

## 2. Target screen: the inner screen

- **The inner screen:** unfolded and **held upright like a book**. Unfolded phone: 143.2 mm wide × 158.4 mm tall.
- **Native:** **2256 px wide × 2504 px tall** (the 2504 px long side runs top to bottom), 8.0", QXGA+: a foldable inner screen, 2256 × 2504.
- **Layout size:** 752 × 835 dp, at 3x density (835 dp × 3 = 2505, trimmed to 2504).
- **Fold:** vertical, top to bottom down the middle at **x = 376 dp** (1128 px). Keep key controls and popups off the crease; canvas geometry may cross it.
- **Reach (v2, 2026-11-29):** there is **no top bar**. All tools live in the **two side rails**, under the thumbs. One **hint pill** at the top center of the canvas shows status and names the button being pressed (§4).
- Mockups show the app full screen, with no system bars _(guess: immersive mode while drawing)_.
- **Desktop** is the same app, adapting by screen size (2026-11-28). The first desktop target is **2560 × 1600** at **100% scaling**, so the CSS viewport is **2560 × 1600** (2026-11-28). Conversion rules are in §4.

## 3. Look

- **Graphite, dark theme.** Mostly graphite panels and canvas.
- **Turquoise = major accent:** the active tool, primary buttons, nodes, selection, the Apply highlight ring, the sketch preview and Extrude.
- **Orange = minor accent:** secondary highlights, dimension values and labels, locked-size badges, warnings.
- **Green = snapping** (rings, guides and "Snap · …" badges). **✓ Apply is green and ✗ Cancel is red.**
- Applied geometry is light grey-white so it reads apart from the turquoise preview.

## 4. Layout

### Main UI v2: side rails only (inner screen, 2026-11-29)

- **Replaces the M1 Thumb Rails layout with its top rail** (decided 2026-11-29; frames `main-ui\mockups\main-ui-inner-v2*.png`). No top bar for now; all tools live in the two side rails.
- **Mode switch:** a **Sketch / Part** toggle at the top of the left rail. The rail tools swap to match the mode.
- **Rail buttons:** every rail button shows its **icon and label together**. No pop-up opened from a rail button repeats the tool name as a heading.
- **Sketch-mode left rail** (confirmed 2026-11-29): Line · Arc · Circle · Rectangle · Dimension · Constrain · Construct · **Show constraints** toggle.
- **Right rail:** **Undo** and **Redo** sit low on the right rail, in thumb reach.
- **Size / strength slider:** vertical, on the inner edge of each rail.
- **Feature list:** a slide-out panel from the **left**, opened by a rail button (a pull tab on the inner edge of the left rail), closed by default. It lists the steps that built the current part (Onshape style).
- **Outliner:** a slide-out panel from the **right**, mirroring the Feature list (details in §8 Outliner).
- **Bottom tabs:** a thin strip along the bottom edge for open parts and sketches, plus files. They stay for quick part switching; the Outliner is the full tree.
- **Feature dialog:** a floating card near the active rail with typed values and its own ✓ / ✗. That pair is the only confirm / cancel; there is **no floating Apply / Cancel**. There is **no title** at the top of the dialog (for example no "Extrude" heading); field row labels (Depth, Direction, Result) stay.
- **Hint pill (tooltips):** one shared pill at the **top center** of the canvas names whatever button is being pressed, including the small view-cube fan buttons. _Guess:_ when nothing is pressed it shows the status (part, mode, tool). On the desktop, normal hover tooltips _(guess)_.
- **View cube:** at the **bottom right**, just left of the right rail (test placement). The view tools are a small **fan of quick buttons** next to the cube (§8).
- **Number pad:** the **app's own number pad** (not the phone keyboard), lower right, right of the crease, clear of the right rail (2026-11-27, confirmed 2026-11-28). Keys and math: §5 Typed sizes.
- **Canvas:** the camera faces the sketch plane while drawing. A 5 mm grid, with red and green axes at the origin.
- **Look:** unchanged (§3): graphite dark theme, turquoise major accent, orange minor accent.

### Desktop conversion (same app, different placement)

- **To re-decide after main UI v2 (2026-11-29):** the rules below were written for the v1 top rail and tool bar. The top-rail and tool-bar parts are on hold until the inner-screen v2 is settled; the open questions stay in §15.
- **Step 1 uses the inner-screen thumb-rails layout on every screen size**, with the mouse fully working (2026-11-28). The desktop conversion below is deferred to a later desktop step, and its open questions stay in §15.
- **One app** for the inner screen and the desktop, adapting by screen size (2026-11-28). Every tool and command stays the same; only placement and input change. Inner-screen navigation and tools convert automatically to the desktop equivalents below.
- **Desktop target:** **2560 × 1600** at **100% scaling**, so the CSS viewport is **2560 × 1600** (2026-11-28).
- **Breakpoint** _(guess)_: the desktop layout is used when the CSS viewport is **1200 px wide or more**. Narrower than that, the inner-screen thumb-rails layout is used (the inner screen is 752 CSS px wide). Resizing a window across the breakpoint switches the layout immediately; the document and the active tool stay the same. Open question in §15.
- **Top rail:** the same controls (breadcrumb, Outliner, constraint-icons toggle, view tools, view status, mode menu). On the desktop there is more width, so the breadcrumb can stay visible. Clicks target the individual control (the phone's "whole strip is tappable" rule is not needed). _Guess:_ command search also sits in the top rail on the desktop (and still opens from `/` or Ctrl+K, and from More). Open question in §15.
- **Thumb rails → tool bar** _(guess)_: the left and right rails become a **horizontal tool bar** directly under the top rail, with the same groups and the same tools, now with labels and shortcut badges:
  - Draw: Line, Rect, Circle, Node, Arc, Spline, Dimension, Constrain
  - Construct
  - Finish sketch, Snap, Undo, Redo, More
  - **Extrude** (large, turquoise) when a closed profile exists
    Open question in §15.
- **Tool popups and the Snap menu** _(guess)_: dock as a **side panel on the right** of the canvas (about 280–320 CSS px). The contents, order and rules stay the same (✓ Apply / ✗ Cancel at the top, then size, location, options; only ✓ Apply finishes the action; a click on empty space shrinks the panel to a pill). The panel can still be dragged, collapsed, undocked or re-docked. Open question in §15.
- **Number pad:** the app's number pad is a phone control. On the desktop, canvas and panel fields are typed with the **hardware keyboard** _(guess)_. Open question in §15.
- **View cube:** the cube stays on the canvas (face / edge / corner snaps and drag-to-orbit). The view tools (↺ / ↻, Home, Fit all, Zoom + / −, Pan, Persp / Ortho, Look at) live on the **top rail** (decided 2026-11-29), not a vertical rail and not a cluster beside the cube. _Guess of cube place:_ **top-right of the canvas**, just below the tool bar, out of the way of the drawing.
- **Outliner and other dockable panels** _(guess)_: on the desktop they dock to the **left** of the canvas (the Outliner already docks to the left half on the inner screen) and can still be undocked and moved. Open question in §15.
- **Touch and pen → mouse, wheel and keys:**
  - With a tool on, **left-click and drag** (or click to place) does what a finger or the stylus does when drawing.
  - With no tool on, **left-click a node to select it, then drag it**; left-click on empty space does not orbit.
  - **Middle-drag orbits, the wheel zooms, Shift+middle-drag pans** (already decided, §14).
  - **Esc** is the desktop equivalent of the Android back gesture. _Guess of the order:_ (1) close an open popup, menu or panel; (2) if a tool is active, leave it (with Apply / Discard when there is unapplied work); (3) Esc does **not** quit the app. Closing the tab or window still asks if there is unsaved work. Open question in §15.
  - **Hover previews** (snap and highlight) work with the **mouse** the way they work with stylus hover _(guess)_. Open question in §15.
  - **No loupe** when dragging a node on the desktop _(guess)_; snap badges and guides are enough. Open question in §15.
  - Shortcuts follow the starter map in §14 (L, R, C, A, N, D, E, Ctrl+Z, Ctrl+Y, and so on). There are no two-finger or three-finger tap gestures for now (2026-11-28); undo and redo on the desktop use the tool bar buttons or the keyboard.
- **Input reminder** _(guess)_: the top-rail chips on the desktop show the mouse shortcuts (MMB orbit, wheel zoom, Shift+MMB pan) instead of the finger and stylus chips. Open question in §15.
- **One desktop frame so far:** `design\desktop\mockups\desk-01-sketch-main.png` — the main sketch view with the tool bar, at 2560 × 1600. More desktop frames can follow later.

### Desktop UI/UX rules (every change, 2026-11-30)

- **Every change gets a desktop pass** (the owner, 2026-11-30). A tool, dialog or fix is not done until it also works the way a desktop app normally works: mouse, wheel, hover, right-click, keyboard and a resizable window. This applies now, while the inner-screen layout runs on every screen size, and later to the desktop layout above. Proof: `desktop-mouse` Playwright tests and desktop screenshots (`TESTING.md` §4).
- **Same app, desktop habits.** Desktop behavior is added on top of the inner-screen behavior, never instead of it: every command stays reachable by click, and touch and pen behavior does not change. Device differences live in the input profiles (`ARCHITECTURE.md` §7), not inside tools.
- **Hover:** every clickable control has a hover state, and canvas items under the pointer (nodes, segments, glyphs, dimension labels, profiles) highlight the same way they do under stylus hover. Snap previews follow the mouse. The pointer shape tells what a click does: crosshair while a drawing tool is on, a move / grab pointer over a draggable node or popup grip, the normal arrow elsewhere (decided 2026-11-30).
- **Tooltips:** every icon or rail button shows a tooltip on hover and on keyboard focus with the command name and its shortcut, for example `Line (L)`; disabled controls say why ("Spline: coming later"). About **400 ms** delay (decided 2026-11-30), one at a time, it stays while the pointer is over it, and Esc hides it. On the inner screen the hint pill (§4) still does this job.
- **Right-click** (decided 2026-11-30):
  - The browser's own menu never opens on the canvas.
  - Right-click on a canvas item opens the same menu as a hold on the phone (already true for glyphs: Delete, Swap).
  - Right-click on empty canvas opens a small context menu: **Undo, Redo, Fit all, Leave tool** (Leave tool only when a tool is on). Esc or a click outside closes it.
  - _Guess:_ Shift+F10 and the Menu key open the same menu for the selected item.
- **Keyboard:**
  - The §14 shortcut map is the only map. Every key in it must work; a key that does nothing yet is not bound (no swallowed keys, so Ctrl+S never blocks the browser for no effect).
  - Shortcuts are off while typing in a text field, except Esc. Shortcut letters are shown in tooltips and, later, in command search.
  - Inside a tool or feature dialog: **Enter = ✓ Apply** (when allowed), **Esc** follows the order in §4 above, **Delete / Backspace** delete the selection, **Ctrl+Z / Ctrl+Y** step back and forward (§14 Undo and redo).
  - **Esc during a mouse drag cancels the drag and puts the geometry back** (decided 2026-11-30).
- **Dialogs and focus:**
  - Opening a feature dialog or prompt moves keyboard focus into it (the first field, or the safe button in a prompt). Tab and Shift+Tab move through fields and buttons in visual order. Closing it returns focus to the canvas or the control that opened it.
  - Confirm prompts (Apply / Discard, Leave app, auto-fix) keep focus inside until answered (WAI-ARIA modal dialog pattern).
  - Every focusable control shows a visible focus ring (2 px turquoise, as on the rail buttons). A panel or popup never covers the focused control.
- **Typed values:** a click on a size field puts the cursor in it so the hardware keyboard types straight away (digits, `.`, `−`, math, Backspace, Tab = Next, Enter = Done). Whether the app number pad also shows on the desktop is still open (§15).
- **Mouse and wheel navigation follows Blender** (decided 2026-11-30): wheel zooms at the pointer, middle-drag orbits, Shift+middle-drag pans, and left-drag on empty space never orbits (§4 above, §14). Blender is the reference for future navigation choices. _Later option:_ Blender-style numpad / keyboard view keys (front, side, top, persp / ortho toggle). A trackpad pinch (Ctrl+wheel in Chrome) zooms the same way. The view cube and the view tools are the button-only way to orbit, so no mouse gesture is required.
- **Size and density:**
  - Pointer targets are at least **24 × 24 CSS px** (WCAG 2.5.8); rail and toolbar buttons are about 32 px or more on the desktop.
  - Text in labels and tooltips is at least **11 CSS px** on the desktop (decided 2026-11-30).
  - **Auto-adjusting layout and scale** (decided 2026-11-30, priority P1): 3DAnywhere is one all-in-one web app that adjusts its layout and scale to the screen resolution by itself. On a large desktop window the rails, dialogs, text and the model are scaled up so nothing is tiny at 2560 × 1600; on the inner screen nothing changes. The scale is chosen in `ui\src\shell` from the window size (the only place allowed to read it, `ARCHITECTURE.md` §7) _(guess of the method)_.
- **Window resizing:** any window size from **1024 × 640 CSS px** up works (decided 2026-11-30). A resize keeps the document, the active tool, open dialogs and the camera target. Panels, popups and the view cube stay inside the window (the view cube already does).
- **Accessibility:** every control has an accessible name and state (`aria-pressed` toggles, `role="menu"` menus with arrow keys); colour is never the only signal; reduced motion is respected (§14 Accessibility baseline).
- **Sources (checked 2026-11-30):** Onshape mouse and context menus https://cad.onshape.com/help/Content/View/view_navigation_and_the_view_cube.htm and https://cad.onshape.com/help/Content/Home/context_menus.htm ; Fusion shortcuts, marking menu and mouse presets https://www.autodesk.com/products/fusion-360/blog/fusion-360-modeling-commands-shortcuts/ , https://help.autodesk.com/cloudhelp/ENU/Fusion-GetStarted/files/GS-BASIC-OPERATIONS.htm and https://www.autodesk.com/products/fusion-360/blog/quick-tip-pan-zoom-orbit-preferences/ ; FreeCAD navigation styles https://github.com/FreeCAD/FreeCAD-documentation/blob/main/wiki/Mouse_navigation.md ; Shapr3D shortcuts and presets https://support.shapr3d.com/hc/en-us/articles/7873906073884-Keyboard-shortcuts-gestures-and-hotkeys and https://support.shapr3d.com/hc/en-us/articles/7873881091356-Navigation-Presets ; Fluent tooltip https://fluent2.microsoft.design/components/web/react/core/tooltip/usage/ ; Windows keyboard accelerators and context menus https://learn.microsoft.com/en-us/windows/apps/develop/input/keyboard-accelerators and https://learn.microsoft.com/en-us/windows/apps/develop/ui/controls/menus-and-context-menus ; WCAG 2.2 target size, hover content, focus https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum , https://www.w3.org/WAI/WCAG22/Understanding/content-on-hover-or-focus , https://www.w3.org/WAI/WCAG22/Understanding/focus-visible , https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum ; WAI-ARIA modal dialog https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/ ; Blender 3D view navigation https://docs.blender.org/manual/en/latest/editors/3dview/navigate/navigation.html

## 5. Rules for every sketch tool

- **Nodes: one style everywhere.** Standalone nodes, line and shape end nodes, corners and the arc's middle node all look the same: a turquoise dot with a soft halo. Labels such as "Start node" are turquoise pills.
- **Placing a node:** tap, or drag and release.
- **One finger draws when a tool is active.** With no tool on (2026-11-27): **tap a node to select it, then drag it**; one finger on empty space or on an unselected node orbits. The stylus draws; **hover previews** (snap and highlight under the pen) and **palm rejection** are on (2026-11-28). There is **no side-button action** and pressure is ignored (2026-11-28). Two fingers pan and zoom. A keyboard or mouse plugged into the phone also works (shortcuts and command search: §14).
- **Typed sizes:** every size can be typed **on the canvas** (fields next to the shape, e.g. X/Y, W/H, L/angle, Ø) **and in the popup**. Both show the same value.
  - A typed value locks (orange with a lock icon) and becomes a locked dimension (see §7). That includes a node's typed X/Y, which lock as dimensions from the origin.
  - Tapping a canvas field opens the **app's number pad** at the lower right (2026-11-28). Its bottom row is `.`, `0` and a wide **Done**; a **Next** key jumps to the next field. Fields accept simple math such as `20+5` (confirmed 2026-11-29): a **+ − × ÷** row sits above the digits, the caption shows the result, and **±** toggles the sign (frame `sketch-7-number-pad-math-v1`).
- **Tool popup (feature dialog in v2):** a floating card near the active rail (§4, 2026-11-29; v1 placed it at the lower left). No tool-name heading; its own ✓ / ✗ is the only confirm / cancel pair.
  - It changes with the active tool.
  - **✓ Apply (green)** and **✗ Cancel (red)** sit at the top, followed by size, then location (X/Y), then tool options.
  - **Only ✓ Apply finishes the current action.** No action finishes on its own: not after one segment, not when a shape closes.
  - **Tapping empty space never shrinks the dialog mid-drag or before the last point is placed** (confirmed 2026-11-29). Nothing is applied.
  - After the last point is placed, tapping empty space shrinks the dialog to a pill (`×` / `✓` / expand); the tool stays active, and tapping the pill reopens the dialog _(decided, frame `sketch-10-empty-tap-pill-v1`)_.
  - The popup can be dragged by its ⋮⋮ grip, collapsed, or docked.
- **The tool stays active after ✓ Apply.** Apply finishes the current action only; the tool does not turn off, so you can draw the next shape right away. One finger keeps drawing until you leave the tool.
- **Leaving a tool** (2026-11-27):
  - tap its highlighted rail button again, or pick another tool, or press **Esc** on a keyboard.
  - If you leave with unapplied work, an **Apply / Discard** prompt appears.
  - Not used to leave a tool: tapping empty space (it only shrinks the popup), two-finger taps, edge swipes.
- **Closed profiles** get a light fill and a "Profile N · closed" tag. Open shapes (an arc) are tagged "open path".
- **Extrude in Sketch mode** finishes the sketch for you, with no separate Finish Sketch step. It is next-step only.
- **Features never require a fully constrained sketch** (2026-11-29). They work on open, closed and under-constrained sketches (§8 Open sketches and features).

## 6. Snapping (rule)

- **On by default**, shown in green while you draw.
- **Snap** button on the left rail (lower group) opens the **Snap menu** in the lower-left panel area, left of the crease.
- The menu has a **master On/Off switch** and a **checklist of snap types**, each toggled on its own:
  | Snap type                       | Default |
  | ------------------------------- | ------- |
  | Grid (size field, **5 mm**)     | on      |
  | Node / Endpoint                 | on      |
  | Midpoint                        | on      |
  | Center                          | on      |
  | Intersection                    | on      |
  | On curve (nearest)              | off     |
  | Perpendicular                   | off     |
  | Tangent                         | off     |
  | Horizontal / Vertical alignment | off     |
- **Snapping on touch (2026-11-29), all together:** drag with a **loupe** above the finger and snap on lift; an **offset crosshair** sits above the finger; a **snap ring** grows near snap points; **Stylus hover** also snaps ("hover over a point to snap").
- **A green dot on the Snap button means snapping is on.** While dragging, the target gets a green ring and a badge such as "Snap · grid 5 mm" or "Snap · first node".

## 7. Dimensions (rule)

- **Types:** line segment length · rectangle width and height · circle **diameter** (diameter only) · arc **radius + sweep angle** · **node-to-node** and **node-to-line** distance (measured square to the line).
- **Auto-locked:** any size typed while drawing becomes a **locked (driving) dimension** on Apply. Sizes that were only snapped or dragged get no dimension until you add one. This includes:
  - **Node X/Y:** a node's typed X and Y lock as dimensions from the origin.
  - **Closing segment:** when a Line loop closes, the closing segment's length is locked too, not left computed.
  - All of them unlock the same easy way: one tap on the label's lock.
- **Label styles:**
  - **Locked:** solid orange border and value, with a **lock button** on the label.
  - **Unlocked:** dashed grey border, white value, open-lock button. **One tap on the lock toggles** locked/unlocked.
  - **Reference:** grey, italic, in parentheses, e.g. `(60.00)`, no lock. Shows the size, never drives it.
  - **Live / picking:** dashed turquoise while you place it.
- **Manual:** tap **Dimension** on the rail → tap the geometry (one pick: line, circle, arc; two picks: node + node or node + line) → drag or tap to place the label → type the value in the popup (canvas label and popup stay in sync) → **✓ Apply**.
- **After ✓ Apply** (confirmed 2026-11-29): the Dimension tool stays active for the next pick. If you don't place the label, it goes to a default label spot.
- **Dimension popup:** ✓ / ✗, then **Value** and **Precision**, then **Picks** (Pick 1, Pick 2), then **Type: Driving (locked) / Reference**. Circles always measure the diameter; arcs add **Show: Radius + angle / Radius / Angle**.
- **Over-constraint** (confirmed 2026-11-29): the conflict is **highlighted** (the new label and the size that already sets it turn orange) and the **hint pill explains** which size already sets it. There is no automatic swap and no automatic offer to make either one a reference dimension. **✗ Cancel** drops the new dimension. _Guess (§15):_ **✓ Apply is greyed out** until the conflict is resolved (change the value, or unlock the other size). Frame `sketch-9-over-constraint-v1`.
- **Defaults:** **mm**, precision **0.01**. **Inches are a display setting** (2026-11-28). Values are typed and shown in the current display unit; storage is always millimetres. Angles stay in degrees _(guess)_. In inches, default precision is **0.001 in** _(guess)_.
- **Edit later:** tap any dimension value; the popup opens on its number field with the app number pad. Typing a locked size moves the geometry.

## 8. Tools

| Tool          | Popup: size                     | Popup: location    | Options (default first)                         |
| ------------- | ------------------------------- | ------------------ | ----------------------------------------------- |
| **Node**      | none                            | X, Y               | Type: Sketch node / Construction                |
| **Line**      | Length, Angle (current segment) | Start X, Start Y   | Type: **Sketch line** / Construction (kept)     |
| **Rectangle** | Width, Height                   | Start X, Start Y   | Type: **2-point corner** / Center               |
| **Circle**    | Diameter                        | Center X, Center Y | Type: **Center + diameter** / 2-point / 3-point |
| **Arc**       | Radius, Sweep                   | Start X, Start Y   | Type: **3-point** / Center / Tangent            |
| **Dimension** | Value, Precision                | Pick 1, Pick 2     | Type: **Driving (locked)** / Reference          |

- **Node:** one standalone point. Its typed X/Y lock as dimensions from the origin. It can be a snap target later, e.g. a circle center snaps onto it.
- **Line (one tool, it chains):** tap the first node, then each next node; every tap adds a segment that starts at the last node. Live L and angle fields follow the current segment, and you can type either. **Tapping the first node closes the loop** and locks the closing segment's length; the tool stays on. ✓ Apply finishes the current line: it keeps the placed segments and drops the live preview, and the Line tool stays active for the next one. There is no separate Polyline tool.
- **Rectangle:** the start node is one corner and the end node is the opposite corner (Center: the first node is the middle).
- **Circle:** the center node, then drag out the rim; type the **diameter (Ø)** on the canvas or in the popup. There is no radius field or R typing for now.
- **Arc:** a start node, an end node, then the middle node is dragged to bend it, with live R and sweep fields.
- **Circle and Arc stay two rail buttons** (2026-11-28). Step 1 builds only the default types, **Circle: Center + diameter** and **Arc: 3-point**; the other types in the table come later.

### Closing an open shape

- **Open shape:** a Line chain whose two end nodes don't meet. Each open end gets a dashed orange ring and an "open end" tag, and the hint says "Shape is open · 2 open ends". **An open sketch can stay open** (2026-11-29): add to it later, or select an end point and snap it to close. There is no fill while it is open, but features still work on it (see Open sketches and features).
- **Option A, drag an open end onto the other one** (2026-11-27):
  - With no tool on, **tap the open end node to select it, then drag it** (one finger on empty space or an unselected node orbits).
  - While a node is dragged, a **loupe** (magnifier) above the finger shows what is under it.
  - Near the other open end it snaps green ("Snap · node · closes"). On release the two nodes merge, the shape fills, and a "Shape closed" toast shows. **No ✓ is needed.**
  - A stretched segment that was **unlocked stays unlocked**; its length just changes (frame: 35.47 → 50.00).
  - A **locked segment does not block the drag:** dragging its node **unlocks that segment** (its label turns unlocked) and the length changes.
- **Option B, add a closing line:** pick **Line**, tap one open end (it snaps green), then the other (green snap). The new closing segment's length is **locked** (orange with the lock), like any closing segment, and the popup is up. **✓ Apply** closes and fills the shape; **Line stays on**, and the toast says "tap Line again to leave".

### View cube and view tools _(decided 2026-11-27; placement updated for main UI v2 on 2026-11-29; frame `main-ui-inner-v2`)_

- **No top rail (v2, 2026-11-29):** the v1 top rail (breadcrumb, status, mode badge, input chips) is removed. Status shows in the hint pill (§4).
- **The view cube does most of the navigation on the phone.** Tap a face, edge or corner to snap to that view (face → that view, edge → 45° view, corner → iso view). Named-view snaps (cube face/edge/corner, satellite face buttons, Look at, Home, Fit all, roll, Finish-to-iso, and New sketch look-at) animate over **200 ms ease-out**, matching the earlier app (decided 2026-11-29, replacing 280 ms ease-in-out). With the system setting **reduce motion** on (`prefers-reduced-motion: reduce`), snaps are instant (decided 2026-11-29). Orbit, pan, or zoom during a snap cancels it and takes over. Zoom +/−, Persp / Ortho, and cube or empty-space drag stay instantaneous. Drag the cube to orbit; a press becomes an orbit drag after **4 px** of travel (decided 2026-11-29, replacing 6 px), otherwise it is a tap. **View tools** (roll, Home, Fit all, Zoom, Pan, Persp / Ortho, Look at) are a **small fan of quick buttons next to the cube** (v2, 2026-11-29; replaces the top-rail placement).
- **All of these options stay:** **↺ / ↻ roll 90°**, **Home**, **Fit all**, **Zoom + / −**, **Pan**, **Persp / Ortho** toggle (always works; perspective from a sketch-normal view enters 3D view), **Look at** (view normal to the sketch). They sit in the **fan beside the cube** (v2, 2026-11-29); the hint pill names each fan button while it is pressed.
- **Place (v2, 2026-11-29, test placement):** **bottom right**, just left of the right rail. (v1: on the right, just below the top zone.)
- **Earlier-app parity (decided 2026-11-29, all six confirmed by the owner):**
  - **Satellite face buttons:** six buttons (Top, Bottom, Front, Back, Left, Right) on a compact ring around the cube, so faces hidden on the back of the cube are still one tap away. They are visually secondary to the cube, and each is a 44 px touch target.
  - **Movable cube card:** a 44 px drag handle moves the whole cube card. The position is saved on the device (browser storage, never in project files) and is kept inside the window on load, after a resize or fold, and when a saved spot is stale. Dragging the handle never orbits; dragging the cube never moves the card.
  - **Axis-tinted edges:** cube edges are tinted by the world axis they run along: X red, Y green, Z blue (Z up).
  - **Snaps:** 200 ms ease-out, instant with reduce motion, 4 px drag threshold (see above).

### 3D view, modes and planes _(decided, 2026-11-27; frames `sketch-15-sketch-in-3d-view-v1`, `sketch-16-new-sketch-on-face-v1`)_

- **Rotating while sketching** (orbit, or a cube face/edge/corner that leaves the sketch's normal view) switches the view to **3D view**. The sketch stays open and editable in 3D and stays on its plane.
- **Sketch planes:** you can **add a new plane**, or **use a selected face or plane** as the sketch plane.
- **Mode switch (v2, 2026-11-29):** a **Sketch / Part** toggle at the top of the left rail; the rail tools swap to match. It replaces the v1 top-rail dropdown (Sketch · 3D view · Model · Assembly). _Open question (§15):_ where 3D view and Assembly live now.
- **3D view rail** _(guess)_: when no sketch is open, the right rail holds New sketch · Plane · Axis, then Extrude · Measure · Move. New sketch opens a popup: **Use selected face**, **Add plane** (Offset / At angle / 3 nodes) or a base plane (XY / XZ / YZ).

### Outliner _(decided 2026-11-27; placement updated for main UI v2 on 2026-11-29; frame `main-ui-inner-v2-outliner`)_

- **Slides out from the right** (v2, 2026-11-29), mirroring the Feature list on the left. _Guess:_ it opens from a pull tab on the inner edge of the right rail and starts closed. While it is open, the right slider hides _(guess)_.
- **Holds** the earlier app's **Origin, Bodies and Sketches** folders, plus groups, rename, show/hide, and a new **lock** option (orange when on) (2026-11-29).
- **Tap a row** selects the item in 3D; **long press** opens actions (rename, hide, lock, delete and more) (2026-11-29). The bottom tabs stay for quick part switching.
- **Tools:** show/hide (eye), isolate, lock, rename / delete / duplicate, drag to reorder or regroup, search and filter. In the frames, eye and lock sit on each row, a ⋮⋮ handle drags the row, and Isolate · Rename · Duplicate · Delete are in a row menu _(guess)_.
- _v1 (superseded 2026-11-29):_ the Outliner docked on the left half and could be undocked and moved.
- Each sketch lists its **constraints** under it.
- **Hierarchy:** **Assembly › Component › Body and Sketch**. Components can nest. Each component lists its construction planes and axes. Plain folders are allowed.

### Constraints v1 _(decided, 2026-11-27; frames `sketch-2-auto-constraints-v1`, `sketch-11-show-constraints-off-v1`)_

- **Types:** coincident, horizontal, vertical, parallel, perpendicular, tangent, concentric, equal, midpoint, symmetric, fix.
- **Auto-add while drawing** (confirmed 2026-11-29): **horizontal**, **vertical** and **perpendicular** lines, **coincident** when a node snaps onto another node or curve, and **tangent** for arcs. _Guess (§15):_ a segment within **1°** of an axis gets H or V; otherwise one within 1° of a right angle to the previous segment gets ⊥; an arc that leaves a line end within **2°** of its direction gets tangent. Typed angles are kept as typed (no H/V added).
- **Manual:** select the geometry, then pick the constraint from the rail (**Constrain**); types that don't fit the picks are greyed _(guess)_; then ✓.
- **Glyphs:** each constraint shows as a small glyph next to its geometry (for example H, V, ⊥, ═). Each glyph has a **44 px touch area** even when it looks tiny.
- **Tap a glyph** selects that constraint, and the hint pill names it (for example "Horizontal").
- **Hold a glyph** opens a small pop-up with **trash (Delete)** and a **swap** option (for example Horizontal → Vertical). It can also be deleted from the constraint list under the sketch in the Outliner. _(Proposed 2026-11-29, still under discussion; see §15.)_ Built that way on 2026-11-30: hold about **450 ms** (or right-click) opens Delete and Swap (H ↔ V, parallel ↔ perpendicular); the pop-up sits centred above the glyph _(guess)_; a tap only selects.
- **Removed auto constraints are not re-added** the next time you drag.
- **Closing a gap** (Option A drag-merge) removes any horizontal, vertical, parallel or perpendicular constraint that the merge makes impossible on the moved lines _(guess, §15)_.
- **While Dimension or a drawing tool (Node, Line, Rectangle, Circle, Arc) is active,** glyphs stay visible but are not tappable, so mid-edge picks and a line started on an existing line reach the geometry; tapping a glyph works again when none of those tools is active _(guess, awaiting the owner; §15; drawing tools added 2026-11-30 after a touch tap next to a glyph was lost)_.
- **Show constraints:** a toggle on the sketch-mode rail (confirmed 2026-11-29) hides or shows the glyphs when they crowd the sketch. _Guess (§15):_ it starts **on**, so glyphs show by default; turning it off hides them, except that they always show while the Constrain tool is active.

### Open sketches and features _(decided 2026-11-29)_

- **Draw freely:** _guess:_ tap points to chain lines (drag to make an arc), plus Line, Arc, Circle and Rectangle tools on the left rail.
- **Constraints are added automatically** as you draw and are easy to remove or add (Constraints v1 above).
- **Open sketches are allowed.** You can leave a sketch open, add to it later, or select a point and snap it to close.
- **Features work on any sketch:** open, closed, or not fully constrained.
- **Extrude on an open sketch** makes a surface, and a **thickness** can be entered to thicken it into a **solid** (confirmed 2026-11-29). _Guess (§15):_ it starts at **0 mm** (a surface); entering a thickness makes a solid. Frames `sketch-4-extrude-open-sketch-v2` (0 mm, Result: Surface) and `sketch-6-extrude-open-thicken-v1`. _Guess (§15):_ the thickness is a wall centred on the path, with mitred corners and square ends; a surface (0 mm) cannot Cut.
- **Cutting tool:** dropped for now (2026-11-29). The earlier app's sketch slice/split tool is kept as a reference for later.

### Blocked move and auto-fix _(decided 2026-11-29; frame `sketch-5-blocked-move-autofix-v1`; not built yet)_

- When you drag geometry and a constraint or dimension stops the move, the **blocking constraint is highlighted** (it glows orange, with the geometry it ties down).
- The **hint pill** explains the problem and the fix (for example "Blocked by Horizontal on Line 2. Remove it to move this point up.").
- An **auto-fix prompt** sits at the bottom center, just above the bottom tab strip, asking whether to apply the fix: **Apply fix** / **Not now**. _(v1 render shifts it slightly left of center to clear the view-cube buttons.)_
- _Guess:_ the fix is usually removing the constraint, or swapping it, or turning a dimension into a reference dimension.

## 9. Frame conventions

- **Inner-screen size:** those frames are **2256 × 2504 px** (2256 wide × 2504 tall). Laid out at 752 × 835 dp, rendered at 3x, trimmed to 2504 tall.
- **Desktop size:** desktop frames are **2560 × 1600 px**, laid out and rendered at 1x (100% scaling; 2026-11-28).
- **Only the app screen:** no captions, overview sheets or collages. An inner-screen frame opened full screen on the unfolded phone, or a desktop frame at 2560 × 1600, should look exactly like the app.
- **Names:** `main-ui-inner-vN*.png`, `sketch-N-<step>-vN.png` and `desk-NN-<step>.png`, numbered in flow order, in each feature's `mockups\` folder. The frame lists with captions are in `design\README.md`.
- **Every inner-screen frame follows §2 to §4:** no controls or popups on the crease, no top bar, rails on the side edges (main UI v2, 2026-11-29). The v1 frames were replaced on 2026-11-30 (mapping in `design\README.md`). Desktop frames follow the desktop conversion rules in §4.

## 10. Launch, projects and files (planned, no frames yet)

- **First launch:** an empty canvas, ready to sketch. No tutorial, no sample project (2026-11-28). A one-line hint: "Pick a tool to start" (2026-11-28), shown in the hint pill (v2).
- **Later launches:** open straight into the **last project** (2026-11-28).
- **Projects are local to the device.** No cloud, no account, no sync (2026-11-28). To move a project between the phone and the desktop, **export it and import it** (the phone share sheet, or a download / file picker on the desktop).
- **Autosave:** the app keeps up to **10 automatic snapshots** per project (2026-11-28). _Guess:_ a discreet "Saved" / "Saving" status in the hint pill; snapshots are silent unless recovery is needed.
- **Recovery:** if the app finds unsaved or interrupted work at launch, **ask** before restoring it (2026-11-28): **Restore** or **Discard**. Discard leaves the last good snapshot.
- **Manual export is the backup.** Export a project file (the breadcrumb already uses the `.3da` name) and save or share it. Import the same file on the other device. Browser storage can be evicted, so an exported file is the durable copy.
- **File commands** _(placement guess: the **More** menu, and the files button on the bottom tabs; the v1 breadcrumb is gone)_: New project, Open (import a project file), Rename, Duplicate, Delete (with a confirm), Export, Recent. Settings placement is in §14.
- New project starts an empty canvas. Snapshots already cover the previous project, so nothing is lost; Delete always asks.
- Design folder before code: `design\project-files\` _(guess of the name)_.

## 11. Timeline (planned, no frames yet)

- Phase 1 has a **full timeline**, not a short feature list (2026-11-28): **rollback, reorder, edit, suppress**.
- The timeline is the chronological feature list of the **active component** (Extrude and later features). The Outliner stays the tree of assemblies, components, bodies and sketches: the Outliner picks the component, the timeline shows its features.
- **Edit:** tap a feature to reopen its parameters (and for Extrude, to edit the sketch); ✓ Apply rebuilds.
- **Suppress:** the feature is skipped on rebuild and shown greyed; dependents that fail are marked (§13).
- **Reorder:** drag a feature; the model rebuilds. If a reference breaks, the moved feature or a dependent is marked failed and last-good geometry is kept.
- **Rollback:** a marker, or a tap on a feature, rolls the model back to that point; later features are dimmed and not applied. Moving the marker forward reapplies them.
- **Place (v2, 2026-11-29):** the **Feature list** slide-out on the left (§4), closed by default. _Open question (§15):_ is the full timeline the same panel as the Feature list?
- Design folder before code: `design\timeline\` _(guess of the name)_.

## 12. Model selection (planned, no frames yet)

- In Model mode you can select **faces, edges and bodies**, and you can **box-select** (2026-11-28).
- _Guess:_ a selection-filter control (Face / Edge / Body; more than one can be on) appears in Model (Part) mode, on a rail.
- Tap to select; tap empty space to clear. _Guess:_ a second tap on another item replaces the selection; Shift on a keyboard, or a "multi-select" toggle on the phone, adds to the selection.
- **Box select:** drag a rectangle. _Guess (common CAD convention):_ dragging left to right selects only items fully inside the box; right to left selects items the box crosses.
- Selection is turquoise, matching §3.
- Used for Extrude (a profile or a face), "use selected face" as a sketch plane, and later measures.
- Design folder before code: `design\selection\` _(guess of the name)_.

## 13. Errors, empty states and diagnostics (planned, no frames yet)

- **Empty (first launch):** the empty canvas, grid and rails, ready to sketch. No tutorial overlay, no sample project (2026-11-28). _Guess:_ the one-line hint in §10.
- **Rebuild failed:** keep the last good geometry; mark the failed feature on the timeline (orange); dependents that cannot run are blocked; a banner names the feature and the cause, with **Retry**.
- **Kernel crash or timeout, out of memory, import rejected, file corrupt, storage full:** a banner or popup with the cause, what is still safe, and a recovery action (Retry, Export project, Open a snapshot, Dismiss).
- **Diagnostics** (2026-11-28): a **local log only** (no remote reporting). On an error, a popup shows a **screenshot and the log**, with a way to **share** them (the phone share sheet, or copy / download on the desktop) so they can be sent to the project agent.
- Design folder before code: `design\errors\` _(guess of the name)_.

## 14. System back, settings, shortcuts and stylus (planned)

### Back gesture and the Back button

- The Android back swipe or Back button **asks before leaving the app** (2026-11-28).
- **Order** (2026-11-28): (1) close an open popup, menu or panel; (2) if a tool is active, leave it (with the existing Apply / Discard prompt when there is unapplied work); (3) only then, a confirm prompt before leaving the app. Edge swipes still do not leave a tool by themselves (§5). The side rails get a **small inset** from the screen edges so a rail tap is not a back swipe (2026-11-28). Needs a real-device check.

### Settings

- **Units** (2026-11-28): millimetres are the default; **inches** are a display setting (details in §7).
- _Guess of other settings:_ storage status (used / available, last export); a way to export the diagnostics log; About (app version, an open question in the architecture doc). Snap defaults stay in the Snap menu.
- _Open question:_ do settings live in the **More** menu, or a gear on a rail? _Guess:_ More.

### Undo and redo

- The Undo and Redo buttons sit low on the **right rail** (v2, 2026-11-29; v1 had them on the left lower rail), and in the desktop tool bar (§4).
- Undo and Redo apply to **drawing and document changes only, not to camera or view changes** (orbit, zoom, pan) (2026-11-28).
- While a tool session is open, Undo **steps back inside the session** (for example the last node); when nothing is left to step back, it matches ✗ Cancel. Redo steps forward inside the session (2026-11-28).
- There are **no two-finger or three-finger tap gestures** for undo or redo for now (2026-11-28). Use the rail or tool-bar buttons, or Ctrl+Z and Ctrl+Y (or Ctrl+Shift+Z) on a keyboard.

### Keyboard and command search

- A **keyboard works on the phone and on the desktop** (§5). Phase 1 has a **Fusion / Blender-like shortcut map**, keyboard use on the phone, and a **command search** box (2026-11-28).
- Already decided: **Esc** leaves a tool; for the mouse, middle-drag orbits, wheel zooms, Shift+middle pans.
- **Starter shortcut map** (2026-11-28):

| Key                    | Action                                   |
| ---------------------- | ---------------------------------------- |
| Esc                    | Leave the tool (already decided)         |
| Ctrl+Z                 | Undo                                     |
| Ctrl+Y or Ctrl+Shift+Z | Redo                                     |
| Delete / Backspace     | Delete the selection                     |
| L, R, C, A, N, D       | Line, Rect, Circle, Arc, Node, Dimension |
| E                      | Extrude                                  |
| / or Ctrl+K            | Command search                           |
| Ctrl+S                 | Export a project file                    |

- **Command search:** a box that filters tools and commands by name. It opens from the shortcut above and from More, and it sits in the lower-left popup zone so it stays off the crease (2026-11-28).

### stylus

- Covered in §5: hover previews and palm rejection are on (2026-11-28); **no side-button action** and pressure is ignored (2026-11-28). Otherwise the pen stays simple (tap, drag, hover).

### Update available _(guess)_

- When a new app version is ready, show "Update available". Never reload in the middle of an edit. Accepting the update saves first, then reloads.

### Accessibility baseline _(guess)_

- Targets at least 24 CSS px (prefer 48 dp on the phone). Do not use color alone to mean something (✓ and ✗ already have icons as well as colors). Respect text scaling and reduced motion. Every drag has a tap or a typed alternative (already true for sizes).

## 15. Open questions

- View tools: a small fan of quick buttons next to the view cube (v2, 2026-11-29), replacing the top-rail placement. No fold-away row under the cube.
- **Sketch dimensions in 3D** (decided 2026-11-29): hidden outside sketch editing unless the user turns **Show sketch dimensions** on. That toggle is available both as a control and as a **More** menu option. When shown, dimension leaders stay attached to the geometry they measure (projected through the 3D camera), not frozen in sketch-plane screen space.
- **Step 2 dimension/constraint guesses to confirm:**
  - Canvas scale is 4 CSS px/mm at zoom 1.
  - The 11 constraint types and driving/reference types follow §7–8.
- Settings: in the **More** menu, or a gear on a rail? _(Guess: More.)_
- Confirm unitless STL imports are treated as mm, and that default precision in inches is 0.001 in. (The display unit is per project, decided 2026-11-28.)
- Timeline: is the full timeline the same panel as the v2 Feature list (left slide-out)?
- Box select: is the left-to-right (inside) / right-to-left (crossing) convention OK? How does multi-select work on the phone (a toggle)?
- _Desktop questions below were written for the v1 top rail and tool bar; re-decide them after main UI v2._
- Desktop layout breakpoint: is **1200 CSS px wide or more** the right switch to the desktop layout? What should a narrowed desktop window use below that?
- Desktop tool bar: is a **horizontal bar under the top rail** (with labels and shortcut badges) the right conversion of the left and right thumb rails, or should the tools stay in side palettes?
- Desktop tool popups and the Snap menu: dock as a **right-hand side panel**, still undockable — OK?
- On the desktop, should size fields use the **hardware keyboard only** (no app number pad)?
- Desktop top rail: should **command search** sit in the top rail (as well as `/` or Ctrl+K, and More)?
- Desktop view cube: **top-right of the canvas**, just below the tool bar — OK?
- Desktop Outliner and other dockable panels: dock to the **left** of the canvas — OK?
- Esc as the desktop back gesture: close panels, then leave the tool, but never quit the app — OK?
- Mouse hover previews on the desktop, matching stylus hover — OK? And **no loupe** when dragging a node with the mouse?
- Desktop input chips: show the mouse / wheel shortcuts instead of the finger and stylus chips — OK?
- **Desktop UI/UX decided (the owner, 2026-11-30; rules in §4 Desktop UI/UX rules):**
  - Navigation follows **Blender**: keep middle-drag orbit, Shift+middle pan, wheel zoom. Numpad / keyboard view keys are a later option.
  - Right-click on empty canvas opens a small menu: Undo, Redo, Fit all, Leave tool.
  - Pointer shapes: crosshair while drawing, grab over a draggable node.
  - Tooltips after about 400 ms, with the shortcut shown.
  - Esc during a mouse drag cancels it and restores the geometry.
  - Smallest supported desktop window: 1024 × 640 CSS px. Minimum desktop label text: 11 CSS px.
  - Density: one all-in-one web app that auto-adjusts its layout and scale to the screen resolution (P1).
- **Step 1 sketch UI guesses to confirm:**
  - Orbit: empty one-finger drag on empty space (touch or stylus with no tool), middle-mouse, and view-cube drag all orbit, including from a sketch-normal view (which then switches the mode to 3D view). Confirmed 2026-11-29. Desktop mouse left-drag on empty space still does not orbit.
  - Switching Persp / Ortho always works, including from a sketch-normal view (perspective enters 3D view). Confirmed needed 2026-11-29.
- **Step 3 3D-view guesses to confirm:**
  - Perspective field of view is 50° vertical; canvas scale stays 4 CSS px/mm at zoom 1.
  - The Pan control is a hint, not a tool; Fit all uses the sketch-point AABB; Finish sketch discards an in-progress tool, exits the sketch, and frames default iso.
  - New sketch on XY / XZ / YZ is implemented; Use selected face and Add plane stay disabled in Step 4. Assembly stays disabled. Model mode is live as of Step 4.
  - XZ sketch Y is −Z in world space (`yAxis = n × x`, right-handed). The 2D SVG stays for sketch-normal; Three.js is used off-axis, including solids as of Step 4.

- **Step 4 Extrude / timeline / selection guesses to confirm:**
  - Default distance 10 mm, direction positive along the plane normal; Add or Cut (cut the selected body, or the previous body if none is selected). All closed profiles in the sketch become one feature. Opening Extrude looks at default iso.
  - Timeline strip sits lower-left of the canvas, left of the fold, above the bottom edge (the hint bar stays top-center). _(v2: see the Feature list question above.)_
  - Filters Face / Edge / Body (default Body) show on the no-sketch right rail, with a Multi toggle. Box select is one-pointer drag when no sketch is open (left-to-right inside, right-to-left crossing); orbit stays on the view cube in that state. Highlight is turquoise.
  - Model mode is 3D + selection. Use selected face and Add plane stay disabled. 3MF export and fillet/chamfer/hole/combine wait for later steps.

- **Step 5 Outliner guesses to confirm:**
  - Starts closed; docked width 360 px left of the fold; undock by header drag or Dock; drop on the left half redocks. Floating position is session-only.
  - Row menu is Isolate, Rename, Duplicate, Delete, Move up, and Move down. Duplicate is for component, folder, and sketch only. Delete has no confirmation. Lock blocks rename/delete/reparent/reorder.
  - Isolate hides siblings under the same parent; Show all unhides every node. Tapping a sketch opens it; tapping a component makes it active. Hidden ancestors hide 3D bodies.

- **Step 6 Import / export guesses to confirm:**
- File commands in the More menu, also opened by tapping the project name — OK?
- `.3da` as a zip of `project.json` + optional `imports/`, with the app version stamped, older files migrated in memory, newer files refused — OK?
- Unitless STL treated as mm and 3MF units converted to mm, with no import-units prompt — OK?
- Mesh imports (STL/3MF) as Outliner bodies not on the timeline; STEP through the kernel; STEP export refused for mesh-only projects — OK?
- Share via the system share sheet when available, otherwise download; file picker only (no Web Share Target) — OK?

- **View cube parity guesses to confirm (2026-11-29; written for the v1 top-rail layout, re-check with the v2 bottom-right cube):**
  - The handle sits at the card's top-left, left of the ring; the default card sits just below the top rail with its right edge at x ≈ 670 CSS px (left of the right rail on narrower screens). A long two-line hint can draw over the handle (the hint lets taps through, and the card can be moved) — OK?
  - Satellite labels are short chips (TOP, BOT, FRT, BCK, LFT, RGT), placed on the side each face points to in the cube's iso look: clockwise from straight up Top, Right, Front, Bottom, Left, Back — OK?
  - "Axis-tinted edges" means every cube edge is tinted by the axis it runs along (not only the three edges at one corner) — OK?
  - The card stays below the top rail and right of the left thumb rail (so the handle is never trapped under a rail), and 4 px inside the window edges — OK?
  - The cube itself still shows a fixed iso angle; it does not yet turn with the camera (the earlier app's live sync was not part of this change) — add it next?

- **Step 7 hardening guesses to confirm:**
- Enforcing a 500 KiB gzipped JS (no WASM) CI budget is the right first load bar, with Phase 0 kernel numbers staying as already measured — OK?
- About in the More menu as the place for version and licence pointers (`licenses/NOTICE.md`) — OK?

- **Main UI v2 and sketch guesses to confirm (2026-11-29):**
  - The hint pill shows the current status (part, mode, tool) when idle and switches to the pressed button's name during a press.
  - The Outliner opens from a pull tab on the inner edge of the right rail, matching the Feature list pull tab on the left, and starts closed; the right slider hides while it is open.
  - Draw freely = tap points to chain lines (drag to arc), plus Line, Arc, Circle and Rectangle tools.
  - Constraint editing (under discussion): glyphs on geometry; tap selects and the hint pill names it; hold opens trash + swap; removed auto constraints are not re-added; add by selecting geometry and picking from the rail; a Show constraints toggle.
  - Constraint glyph letters H, V, ⊥; hold pop-up = Delete + swap.
  - Glyph visibility: the Show constraints toggle starts on (glyphs shown by default); turning it off hides them, except that they always show while Constrain is active.
  - Extrude on an open sketch starts at 0 mm (a surface); entering a thickness makes a solid.
  - Glyphs while Dimension or a drawing tool is active: visible but not tappable (guess, awaiting the owner).
  - Blocked move: "tool tip" = the hint pill; "bottom rail" = the bottom tab strip; the auto-fix is usually removing the constraint (or swapping it, or a reference dimension), with Apply and Not now; the blocking glyph glows orange.
  - With the v2 Sketch / Part toggle, where do 3D view and Assembly live?
- **Built 2026-11-30, guesses to confirm:**
  - Over-constrained dimension: ✓ Apply greyed out until the conflict is resolved; ✗ Cancel drops it.
  - Auto constraints: 1° for H / V / ⊥, 2° for arc tangent; typed angles get no H / V.
  - Glyph hold menu: about 450 ms (or right-click), centred above the glyph.
  - Closing a gap removes H / V / parallel / perpendicular constraints the merge makes impossible.
  - Open-sketch thickness: a wall centred on the path, mitred corners, square ends; a 0 mm surface cannot Cut.
- **Main UI v2 shell rebuild step 2 guesses to confirm (2026-11-30):**
  - `SIZE` slider scales node and glyph size (`0.7–1.6×`, default `1.0`) and `STR` slider sets snap radius (`4–32 px`, default `14 px`); both save as device-only preferences and `STR` hides when the Outliner or right menus are open — OK?
  - Bottom-right view cube uses a two-arc 10-button fan (`Look at`, `Home`, `Fit all`, `Zoom in` with 450 ms hold to zoom out, `Zoom out`, `Persp / Ortho`, `Roll left`, `Roll right`, `Pan`, `Iso`) alongside the 6 satellite face chips (`TOP`/`BOT`/`FRT`/`BCK`/`LFT`/`RGT`) and movable drag handle — OK, or drop Zoom out / satellites if cube faces + fan suffice?
  - Open-sketch Extrude adds a `Body` row (`Add | Cut | New`) below the read-only `Result` (`Surface | Solid`) row only when thickened (`> 0 mm`) over an existing body — OK?
  - `NumberPad` sits above the bottom-right view-cube fan left of `STR` (`bottom: clamp(292px, 42vh, 326px)`) so it never covers fan buttons on inner screen or desktop — OK?
  - Rectangle dialog shows only `2-point corner` in the `Type` segmented row until a Center-rectangle mode is added — OK?
- **Main UI v2 shell rebuild step 3 guesses to confirm (2026-11-30):**
  - Desktop auto-scale multiplies shell chrome above `1600 × 960` up to `1.5×` (reaching `1.5×` at `2560 × 1600`) while staying `1×` at `1024 × 640` and `1280 × 720` (`46 px` rail buttons, `>= 11 px` labels) — OK?
  - Keyboard `Tab` / `Arrow` focus shows the same `400 ms` tooltip as mouse hover (including disabled reasons, dismissed by `Esc`), while touch and pen never show hover tooltips — OK?
  - `Ctrl+S` triggers `.3da` export directly (`/` and `Ctrl+K` stay unbound until Command search is built) — OK?
  - Empty-canvas tap after the last point shrinks the v2 tool dialog to a compact pill (`×`, `✓`, and `⤢ <Tool>`) at the dialog's top-left spot — OK?
- **Main UI v2 shell rebuild step 3c guesses to confirm (2026-11-30):**
  - View cube uses an `84 px` cube (`TOP`/`FRT`/`RGT` visible; `Shift+click` reaches opposite faces) and a single-arc 6-button fan (`Look at`, `Home`, `Fit all`, `Zoom in` with hold for zoom out, `Iso`, `Roll` with hold or `Shift+click` CCW), with `P` for Persp/Ortho and `-` for zoom out in the shortcut map — OK?
  - Idle status pill reads `<Project> · <Part or Sketch> · <Tool>` (`Untitled` when unnamed, `Select` when no tool is open), and `Select` stays highlighted on the right rail in Part mode when no other right-rail tool is active — OK?
  - Bottom-left XYZ axis triad is screen-fixed (`X` red, `Y` green, `Z` blue) and non-interactive rather than rotating dynamically with the camera — OK for now?
- **Follow-ups (open, 2026-11-30):**
  - The blocked-move auto-fix prompt (frame `sketch-5`) is not built yet; a blocked drag still just stops.
  - In the off-axis 3D view, constraint glyphs and dimension tags drift away from their geometry while the camera turns (seen before this update; not fixed).
  - Code cleanup: the dimension tool's internal `swapConflictDimId` path is no longer reachable from the UI and should be removed.
