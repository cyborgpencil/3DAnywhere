# AGENTS.md - 3DAnywhere

Last updated: 2026-12-07

Rules for any agent on 3DAnywhere, written to keep you on task and on the design. Rules and decisions live here. The specs stay in their own files (table below). When a rule changes, replace the old line; do not add a second one. Keep this file under 24,000 bytes (Antigravity truncates larger rule files and combines every `AGENTS.md` it finds; `app/AGENTS.md` is only a pointer).

Local machine names, paths and accounts live in `AGENTS.local.md` (git-ignored). Read it if present. Never copy it into a commit or PR.

@design/README.md
@TESTING.md

## 0. Read before you start

**Rule: before coding, read the docs in this table that match your task, and name them in the PR ("Docs read:" line).** If a doc contradicts this file, this file wins for rules and decisions; fix the other doc in the same PR.

| Doc                                 | Read it when                                                                                                          |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `design/DESIGN.md`                  | any UI, tool, dialog or look change (§4 desktop spec, §8 tools, §15 decided and open questions)                       |
| `design/README.md`                  | before building any screen: find its frame, its status and the "Frames to redraw" list                                |
| `ARCHITECTURE.md`                   | any code change (layers §4, boundaries §9, budgets §16, open questions and decided guesses §18, performance plan §19) |
| `TESTING.md` and `TEST-COVERAGE.md` | before writing or removing a test (policy; the list and the only place test counts are stated)                        |
| `DEV-WORKFLOW.md`                   | branches, PRs, CI, landing, agents and tools                                                                          |

**Rule: owner instructions and live documents (owner, 2026-12-04).**

- **Permanent only on the keywords.** An owner instruction becomes a permanent rule (written into this file, another doc or agent memory) only when the owner says "update your instructions", "update markdown", "update agents" or similar. Any other instruction is temporary: a newer temporary instruction replaces older temporary ones, but never a permanent rule.
- **Live documents.** This file, the design docs (`design/DESIGN.md`, the `design/README.md` frame registry, the feature folder READMEs) and the mockups always match what is built. Every PR that changes behaviour or status updates them and regenerates or redraws the affected mockups in the same PR; stale wording, old statuses and superseded frames are removed, not kept or versioned.

## 1. Project and scope

- **3DAnywhere** is an offline-first, open-source (MIT) 3D CAD web app: TypeScript PWA in Chrome, React UI, Three.js render, OpenCascade WASM kernel in a Web Worker behind a kernel adapter, planegcs solver behind a solver adapter, Vite, Vitest, Playwright. **One app that adapts by screen size.** Details: `ARCHITECTURE.md`.
- **Process: desktop and inner screen** (desktop first since 2026-12-01; phone work back in scope 2026-12-05). Desktop frames are **1280 × 720**; inner-screen frames are **752 × 835 CSS px at 3x** (`design/inner-screen`), one frame per decision. Proof is tests plus `desktop-mouse` screenshots at 1280 × 720, and for inner-screen changes `inner-screen-touch` screenshots at 752 × 835 beside the frame. Inner-screen rules apply only below 1000 px wide or on a coarse pointer, so inner-screen work never changes the desktop layout. Say "inner screen", never "portrait".
- **Layout today:** main UI v2, **side rails only, no top bar**: `LeftRail` (Mode drop-down driven by `MODE_REGISTRY` / built modes only, Chunk 0 built 2026-12-07; tools), `RightRail` (Select, Node, Spline, Move, Snap, Show, Settings), top-centre status pill, bottom tabs, bottom-right camera-synced view cube with its fan, `SIZE`/`STR` sliders, `Features` and `Outliner` pull tabs. **Mode transitions and hover-to-select (built 2026-12-05):** Part auto-hides sketches and Sketch auto-hides bodies through the Outliner eyes (`auto-hidden` tag); an eye turned back on draws the object ghosted and hoverable; hover lights the topmost element with a label (a held finger on touch), the Select bar has an `Auto` level (Body stays the default), `Select other…` lists elements under the pointer, Shift+click removes a selected element. The ghost state resets on every Part ↔ Sketch change; schema 2 workspace save (`project-files`, built 2026-12-06) persists mode, tools, panels, camera, view lock, selection, and ghost eyes. Specs: `design/DESIGN.md` §4, §10, §12 and §15.
- **Who builds:** the project agent, through `agy` in a git worktree (never the main checkout). Cloud agents are used only when the owner asks (`DEV-WORKFLOW.md` §1).
- **Out of scope:** cloud accounts and sync, cover screen, other devices, telemetry or remote diagnostics, runtime third-party plugins (CSP blocks them), `.cadmvp` import.
- **In scope, later (owner, 2026-12-02):** **motion** (animation, kinematics, joints, mates): the motion design folder `design/motion` is approved (owner, 2026-12-03), so motion is built in queue order (§2 step 8); until joints land, Assembly stays an organizing container. **CAM** is a later phase, after editing and the motion groundwork (§2).
- **Languages (owner, 2026-12-02):** TypeScript for the app, UI and rendering. Heavy compute (CAM, material-removal simulation, solver, picking) is C++ compiled to WASM, reusing existing C++ libraries. Never hand-written assembly (WASM SIMD covers it). Rust only if the owner asks later. Details: `ARCHITECTURE.md` §19.

