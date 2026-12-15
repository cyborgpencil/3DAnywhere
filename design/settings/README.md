# design/settings

**Settings, Save / Save As overwrite, storage, About and PWA updates** (`4` desktop frames at `1280 × 720` + `2` inner-screen frames at `752 × 835` at `3x`, updated 2026-12-12). Frames live in `design/settings/mockups/`; source `mockups/settings_v2.py` (reuses `design/mockup-kit/desktop_kit.py` and `sketch_tools_kit.py`). PNGs are git-ignored; rebuild with:

```powershell
python design/settings/mockups/settings_v2.py
python design/mockup-kit/render_v2.py --size 1280x720 --scale 1 design/settings/mockups/set-01-menu.html design/settings/mockups/set-02-storage-and-diagnostics.html design/settings/mockups/set-03-about-and-update.html design/settings/mockups/set-05-save-as-desktop.html
python design/mockup-kit/render_v2.py --size 752x835 --scale 3 design/settings/mockups/set-04-inner-screen.html design/settings/mockups/set-06-save-as-inner.html
```

Covers the `Settings` menu (`SettingsMenu.tsx`, triggered from the far-right `Settings` gear in the bottom rail next to `Files`, with `Save` and `Save As…` overwrite, and `Snapshots` removed from Settings while kept on `Files`), `SaveAsProjectDialog` + overwrite confirmation, local storage status & diagnostics log export, the `About` version & licence dialog, and the PWA `Update available` prompt (`registerType: 'prompt'`). Rules and RESOLVED guesses (`ST1` to `ST7`): `design/DESIGN.md` §14 and §15.

## Frames

| Frame                            | Shows                                                                                                                                                                                                                                    | Status                                                                           |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `set-01-menu`                    | Right-rail `Settings` menu (`STR` hidden): `PROJECT` commands (`Projects…`, `New project`, `Open / Import…`, `Save`, `Save As…`, `Rename…`, `Duplicate`, `Delete…`, exports), `RECENT` (no `SNAPSHOTS` section), `Units: mm` toggle, `APP` section (`Show grid`, `Appearance` slider + reset, `Navigation…`, `Storage & diagnostics…` behind `storageDiagnosticsPanel`, `Command search`, `Diagnostics…`, `About`). | built (frame-checked; `Storage & diagnostics…` behind `storageDiagnosticsPanel`) |
| `set-02-storage-and-diagnostics` | `Storage & diagnostics` panel: device storage bar (used / available), project & snapshot counts, last `.3da` export timestamp, `Manage snapshots…` (opens `Files`), direct `Export log (.json)`, and `Open Diagnostics…`.               | built (behind `storageDiagnosticsPanel`, frame-checked)                          |
| `set-03-about-and-update`        | `About 3DAnywhere` dialog (SemVer version, MIT app + LGPL-2.1 swappable WASM modules, `licenses/` pointers) and the PWA `Update available` prompt (`Later` \| `Save & update`, never reloads mid-edit).                                | built (frame-checked)                                                            |
| `set-04-inner-screen`            | Inner-screen (`752 × 835` at `3x`) crease-safe Settings menu docked beside the right rail wholly right of the `x = 376` fold with `>= 44 px` touch targets, `Save` / `Save As…`, and zero `Snapshots` rows.                            | built                                                                            |
| `set-05-save-as-desktop`         | Desktop `1280 × 720`: `Save As` dialog (name input defaulted to the open project + `Existing projects — click to overwrite` list), `Overwrite "<name>"?` confirmation dialog, and bottom-right `Files` menu preserving `SNAPSHOTS`.      | built                                                                            |
| `set-06-save-as-inner`           | Inner-screen (`752 × 835` at `3x`): `Save As` and `Overwrite "<name>"?` dialogs wholly left of the `x = 376` fold (`>= 44 px` tap targets), with `Files` snapshots accessible at bottom right.                                          | built                                                                            |

## Resolved guesses (ST1 to ST7)

`ST1`–`ST4` RESOLVED 2026-12-06; `ST5`–`ST7` RESOLVED 2026-12-12 under the self-approve rule; also recorded in `design/DESIGN.md` §15:

- **ST1 (Storage & last export):** `Settings › Storage & diagnostics…` reads `navigator.storage.estimate()` (used / available) and shows the project's last `.3da` export timestamp (stored locally on-device, never synced).
- **ST2 (Diagnostics log export):** `Storage & diagnostics` offers both `Open Diagnostics…` (`err-05`) and direct `Export log (.json)` from the scrubbed OPFS ring buffer (no telemetry).
- **ST3 (Preference split):** `Menu transparency` (0–40%, default 20%, on-device) and `Units` (`mm | in`) live in Settings; snap defaults stay in the right-rail `Snap` menu.
- **ST4 (Update available prompt):** Under `registerType: 'prompt'`, a ready service worker shows a non-blocking `Update available` prompt (`Later` | `Save & update`) that never reloads mid-edit and flushes autosave/snapshot before reloading.
- **ST5 (Settings Save):** `Settings › Save` saves directly over the currently open saved project in browser storage and shows a brief `"Saved"` toast; when the open project is `Untitled` or unsaved, `Save` opens the Save prompt to name and store it.
- **ST6 (Settings Save As & overwrite):** `Settings › Save As…` defaults the name input to the current project name and lists existing saved projects underneath for one-click overwrite selection; picking an existing project (or entering a matching name) opens an `Overwrite "<name>"?` confirmation dialog naming the target project before replacing it.
- **ST7 (Snapshots kept on Files):** `SNAPSHOTS` is removed from the Settings menu completely and remains intact on `Files` (bottom tabs) and project files storage; `Manage snapshots…` in Storage & diagnostics and the storage-full banner opens `Files`.
