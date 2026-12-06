# DESIGN.md - 3DAnywhere design and UX/UI

Last updated: 2026-12-06

**Main UI v2 (2026-11-29; confirmed as the complete shell replacement 2026-11-30):** the inner-screen layout is **side rails only, with no top bar** (inspired by Nomad Sculpt's vertical tool columns on both edges, size/strength sliders by the thumb, and floating quick buttons on the canvas, and Onshape's feature list panel, Sketch/Part mode switch, typed feature dialog, and bottom tabs). It replaces the old top rail and thumb-rail layout completely across §§2, 4, and 8. The frame registry is in `README.md`.

This file holds design and UX/UI only: screen, layout, look, tools, interactions, snapping, dimensions, frame conventions, planned Phase 1 screens (projects, timeline, selection, errors, settings, shortcuts), desktop conversion and desktop UI/UX rules (§4), the UI consistency checklist (§4), and decided items and open design questions (§15). Project info, status, folders and working rules are in `..\AGENTS.md`. Code, storage and format plans are in `..\ARCHITECTURE.md`.

## 1. What is designed

- **In:** Sketch mode on a plane. Add nodes, lines, rectangles, circles and arcs, type exact sizes, add dimensions and constraints, and finish with a sketch that has closed profiles, ready for Extrude.
- **Also drawn:** the 3D view around the open sketch, the `Sketch / Part` mode switch, the Outliner, the Constrain tool and new sketch planes (§8, frames `sketch-15`, `sketch-16` and `main-ui-inner-v2-outliner`).
- **Extrude:** offered in Part mode on the left rail (with open-sketch thickness support; §8 Open sketches and features; frames `main-ui-inner-v2`, `sketch-4`, `sketch-6`).
- **Planned for Phase 1, written in §§10–14:** project files and launch, the full timeline and Model selection have frames (`design/project-files`, `design/timeline`, `design/selection`); errors and diagnostics, system back, settings, shortcuts, command search and stylus behavior have no frames yet. Each needs a design folder and frames before its code (see `..\AGENTS.md`). Folder name _guessed:_ `errors`.
- **Desktop:** one app for mobile and desktop that adapts by screen size. Inner-screen navigation and tools convert automatically to desktop equivalents (2026-11-28). The conversion rules are in §4. The v2 desktop reference frame is `design\desktop\mockups\desk-01-sketch-main.png` (`1280 × 720` CSS px, scaling smoothly up to `2560 × 1600`).
- **Out:** everything else, including the cover screen, other devices, cloud accounts and sync.

## 2. Target screen: the inner screen

- **The inner screen:** unfolded and **held upright like a book**. Unfolded phone: 143.2 mm wide × 158.4 mm tall.
- **Native:** **2256 px wide × 2504 px tall** (the 2504 px long side runs top to bottom), 8.0", QXGA+: a foldable inner screen, 2256 × 2504.
- **Layout size:** 752 × 835 dp, at 3x density (835 dp × 3 = 2505, trimmed to 2504).
- **Fold:** vertical, top to bottom down the middle at **x = 376 dp** (1128 px). Keep key controls and popups off the crease; canvas geometry may cross it.
- **Inner-screen rules (2026-12-05, `design/inner-screen`):** every control, bar, menu and panel sits wholly in one half, at least 8 px from the crease (the read-only status pill stays top centre); on touch and pen every control has a hit area of at least **44 × 44 CSS px** (an invisible extension where the drawn control is smaller); key badges and shortcut text are hidden on touch; a **long-press** (450 ms like the glyph hold, at most 8 px of travel) stands in for right-click and opens the same menu above the finger, inside its half. These rules apply only below 1000 px wide or on a coarse pointer, so the desktop layout does not change.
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

### Main UI v2: side rails only (inner screen, 2026-11-29; complete shell replacement 2026-11-30)

- **Replaces the old top-rail and thumb-rail layout completely** (decided 2026-11-30; frames `main-ui\mockups\main-ui-inner-v2*.png`). No top bar; all tools live in the two side rails.
- **Mode switch:** a **Sketch / Part** toggle at the top of the left rail (replaces the old top-rail dropdown and `Finish sketch` button). The rail tools swap to match the mode.
- **Rail buttons:** every rail button shows its **icon and label together**. No pop-up opened from a rail button repeats the tool name as a heading.
- **Left rail (Sketch mode):** Line · Arc · Circle · Rectangle · Dimension · Constrain · Construct (toggles the selected or next clicked sketch entity to dashed construction geometry) · **Show cons.** toggle · **Project** (picks edges, faces, points or a body of a ghosted body and drops them on the sketch plane, `Shift+P`; see the Project / Copy guesses in §15), and **Features** at the foot.
- **Left rail (Part mode):** **Extrude** (enabled when a closed or open sketch profile exists), **Revolve**, **Fillet**, **Chamfer**, **Hole**, **Split** and **Boolean** (live since 2026-12-04, `design/solid-tools/`), **Shell** and **Pattern** disabled / coming later, and **Features** at the foot.
- **Right rail:** **Select** (stays active in Part mode when no other right-rail tool is active), **Node** and **Spline** (Sketch mode only; Spline disabled / coming later), **Move** (G; live: the one Move tool for solids, sketches, sketch entities and planes) with **Rotate · Scale** (disabled / coming later) and **Measure** (`M`; two sketch-plane clicks in Sketch mode or point-only fallback on imported STL/3MF meshes; exact edge length and face area/perimeter on modelled solids in Part mode), **Snap** (green dot when on), **Show** (opens `Show sketch dimensions` and `Show constraints`), **Undo** and **Redo** low on the right rail in thumb reach, and **Settings** at the foot (project/file commands, `About`, and `Command search`).
- **Size / strength sliders:** vertical capsules on the inner edge of each rail (**SIZE** left in turquoise for node/glyph scale; **STR** right in orange for snap strength, hidden while the Outliner or right-edge menus are open).
- **Feature list:** a slide-out panel from the **left**, opened by the **Features** rail button or the left pull tab, closed by default. It lists the timeline steps for the active part and holds the **Outliner** entry.
- **Outliner:** a slide-out panel from the **right**, opened by the right pull tab or from **Features → Outliner** (details in §8 Outliner).
- **Bottom tabs:** a thin strip along the bottom edge for open parts and sketches, **`+`** to start a new sketch, and **Files · `<Project>`** on the right (opens project and file commands).
- **Feature / tool dialog:** a floating card near the active rail with typed values, segmented controls, and `✗ Cancel` / `✓ OK` at the bottom. That pair is the only confirm / cancel; there is **no floating Apply / Cancel**. There is **no title** at the top of the dialog (for example no "Extrude" or "Rectangle" heading); field row labels (`Depth`, `Direction` with flip button, `Result`, `Width`, `Height`) stay.
- **Hint / status pill:** one shared pill at the **top center** of the canvas. When idle it reads `<Project> · <Part or Sketch> · <Tool>` (tool in turquoise, `Untitled` fallback); during a hover/press it names the control, and also displays transient toasts, conflict warnings, and engine loading status.
- **View cube and fan:** at the **bottom right**, just left of the right rail and above the bottom tabs (`72 px`-edge cube in a `128 px` SVG, half-edge `36 px`, `13 px` bold labels, that turns with the camera — labels FRONT, BACK, LEFT, RIGHT, TOP, BOTTOM on the faces in view; tap a face to lock that view in Ortho; `Shift+click` for opposite faces; and the redesigned fan: `Ortho | Persp` two-segment toggle, `90° CCW`, `90° CW`, `Fit`, and `Look at…`; `view-cube-01-rotate-lock.png`, §8). Screen-fixed bottom-left XYZ **axis triad**.
- **Number pad:** the **app's own number pad** (not the phone keyboard), lower right, right of the crease, clear of the right rail, `STR` slider, and view-cube fan (2026-11-27, confirmed 2026-11-28). On **touch and pen** (inner screen), focusing any numeric field opens the pad immediately. On **desktop** (mouse or keyboard, decided 2026-12-01), the pad stays hidden by default so values are typed directly on the hardware keyboard (`desk-01-sketch-main.png`), and a small `28 × 28 px` keypad button (`Show number pad`, no shortcut) at the right end of the focused field row opens or closes the pad on demand. Keys and math: §5 Typed sizes.
- **Canvas:** the camera faces the sketch plane while drawing. A 5 mm grid, with red and green axes at the origin.
- **Look:** unchanged (§3): graphite dark theme, turquoise major accent, orange minor accent.

### Desktop conversion (same app, v2 layout at desktop density)

- **One app** for the inner screen and the desktop, adapting by screen size (2026-11-28). Every tool and command stays the same; only density, scale, and input bindings adapt.
- **V2 desktop reference:** `design\desktop\mockups\desk-01-sketch-main.png` (`1280 × 720` CSS px, decided 2026-11-30). On larger screens (up to the `2560 × 1600` target at 100% scaling), `--shell-scale` scales shell chrome smoothly up to `1.5×` so rails, dialogs, text, and controls remain comfortable without overlapping.
- **Same two rails, desktop density:** `LeftRail` and `RightRail` stay on the left and right edges at desktop density (`46 px` rail buttons, labels at least `11 px`), with the same `SIZE`/`STR` sliders, `Features` / `Outliner` pull tabs, top-center `StatusPill`, bottom tabs (`Files · <Project>`), and bottom-right camera-synced view cube + fan (`Ortho | Persp`, `90° CCW`, `90° CW`, `Fit`, `Look at…`). No top rail and no horizontal toolbar.
- **Floating dialogs & menus:** tool and Extrude dialogs float near the active left rail; `Snap`, `Show`, and `Settings` open next to the right rail; `Features` slides out on the left and `Outliner` slides out on the right.
- **Typed values:** clicking a numeric field (dialog field, Extrude depth/thickness, canvas field, Snap grid size, or dimension value label) focuses the field with an active text caret and highlight so the hardware keyboard types straight away (digits, `.`, `−`, math such as `20+5`, `Backspace`, `Tab` / `Shift+Tab` = step through dialog controls or `Next` when the on-screen pad is open, `Enter` = commit and apply the dialog when `✓ OK` is enabled or commit only when disabled, `Esc` = cancel field edit). The on-screen number pad stays hidden on desktop; a `28 × 28 px` keypad button at the right end of the focused field row (`Show number pad`, no shortcut) opens and closes the pad on demand and keeps it visible for the rest of that dialog once opened (§15). Touch and pen keep opening the pad immediately.
- **Touch and pen → mouse, wheel and keys:**
  - With a tool on, **left-click and drag** (or click to place) does what a finger or the stylus does when drawing.
  - With no tool on, **left-click a node to select it, then drag it**; left-click on empty space does not orbit.
  - **Middle-drag orbits, the wheel (or Ctrl+wheel trackpad pinch) zooms at the pointer, Shift+middle-drag pans** (Blender-style, decided 2026-11-30; §14).
  - **Esc** closes an open popup, menu, or panel first; then cancels an active drag or leaves the active tool (with Apply / Discard when there is unapplied work); Esc never quits the app.
  - **Hover previews** (snap and highlight) follow the mouse cursor, **no touch loupe** appears on mouse drags, and mouse hover / keyboard focus shows `400 ms` tooltips with shortcuts.
  - Shortcuts follow the starter map in §14 (`L`, `R`, `C`, `A`, `N`, `D`, `E`, `P`, `=` / `+`, `-`, `F` / `Home`, `Ctrl+Z`, `Ctrl+Y`, `Ctrl+S`).

### Desktop UI/UX rules (every change, 2026-11-30)

- **Every change gets a desktop pass** (the owner, 2026-11-30). A tool, dialog or fix is not done until it also works the way a desktop app normally works: mouse, wheel, hover, right-click, keyboard and a resizable window. Proof: `desktop-mouse` Playwright tests and desktop screenshots (`TESTING.md` §4).
- **Same app, desktop habits.** Desktop behavior is added on top of the inner-screen behavior, never instead of it: every command stays reachable by click, and touch and pen behavior does not change. Device differences live in the input profiles (`ARCHITECTURE.md` §7), not inside tools.
- **Hover:** every clickable control has a hover state, and canvas items under the pointer (nodes, segments, glyphs, dimension labels, profiles) highlight the same way they do under stylus hover. Snap previews follow the mouse. The pointer shape tells what a click does: crosshair while a drawing tool is on, a move / grab pointer over a draggable node or popup grip, the normal arrow elsewhere (decided 2026-11-30).
- **Tooltips:** every icon or rail button shows a tooltip on hover and on keyboard focus with the command name and its shortcut, for example `Line (L)`; disabled controls say why ("Spline: coming later"). About **400 ms** delay (decided 2026-11-30), one at a time, it stays while the pointer is over it, and Esc hides it. Tooltips never cover a dialog's own message; desktop prompt action buttons use inline shortcut badges instead of tooltips. On the inner screen the hint pill (§4) still does this job.
- **Right-click** (decided 2026-11-30):
  - The browser's own menu never opens on the canvas.
  - Right-click on a canvas item opens the same menu as a hold on the phone (already true for glyphs: Delete, Swap).
  - Right-click on empty canvas opens a small context menu: **Undo, Redo, Fit all, Leave tool** (Leave tool only when a tool is on), plus **Paste, Toggle grid, Toggle snap**. Right-click on a selection offers **Move, Duplicate, Copy, Paste, Construct, Hide, Delete**. Esc or a click outside closes it.
  - _Guess:_ Shift+F10 and the Menu key open the same menu for the selected item.
- **Keyboard:**
  - The §14 shortcut map is the only map. Every key in it must work; a key that does nothing yet is not bound (no swallowed keys, so unbound shortcuts never block the browser).
  - Desktop view keys: `=` and `+` (any Shift state, no Ctrl/Alt) zoom in around the canvas centre mirroring `-` zoom out; `Ctrl`/`Cmd` + `=`/`-` stay with the browser for page zoom; `F` and `Home` (no modifiers) run Fit all matching the fan's `Fit all (F)` action and tooltip.
  - Shortcuts are off while typing in a text field, except Esc. Shortcut letters are shown in tooltips and, later, in command search.
  - Inside a tool or feature dialog (`ToolPopup`, `ExtrudePanel`): **Enter** in an editing numeric field commits the value and applies the dialog (`✓ OK`) when `OK` is enabled (or commits only when `OK` is disabled), and **Enter** on a focused closed numeric field button applies the dialog too; **Enter** on focused `Cancel`, `OK`, segmented control, flip, constrain, or keypad buttons activates that button natively; multi-step tools (such as `Line`, `Rectangle`, `Circle`, `Arc`, `Node`, `Dimension`) stay active after apply; **Esc** follows the order in §4 above, **Delete / Backspace** delete the selection, **Ctrl+Z / Ctrl+Y** step back and forward (§14 Undo and redo).
  - **Esc during a mouse drag cancels the drag and puts the geometry back** (decided 2026-11-30).
- **Dialogs and focus:**
  - Opening a feature dialog or prompt moves keyboard focus into it (the first field, or the safe button in a prompt). On desktop with the on-screen pad hidden, `Tab` and `Shift+Tab` move through every enabled dialog control in visual order (numeric fields, segmented controls, flip/constrain buttons, `Cancel`, `OK`) and wrap inside the dialog; leaving an editing numeric field via `Tab` / `Shift+Tab` commits any typed value, opens the adjacent numeric field for typing (or moves focus directly to the adjacent button), and skipping past an untouched field leaves it uncommitted. When the on-screen pad is open via the keypad button, `Tab` keeps the pad `Next` numeric-field cycle. Closing a dialog returns focus to the canvas or the control that opened it; exiting a field edit without closing the dialog returns focus to that field's button on desktop.
  - Confirm prompts (Apply / Discard, Leave app, auto-fix) keep focus inside until answered (WAI-ARIA modal dialog pattern).
  - Every focusable control shows a visible focus ring (2 px turquoise, as on the rail buttons). A panel or popup never covers the focused control.
  - _Guess (2026-12-01):_ **dialog shortcut badges on desktop** — on desktop (`lastInputDevice === 'mouse'`, the same desktop/touch rule as the keypad button), prompt action buttons show a small inline key badge (`>= 11 CSS px`, styled like the `DesktopTooltip` shortcut badge) after the label (`Not now [Esc]`, `Apply fix [Enter]`), keep `aria-keyshortcuts="Escape"` / `"Enter"`, and omit `data-tooltip` so hover/focus tooltips never cover the dialog's own message; touch and pen keep plain buttons without badges.
