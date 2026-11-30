# AGENTS.md - 3DAnywhere

Last updated: 2026-11-29

Project information and working rules for any agent on 3DAnywhere. Design and UX/UI live in `design\DESIGN.md`; code structure in `ARCHITECTURE.md`; workflow, agents and merge rules in `DEV-WORKFLOW.md`; tests in `TESTING.md`. When a rule changes, replace the old line instead of adding a new one. Keep this file short and current.

Local machine names, paths, accounts and other private details live in `AGENTS.local.md` (git-ignored). Read that file if it is present. Never copy its contents into a commit or PR.

## 1. Project and scope

- **3DAnywhere** is a mobile-first CAD app: **TypeScript PWA in Chrome** (inner screen first, desktop too; one app that adapts by screen size), React UI, Three.js render, **OpenCascade 8 WASM kernel** in a Web Worker behind a kernel adapter, **planegcs** sketch solver behind a solver adapter, Vite, Vitest, Playwright. Details: `ARCHITECTURE.md`.
- **Who builds it:** the project agent does about 99% of the work through Antigravity's `agy` CLI, run from the repo root (tools, model order, quota check and headless command in `DEV-WORKFLOW.md` §1). The owner can jump in anytime. Machine-specific tool notes are in `AGENTS.local.md`.
- **Design scope today:** the sketch drawing part on the **inner screen** (unfolded, held upright like a book), in the **main UI v2** layout (side rails only, no top bar; 2026-11-29; it replaces the M1 Thumb Rails layout), plus the 3D-view frames. Extrude and import/export are not designed yet. **Desktop** is the same app, adapting by screen size; conversion rules are in `design\DESIGN.md` §4, and one desktop frame is in `design\desktop\mockups\` (2560 × 1600 at 100% scaling). **Planned Phase 1 UX** (project files, timeline, Model selection, errors, settings, shortcuts, stylus) is written in `design\DESIGN.md` §§10–14, with no frames yet. The details are in `design\DESIGN.md`.
- **Phase 1 (app):** sketch, dimensions, 11 constraints, 3D view, Outliner, Extrude, **full timeline** (rollback, reorder, edit, suppress), **Model selection** (face, edge, body, box select); fillet/chamfer, hole and combine are held until Extrude is solid; import/export STL, 3MF, STEP; **local-first project files** (10 snapshots, manual export; no cloud). **Assembly is only an organizing container** (no joints or mates). No `.cadmvp` import (assumption). PWA only for now. No remote diagnostics or telemetry.
- **Terminology:** call the target screen the **inner screen**: unfolded and held upright like a book, 2256 × 2504 px, fold top to bottom. Never call it "portrait".

## 2. Status

- **Coding is paused** (2026-11-29). The repo is **https://github.com/cyborgpencil/3DAnywhere**: public, **MIT** (copyright in `LICENSE`), repo root = the project folder (not `app\`), default branch `main`. Phase 1 build steps 0–7 and the view cube parity (PR #17) are merged on `main`, using the method in `DEV-WORKFLOW.md` §5. Design work continues on **main UI v2** (side rails only) and on open sketches and constraints (`design\DESIGN.md`, briefs in `design\main-ui\` and `design\sketch\`). The app code still uses the v1 top-rail layout. **No app code changes until the owner says to resume.** Feature code still needs an approved design folder, or a listed guess when the owner has directed work to continue.
- **Git ignores** (root `.gitignore` plus `app\.gitignore`): design PNG frames, `_superseded\`, secrets and `.env` files, Python caches, and `AGENTS.local.md`. **No `AGENTS.md` may live above a project's repo root**; each app has its own folder, repo and `AGENTS.md`. Details: `ARCHITECTURE.md` §2 and §11.
- **Dev docs written 2026-11-28:** `ARCHITECTURE.md`, `DEV-WORKFLOW.md`, `TESTING.md`, the `app\` skeleton and its configs. The same day, the owner's gap-analysis answers were recorded as planned sections in `design\DESIGN.md` §§10–14, `ARCHITECTURE.md` §§13–17, `DEV-WORKFLOW.md` §8 and `TESTING.md` §7. Open questions: `ARCHITECTURE.md` §18 and `design\DESIGN.md` §15.
- **Done so far:** v1 frames for sketch drawing (22), dimensions (11), close-gap (10), view cube (1), 3D view (6) and desktop (1), all drawn with the v1 top rail and now outdated; main UI v2 and sketch v1 frames (2026-11-29). See `CHANGELOG.md`.
- **Before building a feature:** check `design\README.md` "Outdated frames" (every v1 top-rail frame is listed as of 2026-11-29) and re-render anything listed there.

## 3. Folders and files

| Path                         | What it is for                                                                                                                                                                                                                                                                                                   |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AGENTS.md`                  | This file: project info, status, folders and working rules.                                                                                                                                                                                                                                                      |
| `AGENTS.local.md`            | Local-only machine paths, accounts and private notes. Git-ignored; not in the repo.                                                                                                                                                                                                                              |
| `LICENSE`, `.gitignore`      | MIT licence (copyright in `LICENSE`) and the root git ignores.                                                                                                                                                                                                                                                   |
| `CHANGELOG.md`               | Dated log of every change, newest first: what changed, why, and where old files went.                                                                                                                                                                                                                            |
| `ARCHITECTURE.md`            | Code architecture: stack and versions, layers and boundaries, document model and commands, tool plugins, input layer, kernel/solver adapters, project files and recovery, file format, import safety, performance budgets, diagnostics, folder layout, licence approach, salvage list, **open questions** (§18). |
| `DEV-WORKFLOW.md`            | Agents and model order, quota check, branch/PR flow, merge policy, how a feature goes from design to merged code, build order steps 0 to 7, CI and deploy plan (§8).                                                                                                                                             |
| `TESTING.md`                 | Test triple per tool, input parity harness, inner screen viewport, CI gates, recovery / import-safety / budget tests (§7), what must pass before merge.                                                                                                                                                          |
| `app\`                       | Code and configs, inside the repo (the repo root is the project folder): config files and the folder skeleton (`packages\`, `e2e\`, `tools\`, `public\`), no source until it is added. Each folder has a short README. `app\AGENTS.md` is only a pointer to this file.                                           |
| `design\DESIGN.md`           | Design and UX/UI spec only (screen, layout including desktop conversion in §4, look, tools, snapping, dimensions, frame conventions, planned Phase 1 UX in §§10–14, open design questions in §15).                                                                                                               |
| `design\README.md`           | The feature folders, how to re-render, the outdated-frames list and every frame list with a one-line caption.                                                                                                                                                                                                    |
| `design\sketch\`              | `sketch-brief.md` (open sketches and constraints brief, 2026-11-29) and `mockups\`: sketch-drawing frames (`sketch-NN-*.png`) with `sketch.py` and `sketch.html`. |
| `design\main-ui\`             | `main-ui-brief.md`: the main UI v2 brief (side rails only, no top bar; 2026-11-29). Frames are made outside the repo for now.                                                                                                                                                                                                                                    |
| `design\dimensions\mockups\` | Dimension frames (`dim-NN-*.png`) with `dims.py` and `dims.html`.                                                                                                                                                                                                                                                |
| `design\close-gap\mockups\`  | Closing-an-open-shape frames (`gap-NN-*.png`) with `gap.py` and `close-gap.html`.                                                                                                                                                                                                                                |
| `design\3d-view\mockups\`    | 3D view frames (`3dv-NN-*.png`): mode menu, Outliner, constraints, sketch planes, with `view3d.py` and `3d-view.html`.                                                                                                                                                                                           |
| `design\view-cube\mockups\`  | View cube and v1 top rail frame, outdated (`vc-NN-*.png`) with `viewcube.py` and `view-cube.html`.                                                                                                                                                                                                                            |
| `design\desktop\mockups\`    | Desktop frames (`desk-NN-*.png`) at 2560 × 1600, with `desktop.py` and `desktop.html`. One frame so far: the main sketch view with the tool bar.                                                                                                                                                                 |
| `design\mockup-kit\`         | Shared generator code: `base.py`, `common.py`, `chrome.py` (v1 top rail, input chips, view cube, left rail shared by every v1 frame; outdated by main UI v2), `render.py`.                                                                                                                                                                     |
| `_superseded\<YYYY-MM-DD>\`  | Files replaced or removed on that date, kept until the next cleanup. It exists only while a change is in progress; cleanups zip it (see Working rules).                                                                                                                                                          |
| History folder               | **Outside the repo**, next to the project. Daily superseded zips, an archive of older material (for reference only) and a `README.md`. The exact path is in `AGENTS.local.md`.                                                                                                                                   |

- **Folder layout: one folder per feature area** under `design\` (e.g. `sketch\`, `dimensions\`, `close-gap\`, `view-cube\`, `3d-view\`).
  - Each feature folder holds a `mockups\` folder with its frames (PNGs) and its generator (`.py` + `.html`), and nothing from other features.
  - Code used by more than one feature goes in `design\mockup-kit\`.
  - **A new feature gets a new folder** `design\<feature-name>\mockups\` (short, lowercase, hyphens; no device or orientation in the name). Its frames are named `<prefix>-NN-<step>.png`, and it gets a section in `design\README.md` and a row in the table above.
  - Research and the backup mirror live outside the repo; paths are in `AGENTS.local.md`.
  - **Code feature folders mirror the design folders:** `app\packages\features\<name>\` has the same name as `design\<name>\`. A feature gets code only after its design folder exists.

## 4. Working rules

- **The development-machine copy is the master.** Paths and the backup-mirror procedure are in `AGENTS.local.md`. After every change to project docs or `app\`, sync to the backup mirror (development machine → mirror, never the other way) and verify by MD5.
- **Log every change** in `CHANGELOG.md`.
- **Changes and cleanup:** old files go to `_superseded\<YYYY-MM-DD>\` inside the project and get zipped per day into the history folder (outside the repo) during cleanups (verify file count and MD5 per file before removing the loose folder). **Only the owner approves permanent deletion.** A cleanup check (nightly around 9 PM MT and monthly on the 1st around 9 AM MT, or on request with "cleanup check") reads new CHANGELOG entries and the history folder, and asks the owner with a card.
- **Keep this file under 24,000 bytes:** Antigravity truncates larger rule files, and it combines every `AGENTS.md` it finds. Don't repeat these rules in `app\AGENTS.md`.
- **Clarifying questions first:** before any new doc or feature work, ask the owner. Use multi-select question cards with the type-in answer field on and no "Something else" option, and don't ask what the owner already answered.
- **Check the open questions before coding:** `ARCHITECTURE.md` §18 and `design\DESIGN.md` §15. If one affects the task, ask first.
- **State guesses plainly** before acting on them, list them in reports, and **write every guess that stays in the docs as an open question.**
- **Merge policy (2026-11-28, updated after the step-1 UI):** remaining Phase 1 steps 2–6 are squash-merged by the project agent after green checks, using the method in `DEV-WORKFLOW.md` §5 (never GitHub's merge button). Only the step 7 hardening/acceptance PR is left open for the owner's review. After Phase 1, the small-fix / feature split in `DEV-WORKFLOW.md` §5 applies.
- **Don't name specific group chats** in project docs; the owner creates and deletes them often.
- **Public repo — no personal or local information:** this repository is public. Never commit machine names, IP addresses, local folder paths, machine IDs, usernames, emails, account or quota/plan details, bot names or ids, family names, or anything about a private device or home setup. Generic tech specs (for example target screen 2256 × 2504 inner screen, 2560 × 1600 desktop) are fine without naming devices. Keep those local specifics in the git-ignored `AGENTS.local.md` and read it if it is present. **Scan every commit and PR for this information before pushing.** Never commit secrets or `.env` files. Check `git status` before every commit.
- **Remove outdated info:** when something changes, update or remove the old wording everywhere. Don't pile up notes.
- **Feature process:** design → open questions → plan → tests → code → review → merge → log (`DEV-WORKFLOW.md` §3).

## 5. Chats and where things go

- **Work happens in the owner's 1:1 chat** with the project agent, including quick unrelated questions.
- **Group chats are for planning discussion only.**
- **Where things go:**
  - decisions and specs go into these docs on the development machine, then the backup is synced
  - frames go in their feature folder, `design\<feature>\mockups\`
  - research and local layout stay outside the repo (`AGENTS.local.md`)
  - lasting bot rules go in the project agent's private notes

## 6. Mockup render and transfer method

- **Mockups rule (standing, 2026-11-27):** render only the frames needed for the current decision. List outdated frames in `design\README.md` instead of re-rendering them. Do one full re-render against `design\DESIGN.md` before app work. Every feature's mockups live in their own feature folder.
- **Render:** each feature's `mockups\` folder keeps its generator sources (no `__pycache__`), the same as the backup-mirror copies.
  - The generator (`sketch.py`, `dims.py`, `gap.py`, `viewcube.py`, `view3d.py`) builds one HTML page of frames with HTML/CSS and inline SVG, using the shared `design\mockup-kit\` code (`base.py`, `common.py`, `chrome.py`). Change the top rail, view cube or left rail only in `chrome.py`, so every frame stays the same.
  - `mockup-kit\render.py <page.html>` screenshots each frame with headless Playwright. Inner-screen pages (752 × 835) are rendered at 3x and trimmed to 2256 × 2504; desktop pages (2560 × 1600) are rendered at 1x and trimmed to 2560 × 1600. Frame rules are in `design\DESIGN.md` §9.
  - **To re-render:** in the feature's `mockups\` folder run the generator, then `python ..\..\mockup-kit\render.py <page>.html`.
- **Keep sources in sync:** after changing a generator, copy the sources along with the frames.
- **Check:** check the size of every PNG, and view the key frames before reporting.
- **Transfer** of frames onto the development machine is described in `AGENTS.local.md`. Never leave files in the home folder. Small doc edits can be made in place.