## 2. What to build, in what order

**Work one item at a time: the next unchecked step, or the next item in the step 8 build queue (approved designs do not wait for steps 4 to 7). Do not add scope or "improve" other areas.** **Designed means build (owner, 2026-12-04):** design is step 1 of implementation, so an approved design folder goes straight into the build queue. Each feature goes: design folder with frames and stated guesses, then code, then proof (§3).

1. **Desktop slices D1 to D4** are landed on `main`.
2. **Frames still to do:** refresh old desktop frames (phone frames only where current). Frames for Extrude, selection, timeline, project files, errors, settings, shortcuts and command search are landed.
3. **Performance foundation, in this order** (owner, 2026-12-02; plan and numbers in `ARCHITECTURE.md` §16 and §19): (a) perf harness in CI: frame-time probe, pick-time and scene-rebuild fixtures, numbers recorded first and ratcheted later; (b) budget split: initial-load JS and total precached JS (built 2026-12-02); (c) **plugin refactor**, an in-repo build-time feature-module manifest that generates the keymap, command catalog and left rail and emits **one lazy chunk per feature module** (no third-party runtime plugins); (d) retained renderer: kernel edges, indexed geometry, dirty-flag render loop (first slice built 2026-12-04: retained layers and per-body solids, draw only on change); (e) BVH picking and per-body mesh versions (BVH picking built 2026-12-04 with `three-mesh-bvh`).
4. **Node, edge and face editing:** move elements, face push/pull (one tool with a switch), edge fillet and chamfer, imported meshes with the same editing as solids. A broken reference shows an error and the user re-picks.
5. **Job manager and compute-worker contract** (built 2026-12-07: `@3da/compute` `JobManager`, lanes, progress, cancel, results cache; CNC sim worker migrated; no CAM features yet).
6. **Motion:** design folder first (timeline playback, joints and mates basics), then the display-scene and time-cursor model, then code.
7. **CAM:** a later phase after editing and the motion groundwork; design folder first.
8. **Approved designs: build them, in the queue order the project agent picks** (posted in the first build PR of each item; desktop 1280 × 720 frames, current look kept, guesses stated and RESOLVED by the project agent). **Build:** sketch tools **spline (built), polygon (built), mirror (built), trim (built), ellipse (built), offset** (`design/sketch-tools`, approved 2026-12-03); **motion** (`design/motion`, approved 2026-12-03, on the step 5 job contract and the step 6 time-cursor model); **Mesh Mode** (`design/mesh-mode`, approved 2026-12-03); Measure edge length and face area (BVH picking is built). **Design first, then build:** `add-plane`, `part-mode`, `assembly` are designed; Construct beyond `K` has no design folder yet. **3MF export** is built (Files › Export 3MF). **Mode transitions** (`design/mode-transitions`): auto-hide, 2D/3D ghost-on-unhide (`mt-03`, `mt-16`), hover-to-select with Select other, Project / Copy (`Shift+P`, Link or Copy) with planar-face links, curved copy notes & `Break link` (`mt-04`, `mt-05`, `mt-17`, 2026-12-06), Extrude ghost profile picking (`mt-06`) and Revolve ghost profile and axis picking (`mt-15`) are built. **Wider SVG import and export** (`design/svg-wider`) is built (2026-12-05). **SVG output features** (`design/svg-outputs`: layers, Export for machine, SVG to extrude, Hatch, Stroke, Combine, Kerf, Drag knife, DXF, Offset, CNC router toolpaths and the 2.5D simulation in a compute worker) are all built (2026-12-05); the build order and details are in its README. **Solid tools are approved to build (owner, 2026-12-04):** Booleans (solid, and mesh with `manifold-3d` once Mesh Mode exists), sketch on a selected face, fillet, chamfer, hole, split and the rest of `design/solid-tools/`, one lazy feature module per tool, in the order in `design/solid-tools/README.md`; the frames' guesses are open questions in `design/DESIGN.md` §15.
9. **Inner-screen layout** (`design/inner-screen`): crease-safe chrome, 44 px touch targets, the long-press menu, and the pen and finger pointer-trace and glyph tap-through journeys are built; offline use is checked by automated Playwright offline reloads.

