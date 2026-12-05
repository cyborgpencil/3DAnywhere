# AGENTS.md - 3DAnywhere

Last updated: 2026-12-04

Rules for any agent on 3DAnywhere, written to keep you on task and on the design. Rules and decisions live here. The specs stay in their own files (table below). When a rule changes, replace the old line; do not add a second one. Keep this file under 24,000 bytes (Antigravity truncates larger rule files and combines every `AGENTS.md` it finds; `app/AGENTS.md` is only a pointer).

Local machine names, paths and accounts live in `AGENTS.local.md` (git-ignored). Read it if present. Never copy it into a commit or PR.

@design/README.md
@TESTING.md

## 0. Read before you start

**Rule: before coding, read the docs in this table that match your task, and name them in the PR ("Docs read:" line).** If a doc contradicts this file, this file wins for rules and decisions; fix the other doc in the same PR.

| Doc | Read it when |
| --- | --- |
| `design/DESIGN.md` | any UI, tool, dialog or look change (§4 desktop spec, §8 tools, §15 decided and open questions) |
| `design/README.md` | before building any screen: find its frame, its status and the "Outdated frames" list |
| `ARCHITECTURE.md` | any code change (layers §4, boundaries §9, budgets §16, open questions and decided guesses §18, performance plan §19) |
| `TESTING.md` and `TEST-COVERAGE.md` | before writing or removing a test (policy; the list and the only place test counts are stated) |
| `DEV-WORKFLOW.md` | branches, PRs, CI, landing, agents and tools |
| `CHANGELOG.md` | after your change: add the entry; before it: check what changed recently |

## 1. Project and scope

- **3DAnywhere** is an offline-first, open-source (MIT) 3D CAD web app: TypeScript PWA in Chrome, React UI, Three.js render, OpenCascade WASM kernel in a Web Worker behind a kernel adapter, planegcs solver behind a solver adapter, Vite, Vitest, Playwright. **One app that adapts by screen size.** Details: `ARCHITECTURE.md`.
- **Process mode: desktop first** (2026-12-01). Mockups are desktop **1280 × 720** only, one frame per decision. Proof is tests plus `desktop-mouse` screenshots at 1280 × 720. The phone inner screen (752 × 835 CSS px at 3x) is **parked**: do not build phone work or take phone screenshots unless the owner asks; log phone follow-ups as parked items. CI still runs the touch and pen projects so nothing breaks silently. Phone frames are updated only where a current decision touches them. Say "inner screen", never "portrait".
- **Layout today:** main UI v2, **side rails only, no top bar**: `LeftRail` (Mode drop-down, tools), `RightRail` (Select, Node, Spline, Move, Snap, Show, Settings), top-centre status pill, bottom tabs, bottom-right camera-synced view cube with its fan, `SIZE`/`STR` sliders, `Features` and `Outliner` pull tabs. Spec: `design/DESIGN.md` §4.
- **Who builds:** the project agent, through `agy` in a git worktree (never the main checkout). Cloud agents are the fallback once Gemini usage reaches 80%, or when the owner asks (`DEV-WORKFLOW.md` §1).
- **Out of scope:** cloud accounts and sync, cover screen, other devices, telemetry or remote diagnostics, runtime third-party plugins (CSP blocks them), `.cadmvp` import.
- **In scope, later (owner, 2026-12-02):** **motion** (animation, kinematics, joints, mates): the motion design folder `design/motion` is approved (owner, 2026-12-03), so motion is built in queue order (§2 step 8); until joints land, Assembly stays an organizing container. **CAM** is a later phase, after editing and the motion groundwork (§2).
- **Languages (owner, 2026-12-02):** TypeScript for the app, UI and rendering. Heavy compute (CAM, material-removal simulation, solver, picking) is C++ compiled to WASM, reusing existing C++ libraries. Never hand-written assembly (WASM SIMD covers it). Rust only if the owner asks later. Details: `ARCHITECTURE.md` §19.

## 2. What to build, in what order

