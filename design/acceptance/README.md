# Phase 1 hardening and acceptance (Step 7)

This folder holds the acceptance checklist for the inner-screen device and a single list of product guesses from Steps 1–7. Fillet, chamfer, hole, and combine stay out of Phase 1 until the owner says otherwise. The full control-by-control audit from 2026-11-29 is in `ui-control-audit.md`.

## Inner-screen device test steps

Use the Step 7 preview (or production after merge) in Chrome on the inner screen, immersive if possible (752 × 835 dp). Walk this list and note anything that disagrees with the guesses below.

1. **Launch and recovery.** Cold-start the app (first load of the kernel may take a few seconds). Confirm the first launch is an empty canvas with the “Pick a tool to start” hint. Force a mid-edit background if you can; on the next launch, Restore and Discard should both work.
2. **Input.** Draw a rectangle and a circle with a finger, then with a stylus, then (if a pointer is available) with a mouse. Results should match. Hover and palm rejection should work; the stylus side button and pressure do nothing. Edge swipes should not leave a tool by themselves. Android Back should close a popup, then leave a tool (Apply / Discard if needed), then confirm before leaving the app.
3. **Sketch + dimensions.** Fully constrain a simple bracket (or a part you actually want to print). Edit a driving dimension and confirm the sketch updates. Try an over-constraint and confirm the banner offers a reference or unlock path.
4. **3D view.** Draw on XY, open 3D view, orbit with one-finger empty drag and with the view cube, then return to Sketch without losing the profile. Finish the sketch and start a New sketch on XZ; the view should look at XZ.
5. **Extrude and timeline.** Extrude the profile (default 10 mm, Add). Edit the distance, then rollback and suppress the feature. Confirm the last-good solid stays on a failed edit if you can provoke one.
6. **Outliner.** Open the Outliner from the top rail (it starts closed). Add a folder and a component, rename, duplicate a sketch, hide / Show all, lock, and search. Hidden bodies should disappear from the 3D view.
7. **Files and print.** Rename the project, Export `.3da`, New project, and Open the `.3da` again. Export STL and 3MF and open them in a slicer. If you have a STEP-capable CAD app, export STEP from an extruded (or imported STEP) solid and open it there. Import a small STL and confirm an Import body appears in the Outliner. Share `.3da` should open the system share sheet or fall back to a download.
8. **Offline and storage.** With the app already loaded, go offline and confirm it still opens from the PWA cache. Check that About (More menu) shows the licence summary. If storage is tight, the storage-full banner should appear on a failed write and offer to export.
9. **Print a part of your own.** Design a small part you actually want, export STL or 3MF, slice, and print. Note any accuracy, unit, or performance issues (orbit smoothness, rebuild time, memory warnings).

Phase 0 gates already met on this device (2026-11-28): kernel cold start 3 s or less, ten-feature rebuild 1 s or less, worker memory under about 300 MiB, STEP volume round-trip within tolerance, no crash after repeated rebuilds. Gzipped app JS (no WASM) is now checked in CI against 500 KiB.

## Guesses to confirm (Steps 1–7)

These were recorded in `ARCHITECTURE.md` §18, `design/DESIGN.md` §15, and the step design folders. Change any that are wrong.

**Step 1 sketch UI:** inner-screen rails on every screen size with the mouse fully working; app number pad; Circle Center + diameter and Arc 3-point only; Construct inert; back order, rail inset, first-run hint, shortcut map; no stylus side-button / pressure. Desktop conversion deferred.

**Step 2 dimensions / constraints:** constraint icons shown by default, always with Constrain, and toggled from the top rail; while Dimension is active, icons stay visible but are not tappable.

**Step 3 3D view:** view-cube rows always visible (fold-away not implemented); orbit via empty one-finger drag, middle-mouse, and view-cube drag when off-axis; sketch-normal stays on the 2D SVG canvas; New sketch on XY/XZ/YZ; Use selected face and Add plane stay disabled; XZ sketch Y is −Z in world space.

**Step 4 Extrude / timeline / selection:** default extrude 10 mm along the sketch-plane normal; all closed profiles in the sketch are one feature; tessellation 0.5 / 0.15 / 0.05 mm (preview / standard / fine); timeline lower-left, left of the fold; default Body filter; box select when no sketch is open (left-to-right inside, right-to-left crossing); FakeKernel only in Vitest; production and Playwright use the real OCCT kernel, lazy-initialized.

**Step 5 Outliner:** starts closed, 360 px docked left of the fold; undock by header drag or Dock; drop on the left half redocks; search is a name substring (ancestors kept); isolate hides sibling bodies/sketches/folders/components under the same parent; duplicate only for component, folder, sketch; delete has no extra confirm (undo is enough) except as already blocked for the root, last component, and locked nodes; tap a sketch opens it and looks at its plane; tap a component makes it active; hidden ancestors omit solids from the 3D view.

**Step 6 files / import:** `.3da` is a zip of `project.json` plus optional `imports/`; app version is stamped; older schemas migrate in memory, newer schemas are refused; file commands in the More menu and from the project name; file picker only (no Web Share Target); unitless STL is mm, 3MF units convert to mm, no units prompt; safety caps as `ARCHITECTURE.md` §15; STL/3MF import as Outliner mesh bodies (not on the timeline); STEP through the kernel; STEP export refused for mesh-only projects; share uses the system share sheet when available, otherwise a download; offline is the PWA precache; 10 snapshots and the launch recovery prompt unchanged.

**Step 7 hardening:** CI enforces the 500 KiB gzipped JS (no WASM) guess; Phase 0 gates stay the first performance bar; About lists MIT / LGPL modules and points at `licenses/`; LGPL WASM remains a separate, replaceable asset. Fillet, chamfer, hole, and combine are still held.