**Bundle caps:** **512,000 B gzipped for initial-load JS** (unchanged; raising it needs a reason recorded in the PR) and a separate **total precached JS** cap, **900,000 B** (owner-approved 2026-12-03) (`ARCHITECTURE.md` §16, `TESTING.md` §7). The spike page's own entry is excluded by policy (owner-approved 2026-12-02); FakeKernel and the e2e test harness stay out of production builds. Current numbers: `npm run budget` and the nightly audit log. New feature code ships as its own lazy chunk (one per feature module, plugin refactor slices 1 to 6); a PR that would break either cap stops (§6 stop rules).

## 3. Design gate and mockup rule (enforced by the PR template line)

- **No feature code without an approved design folder** `design/<name>/` (frames at 1280 × 720, or 752 × 835 for inner-screen layout, a note, and every guess stated). The project agent approves its own design and behaviour guesses and records them as RESOLVED (owner, 2026-12-04); an approved folder is built (§2). Code folders mirror design folders: `app/packages/features/<name>/`.
- **Every PR names its desktop frame(s)** from `design/README.md`, or states "guess:" and lists that guess as an open question in `design/DESIGN.md` §15 **before** code. The PR template has the line; there is no CI check, so the reviewer agent checks it.
- **Render only the frames a current decision needs.** Frames are HTML plus a Python generator (`design/<name>/mockups/`); PNGs are git-ignored and rendered with `design/mockup-kit/`. When a change makes a frame stale, redraw it in the same PR (live documents, §0); a frame not yet redrawn is listed under "Frames to redraw" in `design/README.md` until it is.
- **Compare side by side:** before opening the PR, screenshot the built screen at 1280 × 720 next to the cited frame; deviations are fixed or written down as guesses with a date.
- **Confirm exception:** when the owner asks to confirm mockups, hold only that feature's build until he confirms; everything else stays self-approved.
- When a design leaves desktop behaviour open, follow desktop conventions and record the choice as a guess (`design/DESIGN.md` §15). Do not wait for an answer.
- Check `ARCHITECTURE.md` §18 and `design/DESIGN.md` §15 open questions before coding. If one affects the task, decide it and record it as RESOLVED; do not wait.

## 4. Desktop rules for every change (full spec: `design/DESIGN.md` §4)

- **Same app, desktop habits on top of touch and pen**; never instead of them. Device differences live in the input profiles, not inside tools.
- **Navigation follows Blender:** middle-drag orbits, Shift+middle-drag pans, the wheel zooms at the pointer, left-drag on empty space never orbits. The view cube and fan are the button-only way to orbit. **The model follows the pointer** on both the canvas orbit and the cube drag (drag left turns it left).
- **Every control:** hover state, a tooltip after about 400 ms with its shortcut (disabled ones say why), a visible 2 px turquoise focus ring, targets of at least 24 × 24 px, text of at least 11 px.
- **Keyboard:** the §14 shortcut map is the only map; a key that does nothing is not bound. Shortcuts are off while typing, except Esc. Esc closes popups first, then cancels a drag (geometry goes back) or leaves the tool; it never quits. Enter applies a dialog; Tab and Shift+Tab walk and wrap its controls.
- **Right-click:** never the browser menu. Empty canvas: Undo, Redo, Fit all, Leave tool, Paste, Toggle grid, Toggle snap. Selection: Move, Duplicate, Copy, Paste, Construct, Hide, Delete.
- **Typed values:** a click on a numeric field focuses it for the hardware keyboard; the on-screen number pad stays hidden on desktop behind a keypad button.
- **Window:** any size from 1024 × 640 CSS px up; a resize keeps the document, tool, dialogs and camera. Layout scales up to 1.5x at 2560 × 1600.
- **Proof:** every change adds or extends `desktop-mouse` Playwright tests and a desktop screenshot.

## 4a. Performance (every change)

The app must stay fast with large models, animation and CAM. Performance is a requirement, not polish. Numbers: `ARCHITECTURE.md` §16; plan: §19.