**Work one item at a time: the next unchecked step, or the next item in the step 8 build queue (approved designs do not wait for steps 4 to 7). Do not add scope or "improve" other areas.** **Designed means build (owner, 2026-12-04):** design is step 1 of implementation, so an approved design folder goes straight into the build queue unless the owner holds it (holds are listed in step 8). Each feature goes: design folder with frames and stated guesses, then code, then proof (§3).

1. **Desktop slices D1 to D4** are landed on `main`.
2. **Frames still to do:** errors, settings, shortcuts, command search; refresh every old desktop frame (phone frames only where current). Frames for Extrude, selection, timeline and project files are landed.
3. **Performance foundation, in this order** (owner, 2026-12-02; plan and numbers in `ARCHITECTURE.md` §16 and §19): (a) perf harness in CI: frame-time probe, pick-time and scene-rebuild fixtures, numbers recorded first and ratcheted later; (b) budget split: initial-load JS and total precached JS (built 2026-12-02); (c) **plugin refactor**, an in-repo build-time feature-module manifest that generates the keymap, command catalog and left rail and emits **one lazy chunk per feature module** (no third-party runtime plugins); (d) retained renderer: kernel edges, indexed geometry, dirty-flag render loop (first slice built 2026-12-04: retained layers and per-body solids, draw only on change); (e) BVH picking and per-body mesh versions (BVH picking built 2026-12-04 with `three-mesh-bvh`).
4. **Node, edge and face editing:** move elements, face push/pull (one tool with a switch), edge fillet and chamfer, imported meshes with the same editing as solids. A broken reference shows an error and the owner re-picks.
5. **Job manager and compute-worker contract** (lanes, progress, cancel, results cache): infrastructure only, no CAM features yet.
6. **Motion:** design folder first (timeline playback, joints and mates basics), then the display-scene and time-cursor model, then code.
7. **CAM:** a later phase after editing and the motion groundwork; design folder first.
8. **Approved designs: build them, in the queue order the project agent picks** (posted in the first build PR of each item; desktop 1280 × 720 frames, current look kept, guesses stated and RESOLVED by the project agent). **Build:** sketch tools **spline, polygon, ellipse, offset, trim, mirror** (`design/sketch-tools`, approved 2026-12-03); **motion** (`design/motion`, approved 2026-12-03, on the step 5 job contract and the step 6 time-cursor model); **Mesh Mode** (`design/mesh-mode`, approved 2026-12-03); Measure edge length and face area (BVH picking is built). **Design first, then build** (no design folder yet): **Add plane** (a construction plane offset or angled from a plane or face), Part-mode screens, the Assembly container, Construct beyond the `K` toggle. **3MF export** is built (Files › Export 3MF). **Held, design only (owner, 2026-12-04, until the owner says build):** **wider SVG import and export** (`design/svg-wider`) and the **SVG output features** (G-code paths, artwork, SVG to extrude, 2.5D CNC simulation, CNC and laser or knife toolpaths): design work only, no app code, not in the build queue. **Solid tools are approved to build (owner, 2026-12-04):** Booleans (solid, and mesh with `manifold-3d` once Mesh Mode exists), sketch on a selected face, fillet, chamfer, hole, split and the rest of `design/solid-tools/`, one lazy feature module per tool, in the order in `design/solid-tools/README.md`; the frames' guesses are open questions in `design/DESIGN.md` §15.
9. **Parked phone fixes** (only after the owner unparks phone).

**Bundle caps:** **512,000 B gzipped for initial-load JS** (unchanged; never raised without the owner) and a separate **total precached JS** cap, **900,000 B** (owner-approved 2026-12-03) (`ARCHITECTURE.md` §16, `TESTING.md` §7). The spike page's own entry is excluded by policy (owner-approved 2026-12-02); FakeKernel and the e2e test harness stay out of production builds. **On `main` (2026-12-04, after the solid tools, Offset A and C and the Line fix) initial-load JS is 231,448 of 512,000 B (280,552 B headroom) and total precached JS is 608,820 of 900,000 B.** New feature code ships as its own lazy chunk (one per feature module, plugin refactor slices 1 to 6); a PR that would break either cap stops (§6 stop rules).

