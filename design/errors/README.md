# design/errors

**Errors, empty states and diagnostics** (5 desktop frames at 1280 × 720, drawn 2026-12-06; design approved under the project agent's self-approve rule). Frames live in `design/errors/mockups/`; source `mockups/errors_v2.py` (reuses `design/mockup-kit/desktop_kit.py` and `sketch_tools_kit.py`). PNGs are git-ignored; rebuild with:

```powershell
python design/errors/mockups/errors_v2.py
python design/mockup-kit/render_v2.py --size 1280x720 --scale 1 design/errors/mockups/err-0*.html
```

Covers failed rebuilds, kernel crash/timeout, browser storage full, corrupt files / import rejection, and local-only diagnostics sharing. Empty first-launch state stays the bare canvas, grid, rails, and one-line `"Pick a tool to start"` hint pill (`DESIGN.md` §10 and §13). Rules and RESOLVED guesses (`ER1` to `ER5`): `design/DESIGN.md` §13 and §15.

## Frames

| Frame | Shows | Status |
| --- | --- | --- |
| `err-01-rebuild-failed` | Failed feature on the Features timeline (`Fillet 1` in orange with cause), blocked dependent (`Hole 1`), last-good solid preserved on canvas, and top warning banner with `Retry`, `Edit Fillet 1`, and `Diagnostics…`. | built (`B5`) |
| `err-02-kernel-crash` | Kernel crash or timeout modal: plain-words cause, green safe-state assurance (project + latest snapshot safe), and `Retry`, `Export .3da`, `Open a snapshot`, `Dismiss`. | built (`B5`) |
| `err-03-storage-full` | Storage full modal: cause (autosave / snapshot write blocked while in-memory model stays intact), `Export .3da now` primary prompt, `Manage snapshots…`, and `Dismiss`. | built (`B5`) |
| `err-04-file-corrupt-and-import-rejected` | Corrupt `.3da` recovery card (`Couldn't open file` with `Open a snapshot` / `Try another file…` / `Close`, leaving current project untouched) and refreshed `project-files-02` import-rejected toast (`Details`, `Dismiss`). | built (`B5`) |
| `err-05-diagnostics-share` | Local-only Diagnostics modal: canvas-only screenshot preview (privacy-safe, no file names or paths), scrubbed OPFS ring-buffer log (`<= 200 entries / 64 KiB`), and `Copy log`, `Download`, `Share…`, `Close`. | built (`B5`) |

## Build alignment (`B5`, 2026-12-08)

1. `@3da/io` provides `diagnosticsLog.ts` (scrubbed `200`-entry / `64 KiB` OPFS ring-buffer logger stripping Windows paths, POSIX home paths, `file:///` URIs, and emails), `@3da/features/errors` provides lazy-loaded `err-01..05` components (`RebuildFailedBanner`, `KernelCrashModal`, `StorageFullBanner` extensions, `CorruptFileModal`, `DiagnosticsModal`, and canvas-only `captureCanvasOnlyPng`), and `SettingsMenu` exposes `Diagnostics…`.

## Resolved guesses (ER1 to ER5)

All RESOLVED 2026-12-06 by the project agent under the self-approve rule; also recorded in `design/DESIGN.md` §15:

- **ER1 (Canvas-only screenshot):** Diagnostics screenshots capture only the 3D/2D canvas pixels (never rails, menus, project names, file names, or paths) so shared screenshots stay privacy-safe.
- **ER2 (Log cap & OPFS persistence):** The local diagnostics log is a ring buffer capped at **200 entries / 64 KiB**, persisted in OPFS (`diagnostics.log`) across reloads so crash logs survive a restart without exhausting storage.
- **ER3 (Plain wording):** Error banners and popups describe the cause in plain sentences without raw error codes or stack traces on the main surface; detailed scrubbed entries live in Diagnostics.
- **ER4 (Non-destructive recovery):** Failed rebuilds keep the last-good solid and mark dependents blocked; corrupt or unsafe files leave the open project untouched; storage-full keeps the in-memory model intact and leads with `.3da` export.
- **ER5 (Local-only sharing):** Zero telemetry or background uploads; sharing happens only when the user clicks `Copy log`, `Download`, or `Share…` (`navigator.share` when supported).
