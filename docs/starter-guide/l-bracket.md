# 3D Anywhere Starter Guide: Building a Parametric L-Bracket

Step-by-step CAD workflow from a clean 2D sketch to an editable 3D mounting bracket in [3D Anywhere](https://3danywhere.vercel.app/).

_Checked against Deploy 124 on 2026-12-08._

---

## Overview: What You Will Build

You will model a **4 in × 4 in L-bracket** (`0.25 in` thick) with a flexible width and mounting holes on both legs. Every key size and hole setting is tracked as a named parameter below so dimensions can be updated anytime without redrawing the part.

| Parameter            | Default                 | Role in Model                      | Notes                             |
| -------------------- | ----------------------- | ---------------------------------- | --------------------------------- |
| `leg_a_length`       | `4 in` (`101.6 mm`)     | Horizontal base leg length         | Sketch bottom edge (Step 1)       |
| `leg_b_length`       | `4 in` (`101.6 mm`)     | Vertical upright leg length        | Sketch outer back edge (Step 1)   |
| `bracket_width`      | `2 in` (`50.8 mm`)      | Extruded width of bracket          | Extrude depth (Step 2)            |
| `thickness`          | `0.25 in` (`6.35 mm`)   | Wall thickness of both legs        | Locked on both leg ends (Step 1)  |
| `hole_diameter`      | `0.375 in` (`9.525 mm`) | Mounting hole diameter             | Through-hole cut size (Step 3)    |
| `leg_a_hole_count`   | `2`                     | Mounting holes on Leg A            | Placed on horizontal leg (Step 3) |
| `leg_b_hole_count`   | `2`                     | Mounting holes on Leg B            | Placed on upright leg (Step 3)    |
| `hole_edge_offset`   | `1 in` (`25.4 mm`)      | Outer leg end to first hole center | Maintains edge clearance          |
| `hole_spacing`       | `1.5 in` (`38.1 mm`)    | Center-to-center hole pitch        | Used when hole count > 1          |
| `hole_center_offset` | `1 in` (`25.4 mm`)      | Lateral hole centerline            | Centered at `bracket_width / 2`   |

> **Live Build Note:** In the current live app, numeric fields accept literal values and simple math (`+`, `-`, `*`, `/`) rather than named parameter variables yet. Enter the default numbers above directly (click any orange locked dimension label anytime to edit), and keep these 10 parameter names as your reference table.

---

## Step 1: Start a New Project & Sketch the L Profile

1. **Create & name your project:** Click **Files** (bottom right) → **New project**, which opens in **Sketch** mode with the 5 mm ground/sketch grid ON by default (`Shift+G` or **Settings → Show grid** toggles it), **Node** (`N`) at the top of the left rail, **Array** on the right rail, and a single contextual right slider (`SNAP` when drawing or idle; the left `SIZE` slider is removed). Use **New sketch** on the left rail or **+** on the bottom tabs anytime to open the 3D plane picker for the six base planes (`Top · XY`, `Bottom · XY−`, `Back · XZ`, `Front · XZ−`, `Right · YZ`, `Left · YZ−`), **View plane (origin)**, or a selected face. Reopen **Files → Rename…** and name it `L-Bracket`.
2. **Set display units to inches:** Click **Settings** (bottom right rail), toggle **Units: mm** to **Units: in**, and click outside or press `Esc` to close the menu in one click. _(Click **+** on the bottom tab bar and choose a plane only when you want to add another sketch later.)_

![New project L-Bracket in Sketch 1 on the XY plane with display units set to inches](images/step1a-new-project.png)
_Figure 1A: Project renamed to `L-Bracket`, display units switched to inches (`X 0.000 Y 0.000 in`), and `Sketch 1` ready on the `XY` plane in **Sketch** mode._

3. **Draw the closed L profile:** Pick **Line** (`L`) on the left rail. Click 6 segments starting and ending back at the origin `(0, 0)` to form an L shape, then click **✓ OK** to commit and return to **Select**. Closing onto the first node shows `Profile 1 · closed` (and stays tinted even when orbiting in 3D).
4. **Anchor & dimension the legs:** Pick **Constrain → Fix** on the bottom-left origin corner and click **✓ OK**. Pick **Dimension** (`D`) and place the bottom edge (`4`), then re-pick **Dimension** (`D`) as needed after **✓ OK** (since **✓ OK** returns Sketch tools to **Select**) for the right end (`0.25`) and top end (`0.25`), then click the auto-locked vertical dimension label and change it to `4`. Press `F` to fit the view.

![Closed L profile in Sketch 1 dimensioned to 4.000 in legs and 0.250 in thickness](images/step1b-l-profile-sketch.png)
_Figure 1B: Closed L profile (`Profile 1 · closed`) on the XY plane with the origin fixed and locked driving dimensions of `4.000 in` × `4.000 in` and `0.250 in` wall thickness._

---

## Step 2: Extrude the L-Bracket into 3D

With your closed L profile ready, switch from 2D Sketch mode into 3D Part mode and extrude the profile by `bracket_width` (`2 in`).

1. **Switch to Part mode:** Open the **Mode** drop-down at the top left and select **Part** (or press `Alt+2`). Unconsumed sketches stay visible and selectable in Part mode (single-click in the viewport or **Outliner** selects a sketch as an input for **Extrude**, **Revolve**, **Split**, **Hole**, **Sweep**, or **Loft** without entering Sketch mode; **Outliner** eye toggles control visibility independently).
2. **Start Extrude:** Click **Extrude** (`E`) on the left rail. On the first 3D operation in a session, wait a few seconds for the 3D engine status pill to finish loading.
3. **Review Sketch, Filter, Operation & Regions, and set bracket width:** Confirm **Sketch** is set to `Sketch 1` (selecting a sketch beforehand pre-fills it, and hidden sketches stay listed in the **Sketch** dropdown) and keep **Filter** on **Profiles** _(switch to **Edges**, **Faces**, or **Bodies** for open-curve or face picking)_. Click the **Depth** field, type `2` for `bracket_width`, and press `Tab`. Keep **Direction** set to **One side** and **Regions** set to **All closed** _(once a body exists, **Operation** offers `New | Join | Cut | Intersect`, with one-sided `Cut` defaulting into the target body)_. **X-ray** turns on automatically (`auto` badge on the selection bar) with a translucent teal preview of the extruded L-bracket, and clicking **✓ OK** auto-hides only the consumed sketch in one undo step (Cancel preserves visibility) and restores X-ray.

![Extrude panel in Part mode showing Sketch 1, Filter Profiles, Depth 2.000 in, One side, Regions All closed, X-ray auto, and translucent teal L-bracket preview](images/step2a-extrude-panel.png)
_Figure 2A: The **Extrude** card with **Sketch** (`Sketch 1`), **Filter** (**Profiles**), **Depth** (`2.000 in`), **Direction** (**One side**), **Regions** (**All closed**), and **X-ray auto** active. The translucent teal preview updates live before you commit._

4. **Commit the solid & frame the view:** Click **✓ OK** (or press `Enter`) to create `Extrude 1` and return to **Select**. Click the **Fit** icon on the View Cube fan (or press `F`) to center the 3D solid.

![Solid 3D L-bracket in Part 1 after committing Extrude 1](images/step2b-extruded-bracket.png)
_Figure 2B: Completed 3D L-bracket (`Extrude 1`) in `Part 1 · Select`, ready for mounting holes on both legs._

> **Planned (Named Parameters):** Once named parameters are supported, you will bind **Depth** directly to `bracket_width` instead of typing a literal `2`. Today, typing `2` stores an editable feature depth that you can adjust anytime in Step 4.

### 3D Navigation Tips for Step 3

- **Orbit & Pan:** Middle-drag on the canvas to orbit around the bracket; `Shift` + middle-drag to pan; scroll the mouse wheel to zoom at the pointer. Dragging the canvas or View Cube never auto-snaps to a standard view.
- **View Cube, Fan & Numpad Shortcuts:** Click any face on the bottom-right View Cube (`TOP`, `FRONT`, `RIGHT`) to align squarely (`Shift`+click for the opposite face), or use Numpad shortcuts: `Num 1` (Front), `Ctrl+Num 1` (Back), `Num 3` (Right), `Ctrl+Num 3` (Left), `Num 7` (Top), `Ctrl+Num 7` (Bottom), and `Num 5` or `P` (**Ortho / Persp** toggle). Click **Fit** (`F`) to re-center.
- **Move Widget (`G`):** Select any solid body and press `G` (or click **Move**) to preview and adjust translation (`X`/`Y`/`Z`) and 3D rotation rings (`rot-x`/`rot-y`/`rot-z`) with `Esc` to cancel cleanly.
- **Navigation Presets (Settings):** Open **Settings → Navigation…** to switch between **Default** and **Blender** presets (each showing both mouse/keyboard and inner-screen touch bindings), toggle **Emulate 3-button mouse (`Alt+Left`)**, or toggle **Zoom to cursor**.
- **Touch / Inner Screen:** Under **Default**, single-finger drag orbits, two-finger pinch zooms, and numeric fields open the on-screen keypad (under **Blender**, two-finger drag orbits/pinches and three-finger drag pans).

---

## Step 3: Add Mounting Holes on Both Legs

In Part mode, one **Hole** feature places one or more through-holes on a single planar face. You will create `Hole 1` on Leg A (`leg_a_hole_count = 2`) and `Hole 2` on Leg B (`leg_b_hole_count = 2`), using exact face-local **Point X** and **Point Y** coordinates.

> **Face-Local Coordinates:** Every planar face sets `(0, 0)` at its center, with `X` running along the leg length and `Y` running across `bracket_width`. Hovering over a face shows a live readout so you can verify orientation before clicking.

1. **Configure Hole 1 on Leg A:** Click **Hole** on the left rail (auto **X-ray** activates while previewing). Confirm **Type** is **Simple** and **Depth** is **Through all**. Click **Diameter**, type `0.375` (`hole_diameter`), and press `Tab` (the right contextual slider also adjusts `DIA`). _(At default `0.01` display precision, this shows as `0.380 in` while cutting at `0.375 in`.)_
2. **Place & position Leg A holes (Reference + Offset or Point X/Y):** Click twice on Leg A's broad outer face (`Extrude 1 · front face`) to drop **Point 1** and **Point 2**. You can either click **Reference → Pick reference** to pick a body edge, vertex/sketch point, body object, or Outliner item and type `1` (`hole_edge_offset`) in **Offset** (or drag the `OFFS` right slider), or click each point chip directly to edit face-local **Point X** / **Point Y**: set **Point 1** to `X = 1`, `Y = 0` (`1 in` from the `4 in` outer edge, centered across the `2 in` width), and set **Point 2** to `X = -0.5`, `Y = 0` (`1.5 in` spacing). Click **✓ OK** to apply and close the dialog back to **Select**.

![Hole 1 dialog with Simple, 0.380 in diameter, Through all, Point 1 and Point 2 on Leg A](images/step3a-hole-leg-a.png)
_Figure 3A: Placing `Hole 1` (2 through-holes) on Leg A's outer face. Clicking any point chip opens **Point X** and **Point Y** fields for exact centered placement._

3. **Configure Hole 2 on Leg B:** Click **Hole** again and set **Diameter** to `0.375`.
4. **Place & position Leg B holes:** Click twice on Leg B's broad inner face (`Extrude 1 · right face`, which spans `3.75 in` between the inside corner and the top end). Set **Point 1** to `X = 0.875`, `Y = 0` (`1 in` from the outer tip) and **Point 2** to `X = -0.625`, `Y = 0` (`1.5 in` spacing). Click **✓ OK** and press `F` to inspect all four through-holes.

![3D L-bracket showing all four mounting holes cut cleanly through Leg A and Leg B](images/step3b-both-legs-holes.png)
_Figure 3B: After committing `Hole 2` on Leg B, all four `0.375 in` mounting holes cut cleanly through both legs._

> **Planned (Feature Pattern & Expressions):** **Pattern** (Linear Pattern for solid bodies) is live on the Part rail, while patterning individual **Hole** features with named parameter expressions is still planned. Once available, you will place one seed hole using `hole_edge_offset` and `hole_center_offset = bracket_width / 2`, then drive `leg_a_hole_count`, `leg_b_hole_count`, and `hole_spacing` directly without entering individual point coordinates.

---

## Step 4: Edit a Dimension & Rebuild

1. **Open the Timeline:** Click **Features** on the bottom-left rail to reveal the chronological timeline (`Extrude 1`, `Hole 1`, `Hole 2`).
2. **Re-edit `bracket_width`:** Double-click **Extrude 1** (or click its **Edit** button) to reopen the **Extrude** card. Click **Depth**, type `3` (widening `bracket_width` from `2 in` to `3 in`), and click **✓ OK**. All features rebuild cleanly with both sets of mounting holes intact.
3. **Edit sketch dimensions anytime:** To change `leg_a_length`, `leg_b_length`, or `thickness`, switch back to **Sketch** mode via the **Mode** drop-down (or press `Alt+1`), select the `Sketch 1` tab if needed, click any orange locked dimension label (e.g. `4.000`), enter a new value, and switch back to **Part** mode (`Alt+2`).

![Features panel showing Extrude 1, Hole 1, Hole 2 alongside the widened 3.000 in L-bracket](images/step4a-edit-dimension.png)
_Figure 4A: **Features** timeline open after updating **Extrude 1** depth from `2 in` to `3 in`; all three features show OK status and all four holes remain intact._

> **Planned (Parameters Table):** A unified Parameters editor will let you adjust `bracket_width` and have expressions such as `hole_center_offset = bracket_width / 2` automatically re-center the holes whenever the width changes.

---

## Step 5: Save & Export Your Bracket

1. **Open the Files menu:** Click outside the **Features** panel (or click **×**) to close it in one click, then click **Files** on the bottom-right tab bar.
2. **Save your editable project:** Click **Export .3da** (or press `Ctrl+S`) to download `L-Bracket.3da` as a backup, or **Share .3da** to send it. Projects stay local in your browser until exported.
3. **Export for fabrication or CAD:** Use **Export STL** or **Export 3MF** for 3D printing, or **Export STEP** (`L-Bracket.step`) for machining and downstream CAD assemblies. _(Optional per-body colors assigned in **Materials** mode — `Mat.` / `Alt+8` — save in `.3da` and export into `.3mf`.)_

![Files menu open beside the completed L-bracket showing Export .3da, STL, 3MF, and STEP](images/step5a-export-menu.png)
_Figure 4B: The **Files** menu showing project actions and export formats (`.3da`, `STL`, `3MF`, and `STEP`)._