## 3. Design gate and mockup rule (enforced by the PR template line)

- **No feature code without an approved design folder** `design/<name>/` (frames at 1280 × 720, a note, and every guess stated). The project agent approves its own design and behaviour guesses and records them as RESOLVED (owner, 2026-12-04); an approved folder is built (§2). Code folders mirror design folders: `app/packages/features/<name>/`.
- **Every PR names its desktop frame(s)** from `design/README.md`, or states "guess:" and lists that guess as an open question in `design/DESIGN.md` §15 **before** code. The PR template has the line; there is no CI check, so the reviewer agent checks it.
- **Render only the frames a current decision needs.** Frames are HTML plus a Python generator (`design/<name>/mockups/`); PNGs are git-ignored and rendered with `design/mockup-kit/`. List outdated frames in `design/README.md` instead of re-rendering them.
- **Compare side by side:** before opening the PR, screenshot the built screen at 1280 × 720 next to the cited frame; deviations are fixed or written down as guesses with a date.
- When a design leaves desktop behaviour open, follow desktop conventions and record the choice as a guess (`design/DESIGN.md` §15). Do not wait for an answer.
- Check `ARCHITECTURE.md` §18 and `design/DESIGN.md` §15 open questions before coding. Ask only if one blocks the task.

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
- **Defaults for answers the owner skipped (unconfirmed, see §8):** Assembly disabled with a reason; sketch tags show for the active sketch and hide in Model mode; Construct (beyond `K`) and Spline disabled with a reason; glyphs visible but not tappable while a drawing tool is active; the feature list and the timeline are one panel; Files and Settings in the More menu.
- **One Move, two entry points** (`G` or the rail button): solids selected in Part mode open the 3D gizmo; anything else opens the Move card.
- **Single source of truth:** one live document per topic, no backup or copy files.

## 6. Landing, privacy and PRs

