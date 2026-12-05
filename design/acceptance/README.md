# Phase 1 hardening and acceptance (Step 7)

This folder holds the acceptance checklist for the inner-screen device. Fillet, chamfer, hole and combine joined the build on 2026-12-04 (the owner lifted the hold; `design/solid-tools/`). Design specs and control layout live in `design\DESIGN.md` §4, and the live test inventory lives in `TEST-COVERAGE.md`.

## Inner-screen device test steps

Use the Step 7 preview (or production after merge) in Chrome on the inner screen, immersive if possible (752 × 835 dp). Walk this list and note anything that disagrees with the open guesses in `design\DESIGN.md` §15 and `ARCHITECTURE.md` §18.

1. **Launch and recovery.** Cold-start the app (first load of the kernel may take a few seconds). Confirm the first launch is an empty canvas with the idle status pill (`Untitled · Sketch 1 · Select`) and the “Pick a tool to start” hint when starting. Force a mid-edit background if you can; on the next launch, Restore and Discard should both work.
2. **Input.** Draw a rectangle and a circle with a finger, then with a stylus, then (if a pointer is available) with a mouse. Results should match. Hover and palm rejection should work; the stylus side button and pressure do nothing. Edge swipes should not leave a tool by themselves. Android Back should close a popup/menu/panel, then leave a tool (Apply / Discard if needed), then confirm before leaving the app.
3. **Sketch + dimensions.** Fully constrain a simple bracket (or a part you actually want to print). Edit a driving dimension and confirm the sketch updates. Try an over-constraint and confirm the conflict highlights in orange, the status pill names the conflicting size, ✓ OK is greyed out until resolved, and ✗ Cancel drops it.
4. **3D view.** Draw on XY, orbit into 3D view with one-finger empty drag and with the bottom-right view cube + 6-button fan, then return to Sketch (Look at) without losing the profile. Switch to **Part** mode via the `Sketch / Part` toggle on the left rail, tap `+` on the bottom tabs, and start a New sketch on XZ; the view should look at XZ.
5. **Extrude and timeline.** Switch to **Part** mode (or open Extrude) and extrude the profile (`10.00 mm` default, Direction flip, Add / Cut when another body exists; or test an open sketch with `0.00 mm` Surface vs `2.00 mm` Solid). Open **Features** from the left rail or left pull tab, edit the depth, then rollback and suppress the feature. Confirm the last-good solid stays on a failed edit if you can provoke one.
6. **Outliner.** Open the Outliner from the right pull tab or **Features → Outliner** (it starts closed, and hides `STR` while open). Add a folder and a component, rename, duplicate a sketch, hide / Show all, lock, and search. Hidden bodies should disappear from the 3D view.
7. **Files and print.** Open **Files** on the bottom tabs (or **Settings** at the bottom of the right rail), rename the project (confirming the status pill and `Files` tab update), Export `.3da`, New project, and Open the `.3da` again. Export STL and 3MF and open them in a slicer. If you have a STEP-capable CAD app, export STEP from an extruded (or imported STEP) solid and open it there. Import a small STL and confirm an Import body appears in the Outliner. Share `.3da` should open the system share sheet or fall back to a download.
8. **Offline and storage.** With the app already loaded, go offline and confirm it still opens from the PWA cache. Check that **About** inside the **Settings** menu (`SettingsMenu`) shows the licence summary. If storage is tight, the storage-full banner should appear on a failed write and offer to export.
9. **Print a part of your own.** Design a small part you actually want, export STL or 3MF, slice, and print. Note any accuracy, unit, or performance issues (orbit smoothness, rebuild time, memory warnings).

Phase 0 gates already met on the inner-screen device (2026-11-28): kernel cold start 3 s or less, ten-feature rebuild 1 s or less, worker memory under about 300 MiB, STEP volume round-trip within tolerance, no crash after repeated rebuilds. Gzipped app JS (no WASM) is checked in CI against 500 KiB.

## Guesses to confirm (Steps 1–7)

The single live list of open design questions and guesses is in `design\DESIGN.md` §15, and the code/architecture guesses are in `ARCHITECTURE.md` §18. Review those two sections alongside this checklist and note anything to change.
