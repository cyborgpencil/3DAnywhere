# DESIGN.md - 3DAnywhere design and UX/UI

Last updated: 2026-11-28

This file holds design and UX/UI only: screen, layout, look, tools, interactions, snapping, dimensions, frame conventions, planned Phase 1 screens (projects, timeline, selection, errors, settings, shortcuts), desktop conversion (§4) and open design questions. Project info, status, folders and working rules are in `..\AGENTS.md`. Code, storage and format plans are in `..\ARCHITECTURE.md`.

## 1. What is designed

- **In:** Sketch mode on a plane. Add nodes, lines, rectangles, circles and arcs, type exact sizes, add dimensions and constraints, and finish with a sketch that has closed profiles, ready for Extrude.
- **Also drawn:** the 3D view around the open sketch, the top-rail mode menu, the Outliner, the Constrain tool and new sketch planes (§8, frames in `3d-view\mockups\`).
- **Next step, not designed yet:** Extrude, offered on the rail inside Sketch mode.
- **Planned for Phase 1, written in §§10–14, no frames yet:** project files and launch, the full timeline, Model selection, errors and diagnostics, system back, settings, shortcuts, command search and S Pen behavior. Each needs a design folder and frames before any code (see `..\AGENTS.md`). Folder names _guessed:_ `project-files`, `timeline`, `selection`, `errors`.
- **Desktop:** one app for mobile and desktop that adapts by screen size. Inner-screen navigation and tools convert automatically to desktop equivalents (2026-11-28). The conversion rules are in §4. One desktop frame so far: `design\desktop\mockups\desk-01-sketch-main.png` (the main sketch view with the tool bar, at 2560 × 1600).
- **Out:** everything else, including the cover screen, other devices, cloud accounts and sync.

## 2. Target screen: the inner screen

- **The inner screen:** unfolded and **held upright like a book**. Unfolded phone: 143.2 mm wide × 158.4 mm tall.
- **Native:** **2256 px wide × 2504 px tall** (the 2504 px long side runs top to bottom), 8.0", QXGA+. Source: [Samsung Korea specs](https://www.samsung.com/sec/smartphones/galaxy-z-fold8-ultra/specs/) and [Samsung US foldables guide](https://www.samsung.com/us/explore/mobile/buying-guide/introducing-the-latest-foldable-smartphones/).
- **Layout size:** 752 × 835 dp, at 3x density (835 dp × 3 = 2505, trimmed to 2504).
- **Fold:** vertical, top to bottom down the middle at **x = 376 dp** (1128 px). Keep key controls and popups off the crease; canvas geometry may cross it.
- **Reach:** the slim **top rail** across the top is **tappable as a whole** (2026-11-27); it holds the breadcrumb, mode, view tools (roll, Home, Fit all, Zoom, Pan, Persp / Ortho, Look at — decided 2026-11-29), view status, hint and input chips. Frequent controls go in the side rails, under the thumbs.
- Mockups show the app full screen, with no system bars _(guess: immersive mode while drawing)_.
- **Desktop** is the same app, adapting by screen size (2026-11-28). The first desktop target is **2560 × 1600** at **100% scaling**, so the CSS viewport is **2560 × 1600** (2026-11-28). Conversion rules are in §4.

## 3. Look

- **Graphite, dark theme.** Mostly graphite panels and canvas.
- **Turquoise = major accent:** the active tool, primary buttons, nodes, selection, the Apply highlight ring, the sketch preview and Extrude.
- **Orange = minor accent:** secondary highlights, dimension values and labels, locked-size badges, warnings.
- **Green = snapping** (rings, guides and "Snap · …" badges). **✓ Apply is green and ✗ Cancel is red.**
- Applied geometry is light grey-white so it reads apart from the turquoise preview.

## 4. Layout

### M1 Thumb Rails (inner screen)

- **The inner-screen layout is approved** (2026-11-27): the rail groups, the popup and number pad spots, hint wrapping and the arc's spot on the canvas, all as below.
- **Top rail (tappable):** breadcrumb `bracket.3da › Sketch 1 › Line`, the Outliner button, the **constraint-icons toggle**, the **view tools**, the view status, the **mode** (e.g. `SKETCH ▾`, opens the mode menu) and the input chips. The hint shows just under it. See §8 View cube and top rail.
- **The rails sit on the left and right edges, in thumb reach, below the top rail** (upper group from y 262 dp, lower group from y 428 dp):
  - **Left upper:** Construct (2026-11-28, owner approved the defaults). There is no Sketch · Model · Construct mode group; the top-rail mode menu switches modes. In step 1 Construct is an inert placeholder button.
  - **Left lower:** Finish sketch (while a sketch is open) · **Snap** · Undo · Redo · More _(More is also the planned home for project-file commands and Settings; §10 and §14)_
  - **Right upper:** Line · Rect · Circle
  - **Right lower:** Node · Arc · Spline · Dimension · Constrain, plus **Extrude** (large, turquoise) when a closed profile exists
- **Tool popup and Snap menu:** float at the lower left (x 84–296 dp, from y 410 dp), beside the left rail and left of the crease.
- **Number pad:** the **app's own number pad** (not the phone keyboard), lower right (x 459–665 dp, from y 630 dp), right of the crease, clear of the right rail (2026-11-27, confirmed 2026-11-28).
- **Hints and toasts** wrap to two lines (max 440 dp wide) so they clear the ViewCube.
- **Canvas:** the camera faces the sketch plane while drawing. A 5 mm grid, with red and green axes at the origin.

### Desktop conversion (same app, different placement)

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
  - With a tool on, **left-click and drag** (or click to place) does what a finger or the S Pen does when drawing.
  - With no tool on, **left-click a node to select it, then drag it**; left-click on empty space does not orbit.
  - **Middle-drag orbits, the wheel zooms, Shift+middle-drag pans** (already decided, §14).
  - **Esc** is the desktop equivalent of the Android back gesture. _Guess of the order:_ (1) close an open popup, menu or panel; (2) if a tool is active, leave it (with Apply / Discard when there is unapplied work); (3) Esc does **not** quit the app. Closing the tab or window still asks if there is unsaved work. Open question in §15.
  - **Hover previews** (snap and highlight) work with the **mouse** the way they work with S Pen hover _(guess)_. Open question in §15.
  - **No loupe** when dragging a node on the desktop _(guess)_; snap badges and guides are enough. Open question in §15.
  - Shortcuts follow the starter map in §14 (L, R, C, A, N, D, E, Ctrl+Z, Ctrl+Y, and so on). There are no two-finger or three-finger tap gestures for now (2026-11-28); undo and redo on the desktop use the tool bar buttons or the keyboard.
- **Input reminder** _(guess)_: the top-rail chips on the desktop show the mouse shortcuts (MMB orbit, wheel zoom, Shift+MMB pan) instead of the finger and S Pen chips. Open question in §15.
- **One desktop frame so far:** `design\desktop\mockups\desk-01-sketch-main.png` — the main sketch view with the tool bar, at 2560 × 1600. More desktop frames can follow later.

## 5. Rules for every sketch tool

- **Nodes: one style everywhere.** Standalone nodes, line and shape end nodes, corners and the arc's middle node all look the same: a turquoise dot with a soft halo. Labels such as "Start node" are turquoise pills.
- **Placing a node:** tap, or drag and release.
- **One finger draws when a tool is active.** With no tool on (2026-11-27): **tap a node to select it, then drag it**; one finger on empty space or on an unselected node orbits. The S Pen draws; **hover previews** (snap and highlight under the pen) and **palm rejection** are on (2026-11-28). There is **no side-button action** and pressure is ignored (2026-11-28). Two fingers pan and zoom. A keyboard or mouse plugged into the phone also works (shortcuts and command search: §14).
- **Typed sizes:** every size can be typed **on the canvas** (fields next to the shape, e.g. X/Y, W/H, L/angle, Ø) **and in the popup**. Both show the same value.
  - A typed value locks (orange with a lock icon) and becomes a locked dimension (see §7). That includes a node's typed X/Y, which lock as dimensions from the origin.
  - Tapping a canvas field opens the **app's number pad** at the lower right (2026-11-28). Its Next key moves to the next field.
- **Tool popup:** floats at the lower left beside the left rail (§4; 2026-11-27, confirmed 2026-11-28).
  - It changes with the active tool.
  - **✓ Apply (green)** and **✗ Cancel (red)** sit at the top, followed by size, then location (X/Y), then tool options.
  - **Only ✓ Apply finishes the current action.** No action finishes on its own: not after one segment, not when a shape closes.
  - **Tapping empty space only shrinks the popup to a pill** (✓ / ✗ / expand). Nothing is applied.
  - The popup can be dragged by its ⋮⋮ grip, collapsed, or docked.
- **The tool stays active after ✓ Apply.** Apply finishes the current action only; the tool does not turn off, so you can draw the next shape right away. One finger keeps drawing until you leave the tool.
- **Leaving a tool** (2026-11-27):
  - tap its highlighted rail button again, or pick another tool, or press **Esc** on a keyboard.
  - If you leave with unapplied work, an **Apply / Discard** prompt appears.
  - Not used to leave a tool: tapping empty space (it only shrinks the popup), two-finger taps, edge swipes.
- **Closed profiles** get a light fill and a "Profile N · closed" tag. Open shapes (an arc) are tagged "open path".
- **Extrude in Sketch mode** finishes the sketch for you, with no separate Finish Sketch step. It is next-step only.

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
- **Manual:** tap **Dimension** on the right rail → tap the geometry (one pick: line, circle, arc; two picks: node + node or node + line) → drag or tap to place the label → type the value in the popup (canvas label and popup stay in sync) → **✓ Apply**.
- **Dimension popup:** ✓ / ✗, then **Value** and **Precision**, then **Picks** (Pick 1, Pick 2), then **Type: Driving (locked) / Reference**. Circles always measure the diameter; arcs add **Show: Radius + angle / Radius / Angle**.
- **Over-constraint** (2026-11-27): the new label turns dashed orange and an orange warning in the popup says which size already sets it.
  - **✓ Apply** (never disabled) adds the new dimension as a **reference**.
  - A secondary orange button, **Use this one · unlock <old value>**, makes the new dimension drive and unlocks the old one.
  - **✗ Cancel** drops it.
  - The sketch never stays over-constrained.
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

- **Open shape:** a Line chain whose two end nodes don't meet. Each open end gets a dashed orange ring and an "open end" tag, and the hint says "Shape is open · 2 open ends". There is no fill and no Extrude until it closes.
- **Option A, drag an open end onto the other one** (2026-11-27):
  - With no tool on, **tap the open end node to select it, then drag it** (one finger on empty space or an unselected node orbits).
  - While a node is dragged, a **loupe** (magnifier) above the finger shows what is under it.
  - Near the other open end it snaps green ("Snap · node · closes"). On release the two nodes merge, the shape fills, and a "Shape closed" toast shows. **No ✓ is needed.**
  - A stretched segment that was **unlocked stays unlocked**; its length just changes (frame: 35.47 → 50.00).
  - A **locked segment does not block the drag:** dragging its node **unlocks that segment** (its label turns unlocked) and the length changes.
- **Option B, add a closing line:** pick **Line**, tap one open end (it snaps green), then the other (green snap). The new closing segment's length is **locked** (orange with the lock), like any closing segment, and the popup is up. **✓ Apply** closes and fills the shape; **Line stays on**, and the toast says "tap Line again to leave".

### View cube and top rail _(decided, 2026-11-27; frame: `view-cube\mockups\vc-01-view-cube-top-rail.png`)_

- **Top rail:** everything that sat along the top (breadcrumb, hint, "View: Top · Ortho" status, the SKETCH badge and the input chips, now icon-only) is one slim strip, 40 dp tall, across the top. **The whole top rail is tappable** (2026-11-27).
- **The view cube does most of the navigation on the phone.** Tap a face, edge or corner to snap to that view (face → that view, edge → 45° view, corner → iso view). Named-view snaps (cube face/edge/corner, satellite face buttons, Look at, Home, Fit all, roll, Finish-to-iso, and New sketch look-at) animate over **200 ms ease-out**, matching the earlier app (decided 2026-11-29, replacing 280 ms ease-in-out). With the system setting **reduce motion** on (`prefers-reduced-motion: reduce`), snaps are instant (decided 2026-11-29). Orbit, pan, or zoom during a snap cancels it and takes over. Zoom +/−, Persp / Ortho, and cube or empty-space drag stay instantaneous. Drag the cube to orbit; a press becomes an orbit drag after **4 px** of travel (decided 2026-11-29, replacing 6 px), otherwise it is a tap. **View tools** (roll, Home, Fit all, Zoom, Pan, Persp / Ortho, Look at) sit on the **top rail** (decided 2026-11-29).
- **All of these options stay:** **↺ / ↻ roll 90°**, **Home**, **Fit all**, **Zoom + / −**, **Pan**, **Persp / Ortho** toggle (always works; perspective from a sketch-normal view enters 3D view), **Look at** (view normal to the sketch). They sit on the **top rail** (decided 2026-11-29), not in rows beside the cube.
- **Place:** on the right, just below the top zone (from y ≈ 209 dp / 626 px), right of the fold, left of the right rail, in thumb reach.
- **Earlier-app parity (decided 2026-11-29, all six confirmed by the owner):**
  - **Satellite face buttons:** six buttons (Top, Bottom, Front, Back, Left, Right) on a compact ring around the cube, so faces hidden on the back of the cube are still one tap away. They are visually secondary to the cube, and each is a 44 px touch target.
  - **Movable cube card:** a 44 px drag handle moves the whole cube card. The position is saved on the device (browser storage, never in project files) and is kept inside the window on load, after a resize or fold, and when a saved spot is stale. Dragging the handle never orbits; dragging the cube never moves the card.
  - **Axis-tinted edges:** cube edges are tinted by the world axis they run along: X red, Y green, Z blue (Z up).
  - **Snaps:** 200 ms ease-out, instant with reduce motion, 4 px drag threshold (see above).

### 3D view, modes and planes _(decided, 2026-11-27; frames `3dv-01`, `3dv-02`, `3dv-06`)_

- **Rotating while sketching** (orbit, or a cube face/edge/corner that leaves the sketch's normal view) switches the top-rail mode to **3D view**. The sketch stays open and editable in 3D and stays on its plane.
- **Sketch planes:** you can **add a new plane**, or **use a selected face or plane** as the sketch plane.
- **Mode menu:** tapping the mode on the top rail opens a dropdown: **Sketch · 3D view · Model · Assembly** (one-line descriptions under each are a guess).
- **3D view rail** _(guess)_: when no sketch is open, the right rail holds New sketch · Plane · Axis, then Extrude · Measure · Move. New sketch opens a popup: **Use selected face**, **Add plane** (Offset / At angle / 3 nodes) or a base plane (XY / XZ / YZ).

### Outliner _(decided, 2026-11-27; frames `3dv-03`, `3dv-04`)_

- Opens from the top rail as a **side panel on the left half** of the inner screen (left of the fold). It can be **undocked, docked and moved around**.
- **Tools:** show/hide (eye), isolate, lock, rename / delete / duplicate, drag to reorder or regroup, search and filter. In the frames, eye and lock sit on each row, a ⋮⋮ handle drags the row, and Isolate · Rename · Duplicate · Delete are in a row menu _(guess)_.
- **Undocked:** drag its header to move it; dropping it on the left half docks it (a dashed dock zone shows), or tap its dock button.
- Each sketch lists its **constraints** under it.
- **Hierarchy:** **Assembly › Component › Body and Sketch**. Components can nest. Each component lists its construction planes and axes. Plain folders are allowed.

### Constraints v1 _(decided, 2026-11-27; frame `3dv-05`)_

- **Types:** coincident, horizontal, vertical, parallel, perpendicular, tangent, concentric, equal, midpoint, symmetric, fix.
- **Auto-add while drawing:** constraints are added automatically as you draw (e.g. from snaps).
- **Manual:** with the **Constrain** tool on the right rail: pick the geometry, then pick a type in the popup (types that don't fit the picks are greyed _(guess)_), then ✓ Apply.
- **Deleting a constraint** (2026-11-27): **tap its icon on the sketch, then Delete**, or delete it from the **constraint list under the sketch in the Outliner**.
- **Constraint icons** _(my reading of the owner's answer, pending confirmation)_: shown on the sketch by default, always shown while the Constrain tool is on, and a **top-rail toggle** hides or shows them.

## 9. Frame conventions

- **Inner-screen size:** those frames are **2256 × 2504 px** (2256 wide × 2504 tall). Laid out at 752 × 835 dp, rendered at 3x, trimmed to 2504 tall.
- **Desktop size:** desktop frames are **2560 × 1600 px**, laid out and rendered at 1x (100% scaling; 2026-11-28).
- **Only the app screen:** no captions, overview sheets or collages. An inner-screen frame opened full screen on the unfolded phone, or a desktop frame at 2560 × 1600, should look exactly like the app.
- **Names:** `sketch-NN-<step>.png`, `dim-NN-<step>.png`, `gap-NN-<step>.png`, `vc-NN-<step>.png`, `3dv-NN-<step>.png` and `desk-NN-<step>.png`, numbered in flow order, in each feature's `mockups\` folder. The frame lists with captions are in `design\README.md`.
- **Every inner-screen frame follows §2 to §4:** no controls or popups on the crease, the slim tappable top rail across the top, rails on the side edges. Desktop frames follow the desktop conversion rules in §4.

## 10. Launch, projects and files (planned, no frames yet)

- **First launch:** an empty canvas, ready to sketch. No tutorial, no sample project (2026-11-28). A one-line hint under the top rail: "Pick a tool to start" (2026-11-28).
- **Later launches:** open straight into the **last project** (2026-11-28).
- **Projects are local to the device.** No cloud, no account, no sync (2026-11-28). To move a project between the phone and the desktop, **export it and import it** (the phone share sheet, or a download / file picker on the desktop).
- **Autosave:** the app keeps up to **10 automatic snapshots** per project (2026-11-28). _Guess:_ a discreet "Saved" / "Saving" status in the top rail; snapshots are silent unless recovery is needed.
- **Recovery:** if the app finds unsaved or interrupted work at launch, **ask** before restoring it (2026-11-28): **Restore** or **Discard**. Discard leaves the last good snapshot.
- **Manual export is the backup.** Export a project file (the breadcrumb already uses the `.3da` name) and save or share it. Import the same file on the other device. Browser storage can be evicted, so an exported file is the durable copy.
- **File commands** _(placement guess: the **More** menu, and tapping the project name in the breadcrumb)_: New project, Open (import a project file), Rename, Duplicate, Delete (with a confirm), Export, Recent. Settings placement is in §14.
- New project starts an empty canvas. Snapshots already cover the previous project, so nothing is lost; Delete always asks.
- Design folder before code: `design\project-files\` _(guess of the name)_.

## 11. Timeline (planned, no frames yet)

- Phase 1 has a **full timeline**, not a short feature list (2026-11-28): **rollback, reorder, edit, suppress**.
- The timeline is the chronological feature list of the **active component** (Extrude and later features). The Outliner stays the tree of assemblies, components, bodies and sketches: the Outliner picks the component, the timeline shows its features.
- **Edit:** tap a feature to reopen its parameters (and for Extrude, to edit the sketch); ✓ Apply rebuilds.
- **Suppress:** the feature is skipped on rebuild and shown greyed; dependents that fail are marked (§13).
- **Reorder:** drag a feature; the model rebuilds. If a reference breaks, the moved feature or a dependent is marked failed and last-good geometry is kept.
- **Rollback:** a marker, or a tap on a feature, rolls the model back to that point; later features are dimmed and not applied. Moving the marker forward reapplies them.
- _Guess for place:_ a panel that can dock like the Outliner, or a strip along the lower canvas, left of the crease. Open question in §15.
- Design folder before code: `design\timeline\` _(guess of the name)_.

## 12. Model selection (planned, no frames yet)

- In Model mode you can select **faces, edges and bodies**, and you can **box-select** (2026-11-28).
- _Guess:_ a selection-filter control (Face / Edge / Body; more than one can be on) appears in Model mode, on the right rail or the top rail.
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

## 14. System back, settings, shortcuts and S Pen (planned)

### Back gesture and the Back button

- The Android back swipe or Back button **asks before leaving the app** (2026-11-28).
- **Order** (2026-11-28): (1) close an open popup, menu or panel; (2) if a tool is active, leave it (with the existing Apply / Discard prompt when there is unapplied work); (3) only then, a confirm prompt before leaving the app. Edge swipes still do not leave a tool by themselves (§5). The side rails get a **small inset** from the screen edges so a rail tap is not a back swipe (2026-11-28). Needs a real-device check.

### Settings

- **Units** (2026-11-28): millimetres are the default; **inches** are a display setting (details in §7).
- _Guess of other settings:_ storage status (used / available, last export); a way to export the diagnostics log; About (app version, an open question in the architecture doc). Snap defaults stay in the Snap menu.
- _Open question:_ do settings live in the **More** menu, or a gear on the top rail? _Guess:_ More.

### Undo and redo

- The Undo and Redo buttons are already in the left lower rail, and in the desktop tool bar (§4).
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

### S Pen

- Covered in §5: hover previews and palm rejection are on (2026-11-28); **no side-button action** and pressure is ignored (2026-11-28). Otherwise the pen stays simple (tap, drag, hover).

### Update available _(guess)_

- When a new app version is ready, show "Update available". Never reload in the middle of an edit. Accepting the update saves first, then reloads.

### Accessibility baseline _(guess)_

- Targets at least 24 CSS px (prefer 48 dp on the phone). Do not use color alone to mean something (✓ and ✗ already have icons as well as colors). Respect text scaling and reduced motion. Every drag has a tap or a typed alternative (already true for sizes).

## 15. Open questions

- View cube tools: moved to the top rail (decided 2026-11-29). No fold-away row under the cube.
- Constraint icons: is "shown by default + always with the Constrain tool + a top-rail toggle" right? _(Implemented as that reading in Step 2, still a guess to confirm.)_ Additional Step 2 guess: while Dimension is active, icons stay visible but are not tappable so mid-edge picks reach the geometry; tap-to-delete works when Dimension is not the active tool.
- **Sketch dimensions in 3D** (decided 2026-11-29): hidden outside sketch editing unless the user turns **Show sketch dimensions** on. That toggle is available both as a control and as a **More** menu option. When shown, dimension leaders stay attached to the geometry they measure (projected through the 3D camera), not frozen in sketch-plane screen space.
- **Step 2 dimension/constraint guesses to confirm:**
  - Canvas scale is 4 CSS px/mm at zoom 1.
  - Auto-constraints while drawing are horizontal / vertical on axis-aligned lines.
  - Dimension stays on after Apply; a complete pick can be applied with the default label offset if the user does not place the label.
  - The 11 constraint types, driving/reference types, and over-constraint swap-or-reference flow follow §7–8.
- Settings: in the **More** menu, or a gear on the top rail? _(Guess: More.)_
- Confirm unitless STL imports are treated as mm, and that default precision in inches is 0.001 in. (The display unit is per project, decided 2026-11-28.)
- Where should the timeline panel sit?
- Box select: is the left-to-right (inside) / right-to-left (crossing) convention OK? How does multi-select work on the phone (a toggle)?
- Desktop layout breakpoint: is **1200 CSS px wide or more** the right switch to the desktop layout? What should a narrowed desktop window use below that?
- Desktop tool bar: is a **horizontal bar under the top rail** (with labels and shortcut badges) the right conversion of the left and right thumb rails, or should the tools stay in side palettes?
- Desktop tool popups and the Snap menu: dock as a **right-hand side panel**, still undockable — OK?
- On the desktop, should size fields use the **hardware keyboard only** (no app number pad)?
- Desktop top rail: should **command search** sit in the top rail (as well as `/` or Ctrl+K, and More)?
- Desktop view cube: **top-right of the canvas**, just below the tool bar — OK?
- Desktop Outliner and other dockable panels: dock to the **left** of the canvas — OK?
- Esc as the desktop back gesture: close panels, then leave the tool, but never quit the app — OK?
- Mouse hover previews on the desktop, matching S Pen hover — OK? And **no loupe** when dragging a node with the mouse?
- Desktop input chips: show the mouse / wheel shortcuts instead of the finger and S Pen chips — OK?
- **Step 1 sketch UI guesses to confirm:**
  - Orbit: empty one-finger drag on empty space (touch or S Pen with no tool), middle-mouse, and view-cube drag all orbit, including from a sketch-normal view (which then switches the mode to 3D view). Confirmed 2026-11-29. Desktop mouse left-drag on empty space still does not orbit.
  - Switching Persp / Ortho always works, including from a sketch-normal view (perspective enters 3D view). Confirmed needed 2026-11-29.

  - App number pad bottom row uses `.`, `0`, and a 2-column `Done` button (with `Next ⇥` in row 2 column 4) — OK?
  - Tapping empty canvas shrinks the tool popup to a pill only once the current shape is placed (not mid-drag or before the final tap) — OK?
- **Step 3 3D-view guesses to confirm:**
  - Perspective field of view is 50° vertical; canvas scale stays 4 CSS px/mm at zoom 1.
  - The Pan control is a hint, not a tool; Fit all uses the sketch-point AABB; Finish sketch discards an in-progress tool, exits the sketch, and frames default iso.
  - New sketch on XY / XZ / YZ is implemented; Use selected face and Add plane stay disabled in Step 4. Assembly stays disabled. Model mode is live as of Step 4.
  - XZ sketch Y is −Z in world space (`yAxis = n × x`, right-handed). The 2D SVG stays for sketch-normal; Three.js is used off-axis, including solids as of Step 4.

- **Step 4 Extrude / timeline / selection guesses to confirm:**
  - Default distance 10 mm, direction positive along the plane normal; Add or Cut (cut the selected body, or the previous body if none is selected). All closed profiles in the sketch become one feature. Opening Extrude looks at default iso.
  - Timeline strip sits lower-left of the canvas, left of the fold, above the bottom edge (the hint bar stays top-center).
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

- **View cube parity guesses to confirm (2026-11-29):**
  - The handle sits at the card's top-left, left of the ring; the default card sits just below the top rail with its right edge at x ≈ 670 CSS px (left of the right rail on narrower screens). A long two-line hint can draw over the handle (the hint lets taps through, and the card can be moved) — OK?
  - Satellite labels are short chips (TOP, BOT, FRT, BCK, LFT, RGT), placed on the side each face points to in the cube's iso look: clockwise from straight up Top, Right, Front, Bottom, Left, Back — OK?
  - "Axis-tinted edges" means every cube edge is tinted by the axis it runs along (not only the three edges at one corner) — OK?
  - The card stays below the top rail and right of the left thumb rail (so the handle is never trapped under a rail), and 4 px inside the window edges — OK?
  - The cube itself still shows a fixed iso angle; it does not yet turn with the camera (the earlier app's live sync was not part of this change) — add it next?

- **Step 7 hardening guesses to confirm:**
- Enforcing a 500 KiB gzipped JS (no WASM) CI budget is the right first load bar, with Phase 0 kernel numbers staying as already measured — OK?
- About in the More menu as the place for version and licence pointers (`licenses/NOTICE.md`) — OK?
