# Project files and import / export (Step 6)

Decided behavior and product guesses for project files, mesh/CAD import and export, snapshots, and offline use.

## Project files (`.3da`)

- A `.3da` file is a zip with `project.json` (the document, `schemaVersion`, the app version that last saved it, and `savedAt`) and an optional `imports/` folder for attached STL, 3MF, or STEP bytes belonging to imported bodies.
- Opening an older file migrates in memory (keeping a `pre-migration` snapshot before overwriting stored projects, and warning once in `Files` that saving writes schema 2). Schema 2 is the current version: it adds the `workspace` section (the mode, tools, panels, camera, selection and ghost eyes; no undo history), and a schema 1 file opens with the default screen. Tools without an adapter (Export for machine, simulation) reopen in Select with a one-line pill. Opening a newer schema is refused; the current document is left unchanged.
- The app version is stamped in the file (guess: yes). Units in the file are always millimetres; display unit stays on the document.
- The project name shows in the idle top-center **status pill** (`<Project> · <Part or Sketch> · <Tool>`) and in **Files · `<Project>`** on the bottom tabs. File commands live in **Files** (bottom tabs, `FilesMenu`) and **Settings** (bottom of the right rail, `SettingsMenu`).
- Commands: New project, Open / Import (`.3da`, STL, 3MF, STEP), Save, Save As… (available in both `Files` and `Settings`; overwriting wipes old snapshots), Recent, Snapshots (`Files` only), Rename, Duplicate, Delete (always confirms), split Export + inline `Share…` rows for `.3da`, STL, 3MF, STEP, and sketch SVG (`FilesMenu` and `SettingsMenu`), plus `Share…` inside the Export SVG options dialog (`SvgExportDialog`).
- New project flushes autosave (snapshots already cover the previous project), then replaces the session with an empty canvas. Delete always asks, then removes the stored project; if it was open, a new empty project is created.
- Duplicate copies the document and attachments under a new project id and a numeric name suffix.
- **Share… (all formats):** invokes `navigator.canShare({ files: [file] })` + `navigator.share({ files: [file], title, text })` for `.3da` (`application/zip`), STL (`model/stl`), 3MF (`model/3mf`), STEP (`model/step`), and sketch SVG (`image/svg+xml`). STL and 3MF Share apply the active **Lay flat for 3D print** toggle (`true` by default) identically to Download. Canceling the share sheet (`AbortError`) closes quietly with no error toast; when native file share is unavailable, `Share…` downloads the file and shows a non-blocking toast (`Share unsupported — downloaded <file>`). Sketch SVG Export and Share remain accessible on both desktop and `< 1000 px` inner screens (`>= 44 px` touch targets clear of the fold crease). Opening a file uses a file input (no Web Share Target in Phase 1).
- Up to 10 automatic snapshots per project already exist; `Files` / `Settings` can restore a snapshot (with confirm). The launch recovery prompt is unchanged.
- Offline use is the existing PWA precache of the app shell and WASM. There is no cloud and no account.

## Import / export of STL, 3MF, and STEP

- Treat every imported STL, 3MF, and STEP as untrusted. Safety caps (guesses, `ARCHITECTURE.md` §15): 50 MiB input, 200 MiB decompressed, 20:1 compression ratio, 2 million triangles, 3MF component nesting depth 16, 30 s timeout. Reject zip path traversal and XML DOCTYPE / external entities. On any violation: reject the import, keep the current document, and show an import-rejected toast.
- Unitless STL is treated as millimetres. 3MF `unit` is converted to mm. There is no import-units prompt.
- STL and 3MF import create a mesh body under the active component (`sourceFeatureId` is null). Imported mesh bodies are listed in the Outliner, not on the feature timeline.
- STEP import goes through the kernel after safety checks, creates a body (or one body per imported shape) under the active component, and keeps the source bytes so the solid can be re-exported as STEP.
- Export STL and 3MF includes every visible body (tessellated kernel solids plus imported meshes), in millimetres. Export STEP includes kernel solids only (Extrude / imported STEP). A mesh-only project cannot export STEP; the user is told to use STL or 3MF.
- Fillet, chamfer, hole, and combine: approved by the owner 2026-12-04; built from `design/solid-tools/`.

Desktop & inner-screen frames: `project-files\mockups\` (`project-files-01-files-menu`, `project-files-02-restore-and-import-rejected` in `project_files_v2.py`; `project-files-03-export-share-files-desktop`, `project-files-04-export-share-settings-svg-desktop`, `project-files-05-export-share-toast-desktop`, `project-files-06-export-share-inner` in `export_share_v2.py`). Guesses are listed in `design\DESIGN.md` §15.
