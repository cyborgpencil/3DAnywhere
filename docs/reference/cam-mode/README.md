# CAM Mode requirements (reference v2, 2026-12-08)

Reference copy filed 2026-12-08 under Reference > CAM Mode. Research and requirements only: nothing here is approved for build until the owner picks the topic batches (see section 9). Engineer Bot's CAM brief is merged (tags kept: [UNVERIFIED], [DERIVED], [RULE OF THUMB]; EB = Engineer Bot).

Tags: **MUST** = needed for a usable beginning-to-end 2.5D CAM Mode (phase 1). **LATER** = phase 2 or after.
Plain words: _toolpath_ = the line the cutter follows. _WCS_ = work coordinate system (where the part's zero is on the machine). _Post_ = the step that turns toolpaths into the machine's G-code dialect. _Drop-cutter_ = a method that lowers a virtual cutter onto a 3D surface to find how low it can go. _Z-map / heightfield_ = a grid storing one height per cell, used to simulate stock removal. _Waterline_ = cutting at constant heights, like contour lines. _Pencil_ = cleaning up concave corners a big tool missed.

---

## 0. Top findings (read this first)

1. **3D Anywhere already has a first pass of CAM.** On `main` there is a lazy CAM Mode (`Alt+6`, chunks C17â€“C21): stock and WCS setup, a 4-tool library, parallel and waterline finishing, pocket roughing, a 3D contour, drilling (G81/G83), a Z-map stock simulation, and a `.nc` post (`carvera-air`, `grbl`, `linuxcnc`). It runs in a worker through `@3da/compute` (ADR 0003: pure TypeScript, no OpenCAMLib).
2. **A separate 2.5D path also exists in SVG mode.** `Export for machine â†’ CNC router â†’ Carvera Air` does Profile (inside/outside), Pocket, Engrave, tabs, step-down, Clipper2 offsets, a `.nc` file, and a top-view 2.5D simulation that reads the exported G-code back. That is two CAM code paths with different models; CAM Mode should absorb the SVG one.
3. **The CAM Mode engine is thin, not finished.** From reading the code: `3D Contour` walks a rectangle around the stock box (not the part outline); `Waterline` pushes points away from the _stock centre_ (not a true offset of the slice loops); `Roughing` is a raster of drop-cutter heights per Z level (no true clearing strategy, no islands, no rest machining); drop-cutter scans a triangle list (no BVH). These are fine as scaffolding and need real engines before "full beginning to end".
4. **What is missing for a Carvera-CAM-class app:** 2.5D operations from faces and sketches in CAM Mode (Contour with tabs and lead-ins, Pocket with islands, Face, Chamfer, Thread, V-carve/Engrave), multi-setup WCS with flip, material library with per-tool feeds, a real tool/holder library, stock-model-aware simulation, a hardened Carvera post (Air quick-change tool numbers, probing and auto-level macros, A-axis rules), and a send path.
5. **Sending to the machine is the hard part in a browser.** The Carvera speaks TCP on port 2222 over Wi-Fi; browsers cannot open raw TCP (Direct Sockets exist only for Isolated Web Apps and were desktop-first). **USB via Web Serial is realistic** (Chrome for Android added full Web Serial in Chrome 148, stable 2026-05-05; to verify on the inner-screen foldable device). Wi-Fi send should be an optional later bridge. Offline `.nc` export is the must-have.
6. **No hard dependencies needed.** The repo already has the two libraries that matter (`clipper2-ts` for 2D offsets, `three-mesh-bvh` for fast mesh queries). OpenCAMLib is the only big candidate (LGPL, a multi-MB WASM) and should stay **optional and swappable**, as the OCCT WASM already is.

---

7. **Real bug on main (EB):** the CAM Mode post writes `G98 G81/G83` drill cycles for `carvera-air` and `grbl`. The Carvera community firmware does not support G73/G81â€“G83 (firmware issue #499) and GRBL 1.1 rejects canned cycles (error 20). Drill cycles must be expanded into explicit G0/G1 moves. Front of queue.
8. **Best reference (EB):** PureCutCNC (Apache-2.0), a browser 2.5D CAM with tabs, V-carve, peck/chip-break drilling, surface rough/finish, STEP via occt-import-js, and a GPU heightfield simulation design (`planning/SIMULATION_GPU_HEIGHTFIELD_DESIGN.md`: CPU grid is canonical, GPU texture mirrors it, dirty-region updates).

---

## 1. Goal and non-goals

**Goal.** A CAM Mode inside 3D Anywhere that takes a part (a modelled solid, or an imported STL, 3MF or STEP) and a stock, lets the user set up the work, choose tools, create 2.5D and 3D surfacing operations, preview and simulate them, and export safe G-code for the Makera Carvera Air (community firmware first), also generic GRBL/Smoothie. It works offline, on the inner-screen foldable device inner screen and desktop, and keeps CAD and CAM in one project.

**Non-goals.**

- **No copy of Makera CAM.** It is closed, proprietary software, free to Makera machine owners, and its code is not public (the `MakeraInc/MakeraCAM` GitHub repo only hosts release notes). We use its _public documentation_ only as a feature checklist. No decompiling, no file-format cloning of `.mkc`.
- **No hard dependencies.** Anything GPL is study-only. Any library we use must be MIT, BSD, Apache or BSL, or LGPL as a separate swappable WASM module (the pattern already used for OCCT).
- **No machine control UI** (jog, home, run) in phase 1. The community Carvera Controller does that. We export and optionally send.
- **No multi-axis simultaneous (4+1) or 5-axis.** 4th-axis indexed or rotary relief is LATER.

---

## 2. What Makera CAM does (scope reference, not to copy)

Source: Makera CAM User Guide (v0.2.x), Makera CAM page, release notes (latest listed `v0.2.1.9`, 30 Apr). I also checked the guide's screenshots: the main window has a menu bar, tool bar, **Stock** panel (Material, X/Y/Z size, Edit), a **Functions panel** (WCS tabs, 3D Models, 2D Layers, Path list), a **Design area** with a Top view gizmo, and an **Extended Properties panel** (per-operation form: Cutting Depth start/end/last pass, Safe Position safe Z and start XYZ, Tool with diameter, step down, feed 1000, plunge 300 mm/min), plus a status bar with live X/Y/Z. The workflow flowchart reads: Material library + Tool library â†’ Stock â†’ WCS â†’ Import design files â†’ Adjust objects â†’ Create toolpaths (choose tools, set parameters) â†’ **Calculate and preview** â†’ more toolpaths â†’ Export G-code â†’ Manufacture.

| Area                 | Makera CAM feature                                                                                                                                                                      | Notes from docs                                                                                                                                                                                                                          |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Project**          | Launch picker `3 AXIS` / `4 AXIS` / Open / Recent (10); `.mkc` project files                                                                                                            | 3-axis presets stock and WCS for Carvera/Air; 4-axis adds cylinder stock                                                                                                                                                                 |
| **Stock**            | Material (library), size X/Y/Z, shape (4-axis)                                                                                                                                          | Material drives tool presets and preview texture                                                                                                                                                                                         |
| **WCS**              | Multiple WCS tabs, each with its own layers and toolpaths; origin chosen from **10 control points** (top and bottom planes of the stock)                                                | Back-side WCS for flip machining                                                                                                                                                                                                         |
| **Import**           | Images (JPG/PNG/BMP), 2D (SVG, DXF), 3D (STL, STEP), PCB Gerber                                                                                                                         | `Create` makes simple 2D and 3D shapes; ellipse, rounded rectangle; Array                                                                                                                                                                |
| **Edit / transform** | Move, Rotate, Scale, Mirror with anchor points; Trace (image to vector, or contours from a 3D model)                                                                                    | Toolpaths do **not** auto-update after a transform; user edits and presses Calculate                                                                                                                                                     |
| **Tool library**     | Groups, tool types, geometry, tool number, per-material feeds and speeds, enable flag per material, import/export                                                                       | On Air, different tool numbers prompt a manual change; limit of 6 tool numbers was removed in v0.2.1-2                                                                                                                                   |
| **2D ops**           | Contour (Inside / Outside / On vector, offset), Pocket, Drilling, Thread milling, Chamfer                                                                                               | Contour: tabs (triangle or rectangle, width, thickness, auto tabs by spacing or count), ramping (distance, fixed or auto angle, start Z), cut order (Auto, Selection, Inside-out, Outside-in), climb or conventional, nested-shape rules |
| **Pocket strategy**  | Offset (inside-out, outside-in) or Parallel (front-to-back, back-to-front); multi-tool clearing from large to small tool                                                                | Tool containment inside/outside boundary for 3D pocket                                                                                                                                                                                   |
| **Drilling**         | Retract strategy None / Fixed Z / Relative (peck)                                                                                                                                       | Hole size comes from the tool, not the sketch                                                                                                                                                                                            |
| **3D ops**           | 3D Relief (STL; boundary = model, stock or selected vectors; depth allowance; max depth), 3D Contour, 3D Pocket (STEP faces picked), 3D Drilling and Thread from STEP faces, 3D Chamfer | Multi-tool combos, step down per tool                                                                                                                                                                                                    |
| **4th axis**         | Rotation Relief (STL/STEP), horizontal or vertical direction, tailstock option, stock cylinder                                                                                          | Rough and finish as two paths so chips can be cleared                                                                                                                                                                                    |
| **Laser**            | Laser Vector (line, fill, offset fill, multi-pass with focus offset) and Laser Image (brightness, contrast, gamma, bidirectional scan, line interval, angle)                            | Speed and power per path                                                                                                                                                                                                                 |
| **Preview**          | Toolpath preview with material-accurate cut simulation (3-axis added in v0.2.1-4)                                                                                                       | Show/hide fast moves                                                                                                                                                                                                                     |
| **Export**           | `Save All Paths` or export selected paths as G-code; reset tool numbers on export; header comments with stock, toolpath and tool info                                                   | Only toolpaths in WCS tabs are exported                                                                                                                                                                                                  |

**Not in Makera CAM** (as far as the public guide shows): pencil or rest-machining finishing, adaptive (constant-load) clearing, V-carve with depth, collision checks with holder or fixture, a scripting or macro system, probing cycles. Those are where we can differ, but they are not required.

---

## 3. The Carvera Air and its community software

### 3.1 Machine facts (Makera published specs; EB additions marked)

| Item                    | Carvera Air                                                                                                                                                                                                                                                                          |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Work area**           | 300 Ã— 200 Ã— 130 mm (X Ã— Y Ã— Z)                                                                                                                                                                                                                                                   |
| **Gantry clearance**    | 120 mm (Makera compare page; EB)                                                                                                                                                                                                                                                     |
| **Spindle**             | 200 W, closed loop, max **13,000 RPM**; firmware `spindle.max_rpm` default 13000. Minimum RPM conflicts: spec says 0, community text says about 3,000 **[UNVERIFIED]**                                                                                                               |
| **Max feed**            | Makera compare page lists 4,000 mm/min travel for the Air; EB found conflicting community numbers â†’ make max feed a profile field, conservative default **[UNVERIFIED]**                                                                                                           |
| **Tool change**         | **Manual.** `M6 T#` moves to the manual position, waits for the main-button press, then measures tool length (TLO) unless told not to. It only stops when the tool number changes, so every bit needs its own number. An ATC kit for the Air was announced; not in the owner's setup |
| **Collets**             | **Makera's own collet system, not ER11.** 1/8" included; 3, 4, 6, 6.35 mm sold separately; community notes 8 mm in the M6 S table; bit collars hold larger shanks. Gauge length differs per collet/collar and is not published                                                       |
| **Probing**             | Wired Z probe (auto Z, margin scan, auto-level) and a manual XYZ probe. Makera says its wireless 3D probe is not Air-compatible; community firmware supports 3D probes as `T9999` or `T>=999990`                                                                                     |
| **4th axis (optional)** | Rotary about X; workpiece Ã˜92 Ã— 200 mm; harmonic drive                                                                                                                                                                                                                             |
| **Laser (optional)**    | 5 W module; exact Air power command **[UNVERIFIED]**                                                                                                                                                                                                                                 |
| **Homing**              | Must home (`G28.2` / Controller home) before a job (EB, from earlier community notes)                                                                                                                                                                                                |

### 3.2 The owner's setup (defaults for CAM Mode; from Engineer Bot's measurements)

| Item                      | Value                                                                                                      | CAM impact                                        |
| ------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| **SMW fixture plate**     | 1/4"-20 threaded hole grid, about 306 Ã— 222 Ã— 17.8 mm                                                    | Lowers usable Z; origin can be a hole-grid anchor |
| **Hobby Mod Vise (1/4")** | Base 128 mm, jaws 95.5 mm wide, 27.05 mm tall, 25.4 mm parallel; max grip about 4.57 mm above the parallel | Jaw keep-out box; tabs and clamp rules            |
| **4th axis**              | Ã˜92 Ã— 200 mm workpiece; unit about 379 Ã— 91 Ã— 104 mm; spindle nose about Ã˜16                          | Chuck and tailstock keep-outs                     |
| **Probe**                 | Community probe, model unknown                                                                             | Offer both probe types; assume nothing            |
| **Controls**              | Xbox controller                                                                                            | No CAM impact                                     |
| **Firmware**              | Community firmware; update to 2.3.0c-RC2 not confirmed                                                     | Target 2.2.0c behaviour, test on RC               |
| **Learning plan**         | Scrap wood first, then aluminum (steel later)                                                              | Ship conservative wood and aluminum presets only  |
| **Makera CAM use**        | No record of the owner using it                                                                            | No migration or import needed                     |

### 3.3 Community projects

| Project                        | What                                                                                        | License                                | Use for us                                                                |
| ------------------------------ | ------------------------------------------------------------------------------------------- | -------------------------------------- | ------------------------------------------------------------------------- |
| **Carvera_Community_Firmware** | Smoothieware fork; Air fully supported; stable 2.2.0c, 2.3.0c-RC2                           | GPL-3.0                                | **Facts only**: implement documented G/M-code behaviour, never paste code |
| **Carvera_Controller**         | Python/Kivy desktop and Android sender (replaces Makera's sender); stable 2.2.0, v2.3.0-RC2 | GPL-2.0                                | **Facts only** (protocol, preview-header formats)                         |
| **Carvera_Community_Profiles** | Fusion 360, FreeCAD and Kiri:Moto posts, machine and tool files                             | **No license** â†’ all rights reserved | **Read only. Write our own post**                                         |
| **carvera-cli** (third party)  | CLI upload                                                                                  | none stated                            | Protocol study                                                            |

### 3.4 Post rules for the Carvera dialect (the post must follow these)

- **Millimetres only.** `G20` halts the machine. Start every file with `G21 G90 G17 G94`.
- **No canned drill cycles.** G73, G81, G82, G83 are not supported (firmware issue #499) â†’ expand pecks, chip-breaks and dwells into explicit `G0`/`G1`/`G4`. (Smoothieware has an optional drilling module, but the community docs say these codes aren't supported.)
- **Strip `G28.1`** (generic posts emit it and it breaks things). `G28` = go to clearance (not home); `G28.2` = home.
- **No `G41`/`G42`/`G43`** in the supported list â†’ the CAM writes tool-centre paths; tool length comes from `M6`/TLO **[absence in docs, not tested]**.
- **Arcs:** `G2`/`G3` with `I`/`J` on `G17` is the safe form (Smoothie V1 also takes `R`, not mixed with IJ).
- **Tool change:** manual `M6 T#` + button press. `T0` = probe, `T-1` = no tool, `T9999` / `T>=999990` = 3D probe. Optional `S` (collet code), `R`, `H` (custom TLO), `C` (calibrate on/off). After every change, restate modal state (WCS, plane, feed mode, absolute).
- **TLO:** `M491` calibrate, `M491.1` break check, `M493.x` set/read TLO.
- **Probing macros:** `G38.2â€“G38.5`; community `M460â€“M469.x` (tip, bore/pocket, boss/block, corners, single axis, axis angle, calibration); `M480.x` Makera-compatibility wrappers; `M495` margin / Z probe / auto-level, `M495 R` rotary-safe path; `G29`â€“`G32` grid probe and auto-level.
- **Work offsets:** `G54`â€“`G59` and `G59.1`â€“`G59.3` (9 total), `G10 L2`, `G53`.
- **Spindle:** `M3 S<rpm>` clamped to 13,000, `M5`; `M223` override.
- **A axis:** degrees; `G92.4 A0 S0` shrinks A to 0â€“360; `G93` inverse-time feed for rotary moves.
- **Other:** `M600` pause; `M98/M98.1/M99` macros (`/sd/gcodes/macros`); O-codes work only when playing a file; air/vacuum/light `M7/M9`, `M801/M802`, `M821/M822` mappings on the Air **[UNVERIFIED]**; laser `M321/M322` mode, `M325` power override **[Air power-set command UNVERIFIED]**.
- **Preview headers** the Controller reads (format facts from its GPL parsers; no code copied):
  - `;@MKR|TOOL|number=<int>|id=<string>|name=<string>|type=<string>|handlediameter=<float>|sticklength=<float>|shoulderlength=<float>|flutelength=<float>|diameter=<float>|tipdiameter=<float>|cornerradius=<float>|angle=<float>|halfAngle=<float>`
  - `;@MKR|STOCK|id=cuboid|length=<float>|width=<float>|height=<float>|diameter=<float>` (`id` is `cuboid` or `cylinder`)
  - `;@MKR|ORIGIN|id=<int>|type_name=<camelCase>|x=<float>|y=<float>|z=<float>` (`type_name` like `topFrontLeft`, `topCenter`; coordinates relative to the stock centre)
  - Tool `type` names: `flat end`, `ball nose`, `v-bit`, `engraving`, `bull nose`, `drill`, `thread`, `tapered ball nose`. If not emitted, the Controller just shows no preview extras.
- **End:** `M5`, retract Z, `M30`.

### 3.5 Other dialects

| Dialect                    | Key limits                                                                                                                                   |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| **GRBL 1.1**               | No `M6`, no canned cycles (`G81â€“G89`), no `G41/G42`, no `G43` (only `G43.1`), **no A axis**; errors `error:20`. Arcs IJ or R; `G93/G94` ok |
| **Smoothieware (generic)** | IJ arcs; optional drill module; treat like Carvera minus Makera macros                                                                       |
| **LinuxCNC**               | Full RS274NGC (cycles, comp, `M6`, O-words): the "ideal output" reference **[page not re-fetched]**                                          |
| **Marlin CNC**             | Arcs need `ARC_SUPPORT`; no tool change or cycles **[UNVERIFIED]**                                                                           |

### 3.6 File transfer

- **Wi-Fi:** Controller finds the machine by **UDP broadcast**, connects over **TCP port 2222** (one client at a time) and sends files with **XMODEM (8k blocks)**; firmware 1.0.4+ / community firmware also has a framed Makera protocol (`M485.x` switches). **USB serial** uses the same XMODEM path. **SD card:** `/sd/gcodes/`.
- **Browser reality:** a web page cannot open raw TCP or UDP, so a PWA cannot reach the Air over Wi-Fi (Direct Sockets are Isolated-Web-App only). Web Serial exists on desktop Chromium and Chrome 148 release notes add it on Android; **whether the inner-screen foldable device reaches the Air's USB serial is UNVERIFIED.**
- **v1 decision:** export `.nc` â†’ share/save â†’ Carvera Controller app (Android) or SD card. Direct upload only in v3, if browser support is verified on the device.

---

## 4. Open-source building blocks

The owner wants no hard dependencies. **USE** = already in the repo. **CANDIDATE** = optional, lazy, behind an adapter. **REFERENCE** = read ideas, write our own code.

| Block                                                                                     | What it gives                                                                                                                                                                                        | License                                                                               | Tag                                                                                                                                                       |
| ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **PureCutCNC** (`PureCutCNC/purecutcnc`)                                                  | Browser 2.5D CAM: tabs, V-carve (offset/skeleton/medial), peck/dwell/chip-break drill, surface rough/finish, STL/OBJ/STEP/SVG/DXF import, simulation, post converter; GPU heightfield sim design doc | **Apache-2.0** (LICENSE file; `package.json` field empty)                             | **REFERENCE, best one**; small code reuse legal with attribution and NOTICE                                                                               |
| **Clipper2** (now `PolyClipping/Clipper2`; the AngusJohnson repo was archived 2026-10-28) | Polygon offset and booleans                                                                                                                                                                          | BSL-1.0                                                                               | Engine is C++/C#/Delphi                                                                                                                                   |
| **clipper2-ts** `3.0.0`                                                                   | TS port of Clipper2                                                                                                                                                                                  | BSL-1.0                                                                               | **USE (already a dependency)**; test coverage **[UNVERIFIED]**. Clipper2-WASM (BSL-1.0) is the alternative                                                |
| **three-mesh-bvh** `0.10.0`                                                               | Ray, closest-point, shapecast: drop-cutter, gouge checks, mesh â†’ heightmap                                                                                                                         | MIT                                                                                   | **USE (already a dependency)**                                                                                                                            |
| **occt-import-js** `0.0.23`                                                               | STEP/IGES/BREP â†’ triangle mesh only (what PureCutCNC uses)                                                                                                                                         | LGPL-2.1                                                                              | **CANDIDATE** only if CAM must avoid the full OCCT worker; the repo already imports STEP through `replicad-opencascadejs` (LGPL-2.1), so reuse that first |
| **manifold-3d** `3.5.5`                                                                   | Robust mesh booleans: repair, stock-from-model (too slow for per-move sim)                                                                                                                           | Apache-2.0                                                                            | **CANDIDATE** (also planned for Mesh Mode C09)                                                                                                            |
| **delaunator** `5.1.0`                                                                    | Delaunay triangulation â†’ approximate medial axis for V-carve                                                                                                                                       | ISC                                                                                   | **CANDIDATE** (tiny)                                                                                                                                      |
| **cavalier_contours**                                                                     | Offsets that keep arcs as arcs (â†’ G2/G3)                                                                                                                                                           | Apache-2.0 (npm packaging **[UNVERIFIED]**)                                           | **REFERENCE** (Rust/WASM)                                                                                                                                 |
| **openvoronoi**                                                                           | Exact medial axis                                                                                                                                                                                    | LGPL-2.1, C++, no verified browser build                                              | **REFERENCE**                                                                                                                                             |
| **OpenCAMLib**                                                                            | Drop-cutter, push-cutter waterline, cutter shapes                                                                                                                                                    | GitHub LGPL-2.1 vs npm LGPL-3.0, npm build stale (2023.1.11) â†’ **license conflict** | **REFERENCE / later CANDIDATE** after the license is settled                                                                                              |
| **Kiri:Moto** (`GridSpace/grid-apps`)                                                     | Z-level rough, contour, topo raster, tabs; has a Carvera profile                                                                                                                                     | Repo says MIT, but the **CAM source files say "All Rights Reserved"**                 | **REFERENCE only**; no code until the maintainer clarifies                                                                                                |
| **FreeCAD CAM**                                                                           | Profile, Pocket, Adaptive, Helix, Engrave, Deburr, Surface, Waterline                                                                                                                                | LGPL-2.1 (adaptive library license **[UNVERIFIED]**)                                  | **REFERENCE** (ideas, parameter names)                                                                                                                    |
| **jscut**                                                                                 | 2D pocket, V-carve concepts                                                                                                                                                                          | GPL-3.0                                                                               | **Do not copy**                                                                                                                                           |
| **OpenBuilds CAM**                                                                        | 2.5D CAM                                                                                                                                                                                             | AGPL-3.0                                                                              | **Do not copy**                                                                                                                                           |
| **CAMotics**                                                                              | G-code simulation                                                                                                                                                                                    | GPL (license field "NOASSERTION") **[UNVERIFIED]**                                    | **REFERENCE only**                                                                                                                                        |
| **cncjs**                                                                                 | Web sender UI                                                                                                                                                                                        | MIT                                                                                   | **REFERENCE** (sender UX)                                                                                                                                 |
| **Carvera Firmware / Controller / Profiles**                                              | Protocol and dialect facts                                                                                                                                                                           | GPL-3.0 / GPL-2.0 / none                                                              | **Facts only, no code**                                                                                                                                   |
| **libfive**                                                                               | Implicit modelling                                                                                                                                                                                   | MPL-2.0                                                                               | Not needed                                                                                                                                                |

Rule for the build agent: write our own small engines, test with fixtures, never paste GPL, AGPL, unlicensed or "All Rights Reserved" code; any WASM sits behind the `CamComputeEngine` interface (ADR 0003) and is listed in `licenses/NOTICE.md`.

---

## 5. What the current repo gives CAM Mode (read on `main` via GitHub only)

| Fit item              | State on `main`                                                                                                                                                                                                                                                            | Implication                                                                                                                                                                                          |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Mode system**       | `ModeManifest` + lazy module; CAM is `Alt+6`, order 6, `ownObjectTypes: ['cam']`, ghosts bodies; rail: Setup, Tools, Roughing, Finishing, Drilling, Simulate, Post `.nc`                                                                                                   | New ops add rail entries and commands; no framework change                                                                                                                                           |
| **Document model**    | `ProjectDocument.cam: { setup, tools, operations }` (schema 8). `CamOperationKind` has only 5 kinds; `CamTool` kinds `flat/ball/vbit/drill`; one `CamStockSetup` (one WCS)                                                                                                 | Needs a schema bump for multi-setup, 2.5D ops, holders, materials. Additive                                                                                                                          |
| **Kernel / geometry** | B-rep solids in an OCCT WASM worker (extrude, revolve, fillet, hole, boolean, shell, sweep, loft, patterns, split). Imported **STL, 3MF and STEP** become mesh bodies in an import registry (`ImportedBodyRecord`, triangle soup, positions in mm). STEP goes through OCCT | CAM reads **triangle meshes** (tessellation of solids, or imported soup) for 3D ops; for 2.5D it also needs **face loops, edges and hole axes** from the kernel (a new additive read API; see risks) |
| **Mesh mode**         | Designed (C05â€“C09), not built; planned `@3da/mesh`, `manifold-3d`                                                                                                                                                                                                        | CAM must not depend on it; may reuse later                                                                                                                                                           |
| **Compute**           | `@3da/compute` `JobManager`: worker jobs, progress, cancel, transferable typed arrays, result cache. CAM jobs: `cam:finishing`, `cam:roughing`, `cam:contour`, `cam:drilling`, `cam:simulate`                                                                              | New ops are new job kinds; no new infrastructure                                                                                                                                                     |
| **Existing 2.5D**     | `features/svg-outputs`: CNC router post for Carvera Air, Profile/Pocket/Engrave, tabs, Clipper2, `.nc`, `cncSimulation.worker` (reads `.nc` back)                                                                                                                          | Fold into CAM Mode; keep SVG's Export for machine as a thin front-end on the same engine                                                                                                             |
| **Post**              | `generateCamGcode` (`carvera-air` / `grbl` / `linuxcnc`, G54â€“G56, G81/G83) writes one op per call; header `T# M6`, `M3 S`                                                                                                                                                | Needs tool-change prompts, multi-op file, A axis, probing, custom blocks                                                                                                                             |
| **Machine geometry**  | `CARVERA_AIR_DIMENSIONS_MM` (bed 306Ã—222Ã—15, SMW plate 306Ã—222Ã—17.8, Hobby Mod Vise two-half, tool setter, spindle nose) used by mockups                                                                                                                               | Reuse as fixture and collision bodies                                                                                                                                                                |
| **Budgets**           | ADR 0003 / `ARCHITECTURE.md` Â§16: **900,000 B gz total precached JS**, 12,000,000 B gz WASM (OCCT uses 7.26 MB), CAM engine target < 8 KB gz today                                                                                                                        | CAM must stay a lazy chunk and be tuned; a CAM WASM would use up to ~4.7 MB                                                                                                                          |
| **E2E**               | `cam-finishing`, `cam-roughing-sim`, `cam-shading` journeys exist                                                                                                                                                                                                          | Extend, don't replace                                                                                                                                                                                |
| **Docs/chunk plan**   | `design/cam-mode` (5 desktop mockups, Carvera Air scale), `design/chunk-plan` C17â€“C21, ADR 0003. The chunk plan still says "C++ WASM" in C18's title while ADR 0003 decided pure TS                                                                                      | Docs sync item: align C18 wording                                                                                                                                                                    |

Conclusion: **CAM Mode needs to be deepened, not started.** The architecture (lazy mode, worker, document slice, post) is sound; the engines and the data model need to grow.

---

## 6. Start-to-finish user flow (target)

```
New project / open â†’ CAM Mode (Alt+6)
  1. Choose machine profile (Carvera Air 3-axis | Air + 4th axis | Generic GRBL | Smoothie)
  2. Pick part(s): modelled solid, or Import STL / 3MF / STEP
  3. Stock: box from part bounds + margin, fixed size, or cylinder (4th axis later); material
  4. WCS: pick origin from 10 stock control points (top/bottom corners, centre) ; add Setup 2 (flip) if needed
  5. Workholding: pick preset (SMW plate, Hobby Mod Vise, parallels) â†’ fixture bodies for checks
  6. Tools: choose from library (groups, per-material feeds), assign unique tool numbers
  7. Add operations: Face, Contour, Pocket, Drill, Chamfer, Thread, Engrave/V-carve, 3D Relief, Parallel, Waterline, Pencil, Rest rough
  8. Calculate (preview toolpath; stale badge when geometry or params change)
  9. Simulate (material removal, gouge, collision, rapid-in-material, time estimate)
 10. Post: choose dialect, tool-change style, probing/auto-level macros â†’ preview G-code text
 11. Export `.nc` (offline)  â†’  optional: Send (Web Serial USB; Wi-Fi bridge later)
 12. Print a setup sheet (tools, WCS, stock, order, estimated time)
```

---

## 7. Feature list (MUST vs LATER)

### 7.1 Setup and stock

| Feature                                                                                                               | Tag   |
| --------------------------------------------------------------------------------------------------------------------- | ----- |
| Machine profile (Air 3-axis default): travel limits 300Ã—200Ã—130, RPM 3kâ€“13k, feed limits, tool-change style, post | MUST  |
| Stock box from part bounds + margin; fixed size; top Z datum                                                          | MUST  |
| Stock from imported mesh or from a sketch extrusion (custom shape)                                                    | LATER |
| Cylinder stock (4th axis)                                                                                             | LATER |
| Material library (name, hardness class, preview) and link to tool feeds                                               | MUST  |
| Units mm (inch display toggle)                                                                                        | LATER |
| Part transform in CAM (move/rotate/flip/mirror relative to stock, without editing the CAD body)                       | MUST  |
| Auto "orient for best setup" suggestions                                                                              | LATER |

### 7.2 WCS and probing

| Feature                                                                                                 | Tag                                |
| ------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| WCS from 10 control points (top and bottom: 4 corners, edge midpoints, centre)                          | MUST                               |
| Multiple setups (G54â€“G59.3, 9 available) each with own ops; back-side flip with part mirror and datum | MUST                               |
| Setup sheet with the probing instructions (Z probe, margin, auto-level steps)                           | MUST                               |
| Post emits probe/auto-level macros as opt-in lines (`M495`, `G32`, `M491`)                              | MUST                               |
| Probing cycles as CAM operations (bore, boss, corner via `M461`â€“`M466`) for a true 3D touch probe     | LATER (probe identity unconfirmed) |
| 4th-axis calibration helpers (`M469.x`)                                                                 | LATER                              |
| Auto-level compensation preview                                                                         | LATER                              |

### 7.3 Tools, holders and feeds

| Feature                                                                                                                                                                                                                                                                                                                                                                                                                    | Tag                                         |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| Tool library with groups, import/export CSV (v1 built; same field schema so JSON can be added later), unique tool numbers (Air only stops when the number changes)                                                                                                                                                                                                                                                         | MUST                                        |
| Tool record fields (EB): `id, number, name, type (flat, ball, bull, vbit, engrave, drill, chamfer, tapered, thread), diameter, cornerRadius, flutes, fluteLength, overallLength, stickOut, shankDiameter, vAngleIncluded, tipDiameter, material, holder {type, collet, collar, diameter, length}, coolant, tlo, per-material defaults {rpm, feedXY, plungeFeed, rampFeed, stepdown, stepover, finishLeave}, notes, source` | MUST                                        |
| Map tool types to the `;@MKR                                                                                                                                                                                                                                                                                                                                                                                               | TOOL` names so the Controller preview works | MUST |
| Collet field (1/8" default; 3, 4, 6, 6.35 mm; 8 mm per community) and gauge length per collet/collar (the owner's example assemblies 25.5 and 31.5 mm)                                                                                                                                                                                                                                                                     | MUST                                        |
| Material library (wood, plastic, aluminum; steel marked "engraving / very light only")                                                                                                                                                                                                                                                                                                                                     | MUST                                        |
| **Air starting presets (Makera manual "Feed & Speed" table, 1/8" class):** wood/plastic 0.5â€“2 mm per pass, 500â€“1000 mm/min, plunge about 300, about 10,000 RPM; aluminum/copper 0.1â€“0.2 mm, 300â€“500 mm/min, plunge about 200, about 12,000 RPM. Labelled "starting point â€” test on scrap", editable, start at the low end                                                                                        | MUST                                        |
| Feeds helper with the formulas below, warnings above 13,000 RPM or the machine max feed                                                                                                                                                                                                                                                                                                                                    | MUST                                        |
| Holder and collet geometry for collision checks                                                                                                                                                                                                                                                                                                                                                                            | LATER                                       |
| Import Fusion `.tools` files                                                                                                                                                                                                                                                                                                                                                                                               | LATER                                       |

**Formulas** (standard machining; EB):

- Spindle speed: `n [rpm] = 1000 Â· Vc / (Ï€ Â· D)` (Vc in m/min, D in mm), clamped to 13,000.
- Feed: `vf = n Â· Z Â· fz` (Z flutes, fz mm per tooth). Implied Air chip loads [DERIVED, single flute]: aluminum about 0.025â€“0.04 mm/tooth, wood about 0.05â€“0.1.
- Chip thinning when radial engagement `ae < D/2`: `fz_adj = fz_target Â· D / (2 Â· âˆš(ae Â· (D âˆ’ ae)))`.
- Plunge about 30â€“50 % of XY feed; ramp about 50â€“70 % [RULE OF THUMB].
- Stepover: flat roughing â‰¤ 40â€“50 % D in hard material, up to 60â€“70 % in wood or plastic; stepdown â‰¤ 0.5â€“1 D wood, â‰¤ 0.1â€“0.5 D aluminum on small machines [RULE OF THUMB, tune].
- Ball-nose scallop: `h = r âˆ’ âˆš(rÂ² âˆ’ (s/2)Â²)`, so `s = 2 Â· âˆš(2rh âˆ’ hÂ²)` on flat ground [DERIVED; effective step shrinks on slopes].
- V-carve depth: `depth = clearance / tan(vAngle / 2)` (clearance = distance to the nearest boundary). Check: 90Â° bit, 1 mm clearance â†’ 1 mm deep. One source writes `clearance Â· tan(angle/2)`, likely a typo **[UNVERIFIED link]**.
- Chamfer: cone radius at the top `r_s = tip/2 + d Â· tan(vAngle/2)`; chamfer width on top = `r_s âˆ’ o` (o = path offset) [DERIVED].
- Climb direction: with `M3` (clockwise from above) and a right-hand cutter, **climb keeps the material on the left of travel**, so an outside contour runs counter-clockwise and an inside wall clockwise; conventional is the reverse [DERIVED, test on scrap].

---

### 7.4 2.5D operations (from sketches, face loops and holes)

| Operation                                                                                                                                                                                            | Tag                    | Notes                             |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- | --------------------------------- |
| **Face / Level** (clear the top, zigzag/offset)                                                                                                                                                      | MUST                   |                                   |
| **Contour** inside / outside / on-line with offset, climb or conventional, multi-depth, finish pass, stock to leave                                                                                  | MUST                   | nested-shape rules like Makera    |
| **Tabs** (triangle/rectangle, count or spacing, auto)                                                                                                                                                | MUST                   | SVG path already has 4 fixed tabs |
| **Lead-in / lead-out** (arc or line), ramp entry (distance, angle, auto) and helical entry                                                                                                           | MUST                   |                                   |
| **Pocket** with islands, offset (in/out) and parallel strategies, multi-tool rest clearing                                                                                                           | MUST                   | Clipper2 rings; island-aware      |
| **Drill**: spot, peck, chip-break, dwell, **written as explicit G0/G1/G4 moves** (no canned cycles on Carvera or GRBL); nearest-neighbour hole order; holes from `HoleFeature` and cylindrical faces | MUST                   |                                   |
| **Chamfer** (V-bit or chamfer tool on edges/outlines; formula Â§7.3)                                                                                                                                 | LATER (v2, per EB)     |                                   |
| **Engrave** along a path or text; **V-carve** (depth = clearance / tan(half angle); medial axis via delaunator or offset mode; clear wide areas with an end mill first)                              | MUST (both, v1 per EB) |
| **Thread mill** (internal/external, hand, multi-pass)                                                                                                                                                | LATER                  |                                   |
| **Adaptive / constant-engagement clearing**                                                                                                                                                          | LATER                  | big win on a 200 W spindle        |
| **Slot, rest machining, trochoidal**                                                                                                                                                                 | LATER                  |                                   |
| Cut order (Auto, Selection, Inside-out, Outside-in), tool-change ordering to minimise swaps                                                                                                          | MUST                   |                                   |
| Custom G-code block / pause (`M600`) / comment operations                                                                                                                                            | MUST                   |                                   |

### 7.5 3D surfacing (imported detailed mesh or B-rep)

| Feature                                                                                                                                                                    | Tag                                      | Notes                          |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- | ------------------------------ |
| **Mesh prep:** tessellation tolerance control for solids, import units and axis check, triangle count and bounds readout, optional decimate and weld, non-manifold warning | MUST                                     |                                |
| **Acceleration:** `three-mesh-bvh` for drop-cutter; worker transfer of typed arrays                                                                                        | MUST                                     |                                |
| **3D Relief** (Makera's strategy; height-map driven roughing and finishing inside a boundary: model, stock or selected vectors; depth allowance; max depth)                | MUST                                     |                                |
| **Parallel / raster finishing** with ball, bull-nose, flat, V cutters; angle; stepover; gouge-safe with exact cutter edge cases                                            | MUST                                     |                                |
| **Waterline** from real slice loops stitched and offset by cutter radius (Clipper2), constant-Z with flat-area detection                                                   | MUST                                     | existing code is a placeholder |
| **3D roughing (Z-level pocket)** that honours stock-to-leave and islands                                                                                                   | MUST                                     |                                |
| **Rest roughing / rest finishing** (stock model after previous ops, so a small tool only cuts what is left)                                                                | LATER (needs stock model)                |
| **Pencil** (concave corner clean-up)                                                                                                                                       | LATER                                    |
| **Scallop / constant stepover (offset-on-surface)**                                                                                                                        | LATER                                    |
| **3D contour** around the real part silhouette with tabs                                                                                                                   | MUST (the current one is a bounding box) |
| **Surface selection and avoid-regions** (pick faces to machine or avoid) for B-rep and STEP                                                                                | LATER                                    |
| Large-mesh path: 200kâ€“2M triangles, progress and cancel, memory guard                                                                                                    | MUST                                     |
| Triangle-count tiers: warn above ~500k, offer decimation                                                                                                                   | MUST                                     |

### 7.6 4th axis

| Feature                                                            | Tag   |
| ------------------------------------------------------------------ | ----- |
| Rotary stock, A-axis post (degrees, `ShrinkA`), indexed 3+1 setups | LATER |
| Rotation relief (horizontal and vertical, tailstock)               | LATER |
| A-axis simulation (needs volumetric or dexel stock)                | LATER |
| Rough/finish as separate toolpaths with chip-clearing pause        | LATER |

### 7.7 Laser

| Feature                                                                                                | Tag                                                     |
| ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------- |
| Laser vector (line, fill, offset fill, passes with Z focus step) and laser image (halftone/dot matrix) | LATER (SVG outputs already exports laser G-code; reuse) |
| Safety prompt before laser jobs                                                                        | MUST when laser ships                                   |

### 7.8 Toolpath engine pieces

| Piece                                                                                                                                           | Tag                                             |
| ----------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| Toolpath IR: typed arrays of moves (rapid / feed / plunge / arc), tool, feed, per-op metadata; shared by preview, simulation, post and SVG path | MUST                                            |
| 2D offsetting and booleans (Clipper2, round/miter joins, arc fitting)                                                                           | MUST                                            |
| Pocket clearing (offset rings + islands, zigzag, with corner smoothing)                                                                         | MUST                                            |
| Linking: lead-in/out, retract heights, minimum retract inside stock, rapid-over-part safety                                                     | MUST                                            |
| Arc fitting (G2/G3) to shrink files and give smooth motion                                                                                      | MUST (the SVG post uses only G1 today)          |
| Drop-cutter (flat, ball, bull, V, cone) on BVH                                                                                                  | MUST                                            |
| Collision and gouge: tool vs part (gouge), shank/holder vs part and stock, fixture vs rapids                                                    | MUST (tool vs part and rapids) / LATER (holder) |
| Time estimate with acceleration model                                                                                                           | LATER (simple feed estimate MUST)               |
| Deterministic output (same input gives byte-identical G-code)                                                                                   | MUST                                            |

### 7.9 Simulation

| Feature                                                                                                                                                                                                                                                                                      | Tag                           |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| Toolpath preview in the 3D view: rapids, feeds, plunge colours, per-op show/hide                                                                                                                                                                                                             | MUST                          |
| **Z-map heightfield** (CPU grid canonical, GPU texture mirror, dirty-region updates, after PureCutCNC's design; 0.05â€“0.25 mm cells, adaptive and tiled) stock removal with play/scrub/speed, resolution by stock size; remaining stock shown against the part (gouge and leftover colours) | MUST                          |
| Checks: cut below stock bottom, rapid in material, gouge into part, tool over fixture                                                                                                                                                                                                        | MUST                          |
| Simulate **the exported `.nc`** (what you see is what you run)                                                                                                                                                                                                                               | MUST (already the SVG design) |
| Volumetric / dexel simulation for A axis and undercuts                                                                                                                                                                                                                                       | LATER                         |
| Holder collision visualisation                                                                                                                                                                                                                                                               | LATER                         |

### 7.10 Post-processor

| Feature                                                                                                                                                                                                                                                | Tag                   |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------- |
| **Machine-neutral, arc-aware IR â†’ post(config)**; config: units (mm only on Carvera), arcs IJ or linearize, drill expansion, tool-change style, comment style, line numbers off, header metadata, spindle dwell, max feed clamp, safe Z, program end | MUST                  |
| **Carvera dialect (Air first)** following Â§3.4: `G21 G90 G17 G94`; no `G20`; strip `G28.1`; expanded drilling; manual `M6 T#` with unique numbers; restate modal state after each change; `M3 S` â‰¤ 13,000; end `M5`, retract, `M30`                 | MUST                  |
| `;@MKR                                                                                                                                                                                                                                                 | TOOL`, `;@MKR         | STOCK`, `;@MKR | ORIGIN` preview headers | MUST |
| **Fix today's bug:** replace `G98 G81/G83` output for `carvera-air` and `grbl` with explicit moves                                                                                                                                                     | MUST (front of queue) |
| Opt-in probing and auto-level lines (`M495`, `G32`, `M491`), and `M600` pause before the first cut                                                                                                                                                     | MUST                  |
| **GRBL 1.1** dialect: no `M6` (comment + `M0` pause instead), no cycles, no comp, no A axis                                                                                                                                                            | MUST                  |
| LinuxCNC kept as the "ideal" reference dialect                                                                                                                                                                                                         | LATER                 |
| 4th-axis output (`A` degrees, `G92.4 A0 S0`, `G93` inverse time, `M495 R`)                                                                                                                                                                             | LATER                 |
| Laser output (`M321/M322`, power)                                                                                                                                                                                                                      | LATER                 |
| One combined file per setup, plus per-op export; reset tool numbers option                                                                                                                                                                             | MUST                  |
| Golden-file tests per dialect and a dry-run linter (feed 0, NaN, out of travel, `G20`, `G28.1`, canned cycles present)                                                                                                                                 | MUST                  |

---

### 7.11 G-code export and sending

| Feature                                                                                               | Tag                           |
| ----------------------------------------------------------------------------------------------------- | ----------------------------- |
| Offline `.nc` export (download, share sheet on Android), file name from project and setup             | MUST                          |
| G-code viewer and "diff against previous export"                                                      | LATER                         |
| **Send over USB (Web Serial)** with framed Carvera protocol, or Smoothie text, upload to `/sd/gcodes` | LATER (after export is solid) |
| **Wi-Fi send** via helper bridge (browsers cannot open TCP port 2222)                                 | LATER, optional               |
| Print setup sheet (PDF/HTML)                                                                          | MUST                          |

### 7.12 Inner-screen touch UI

| Feature                                                                                                                                           | Tag  |
| ------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| Operation list as a bottom sheet; the parameters form as a panel that never covers the canvas by more than ~half (752 Ã— 835 CSS px inner screen) | MUST |
| One "Calculate" per op, a stale badge when inputs changed, no auto-recalc on every edit                                                           | MUST |
| Number fields with the existing number pad; units and ranges shown                                                                                | MUST |
| Long-press for context menu (duplicate, hide, move up/down), drag to reorder                                                                      | MUST |
| Pen and touch pick of faces and edges for ops                                                                                                     | MUST |
| Desktop layout like Makera (Stock, Functions tree, properties) using existing panel patterns                                                      | MUST |
| Mockups first for every screen                                                                                                                    | MUST |

### 7.13 Offline and performance

| Feature                                                                                                     | Tag  |
| ----------------------------------------------------------------------------------------------------------- | ---- |
| All engines in Web Workers via `@3da/compute`; progress, cancel, result cache by input hash                 | MUST |
| CAM stays a lazy chunk; engine JS budget tracked against the 900,000 B gz cap; WASM only if a measured need | MUST |
| Memory guards for large meshes and fine Z-maps (warn, coarsen)                                              | MUST |
| Deterministic results, cached derived data (not stored in the project file)                                 | MUST |

### 7.14 Tests and safety

| Feature                                                                                                                                                                                                                              | Tag   |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----- |
| Unit tests per engine with tiny fixtures (cube, cylinder, hemisphere, STL slab) and golden G-code                                                                                                                                    | MUST  |
| Property tests: no move outside machine travel; Z never below stock bottom plus tolerance; tabs always leave material                                                                                                                | MUST  |
| Playwright journey per op family on desktop-mouse, and a touch journey on inner-screen-touch                                                                                                                                         | MUST  |
| **Safety warnings**: dry-run prompt, "first run with spindle off", travel-limit check, RPM/feed clamps, laser eye protection, 4th-axis clearance; warnings never block export (existing SV21 rule) but are listed in the setup sheet | MUST  |
| Verified-on-machine log: the owner runs a test cut and records results per post version                                                                                                                                              | LATER |

---

## 8. How this fits 3D Anywhere's architecture

```
 CAD kernel (OCCT worker)        imported meshes (STL/3MF/STEP)
        â”‚  tessellation + face/edge/hole loops          â”‚ triangle soup
        â–¼                                               â–¼
   CAM data model (document.cam, schema bump)  â—„â”€â”€ sketches/layers (SVG outputs)
        â”‚ setups, tools, operations (small JSON, on the timeline/history)
        â–¼
   @3da/compute JobManager â”€â”€â–º cam worker(s): offsets (Clipper2), drop-cutter (BVH),
        â”‚                        waterline, clearing, linking, simulation
        â–¼ typed arrays (toolpath IR)           derived, cached by input hash, not saved
   Toolpath layer (three.js)  â”€â”€â–º Simulation (Z-map) â”€â”€â–º Post (dialect) â”€â”€â–º .nc
                                                                â”‚ optional
                                                       Web Serial send / Wi-Fi bridge
```

- **Rules kept:** CAM edits never trigger OCCT rebuilds (CAM-G1); heavy work is in workers; derived data is not in the project file; every change updates the live docs (AGENTS.md, DESIGN.md, `design/cam-mode`, mockups).
- **Additive kernel read API:** `getFaceLoops`, `getEdgeWires`, `getCylinderFaces` (for holes). Not a rewrite. Changes that would modify existing feature code stop for review (rewrite-scope rule).
- **SVG outputs convergence:** one engine, two front doors. SVG mode keeps `Export for machine`, calling the same 2.5D engine; no behaviour change for existing users.
- **`CamComputeEngine` interface (ADR 0003)** stays the seam where a WASM engine (OpenCAMLib or our own) could drop in.

---

## 9. Suggested chunk breakdown: topic batches (reconciled with Engineer Bot's v1 / v2 / v3)

Mockups come first for each topic batch; partial implementations ship behind feature flags.

| Release        | Wave | Topic batch                                   | Contents                                                                                                                                                                           | EB order                           |
| -------------- | ---- | --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| **v1**         | 0    | **CAM-POST-SAFETY**                           | Fix: expand drill cycles, strip `G28.1`, mm only, RPM clamp 13,000, `;@MKR` headers, golden tests. Small, front of queue                                                           | v1 post                            |
| v1             | 0    | **CAM-ENGINE-IR**                             | Arc-aware toolpath IR, `CamComputeEngine` contract, linking (retract tiers, stay-down links), schema bump 8 â†’ 9 (setups, materials, holders)                                     | v1 base                            |
| v1             | 1    | **CAM-SETUP**                                 | Machine profiles, stock (box, from model + margin), origin choices (stock corners/centre, model origin, SMW anchor), 9 WCS, flip setup, fixture keep-outs (SMW, vise), setup sheet | v1 stock/WCS                       |
| v1             | 1    | **CAM-TOOLS**                                 | Tool library v2 with EB fields, materials, Air presets, feeds helper                                                                                                               | v1 tool library                    |
| v1             | 1    | **CAM-25D-A**                                 | Facing, Contour (tabs, lead-in/out, ramps, helix), Drill (expanded peck/chip-break/dwell), kernel face-loop read API; inputs from SVG, DXF and sketches                            | v1 2D ops                          |
| v1             | 2    | **CAM-25D-B**                                 | Pocket (offset and raster, islands), Engrave, V-carve (delaunator medial axis or offset mode), custom G-code op; fold SVG CNC router onto the engine                               | v1 pocket, V-carve                 |
| v1             | 2    | **CAM-POST-EXPORT**                           | Full Carvera and GRBL dialects, toolpath preview, `.nc` export and Android share sheet, G-code viewer                                                                              | v1 preview, export                 |
| v1             | 2    | **CAM-UI-TOUCH**                              | Inner-screen op list and forms, desktop tree, stale badge (frames first)                                                                                                           | (UI, not in EB list)               |
| **v2 (built)** | 3    | **CAM-SIM**                                   | Heightmap simulation (CPU grid canonical, GPU mirror, dirty regions, after PureCutCNC's design), gouge/rapid/fixture/stick-out warnings, simulate the exported `.nc`               | v2 sim + gouge (built)             |
| v2 (built)     | 3    | **CAM-3D-A**                                  | Detailed model intake (STL/3MF via existing loaders, STEP via existing OCCT; units, repair, decimate), BVH drop-cutter, Z-level roughing, raster finishing, 3D Relief              | v2 STEP/STL rough + raster (built) |
| v2 (built)     | 3    | **CAM-25D-C**                                 | Rest machining, adaptive/trochoidal clearing, Chamfer                                                                                                                              | v2 rest, adaptive, chamfer (built) |
| **v3 (built)** | 4    | **CAM-3D-B**                                  | Waterline (real slice loops + Clipper2 offset), scallop/constant stepover, pencil, steep/shallow split (pure TS, no GPL/LGPL copy)                                                 | v3 (built)                         |
| **v3 (built)** | 4    | **CAM-4AXIS**                                 | Bounded rotary IR + 3+1 indexing, wrap with `G93` + `G92.4 A0 S0`, GRBL guard, cylindrical radial heightmap `R(θ, X)` sim (behind `cam4Axis`)                                      | v3 (built)                         |
| **v3 (built)** | 4    | **CAM-PROBE-SEND**                            | Probing macro helpers (`M460–M469.1`, `M495 R`, `G38.2`), offline `.nc` + CRC16 XMODEM-8K Web Serial path (`camDirectSend: false` default)                                         | v3 (built)                         |
| later          | â€“  | **CAM-LASER**, thread milling, morph/flowline | â€“                                                                                                                                                                                | â€“                                |

Differences from Engineer Bot's order, and why:

- **Post safety moved first** (Wave 0): the current output can stop the Air mid-job.
- **Chamfer moved to v2** to match EB (my v1 draft had it in 25D-A).
- **UI-TOUCH added** as its own v1 topic: the inner screen is a primary target and EB's list is engine-only.
- **3D surfacing stays in v2**, not v3, because the owner asked for it in scope; waterline, scallop and pencil follow in v3 as EB suggests.

Rough sizing (hours, guesses): POST-SAFETY 2; IR 4â€“5; SETUP 5; TOOLS 4; 25D-A 7; 25D-B 7; POST-EXPORT 5; UI-TOUCH 7; SIM 8; 3D-A 9; 25D-C 7.

---

## 10. Risks (with defaults)

| Risk                                                                                    | Default guess                                                                                                     |
| --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| **Toolpath correctness** (gouging, shorts, crashes) is a safety issue on a real machine | Every op gets golden tests plus a simulation check; first cuts in foam or wax; warnings listed on the setup sheet |
| **Existing CAM Mode placeholders** (bbox contour, radial waterline) mislead users       | Mark them "preview" in the UI or hide behind the flag until replaced in CAM-3D-A                                  |
| **Large meshes** (>500k triangles) exhaust memory on the phone                          | Decimate prompt, Z-map cell size auto-coarsening, typed-array transfers, cancel                                   |
| **Z-map vs true solid** for sim accuracy                                                | Z-map for 3-axis (fast, good enough); dexel later for 4th axis                                                    |
| **Browser cannot do Wi-Fi**                                                             | Offline export first; Web Serial; Wi-Fi bridge is optional                                                        |
| **Bundle budget** (900,000 B gz JS)                                                     | CAM stays lazy; track bundle size on each change; avoid new WASM unless measured                                  |
| **Carvera dialect drift** (community firmware 2.3 RC, Air features moving)              | Version the post (`posts/carvera-air@1`), keep golden files, link firmware version in header comment              |
| **Licensing mistakes** (copying GPL code)                                               | STUDY-only list; licence check in CI; no code copied from Makera, Fusion posts or Carvera repos                   |
| **Kernel read API grows into a rewrite**                                                | Additive only; if not, stop and ask (rewrite-scope rule)                                                          |
| **Two CAM paths (SVG and CAM Mode) diverge**                                            | Converge in CAM-25D-B                                                                                             |

---

## 11. Open questions (defaults in brackets)

**For the owner**

1. Which probe is on the Air? [Assume wired Z + manual XYZ; probing UI in v3.]
2. Did the community 2.3.0c-RC2 update finish? [Target 2.2.0c behaviour.]
3. Wi-Fi send: wanted at all? [No for v1; export + Controller or SD card.]
4. Collet and gauge lengths for your bits? [Record per tool; the owner's examples 25.5 and 31.5 mm.]
5. Which dialects to keep? [Carvera Air + GRBL in v1; LinuxCNC as reference later.]

**Engineer Bot's unverified items** 6. Air spindle minimum RPM (0 vs about 3,000) and max feed. 7. `M7/M9`, `M801/M802`, `M821/M822` mappings on the Air; the laser power-set command. 8. Web Serial / WebUSB from Android Chrome to the Air's USB serial (Chrome 148 notes say Web Serial ships on Android; device path untested). 9. OpenCAMLib license (LGPL-2.1 vs 3.0) and WASM linking obligations. 10. Kiri:Moto CAM file license (MIT repo vs "All Rights Reserved" headers). 11. clipper2-ts correctness and tests; cavalier_contours npm packaging; an openvoronoi browser build. 12. Morph/flowline and 4-axis wrap open-source references (none found). 13. Marlin and LinuxCNC pages (not re-fetched). 14. Heightmap memory on the inner-screen foldable device (a 4000 Ã— 3000 float32 grid is 48 MB). 15. `G41/G42/G43` absence on Carvera (from the docs list, not tested). 16. The V-carve formula source that writes `Â· tan` instead of `/ tan`. 17. CAMotics licence wording; FreeCAD adaptive library licence; grblHAL differences.

**My own** 18. Does "Full ATC support on Carvera AIR" in the RC notes refer to the announced ATC kit? [Ignore ATC for now.] 19. Z-map resolution for fine relief. [Adaptive cell size, tile, warn above about 16M cells.] 20. How closely to follow Makera's UI layout? [Borrow structure, keep 3D Anywhere's panels and inner-screen rules.]

---

## 12. Sources

Makera

- Makera CAM page â€” https://www.makera.com/pages/makera-cam
- Makera CAM User Guide (v0.2.0 beta text; screenshots checked: main window `makeracam1.jpg`, workflow chart `makeracam2.jpg`) â€” https://wiki.makera.com/en/software/MakeraCAM_userguide
- Makera CAM tutorials â€” https://wiki.makera.com/en/software/MakeraCAM_tutorials
- MakeraCAM releases (notes up to v0.2.1.9) â€” https://github.com/MakeraInc/MakeraCAM/releases
- Makera CAM launch press release (2025-04-02) â€” https://www.prnewswire.com/news-releases/makera-unveils-next-gen-cam-software-on-april-2-2025-democratizing-digital-fabrication-for-global-makers-302418569.html
- Carvera vs Carvera Air â€” https://www.makera.com/blogs/cnc-buying-guide/carvera-carvera-air-which-desktop-cnc-is-right-for-you ; machine compare â€” https://global.makera.com/pages/product-compare
- Air tool kit (probes, collar installer) â€” https://wiki.makera.com/en/Air/Manual/toolkit ; Air software â€” https://wiki.makera.com/en/Air/Manual/Air-software ; Air how-tos â€” https://wiki.makera.com/en/Air/How-Tos
- Makera 3D wireless probe (not Air-compatible) â€” https://www.makera.com/products/3d-wireless-probe

Carvera community

- Compatibility â€” https://carvera-community.gitbook.io/docs/compatibility
- GCodes â€” https://carvera-community.gitbook.io/docs/firmware/supported-commands/gcodes ; MCodes â€” .../mcodes ; Tool change â€” .../mcodes/tool-change ; Probing â€” .../mcodes/probing ; Self-calibration â€” .../mcodes/self-calibration ; Tool offset â€” .../mcodes/tool-offset-management
- Connection & protocol â€” https://carvera-community.gitbook.io/docs/controller/features/connection-and-protocol ; protocol switching â€” https://carvera-community.gitbook.io/docs/dev/firmware/features/communication-protocol
- Fusion post â€” https://carvera-community.gitbook.io/docs/fusion-360/post-processor
- Firmware â€” https://github.com/Carvera-Community/Carvera_Community_Firmware (GPL-3.0, releases incl. v2.3.0c-RC2 notes)
- Controller â€” https://github.com/Carvera-Community/Carvera_Controller (GPL-2.0)
- Profiles â€” https://github.com/Carvera-Community/Carvera_Community_Profiles
- carvera-cli â€” https://github.com/hagmonk/carvera-cli

Libraries

- Kiri:Moto CAM ops â€” https://docs.grid.space/kiri-moto/CAM/ops/ ; repo `GridSpace/grid-apps` (MIT)
- OpenCAMLib â€” https://github.com/aewallin/opencamlib (LGPL-2.1); npm `@opencamlib/opencamlib` (LGPL-3.0 in metadata)
- Clipper2 â€” https://github.com/AngusJohnson/Clipper2 (BSL-1.0); TS port https://github.com/countertype/clipper2-ts
- three-mesh-bvh â€” https://github.com/gkjohnson/three-mesh-bvh (MIT)
- FreeCAD CAM docs â€” https://reqrefusion.github.io/FreeCAD-Documentation-html/wiki/CAM_Workbench.html
- CAMotics (GPL-2), jscut (GPL-3.0), cncjs (MIT) â€” GitHub API license fields, checked 2026-12-08

Browser capabilities

- Web Serial on Android, Chrome 148 â€” https://developer.chrome.com/release-notes/148
- Direct Sockets (Isolated Web Apps only) â€” https://developer.chrome.com/docs/iwa/direct-sockets

Engineer Bot additions

- PureCutCNC â€” https://github.com/PureCutCNC/purecutcnc ; Clipper2 â€” https://github.com/PolyClipping/Clipper2 ; occt-import-js â€” https://github.com/kovacsv/occt-import-js ; manifold â€” https://github.com/elalish/manifold ; delaunator â€” https://github.com/mapbox/delaunator ; cavalier_contours â€” https://github.com/jbuckmaster/cavalier_contours ; openvoronoi â€” https://github.com/aewallin/openvoronoi
- Carvera firmware issue #499 (no G73/G81â€“G83) â€” https://github.com/Carvera-Community/Carvera_Community_Firmware/issues/499
- GRBL 1.1 commands â€” https://github.com/gnea/grbl/blob/master/doc/markdown/commands.md ; Smoothie G2 â€” http://smoothieware.org/g2.html
- Carvera Air manual (Feed & Speed table) â€” https://cdn-reichelt.de/documents/datenblatt/EB00/MAKERA_CARVERA_AIR_HB-EN.pdf
- Controller parsers for `;@MKR` headers (Carvera_Controller, GPL-2.0; format facts only)

3D Anywhere repo (`cyborgpencil/3DAnywhere`, `main`, read via GitHub raw)

- `design/cam-mode/README.md`, `design/chunk-plan/README.md`, `design/svg-outputs/README.md`, `design/mesh-mode/README.md`
- `docs/decisions/0003-cam-wasm-engine.md`, `licenses/NOTICE.md`, `ARCHITECTURE.md`, `AGENTS.md`, `design/DESIGN.md`
- `app/packages/core/src/document/camTypes.ts`, `app/packages/features/cam-mode/src/*` (`dropCutter.ts`, `roughing.ts`, `drilling.ts`, `stockSim.ts`, `gcodePost.ts`, `camEngineJob.ts`, `camDefaults.ts`, `manifest.ts`), `app/packages/app/src/files/importRegistry.ts`, `app/package.json`

---

## 13. Facts not confirmed (summary)

All items in Â§11 numbers 6â€“17 are unverified. Also unconfirmed: the owner's probe model, his firmware version, the exact Makera CAM G-code output on the Air, and Makera's full speeds-and-feeds table beyond the two rows quoted from the Air manual.

## 14. Engineer Bot merge record

Merged 2026-12-08 at 8:11 PM MT: Â§0 (findings 7â€“8), Â§3 (rewritten), Â§4 (rewritten), Â§7.3, Â§7.4 (drilling, chamfer), Â§7.9 (GPU heightfield), Â§7.10, Â§9, Â§11, Â§13, Â§12 (sources).