- **Typed values:** a click on a size field (or dimension value label) puts the cursor in it so the hardware keyboard types straight away (digits, `.`, `−`, math, `Backspace`, `Tab` / `Shift+Tab` = walk dialog controls or pad `Next` when the pad is open, `Enter` = commit and apply dialog when `OK` is enabled, `Esc` = cancel field edit). The on-screen number pad stays hidden on desktop; a `28 × 28 px` keypad button (`Show number pad`, no shortcut) at the right end of the focused field row opens or closes the pad on demand (`Esc` hides the pad first without leaving the field, and once opened the pad stays visible for the rest of that dialog). Touch and pen keep opening the pad on field focus as before.
- **Mouse and wheel navigation follows Blender** (decided 2026-11-30): wheel zooms at the pointer, middle-drag orbits, Shift+middle-drag pans, and left-drag on empty space never orbits (§4 above, §14). **The model follows the pointer** on the canvas orbit and on the view cube alike (dragging left turns the model's near side left, up/down tips it, sideways turns stay about world Z with no roll; decided 2026-12-04). Blender is the reference for future navigation choices. _Later option:_ Blender-style numpad / keyboard view keys (front, side, top, persp / ortho toggle). A trackpad pinch (Ctrl+wheel in Chrome) zooms the same way. The view cube and the view fan are the button-only way to orbit, so no mouse gesture is required.
- **Size and density:**
  - Pointer targets are at least **24 × 24 CSS px** (WCAG 2.5.8); rail buttons are `46 px` tall (`66–74 px` wide) on the desktop.
  - Text in labels and tooltips is at least **11 CSS px** on the desktop (decided 2026-11-30).
  - **Auto-adjusting layout and scale** (decided 2026-11-30, priority P1): 3DAnywhere is one all-in-one web app that adjusts its layout and scale to the screen resolution by itself. On a large desktop window the rails, dialogs, text and the model are scaled up so nothing is tiny at 2560 × 1600; on the inner screen nothing changes. The scale is chosen in `ui\src\shell` from the window size (the only place allowed to read it, `ARCHITECTURE.md` §7).
- **Window resizing:** any window size from **1024 × 640 CSS px** up works (decided 2026-11-30). A resize keeps the document, the active tool, open dialogs and the camera target. Panels, popups and the view cube stay inside the window.
- **Accessibility:** every control has an accessible name and state (`aria-pressed` toggles, `role="menu"` menus with arrow keys); colour is never the only signal; reduced motion is respected (§14 Accessibility baseline).
- **Sources (checked 2026-11-30):** Onshape mouse and context menus https://cad.onshape.com/help/Content/View/view_navigation_and_the_view_cube.htm and https://cad.onshape.com/help/Content/Home/context_menus.htm ; Fusion shortcuts, marking menu and mouse presets https://www.autodesk.com/products/fusion-360/blog/fusion-360-modeling-commands-shortcuts/ , https://help.autodesk.com/cloudhelp/ENU/Fusion-GetStarted/files/GS-BASIC-OPERATIONS.htm and https://www.autodesk.com/products/fusion-360/blog/quick-tip-pan-zoom-orbit-preferences/ ; FreeCAD navigation styles https://github.com/FreeCAD/FreeCAD-documentation/blob/main/wiki/Mouse_navigation.md ; Shapr3D shortcuts and presets https://support.shapr3d.com/hc/en-us/articles/7873906073884-Keyboard-shortcuts-gestures-and-hotkeys and https://support.shapr3d.com/hc/en-us/articles/7873881091356-Navigation-Presets ; Fluent tooltip https://fluent2.microsoft.design/components/web/react/core/tooltip/usage/ ; Windows keyboard accelerators and context menus https://learn.microsoft.com/en-us/windows/apps/develop/input/keyboard-accelerators and https://learn.microsoft.com/en-us/windows/apps/develop/ui/controls/menus-and-context-menus ; WCAG 2.2 target size, hover content, focus https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum , https://www.w3.org/WAI/WCAG22/Understanding/content-on-hover-or-focus , https://www.w3.org/WAI/WCAG22/Understanding/focus-visible , https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum ; WAI-ARIA modal dialog https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/ ; Blender 3D view navigation https://docs.blender.org/manual/en/latest/editors/3dview/navigate/navigation.html

### UI consistency checklist (every screen: inner screen and desktop)

Every UI change and PR review walks this checklist against the cited frames (`DEV-WORKFLOW.md` §3):

- **Two side rails:** left and right edge rails only (inner screen `68 px` wide, `10 px` edge inset, `52–56 px` buttons; desktop `66–74 px` wide, `8 px` inset, `46 px` buttons scaled by `--shell-scale`), every button shows icon + label together, active state uses turquoise outline (`1.5 px solid #2ec4c6`) and `#2ec4c622` tint. Frames: `main-ui-inner-v2.png`, `sketch-1-draw-snap-loupe-v1.png`, `desk-01-sketch-main.png`.
- **One dialog style:** floating card (`236–248 px` wide, `16 px` radius) near the active left rail, **no title heading**, label-left rows, numeric fields in `mm` with `0.01` precision (active border `#2ec4c6`), segmented controls, and `✗ Cancel` / `✓ OK` at the bottom. Frames: `main-ui-inner-v2.png`, `sketch-4-extrude-open-sketch-v2.png`, `sketch-6-extrude-open-thicken-v1.png`, `desk-01-sketch-main.png`.
- **Top-center hint / status pill:** single one-line pill (`12 px` radius, `top: 12–14 px`, centered) with a short turquoise keyword (`#2ec4c6`), switching to orange (`#ff8a3d`) on warnings/conflicts. Frames: `main-ui-inner-v2.png`, `sketch-1-draw-snap-loupe-v1.png`, `sketch-9-over-constraint-v1.png`, `desk-01-sketch-main.png`.
- **Spacing and radii (from shell CSS on the 8 px / 4 px rhythm):** rails `18 px` inner / `14 px` desktop radius; dialogs and slide-out panels `16 px`; bottom tabs `14 px`; sliders `13 px` inner / `16 px` desktop; hint pill and rail buttons `12 px`; confirm buttons `10 px`; pull tabs and tab pills `9 px`; fields and segmented tracks `8 px`; `8–10 px` outer insets and `8 px` dialog row/button gaps. Frames: `main-ui-inner-v2.png`, `main-ui-inner-v2-outliner.png`, `desk-01-sketch-main.png`.
- **Colours:** graphite canvas `#1b1e21`, panel `#262a2e`, elevated surface `#2f3439`, border line `#3a4046`, primary text `#d9dde1`, muted text `#8b939b`, geometry `#e9ecef`, major accent turquoise `#2ec4c6`, minor accent orange `#ff8a3d`, snap green `#5cf07c`. Frames: `main-ui-inner-v2.png`, `sketch-2-auto-constraints-v1.png`, `sketch-9-over-constraint-v1.png`, `desk-01-sketch-main.png`.
- **Typography:** `Inter` (`Inter, system-ui, ... sans-serif`); desktop rail/control labels at least `11 px`, inner-screen rail labels `9.5 px`, dialog row labels `12 px`, numeric fields `13 px`. Frames: `main-ui-inner-v2.png`, `desk-01-sketch-main.png`.
- **Bottom tabs:** `40 px` tall inner / `38 px` desktop (`14 px` radius), active tab has `#2f3439` fill with a turquoise bottom indicator and dot, inactive tabs have grey dots, `+` button, and `Files · <Project>` on the right. Frames: `main-ui-inner-v2.png`, `desk-01-sketch-main.png`.
- **View cube + fan (bottom right):** `72 px`-edge (`128 px` SVG, half-edge `36 px`, `13 px` bold labels) camera-synced cube (faces in view labelled, axis-tinted edges, locked face lit with a lock badge) just left of the right rail and above the bottom tabs, with the fan (`Ortho | Persp` toggle, `90° CCW`, `90° CW`, `Fit`, `Look at…`). Frames: `view-cube-01-rotate-lock.png`, `main-ui-inner-v2.png`, `desk-01-sketch-main.png`.
- **Sliders:** vertical `SIZE` capsule on the inner edge of the left rail (turquoise) and `STR` capsule on the inner edge of the right rail (orange; `26 px` wide inner / `32 px` desktop); `STR` hides when the Outliner or right menus are open. Frames: `main-ui-inner-v2.png`, `main-ui-inner-v2-outliner.png`, `desk-01-sketch-main.png`.
- **Pull tabs:** `16 px` inner / `24 px` desktop × `60–64 px` rounded edge tabs flush to the inner edge of the left rail (`Features`) and right rail (`Outliner`). Frames: `main-ui-inner-v2.png`, `main-ui-inner-v2-outliner.png`.

### Tool behaviour contract (owner, 2026-12-05)

Every tool follows this list; the e2e matrix checks each Part tool against it (`tool × behaviour` row). Status per item: **built** or **next** (Notion tracker).

- **Live preview:** every field or handle change previews the result at once in the see-through style (translucent turquoise for add / new, faint red for removed volume) over the unchanged original. _Built: Extrude, Revolve, Fillet, Chamfer, Hole, Split, Boolean, Move (Fillet, Chamfer, Hole, Split, Boolean and Move solids preview in turquoise over unchanged originals; sketches, planes and sketch entities live-preview in the Move card; guesses in §15); next: the Mesh tools._
- **Apply closes:** Enter / `✓ OK` applies one undo step, closes the panel, and **Select** becomes the active tool. _Built: Extrude, Revolve, Fillet, Chamfer, Hole, Split, Boolean, Move; next: the Mesh tools._
- **Esc cancels:** Esc / `✗ Cancel` discards the preview, adds nothing to undo, and closes the panel; with the Features panel also open, Esc cancels the tool first and a second Esc closes the Features panel. _Built: Extrude, Revolve, Fillet, Chamfer, Hole, Move._
- **Sketch tools stay on:** after `✓ OK` a sketch tool stays active for the next shape. _Built._
- **Auto-hide the other mode:** entering Part hides sketches and entering Sketch hides bodies (Outliner eyes off, `auto-hidden` tag). _Built 2026-12-05 (`design/mode-transitions` mt-01, mt-02; guesses in §15)._
- **Hover highlights, click selects:** hover pre-highlights the single topmost element under the pointer (§12); a click selects exactly that element. _Next._
- **Shift / Ctrl adds or removes:** Shift+click adds, or removes an already-selected element; Ctrl/Cmd+click toggles. _Next._
- **Ghosts pickable only when eye-on:** another mode's objects can be hovered, picked, projected or copied only when their Outliner eye is on (shown ghosted). _Partly built 2026-12-05: an eye turned on draws the object ghosted (mt-03, mt-14), an eye left off hides it for good, and eye-on ghosts are hovered, labelled and picked (hover-to-select with Select other, mt-10 to mt-13, see §12 and the Hover-to-select guesses in §15); Project and copy-as-reference are built with Project / Copy (mt-04, mt-05, see the Project / Copy guesses in §15); Extrude picks a ghosted sketch's profiles (mt-06, see the Ghost profile guesses in §15); Revolve picks a ghosted sketch's profile and axis (mt-15, see the Revolve ghost picking guesses in §15)._

## 5. Rules for every sketch tool

- **Nodes: one style everywhere.** Standalone nodes, line and shape end nodes, corners and the arc's middle node all look the same: a turquoise dot with a soft halo. Labels such as "Start node" are turquoise pills.
- **Placing a node:** tap, or drag and release.
- **One finger draws when a tool is active.** With no tool on (2026-11-27): **tap a node to select it, then drag it**; one finger on empty space or on an unselected node orbits. The stylus draws; **hover previews** (snap and highlight under the pen) and **palm rejection** are on (2026-11-28). There is **no side-button action** and pressure is ignored (2026-11-28). Two fingers pan and zoom. A keyboard or mouse plugged into the phone also works (shortcuts and command search: §14).
- **Typed sizes:** every size can be typed **on the canvas** (fields next to the shape, e.g. X/Y, W/H, L/angle, Ø) **and in the popup**. Both show the same value.
  - A typed value locks (orange with a lock icon) and becomes a locked dimension (see §7). That includes a node's typed X/Y, which lock as dimensions from the origin.
  - Tapping a canvas field opens the **app's number pad** at the lower right (2026-11-28). Its bottom row is `.`, `0` and a wide **Done**; a **Next** key jumps to the next field. Fields accept simple math such as `20+5` (confirmed 2026-11-29): a **+ − × ÷** row sits above the digits, the caption shows the result, and **±** toggles the sign (frame `sketch-7-number-pad-math-v1`).
- **Tool popup (feature dialog in v2):** a floating card near the active left rail (§4, 2026-11-29). No tool-name heading; its own **✗ Cancel** / **✓ OK** pair at the bottom is the only confirm / cancel pair.
  - It changes with the active tool.
  - Size, then location (X/Y), then tool options, followed by **✗ Cancel** and **✓ OK** at the bottom.
  - **Only ✓ OK finishes the current action.** No action finishes on its own: not after one segment, not when a shape closes.
  - **Tapping empty space never shrinks the dialog mid-drag or before the last point is placed** (confirmed 2026-11-29). Nothing is applied.
  - After the last point is placed, tapping empty space shrinks the dialog to a pill (`×` / `✓` / expand); the tool stays active, and tapping the pill reopens the dialog _(decided, frame `sketch-10-empty-tap-pill-v1`)_.
  - The popup can be dragged by its ⋮⋮ grip, collapsed, or docked.
- **The tool stays active after ✓ OK.** Apply finishes the current action only; the tool does not turn off, so you can draw the next shape right away. One finger keeps drawing until you leave the tool.
- **Leaving a tool** (2026-11-27):
  - tap its highlighted rail button again, pick **Select** or another tool, or press **Esc** on a keyboard.
  - If you leave with unapplied work, an **Apply / Discard** prompt appears.
  - Not used to leave a tool: tapping empty space (it only shrinks the popup), two-finger taps, edge swipes.
- **Closed profiles** get a light fill and a "Profile N · closed" tag. Open shapes (an arc) are tagged "open path".
- **Switching to Part mode and running Extrude** finishes sketch editing for you, with no separate Finish sketch button.
- **Features never require a fully constrained sketch** (2026-11-29). They work on open, closed and under-constrained sketches (§8 Open sketches and features).

## 6. Snapping (rule)

- **On by default**, shown in green while you draw.
- **Snap** button on the **right rail** opens the **Snap menu** next to the right rail (and the vertical **STR** slider on the inner edge of the right rail adjusts snap radius).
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
- **Manual:** tap **Dimension** on the rail → tap the geometry (one pick: line, circle, arc; two picks: node + node or node + line) → drag or tap to place the label → type the value in the popup (canvas label and popup stay in sync) → **✓ OK**.
- **After ✓ OK** (confirmed 2026-11-29): the Dimension tool stays active for the next pick. If you don't place the label, it goes to a default label spot.
- **Dimension popup:** **Value** and **Precision**, then **Picks** (Pick 1, Pick 2), then **Type: Driving (locked) / Reference**, with **✗ Cancel** / **✓ OK** at the bottom. Circles always measure the diameter; arcs add **Show: Radius + angle / Radius / Angle**.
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
  - **Blocked move wins (2026-12-01):** plain node drags and Option A merges solve through the 2D sketch solver and never silently unlock a locked dimension or delete a blocking constraint. When constraints allow the merge (removing only H / V / parallel / perpendicular constraints on the moved segment that closing the gap makes impossible), the nodes merge; if a locked dimension or constraint keeps the node from reaching the partner open end, the move stops at the closest solvable spot and no merge occurs.
- **Option B, add a closing line:** pick **Line**, tap one open end (it snaps green), then the other (green snap). The new closing segment's length is **locked** (orange with the lock), like any closing segment, and the popup is up. **✓ Apply** closes and fills the shape; **Line stays on**, and the toast says "tap Line again to leave".

### View cube and view tools _(decided 2026-11-27; bottom-right placement & v2 shell confirmed 2026-11-30; frames `main-ui-inner-v2`, `desk-01-sketch-main`)_

- **No top bar:** status and tool/button hints show in the top-center hint/status pill (§4).
- **The view cube does most of the navigation on the phone.** Tap a face (`TOP`, `FRT`, `RGT`, or `Shift+click` for opposite back/left/bottom faces), edge, or corner to snap to that view (face → that view, edge → 45° view, corner → iso view). Named-view snaps (cube face/edge/corner, Look at, Home, Fit all, roll, Part-mode iso, and New sketch look-at) animate over **200 ms ease-out** (decided 2026-11-29). With **reduce motion** on (`prefers-reduced-motion: reduce`), snaps are instant (decided 2026-11-29). Orbit, pan, or zoom during a snap cancels it and takes over. Zoom +/−, Persp / Ortho, and cube or empty-space drag stay instantaneous. Drag the cube to orbit; a press becomes an orbit drag after **4 px** of travel (decided 2026-11-29), otherwise it is a tap.
- **View fan (`72 px`-edge cube, `128 px` SVG + fan):** the cube sits at the **bottom right**, just left of the right rail and above the bottom tabs (`view-cube-01-rotate-lock.png`, `main-ui-inner-v2`, `desk-01-sketch-main`), with axis-tinted edges (X red, Y green, Z blue). Up and left of the cube sit the **Ortho | Persp** two-segment toggle (active segment lit in turquoise), **90° CCW**, **90° CW**, **Fit**, and **Look at…** (`Iso`, `Zoom`, and `Home` removed; pinch / wheel / `Ctrl+wheel` zoom stay). Projection toggle (**P**), zoom in (**=** / **+**), zoom out (**−**), and Fit all (**F** / **Home**) live in `DEFAULT_KEYMAP` (§14). Hovering or pressing any fan control names it in the top-center hint pill (and shows desktop tooltips with shortcuts, e.g. `Fit all (F)`). A screen-fixed XYZ **axis triad** sits at the bottom left, clear of the left rail and `SIZE` slider.

### 3D view, modes and planes _(decided 2026-11-27; frames `sketch-15-sketch-in-3d-view-v1`, `sketch-16-new-sketch-on-face-v1`)_

- **Rotating while sketching** (orbit, or a cube face/edge/corner that leaves the sketch's normal view) switches the view to **3D view**. The sketch stays open and editable in 3D and stays on its plane.
- **Sketch planes:** you can **add a new plane**, or **use a selected face or plane** as the sketch plane.
- **Mode switch (v2; since 2026-12-04 the Mode drop-down, `design/mode-dropdown`):** the **Mode** drop-down (Sketch, Part, Mesh disabled until built) at the top of the left rail swaps the left rail between Sketch tools and Part tools (`Extrude`, `Revolve`, `Fillet`, `Chamfer`, `Hole`, `Split` and `Boolean` live; `Shell` and `Pattern` disabled / coming later; updated 2026-12-04, the toggle is now the Mode drop-down, `design/mode-dropdown`). In Part mode, **Select** stays active on the right rail when no other right-rail tool is active. Tapping **`+`** on the bottom tabs opens the New sketch picker (**XY**, **XZ**, **YZ**; **Use selected face** live since 2026-12-04; **Add plane…** designed in `design/add-plane/` and queued to build). _Open question (§15):_ where Assembly lives with the `Sketch / Part` toggle.

### Add plane _(designed 2026-12-06; frames `design/add-plane/` `plane-01` to `plane-04`)_

- **Offset mode (`plane-01`):** slide-out panel (`panel v2` style) picks `From` (`XY`, `XZ`, `YZ`, an existing construction plane, or `Selected face`), `Offset` distance with flip (`⇅`), and `Name`; previews a faint turquoise dot-grid plane sheet with an offset arrow and value chip, and adds the `PlaneNode` in one undo step.
- **Angle mode (`plane-02`):** picks a reference plane or planar face, a coplanar `Hinge` (solid edge, sketch line, or `X`/`Y`/`Z` base axis), and `Angle` in degrees with flip; previews the tilted turquoise sheet and orange angle arc live.
- **Outliner & sketching (`plane-03`):** added planes live in the Outliner as document nodes (not timeline rows) with eye, lock, source badge (`offset 20 mm · XY`, `face +10 mm`, etc.), `Move` (`G`), and row menu. New sketch (`+`) opens directly on a selected plane and lists live `Add plane…` (superseding the old "coming later" state in `sketch-16`).
- **Rebuild & export (`plane-04`):** planes anchored to planar faces follow upstream rebuilds; if the source face is deleted, suppressed, or stops being planar, the plane keeps its last pose in amber with `⚠ Fixed placement · face not found · not linked` (`offset-04` style). Construction planes never export. Construction axes and points ("Construct beyond `K`") remain separate and get their own design folder later.

### Outliner _(decided 2026-11-27; v2 right slide-out `main-ui-inner-v2-outliner`)_

- **Slides out from the right** (v2, 2026-11-29), mirroring `Features` on the left. Opens from the pull tab on the inner edge of the right rail or from **Features → Outliner**, and starts closed. While it is open, the right `STR` slider hides.
- **Holds** the earlier app's **Origin, Bodies and Sketches** folders, plus a built-in **Images** folder (`design/project-images`), groups, rename, show/hide, and a **lock** option (orange when on) (2026-11-29).
- **Tap a row** selects the item in 3D; **long press** (or right-click on desktop) opens actions (rename, hide, lock, delete and more) (2026-11-29). The bottom tabs stay for quick part/sketch switching.
- **Tools:** show/hide (eye), isolate, lock, rename / delete / duplicate, drag to reorder or regroup, search and filter. Eye and lock sit on each row, a ⋮⋮ handle drags the row, and Isolate · Rename · Duplicate · Delete · Move up / down are in the row menu.
- Each sketch lists its **constraints** under it.
- **Hierarchy:** **Assembly › Component › Body and Sketch**. Components can nest. Each component lists its construction planes and axes. Plain folders are allowed.

### Constraints v1 _(decided, 2026-11-27; frames `sketch-2-auto-constraints-v1`, `sketch-11-show-constraints-off-v1`)_

- **Types:** coincident, horizontal, vertical, parallel, perpendicular, tangent, concentric, equal, midpoint, symmetric, fix.
- **Auto-add while drawing** (confirmed 2026-11-29): **horizontal**, **vertical** and **perpendicular** lines, **coincident** when a node snaps onto another node or curve, and **tangent** for arcs. _Guess (§15):_ a segment within **1°** of an axis gets H or V; otherwise one within 1° of a right angle to the previous segment gets ⊥; an arc that leaves a line end within **2°** of its direction gets tangent. Typed angles are kept as typed (no H/V added).
- **Manual:** select the geometry, then pick the constraint from the rail (**Constrain**); types that don't fit the picks are greyed _(guess)_; then ✓.
- **Glyphs:** each constraint shows as a small glyph next to its geometry (for example H, V, ⊥, ═). Each glyph has a **44 px touch area** even when it looks tiny.
- **Tap a glyph** selects that constraint, and the hint pill names it (for example "Horizontal").
- **Hold a glyph** opens a small pop-up with **trash (Delete)** and a **swap** option (for example Horizontal → Vertical). It can also be deleted from the constraint list under the sketch in the Outliner. _(Proposed 2026-11-29, still under discussion; see §15.)_ Built that way on 2026-11-30: hold about **450 ms** (or right-click) opens Delete and Swap (H ↔ V, parallel ↔ perpendicular); the pop-up sits centred above the glyph _(guess)_; a tap only selects. On the inner screen (touch and pen) the glyph takes taps over 44 × 44, the pop-up shifts sideways to stay inside the glyph's half of the fold and clear of the rails, and its buttons are 44 px tall.
- **Removed auto constraints are not re-added** the next time you drag.
- **Closing a gap** (Option A drag-merge) removes any horizontal, vertical, parallel or perpendicular constraint that the merge makes impossible on the moved lines _(guess, §15)_.
- **While Dimension or a drawing tool (Node, Line, Rectangle, Circle, Arc) is active,** glyphs stay visible but are not tappable, so mid-edge picks and a line started on an existing line reach the geometry; tapping a glyph works again when none of those tools is active _(guess, awaiting the owner; §15; drawing tools added 2026-11-30 after a touch tap next to a glyph was lost)_.
- **Show constraints:** a toggle on the sketch-mode left rail (`Show cons.`, confirmed 2026-11-29) and in the right-rail **Show** menu (`ShowMenu`) hides or shows the glyphs when they crowd the sketch. It starts **on**, so glyphs show by default; turning it off hides them, except that they always show while the Constrain tool is active (frame `sketch-11-show-constraints-off-v1`).

### Open sketches and Extrude _(decided 2026-11-29 and 2026-11-30)_

- **Draw freely:** _guess:_ tap points to chain lines (drag to make an arc), plus Line, Arc, Circle and Rectangle tools on the left rail.
- **Constraints are added automatically** as you draw and are easy to remove or add (Constraints v1 above).
- **Open sketches are allowed.** You can leave a sketch open, add to it later, or select a point and snap it to close.
- **Features work on any sketch:** open, closed, or not fully constrained.
- **Extrude dialog** (decided 2026-11-30; frames `main-ui-inner-v2`, `sketch-4-extrude-open-sketch-v2`, `sketch-6-extrude-open-thicken-v1`): **10 mm** default depth; **flip button** on the `Direction` row (`One side | Both`); **`Add | Cut` (`Result`) shown only when a body already exists**; **no on-canvas depth arrow yet**. On an open sketch, `Thickness` starts at **0.00 mm** (a surface, `Result: Surface`), and entering a thickness makes a solid (`Result: Solid`, with a `Body: Add | Cut | New` row when thickened over an existing body). _Guess (§15):_ the thickness is a wall centred on the path, with mitred corners and square ends; a surface (0 mm) cannot Cut.
- **Panel behaviour v2** (owner 2026-12-05, replaces the 2026-12-04 stay-open rule; frames `design/panel-behaviour/` `pb-01` to `pb-03`): one click on a Part tool opens its slide-out panel. Every parameter change (fields, segmented rows, the on-canvas handle) updates a **live preview**: the proposed tool body draws translucent and unlit on top (turquoise `#2ec4c6` at 40% for Add / New, red `#e5534b` at 50% for Cut) while the original bodies keep their normal look; the preview is never pickable. **Enter or ✓ OK** applies one undo step, **closes the panel**, and **Select** is the active tool with the new feature selected. **Esc or ✗ Cancel** discards the preview and closes the panel. To edit an applied feature again, **double-click** its row in the Features list or its body in the 3D view (the row's Edit button also works). Sketch tools are unchanged: they stay active after ✓ OK. Built for Extrude (including the depth handle: 0.1 mm steps, at least 0.1 mm), Revolve, Fillet, Chamfer, Hole, Split, Boolean and Move; next: the Mesh tools.
- **Cutting tool:** dropped for now (2026-11-29). The earlier app's sketch slice/split tool is kept as a reference for later.

### Blocked move and auto-fix _(decided 2026-11-29; Q6.1 decided 2026-11-30; frame `sketch-5-blocked-move-autofix-v1`; built 2026-12-01)_

- When you drag geometry and a constraint or dimension stops the move, the **blocking dimension label/leader or constraint glyph and its geometry glow in the orange over-constraint style**, the dragged node turns orange, and a dashed line with a ghost target circle and red cross runs to the pointer target.
- The **hint pill** turns orange and names the blocker and target entity (for example `Blocked: 60.00 mm on Line 1 holds this node`, appending `(+1 more)` when two blockers hold the node).
- On lift while blocked, an **auto-fix prompt** (no title, 44 px targets) sits at the bottom center just above the bottom tab strip, clear of the view-cube fan and the inner-screen fold crease, asking whether to apply the fix: **Not now** / **✓ Apply fix** (desktop: inline **Esc** / **Enter** key badges inside the buttons with no tooltip, **Enter** = Apply fix, **Esc** = Not now; phone: plain buttons without badges, **Back / Esc** = Not now).
- **Refresh rate while dragging (2026-12-05, performance):** the dragged node follows the solver every frame, but the blocker highlight and the hint pill's blocker name refresh at most every 50 ms and only when the pointer moved (the blocker search is the slow part, `ARCHITECTURE.md` §19.3). On lift the prompt always uses a fresh, exact blocker search.
- **Q6.1 (2026-11-30):** **Apply fix** turns a blocking dimension into a **reference** dimension or **removes** a blocking constraint (with no swap offer this phase), re-solves to the lift point, and records the fix plus move as **one undo step**; **Not now** keeps everything locked. _(Guesses for prompt timing, multi-blocker order, and keyboard mapping are listed in §15.)_

### Move: one path for every object _(frames `move-01-sketch-in-3d-timeline`, `move-02-sketch-entities-in-plane`, `mt-09-move-preview-ghost`; command layer built 2026-12-01, 3D gizmo built 2026-12-02, live previews & v2 contract built 2026-12-06)_

- **One tool for everything selectable.** `G` or the right-rail **Move** starts a move for the current selection: solids and bodies, whole sketches, picked entities inside an open sketch, and construction planes. Selection can come from the canvas (tap, Shift or the Multi toggle, box), the Features list, the Outliner, or taps inside a sketch; all feed the same tool.
- **Move card** (same dialog style as Extrude): exact **X / Y / Z** distances, `✓ OK` / `✕ Cancel` (disabled at zero delta or when blocked). Live preview runs before commit: solids draw as a translucent turquoise ghost (`Add` tone) over the unchanged stationary originals, whole sketches show shifted turquoise ghost linework in 3D, construction planes show a turquoise sheet at the offset over a faint original sheet, and sketch entities solve live on the sketch overlay. Inside a sketch only the in-plane **X / Y** are editable (Z is greyed). On desktop `G`, type the distance, `Enter` applies; `Esc` cancels (closing Move before `Features` when both are open).
- **One undo step, one timeline row.** Every move is one undoable command and adds a **`Move N · <what moved>`** row to the Features timeline (rows for solids are replayed by the kernel, so suppress, rollback and reorder work on them).
- **Moving a sketch moves its geometry and dimensions** (its plane is offset) and the extrudes built on it rebuild.
- **Inside a sketch** the picked entities move in the sketch plane and the solver keeps the constraints; a fix or a locked X / Y position on a moved point, or a locked size that cannot be met, blocks the move and the pill names the blocker (the existing blocked-move wording).

## 9. Frame conventions

- **Inner-screen size:** `main-ui-inner-v2*.png` and `sketch-*.png` are **2256 × 2504 px** (868 × 964 CSS px at 2.6×, cropped to 2256 × 2504; live CSS layout runs at 752 × 835 dp at 3×).
- **Desktop size:** `desk-01-sketch-main.png` is **1280 × 720 px** at 1× (`desktop-mouse` test size; live desktop chrome auto-scales up to `1.5×` at `2560 × 1600`).
- **Only the app screen:** no captions, overview sheets or collages. An inner-screen frame opened full screen on the unfolded phone, or a desktop frame, should look just like the app.
- **Names and registry:** `main-ui-inner-vN*.png`, `sketch-N-<step>-vN.png` and `desk-NN-<step>.png`, numbered in flow order, in each feature's `mockups\` folder. The **frame registry** (`design\README.md`) is the single list of every frame, its status (`built` / `partial` / `not built`), and its owning code.
- **Every frame follows §2 to §4:** no controls or popups on the crease, no top bar, side rails only (main UI v2), and the UI consistency checklist in §4.

## 10. Launch, projects and files (frames: `design/project-files`)

- **First launch:** an empty canvas, ready to sketch. No tutorial, no sample project (2026-11-28). A one-line hint: "Pick a tool to start" (2026-11-28), shown in the hint pill (v2).
- **Later launches:** open straight into the **last project** (2026-11-28).
- **Projects are local to the device.** No cloud, no account, no sync (2026-11-28). To move a project between the phone and the desktop, **export it and import it** (the phone share sheet, or a download / file picker on the desktop).
- **Autosave:** the app keeps up to **10 automatic snapshots** per project (2026-11-28). _Guess:_ a discreet "Saved" / "Saving" status in the hint pill; snapshots are silent unless recovery is needed.
- **Recovery:** if the app finds unsaved or interrupted work at launch, **ask** before restoring it (2026-11-28): **Restore** or **Discard**. Discard leaves the last good snapshot.
- **Manual export is the backup.** Export a `.3da` project file and save or share it. Import the same file on the other device. Browser storage can be evicted, so an exported file is the durable copy.
- **Project name and file commands:** the project name shows in the idle **status pill** (`<Project> · <Part or Sketch> · <Tool>`) and in **Files** on the bottom tabs (`Files · <Project>`). File commands (New project, Open / Import `.3da` / STL / 3MF / STEP, Recent, Snapshots, Rename, Duplicate, Delete with confirm, Export `.3da`, Share `.3da`, Export STL / 3MF / STEP) live in **Files** (bottom tabs) and **Settings** (bottom of the right rail).
- New project starts an empty canvas. Snapshots already cover the previous project, so nothing is lost; Delete always asks.
- **Where you left off (built 2026-12-06, schema 2):** the project file and every snapshot also keep the **workspace**: the mode, the active sketch tool and its typed values, the open Part tool panel and its typed values, the Outliner and Features panels, the camera and view lock, the selection and the ghost eyes. Reopening, Restore, Open and Import `.3da` bring the screen back as it was (the Part tool panel reopens on its feature when it was re-editing one). **Undo history is not saved** (guess, RESOLVED 2026-12-06). A saved screen that cannot be rebuilt (a deleted feature, a body that no longer builds) is dropped field by field and never blocks opening the model. Opening a schema 1 file migrates it in memory with the default screen; saving it writes schema 2, which older apps refuse.
- Design folder before code: `design\project-files\` _(guess of the name)_.

### Project images (frames: `design/project-images`)

- **Document-level reference images (`pi-01`):** images are project nodes (`kind: 'image'`) under a built-in **Images** folder in the Outliner, independent of sketches, SVG tools or Trace. Each row displays a thumbnail, name, eye, lock and `…` menu (`Rename`, `Scale…`, `Opacity`, `Go to image`, `Remove`); the folder row has **`+ Add image`**. Missing or undecodable bytes on project open keep the node with an amber `Image missing` row without blocking the model.
- **Entry points and safety limits (`pi-05`):** add via canvas drag-and-drop, `Files › Import › Image…`, `+ Add image` on the `Images` folder row, or Command search (`Place image`); no rail button is added. Only **PNG, JPEG and WebP** are accepted (SVG is rejected as an image and routed to `Import SVG…`; magic-byte sniff rejects disguised files). EXIF and other metadata blocks are stripped on import. Caps: **25 MiB** per image, **50 megapixels** decoded, **24 images** per project, and **150 MiB** `.3da` archive cap when carrying images (bytes stored as `images/<id>.<ext>` and OPFS attachments). Violations show an import-rejected toast and leave the project unchanged.
- **Place (`pi-02`):** slide-out Place card (`panel v2` style) shows the image name and pixel size, `Place on` (`XY`, `XZ`, `YZ`, offset planes, `Selected face`), `Offset`, `Opacity` slider (default **60%**), `Lock after placing`, and default physical size at **96 dpi** until scaled. The image draws under the plane in 3D with a faint border. Planar face sources follow rebuilds; if the face vanishes or stops being planar, an amber `Fixed placement` chip marks the image at its last pose.
- **Two-point scale (`pi-03`):** pick two amber points on the image, type the real-world distance (`mm` or display unit), read the live scale (`1 px = … mm`), and apply with `✓ Apply scale` in one undo step (updates `mmPerPixel` for that image only).
- **Under sketches & locking (`pi-04`):** in 2D and 3D views the image draws beneath sketch geometry at its opacity, never exports (SVG, STL, 3MF, STEP, G-code), and never takes part in profiles or snapping. Locking in the Outliner (orange padlock) prevents picking the image for Scale or Remove so clicks pass through to sketch tools.
- **Remove (`pi-05`):** prompts with `"Removes <name> and its placement. Undo brings it back until you close the project."`; image bytes stay in memory until project close so `Ctrl+Z` restores both node and image.

## 11. Timeline (frames: `design/timeline`)

- Phase 1 has a **full timeline**, not a short feature list (2026-11-28): **rollback, reorder, edit, suppress**.
- The timeline is the chronological feature list of the **active component** (Extrude and later features). The Outliner stays the tree of assemblies, components, bodies and sketches: the Outliner picks the component, the timeline shows its features.
- **Edit:** tap a feature to reopen its parameters (and for Extrude, to edit the sketch); ✓ OK rebuilds.
- **Suppress:** the feature is skipped on rebuild and shown greyed; dependents that fail are marked (§13).
- **Reorder:** drag a feature (or use move up / down); the model rebuilds. If a reference breaks, the moved feature or a dependent is marked failed and last-good geometry is kept.
- **Rollback:** a marker, or a tap on a feature, rolls the model back to that point; later features are dimmed and not applied. Moving the marker forward reapplies them.
- **Place (v2):** inside the **Features** slide-out panel on the left (`FeaturesPanel`), opened from the **Features** button at the foot of the left rail or the left pull tab, closed by default; also holds the **Outliner** entry button.
- **Row names (built 2026-12-04):** a row name keeps at least 96 px and ends with an ellipsis when still too long; the Edit / Suppress / Rollback / Up / Down buttons sit in their own group and wrap below the name; hovering the name shows the full name (and the failure message on a failed row) in the desktop tooltip.
- Design folder: `design\timeline\` (frame `timeline-01`).

## 12. Model selection (frames: `design/selection`)

- In Part mode (`Select` on the right rail) you can select **faces, edges and bodies**, and you can **box-select** (2026-11-28).
- ~~Selection filters (Face / Edge / Body, combinable)~~ replaced by the one-mode **Select** bar below (owner decision 2026-12-04); a **Multi** toggle stays for touch.
  - _Built 2026-12-04 (owner rule: designed means approved to build; brief: the mesh-mode select bar for solids in Part mode first):_ Part mode now shows the mesh-mode **Select** bar (`Body · Vertex 1 · Edge 2 · Face 3` and `X-ray`, frames `mesh-mode-02`…`04`) instead of the combinable filter row, which had not been on screen since the main UI v2 rebuild. Owner decision 2026-12-04: Part keeps this one-mode bar (§14 updated; the combinable filters are retired). Looks follow the frames: hovered face white 22% with a light outline, selected face turquoise 42% with a turquoise outline, edges 6.5 px white 55% on hover and 3.6 px turquoise when selected with end dots, vertex dots with the hover halo and the turquoise selected dot.
  - _Guesses:_ switching mode clears the selection (the Blender-way conversion in §14 is not built); `Tab` starts from Face until a sub-element mode is used; X-ray draws bodies at 35% opacity and lets far-side vertices and edges be picked; the bar shows only when no sketch, Extrude or Move panel is open; Multi shows in the bar only on touch (coarse pointer); right-click keeps picking bodies, faces and edges whatever the mode.
- Tap to select; tap empty space to clear. A second tap on another item replaces the selection; Shift on a keyboard, or the **Multi** toggle on touch, adds to the selection.
- **Hover and click (owner, 2026-12-05; resolved guess; built 2026-12-05 with hover-to-select):** hover pre-highlights the **single topmost element** under the pointer at its own level: a vertex first if within a few px, then an edge, then a face, then the body, and for unhidden ghosts (`design/mode-transitions` mt-10 to mt-13). A click selects exactly that element and replaces the selection; Shift+click adds it, or removes it if already selected; Ctrl/Cmd+click toggles (alias); a click on empty space clears; hover never commits a selection. The Select bar level and any selection filter limit what can be hovered; a small label (`Extrude 1 · top face`) follows the pointer, and on touch it sits above a held finger (the finger lights what a lift would pick). The bar has an **Auto** level (vertex, edge and face all on, body off); **Body stays the default level** (RESOLVED guess, §15). Sketch entities already pre-highlight in Sketch mode and keep that behaviour.
- **Box select:** drag a rectangle in Part mode (`Select` active). Dragging left to right selects only items fully inside the box; right to left selects items the box crosses.
- Selection is turquoise, matching §3.
- Used for Cut targets, "use selected face" as a sketch plane, and later measures.
- Design folder before code: `design\selection\` _(guess of the name)_.

## 13. Errors, empty states and diagnostics (planned, no frames yet)

- **Empty (first launch):** the empty canvas, grid and rails, ready to sketch. No tutorial overlay, no sample project (2026-11-28). _Guess:_ the one-line hint in §10.
- **Rebuild failed:** keep the last good geometry; mark the failed feature on the timeline (orange); dependents that cannot run are blocked; a banner names the feature and the cause, with **Retry**.
- **Kernel crash or timeout, out of memory, import rejected, file corrupt, storage full:** a banner or popup with the cause, what is still safe, and a recovery action (Retry, Export project, Open a snapshot, Dismiss).
- **Diagnostics** (2026-11-28): a **local log only** (no remote reporting). On an error, a popup shows a **screenshot and the log**, with a way to **share** them (the phone share sheet, or copy / download on the desktop) so they can be sent to the project agent.
- Design folder before code: `design\errors\` _(guess of the name)_.

## 14. System back, settings, shortcuts and stylus (built in part: Settings menu, command search, shortcut help; frames still to draw)

### Back gesture and the Back button

- The Android back swipe or Back button **asks before leaving the app** (2026-11-28).
- **Order** (2026-11-28): (1) close an open popup, menu or panel; (2) if a tool is active, leave it (with the existing Apply / Discard prompt when there is unapplied work); (3) only then, a confirm prompt before leaving the app. Edge swipes still do not leave a tool by themselves (§5). The side rails get a **small inset** from the screen edges so a rail tap is not a back swipe (2026-11-28). Needs a real-device check.

### Settings

- **Settings** sits at the bottom of the **right rail** (`SettingsMenu`, replacing the old More menu; decided 2026-11-30). It holds project/file commands, `About` (app version and licence summary), and `Command search` (`/` or `Ctrl+K`).
- _Guess (2026-12-01, updated 2026-12-05):_ on desktop, Settings and Files also list **Import SVG…** (`Ctrl+I`) and **Export sketch as SVG…** (`Ctrl+Shift+E`). Files and Command search also list **Export for machine…** (no default shortcut, SV16). The phone inner screen does not show the SVG rows.
- **Units** (2026-11-28): millimetres are the default; **inches** are a display setting (details in §7).
- _Guess of other settings:_ storage status (used / available, last export); a way to export the diagnostics log. Snap defaults stay in the Snap menu.

### Undo and redo

- The Undo and Redo buttons sit low on the **right rail** (v2, 2026-11-29) on both the inner screen and the desktop (§4).
- Undo and Redo apply to **drawing and document changes only, not to camera or view changes** (orbit, zoom, pan) (2026-11-28).
- While a tool session is open, Undo **steps back inside the session** (for example the last node); when nothing is left to step back, it matches ✗ Cancel. Redo steps forward inside the session (2026-11-28).
- There are **no two-finger or three-finger tap gestures** for undo or redo for now (2026-11-28). Use the right-rail buttons, the canvas right-click menu, or Ctrl+Z and Ctrl+Y (or Ctrl+Shift+Z) on a keyboard.

### Keyboard and command search

- A **keyboard works on the phone and on the desktop** (§5). Phase 1 has a **Fusion / Blender-like shortcut map**, keyboard use on the phone, and a **command search** box (2026-11-28).
- Already decided: **Esc** leaves a tool; for the mouse, middle-drag orbits, wheel zooms, Shift+middle pans.
- **Starter shortcut map** (2026-11-28, updated 2026-12-01):

| Key                    | Action                                                                          |
| ---------------------- | ------------------------------------------------------------------------------- |
| Esc                    | Leave the tool / cancel drag / close menu                                       |
| Ctrl+Z                 | Undo                                                                            |
| Ctrl+Y or Ctrl+Shift+Z | Redo                                                                            |
| Delete / Backspace     | Delete the selection                                                            |
| L, R, C, A, N, D       | Line, Rect, Circle, Arc, Node, Dimension                                        |
| E                      | Extrude                                                                         |
| B                      | Boolean (Part mode; needs two bodies)                                           |
| X                      | Split body (Part mode)                                                          |
| P                      | Persp / Ortho projection toggle                                                 |
| = or +                 | Zoom in around canvas centre (`Ctrl/Cmd+=` stays in browser)                    |
| -                      | Zoom out around canvas centre (`Ctrl/Cmd+-` stays in browser)                   |
| F or Home              | Fit all                                                                         |
| G                      | Move: 3D gizmo for selected solids, else the Move card                          |
| Ctrl+S                 | Export a `.3da` project file                                                    |
| Alt+1, Alt+2, Alt+3    | Mode: Sketch, Part, Mesh (Mesh disabled until built; guess)                     |
| M                      | Measure: two clicks on the sketch plane (or edge/face length, area and perimeter in Part mode); amber highlight and readout |
| K                      | Toggle construction on the selection, or the next click                         |
| / or Ctrl+K            | Command search                                                                  |
| ? or Shift+/ or F1     | Shortcut help                                                                   |
| Ctrl+A                 | Select all in the current mode                                                  |
| Ctrl+D                 | Duplicate the selection                                                         |
| Ctrl+C / Ctrl+V        | Copy / paste inside the app                                                     |
| Shift+G                | Toggle the drawn grid and grid snap                                             |
| Shift+S                | Toggle snapping                                                                 |
| S                      | New sketch on selected face (Part mode; Spline when Sketch)                     |
| Shift+F                | Fillet (Part mode)                                                              |
| Shift+C                | Chamfer (Part mode)                                                             |
| Shift+P                | Project (Sketch mode; plain `P` stays Ortho / Persp)                            |

- **Keys for the planned sketch tools (RESOLVED 2026-12-06):** `T` Trim and `S` Spline (Sketch mode) are taken when those tools are built; Polygon, Ellipse, Mirror and Offset have no single key (flyout and command search). The table above lists a key only once its tool exists.
- **Desktop SVG shortcuts (guess, 2026-12-01):** `Ctrl+I` imports an SVG into the active sketch, or a new XY sketch when none is active or Extrude is open. `Ctrl+Shift+E` exports the active sketch, or the Outliner selection when that is a sketch. Plain `E` stays Extrude. These two shortcuts and their menu rows are desktop only. Details are in §15.
- **Command search:** a box that filters tools and commands by name. It opens from `/` or `Ctrl+K` and from **Settings**. Arrow keys move the highlight; Enter runs the highlighted command; Escape closes the box.

### stylus

- Covered in §5: hover previews and palm rejection are on (2026-11-28); **no side-button action** and pressure is ignored (2026-11-28). Otherwise the pen stays simple (tap, drag, hover).

### Update available _(guess)_

- When a new app version is ready, show "Update available". Never reload in the middle of an edit. Accepting the update saves first, then reloads.

### Accessibility baseline _(guess)_

- Targets at least 24 CSS px (prefer 48 dp on the phone). Do not use color alone to mean something (✓ and ✗ already have icons as well as colors). Respect text scaling and reduced motion. Every drag has a tap or a typed alternative (already true for sizes).

## 15. Decided and open questions

### Decided

- **2026-12-04 (owner) — Designed means build:** design is step 1 of implementation, so every approved design folder goes into the build queue (`AGENTS.md` §2 step 8) and the project agent approves its own design guesses (recorded as RESOLVED). Wider SVG import and export (`design/svg-wider`) is built and the SVG output features are in the build queue (owner, 2026-12-05); step 1, layers and Export for machine for Laser and Pen plotter G-code, is built (2026-12-05). The SVG output features have their own folder, `design/svg-outputs/` (6 frames, drawn and approved by the project agent 2026-12-05): **layers with an intent** (Cut, Engrave, Score, Draw, Extrude) per sketch in the Features panel; Files › **Export for machine** (Laser, Pen plotter, Drag knife, CNC router; GRBL, Smoothieware, Marlin, LinuxCNC; per-layer power, speed and passes; M4 dynamic; kerf; inside-first order with a numbered order and travel preview); **artwork tools** in the Modify group (Hatch fill, Stroke to outline, Combine regions); **SVG to extrude** (the import report's Extrude regions button); **CNC router toolpaths** (per-layer Profile, Pocket, Engrave; tool-centre paths; tabs); and a **2.5D simulation** that reads the exported G-code back in a compute worker. Files only, no machine streaming. Build order and guesses SV1 to SV22 (all RESOLVED): `design/svg-outputs/README.md`. Add plane, Part-mode screens, Assembly and the wider Construct get their design folder first, then are built.
- **2026-12-04 (owner) — Offset from the host face, approaches A and C (design approved for build; frames `offset-01` to `-04`, folder `design/offset-tool/`):**
  - **A · Face outline as reference:** a sketch on a face (`S`) brings the host face's outline into the sketch as **reference** lines and points: dashed light grey `#e9ecef`, grey corner points, locked (pickable, measurable, dimensionable; not movable or deletable), never exported, never extruded and never part of a profile. A chip above the outline reads `🔒 Reference · <feature> · <face> · linked`.
  - **Linked vs fixed copy:** on a planar face found by plane-only face naming (v1) the references are rebuilt from the same named face when the body changes upstream, and the solver re-solves. If the face is gone, suppressed, rolled back or no longer a plane, the references stay where they were as a **fixed copy**, drawn amber `#e3b341`, with the chip `⚠ Fixed copy · face not found · not linked`; dimensions to them still hold.
  - **C · Dimension to a reference:** the Dimension tool accepts a sketch line plus a reference edge or point (either order). The distance is typed in the dialog (`Distance`, `From`, `To`, `Kind Driving | Reference`) with a live preview, or dragged on desktop. A driving dimension is a normal planegcs distance constraint with the reference geometry fixed, so only the sketch side moves.
  - **Mesh mode** (still disabled in the Mode menu): the outline comes from the mesh boundary and feature edges as fixed polylines, never linked.
  - **Offset tool** (`sketch-tools-04`) is unchanged; taking a reference line as its source (approach B) is a later step.
- **2026-12-04 (owner, approved 2026-12-03 from the desktop mockups) — Hard-surface view cube, menu transparency, wider grid, cube drag fix (built):**
  - **View cube look:** tight flat chamfers on every edge and corner (`CUBE_FACE_CHAMFER` 0.07 of the half extent, about 3.5% of an edge, tighter than the mockup's 6%); faces stay planar graphite with the axis-tinted outline on the inset face; chamfer facets are a dim metal that lightens only where they face the key light (upper left, toward the viewer), capped well below the mockup's highlight. The full face square stays the click target, so a click on a chamfer still picks the nearest face, edge or corner view.
  - **Cube drag follows the hand:** dragging right turns the cube's near face to the right (the left face comes into view) and dragging down tips the top toward you; the camera turns the opposite way. Sideways drags turn about world Z (no roll) unless the view looks straight along Z, then about the screen vertical; up/down drags turn about the screen horizontal. Rate: one radian per 36 px (the cube's on-screen half size), so the grabbed point keeps pace with the pointer. The canvas orbit now uses the same turn (see the 2026-12-04 orbit direction entry in this section).
  - **Menus and panels:** floating menus, panels, dialogs and flyouts are 20% transparent by default with an 8 px backdrop blur (saturate 1.15); the rails, bottom tabs, status pill, rail sliders and pull tabs and the view-cube fan stay opaque. **Settings → APP → Appearance** has a **Menu transparency** slider (0 to 40%, step 1, live preview) and **Reset to default** (20%), stored on this device only (`localStorage` key `3da.ui.menuTransparency`), not in the project file.
  - **Grid:** the sketch-plane grid in the 3D view now runs on behind the menus: minor lines out to 240 mm (fewer at very small grid sizes), 50 mm major lines and the axes out to 1,500 mm, all easing out toward the horizon.
- **2026-12-03 (owner) — Mesh Mode (frames `mesh-mode-01` to `-06`, approved with every guess below; in the build queue (designed means build, owner 2026-12-04; `AGENTS.md` §2 step 8), shipped as its own lazy chunk, `design/mesh-mode/README.md`):**
  - **Mode:**
    - **Switch:** superseded 2026-12-04 by the Mode drop-down (`mode-dropdown-01` to `-03`): Mesh is its third row, in the same top-of-rail slot.
    - **What it edits:** mesh bodies only: new primitives, imported STL / 3MF, and converted copies.
    - **Solids:** shown dimmed (about 30%), locked and not pickable. No booleans between mesh and solid.
    - **Leaving:** leaving with an unapplied tool asks Apply / Discard.
    - **Status pill:** reads `<Project> · Mesh · <Tool>`.
    - **Bodies:** a mesh body has no tab of its own; it is an Outliner row, not on the timeline.
  - **Convert:** `Convert Part N to mesh…` (from the empty-state card, the Outliner row menu or the canvas menu) makes a mesh **copy** from the current tessellation. The solid is untouched. The copy cannot go back to a solid or export STEP.
  - **Empty state:** a hint card (not a dialog) when no mesh body exists; only Add is live.
  - **Select panel:**
    - Sits under the status pill: `Body · Vertex (1) · Edge (2) · Face (3)` and an `X-ray` toggle (off by default; when off, only elements visible from the camera can be picked).
    - The modes are exclusive, in Mesh mode and in Part mode alike (Part uses the same one-mode bar; owner decision 2026-12-04). `Tab` toggles Body and the last sub-element mode.
    - Switching mode converts the selection the Blender way.
  - **Selecting:**
    - Click selects, Shift+click adds, Ctrl/Cmd+click toggles, click on empty space clears, and Ctrl+A selects all in the current mode.
    - Box select works as in Part mode.
    - In Edge mode, Alt+click selects an edge loop and Shift+Alt+click adds one.
    - Imported STL faces select as single triangles.
  - **Looks:**
    - **Selection:** turquoise; hover is white with a soft halo.
    - **Vertex dots:** 3 px dark with a light ring; 5 px turquoise when selected.
    - **Edges:** a selected edge is 3.6 px turquoise.
    - **Faces:** a selected face has a turquoise fill (42%) and outline; face-centre dots mark the faces.
    - **Wire overlay:** on by default.
    - **Info label:** for example `Face N · quad · 256 mm² · normal +Z`, plus a count chip.
  - **Move:** `G` moves the selected elements with the existing gizmo at the selection centre. Rotate and Scale stay disabled.
  - **Tools:**
    - **Left rail:** Add, Extrude, Subdivide, Merge, Delete. Inset, Bevel, Loop cut and Bridge are dimmed as coming later.
    - **Enabled by selection:** Merge needs 2+ vertices, Extrude 1+ face, Subdivide a face or an edge. A disabled tool shows a tooltip, for example `Extrude: select a face first`.
  - **Add (`Shift+A`):**
    - Cube, Sphere (UV), Cylinder and Plane. Cone and Torus are later.
    - Click the grid or a face to place, drag to size (type a number to set it). Segment counts are in the slide-out panel.
    - Defaults: Sphere 16 × 8, Cylinder 16, Cube and Plane 1 × 1. The new body is `Mesh N`.
  - **Extrude (`E`):**
    - Panel: Distance, Direction `Normal | Z`, Faces `Region | Each`, and the result counts.
    - Preview: turquoise for the moved face and the new walls; an orange drag arrow with the distance.
  - **Subdivide (no key):** splits faces into 4, or splits edges at their midpoints. Panel field `Cuts` (default 1).
  - **Merge (`Alt+M`; `M` stays Measure):** At centre, At first, or By distance (0.01 mm).
  - **Delete:** a vertex or an edge removes its faces; a face removes only the face.
  - **Mesh tool card:** a left slide-out panel with a context line, values and one ✗ Cancel / ✓ OK pair, and no tool-name heading. One ✓ OK is one undo step.
- **2026-12-03 (owner) — Planned sketch tools, wider SVG and motion approved:** the 12 frames (`sketch-tools-01` to `-06`, `svg-wider-01` to `-03`, `motion-01` to `-03`) are approved with their stated guesses, including the Shapes and Modify rail flyouts, elliptical arcs imported as splines, offset with no live link, and linear-only in-betweens. **Build status:** **wider SVG import and export (`svg-wider-01` to `-03`) are built** (2026-12-05 after the hold lifted); **the sketch tools and motion are in the build queue** (designed means build, owner 2026-12-04). The details below are the approved design:
  - **Sketch tools** (`sketch-tools-01` to `-06`): two new left-rail groups, **Shapes** (Polygon `P`, Ellipse `E`, Spline `S`) and **Modify** (Offset `O`, Trim `T`, Mirror `M`), each a flyout on the rail button; the right-rail `Spline` button starts the same Spline tool. Every tool uses the §5 popup rules (size, location, options, ✗ Cancel and ✓ OK, the tool stays on).
    - **Polygon:** regular only, 3 to 64 sides (Up / Down changes them), made of lines with equal-length and on-circle constraints; Fit is Inscribed (radius to a corner) or Circumscribed.
    - **Ellipse:** Center + axes (a Corner box type is the second option); a native ellipse in the solver and the kernel bridge is an open build question, and until then it would be a spline.
    - **Spline:** Through points (default) or Control points, Closed Off / On, an optional curvature display; an open spline is an open path like an arc; a closed one forms a profile.
    - **Offset:** clicks one piece or its whole connected loop (Chain), Side Outside / Inside, Corners Round / Sharp, Keep original Yes; the result is plain new geometry with no live link (a linked offset needs a solver constraint that does not exist).
    - **Trim:** clicks the piece between two crossings to remove it; Shift (or the Extend mode) extends instead; constraints on a removed piece go with it, kept pieces keep theirs, a coincident is added at each cut; one undo step.
    - **Mirror:** shapes first (click, Shift+click or box), then any line or axis; Keep original Yes; Keep symmetric Yes adds the existing symmetric constraint for each node and its copy.
  - **Wider SVG** (`svg-wider-01` to `-03`; all built 2026-12-05; current behaviour in `ARCHITECTURE.md` §18 item 19): **Export:** **What** (`Active sketch`, `All visible sketches`, `Selection`), **File name**, **Units** (`mm`, `in`, `px`), **Curves** (`Native` writes `<circle>`, `<path A>`, clamped Catmull-Rom cubic Bezier splines `<path C>`, and `<ellipse>` once an ellipse entity exists; `Polylines` flattens curves to `<polyline>`), **Construction** (`Omit`, `Dashed`, `Own layer` hidden `<g id="construction" display="none">`), **Layers** (`One group per sketch` with safe unique `<g id>` + `data-name`, or `Flat`), **Stroke width** (`0.25 mm` default), and **View box** (`fit to geometry + 2 mm`). **Import:** the import dialog shows a Found summary and the Curves segment gains **Auto** (default: a 3-point arc when the curve is a circle, lines for straight/polyline-like pieces, and a spline for the rest), whole `<ellipse>` elements import as closed splines (or polylines in `Arcs + lines`), elliptical path arcs become splines, `<use>` and `<symbol>` expand with `Expand | Skip` (default `Expand`), polygons and polylines become lines; clip paths, masks, text, images, foreignObject and stylesheet/CSS transforms are listed in a post-import report (`Copy report`, `Done` / `Esc`); imported entities stay selected and `Ctrl+Z` undoes the import in one step.
  - **Motion** (`motion-01` to `-03`; the 3D view keeps today's flat look): a **Motion** button at the foot of the left rail (above Features) opens a bottom panel with Play / Pause (`Space`), step (Left / Right, 0.1 s), Home, Loop, speed 0.5×, 1×, 2×, the time, and one track per joint with keys (diamonds); linear in-betweens only at first. The **Joint** tool sits on the Part rail: Type Fixed, Revolute (one angle) or Slider (one distance); Part A stays and Part B moves; the axis comes from a picked edge or face; limits Off / On; Pose now is a live test. A Joints list in the Features panel has a pose slider and a key button (◆) per joint; with no keys the pose is only saved. Joints and keys are not rebuild steps in the Features list. Ball, cylindrical and planar joints, gears, loops and contact are later. The document has no pose or time concept today, so where this data is stored is decided in `ARCHITECTURE.md` (§19) before any code.
- **2026-12-02 (owner) — Desktop slices, look and guesses:**
  - **UI look:** keep the current look (graphite theme, radius, density, panels, icons); review it after the viewport depth change.
  - **Viewport depth:** soft shadows under parts, ambient occlusion with a subtle floor gradient, and stronger lighting and edge contrast.
  - **3D view is a camera state, not a mode.** Sketch / Part is the mode switch. Part-mode screens and the Files and Settings design list come after the desktop slices.
  - **Confirmed as built:** snap tolerances 1° (H / V / ⊥) and 2° (arc tangent), glyph hold 450 ms, open-sketch thickness centred, canvas scale 4 px per mm, FOV 50°, unitless STL read as mm, About in More. The desktop guesses in `ARCHITECTURE.md` §18 items 13–22 are confirmed as built.
  - **Defaults for skipped answers (RESOLVED 2026-12-05 by the project agent, self-approve rule; `AGENTS.md` §5):** Assembly stays disabled with a reason; tags show for the active sketch and hide in Model mode; Construct (beyond `K`) and Spline stay disabled with a reason; glyphs are visible but not tappable while a drawing tool is active; the feature list and the timeline are one panel; Files and Settings live in the More menu.
  - **Old v1 desktop questions** (the 2560 × 1600 frame era) are closed as superseded by the 1280 × 720 v2 desktop frames and §4.
  - **Mockup rule:** every PR names its desktop frame or states a guess listed here before code; render only the frames a decision needs; frames for extrude, selection, timeline and project-files come before those areas are touched again. Enforced by the `AGENTS.md` rule and the PR template line; no CI check.
  - **Scope:** every unbuilt, hidden, missing or planned feature gets a design folder with desktop frames and stated guesses, then code; order in `AGENTS.md` §2.
- **2026-12-01 (owner) — Desktop first; phone back in scope 2026-12-05:** desktop is designed and built first. Desktop mockups are 1280 × 720, one mockup per decision, and desktop proof is `desktop-mouse` 1280 × 720 screenshots. Phone inner-screen work was parked until the owner lifted that hold on 2026-12-05: inner-screen work now has its own frames (`design/inner-screen`, 752 × 835 at 3x) and `inner-screen-touch` proof, and never changes the desktop layout. Desktop behavior still follows §4 Desktop UI/UX rules; guesses are listed in `ARCHITECTURE.md` §18.
- **2026-11-30 (owner) — Blocked-move auto-fix (Q6.1):** **Apply fix** turns a blocking dimension into a reference dimension or removes a blocking constraint; no swap offer this phase.
- **2026-11-30 (owner) — Main UI v2 shell decisions:**
  - **Complete replacement:** the main UI v2 shell replaces the old layout completely (no top rail, no thumb rail).
  - **View cube and fan placement:** the view cube and its fan sit at the **bottom right**, just left of the right rail, above the bottom tabs (`main-ui-inner-v2.png`, `desk-01-sketch-main.png`).
  - **Control mapping for the removed top rail:** `Finish sketch` becomes the `Sketch / Part` switch; `Node` and `Spline` go on the right rail (Sketch mode); `More` becomes `Settings`; the project name shows in the status pill and in `Files`; the dimension and constraint visibility toggles go under `Show`; `Outliner` opens from `Features` (and the right pull tab).
  - **Extrude dialog:** flip button on the `Direction` row; `Add / Cut` only when a body exists; `10 mm` default depth; no on-canvas depth arrow yet.
  - **Desktop reference:** the desktop frame `desk-01-sketch-main.png` (`1280 × 720`) is the v2 desktop reference.
  - **Single source of truth:** one live document per topic. No backup, copy, or superseded versions of a doc or frame in the repo (no `.bak`, `-old`, `-v3` copies). When a new doc or frame replaces an old one, it becomes the only source of truth and the old one is deleted in the same change, after merging any unique content into the live doc. Every design decision is recorded here in §15 (Decided list, dated) as it lands. Applies to every future doc or design change.
- **2026-11-30 (owner) — View cube redesign (frame `view-cube-01-rotate-lock.png`, approved):** the cube turns with the camera and the canvas shows the cube's view; tapping a face locks that view and switches to Ortho; while locked, a thumb drag on the cube still rotates freely; the fan is `Ortho | Persp` (replaces Iso), `90° CCW`, `90° CW`, `Fit`, `Look at…` (replaces Look at sketch; aims at the selection, else the origin, and the pill says `Looking at …`); Zoom (touch gestures instead) and Home are removed. Guesses made while building it are listed under Open questions.
- **2026-12-01 (owner) — Desktop number pad on field focus:** on desktop (mouse or keyboard focus), the on-screen number pad stays hidden, values are typed directly on the hardware keyboard, and a small keypad button (`24 px` minimum target, `28 × 28 px` built) opens the pad on demand; touch and pen (the phone inner screen) are unchanged.
- **2026-12-01 (owner) — Desktop behaviour is always guessed:** when a design leaves desktop behaviour open, follow desktop UI/UX conventions and record the choice as a guess here instead of waiting for an answer.
- **2026-11-30 (owner) — Desktop UI/UX rules (§4 Desktop UI/UX rules):**
  - Navigation follows **Blender**: keep middle-drag orbit, Shift+middle pan, wheel zoom. Numpad / keyboard view keys are a later option.
  - Right-click on empty canvas opens a small menu: Undo, Redo, Fit all, Leave tool, plus Paste, Toggle grid, and Toggle snap (the extra items are a 2026-12-01 guess; see Open questions).
  - Pointer shapes: crosshair while drawing, grab over a draggable node.
  - Tooltips after about 400 ms, with the shortcut shown.
  - Esc during a mouse drag cancels it and restores the geometry.
  - Smallest supported desktop window: 1024 × 640 CSS px. Minimum desktop label text: 11 CSS px.
  - Density: one all-in-one web app that auto-adjusts its layout and scale to the screen resolution (P1).
- **2026-11-29 (owner) — Sketch & view decisions:**
  - **Sketch dimensions in 3D:** hidden outside sketch editing unless **Show sketch dimensions** is turned on (in the right-rail `Show` menu). When shown, dimension leaders stay attached to the geometry they measure (projected through the 3D camera), not frozen in sketch-plane screen space.
  - **Orbit & Persp / Ortho:** empty one-finger drag on empty space (touch or stylus with no tool), middle-mouse, and view-cube drag all orbit, including from a sketch-normal view (switching to 3D view). Desktop mouse left-drag on empty space does not orbit. Switching Persp / Ortho always works, including from a sketch-normal view.
  - **Empty-canvas tap after last point:** shrinks the v2 tool dialog to a pill (`×` / `✓` / expand) while keeping the tool active; tapping the pill reopens it (`sketch-10-empty-tap-pill-v1.png`).

### Resolved guesses (built or approved; the project agent approves its own guesses, owner 2026-12-04)

- **Project images guesses (2026-12-06; RESOLVED by the project agent under the owner's self-approve rule; frames `design/project-images/` `pi-01` to `pi-05`):**
  - **PI1 (Outliner nodes):** Images are document nodes (`kind: 'image'`) under a built-in `Images` folder in the Outliner, reusing eye, lock, rename, undo and selection machinery; not tied to SVG tools, Trace or a single sketch.
  - **PI2 (Storage & formats):** Image bytes are stored unchanged in the `.3da` zip as `images/<id>.<ext>` (and OPFS attachments), PNG / JPEG / WebP only. SVG is rejected as an image (scripts; use `Import SVG…`), and EXIF / metadata blocks are stripped on import.
  - **PI3 (Caps):** 25 MiB per image, 50 megapixels decoded, 24 images per project; the `.3da` archive cap rises from 50 MiB to 150 MiB when it carries images.
  - **PI4 (Placement & defaults):** Place on any base plane, offset plane or planar face (planar face sources follow rebuilds; a vanished or non-planar face switches the chip to amber `Fixed placement`). Default size uses 96 dpi until scaled; default opacity is 60%.
  - **PI5 (Entry points):** Canvas drag-and-drop, `Files › Import › Image…`, `+ Add image` on the `Images` folder row, and Command search (`Place image`); no rail button.
  - **PI6 (Two-point scale):** Click two points on the image and type the real distance; one undo step; sets `mmPerPixel` for that image only.
  - **PI7 (Isolation & lock):** Images never export (SVG, STL, 3MF, STEP, G-code) and never participate in profiles or snapping; they can be picked for Scale or Remove only when unlocked.
  - **PI8 (Missing bytes):** Opening a project whose image bytes are missing or undecodable keeps the node with an amber `Image missing` row while the rest of the model still opens.

- **Add plane guesses (2026-12-06; RESOLVED by the project agent under the owner's self-approve rule; frames `design/add-plane/` `plane-01` to `plane-04`):**
  - **AP1 (Scope):** Add plane ships first in `design/add-plane/`; construction axes and points ("Construct beyond `K`") remain separate in a later design folder.
  - **AP2 (Document nodes):** Added planes are document `PlaneNode`s (like `XY`, `XZ`, `YZ`), not timeline feature rows; creation is one undo step.
  - **AP3 (Angle mode):** `PlaneSource` gains an `angle` source referencing a plane or planar face, a coplanar hinge (solid edge, sketch line, or `X`/`Y`/`Z` base axis), and `angleDeg` with flip.
  - **AP4 (Face rebuilds & warning):** Planes anchored to a planar face follow upstream rebuilds (plane-only face naming); if the face vanishes, is suppressed, or stops being planar, the plane keeps its last pose as an amber `⚠ Fixed placement · face not found · not linked` (`offset-04` style) and recovers if the face returns.
  - **AP5 (Entry points):** New sketch `+` picker (`Add plane…`), Outliner `+ Plane` action, and Command search (`Add plane`); no rail button.
  - **AP6 (Move):** Existing `Move` (`G`) moves construction planes and keeps/updates their pose cleanly.
  - **AP7 (No export):** Construction planes are visual/sketching aids only and never export (SVG, STL, 3MF, STEP, G-code).

- **Wider SVG export guesses (2026-12-05, built; frame `svg-wider-03`):**
  - Sketches on faces or offset planes export in their own 2D sketch coordinates (`xMm, yMm`, Y flipped to SVG down) rather than projecting 3D planes, keeping 2D profiles undistorted for laser/vector workflows.
  - Dimensions and constraints are not exported because SVG export outputs 2D vector geometry rather than parametric annotations.
  - Reference (`reference: true`) host-face outline entities are never exported and are excluded from `Selection` eligibility and dialog entity counts, matching Offset Approach A (`never exported`).
  - `Native` converts multi-point splines (`>= 3` control points) to clamped Catmull-Rom cubic Bezier `<path d="M … C …">` segments passing through all control points (`2` points emit `<line>`); `Polylines` flattens circles (64 segments), arcs, and splines to `<polyline>`, giving crisp curves in Native and deterministic segments in Polylines without new dependencies.
  - `Construction` defaults to `Omit` (matching existing export so clean profiles export by default); `Own layer` places all construction geometry into one top-level `<g id="construction" display="none">` so XML `id`s stay unique across multi-sketch exports and includes its bounds in the viewBox so unhiding the layer in an SVG editor does not clip geometry.
  - `Layers` defaults to `One group per sketch` in the dialog (`sketchesToSvg`), sanitizing sketch names into unique valid SVG `id`s with `data-name` preserving the raw sketch name (`sketchToSvg` defaults to `flat` for existing single-sketch callers).
  - Default export file name uses the project name when multiple visible sketches are exported, or the active/first sketch name for single-sketch export.

- **Inner-screen layout (2026-12-05, RESOLVED by the agent under the self-approve rule; frames `inner-01` to `-03`, `design/inner-screen/`):**
  - Off the crease: every interactive control, bar, menu and panel sits in one half, 8 px clear of the crease (half the window width); the status pill is read-only and stays centred.
  - The Part-mode selection filter bar moves to the right half on the inner screen (top 52 px, 8 px left of the right rail, two right-aligned rows); touch hides its `Select` label and key badges (`inner-01`, built).
  - Touch targets: 44 × 44 CSS px minimum on a coarse pointer (WCAG 2.5.5), by an invisible hit extension when the drawn control is smaller, or by growing the control when extensions would overlap; the bottom tab strip is 46 px tall on touch (built).
  - Long-press = right-click: 450 ms (same as the glyph hold), at most 8 px of travel, ring from 150 ms, no menu while a drawing tool is on; the menu opens above the finger, centred on it, clamped inside the finger's half and the window (`inner-02`, built).
  - Panel rule v2 on the inner screen: tool panels in the left half beside the left rail, the number pad in the right half, `✓ OK` applies and closes, system Back = `✗ Cancel` (`inner-03`, built).
  - Constraint glyphs on the inner screen: a 44 × 44 hit area on touch and pen with no tool on; the hold menu shifts sideways to stay in the glyph's half of the fold and clear of the rails, with 44 px Delete and Swap buttons; Dimension and drawing tools still let taps through (built 2026-12-05, checked by `inner-screen-trace-glyph.spec.ts`).
- **Offset from the host face guesses (2026-12-04, all RESOLVED by the agent under the owner's self-approve rule, frames `offset-01` to `-04`):** G1 references are locked construction geometry (dashed), never exported, extruded or used in a profile; G2 the distance is typed in the dialog in the display unit with a live preview, plus drag on desktop; G3 the planned Offset tool still makes new geometry and keeps the original; G4 a reference link survives rebuilds only on planar faces (plane-only face naming v1), otherwise a fixed copy with a warning chip; G5 Mesh mode uses fixed mesh boundary and feature-edge polylines with no link. Build guesses: references live in the sketch as `reference: true` entities created when the sketch opens on a face; a dimension between a sketch line and a reference point or line is a point-to-line distance with the reference fixed. Build guess (C, RESOLVED 2026-12-04): a distance between a sketch line and a reference line also adds a parallel constraint when the two are not already parallel, so the typed distance is the same along the whole line.
- **Solid tools (2026-12-04; frames `solid-01` to `-10`, `design/solid-tools/`; the owner approved the build on 2026-12-04; **RESOLVED 2026-12-04: the owner kept the Q1 to Q27 defaults and approves the builder's guesses, so Q28 onward are resolved at their defaults too**):**
  - Card and preview guesses: Boolean shows the whole result as the translucent turquoise ghost over the unchanged bodies (panel v2); one OK adds one timeline row and one undo step; Extrude's Result row stays as the quick path; Union of non-touching bodies applies with a warning (compound result).
  - **No Boolean between a mesh and a solid** (guess, matches the approved Mesh Mode rule); convert the solid to a mesh copy first.
  - Keys are bound only when the tool is built and listed in §14 (Part mode only): `X` Split is built and bound; `B` Boolean and the rest are added when built.
  - **Split guesses (2026-12-04, built; frame `solid-06`; panel v2 since 2026-12-05):**
    - Splitting tool supports `Plane` on the base planes `XY | XZ | YZ` (default `YZ`, offset `0 mm`); `Face` and `Body` segments stay dimmed ("coming later").
    - One `Split` button sits on the flat Part left rail after `Boolean` (`solid-01`; the four-group menus were dropped 2026-12-05 in favour of the flat rail); disabled tooltip reads `Split body: needs a body`; shortcut `X` runs in Part mode only.
    - Panel v2 (2026-12-05): the live preview is the **whole result (both pieces, or the one kept)** as the translucent turquoise ghost over the unchanged body, from the tool-preview slot (`rebuild.toolPreview`); the numbers in the card come from the normal preview lane. Enter / `✓ OK` applies one `Split N` row and returns to Select; Esc / `✗ Cancel` discards with no row. A side A / side B orange tint, the translucent plane sheet and the on-canvas orange drag arrow stay deferred (they need `packages/render` changes).
    - Result body ids are `<feature id>.A` (positive normal side) and `<feature id>.B` (negative normal side); `Keep` (`Both | A | B`) drops the unkept side in the same feature; applying Split replaces the consumed source `BodyNode` in the Outliner with `<name>` (`.A`) and `<name> (2)` (`.B`) (or one kept body) in one undo step and one `Split N` timeline row.
    - A plane that misses the body reports `plane does not cross the body`, blocks `OK` (via both a synchronous AABB check and kernel validation), and keeps the last-good solid on rollback.
    - Re-edit (2026-12-05): double-click the `Split N` row (or one of its pieces in the 3D view) reopens the card with the turquoise preview. Only `Plane` and `Offset` can change; the Body and `Keep` stay fixed (changing them would add or remove result bodies that later features may use), so those controls are disabled. OK writes one `Split N` update (one undo step, no new row, bodies untouched); an OK with no change adds no undo step; Esc keeps the row. OK waits for the newest preview rebuild and applies only if the kernel reports the plane still cuts the body.
  - Q1. Group the 14 tools into Create / Modify / Combine / Pattern with Extrude direct? Default: yes.
  - Q2. Group buttons keep a fixed icon, or show the last used tool's icon? Default: fixed.
  - Q3. Keys: B Boolean, X Split, Shift+F Fillet, Shift+C Chamfer, S New sketch on selection; Hole and others via Command search only? Default: yes.
  - Q4. Is a Boolean tool body consumed by default (Keep tools Off)? Default: yes, Fusion default.
  - Q5. Union of bodies that do not touch: allow with a warning (compound), or block? Default: allow with a warning.
  - Q6. Booleans take one target; should Subtract allow several targets later? Default: later.
  - Q7. Mesh Boolean: use manifold-3d (Apache-2.0, lazy chunk in the Mesh module; the real gzipped size is measured in the PR that adds it) and add the Apache-2.0 licence entry? Default: yes.
  - Q8. Mesh Boolean runs in a worker always, even on small meshes? Default: yes.
  - Q9. A mesh that is not watertight cannot be Boolean-ed; offer Repair (fill holes, weld) in v1? Default: no, show open-edge count only.
  - Q10. Merge coplanar triangles back after a mesh Boolean? Default: no, later.
  - Q11. Sketch on face on faces of Boolean / Split / Fillet results: block, or match them to an earlier feature's face? Default (2026-12-04, guess): match a planar face by its plane to a role-tagged Extrude / Cut face and store that reference; block with "face has no stable reference yet" when nothing matches (`ARCHITECTURE.md` §18 item 28).
  - Q12. A body alone selected: dimmed with "pick a face", or auto-pick the largest planar face? Default: dimmed.
  - Q13. Auto Look at plane when a sketch starts, with a Settings toggle? Default: on, toggle later.
  - Q14. Show the source face outline as read-only reference in the sketch? Default: yes, dashed white.
  - Q15. Split: plane default, Face and Body tools extend past their edge by default? Default: yes.
  - Q16. Split by a sketch curve (extrude-and-split): v1 or later? Default: later.
  - Q17. Body ids after a split are "<feature id>.A / .B"? Default: yes.
  - Q18. Pattern bodies only in v1; patterning features (Hole etc.) later? Default: yes.
  - Q19. Fillet default radius 3.00 mm; Variable radius later? Default: yes.
  - Q20. Chamfer shares the Fillet card with Equal / Two distances / Distance + angle? Default: yes.
  - Q21. Build order in `design/solid-tools/README.md` (Boolean, Sketch on face, Fillet + Chamfer, Hole, Split, Shell + Draft, Pattern + Mirror, Revolve + Sweep + Loft, Mesh Boolean)? Default: yes.
  - Q22. Design folder name `design/solid-tools/` and one feature module per tool (`features/boolean`, `features/fillet`, …)? Default: yes.
  - Q23. Where does Hole get its placement points (click on face, or sketch points first)? Default: click on a face; sketch points later.
  - Q24. Do these tools need 3MF / STEP changes? Default: no.
  - Q25. Hole (frame `solid-09`): Type Simple first, with Counterbore and Countersink rows added in the same tool? Default: all three in v1, Simple selected.
  - Q26. Hole default diameter 6.40 mm (M6 clearance) and Depth Through all? Default: yes.
  - Q27. One Hole feature cuts all its points as one timeline row and one undo step, with the points stored in the face's plane? Default: yes.
  - Q28. Revolve (frame `solid-10`): default angle `360.00°` with `Full | One side | Two sides` (`One side` sweeps one angle with a direction flip; `Two sides` adds a second angle)? Default: yes (`360.00°`, `Full` selected).
  - Q29. Revolve axis choices: accept any sketch or construction line, or quick-pick `X / Y / Z` base axis chips in the card (blocking profiles that cross the axis)? Default: yes.
  - Q30. Revolve key binding: no default keyboard shortcut in Part mode (`R` stays Rectangle in Sketch mode; open from the `Create` group or Command search)? Default: yes, no key binding.
  - Q31. Face roles for revolved faces under the approved plane-only naming (`ARCHITECTURE.md` §18 item 28): planar end caps of a partial revolve (`< 360°`) get `cap:start` and `cap:end`, while curved revolved faces get no stable face role yet (sketch-on-face dims with "face has no stable reference yet")? Default: yes.
  - Q32. Revolve Operation (`New body | Join | Cut`, matching Extrude), closed profiles only in v1 (open-profile thin/surface revolve later), and one ✓ OK adds one `Revolve N` timeline row and one undo step? Default: yes.

  - **Orbit direction: the model follows the pointer, on the canvas and on the cube (2026-12-04; RESOLVED, the owner reported that dragging left turned the cube right, and the project agent approves its own desktop-convention guess):** a middle-drag on the canvas (and a one-finger or pen drag on touch) used to move the camera with the pointer, so the model turned the opposite way to a drag on the view cube, which was fixed on 2026-12-03 to follow the hand (`5e049cb`). Both now use one turn (`orbitCameraWithPointer` in `@3da/core`): dragging **left** turns the model's near side left, **right** turns it right, **down** tips the top toward you, **up** tips it away, like Blender, Fusion 360 and Onshape; sideways turns about world Z (no roll) unless the view looks straight along Z, then about the screen vertical. Rates: canvas `0.005` rad/px (about 1 rad per 200 px), cube `1/36` rad/px (the grabbed point keeps pace with the pointer). The earlier canvas orbit also turned about the world Y axis, which rolled the Z-up model; that is gone. Test: `e2e/journeys/matrix/view-orbit-direction.spec.ts`.
  - **Line live field placement (2026-12-04; RESOLVED, the owner approves the builder's guesses):** while drawing a Line, the live `L` field sits beside the segment on its screen normal (above it, or to its left when the line is vertical) and the `∠` field on the opposite side, at least half the field's width plus 12 px away, so neither field ever covers the line or its end point; a horizontal line keeps the earlier spots (`L` 24 px above, `∠` 26 px below the midpoint).
  - **Revolve canvas look (2026-12-04; RESOLVED, built, frame `solid-10`):** while the Revolve card is open the canvas shows the picked base axis as an orange dashed line, an `Axis · Y axis` label at its top end and an angle pill (`360.00° · Full`, `180.00° · One side`, `a° / b° · Two sides`) under it; a sketch-line axis shows the two pills at the top of the bodies.
  - **Revolve build guesses (2026-12-04; RESOLVED):**
    - Axis selection & crossing check: when a sketch opens Revolve, default axis picks the first non-perpendicular construction line, else first eligible `X / Y / Z` base axis (`Z` preferred on `XZ`/`YZ`, `Y` on `XY`), else first sketch line; axis lines or base axes must lie coplanar with the sketch plane (within `1e-4` mm / `1e-6` rad) and cannot cross the profile bounds; profiles touching the axis on an edge or vertex are allowed.
    - Angle modes & partial caps: typing a value `< 360°` while `Full` is active automatically switches to `One side`; `Flip` reverses sweep sign; `Two sides` keeps `angleDeg` and `angle2Deg` independent; partial revolves tag planar start/end cap faces `cap:start` and `cap:end` (disambiguating coplanar `180°` caps by nearest centroid) while curved faces carry no stable role.
    - Operation defaults & live preview: `Operation` defaults to `New body`, disabling `Join` and `Cut` until at least one existing solid body exists; live volume estimates use Pappus's theorem locally alongside `rebuild.preview`, keeping the last good solid on failure.
    - Packaging: `features/revolve` (`RevolvePanel`, `applyRevolve`, math) builds into its own lazy `revolveFeature` chunk and is preloaded idle (`1800 ms`) alongside `Extrude`, keeping initial-load JS well below `512,000 B`.

  - **Sketch on face guesses (2026-12-04; plane-only face naming RESOLVED 2026-12-04, approved for v1; the rest RESOLVED by the agent):** plane-only face naming (`1e-6` rad normal, `1e-4` mm offset) tagging `Extrude` and `Cut` planar faces with `cap:start`, `cap:end`, and `side:<sketch entity id>`; up to 4 rebuild convergence passes when upstream `Extrude` / `Cut` / `Move` changes shift downstream face-based sketch planes; key `S` creates a sketch on the selected face in Part mode only (unbound in Sketch mode / reserved for Spline); right-click `New sketch on face (S)` added on face selection; projected source boundary drawn as dashed white `#e9ecef` SVG reference outline; broken/suppressed/rolled-back source plane shows both the `Sketch plane` error strip and warning `StatusPill`; `Change…` plane re-pick UI deferred to a follow-up.
  - **Hole guesses (2026-12-04; RESOLVED 2026-12-04, the owner approves the builder's guesses):** `Simple` / `Counterbore` / `Countersink` defaults: diameter `6.40 mm`, depth `Through all` (fallback `Distance` `10.00 mm`), counterbore `11.00 × 6.00 mm`, countersink `12.00 mm × 90°`; if a single tagged planar face is already selected when opening Hole it pre-fills the face, and clicking any tagged planar face before placing the first point switches to that face while subsequent clicks must stay on the same face (removing all points unlocks the face again); placed point chips (`Point N`) toggle inline `Point X` / `Point Y` numeric fields for exact entry alongside live canvas hover `X / Y` readout and white dashed circle preview; `solidHole.ts` uses `makeCylinder` + `revolution` (`0.25 mm` over-cut above the entry face, `bboxDiag + 20 mm` min `50 mm` for `Through all`) and modifies the target solid in place keeping `target.featureId` and carrying planar face roles; Hole enables on the Part rail and in Command search (no shortcut) whenever at least one solid/extrude exists, and loads `HolePanel`, `HoleCanvasOverlay`, and apply logic from a separate lazy `holeFeature` chunk preloaded after `1.8 s` idle (live real OCCT cut preview replaces the frame's orange dashed bore lines).
  - **Fillet and Chamfer guesses (2026-12-04; RESOLVED 2026-12-04, the owner approves the builder's guesses; the orange `R` canvas label and turquoise preview bands from `solid-07` were added 2026-12-04 (Chamfer shows `D` plus the second distance or angle)):** the Fillet `Variable` radius toggle renders disabled with tooltip (`"Variable radius: coming later"`); Chamfer shares the card (`Equal`, `2 dist.`, `Dist. + ∠`) and resolves asymmetric distances and angles against `roleA`'s tagged face; tangent-chain continuation uses a `1°` G1 tangent check with a `1e-4 mm` shared-vertex tolerance across the solid's edges; edges without two adjacent role-tagged faces show as unpickable with tooltip/warning `"Edge has no stable reference yet"`; `Shift+F` (Fillet) and `Shift+C` (Chamfer) are bound in Part mode only; editing a `Fillet` or `Chamfer` timeline row reopens its card; failed rebuilds keep the last good solid and mark the failed timeline row with a warning state and message while keeping `FakeKernel` volume-delta estimation aligned with the OCCT worker.

  - **Wider SVG import build guesses (2026-12-05; RESOLVED, built, frames `svg-wider-01` and `svg-wider-02`):**
    - `Ellipses` segment shows `Ellipse` disabled (`Needs the Ellipse sketch tool`), defaults to `Spline`, and imports whole non-circular `<ellipse>` elements as closed splines (or polylines when Curves is `Arcs + lines`) because no native ellipse sketch entity exists yet.
    - Splines draw as polylines through their control points on the 2D canvas, are pickable, and sample into line segments in closed-profile detection (standalone closed splines and mixed loops) so closed spline loops extrude cleanly without breaking OCCT.
    - `<use>`/`<symbol>` expansion resolves internal `#id` targets via an element ID map (`el.children`, avoiding `getElementById`/`querySelector`) applying `x`/`y`, `transform`, and `<symbol>` `viewBox`, and counts missing or cyclic references as skipped `<use>`.
    - The post-import report is a non-modal bottom-centre card (`Copy report` copies plain text, `Done` or `Esc` closes) keeping imported curve entities selected for Move and single-step `Ctrl+Z` undo.
    - The import dialog preview draws the parsed shapes in turquoise `#2ec4c6` on the dark panel (it used the near-black export stroke and was unreadable).

  - **SVG outputs step 1 build guesses (2026-12-05; RESOLVED, built, frames `svg-out-01`, `svg-out-02`):**
    - Only built machines appear in the Machine segment (no inert buttons): `Laser`, `Pen plotter`, `Drag knife` and `CNC router` are all built.
    - The Kerf row is omitted until 2D offsets land in step 4.
    - Canvas strokes keep default colours while sketching and tint each entity by its layer colour only while `Export for machine` is open; while it is open the selection glow and profile tags are hidden so the layer colours and order badges read clearly.
    - Sketch Y up stays Y up with machine origin at sketch `(0, 0)`, emitting `G21` (mm) and `G90` (absolute).
    - Controller posts: GRBL, Smoothieware, and LinuxCNC scale laser power `S0–1000` and emit `G2`/`G3` arcs (circles as two `G3` arcs); Marlin scales `S0–255` and flattens arcs/circles/splines at `0.01 mm` chord tolerance. Pen plotter servo commands use `M3 S<n>` (GRBL/LinuxCNC), `M280 S<n>` (Smoothie), and `M280 P0 S<n>` (Marlin).
    - Settings are saved on `ProjectDocument.machineExport` via an undoable command; the last used machine kind persists on-device in `localStorage` (`3da.ui.lastMachineKind`).

  - **SVG outputs step 2 build guesses (2026-12-05; RESOLVED, built, frame `svg-out-04`):**
    - `Left out` row in `SvgImportReport` and `Copy report` text distinguishes standalone single-segment lines (`open line`) from multi-segment chains/arcs/splines (`open path`), omitted when nothing is left out — keeps the report clean for closed-only imports while naming open geometry accurately.
    - `Extrude regions` sits next to `Copy report` as the primary turquoise action when at least one closed region exists (and `Done` turns secondary) — highlights the direct SVG-to-3D path without adding extra dialogs.
    - `ExtrudePanel` adds only an optional header subtitle (`Sketch N · R regions (H holes) · from <file name>`) and a `Regions` row (`All closed | Pick`, default `All closed`) when opened from an SVG import — leaves standard Extrude layout untouched.
    - Optional `profileIds?: NodeId[]` on `ExtrudeFeature`/`CutFeature` stores picked outer region ids only in `Pick` mode and is omitted in `All closed` (`profileId: null`) — preserves `.3da` schema v1 compatibility and existing Extrude behavior.
    - `prepareKernelInput` combines `profileIds` into a single `KernelProfile2D` and overlapping loops keep Extrude's existing separate-outer-region fuse and kernel warning behavior — reuses existing even-odd nesting and OCCT paths without duplicating solid logic.
    - `ExtrudeRegionsOverlay` draws even-odd projected region fills on the canvas and routes `Pick` clicks/hover through `ModelSelectLayer` — reuses existing canvas projection and keeps `ExtrudeDepthHandle` draggable.

  - **SVG outputs step 3 build guesses (Hatch fill; 2026-12-05; RESOLVED, built, frame `svg-out-03`):**
    - A `Modify` button joins the sketch left rail and opens a flyout listing only built tools (`Offset`, `Hatch fill`, `Stroke to outline` and `Combine regions` now; Trim and Mirror appear when built, no inert entries). No single-key shortcut; `Hatch fill` is in command search.
    - Hatch fill picks closed regions of the active sketch by hover and click (click again to unpick, several allowed; holes by even-odd nesting). Spacing defaults to `1.50 mm` (minimum `0.10`), Angle `45°`, Cross-hatch `Off` (`On` adds a set at angle + 90°), Outline `Keep`, Put on `Same layer`.
    - Hatch lines clip against regions flattened at `0.05 mm`, preview live in turquoise, and are added as plain line entities in one undoable command. `Outline: Remove` deletes the picked region's boundary only where it is not shared with another region. `Put on: New layer` makes a layer `Hatch` with intent `Engrave`.
    - Over `20,000` segments an inline warning shows and `OK` is disabled (a guard against freezing the canvas).
  - **SVG outputs step 3 build guesses (Stroke to outline; 2026-12-05; RESOLVED, built, frame `svg-out-07`):**
    - `Stroke to outline` joins the `Modify` flyout after Hatch fill (no shortcut; in command search). Hover highlights a whole chain of the active sketch (entities joined end to end within `0.01 mm`; a circle or closed chain is one loop); click picks or unpicks, several allowed.
    - Width defaults to `1.00 mm` (minimum `0.05`), Join `Round` (miter limit 2), Caps `Butt` (no effect on closed loops), Original `Keep`, Put on `Same layer`. `Put on: New layer` makes a layer `Outline` with intent `Cut`.
    - The result is closed loops of short line entities (curves flattened at `0.01 mm`) in one undoable command: an open chain gives one loop, a closed chain an outer and an inner loop. Over `20,000` segments an inline warning shows and `OK` is disabled.
    - Offsetting uses `clipper2-ts` `3.0.0` (BSL-1.0, SV5 and SV6), pinned and imported only in the lazy `features/svg-outputs` chunk; the licence check allows `BSL-1.0`.
    - While Hatch fill or Stroke to outline is open, the passive `Open shape · drag end to close` pill tip gives way to the tool's own hint.
  - **SVG outputs step 3 build guesses (Combine regions; 2026-12-05; RESOLVED, built, frame `svg-out-08`):**
    - `Combine regions` joins the `Modify` flyout after Stroke to outline (no shortcut; in command search). Closed regions are hover-highlighted and picked or unpicked by click like Hatch fill (holes by even-odd nesting); a numbered badge shows the pick order and two or more picks enable `OK`.
    - Operation `Union` (default), `Subtract` (region 1 minus every later region) or `Intersect` (the common area), by Clipper2 even-odd booleans. Original `Keep`, Put on `Same layer`; `Remove` deletes only boundaries not shared with an unpicked region, and `New layer` makes a layer `Combined` with intent `Cut`.
    - The result is closed loops of short line entities (curves flattened at `0.01 mm`, holes as inner loops) in one undoable command. An empty result shows `Nothing left` and disables `OK`; over `20,000` segments an inline warning shows and `OK` is disabled.

  - **SVG outputs step 4 build guesses (Laser kerf and Drag knife; 2026-12-05; RESOLVED, built, frame `svg-out-09`):**
    - `Laser` gains a `Kerf` row (`0` to `2 mm`, default `0` = no offset). Each closed path is offset by half the kerf toward the waste: outer loops outward, holes inward; a hole that collapses is left out and the dialog says how many.
    - `Drag knife` joins `Laser` and `Pen plotter` in the Machine row (`CNC router` joins in step 6). `Format` is `G-code` (default, with the Controller row) or `HPGL` (cutters; `.plt`, 40 units per mm, no Controller or Knife down/up rows). Layers are `Cut` only by default, with `Passes`.
    - `Blade offset` defaults to `0.25 mm` (`0.05` to `2`), `Swivel above` to `30°` (`5` to `90`), `Knife down · up` to `-0.60 · 2.00 mm`. Corners sharper than the threshold get a short swivel arc (steps of at most `10°`) so the blade turns before it cuts on; closed loops are overcut by the blade offset; curves are flattened at `0.05 mm`. Knife G-code has no spindle or laser words, feeds at `F1500` and ends with `M2`.
    - The preview draws the real swivel loops at true scale (a `0.25 mm` blade gives loops too small to see at the default zoom; the frame enlarges them for clarity). DXF for cutters stays queued in the build order.
    - Combine regions pick badges draw in their own top-stacked layer above the constraint glyphs (an `elementFromPoint` check in the journey), and a click on a badge unpicks its region.

  - **SVG outputs step 5 build guesses (DXF for cutters, Offset tool, file names; 2026-12-05; RESOLVED, built, frames `svg-out-10` and `svg-out-11`):**
    - `DXF` is a Format on `Drag knife` (next to G-code and HPGL) and on `Laser` (new `Format` row, `G-code | DXF`, default G-code). With DXF the Controller, Power mode, Order, Blade offset, Swivel and Knife rows hide and each layer gets one `Export` On/Off (default On for Cut layers); the Laser keeps `Kerf`; the file ends `.dxf`.
    - The file is ASCII DXF release 12 (`AC1009`, `INSUNITS 4` = millimetres), one DXF layer per exported sketch layer named like it (letters, digits, `_` and `-`, at most 31 characters, unique) with a colour by intent; circles are `CIRCLE`, other paths `POLYLINE` with arc bulges, Y up. Release 12 is the format every cutter program reads.
    - Drag knife DXF writes the raw cut paths (no swivel loops, no overcut): the cutter software adds the blade compensation. Laser DXF applies the Kerf.
    - `Offset` is the first entry of the `Modify` flyout (no shortcut; in command search). Closed regions are picked like Combine regions (no numbered badges). `Distance` `1.00 mm` (`0.01` to `100`), `Side` `Outside` (default) or `Inside`, `Corners` `Round` (default) or `Sharp` (miter limit 3), `Original` `Keep`, `Put on` `Same layer` (`New layer` makes a layer `Offset`, intent `Cut`). Outside grows outer boundaries and shrinks holes, Inside the reverse; a collapsed result shows `Nothing left`; over `20,000` segments `OK` is disabled. The tool radius of a cutter is typed as the Distance (the Offset panel has no Tool radius row; the CNC router export has its own fixed tool list).
    - Default export file names drop a trailing `.3da` and any export extension from the project name (`Untitled.3da` gives `untitled.gcode`, `untitled.plt`, `untitled.dxf`, `untitled.svg`).
    - Frames redrawn to match the build: `svg-out-02` gains the Laser Format row, `svg-out-08` shows badge 1 on top of a `V` glyph, and the Modify flyout in the artwork frames lists `Offset` without a shortcut.
  - **SVG outputs step 6 build guesses (CNC toolpaths, Makera Carvera Air; 2026-12-05; RESOLVED, built, frames `svg-out-05`, `svg-out-10`, `svg-out-11`):**
    - `CNC router` is the fourth Machine button. The first and only profile is `Carvera Air` (a one-option `Profile` select, so a second machine fits later): 300 × 200 × 130 mm, 3,000 to 13,000 rpm, quick tool changer (`M6 Tn` pauses for the tool change), plain GRBL-style G-code on Smoothieware firmware, file `.nc`, millimetres. Facts from the maker's published specs.
    - Rows: `Profile`, `Stock` (Z `6` mm and Margin `5` mm; the stock is the sketch bounds plus the margin, work zero at the sketch origin in X and Y and the stock top in Z), a layer header `Layer | Operation | Depth | Tool` with one row per layer, `Step-down · stepover` (`1` mm, `40` %), `Direction` `Climb` (default) or `Conventional`, `Tabs` `Off` or `On` (default On), `Feed · plunge · rpm` (`800 · 300 · 12000`), `Safe Z` (`5` mm), `File`. Controller, Power mode, Kerf, Order and knife rows hide. No `Simulate` button until the simulation is built.
    - Operations per layer: `Off`, `Profile outside`, `Profile inside`, `Pocket`, `Engrave`. Defaults by layer intent: Cut is Profile outside at stock Z + 0.2 mm with T1, Engrave is Engrave at 0.3 mm with T3, Score, Draw and Extrude are Off. The tools are a fixed list: T1 flat 3.175 mm, T2 flat 6 mm, T3 V-bit 60° (V-bit paths run on the drawn centre line). Feed, plunge and rpm are one set for the whole file; rpm clamps to 3,000–13,000.
    - The app writes tool-centre paths (Clipper2 offsets by the tool radius, round joins) and no `G41` or `G42`. Outside profiles grow outer boundaries and shrink holes; Inside the reverse. Pockets cut rings inward by the stepover until nothing is left; a region the tool cannot enter is dropped and counted in a warning. Climb runs outside paths counter-clockwise and holes clockwise (spindle clockwise); Conventional is the reverse. Depth passes step down by the step-down and the last pass lands exactly on the depth.
    - Tabs (outside profiles only, outer boundary only): 4 tabs, 3.0 mm wide (plus the tool diameter on the tool-centre path) and 1.0 mm high, evenly spaced starting half a spacing from the path start. Inside a tab the tool stays 1.0 mm above the final depth.
    - Order: per tool in order T1, T2, T3 (only tools in use); pockets first, then engraves, then profiles with holes before the outer boundary. G-code: `G21`, `G90`, `G17`, `G54`, then per tool `M5`, `M6 Tn`, `M3 S<rpm>`; only `G1` cuts (no arcs); retract to 1 mm above the stock between paths and to Safe Z between tools; ends `M5`, `G0 Z<safe>`, `G0 X0 Y0`, `M30`.
    - Warnings never block Export (SV21): stock larger than the 300 × 200 mm work area, a depth more than 0.5 mm below the stock bottom, dropped regions. Export is disabled only when no toolpath results.
    - The preview draws the dashed stock, the turquoise tool-centre paths and the orange tab squares. The settings are saved with the document; old documents open with the defaults.
    - Frames redrawn to match the build: `svg-out-10` lists only the sketch's own layers (one Cut layer), `svg-out-11` has the number-pad button beside Distance, and the Machine rows of `svg-out-02`, `svg-out-09` and `svg-out-10` list `CNC router` now that it is built.
  - **SVG outputs step 7 build guesses (2.5D simulation; 2026-12-05; RESOLVED, built, frames `svg-out-05` and `svg-out-06`):**
    - `Simulate` is a third button (`Cancel`, `Simulate`, `Export`) in Export for machine on the CNC router; it is disabled when no toolpath results. It swaps the dialog for the simulation panel with the same settings; `Back` or `Esc` returns to the dialog, `Space` plays and pauses, and `Export` in the panel writes the same file.
    - The simulation is a **top view over the sketch canvas** (the design's first idea of an oblique 3D stock view is dropped: no second 3D scene). It reads back the same text Export writes, so what is simulated is what is exported. Work zero is the stock top in Z; the stock is the sketch bounds plus the margin.
    - The stock is a heightfield in cells of `max(0.25, sqrt(area / 300000))` mm (`0.5` mm for a bracket); T1 and T2 are flat tools, T3 is the 60° V-bit (width grows with depth, up to a 3.175 mm radius). Colours: stock top tan, darker toward the bottom, cut through dark brown; a white tool marker (at least 6 px) and the turquoise tool-centre paths (`Show` Stock, Paths or Both, default Both).
    - Player: `Play` or `Pause`, one move back or forward, speeds `1×`, `10×`, `60×` (default) and `300×` of real cutting time, a scrub bar, the time (`mm:ss`) and the G-code line. Cut time uses cut length over feed, rapids at `4000 mm/min` and `15 s` per tool change (estimates, not the machine's real time).
    - Checks, warnings never block (SV21): `Cut below stock bottom` lists each run of lines whose tip is below the stock bottom, a note (amber) up to `0.5 mm` (the default through cut is `0.20 mm`) and a warning (red) beyond; `Rapid inside material` lists each rapid move that would hit material still standing (warning, red cross on the canvas); up to 12 runs are listed and a click jumps to the start. `Material removed` is live and never counts below the stock bottom.
    - **The analysis runs in its own dedicated compute worker** (`cncSimulation.worker`, a few KB gzipped, no OCCT and no app code in it; built 2026-12-05, `Heavy compute in workers`). It starts when the simulation panel opens (one worker per open) and gets the exact `.nc` text, the stock and the depth slack. It reads the file, builds the timeline and runs the heightfield pass in chunks of 20,000 moves with a yield between chunks, sending a progress message after each one; the panel shows `Reading the file...` with a thin progress bar (`machine-sim-progress`) until the result arrives. Up to 200,000 moves are simulated (more shows `G-code too long to simulate`). **Cancel:** `Back`, `Esc`, `Export` or any change of the settings posts a cancel and terminates the worker, and a late message from a closed worker is ignored (ids are compared). If the worker cannot start the panel shows `Simulation could not start`; Export keeps working. There is no main-thread fallback. Playback stays on the main thread by design: a forward step stamps only the moves since the last frame, and scrubbing back restamps from the start (at most 200,000 moves). Arcs (`G2`, `G3`) are not written by the app and are counted as skipped lines.
    - Frames redrawn to match the build: `svg-out-05` has the `Simulate` button, `svg-out-06` is the top-view panel, canvas and player.

  - **Solid Boolean build guesses (2026-12-04; RESOLVED, built):**
    - Default Boolean operation is `Union` (first segmented button) when opening the card (`Union | Subtract | Intersect`), and `Keep tools` defaults to `Off`.
    - Live preview runs the real kernel Boolean via the existing `rebuild.preview` lane (matching Extrude); the `#ff8a3d` orange dashed tool wireframe ghost and canvas `Target`/`Tool` badges drawn in the first `solid-02` were dropped with panel v2 (the whole-result ghost replaced them; see §15).
    - Part-mode `LeftRail` replaces the dimmed `Boolean` placeholder with a single live `Boolean` button (`boolean: needs two bodies` when `< 2` solid bodies exist) and `Split` stays a direct button after it (`solid-01`; the 4-group Combine flyout was dropped 2026-12-05).
    - Union of non-touching bodies succeeds as a compound body with `RebuildResult.status === 'ok'` and reports `FeatureRebuildReport.status === 'warning'`, showing an orange warning icon on the `Boolean N` timeline row in `Features`.
- **Mode transitions guesses (2026-12-05; RESOLVED by the project agent under the owner's self-approve rule; built; frames `design/mode-transitions` mt-01 to mt-03 and mt-14):**
  - **Which objects:** entering Part puts every sketch into auto-hidden and entering Sketch puts every body there (other-mode objects). The mode is the Mode drop-down's, not the active sketch, so a Part tool opened while a sketch is still active keeps the sketches hidden.
  - **Session store, saved only as a screen state (2026-12-06):** the auto-hide and any eye turned back on live in a session store (the mode view). The document does not hold them, they add no undo step and do not mark the project changed; the workspace section of the project file keeps the eyes turned back on (the ghosts) so a reopened Part view looks the same; **every Part ↔ Sketch change resets them to auto-hidden**. Fit, Isolate and SVG export keep reading the document's own visible flag, so an auto-hidden sketch is still exported and framed as before.
  - **Eye on an other-mode row** ghosts the object (tag `ghosted`); eye off again returns it to `auto-hidden` (tag, dimmed name). On an in-mode row the eye still flips the document flag, as before.
  - **Ghost look:** bodies draw flat at about 30% opacity with light edges, no shading, no depth write; sketches draw their lines (arcs, circles, splines too) at about 38% with no node dots, over the bodies (depth test off) so a sketch under its own extrude still shows. Hovering and picking ghosts arrived with hover-to-select and Project (see the Hover-to-select and Project / Copy guesses).
  - **Face-on 2D sketch view:** the 2D view has no solids layer, so a ghosted body shows once the view is orbited (the 3D view); Project still picks it in the face-on view (the preview shows what it takes), and an orbited view shows the picks lit. The Outliner row name shortens (ellipsis) to make room for the tag.
- **Hover-to-select guesses (2026-12-05; RESOLVED by the project agent under the owner's self-approve rule; built; frames `design/mode-transitions` mt-10 to mt-13 and `design/selection`):**
  - **Ghosts are pickable** (the design calls for it, §4): an eye-on ghost is hovered, labelled and picked; a hidden object never is. Ghost sketches are hit by their **lines** (within 6 px), never their inside, so the body under a ghost stays pickable; a click selects the **whole sketch** (turquoise lines), because profile picking belongs to the Part tools that use it (Extrude, mt-06, built; see the Ghost profile guesses).
  - **Priority under the pointer:** a body vertex or edge, then a ghost sketch line, then the body's face or the body. A ghost line beats a face (a face lies under every pixel of its body); a body edge beats a line (they coincide on the sketch plane).
  - **Auto level:** added to the Select bar as the first button (vertex, edge and face on, body off, no number key). **Body stays the default** instead of the earlier "default Auto" guess, so existing flows (Extrude regions, Sketch on face, Boolean pick) keep working unchanged; Auto is one click away.
  - **Sketch mode:** a ghosted body lights under the pointer with its label, but a plain click still belongs to the sketch (never picks the ghost); the ghost is picked through **Select other** only.
  - **Select other:** the canvas context menu's first item, `Select other…` (right-click; long-press on touch, which shares that menu), opens a list of everything under the pointer: objects of the active mode first (Part: vertex, edge, face, body, front to back; Sketch: the sketch item), then ghosts. At most 12 rows; `↑` `↓` cycle and each row lights its object, `Enter` or a click picks it, `Esc` or a click outside closes. Disabled while a tool or a Part panel is open. Picking a ghost sketch from the list selects it like a click does.
  - **Touch hover:** a finger held on the canvas (within an 8 px slop) lights the element under it with its label shown 78 px above the finger; lifting picks it, drifting turns the hold into a box drag and the label goes away.
  - **Toggle semantics:** Shift+click (or Multi on touch) adds an element or removes it when already selected, Ctrl/Cmd+click always toggles, a Shift box only adds (boxing over a selected body never drops it).
  - **Session only:** the hovered and picked ghost sketches live in a session store (`pickState`), not in the file or on the undo stack, and reset on every Part ↔ Sketch change. Double-clicking a ghost sketch to edit it is not built (use Edit sketch in the Outliner row menu).
- **Project / Copy guesses (2026-12-05; RESOLVED by the project agent under the owner's self-approve rule; built; frames `design/mode-transitions` mt-04, mt-05):**
  - **Key and button:** `Shift+P`, because plain `P` already toggles Ortho / Persp; a `Project` button sits under `Show cons.` on the Sketch rail (and in Command search). It opens a card like the Modify tools: `Pick` (`Edges`, `Faces`, `Points`, `Body`), `Result` (`Link`, `Copy`), a one-line summary (`3 edges from Extrude 1 onto Sketch 2`), `✗ Cancel` and `✓ OK`; Enter applies, Esc cancels. The status pill reads `Sketch 2 · Project · pick body edges, faces or points · Enter applies`. Opening it closes any other Modify tool; changing `Pick` clears the picks.
  - **What is pickable:** only ghosted bodies (Outliner eye on), at the level `Pick` names: one click toggles an element (a second click removes it). The picks light turquoise on the ghost; the hover label stays. A face takes its outline, `Body` takes every edge, `Points` takes loose points.
  - **Preview and result:** the preview drops every pick flat onto the open sketch's plane (dashed violet) and updates as picks change. Edges standing square to the plane project to a point and are skipped; the card says how many (`4 edges stand square to the plane and are skipped`). Coinciding results are welded to one line. `OK` adds everything in **one undo step**, closes the card and keeps Select active; the toast reads `Project · 3 linked, 1 copied added`.
  - **Link versus Copy:** `Copy` adds ordinary sketch points and lines. `Link` adds, for every **straight edge with a stable reference**, a locked reference line with its own two locked points that **follows the edge** when its feature changes (points move, ids stay, so dimensions and constraints on them hold); curved edges, faces' outlines, points and edges without a stable reference are copied instead and the card says so. A linked line draws like a face outline reference (white dashed, §5); if its edge is gone, or has become curved or square to the plane, the line turns amber (a fixed copy) and links again when the edge returns. Linked lines are locked references: they snap and take dimensions, but are not sketch profiles and are not exported, so use `Copy` for geometry that must extrude or export. Saved in the `.3da` file as `projectedFrom` on the points and lines.
  - **Break link (2026-12-06; RESOLVED by the project agent under the owner's self-approve rule; built; frame `mt-05`):** right-click or long-press on a selected linked line (or its endpoint, including amber fixed-copy lines) shows `Break link` in the selection context menu (and `Break link` in Command search, no shortcut); hidden when nothing linked is selected. It removes `projectedFrom` and `reference` from the line and its two points in one undo step (`Break link · N line(s) are now ordinary`), turning them into ordinary editable profile lines whose existing dimensions and constraints hold; Undo restores the link and edge tracking.
  - **Not built (follow-ups):** Link for curved edges, faces and points, and a 2D ghost drawn in the face-on view.
- **Ghost profile guesses (2026-12-05; RESOLVED by the project agent under the owner's self-approve rule; built; frame `design/mode-transitions` mt-06):**
  - **What is pickable:** while the Extrude card is open in Part mode, the closed profiles of every sketch whose Outliner eye is on (drawn ghosted) can be picked; a hidden sketch never can. The status pill reads `Part 1 · Extrude · pick a profile` while there is something to pick.
  - **Hover and click:** a profile under the pointer fills turquoise; a click makes the Extrude take that sketch and **exactly that profile** (`Profile` field `Sketch 2 · 1 of 2`, the All closed / Pick row hidden). More profiles of the same sketch are then toggled on its region overlay (picked turquoise, unpicked dashed grey); a click on another ghost sketch's profile switches the Extrude to it. With nothing picked the field reads `pick a profile` and `OK` is off. Where ghost sketches overlap, the smallest profile under the pointer wins.
  - **Opening on a picked ghost sketch:** a ghost sketch picked with Select (mt-12) becomes the source when Extrude opens, with every closed profile on (`Sketch 2 · 2 of 2`).
  - **Preview matches the result:** the tool ghost (turquoise `Add`, red `Cut`) and the live result preview both use only the picked profiles, the same as the applied feature; this holds for picked SVG regions too. With nothing picked there is no ghost.
  - **Where it does not apply:** re-editing an existing Extrude keeps its sketch (no ghost picking), and an SVG import keeps its All closed / Pick row. The rest of the card (depth, direction, `Add` / `Cut` / `New`, the depth handle, the live preview) is unchanged; the feature stores the sketch and the picked profile ids like any picked-region Extrude.
  - **Not built (follow-ups):** picking ghost curves or lines as references for other Part tools (Revolve is built, see the next block).
- **Revolve ghost picking guesses (2026-12-05; RESOLVED by the project agent under the owner's self-approve rule; built; frame `design/mode-transitions` mt-15):**
  - **Same pattern as Extrude:** while the Revolve card is open in Part mode, the closed profiles of every eye-on (ghosted) sketch can be picked, and so can an eye-on sketch's **line as the axis**. A hidden sketch never can. The status pill reads `Part 1 · Revolve · pick a profile or axis` while there is something to pick.
  - **Profile:** hover fills a profile turquoise and a click makes the Revolve take that sketch and exactly that profile (`Profile` chip `Sketch 2 · 1 of 2`); more profiles of the same sketch are toggled on the region overlay. The smallest profile under the pointer wins.
  - **Axis (the "path"):** a ghost line within 6 px of the pointer lights orange; a click takes it as the axis (chip `Sketch 3 · Line 1`, the line turns orange dashed). An axis hit wins over a profile hit under the pointer, and only a line that lies in the profile's plane is offered (a revolve axis must be coplanar with its profile). The X / Y / Z chips and the profile sketch's own lines still work.
  - **Preview matches the result:** the tool ghost and the live result preview revolve only the picked profiles about the picked axis, the same as the applied feature (`data-tool-preview-extent` is the tested proof). The feature stores the sketch, the picked profile ids and the axis line's sketch id; the kernel input maps the line into the profile plane, so no kernel change.
  - **Where it does not apply:** re-editing an existing Revolve keeps its sketch (no ghost picking). A ghost-picked axis keeps the canvas pill `Sketch line`.
- **Panel behaviour v2 guesses (2026-12-05; RESOLVED by the project agent under the owner's self-approve rule; frames `design/panel-behaviour/`):** the tool-body preview comes from a second kernel preview slot that builds the feature alone (so Add and Cut both show the tool body, not the merged result); while re-editing an applied feature the base solids are the full preview result in the normal look, with the tool body on top; the overlay opacities are 40% (Add / New) and 50% (Cut) with edges at 90%; an OK with no change adds no undo step; double-click on a body opens the feature that last built that body; the depth handle sits on the profile centre along the sketch normal, turns amber while dragged and shows a value chip. Fusion's own preview (checked 2026-12-05, Autodesk help for Extrude, Fillet, Offset Face and Move/Copy; an Autodesk staff forum reply confirms cuts preview red): Join previews in the body colour, cuts in red, Move turns the object solid blue; the app keeps the original visible and makes the change translucent instead, per the owner. **Fillet, Chamfer and Hole (2026-12-05, RESOLVED by the project agent):** a fillet or chamfer changes the existing body instead of adding a separate piece, so the live preview is the **whole filleted / chamfered / holed body** in translucent turquoise (the Add tone, whatever the edge mix) drawn over the unchanged opaque original, not just the added or removed edge sliver; a per-edge difference would need a boolean of coplanar and tangent faces the kernel cannot do reliably or cheaply, and one feature can mix convex and concave edges, while the preview carries a single tone. A hole is the same case (it removes material from the existing body, and showing the removed cylinders would need a per-hole boolean), so the Hole preview is the whole holed body in turquoise too, not red removed cylinders. **Split (2026-12-05, RESOLVED by the project agent):** the preview is the whole result, every kept piece together, in the same single turquoise tone over the unchanged body (a per-piece A / B tint needs a second tone in the renderer); Split's session lives outside the model workspace, so it asks for the overlay through a small shared store instead of a hook cycle. Re-editing a Split locks Body and Keep (see the Split guesses). **Boolean (2026-12-05, RESOLVED by the project agent):** the preview is the **whole result of the Boolean** (the combined, cut or common body) in the same single turquoise tone over the unchanged target and tool bodies (a per-body tint or a red removed-volume sheet would need a second tone in the renderer, and an exact cut volume needs a body the kernel cannot build cheaply); the card's numbers still come from the normal preview lane. Picking a body in the Outliner or on the canvas hands the keyboard back to the card, so Enter applies and Esc discards right after a pick. An **Intersect of bodies that share no volume** (or a Subtract that removes the whole target) shows the plain message `No shared volume between the bodies.` (or the kernel's own wording), draws no ghost, keeps OK and Enter off, and adds no row. Enter waits for the live preview to settle, so it never applies a Boolean the kernel rejected. Double-click the `Boolean N` row or the combined body in the 3D view re-opens Boolean (not the Extrude under it); a re-edit may change the operation, target, tools and Keep tools, and an OK with no change adds no undo step. Double-click on a filleted, chamfered or holed body in the 3D view opens its Fillet / Chamfer / Hole row (not the Extrude underneath), also after a later Move; Enter or OK applies, returns to Select and closes the panel; Esc discards with no timeline row; an OK with unchanged values adds no undo step. While the focus sits on a panel button (for example right after a double-click re-edit) Enter presses that button instead of applying, the desktop convention; click OK or press Enter from the canvas. **Move (2026-12-06, RESOLVED by the project agent; frames `mt-09`, `pb-01`..`pb-03`, `move-01`..`02`):** both the 3D gizmo and the Move card on solids publish the selected body's existing tessellation with a Three.js position `offsetMm` into the `Add`-tone `toolPreview` overlay (sharing `BufferGeometry`, zero kernel round-trip, real solids and marks stay stationary) alongside the dashed start wireframe; `Move card` on whole sketches renders bright turquoise shifted ghost lines in the 3D view, on construction planes renders an offset turquoise plane sheet (`60 mm` default square) over a faint grey original sheet, and on sketch entities evaluates `previewMove` (sharing the planner pipeline with `applyMoveDelta`) to update the sketch overlay live from trial solver positions without mutating the document store; blocked moves surface `describeBlockedMove` in the status pill and highlight blocking constraints while keeping `OK` disabled; zero delta disables `OK` / `Enter` on both the gizmo and card so no empty undo entry can be added; pressing `Esc` cancels Move before `Features` when both are open.

- **Measure visuals (2026-12-04, updated 2026-12-06, guesses RESOLVED by the agent under the owner's self-approve rule; frames `design/measure/`):** (1) amber `#f2c94c` for every measure mark; (2) the result stays until Esc or a new measure, never saved, no undo step; (3) the readout pill sits under the status pill (`Edge length …` or `Area …` + `Perimeter …`, following `doc.units`; frames draw it in place of the status pill); (4) angle from the sketch X axis, −180° to 180°, one decimal, ΔX / ΔY legs hidden under 14 px; (5) Part-mode edge length and face area/perimeter are built (2026-12-06; BVH picking with edge > face priority, hover highlights without kernel wait, click runs `measureElement` on `job` lane with exact OCCT metrics and `about` tessellation fallback; imported STL/3MF meshes without kernel edges/faces keep point-only Measure with tooltip `Edge length and face area need a modelled solid`), line-to-line angle waits; (6) the overlay is a lazy chunk.
- **Mode drop-down (2026-12-04, guesses RESOLVED by the agent under the owner's self-approve rule; frames `design/mode-dropdown/`):** (1) Alt+1 / Alt+2 / Alt+3 switch Sketch / Part / Mesh (plain 1 / 2 / 3 stay free for Vertex / Edge / Face; some Linux browsers also use Alt+1..3 for tabs); (2) a small uppercase "Mode" label above the button; (3) Mesh listed but disabled with "Coming soon" and the tooltip "Mesh mode: coming soon (needs mesh selection first)"; (4) menu keys: Down / Up open, arrows skip disabled items, Home / End, Enter or Space picks, Esc or a click outside closes; (5) switching behaves exactly like the old toggle; (6) the menu (214 px) opens below the button over the canvas. The three-way switch drawn in `mesh-mode-01` is replaced by this drop-down.
- **3D engine start wording (2026-12-04; RESOLVED, built):** while the engine starts (first Part-mode entry or first kernel use) the status pill says `Starting 3D engine…` and the Extrude card shows `Starting 3D engine…` with a small spinner and OK disabled. If it fails: `3D engine is taking too long to start` (after the 120 s timeout) or `3D engine couldn't start` (any other failure), each with a `Retry` button in the pill and in the Extrude card; no error codes on screen. Chosen to follow desktop conventions: a short sentence, no codes, one action.

- **View cube, menus and grid guesses (2026-12-04; RESOLVED, built):** chamfer 0.07 of the half extent and the dim highlight cap (`#666e76` at most); drag rate one radian per 36 px and the turntable (world Z) sideways turn; the transparency applies to every floating menu and panel, including the outliner, number pad, constraint flyout and new-sketch panel; out-of-range stored values clamp to 0 to 40%, missing ones fall back to 20%; grid extents 240 mm (minor) and 1,500 mm (major and axes).

- **Mesh Mode (2026-12-03; the defaults below are approved and RESOLVED):**
  - Q1. Mesh as a third mode rather than a rail group inside Part? Default: third mode.
  - Q2. Convert makes a copy and keeps the solid, rather than replacing it? Default: copy.
  - Q3. Body / Vertex / Edge / Face exclusive? Default: exclusive.
  - Q4. `1` / `2` / `3` for Vertex / Edge / Face and `Tab` for Body? Default: yes.
  - Q5. X-ray off by default, with the toggle in the Select panel (or in the Show menu)? Default: off, panel.
  - Q6. Add Inset or Bevel to the first tool set? Default: later.
  - Q7. Merge on `Alt+M` because `M` is Measure? Default: yes.
  - Q8. Mesh tools in a left slide-out panel or the floating card next to the rail? Default: the slide-out; it follows panel behaviour v2 (live translucent preview; ✓ OK applies, closes the panel and the tool returns to Select), RESOLVED 2026-12-05.
  - Q9. `Select coplanar` for imported STL triangles in the first version? Default: later.
  - Q10. Should context-disabled tools look different from coming-later tools? Default: same dimmed look plus a tooltip.
  - Q11. Mesh ops on the feature timeline later (parametric)? Default: no; destructive edits with undo.
  - Q12. Undo storage for mesh edits: copy-on-write versions or an op log with inverse deltas? Default: copy-on-write; revisit with the perf harness.
  - Q13. New core-level package name (guess `@3da/mesh`) and feature folder `features/mesh-mode`? Default: yes.
  - Q14. Mesh ops on the main thread up to about 50k triangles and in a worker above that? Default: yes, once the compute-worker contract exists.
  - Q15. Does the `SIZE` slider scale vertex dots and edge width? Default: yes.
  - Q16. Solids shown dimmed in Mesh Mode by default, with a Show toggle to hide them? Default: shown dimmed.
- **Frames drawn 2026-12-02 (approved 2026-12-04; RESOLVED):**
  - **Extrude** (`extrude-01`, `-02`): `Enter` accepts and `Esc` cancels; the preview follows typing; the on-canvas depth handle (`pb-02`, built 2026-12-04) supersedes "no depth arrow"; the dialog title shows the sketch and profile count.
  - **Selection** (`selection-01`, `-02`): hover lights the item under the cursor; the filter bar sits top left of the canvas; a chip shows the selected item and its area; window box (left to right) selects what is fully inside, crossing box (right to left) selects what it touches; Shift+click adds or removes.
  - **Timeline** (`timeline-01`): right-click row menu (Edit parameters, Suppress, Roll back to here, Move up, Move down, Rename, Delete); `Enter` edits; suppressed rows are struck through; rows after the rollback line are dimmed; drag the handle to reorder. Rename is shown disabled until built.
  - **Project files** (`project-files-01`, `-02`, built 2026-12-06): `Ctrl+O` opens and `Ctrl+S` exports a `.3da` (guess; menu shortcut hints stay guesses); Snapshot restore always confirms (`Replaces the open project and screen state with the selected snapshot.`) and saves the current state as a snapshot first; an unsafe or oversize import is rejected with a toast and the document is untouched; opening a schema 1 file warns once in `Files` that saving writes schema 2.
- **Move guesses (2026-12-01; RESOLVED, built):**
  - `G` starts Move; with nothing selected the pill says "Select something to move" and no card opens. A new Extrude is selected in the Features list, so `G` right after Extrude moves it.
  - The card has X / Y / Z only (no Snap row; snapping belongs to the 3D gizmo job) and applies on OK / `Enter` (solids get the live 3D gizmo instead, built 2026-12-02).
  - A sketch on a base plane (or a plane other sketches use) gets its own hidden plane node named `<Sketch> plane` when it moves, so the other sketches stay put; a sketch that already owns its plane just moves it.
  - A whole sketch is selected by opening it and picking nothing (Sketch mode), or by selecting it in the Outliner and returning to Part mode. Entities are picked with a tap (Shift+tap adds or removes); box select of entities is not built yet (the `Apply fix` prompt is built, `sketch-5`).
  - Move rows for sketches, planes and entities are records: their geometry is changed by the move itself, so suppress or rollback on such a row does not move it back (use Undo). Moves of imported mesh bodies are not built.

- **View cube redesign (owner approved frame `view-cube-01-rotate-lock.png` on 2026-11-30; Slices 1–2 + fixes built — fan, `Ortho | Persp` toggle, `Look at…`, camera-synced SVG cube, face lock, `iso-se` default 3D view, `72 px`-edge sizing, and full-scene `Fit`):**
  - Decided / approved: `Ortho | Persp` two-segment toggle (active segment in turquoise; replaces `Iso`), `90° CCW` and `90° CW` about the view axis, `Fit`, and `Look at…` (replaces `Look at sketch`); `Zoom` and `Home` removed from the fan; `Look at…` aims at the selection (centre and normal for a face, AABB centre keeping view direction otherwise, or `0,0,0` when nothing is selected) and shows `Looking at <target>` in the pill; live camera-synced cube (`72 px` edge in a `128 px` SVG, half-edge `36 px`, `13 px` bold full-name faces, and axis-tinted edges); face tap animates (`250 ms`, instant under reduced motion), switches to `Ortho`, and locks (`<Project> · <Face> locked · Ortho`, turquoise lit face + lock badge) while cube drag still rotates freely in `Ortho`.
  - Slice 1 guesses (RESOLVED, built):
    - `Look at…` displays 1-based `Face N` / `Edge N` labels from 0-based kernel ids, `Looking at selection` when multiple model items are selected, and resolves priority as model selection > selected sketch point > Outliner selection (sketch/body/plane) > `origin`.
    - `Looking at <target>` uses the existing `3.2 s` transient toast in `StatusPill` (highlighting `<target>` in turquoise) and reuses the `250 ms` ease-out camera snap (instant under reduced motion).
    - Fan button text captions in the frame are omitted on-canvas and provided via `400 ms` desktop tooltips (with shortcuts) and `StatusPill` hover/press hints.
  - Slice 2 guesses (RESOLVED, built):
    - "Locked" blocks one-finger / pen canvas orbit (tool input, selection, box select, two-finger pan/pinch, and wheel zoom keep working); only cube drag or fan actions (`Fit`, `Look at…`, `90° CCW`, `90° CW`) move the view while keeping the lock; tapping another face re-locks to it; tapping `Persp` (or `P`) or re-tapping the locked face unlocks.
    - Desktop: clicking a face locks the same way; `Shift+click` locks the opposite face; middle-drag on canvas still orbits while locked (Blender style) and `Shift+middle-drag` still pans; left-drag on the cube rotates freely; `Esc` cancels a cube drag.
    - Per-tab lock state (Part or Sketch tab) is ephemeral (not saved in `.3da` project files), and entering a sketch clears the lock.
  - View cube two-way guesses (2026-12-01; RESOLVED, built): dragging the cube uses a grab / grabbing cursor (the drag mapping itself is decided 2026-12-04 below); a face-centre click still locks in Ortho (`Shift` locks the opposite); an edge or corner click snaps to that 45° or iso view, keeps Ortho or Persp, and clears a face lock.
  - Command search, measure, construction (2026-12-01; RESOLVED, built): `/` and `Ctrl+K` open command search; `M` measures the sketch-plane distance between two clicks in the hint pill, with ΔX and ΔY in the project display unit (not a 3D edge). `K` toggles construction on the selected sketch point or curve, or arms the next click. Construction stays dashed. Settings has a Units row that toggles mm and inches. Spline, Rotate, and Scale stay disabled; Move is live.
  - SVG import and export (2026-12-01; RESOLVED, built): desktop Settings and Files import an SVG (dialog first, including a canvas drop) and export the sketch. Circular curves become arcs; other curves become polylines, not splines. Y flips so SVG down is sketch −Y. Units become millimetres (px at 96 dpi). Ends closer than 0.01 mm join so a closed shape can extrude. Export is millimetres by default, the view box fits the geometry plus 2 mm, and construction geometry is omitted unless the dialog is set to dashed. `Ctrl+I` and `Ctrl+Shift+E`. The phone inner screen is unchanged.
  - View cube fixes guesses (2026-12-01; RESOLVED, built):
    - Entering 3D / Part view or opening Extrude uses `iso-se` (`1, -1, 1`) so the canvas and cube show `FRONT`, `RIGHT`, and `TOP` matching `view-cube-01-rotate-lock.png`.
    - Cube SVG is `128 × 128 px` (`CUBE_SVG_SCALE = 36`, `72 px` edge, `13 px` bold labels on all 6 faces including `BOTTOM`, `9 px` lock badge) inside a `226 × 222 px` card (`CUBE_ORIGIN_IN_CARD = { x: 76, y: 94 }`), with `0` extra bottom gap on the inner screen (`752 × 835`) so the card clears `STR` above and bottom tabs below, and `8 * scale` bottom gap on desktop (`1024 × 640`, `1280 × 720`, `2560 × 1600`) to stay clear of `STR`, `NumberPad`, and bottom tabs.
    - `Fit` frames the world AABB of all visible solid meshes plus visible sketch geometry projected onto the camera's right/up axes (preserving look direction and up, filling `72%` of the smaller viewport side in Ortho and adjusting Persp camera distance for the 50° vertical FOV and aspect ratio with the same `72%` margin; empty scenes keep the `20 mm` fallback at the active plane origin); desktop canvas right-click `Fit all` uses the same full-scene framing.
  - Frame redraw guesses (2026-12-01; RESOLVED, built): in every v2 frame the cube is drawn with that frame's camera, so the sketch frames on XY show only the `TOP` face with `Ortho` lit and the Part / 3D-view frames show `FRONT`, `RIGHT`, `TOP` with `Persp` lit; no face is locked in those frames; the desktop cube and fan sit `46 px` further left than the old cube so the `Ortho | Persp` toggle and `90° CW` clear the `STR` slider.
  - Desktop view keys guesses (2026-12-01; RESOLVED, built):
    - `F` (Onshape/Fusion style) and `Home` (Blender style) run `Fit all` across all modes via the same handler as the fan `Fit` button, and the fan `Fit` tooltip / `aria-label` becomes `Fit all (F)` (context menu shows `F`).
    - `=` and `+` (with or without `Shift`, no `Ctrl`/`Alt`) zoom in around the canvas centre by the same step as `-` zoom out (`1.15×`).
    - `Ctrl`/`Cmd` + `=` / `-` remain unbound so Chrome keeps browser page zoom.

- **Desktop hidden number pad guesses (2026-12-01; RESOLVED, built):**
  - The desktop keypad toggle button (`28 × 28 px`, `Show number pad` tooltip and `aria-label`, no shortcut) sits at the right end of the actively focused field row (so unfocused dialogs match `desk-01-sketch-main.png`), and only renders on desktop mouse/keyboard input.
  - Once opened via the keypad button, the on-screen pad stays visible across subsequent fields (`Tab` / `Next` / clicking another field) for the rest of that dialog until toggled off, closed with `Esc`, or the dialog closes / applies / cancels.
  - On desktop while the pad is open, `Esc` closes the pad first without leaving the focused field; a second `Esc` cancels the active field edit and restores its prior value without closing the dialog.
  - Typing a digit or math character directly while a numeric field button has keyboard focus starts editing that field immediately with that key.
- **Desktop dialog Enter and Tab guesses (2026-12-01; RESOLVED, built):**
  - On desktop, `Enter` on a focused closed numeric field button applies the dialog (when `OK` is enabled) instead of opening the field, while `Space` or typing a digit/math character opens the field for editing.
  - The `Show number pad` keypad toggle button stays out of the `Tab` order (`tabIndex={-1}`) so `Tab` steps cleanly between fields, segmented controls, `Cancel`, and `OK` (the button stays clickable and `Enter`-activatable when focused).
  - Tabbing or `Shift+Tab`bing into an adjacent numeric field from an editing field opens that field immediately for hardware keyboard typing; exiting an editing field without closing the dialog returns focus to that field's button so focus never drops to the page body.
  - Tabbing past an untouched numeric field does not commit or lock its initial value.
- **Step 2 dimension/constraint guesses (RESOLVED, built):**
  - Canvas scale is 4 CSS px/mm at zoom 1.
  - The 11 constraint types and driving/reference types follow §7–8.
- Confirm unitless STL imports are treated as mm, and that default precision in inches is 0.001 in. (The display unit is per project, decided 2026-11-28.)
- Box select: left-to-right selects what is inside, right-to-left what it crosses (RESOLVED, built); on touch the selection bar's `Multi` toggle stands in for Shift+click (built).
- **Step 3 3D-view guesses (RESOLVED, built):**
  - Perspective field of view is 50° vertical; canvas scale stays 4 CSS px/mm at zoom 1.
  - Fit all uses the sketch-point AABB; switching to Part mode discards an in-progress tool and frames default iso.
  - New sketch on XY / XZ / YZ is implemented; Use selected face and Add plane stay disabled. Assembly stays disabled.
  - XZ sketch Y is −Z in world space (`yAxis = n × x`, right-handed). The 2D SVG stays for sketch-normal; Three.js is used off-axis, including solids.
- **Step 4 Extrude / selection guesses (RESOLVED, built):**
  - All closed profiles in the sketch become one feature. Opening Extrude looks at default iso.
  - Filters Face / Edge / Body (default Body) show in Part mode, with a Multi toggle. Box select is one-pointer drag when no sketch tool is active (left-to-right inside, right-to-left crossing); highlight is turquoise.
  - 3MF export is built (Files › Export 3MF); fillet/chamfer/hole/combine are built from `design/solid-tools/` (approved 2026-12-04).
- **Step 5 Outliner guesses (RESOLVED, built):**
  - Starts closed, slides out from the right (via right pull tab or `Features → Outliner`), and hides `STR` while open; floating position when undocked is session-only.
  - Row menu is Isolate, Rename, Duplicate, Delete, Move up, and Move down. Duplicate is for component, folder, and sketch only. Delete has no confirmation. Lock blocks rename/delete/reparent/reorder.
  - Isolate hides siblings under the same parent; Show all unhides every node. Tapping a sketch opens it; tapping a component makes it active. Hidden ancestors hide 3D bodies.
- **Step 6 Import / export guesses (RESOLVED, built):**
  - File commands in `Files` (bottom tabs) and `Settings` (right rail)
  - `.3da` as a zip of `project.json` (schema 2 with `document` + sibling `workspace`) + optional `imports/`, with the app version stamped, schema 1 migrated in memory (plus `pre-migration` snapshot and a one-time `Files` warning), newer schemas refused
  - Unitless STL treated as mm and 3MF units converted to mm, with no import-units prompt
  - Mesh imports (STL/3MF) as Outliner bodies not on the timeline; STEP through the kernel; STEP export refused for mesh-only projects
  - Share via the system share sheet when available, otherwise download; file picker only (no Web Share Target)
- **View cube axis-tinted edges:**
  - "Axis-tinted edges" means every cube edge is tinted by the axis it runs along (not only the three edges at one corner)
- **Step 7 hardening guesses (RESOLVED, built):**
  - Enforcing a 500 KiB gzipped JS (no WASM) CI budget is the right first load bar, with Phase 0 kernel numbers staying as already measured
  - `About` in `Settings` (`SettingsMenu`) as the place for version and licence pointers (`licenses/NOTICE.md`)
- **Main UI v2 and sketch guesses (2026-11-29; RESOLVED, built):**
  - Draw freely = tap points to chain lines (drag to arc), plus Line, Arc, Circle and Rectangle tools.
  - Constraint editing (under discussion): glyphs on geometry; tap selects and the hint pill names it; hold opens trash + swap; removed auto constraints are not re-added; add by selecting geometry and picking from the rail; a Show constraints toggle.
  - Constraint glyph letters H, V, ⊥; hold pop-up = Delete + swap.
  - Glyph visibility: `Show cons.` / `Show constraints` starts on (glyphs shown by default); turning it off hides them, except that they always show while Constrain is active.
  - Open-sketch Extrude starts at 0 mm (a surface); entering a thickness makes a solid.
  - Glyphs while Dimension or a drawing tool is active: visible but not tappable (guess, awaiting the owner).
  - Blocked move: "tool tip" = the hint pill; "bottom rail" = the bottom tab strip; the auto-fix is usually removing the constraint (or swapping it, or a reference dimension), with Apply and Not now; the blocking glyph glows orange.
  - Where does Assembly live next to the Mode drop-down? (Open: decided in the Assembly design folder, `AGENTS.md` §2 step 8.)
- **Built 2026-11-30, guesses (RESOLVED, built):**
  - Over-constrained dimension: ✓ OK greyed out until the conflict is resolved; ✗ Cancel drops it.
  - Auto constraints: 1° for H / V / ⊥, 2° for arc tangent; typed angles get no H / V.
  - Glyph hold menu: about 450 ms (or right-click), centred above the glyph.
  - Closing a gap removes H / V / parallel / perpendicular constraints the merge makes impossible.
  - Open-sketch thickness: a wall centred on the path, mitred corners, square ends; a 0 mm surface cannot Cut.
- **Main UI v2 shell rebuild step 2 guesses (2026-11-30; RESOLVED, built):**
  - `SIZE` slider scales node and glyph size (`0.7–1.6×`, default `1.0`) and `STR` slider sets snap radius (`4–32 px`, default `14 px`); both save as device-only preferences and `STR` hides when the Outliner or right menus are open
  - Open-sketch Extrude adds a `Body` row (`Add | Cut | New`) below the read-only `Result` (`Surface | Solid`) row only when thickened (`> 0 mm`) over an existing body
  - `NumberPad` sits above the bottom-right view-cube fan left of `STR` (`bottom: clamp(292px, 42vh, 326px)`) so it never covers fan buttons on inner screen or desktop
  - Rectangle dialog shows only `2-point corner` in the `Type` segmented row until a Center-rectangle mode is added
- **Main UI v2 shell rebuild step 3 guesses (2026-11-30; RESOLVED, built):**
  - Desktop auto-scale multiplies shell chrome above `1600 × 960` up to `1.5×` (reaching `1.5×` at `2560 × 1600`) while staying `1×` at `1024 × 640` and `1280 × 720` (`46 px` rail buttons, `>= 11 px` labels)
  - Keyboard `Tab` / `Arrow` focus shows the same `400 ms` tooltip as mouse hover (including disabled reasons, dismissed by `Esc`), while touch and pen never show hover tooltips
  - `Ctrl+S` triggers `.3da` export directly. `/` and `Ctrl+K` open command search (2026-12-01). `?`, `Shift+/`, and `F1` open shortcut help (2026-12-01)
  - Desktop edit extras (2026-12-01): `Shift+click` adds and `Ctrl`/`Cmd+click` toggles sketch entities and solids; `Ctrl`/`Cmd+A` selects all in the current mode; left-to-right box select is inside and right-to-left is crossing; `Ctrl`/`Cmd+D` duplicates and `Ctrl`/`Cmd+C` / `V` copy and paste with a 10 mm offset; `Shift+G` toggles the grid and `Shift+S` toggles snap; the cursor readout sits in the bottom bar; right-click on a selection offers Move, Duplicate, Copy, Paste, Construct, Hide, and Delete. Multi-select and the readout are desktop mouse only. Move in the menu only shows a hint. OK?
  - Empty-canvas tap after the last point shrinks the v2 tool dialog to a compact pill (`×`, `✓`, and `⤢ <Tool>`) at the dialog's top-left spot
- **Main UI v2 shell rebuild step 3c guesses (2026-11-30; RESOLVED, built):**
  - View cube uses an `84 px` cube (`TOP`/`FRT`/`RGT` visible; `Shift+click` reaches opposite faces) and a single-arc 6-button fan (`Look at`, `Home`, `Fit all`, `Zoom in` with hold for zoom out, `Iso`, `Roll` with hold or `Shift+click` CCW), with `P` for Persp/Ortho and `-` for zoom out in the shortcut map
  - Idle status pill reads `<Project> · <Part or Sketch> · <Tool>` (`Untitled` when unnamed, `Select` when no tool is open), and `Select` stays highlighted on the right rail in Part mode when no other right-rail tool is active
  - Bottom-left XYZ axis triad is screen-fixed (`X` red, `Y` green, `Z` blue) and non-interactive rather than rotating dynamically with the camera — OK for now?
- **Overlay projection in 3D (2026-12-01, RESOLVED, built):**
  - Tags (constraint glyphs, dimension labels, profile tags, open-end rings/tags, selected-node pill, live fields, snap ring, loupe target) are projected through the active sketch plane frame in the off-axis 3D view while a sketch is open
  - Glyphs, profile tags, open-end rings/tags, and the selected-node pill hide when no sketch is open, even when `Show sketch dimensions` is on
  - A tag whose anchor is behind the camera (`depth <= 0.1 mm`) or off-canvas is hidden rather than clamped
  - Constraint glyphs keep their constant screen size and 44 px touch target in 3D
- **Profile holes (2026-12-01, RESOLVED, built):**
  - Inner loops are always holes using even-odd nesting depth (depth 0 outer, 1 hole, 2 island; no region picking)
  - Overlapping or boundary-touching loops stay separate outer loops fused together, not XORed or cut as holes
  - A thickened open wall inside a closed profile is not a hole
  - Cut with a holed profile removes only the ring (leaving the inner hole material intact)
  - Profile fills render with SVG `fill-rule="evenodd"` so holes stay unfilled at rest and on hover; hovering inside a hole does not highlight the outer profile
- **True arcs and circles (2026-12-01, RESOLVED, built):**
  - Thickened open walls keep the sampled polygonal outline rather than analytic offset arcs
  - Display tessellation keeps the existing `standard` quality (`0.15 mm`)
  - Only Center + diameter circles and 3-point arcs are covered
  - Exact analytic curve test tolerances (±0.1% volume, 3 faces for a cylinder, 7 faces for a holed rectangle, 4 faces for a D-profile) replace the earlier polygonal approximations (~5223.3 mm³ → ~5214.6 mm³ on 30 × 20 + Ø10 mm × 10 mm)
- **Solver-driven node drags (2026-12-01, RESOLVED, built):**
  - Blocked move wins for all idle node drags, including Option A close-gap merges (locked dimensions are never silently unlocked and constraints are never deleted on a plain move)
  - Connected geometry follows the drag live via the solver (once per animation frame) and commits solved positions and updated unlocked/reference dimensions as one undo step on lift
  - When blocked, the dragged point stays at the closest solvable spot and that solved position is committed on lift (no command / no undo step when completely fixed)
  - Multi-blocker discovery reports a greedy minimal blocking set (first found, checking locked driving dimensions before constraints, up to 20 re-solves per blocked frame), exposed on the canvas via `data-drag-blocked` / `data-drag-blockers` and the test harness (`pendingBlockedFix` on lift).
  - A node fixed by locked Node X/Y dimensions is blocked at once; drags while a drawing tool is active are unchanged
  - Desktop pass: `Esc` during a drag cancels and restores the sketch immediately, and mouse drag matches touch and pen
- **Blocked-move auto-fix prompt (2026-12-01, RESOLVED, built):**
  - The auto-fix prompt appears on lift (not mid-drag), with no auto-dismiss timeout
  - **Apply fix** applies the Q6.1 fix to the first blocker, re-solves the node to the lift point, and lands fix + move as one undo step (rolling back any partial pre-block drag movement first so one Undo restores the pre-drag document); with two blockers, the first is fixed and the hint appends `(+1 more)`
  - Desktop shows the same bottom prompt with `Enter` = Apply fix and `Esc` = Not now, and phone Back / `Esc` = Not now; moving the pointer to hover/click the prompt keeps it open until answered or a new tap/drag/tool/menu starts
  - Dialog shortcut badges on desktop (2026-12-01): on desktop (`lastInputDevice === 'mouse'`), prompt buttons show inline `Esc` / `Enter` `<kbd>` badges (`>= 11 px`, styled like `DesktopTooltip` badges) with `aria-keyshortcuts="Escape"` / `"Enter"` and no `data-tooltip` so tooltips never cover the prompt message, while touch and pen keep plain buttons without badges
- **Projection framing (2026-12-01, RESOLVED, built):**
  - Ortho / Persp (fan, `P`, and a face lock into Ortho) keeps the target, the view direction, and the on-screen height at the target
  - Near and far planes scale with camera distance so a solid around the target is not clipped
- **3D viewport look (2026-12-01, RESOLVED, built; matched to the desktop viewport mockup):**
  - Studio key is world-fixed from the upper front-right and mostly overhead, with a softer fill from the upper front-left and a hemisphere sky/ground tint (no flat ambient)
  - Solids stay in the grey family (`#c8ced4`), matte (`roughness 0.6`, `metalness 0`) with a slight specular from the key
  - Feature edges use a `30°` threshold, thin lines at `#22272b` and about `75%` opacity, rebuilt with the solid
  - The sketch-plane grid fades out with distance (opacity, no ground disc), and a soft blurred footprint sits under solids
  - The 3D background is a radial graphite ellipse (`#2a3036` at 38% from the top, out to `#17191c`); the 2D sketch canvas is unchanged
- **Move gizmo in 3D viewport (2026-12-01, RESOLVED, built):**
  - Selecting a solid in Part mode and pressing `G` or tapping `Move` shows a constant-screen-size 3D translate gizmo at the selection centre (X red `#e5534b`, Y green `#57ab5a`, Z blue `#539bf5`, XY/YZ/ZX plane squares, and a white centre dot for view-plane dragging), with hover and active handles highlighted in `#ffd166` and rotate rings omitted
  - Dragging shows a dashed turquoise (`#2ec4c6`) start-position wireframe ghost, an active axis dashed guide with snap ticks, and a live delta readout chip (clamped clear of the bottom-right view cube)
  - `MovePanel` sits at top-left with `X`, `Y`, `Z` numeric fields, `Snap: Off | 1 mm | Grid` (`1 mm` default; `Ctrl` toggles snap during drag, `Shift` steps `0.1 mm`), and `Cancel` / `OK` using the standard desktop `Tab` / `Enter` / `Esc` dialog rules; typing while dragging overrides the active axis directly, and `Esc` or right-click cancels
  - One Move, two ways in (merge): `G` / rail `Move` with solids selected in Part mode (no open sketch) opens the gizmo; a whole sketch, sketch entities, a plane or an Outliner / Features row opens the Move card (no Snap row; Z greyed in a sketch). Both use the same panel and the same `Move N` timeline rows; `G` again closes either

- **2026-12-06 (project agent) - decisions on the open proposals from the build planning run, all RESOLVED under the self-approve rule (§15 "Resolved guesses"):**
  - **Shortcut keys for the planned sketch tools:** `S` (Spline, Sketch mode; it is already "new sketch on face" in Part mode) and `T` (Trim) are free and are taken. Polygon, Ellipse, Mirror and Offset get **no single key**: they are reached from their rail flyout and command search (`P` stays Ortho / Persp, `E` Extrude, `M` Measure). `Shift+E` and `Shift+M` stay free if the owner wants keys later. Every key a tool takes gets its row in the §14 map in the PR that builds the tool.
  - **Rails scope** (build item C): a structure and consistency pass, not new tools. R1 the Part rail built from the feature manifests (no per-tool props); R2 one generic rail flyout, with Modify as its first instance; R3 Select is pressed only when no tool, panel or right-rail tool is open, in both modes; R4 an audit of order, labels, tooltips and disabled reasons against the frames (a deviation is fixed or becomes a dated guess); R5 the shortcut decisions above; R6 hooks so Pattern, Spline and a Mesh group appear by adding a manifest entry. A rail group with no built tool is not drawn (no empty Shapes button; Shapes appears with Polygon).
  - **What the project file saves about visibility and screen state (build item D, built 2026-12-06):** the document keeps saving each node's eye and lock as today; the schema 2 `workspace` section saves the mode, active sketch tool + locked fields, open tool panel + draft (Part tools, Move, Modify/Project), Outliner/Features panels, camera, view-cube lock, selection (bodies by feature id) and ghost eyes (`ghostedIds`). Undo history, hover, ghost picks, drags, number-pad state and export dialogs are not saved; tools without an adapter (Export for machine, simulation) reopen as Select with a one-line pill. The rule that every Part ↔ Sketch change resets to auto-hidden stays; no sketch-layer visibility flag is added.
  - **Schema bump per new persisted type:** every PR that adds a persisted node kind or workspace field raises `schemaVersion` by one, ships the migration function and a frozen golden file for the new version, and keeps refusing newer files. Schema 2 is the workspace section; project images (`ImageNode`) are schema 3.
  - **Part-mode screens** (design folder `design/part-mode/`, to be drawn): the Part empty state (no body yet: the hint and which rail buttons are live), a selected body's context actions, and the multi-body selection summary. The face-on view cube states are already covered by `view-cube-01`.
  - **Mesh Mode scope:** M1 Mesh in the Mode drop-down, the mesh data model and vertex, edge and face selection; M2 the tools Add, Extrude, Subdivide, Merge and Delete (Merge on `Alt+M`, Delete immediate with Undo); M3 mesh Boolean with lazy `manifold-3d`. Inset, Bevel, Loop cut and Bridge are drawn in `mesh-mode-05` as later and are **not** shown on the rail until built (no inert buttons, as for flyouts).
  - **Live-check geometry (after the PR #145 rollback):** a live script derives expected sizes from the numbers it typed, never from on-screen boxes measured in Part mode, where the sketch plane is seen obliquely and offsets are foreshortened (the 15 mm circle sat 42 px from the canvas centre, not 60 px). The MT15 failure on deploy 60 was this script bug: reproduced locally on `f7ea88c` with the old formula (extents 38 and 68 reported, expected values off) and passing with the typed-number formula; the app's ghost extents equal the exact values.

### Open questions

- **Offset approach B** (the sketch Offset tool taking a reference line as its source): not designed yet; designed with the sketch Offset tool (`sketch-tools-04`).
