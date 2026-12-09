# design/settings

**Settings, storage, About and PWA updates** (3 desktop frames at 1280 × 720, drawn 2026-12-06; design approved under the project agent's self-approve rule). Frames live in `design/settings/mockups/`; source `mockups/settings_v2.py` (reuses `design/mockup-kit/desktop_kit.py` and `sketch_tools_kit.py`). PNGs are git-ignored; rebuild with:

```powershell
python design/settings/mockups/settings_v2.py
python design/mockup-kit/render_v2.py --size 1280x720 --scale 1 design/settings/mockups/set-0*.html
```

Covers the right-rail `Settings` menu (aligning with `SettingsMenu.tsx`), local storage status & diagnostics log export, the `About` version & licence dialog, and the PWA `Update available` prompt (`registerType: 'prompt'`). Rules and RESOLVED guesses (`ST1` to `ST4`): `design/DESIGN.md` §14 and §15.

## Frames

| Frame                            | Shows                                                                                                                                                                                                                                                                                                                                                        | Status                                                                           |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------- |
| `set-01-menu`                    | Right-rail `Settings` menu (`STR` hidden): `PROJECT` commands, `Units: mm` toggle, `APP` section with `Show grid`, `Appearance` (`Menu transparency` 0–40% slider + `Reset to default`), `Navigation…`, `Storage & diagnostics…` (gated behind `storageDiagnosticsPanel`), `Command search (Ctrl+K)`, `Diagnostics…`, `Keyboard shortcuts (?)`, and `About`. | built (frame-checked; `Storage & diagnostics…` behind `storageDiagnosticsPanel`) |
| `set-02-storage-and-diagnostics` | `Storage & diagnostics` panel: device storage bar (used / available), project & snapshot counts, last `.3da` export timestamp, `Manage snapshots…`, direct `Export log (.json)`, and `Open Diagnostics…`.                                                                                                                                                    | built (behind `storageDiagnosticsPanel`, frame-checked)                          |
| `set-03-about-and-update`        | `About 3DAnywhere` dialog (SemVer version, MIT app + LGPL-2.1 swappable WASM modules, `licenses/` pointers) and the PWA `Update available` prompt (`Later` \| `Save & update`, never reloads mid-edit).                                                                                                                                                      | built (frame-checked)                                                            |
| `set-04-inner-screen`            | Inner-screen (`752 × 835` at `3x`) crease-safe Settings menu docked beside the right rail wholly right of the `x = 376` fold with `>= 44 px` touch targets (`missed_inner_v2.py`).                                                                                                                                                                           | approved, frame check pending                                                    |

## Resolved guesses (ST1 to ST4)

All RESOLVED 2026-12-06 by the project agent under the self-approve rule; also recorded in `design/DESIGN.md` §15:

- **ST1 (Storage & last export):** `Settings › Storage & diagnostics…` reads `navigator.storage.estimate()` (used / available) and shows the project's last `.3da` export timestamp (stored locally on-device, never synced).
- **ST2 (Diagnostics log export):** `Storage & diagnostics` offers both `Open Diagnostics…` (`err-05`) and direct `Export log (.json)` from the scrubbed OPFS ring buffer (no telemetry).
- **ST3 (Preference split):** `Menu transparency` (0–40%, default 20%, on-device) and `Units` (`mm | in`) live in Settings; snap defaults stay in the right-rail `Snap` menu.
- **ST4 (Update available prompt):** Under `registerType: 'prompt'`, a ready service worker shows a non-blocking `Update available` prompt (`Later` | `Save & update`) that never reloads mid-edit and flushes autosave/snapshot before reloading.