- **Branches:** `feat/<design-folder>-<topic>`, `fix/`, `chore/`, `docs/`, `test/`. One topic per branch, one commit per PR on `main`. Commit subject: short, imperative, conventional prefix. No task or ticket ids in commits, PRs or docs.
- **Landing method (never GitHub's merge button, never `gh pr merge`):** one commit with the GitHub no-reply author and committer (squash a branch with `git commit-tree`), fast-forward `main`, privacy scan, normal `git push origin main` (never forced), then delete the branch. Details: `DEV-WORKFLOW.md` §5.
- **Who may land (owner, 2026-12-04):** the project agent **lands and deploys its own PRs without asking** once every gate passes: CI green on the exact PR head, privacy scan with 0 hits, bundle caps, tests, and screenshots matched to the cited design frames. After deploying it checks the live site (headers, `crossOriginIsolated`, an offline reload, the changed screens); if a check fails it **rolls back to the last good deploy** and reports. **Every landed PR is deployed right away** (owner, 2026-12-04, until the owner changes it), with the live checks and rollback above. The owner gets a short summary of what landed. **PRs from anyone else (outside contributors, other tools' PRs not opened by the project agent) still need the owner's explicit OK.** Never land anything that fails a gate.
- **Deploy after landing:** after landing, deploy current `main` to production and verify it (who may land, above), unless the owner says otherwise (owner, 2026-12-03; extended to all self-landed PRs 2026-12-04).
- **Privacy (public repo):** never commit machine names, IPs, local paths, machine or account ids, usernames, emails, quota or plan details, bot names, family names, or anything about a private device. Generic tech specs (for example 2256 × 2504 inner screen, 2560 × 1600 desktop) are fine. The scan covers file content, file names, commit messages (no trailers, no co-author lines) and PR titles and bodies. Cloud agents must not add co-author trailers.
- **PR body:** what and why; **Docs read:**; design frame(s) or "guess:"; tests added; desktop screenshots (1280 × 720) beside the frame; guesses and open questions touched; docs updated.
- **Gates (all must pass):** CI green (`npm run check` and `npm run test:e2e` in `app/`), bundle under the cap, privacy scan clean, desktop proof attached, frame check done.
- **Tests:** tests first; every tool has the test triple (`TESTING.md` §2). State test counts only in `TEST-COVERAGE.md`.
- **Stop rules:** stop and record the blocker if CI is red, the scan finds anything, or the bundle cap is exceeded. Never disable a lint rule to get past it.

## 7. Folders and files

| Path | What it is for |
| --- | --- |
| `AGENTS.md` | This file: scope, order, rules, decisions, open questions. |
| `AGENTS.local.md` | Local-only machine details. Git-ignored. |
| `CHANGELOG.md` | Dated log of every change, newest first: what, why, where old files went. |
| `ARCHITECTURE.md` | Code architecture, budgets (§16), open questions and decided guesses (§18), performance architecture and plan (§19). |
| `DEV-WORKFLOW.md` | Agents and models, quota check, branch and PR flow, landing, CI and deploy, build order. |
| `TESTING.md`, `TEST-COVERAGE.md` | Test policy and CI gates; the hand-kept list of every test and its count. |
| `design/DESIGN.md` | Design and UX spec: look, layout, desktop spec (§4), tools, planned screens, decided and open questions (§15). |
| `design/README.md` | Feature folders, frame registry with status, outdated frames, how to re-render. |
| `design/<feature>/mockups/` | Frame sources (HTML plus generator). One folder per feature area; PNGs are git-ignored. |
| `design/mockup-kit/` | Shared render code (`render_v2.py`, `view_cube_kit.py`, `desktop_kit.py`). |
| `app/` | Code and configs (`packages/`, `e2e/`, `tools/`, `public/`). |
| `.github/` | CI workflow and the PR template. |

- Replaced or removed files go to `_superseded/<YYYY-MM-DD>/` (git-ignored) until the owner approves a cleanup; only the owner approves permanent deletion.
- Log every change in `CHANGELOG.md`. Remove outdated wording everywhere in the same change.
- Work is tracked in a private tracker only; never copy tracker links or details into the repo.

## 8. Open questions and unconfirmed guesses

Recorded here until the owner confirms. Everything else in §§2 to 6 is decided.

- **Decided (owner, 2026-12-04): landing condition.** Every gate must pass before the project agent lands its own PRs (§6 who may land); this replaces the night-ops landing question.
- **Unconfirmed: what moves into this file.** The owner ticked both "put everything here" and "keep specs separate". Rules and decisions are here; `DESIGN.md`, `ARCHITECTURE.md`, `TESTING.md` and `CHANGELOG.md` stay specs.
- **Unconfirmed defaults** (skipped answers, §5): Assembly disabled with a reason; tags in 3D; Construct and Spline disabled with a reason; glyph tap-through while drawing; one panel for features and timeline; Files and Settings in More; v1 desktop questions in `DESIGN.md` §15 closed as superseded.
- **Unconfirmed: the order of §2 steps 2 and 9** (the owner set the order of steps 3 to 7 on 2026-12-02); the per-feature byte allowance is replaced by lazy chunks and the budget split.
- **Decided (owner, 2026-12-04): the kernel worker starts on the first Part-mode entry or kernel use**, so its script counts only toward the total precached cap; the 512,000 B initial-load cap is unchanged.
- **Open: inner-screen frame targets** (30 fps at 50k triangles, and the rebuild, pick and memory figures) stay guesses until a real-device run.
- **Decided (owner, 2026-12-04): BVH picking uses the JS library `three-mesh-bvh` first** (MIT, lazy). **Open:** which C++ CAM libraries (each needs its own decision on licence, size and offline cost).
- **Open: motion scope details** (joint and mate types, simulation depth) are decided in the motion design folder. An "available offline" indicator is out of scope unless needed.
- **Open: Construct** means the `K` construction toggle today; a wider Construct (planes, axes) needs a design folder.
- **Phase 1 acceptance walk** has not been done; run it on the desktop preview first.
- Every other open question is in `ARCHITECTURE.md` §18 and `design/DESIGN.md` §15 (unconfirmed guesses are marked there).