- **Main thread is for input, React and drawing only.** Geometry, solving, picking at scale, CAM, simulation, import and export, and anything over about 16 ms run in a worker through the kernel and job protocol (lanes, progress, cancel). Move typed arrays by transfer, not copies.
- **Renderer is retained:** build the three.js scene once and update it in place. A camera, hover, selection or playback tick must not rebuild or dispose geometry or re-render the 3D view through React. Render on demand (dirty flag); a continuous loop runs only while something plays or simulates.
- **Display data is separate from the document:** indexed typed-array meshes per body plus a transform. Animation, scrubbing and simulation results are derived data: no undo entries, no autosave writes while they run.
- **No per-triangle JavaScript on the main thread:** picking uses a BVH, highlighting uses an attribute or uniform, not repainted colours.
- **Heavy features are lazy chunks**, one per feature module; the core stays eager. Heavy WASM is a separate, swappable file. **Everything, CAM included, is precached at install**; CAM is not an on-demand download.
- **Targets:** desktop 60 fps at 100k triangles (p95 frame 16.7 ms). Inner-screen figures are guesses until a real-device run. Budgets run in CI and are only ratcheted down.
- **A PR that touches render, picking, kernel, solver or the document data model states the measured effect** (harness numbers before and after) or says "no hot-path change".
- **Keep cross-origin isolation** (`crossOriginIsolated` stays true, also after an offline reload) and add no dependency that breaks offline use.

## 5. Decided design answers (owner; full list in `design/DESIGN.md` §15)

- **Look:** keep the current graphite theme, radius, density, panels and icons; review the look after the viewport depth change. **Viewport depth:** soft shadows under parts, ambient occlusion plus a subtle floor gradient, stronger lighting and edge contrast.
- **3D view is a camera state, not a mode.** Sketch/Part is the mode switch. The desktop slices are landed, so the Part-mode screens get their design folder next and are then built (§2 step 8).
- **Confirmed as built:** snap tolerances 1° and 2°, glyph hold 450 ms, thickness centred, 4 px per mm, FOV 50°, unitless STL read as mm, About in More.
- **Defaults for answers the owner skipped (RESOLVED 2026-12-05 by the project agent, self-approve rule):** Assembly disabled with a reason; sketch tags show for the active sketch and hide in Model mode; Construct (beyond `K`) disabled with a reason; glyphs visible but not tappable while a drawing tool is active; the feature list and the timeline are one panel; Files and Settings in the More menu.
- **One Move, two entry points** (`G` or the rail button): solids selected in Part mode open the 3D gizmo; anything else opens the Move card.
- **Single source of truth:** one live document per topic, no backup or copy files.

## 6. Landing, privacy and PRs

