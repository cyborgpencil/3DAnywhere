# design/project-screen

**Project Screen** (owner request 2026-12-09, designed inner screen first, then desktop; frames drawn 2026-12-09, approved under the self-approve rule). Frames live in `design/project-screen/mockups/`; source `mockups/project_screen_v2.py` (invented sample projects; PNGs are git-ignored). Rebuild with:

```powershell
python design/project-screen/mockups/project_screen_v2.py
python design/mockup-kit/render_v2.py --size 752x835 --scale 3 design/project-screen/mockups/proj-01-list-inner.html design/project-screen/mockups/proj-02-new-inner.html design/project-screen/mockups/proj-06-delete-inner.html
python design/mockup-kit/render_v2.py --size 1280x720 --scale 1 design/project-screen/mockups/proj-03-list-desktop.html design/project-screen/mockups/proj-04-new-desktop.html design/project-screen/mockups/proj-05-delete-desktop.html
```

Built in `app/packages/features/project-screen` (lazy chunk: `ProjectScreen`, `ProjectCard`, `NewProjectDialog`, `DeleteProjectDialog`, thumbnail capture), `app/packages/app/src/projectScreen` (overlay, data, thumbnails), `app/packages/app/src/files/projectFileActions.ts` (`deleteProjectFromScreen`), and the additive storage fields in `app/packages/io/src/storage` (`projectMeta.ts`, `projectAdmin.ts`). Behind the `projectScreen` feature flag (default on).

## What it does

A full-screen list of every stored project, like the project screens in other apps. Each card shows the **screenshot thumbnail**, the **project name**, its **location** (the storage path), when it was last edited, and a **Delete** trash icon button on user-saved projects (built-in sample/starter cards remain protected). Tap a card to open that project; `New project` asks for a name and opens a blank Sketch project (same as first launch). Clicking Delete opens a compact confirmation dialog naming the project (`Cancel` or `Esc` keeps it; `Delete` permanently deletes it from local storage and IndexedDB). Deleting the open project switches cleanly to the next most recent saved project, or opens an unsaved fresh `Untitled` Sketch workspace and shows a clean empty state if no saved projects remain. `Back` or `Esc` returns to the open project unchanged. The open project is listed first with an `Open now` badge, the rest newest edited first.

Opened from **Files › Projects…** (bottom tabs) and **Settings › PROJECT › Projects…**. The app still opens straight into the last project at launch (`DESIGN.md` §10).

## Frames

| Frame                    | Shows                                                                                                                                                                                                                              | Status |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| `proj-01-list-inner`     | Inner screen (`752 × 835` at `3x`): `Back` left of the fold, `New project` right of it, a two-column grid with one column per fold half, thumbnails, `44 px` delete icons, names, locations, edited times, `Open now`, placeholder | built  |
| `proj-02-new-inner`      | Inner screen `New project` dialog wholly in the left fold half (name field, location hint, `Cancel` / `Create`, 44 px)                                                                                                             | built  |
| `proj-03-list-desktop`   | Desktop `1280 × 720`: header, four-column card grid, `Open now`, `28 px` delete icons, placeholder thumbnail, `New project` tile                                                                                                   | built  |
| `proj-04-new-desktop`    | Desktop `New project` dialog centred over the dimmed list (Enter creates, Esc cancels)                                                                                                                                             | built  |
| `proj-05-delete-desktop` | Desktop `Delete project?` confirmation dialog centred over the dimmed list naming the project (`Cancel` / red `Delete`)                                                                                                            | built  |
| `proj-06-delete-inner`   | Inner screen `Delete project?` confirmation dialog wholly in the left fold half (`x < 376 px`) naming the project, `44 px` `Cancel` / red `Delete` buttons                                                                         | built  |

## Storage (built on `app/packages/io/src/storage`, additive, no schema bump)

Each project keeps its OPFS folder `projects/<projectId>/` (`project.json`, `workspace.json`, `snapshots/`, `imports/`, `images/`) and gains:

- `meta.json`: `{ id, name, location, createdAt, updatedAt, lastOpenedAt, thumbnail, schemaVersion }`, rewritten on save, snapshot, open and thumbnail writes (best effort).
- `thumbnail.webp.b64`: the screenshot, about 320 px wide, at most 200 KB.
- The IndexedDB index (`3da-storage-index`, store `projects`) gets the same fields as optional ones (`createdAt`, `updatedAt`, `location`, `schemaVersion`, `thumbnailAt`), so the screen lists projects without opening any file. No breaking change: entries and projects from older versions show defaults (location `Browser storage/projects/<id>/`, no thumbnail until the next time the project is open and idle).

## Resolved guesses (PS1 to PS9, RESOLVED 2026-12-09, recorded in `design/DESIGN.md` §15)

- **PS1 (entry points):** `Projects…` is the first item of **Files** and of the Settings `PROJECT` section. The screen is not shown at launch (the last project still opens).
- **PS2 (thumbnail moments):** a thumbnail is captured from the 3D/2D canvas only (never chrome, names or paths; same rule as `err-05`): 5 s after the last edit (at most every 15 s), when the tab is hidden, when the Project Screen opens, and before another project opens or is created. An empty or uniform canvas keeps the previous thumbnail. Capture runs off the edit path (no render, picking or kernel change).
- **PS3 (thumbnail file):** the OPFS file backend is text only, so the WebP is stored as base64 text in `thumbnail.webp.b64` (the same way attachments are). Not worth a binary backend for a 320 px picture.
- **PS4 (location):** shown as `Browser storage / projects / <id>`. The app saves only to browser storage today; a device folder or file-picker location, and the "ask for access on open" prompt for a lost permission, are not built (no such location exists yet). `meta.json` and the index already carry `location` so that path can be added later without a migration.
- **PS5 (order):** the open project first, then newest edited first.
- **PS6 (open):** opening saves the current project and its thumbnail first, then loads the chosen one (workspace, attachments, images, scans), and makes it the project the next launch opens.
- **PS7 (new project):** the name defaults to `Untitled project` (then `Untitled project 2`, …), is trimmed and capped at 80 characters, and `Create` is disabled while it is empty. The new project is blank Sketch 1 on XY and is stored at once.
- **PS8 (inner screen):** the grid has two columns with a 32 px gutter centred on the fold (every card wholly in one half, at least 8 px from the crease); `Back` and the title stay left, `New project` right; the dialog sits in the left half; every target is at least 44 px; the grid scrolls. Rules: `design/inner-screen/README.md`.
- **PS9 (flag and scope):** behind `projectScreen`, default on after the frame check, the boot-and-render smoke and the journeys passed. Not built: rename or duplicate from a card (Files does those on the open project), search or sort, drag to reorder, cloud anything.
- **PS10 (open question — permanent one-step delete):** deleting from a project card opens a one-step confirmation dialog naming the project and removes it permanently from OPFS and IndexedDB with no recycle bin or undo toast.
- **PS11 (open question — active-project delete fallback):** deleting the currently open project switches to the next most recent saved project, or opens an unsaved fresh `Untitled` Sketch 1 workspace and displays an empty state if no saved projects remain.
- **PS12 (open question — sample protection):** only user-saved projects show the Delete button and can be deleted; any built-in sample/starter templates (`isSample: true`) stay protected.
