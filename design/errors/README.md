# design/errors

**Errors, empty states and diagnostics** (5 desktop frames at 1280 × 720, drawn 2026-12-06; design approved under the project agent's self-approve rule). Frames live in `design/errors/mockups/`; source `mockups/errors_v2.py` (reuses `design/mockup-kit/desktop_kit.py` and `sketch_tools_kit.py`). PNGs are git-ignored; rebuild with:

```powershell
python design/errors/mockups/errors_v2.py
python design/mockup-kit/render_v2.py --size 1280x720 --scale 1 design/errors/mockups/err-0*.html
```

Covers failed rebuilds, kernel crash/timeout, browser storage full, corrupt files / import rejection, and local-only diagnostics sharing. Empty first-launch state stays the bare canvas, grid, rails, and one-line `"Pick a tool to start"` hint pill (`DESIGN.md` §10 and §13). Rules and RESOLVED guesses (`ER1` to `ER5`): `design/DESIGN.md` §13 and §15.

## Frames

| Frame                                     | Shows                                                                                                                                                                                                                                                         | Status                        |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| `err-01-rebuild-failed`                   | Failed feature on the Features timeline (`Fillet 1` in orange with cause), blocked dependent (`Hole 1`), last-good solid preserved on canvas, and top warning banner with `Retry`, `Edit Fillet 1`, `Diagnostics…`, and `Dismiss`.                            | built (frame-checked)         |
| `err-02-kernel-crash`                     | Kernel crash or timeout modal: plain-words cause, safe-state assurance, focus trap, and `Dismiss`, `Diagnostics…`, `Open a snapshot`, `Export .3da`, `Retry`.                                                                                                 | built (frame-checked)         |
| `err-03-storage-full`                     | Storage full recovery modal: cause (autosave / snapshot write blocked while in-memory model stays intact), focus trap, `Dismiss`, `Diagnostics…`, `Manage snapshots…`, and `Export .3da now`.                                                                 | built (frame-checked)         |
| `err-04-file-corrupt-and-import-rejected` | Corrupt `.3da` recovery card (`Close`, `Diagnostics…`, `Open a snapshot`, `Try another file…`, focus trap, leaving current project untouched) and refreshed `project-files-02` import-rejected toast.                                                         | built (frame-checked)         |
| `err-05-diagnostics-share`                | Local-only Diagnostics modal: canvas-only screenshot preview with On/Off toggle and `Refresh shot` (privacy-safe, no file names or paths), scrubbed OPFS ring-buffer log (`<= 200 entries / 64 KiB`), and `Clear`, `Share…`, `Download`, `Copy log`, `Close`. | built (frame-checked)         |
| `err-06-inner-screen`                     | Inner-screen (`752 × 835` at `3x`) crease-safe recovery: rebuild warning banner left of `x = 376` and Diagnostics sheet right of fold (`>= 44 px` touch targets; `missed_inner_v2.py`).                                                                       | approved, frame check pending |

## Build alignment

1. `@3da/io` provides `diagnosticsLog.ts` (scrubbed `200`-entry / `64 KiB` OPFS ring-buffer logger stripping Windows paths, POSIX home paths, `file:///` URIs, and emails), `@3da/features/errors` provides lazy-loaded `err-01..05` components (`RebuildFailedBanner`, `KernelCrashModal`, `CorruptFileModal`, `DiagnosticsModal`, and canvas-only `captureCanvasOnlyPng` synced with `WorldViewCanvas` `'3da:prepare-capture'`), `@3da/ui` provides focus-trapped `StorageFullBanner` (`err-03`), `SettingsMenu` exposes `Diagnostics…`, and `e2e/frame-check` registers `err-01..05`.

## Resolved guesses (ER1 to ER5)

All RESOLVED 2026-12-06 by the project agent under the self-approve rule; also recorded in `design/DESIGN.md` §15:

- **ER1 (Canvas-only screenshot):** Diagnostics screenshots capture only the 3D/2D canvas pixels (never rails, menus, project names, file names, or paths) so shared screenshots stay privacy-safe.
- **ER2 (Log cap & OPFS persistence):** The local diagnostics log is a ring buffer capped at **200 entries / 64 KiB**, persisted in OPFS (`diagnostics.log`) across reloads so crash logs survive a restart without exhausting storage.
- **ER3 (Plain wording):** Error banners and popups describe the cause in plain sentences without raw error codes or stack traces on the main surface; detailed scrubbed entries live in Diagnostics.
- **ER4 (Non-destructive recovery):** Failed rebuilds keep the last-good solid and mark dependents blocked; corrupt or unsafe files leave the open project untouched; storage-full keeps the in-memory model intact and leads with `.3da` export.
- **ER5 (Local-only sharing):** Zero telemetry or background uploads; sharing happens only when the user clicks `Copy log`, `Download`, or `Share…` (`navigator.share` when supported).