- **Branches:** `feat/<design-folder>-<topic>`, `fix/`, `chore/`, `docs/`, `test/`. One topic per branch, one commit per PR on `main`. Commit subject: short, imperative, conventional prefix. No task or ticket ids in commits, PRs or docs.
- **Landing method (never GitHub's merge button, never `gh pr merge`):** one commit with the GitHub no-reply author and committer (squash a branch with `git commit-tree`), fast-forward `main`, privacy scan, normal `git push origin main` (never forced), then delete the branch. Details: `DEV-WORKFLOW.md` §5.
- **Ship Loop (who may land and deploy; owner, 2026-12-04):** the **Ship Loop** is the continuous cycle build → tests and gates → land → deploy → live checks (including offline) → fix forward (or roll back only if live site broken) (owner, 2026-12-05). In it, the project agent **lands and deploys its own PRs without asking** once every gate passes: CI green on the exact PR head, privacy scan with 0 hits, bundle caps, tests, and screenshots matched to the cited design frames. After deploying it checks the live site (headers, `crossOriginIsolated`, an offline reload, changed screens, plus full Playwright/frame-check/perf for code PRs); if the live site is broken it **rolls back to the last good deploy** and reports. **Every landed PR is deployed right away** (owner, 2026-12-04, until the owner changes it), with the live checks and rollback rule above. Then it updates the PR's row in the 3DA Tracker (§7: advance or close it), and the owner gets a short summary of what landed. **PRs from anyone else (outside contributors, other tools) go through the same gates and are landed and deployed the same way, with no owner gate (owner, 2026-12-05).** Never land anything that fails a gate.
- **Privacy (public repo):** never commit machine names, IPs, local paths, machine or account ids, usernames, emails, quota or plan details, bot names, family names, or anything about a private device. Generic tech specs (for example 2256 × 2504 inner screen, 2560 × 1600 desktop) are fine. The scan covers file content, file names, commit messages (no trailers, no co-author lines) and PR titles and bodies. Cloud agents must not add co-author trailers.
- **PR body:** what and why; **Docs read:**; design frame(s) or "guess:"; tests added; desktop screenshots (1280 × 720) beside the frame; guesses and open questions touched; docs updated.
- **Gates (all must pass):** CI green (`npm run check` and `npm run test:e2e` in `app/`), bundle under the cap, **privacy scan clean** (CI job `privacy`: commit messages, PR text, file names and added file content), **licence check clean** (CI job `licenses`: lockfile against the allow-list, copyleft and unknown fail), desktop proof attached, frame check done. Both CI jobs run on every PR; branch protection stays off because the landing method (`DEV-WORKFLOW.md` §5) pushes `main` directly. The push starts its own CI run on `main`; it is watched after the deploy, and a red or failed-to-start `main` run **holds new lands** and fixes forward or re-runs CI rather than rolling production back (roll back only if the live site is broken; `DEV-WORKFLOW.md` §5).
- **Tests:** tests first; every tool has the test triple (`TESTING.md` §2). State test counts only in `TEST-COVERAGE.md`.
- **Stop rules:** stop and record the blocker if CI is red, the privacy scan or licence check finds anything, or the bundle cap is exceeded. Never disable a lint rule to get past it.

## 7. Folders and files

| Path                             | What it is for                                                                                                       |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `AGENTS.md`                      | This file: scope, order, rules, decisions, open questions.                                                           |
| `AGENTS.local.md`                | Local-only machine details. Git-ignored.                                                                             |
| `ARCHITECTURE.md`                | Code architecture, budgets (§16), open questions and decided guesses (§18), performance architecture and plan (§19). |
| `DEV-WORKFLOW.md`                | Agents and models, quota check, branch and PR flow, landing, CI and deploy, build order.                             |
| `TESTING.md`, `TEST-COVERAGE.md` | Test policy and CI gates; the hand-kept list of every test and its count.                                            |
| `design/DESIGN.md`               | Design and UX spec: look, layout, desktop spec (§4), tools, planned screens, decided and open questions (§15).       |
| `design/README.md`               | Feature folders, frame registry with status, frames to redraw, how to re-render.                                     |
| `design/<feature>/mockups/`      | Frame sources (HTML plus generator). One folder per feature area; PNGs are git-ignored.                              |
| `design/mockup-kit/`             | Shared render code (`render_v2.py`, `view_cube_kit.py`, `desktop_kit.py`).                                           |
| `app/`                           | Code and configs (`packages/`, `e2e/`, `tools/`, `public/`).                                                         |
| `.github/`                       | CI workflow and the PR template.                                                                                     |

- Replaced repo docs and frames are deleted in the same change (git history keeps earlier versions); no backup or copy files in the repo. Local scratch goes to the git-ignored `_superseded/<YYYY-MM-DD>/` and is cleaned up by the project agent once its work has landed.
- **No changelog file** (owner, 2026-12-05): history lives in `git log`, the PR descriptions and the 3DA Tracker. Remove outdated wording everywhere in the same change.
- **Work tracking:** the private Notion database **"3DA Tracker"** is the only tracker (no GitHub Issues or Projects). Every PR updates its tracker row (advance or close it) as part of landing. The link lives only in the git-ignored `AGENTS.local.md`; never put tracker links or workspace details in the repo.

## 8. Open questions

Only questions the owner alone can answer, and open technical items. Everything else in §§2 to 6 is decided; the project agent resolves its own design and behaviour guesses (`DEV-WORKFLOW.md` §2 item 1).

- **Open: which docs are kept.** The owner ticked both "put everything here" and "keep specs separate", and on 2026-12-04 said he believes only this file and the design docs are kept. Until he confirms, §0 and §7 stand: `ARCHITECTURE.md`, `DEV-WORKFLOW.md`, `TESTING.md` and `TEST-COVERAGE.md` stay as specs (this file has a 24,000-byte cap).
- **Decided (owner, 2026-12-04): the kernel worker starts on the first Part-mode entry or kernel use**, so its script counts only toward the total precached cap; the 512,000 B initial-load cap is unchanged.
- **Open: inner-screen frame targets** (30 fps at 50k triangles, and the rebuild, pick and memory figures) stay guesses until a real-device run.
- **Decided (owner, 2026-12-04): BVH picking uses the JS library `three-mesh-bvh` first** (MIT, lazy). **Open:** which C++ CAM libraries (each needs its own decision on licence, size and offline cost).
- **Open: motion scope details** (joint and mate types, simulation depth) are decided in the motion design folder. An "available offline" indicator is out of scope unless needed.
- **Open: Construct** means the `K` construction toggle today; a wider Construct (planes, axes) needs a design folder.
- **Phase 1 acceptance walk** has not been done; run it on the desktop preview first.
- Every other open question is in `ARCHITECTURE.md` §18 and `design/DESIGN.md` §15 .
