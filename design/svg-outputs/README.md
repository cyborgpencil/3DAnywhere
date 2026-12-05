# design\svg-outputs

**SVG outputs: one sketch, many outputs** (11 desktop frames drawn 2026-12-05; approved for build by the project agent under the owner's self-approve rule, after the owner lifted the SVG and CAM hold on 2026-12-05). Frames: `svg-outputs\mockups\` (desktop 1280 × 720). Source: `svg_outputs_v2.py` (uses `design\mockup-kit\sketch_tools_kit.py`, so rails, panels and colours match the sketch tool frames). PNGs are git-ignored; rebuild them with `python svg_outputs_v2.py`, then `python ../../mockup-kit/render_v2.py --size 1280x720 --scale 1 svg-out-0*.html`. Wider SVG import and export (`design\svg-wider`) is the input and file side; this folder is everything a sketch can be turned into.

The five uses: (1) SVG and sketches to G-code paths for pen plotters and laser engraving, (2) artwork (hatch fill, stroke to outline, 2D booleans, layers), (3) SVG to extrude for simple 3D prints, (4) 2.5D CNC simulation, (5) toolpaths for CNC routers, lasers and drag-knife or vinyl cutters (export only). All five read the same sketch: the sketch tools stay the only way to draw, and there is no second drawing system.

## Frames

| Frame                       | Shows                                                                                                                                                                                                                                                                                         |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `svg-out-01-layers`         | Layers section in the Features panel: Cut (red), Engrave (orange), Score (yellow), Draw (violet), each with an intent and a count; New layer; Selection → layer.                                                                                                                              |
| `svg-out-02-export-machine` | Files › Export for machine: Machine Laser / Pen plotter / Drag knife / CNC router, Format G-code / DXF, Controller GRBL / Smoothie / Marlin / LinuxCNC, one row per layer (power, speed, passes), Power mode M4 dynamic, Kerf, Order Inside first, File; numbered cut order and dashed travel moves on the canvas. |
| `svg-out-03-artwork-hatch`  | Modify flyout with Hatch fill, Stroke to outline and Combine regions; Hatch fill panel (Spacing, Angle, Cross-hatch, Outline Keep, Put on) with the hatch previewed in a region.                                                                                                              |
| `svg-out-07-stroke-outline` | Stroke to outline: the Modify flyout with the tool active; panel (Width, Join, Caps, Original, Put on) over a picked open path with its turquoise closed-outline preview. |
| `svg-out-08-combine-regions` | Combine regions: Modify flyout with the tool active; panel (Operation Union / Subtract / Intersect, Original, Put on) over two picked, numbered regions (badge 1 drawn on top of a constraint glyph) with the combined outline previewed in turquoise. |
| `svg-out-09-drag-knife` | Export for machine on Drag knife: Machine Laser / Pen plotter / Drag knife / CNC router, Format G-code / HPGL / DXF, Controller, per-layer Cut and Passes, Blade offset, Swivel above, Knife down · up, Order, File; turquoise swivel loops at the corners of a triangle and a Laser Kerf note. |
| `svg-out-10-dxf-export` | Export for machine with Format DXF on Drag knife: one Export On/Off per layer of the sketch (only its own layers) and File `bracket.dxf`; no Controller, Blade offset, Swivel or Knife rows (the cutter software adds the blade compensation). |
| `svg-out-11-offset` | Offset: Modify flyout with the tool active; panel (Distance with its number-pad button, Side Outside / Inside, Corners Round / Sharp, Original, Put on) over a picked region with its grown outer loop and shrunk hole loop previewed in turquoise. |
| `svg-out-04-svg-to-extrude` | Extrude opened from an SVG import with every closed region picked (holes by nesting), live turquoise preview, Regions All closed / Pick.                                                                                                                                                      |
| `svg-out-05-cnc-toolpaths`  | Export for machine on CNC router (Carvera Air profile): Stock, per-layer Operation (Profile outside, Pocket, Engrave), Depth, Tool; Step-down · stepover, Climb, Tabs, Feed / plunge / rpm, Safe Z; tool-centre paths and tabs over the dashed stock.                                                                                         |
| `svg-out-06-cnc-simulation` | 2.5D simulation (top view over the sketch, opened by Simulate): the stock with the pocket and part of the profile cut, the tool marker, a player (Play, step, speeds 1× to 300×, scrub, time, G-code line) and a checks panel (material removed, cut time, runs below the stock bottom, rapids inside material).                                                                                                                                                     |

## Build order (one feature per PR, Ship Loop)

1. **Layers + Export for machine (laser and pen plotter G-code) — BUILT (2026-12-05):** layer model on sketch entities (`SketchNode.layers`, `activeLayerId`, `SketchEntity.layerId`), `SketchLayersSection` in `FeaturesPanel`, `Files › Export for machine…` and Command search (`Export for machine…`, no default shortcut), GRBL / Smoothie / Marlin / LinuxCNC posts, M4 dynamic and M3 constant laser power, Z lift and servo pen lift, inside-first order, numbered order and travel preview in lazy `features/svg-outputs`. Kerf row omitted until step 4 brings offsets.
2. **SVG to extrude — BUILT (2026-12-05):** `Left out` row and `Extrude regions` button in `SvgImportReport`; opens Extrude on the imported sketch with header subtitle and `Regions: All closed | Pick` (`ExtrudeRegionsOverlay`, `ExtrudeFeature.profileIds`).
3. **Artwork tools:** **Hatch fill (and the `Modify` rail group) — BUILT (2026-12-05)** (`features/svg-outputs` Hatch panel, overlay and math in a lazy chunk, `ui/rails/ModifyFlyout`; the flyout lists only built tools); **Stroke to outline — BUILT (2026-12-05)** (frame `svg-out-07`; offsetting with `clipper2-ts` in the same lazy chunk); **Combine regions — BUILT (2026-12-05)** (frame `svg-out-08`; Clipper2 booleans in the same lazy chunk). Step 3 is complete.
4. **Offsets and drag knife — BUILT (2026-12-05)** (frame `svg-out-09`; Laser `Kerf` offset and the Drag knife machine with G-code or HPGL, blade offset, swivel and overcut, Clipper2 in the same lazy chunk). **DXF for cutters** (frame `svg-out-10`; Drag knife and Laser Format `DXF`, release 12) and the **Offset tool** (frame `svg-out-11`; tool-radius offsets by Clipper2, `Modify` flyout) are **BUILT (2026-12-05)** in the follow-up PR. Step 4 is complete.
5. **CNC router toolpaths — BUILT (2026-12-05)** (frame `svg-out-05`; the `CNC router` machine with the Makera Carvera Air profile: per-layer Profile outside or inside, Pocket and Engrave, a fixed three-tool list, step-down, climb, tabs, `.nc` G-code and a tool-centre preview; Clipper2 in the same lazy chunk). Frames `svg-out-10` and `svg-out-11` were redrawn to match the build in the same PR.
6. **2.5D simulation — BUILT (2026-12-05)** (frame `svg-out-06`; `Simulate` in Export for machine on the CNC router reads the exported `.nc` text back into a top-view stock heightfield with a player and cut checks; the analysis runs in a dedicated compute worker with chunked progress and cancel on close). The SVG outputs build order is complete.

## Step 4 resolved build guesses: Laser kerf and Drag knife (2026-12-05)

- **Kerf:** `Laser` gets a `Kerf` row (`0` to `2 mm`, default `0`); closed paths are offset by half the kerf (outer outward, holes inward) and holes that collapse are reported, not exported.
- **Drag knife:** third Machine choice. Format `G-code` (default; controller posts apply) or `HPGL` (`.plt`, `IN;SP1;` … `PU;SP0;`, 40 units per mm, passes repeat the path). Cut layers only by default.
- **Blade rules:** Blade offset `0.25 mm`, Swivel above `30°`, Knife down · up `-0.60 · 2.00 mm`; swivel arc at sharp corners in steps of at most `10°`, overcut of one blade offset on closed loops, flattening at `0.05 mm`, `F1500`, no `S` words.
- **Preview:** true-scale swivel loops (tiny at default zoom); the frame enlarges them.

## Step 5 resolved build guesses: DXF for cutters and Offset (2026-12-05)

- **DXF:** a Format on Drag knife and on Laser (new Format row G-code | DXF). ASCII DXF release 12 (`AC1009`, millimetres), one DXF layer per exported sketch layer, circles as `CIRCLE`, other paths as `POLYLINE` with arc bulges. Drag knife DXF is raw geometry (no swivel, no overcut); Laser DXF keeps the Kerf. With DXF the Controller, Power mode, Order and knife rows hide and each layer has one Export On/Off.
- **Offset:** closed regions picked like Combine regions; Distance `1.00 mm`, Side Outside | Inside, Corners Round | Sharp (miter limit 3), Original Keep | Remove, Put on Same layer | New layer (`Offset`, Cut); Outside grows outer boundaries and shrinks holes, Inside the reverse. The cutter radius is typed as the Distance.
- **File names:** a trailing `.3da` and any export extension are dropped from the project name for default names (`untitled.gcode`, `.plt`, `.dxf`, `.svg`).
- **Frames:** frame 08 shows badge 1 over a V glyph.

## Step 6 resolved build guesses: CNC toolpaths on the Carvera Air (2026-12-05)

- **SV11 built:** tool-centre paths from Clipper2 offsets (round joins), no `G41` / `G42`; climb by default (outside paths counter-clockwise, holes clockwise); tabs on outside profiles only.
- **SV20 built:** the operation is chosen per layer (`Off`, `Profile outside`, `Profile inside`, `Pocket`, `Engrave`); fixed tools T1 flat 3.175 mm, T2 flat 6 mm, T3 V-bit 60°; tabs 4 × 3.0 × 1.0 mm.
- **SV22 built:** the CNC settings (stock, step-down, stepover, direction, tabs, feed, plunge, rpm, safe Z, per-layer operations) are saved in the document; old documents open with the intent defaults.
- **Profile:** `Carvera Air` is the only profile (300 × 200 × 130 mm, 3,000 to 13,000 rpm, quick tool changer, `.nc`, millimetres), shown as a one-option select. Work zero is the sketch origin in X and Y and the stock top in Z; the stock is the sketch bounds plus a margin (default `5` mm) with a Z thickness (default `6` mm).
- **Defaults:** Cut is Profile outside at stock Z + 0.2 mm with T1, Engrave is Engrave at 0.3 mm with T3, Score, Draw and Extrude are Off; step-down `1` mm, stepover `40` %, feed `800`, plunge `300`, `12000` rpm, safe Z `5` mm.
- **Order and output:** per tool T1 to T3; pockets, then engraves, then profiles (holes first); `G1`-only G-code with `M6 Tn` and `M3 S`; ends `M5`, `G0 Z`, `G0 X0 Y0`, `M30`.
- **Warnings:** outside the work area, a depth well below the stock, and dropped regions are notes, never blocks (SV21). The Simulate button (step 7) is next to Export.
- **Frames:** `svg-out-10` lists only the sketch's own layers; `svg-out-11` has the number-pad button on Distance; the Machine rows list `CNC router`.

## Step 7 resolved build guesses: 2.5D simulation (2026-12-05)

- **Entry:** `Simulate` between Cancel and Export (CNC router only); `Back` or `Esc` returns, `Space` plays; `Export` in the panel writes the same file.
- **View:** top view over the sketch (no 3D scene); the stock heightfield cell is `max(0.25, sqrt(area / 300000))` mm; flat T1 and T2, 60° V-bit T3.
- **Player:** speeds `1×`, `10×`, `60×` (default), `300×`; scrub bar; time and line; cut time = cut length over feed + rapids at `4000 mm/min` + `15 s` per tool change.
- **Checks:** below the stock bottom is a note up to `0.5 mm` and a warning beyond (the default through cut is `0.20 mm`); a rapid inside material is a warning with a red cross; runs of lines are listed (12 at most), a click jumps there; never a block.
- **Limits:** 200,000 moves; the worker reports progress every 20,000 moves and is terminated on Back, Esc or Export; `G2` and `G3` counted as skipped.
- **Frames:** `svg-out-05` has Simulate; `svg-out-06` redrawn as the top-view panel.

## Resolved guesses (SV1 to SV22)

All RESOLVED by the project agent (owner rule 2026-12-04: the agent approves its own design guesses); any can be reopened. Also listed in `DESIGN.md` §15.

- **SV1:** one shared 2D path model read from the sketch; no second drawing system.
- **SV2:** millimetres inside; SVG export writes width and height in mm with a matching viewBox; px-only imports read at 96 dpi with the existing units override.
- **SV3:** holes by nesting depth (even-odd), the rule Extrude already uses; overlaps get a warning.
- **SV4:** arcs are kept to the last step; G-code flattens at 0.01 mm, or writes G2 / G3 where the controller allows.
- **SV5:** toolpath offsets and 2D booleans use Clipper2 (`clipper2-ts`, BSL-1.0) in its own lazy chunk; exact sketch offsets stay on OCCT.
- **SV6:** only MIT, Apache, BSD, BSL or LGPL-as-module code ships; GPL and AGPL tools are references only.
- **SV7:** files only; no machine streaming from the browser (no WebSerial).
- **SV8:** controllers GRBL, Smoothieware, Marlin and LinuxCNC; HPGL for cutters; DXF and SVG for Cricut and Silhouette style cutters.
- **SV9:** laser defaults: M4 dynamic power, kerf offset toward the waste, holes before outlines.
- **SV10:** drag knife: swivel arc at corners sharper than 30°, blade offset 0.25 mm by default, editable.
- **SV11:** CNC: the app writes tool-centre paths (no G41 / G42), climb by default, tabs on profiles.
- **SV12:** the 2.5D simulation is a top-view heightfield reading the app's own G-code back (analysis in a dedicated compute worker with chunked progress, cancelled on close; playback paints on the main thread); preview data only, never saved in the document or undo.
- **SV13:** an SVG colour becomes a layer label, never a cut width.
- **SV14:** raster photo engraving and image tracing are out of this design (vector only).
- **SV15:** frames live in `design/svg-outputs/`.
- **SV16:** the entry is Files › **Export for machine…** and command search; no default shortcut (browsers reserve most Ctrl+Shift letters).
- **SV17:** layers belong to a sketch and are listed in a Layers section of the Features panel; the first layer is Cut; new geometry goes on the active layer; intents are Cut, Engrave, Score, Draw and Extrude.
- **SV18:** artwork tools join the Modify group without single-key shortcuts; results are plain sketch geometry, live-previewed, one undo step.
- **SV19:** the import report gains **Extrude regions**; open paths are left out and named in the report.
- **SV20:** CNC operations are chosen per layer (Profile outside or inside, Pocket, Engrave); tools come from a small list (flat end mill, V-bit); default tabs 4 × 3.0 × 1.0 mm.
- **SV21:** simulation checks (a rapid move inside material, cuts below the stock bottom) are warnings or notes, never blocks; Export stays available. Outside-travel is not checked (the machine origin is not known).
- **SV22:** machine settings (controller, per-layer power and speed, tools) are saved with the document; the last used machine is remembered on the device.

## Step 1 resolved build guesses (2026-12-05)

- **Only built machines shown:** the `Export for machine` Machine segment lists only built machines (no inert buttons); all four (`Laser`, `Pen plotter`, `Drag knife`, `CNC router`) are built.
- **Kerf row omitted until step 4:** no Kerf row is shown until 2D offsets exist in step 4.
- **Layer colour tinting scope:** canvas strokes keep default colours while sketching and tint by layer colour only while `Export for machine` is open.
- **Sketch Y up & origin:** G-code keeps sketch Y up with machine origin at sketch `(0, 0)` and outputs `G21` / `G90` in mm.
- **Controller defaults:** GRBL / Smoothie / LinuxCNC scale laser power `S0–1000` and emit `G2`/`G3` arcs (circles as two `G3` arcs); Marlin scales `S0–255` and flattens arcs/circles/splines at `0.01 mm` chord tolerance. Pen servo emits `M3 S<n>` (GRBL / LinuxCNC), `M280 S<n>` (Smoothie), and `M280 P0 S<n>` (Marlin).

## Step 2 resolved build guesses (2026-12-05)

- **Left out wording:** single-segment open lines count as `open line` and multi-segment chains/arcs/splines count as `open path`; omitted when nothing is left out.
- **Extrude regions action:** shown next to `Copy report` as the primary turquoise button when at least one closed region was imported; clicking it closes the report and opens Extrude on that sketch in Part mode.
- **Minimal ExtrudePanel additions:** adds only the optional header subtitle (`Sketch N · R regions (H holes) · from <file name>`) and `Regions: All closed | Pick` row (default `All closed`), leaving normal Extrude panels unchanged.
- **Picked region storage:** `Pick` mode stores outer region ids in optional `ExtrudeFeature.profileIds` / `CutFeature.profileIds` (combined in `prepareKernelInput`); `All closed` leaves `profileIds` unset (`profileId: null`).
- **Even-odd holes & overlaps:** holes come from `buildProfileRegions` (even-odd nesting); overlapping loops keep Extrude's existing separate-outer-region fuse and warning behavior.
- **Canvas region picking:** `ExtrudeRegionsOverlay` projects even-odd region fills on the 3D canvas while `ModelSelectLayer` routes hover and click-to-toggle in `Pick` mode.

## Step 3 resolved build guesses: Stroke to outline (2026-12-05)

- **Picking:** hovering a line, arc, spline or circle of the active sketch highlights its whole chain (entities joined end to end within `0.01 mm`); click picks or unpicks it, several allowed. A circle or closed chain is one closed loop.
- **Defaults:** Width `1.00 mm` (minimum `0.05`), Join `Round` (miter limit 2), Caps `Butt` (no effect on closed loops), Original `Keep`, Put on `Same layer`.
- **Result:** plain closed loops of short line entities (curves flattened at `0.01 mm`) in one undoable command; an open chain gives one loop, a closed chain gives an outer and an inner loop (a ring). Over `20,000` segments an inline warning shows and `OK` is disabled.
- **Original Remove:** deletes the picked chain's entities. `Put on: New layer` makes a layer `Outline` with intent `Cut`.
- **Offsetting library:** `clipper2-ts` `3.0.0` (BSL-1.0, SV5/SV6), pinned and only imported inside the lazy `features/svg-outputs` chunk; the licence check allows `BSL-1.0`.
- **Pill:** while Hatch fill or Stroke to outline is open, the passive `Open shape · drag end to close` tip gives way to the tool's own hint (open paths are exactly what this tool picks).

## Step 3 resolved build guesses: Combine regions (2026-12-05)

- **Picking:** closed regions of the active sketch are hover-highlighted and picked or unpicked by click exactly like Hatch fill (holes by even-odd nesting). A numbered badge (1, 2, …) shows the pick order; two or more picks are needed (`0 regions` / `1 region` disable `OK`).
- **Operations:** Union (default), Subtract (region 1 minus every later region) and Intersect (the area common to all), computed with Clipper2 even-odd booleans so holes survive.
- **Result:** plain closed loops of short line entities (curves flattened at `0.01 mm`), holes as inner loops, in one undoable command. An empty result (for example disjoint regions with Intersect) shows `Nothing left` and disables `OK`; over `20,000` segments an inline warning shows and `OK` is disabled.
- **Original and layer:** Original `Keep` by default; `Remove` deletes the picked regions' boundary entities only where they are not shared with an unpicked region. Put on `Same layer` by default; `New layer` makes a layer `Combined` with intent `Cut`.
- **Badge position:** the badge sits just above the region's interior anchor so it clears the sketch's own `Profile N · closed` label.
