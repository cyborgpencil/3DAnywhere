# CAM Mode (`design/cam-mode/`, `C17`–`C21`)

Approved Night Ops CAM design folder (`Alt+6`), regenerated at Makera Carvera Air + SMW setup scale.

## Desktop Mockups (`1280 × 720`, `mockups/cam_mode_v2.py`)

Assumed setup note in every frame: `Assumed setup: SMW plate, Hobby vise centered, 4th axis off, 3.175 O-flute, ~100x60x19 stock. Approximate CAD-derived values.`

1. `cam-mode-01-setup-wcs.html` — CAM Mode (`Alt+6`) LeftRail, Stock bounding box & WCS origin setup (`100 × 60 × 19` mm stock) with Carvera Air-scale 3D machine shapes (306×222×15 MDF bed, 306×222×17.8 SMW fixture plate with centered 19.05 mm hole grid, two-half SMW Hobby Mod Vise on 25.40 mm parallel, approx. back-right tool setter, Makera lever-release spindle nose + Z head + X carriage, 3.175 mm O-flute; 4th axis off).
2. `cam-mode-02-tool-library.html` — Tool Library (Carvera Air preset tools including 3.175 mm O-Flute, 3.0 mm Ball Nose, 0.5 mm 60° V-Bit) with Carvera Air-scale 3D machine shapes.
3. `cam-mode-03-finishing.html` — 3D Parallel & Waterline Finishing toolpath parameters + 3D cyan/orange toolpath polyline preview and Carvera Air-scale 3D machine shapes.
4. `cam-mode-04-roughing.html` — 3D Adaptive / Pocket Roughing (step-down, stepover, stock leave) with stepped toolpaths following part geometry inside the `100 × 60 × 19` mm stock and Carvera Air-scale 3D machine shapes.
5. `cam-mode-05-simulation-post.html` — 3D Material-Removal Simulation (remaining stock heightfield + Play/Pause/Scrub + gouge/collision checks, end mill/spindle following toolpath) & Multi-Setup `.nc` G-code export.
6. `cam-mode-06-setup-wcs-v1.html` — CAM v1 Setup & Fixtures card (machine profile, BBox/Fixed stock, 9 WCS `G54`–`G59.3`, 10-point WCS origin picker, SMW plate + Hobby Mod Vise keep-out overlay, Flip Setup, Setup Sheet action).
7. `cam-mode-07-setup-sheet.html` — CAM v1 Printable Setup Sheet preview modal (stock & WCS summary, Carvera Air probing checklist `G28.2`/`M495`/`M491`, operations table, safety warnings, Save HTML).
8. `cam-mode-08-inner-screen.html` (`752 × 835` at `3x`) — Inner-screen crease-safe CAM Mode Setup & WCS panel docked right of the `x = 376` fold with `>= 44 px` touch controls (`missed_inner_v2.py`).
9. `cam-v1-01-tool-library-v2.html` — CAM v1 Tool Library v2 (`ToolGroupBar`, cutter geometry/collet/stick-out fields, material preset feeds/speeds clamped `<= 13,000 RPM`, `Import CSV` and `Export CSV`).
10. `cam-v1-02-25d-contour-pocket.html` — CAM v1 `2.5D Operations` card (`Facing`, `Contour`, `Pocket`, `Engrave`, `V-Carve`, `Custom G-code` with side, lead-in, ramp, tabs, and pocket strategy).
11. `cam-v1-03-post-export-viewer.html` — CAM v1 `Post & Export .nc` viewer (`carvera-air@1` / `grbl@1.1` dialect toggle, op checklist, `;@MKR` summary, `Linter PASS` check, `.nc` preview, `Download .nc` / `Copy G-code`).
12. `cam-v1-04-inner-screen-ops.html` (`752 × 835`) — Inner-screen crease-safe `CAM Operations` manager (`<= 368.5 px` fold clearance, `>= 44 px` touch controls, stale `Recalc` badges).
13. `cam-v2-01-heightmap-sim-gouge.html` — CAM v2 (`camV2`) Heightmap Stock Simulation with retained GPU `DataTexture` dirty-rect updates, Play/Scrub controls, gouge/rapid/fixture/stick-out warnings, and `Sim .nc` check (`frame-check` `cam-v2-01`).
14. `cam-v2-02-3d-rough-relief.html` — CAM v2 3D Roughing (Z-level Clipper2 islands / raster) & 3D Relief with pure-TS BVH drop-cutter and mesh intake decimation guidance (`frame-check` `cam-v2-02`).
15. `cam-v2-03-adaptive-rest-chamfer.html` — CAM v2 2.5D Adaptive (`12%` optimal load), Rest machining (prior cutter morphological opening), and Chamfer (`width` + `tip clearance`) (`frame-check` `cam-v2-03`).
16. `cam-v2-04-inner-screen-sim.html` (`752 × 835` at `3x`) — Inner-screen crease-safe CAM v2 Stock Simulation & warning inspector docked clear of the hinge fold (`>= 44 px` touch targets).

## Stated Design Guesses

- **CAM-G1 (Data model):** Stored on `ProjectDocument.cam` (`CamProjectData`: `setup`, `tools`, `operations`) in Schema `7 -> 8` (widened in `10 -> 11`), ignored by the CAD OCCT kernel rebuild so CAM edits never trigger OCCT solid recomputation.
- **CAM-G2 (Carvera Air defaults):** Origin top-front-left or part-center-top (`WCS G54`), safe clearance Z = stockTop + `5 mm`, default spindle `12000 RPM` (clamped `<= 13,000`), default stick-out `25 mm`, collet presets (`1/8"`, `3 mm`, `4 mm`, `6 mm`, `1/4"`), active v1 dialects `carvera-air@1` and `grbl@1.1`.
- **CAM-G3 (Budget-safe engine):** Uses a dedicated `camEngine.worker.ts` running through `@3da/compute` `JobManager` (`ADR 0003`) with transferable typed arrays so main thread stays responsive at 60 fps and initial-load/precached JS stay within caps (`camV1: true`).
- **CAM-G4 (Carvera Air machine geometry):** Uses `CARVERA_AIR_DIMENSIONS_MM` (`carveraAirMachine.ts` and `cam_mode_v2.py`) for MDF bed (`306×222×15`), SMW plate (`306×222×17.8`), two-half Hobby Mod Vise (`27.05` height, `25.40` parallel), back-right tool setter cylinder (approx.), lever-release spindle nose (`16×20` + `33.6` step, no ER11 nut), Z spindle head (`120×98×200`), X carriage (`128×82×240`), and `3.175` O-flute (`27` stick-out), with 4th axis omitted.
- **CAM-G5 (CAM v2 defaults, 2026-12-09):** Adaptive 2D defaults to `12%` optimal load (`~0.38 mm` on `1/8"` O-flute); high-poly STL intake warns at `> 250,000` triangles on mobile / `> 1,000,000` on desktop; simulation `16M`-cell Z-map cap downsamples automatically; gouge & fixture-collision warnings require explicit confirmation before `.nc` export.
