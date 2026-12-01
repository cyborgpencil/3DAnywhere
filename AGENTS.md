# AGENTS.md - 3DAnywhere

Last updated: 2026-11-30

Project information and working rules for any agent on 3DAnywhere. Design and UX/UI live in `design\DESIGN.md`; code structure in `ARCHITECTURE.md`; workflow, agents and merge rules in `DEV-WORKFLOW.md`; tests in `TESTING.md`. When a rule changes, replace the old line instead of adding a new one. Keep this file short and current.

Local machine names, paths, accounts and other private details live in `AGENTS.local.md` (git-ignored). Read that file if it is present. Never copy its contents into a commit or PR.

## 1. Project and scope

- **3DAnywhere** is a mobile-first CAD app: **TypeScript PWA in Chrome** (inner screen first, desktop too; one app that adapts by screen size), React UI, Three.js render, **OpenCascade 8 WASM kernel** in a Web Worker behind a kernel adapter, **planegcs** sketch solver behind a solver adapter, Vite, Vitest, Playwright. Details: `ARCHITECTURE.md`.
- **Who builds it:** the project agent does about 99% of the work through Antigravity's `agy` CLI, run from the repo root (tools, model order, quota check and headless command in `DEV-WORKFLOW.md` §1). The owner can jump in anytime. Grok Build Cloud Agents (formerly Cursor) are a backup coder, used only when the owner asks (`DEV-WORKFLOW.md` §1). Machine-specific tool notes are in `AGENTS.local.md`.
- **Design scope today:** the sketch drawing part on the **inner screen** (unfolded, held upright like a book), in the **main UI v2** layout (side rails only, no top bar; 2026-11-29; confirmed as the complete shell replacement 2026-11-30), plus open sketches, constraints, dimensions and open-sketch Extrude (frames in `design\main-ui\` and `design\sketch\`). **Desktop** is the same app, adapting by screen size; conversion rules are in `design\DESIGN.md` §4, and the v2 desktop reference frame is `design\desktop\mockups\desk-01-sketch-main.png` (1280 × 720, auto-scaling up to 2560 × 1600). **Planned Phase 1 UX** (project files, timeline, Model selection, errors, settings, shortcuts, stylus) is written in `design\DESIGN.md` §§10–14, with no frames yet. The details are in `design\DESIGN.md`.
- **Phase 1 (app):** sketch, dimensions, 11 constraints, 3D view, Outliner, Extrude, **full timeline** (rollback, reorder, edit, suppress), **Model selection** (face, edge, body, box select); fillet/chamfer, hole and combine are held until Extrude is solid; import/export STL, 3MF, STEP; **local-first project files** (10 snapshots, manual export; no cloud). **Assembly is only an organizing container** (no joints or mates). No `.cadmvp` import (assumption). PWA only for now. No remote diagnostics or telemetry.
- **Terminology:** call the target screen the **inner screen**: unfolded and held upright like a book, 2256 × 2504 px, fold top to bottom. Never call it "portrait".

## 2. Status

- **Coding resumed** (2026-11-30, the owner's go). The repo is **https://github.com/cyborgpencil/3DAnywhere**: public, **MIT** (copyright in `LICENSE`), repo root = the project folder (not `app\`), default branch `main`. Phase 1 build steps 0–7, the view cube parity (PR #17), the main UI v2 sketch update (2026-11-30), and the main UI v2 shell rebuild (side rails only, bottom-right 84 px cube + 6-button fan, v2 dialogs, sliders and pull tabs, desktop pass, 74-test suite, docs/hygiene sweep) live on `feat/main-ui-v2-shell` / `main`, using the method in `DEV-WORKFLOW.md` §5. Feature code still needs an approved design folder, or a listed guess when the owner has directed work to continue.
- **Git ignores** (root `.gitignore` plus `app\.gitignore`): design PNG frames, `_superseded\`, secrets and `.env` files, Python caches, and `AGENTS.local.md`. **No `AGENTS.md` may live above a project's repo root**; each app has its own folder, repo and `AGENTS.md`. Details: `ARCHITECTURE.md` §2 and §11.
- **Dev docs written 2026-11-28:** `ARCHITECTURE.md`, `DEV-WORKFLOW.md`, `TESTING.md`, the `app\` skeleton and its configs. The same day, the owner's gap-analysis answers were recorded as planned sections in `design\DESIGN.md` §§10–14, `ARCHITECTURE.md` §§13–17, `DEV-WORKFLOW.md` §8 and `TESTING.md` §7. Open questions: `ARCHITECTURE.md` §18 and `design\DESIGN.md` §15.
- **Done so far:** main UI v2 frames (2), sketch v2 frames (16), and desktop v2 frame (`desk-01-sketch-main.png`, 1280 × 720), rendered 2026-11-30; they replace every v1 frame (`design\README.md`). See `CHANGELOG.md`.
- **Before building or reviewing a UI change:** check the **frame registry** in `design\README.md` (`built` / `partial` / `not built`), re-render any frame that changed, and update the status column of every frame the PR touches (`DEV-WORKFLOW.md` §3, §7).

## 3. Folders and files

| Path                         | What it is for                                                                                                                                                                                                                                                                                                   |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AGENTS.md`                  | This file: project info, status, folders and working rules.                                                                                                                                                                                                                                                      |
| `AGENTS.local.md`            | Local-only machine paths, accounts and private notes. Git-ignored; not in the repo.                                                                                                                                                                                                                              |
| `LICENSE`, `.gitignore`      | MIT licence (copyright in `LICENSE`) and the root git ignores.                                                                                                                                                                                                                                                   |
| `CHANGELOG.md`               | Dated log of every change, newest first: what changed, why, and where old files went.                                                                                                                                                                                                                            |
| `ARCHITECTURE.md`            | Code architecture: stack and versions, layers and boundaries, document model and commands, tool plugins, input layer, kernel/solver adapters, project files and recovery, file format, import safety, performance budgets, diagnostics, folder layout, licence approach, salvage list, **open questions** (§18). |
| `DEV-WORKFLOW.md`            | Agents and model order, quota check, branch/PR flow, merge policy, how a feature goes from design to merged code, build order steps 0 to 7, CI and deploy plan (§8), work tracking (§9).                                                                                                                         |
| `TESTING.md`                 | Test triple per tool, input parity harness, inner screen viewport, CI gates, recovery / import-safety / budget tests (§7), what must pass before merge.                                                                                                                                                          |
| `TEST-COVERAGE.md`           | Hand-kept list of every test that exists today, by area: file, what it asserts, device, input and resolution. The owner edits it directly. |
| `app\`                       | Code and configs, inside the repo (the repo root is the project folder): config files and the folder skeleton (`packages\`, `e2e\`, `tools\`, `public\`), no source until it is added. Each folder has a short README. `app\AGENTS.md` is only a pointer to this file.                                           |
| `design\DESIGN.md`           | Design and UX/UI spec only (screen, layout including desktop conversion in §4, look, tools, snapping, dimensions, frame conventions, planned Phase 1 UX in §§10–14, open design questions in §15).                                                                                                               |
| `design\README.md`           | The **frame registry** (every frame, build status, owning code and gaps), feature folders, and how to re-render.                                                                                                                                                                                                 |
| `design\sketch\`             | `mockups\`: sketch v2 frames (`sketch-N-<step>-vN.png`, 16) with `sketch_v2.py` and the `sketch-N-*.html` pages it writes.                                                                                                                                                                                        |
| `design\main-ui\`            | `mockups\`: `main-ui-inner-v2.html` (the shared v2 shell) and `main-ui-inner-v2-outliner.html`, with their PNGs.                                                                                                                                                                                                  |
| `design\dimensions\`, `close-gap\`, `3d-view\`, `view-cube\` | A `README.md` each, pointing to the v2 frames that cover the area (their v1 frames were replaced on 2026-11-30); kept because the code feature folders mirror these names. |
| `design\desktop\mockups\`    | Desktop v2 frame (`desk-01-sketch-main.png`) at 1280 × 720, with `desktop_v2.py` and `desk-01-sketch-main.html` (reuses the shared v2 shell CSS).                                                                                                                                                                 |
| `design\mockup-kit\`         | Shared render code: `render_v2.py` (headless Chrome + Pillow; inner screen at 2.6x cropped to 2256 × 2504, desktop at 1280 × 720 1x).                                                                                                                                                                              |
| `_superseded\<YYYY-MM-DD>\`  | Files replaced or removed on that date, kept until the next cleanup. It exists only while a change is in progress; cleanups zip it (see Working rules).                                                                                                                                                          |
| History folder               | **Outside the repo**, next to the project. Daily superseded zips, an archive of older material (for reference only) and a `README.md`. The exact path is in `AGENTS.local.md`.                                                                                                                                   |

- **Folder layout: one folder per feature area** under `design\` (e.g. `main-ui\`, `sketch\`, `desktop\`, `extrude\`, `outliner\`).
  - Each feature folder holds a `mockups\` folder with its frames (PNGs) and its generator (`.py` + `.html`), and nothing from other features.
  - Code used by more than one feature goes in `design\mockup-kit\`.
  - **A new feature gets a new folder** `design\<feature-name>\mockups\` (short, lowercase, hyphens; no device or orientation in the name). Its frames are named `<prefix>-N-<step>-vN.png`, and it gets a section in `design\README.md` and a row in the table above.
  - Research and the backup mirror live outside the repo; paths are in `AGENTS.local.md`.
  - **Code feature folders mirror the design folders:** `app\packages\features\<name>\` has the same name as `design\<name>\`. A feature gets code only after its design folder exists.

## 4. Working rules

- **The development-machine copy is the master.** Paths and the backup-mirror procedure are in `AGENTS.local.md`. After every change to project docs or `app\`, sync to the backup mirror (development machine → mirror, never the other way) and verify by MD5.
- **Log every change** in `CHANGELOG.md`.
- **Single source of truth (2026-11-30):** One live document per topic. No backup, copy or superseded versions of a doc or frame in the repo (no `.bak`, `-old`, `-v3` copies). When a new doc or frame replaces an old one, it becomes the only source of truth and the old one is deleted in the same change, after merging any unique content into the live doc. Every design decision is recorded in `design\DESIGN.md` §15 (Decided list, dated) as it lands. Applies to every future doc or design change.
- **Changes and cleanup:** replaced repo docs and frames are deleted in the same change (git history keeps earlier versions). Any scratch files moved to `_superseded\<YYYY-MM-DD>\` inside the project get zipped per day into the history folder (outside the repo) during cleanups (verify file count and MD5 per file before removing the loose folder). **Only the owner approves permanent deletion** of history-folder zips or local backups. A cleanup check (nightly around 9 PM MT and monthly on the 1st around 9 AM MT, or on request with "cleanup check") reads new CHANGELOG entries and the history folder, and asks the owner with a card.
- **Frame registry (`design\README.md`):** every PR that changes UI cites the frames it follows and updates the status column (`built` / `partial` / `not built`) of every frame it touches.
- **Keep this file under 24,000 bytes:** Antigravity truncates larger rule files, and it combines every `AGENTS.md` it finds. Don't repeat these rules in `app\AGENTS.md`.
- **Clarifying questions first:** before any new doc or feature work, ask the owner. Use multi-select question cards with the type-in answer field on and no "Something else" option, and don't ask what the owner already answered.
- **Check the open questions before coding:** `ARCHITECTURE.md` §18 and `design\DESIGN.md` §15. If one affects the task, ask first.
- **State guesses plainly** before acting on them, list them in reports, and **write every guess that stays in the docs as an open question.**
- **Merge policy (2026-11-28, updated after the step-1 UI):** remaining Phase 1 steps 2–6 are squash-merged by the project agent after green checks, using the method in `DEV-WORKFLOW.md` §5 (never GitHub's merge button). Only the step 7 hardening/acceptance PR is left open for the owner's review. After Phase 1, the small-fix / feature split in `DEV-WORKFLOW.md` §5 applies.
- **Don't name specific group chats** in project docs; the owner creates and deletes them often.
- **Public repo — no personal or local information:** this repository is public. Never commit machine names, IP addresses, local folder paths, machine IDs, usernames, emails, account or quota/plan details, bot names or ids, family names, or anything about a private device or home setup. Generic tech specs (for example target screen 2256 × 2504 inner screen, 2560 × 1600 desktop) are fine without naming devices. Keep those local specifics in the git-ignored `AGENTS.local.md` and read it if it is present. **Scan every commit and PR for this information before pushing.** Never commit secrets or `.env` files. Check `git status` before every commit.
- **Remove outdated info:** when something changes, update or remove the old wording everywhere. Don't pile up notes.
- **Feature process:** design → open questions → plan → tests → code → review → merge → log (`DEV-WORKFLOW.md` §3).
- **Desktop pass on every change** (2026-11-30): every change also follows the desktop UI/UX rules in `design\DESIGN.md` §4 (hover, tooltips, right-click, keyboard, dialog focus, wheel, resizing), with `desktop-mouse` Playwright tests and desktop screenshots (`TESTING.md` §4).

## 5. Chats and where things go

- **Work happens in the owner's 1:1 chat** with the project agent, including quick unrelated questions.
- **Group chats are for planning discussion only.**
- **Where things go:**
  - decisions and specs go into these docs on the development machine, then the backup is synced
  - frames go in their feature folder, `design\<feature>\mockups\`
  - research and local layout stay outside the repo (`AGENTS.local.md`)
  - lasting bot rules go in the project agent's private notes

## 6. Mockup render and transfer method

- **Mockups rule (standing, 2026-11-27):** render only the frames needed for the current decision, and only on the owner's go. Re-render changed frames in place and keep the **frame registry** in `design\README.md` current; when a frame is retired, delete its source and remove its registry row. Every feature's mockups live in their own feature folder.
- **Render (v2):** each feature's `mockups\` folder keeps its sources (no `__pycache__`), the same as the backup-mirror copies.
  - `design\main-ui\mockups\main-ui-inner-v2.html` is the shared v2 shell (868 × 964 CSS px). `design\sketch\mockups\sketch_v2.py` and `design\desktop\mockups\desktop_v2.py` reuse its CSS and write one HTML page per frame; change the shell only there, so every frame stays the same.
  - `mockup-kit\render_v2.py <page.html> …` screenshots each page with headless Chrome at 2.6x and crops it to 2256 × 2504 with Pillow (or `--size 1280x720 --scale 1` for desktop frames). Frame rules are in `design\DESIGN.md` §9.
- **Keep sources in sync:** after changing a generator, copy the sources along with the frames.
- **Check:** check the size of every PNG, and view the key frames before reporting.
- **Transfer** of frames onto the development machine is described in `AGENTS.local.md`. Never leave files in the home folder. Small doc edits can be made in place.
