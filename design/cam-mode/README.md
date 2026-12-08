# CAM Mode (`design/cam-mode/`, `C17`–`C21`)

Approved Night Ops CAM design folder (`Alt+6`).

## Desktop Mockups (`1280 × 720`, `mockups/cam_mode_v2.py`)

1. `cam-mode-01-setup-wcs.html` — CAM Mode (`Alt+6`) LeftRail, Stock bounding box & WCS origin setup on an active solid body with basic 3D machine shapes (bed, vise, translucent stock, spindle head, end mill).
2. `cam-mode-02-tool-library.html` — Tool Library (Carvera Air preset tools: Flat Endmill, Ball Nose, V-Bit, Drill) with basic 3D machine shapes.
3. `cam-mode-03-finishing.html` — 3D Parallel & Waterline Finishing toolpath parameters + 3D cyan/orange toolpath polyline preview and basic 3D machine shapes.
4. `cam-mode-04-roughing.html` — 3D Adaptive / Pocket Roughing (step-down, stepover, stock leave) with stepped toolpaths following part geometry and basic 3D machine shapes.
5. `cam-mode-05-simulation-post.html` — 3D Material-Removal Simulation (remaining stock heightfield + Play/Pause/Scrub + gouge/collision checks, end mill/spindle following toolpath) & Multi-Setup `.nc` G-code export.

## Stated Design Guesses

- **CAM-G1 (Data model):** Stored on `ProjectDocument.cam` (`CamProjectData`: `setup`, `tools`, `operations`) in Schema `7 -> 8`, ignored by the CAD OCCT kernel rebuild so CAM edits never trigger OCCT solid recomputation.
- **CAM-G2 (Carvera Air defaults):** Origin top-front-left or part-center-top (`WCS G54`), safe clearance Z = stockTop + `5 mm`, default spindle `12000 RPM`, feed `800 mm/min`, plunge `300 mm/min`.
- **CAM-G3 (Budget-safe engine):** Uses a dedicated `camEngine.worker.ts` running through `@3da/compute` `JobManager` (`ADR 0003`) with transferable typed arrays so main thread stays responsive at 60 fps and precached JS stays under `900,000 B` gz.
