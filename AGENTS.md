---
description: App rules, scope, build order, desktop, performance, and privacy standards for 3DAnywhere.
---

# AGENTS.md - 3DAnywhere

Last updated: 2026-12-26

Rules for 3DAnywhere, written to keep changes on task and on the design. App rules and decisions live here. The specs stay in their own files (table below). When a rule changes, replace the old line; do not add a second one. Keep this file under 24,000 bytes (Antigravity truncates larger rule files and combines every `AGENTS.md` it finds; `app/AGENTS.md` is only a pointer). The maintainers' dev process is kept outside this repo.

Local machine details live in `AGENTS.local.md` (git-ignored). Read it if present. Never copy it into a commit or public file.

@design/README.md
@TESTING.md

## 0. Read before you start

**Rule: before coding, read the docs in this table that match your task.** If a doc contradicts this file, this file wins for rules and decisions; fix the other doc in the same change.

| Doc                                 | Read it when                                                                                                          |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `design/DESIGN.md`                  | any UI, tool, dialog or look change (§4 desktop spec, §8 tools, §15 decided and open questions)                       |
| `design/README.md`                  | before building any screen: find its frame, its status and the "Frames to redraw" list                                |
| `ARCHITECTURE.md`                   | any code change (layers §4, boundaries §9, budgets §16, open questions and decided guesses §18, performance plan §19) |
| `TESTING.md` and `TEST-COVERAGE.md` | before writing or removing a test (policy; the list and the only place test counts are stated)                        |

- **Live documents:** this file, the design docs (`design/DESIGN.md`, the `design/README.md` frame registry, the feature folder READMEs) and the mockups always match what is built. Every change that alters behaviour or status updates them and regenerates or redraws the affected mockups in the same change; stale wording, old statuses and superseded frames are removed, not kept or versioned.
- **Reference first:** before researching or designing a specialized topic, search `docs/reference/` and reuse what is there; add new research under `docs/reference/<topic>/`.

## 1. Project and scope

- **3DAnywhere** is an offline-first, open-source (MIT) 3D CAD web app: TypeScript PWA in Chrome, React UI, Three.js render, OpenCascade WASM kernel in a Web Worker behind a kernel adapter, planegcs solver behind a solver adapter, Vite, Vitest, Playwright. **One app that adapts by screen size.** Details: `ARCHITECTURE.md`.
- **Process: desktop and inner screen** (desktop first since 2026-12-01; phone work back in scope 2026-12-05). Desktop frames are **1280 × 720**; inner-screen frames are **752 × 835 CSS px at 3x** (`design/inner-screen`), one frame per decision. Proof is tests plus `desktop-mouse` screenshots at 1280 × 720, and for inner-screen changes `inner-screen-touch` screenshots at 752 × 835 beside the frame. Inner-screen rules apply only below 1000 px wide or on a coarse pointer, so inner-screen work never changes the desktop layout. Say "inner screen", never "portrait".
- **Layout today:** main UI v2, **side rails only, no top bar**: `LeftRail` (`MODE_REGISTRY` built modes `Draw` `Alt+1`, `Part` `Alt+2`, `Mesh` `Alt+3`, `Document`/`SVG` `Alt+4`, `Scan` `Alt+5`, `CAM` `Alt+6`, `Motion` `Alt+7`, `Materials` `Alt+8`, `Measure` `Alt+9` (`measureMode: true`, `?flag-measureMode=0` opt-out), `Render` `Alt+0` (`renderMode: true`, `?flag-renderMode=0` opt-out), `Electronics` (dropdown-only, no `Alt+digit`, `electronicsMode: true` Phases 1–9, `?flag-electronicsMode=0` opt-out); `?flag-drawMode=0` restores `Sketch`/`SVG`; default-OFF tool flags `textEmboss: false`, `camDirectSend: false`, `carveraLink: false`, `carveraWifiBridge: false`, `nonUniformBrepScale: false`; default-ON tool flags `paramThreadsPlus`, `paramHooks`, `paramRuggedJar`, `paramTTrack`, `paramBearingsGears`, `photoTrace` (each `?flag-<name>=0` opt-out)), global `RightRail` (`Select` variants, single-mode `Move`/`Rotate`/`Scale` 3D gizmos + Origin pivot + Transform panel, `Array`, `Align`, `Measure` + `mm/in`, cross-mode `Undo`/`Redo`), bottom timeline rail (Feature Timeline + collapsed parametric groups + sticky `Files` & `Settings`, crease-safe `< 1000 px`), view cube+fan, right slider, `Features` & `Outliner` (Schema 19 `scanRe` + multi-scan layers/cleanup/repair, Schema 18 `electronics`, Schema 17 `measureSets` + `parameters`, Schema 16 `2D` folder, `#ff9f1c` silhouette/selection sync, persistent hidden ghost, dbl-tap Look at, hold menus), `Files › Projects…` Project Screen, `Files › Export` / `Settings › Export` + unified Share choices sheet (`Share…` across `Settings`, `Files`, `SvgExportDialog`, `ExportMachineDialog`, and `CamPostExportPanel` for `.3da`/`STL`/`3MF`/`STEP`/`OBJ`/`GLB`/`SVG`/`.nc`/`.gcode`/`.dxf`/`.hpgl` offering `Google Drive`, `Download`, `Messages`, `Email`, `Copy`, and native `More` when available; Android Drive uses allowlist-first `.txt` `text/plain` wrapping so `Save to Drive` appears, falling back to save + Drive tab; desktop Drive saves locally and opens Drive; `More` never downloads silently; `Export` rows stay direct downloads), and `Files › Import 3D…` (`STL/STEP/IGES/3MF/OBJ/PLY/glTF/GLB`, `mm` default). Full tool and UX details: `design/DESIGN.md` (§§4, 8, 10, 12, 13, 15).
- **Out of scope:** cloud accounts and sync, cover screen, other devices, telemetry or remote diagnostics, runtime third-party plugins (CSP blocks them), `.cadmvp` import.
- **In scope, later (owner, 2026-12-02):** **motion** (animation, kinematics, joints, mates): the motion design folder `design/motion` is approved (owner, 2026-12-03), so motion is built in queue order (§2 step 8); until joints land, Assembly stays an organizing container. **CAM** is a later phase, after editing and the motion groundwork (§2).
- **Languages (owner, 2026-12-02):** TypeScript for the app, UI and rendering. Heavy compute (CAM, material-removal simulation, solver, picking) is C++ compiled to WASM, reusing existing C++ libraries. Never hand-written assembly (WASM SIMD covers it). Rust only if the owner asks later. Details: `ARCHITECTURE.md` §19.

## 2. What to build, in what order

**Build in batches in queue order (approved designs do not wait for steps 4 to 7). Do not add scope or "improve" other areas.** **Live-test priority:** bugs and changes the owner finds while testing the live app go to the front of the queue, after the work in progress and any land in progress. **Rewrite-scope rule:** stop any item needing a broader architectural or data-model rewrite, write a REWRITE SCOPE note, and wait for owner go-ahead. **Designed means build (owner, 2026-12-04):** design is step 1 of implementation, so an approved design folder goes straight into the build queue. Each feature goes: design folder with frames and stated guesses, then code, then proof (§3).

1. **Desktop slices D1 to D4** are landed on `main`.
2. **Frames:** desktop and inner-screen frame registry and status live in `design/README.md` (`69` `frame-check` scenarios registered; stale/redraw tracking listed there).
3. **Performance foundation, in this order** (owner, 2026-12-02; plan and numbers in `ARCHITECTURE.md` §16 and §19): (a) perf harness (`.github/workflows/perf-report.yml`, `app/e2e/perf/baseline.json`, `docs/reference/perf/README.md`): frame-time, pick, rebuild and 10–500-entity solver fixtures (median & p95) with report-only `>10%` baseline ratchet (never blocks merges); (b) budget split: initial-load JS and total precached JS (built 2026-12-02); (c) **plugin refactor**, an in-repo build-time feature-module manifest that generates the keymap, command catalog and left rail and emits **one lazy chunk per feature module** (no third-party runtime plugins); (d) retained renderer: kernel edges, indexed geometry, face-highlight shader, mesh versions, rAF-coalesced dirty-flag render loop & adaptive quality (built 2026-12-08/14); (e) BVH picking (`three-mesh-bvh`, built 2026-12-04).
4. **Node, edge and face editing:** move elements, face push/pull (one tool with a switch), edge fillet and chamfer, imported meshes with the same editing as solids. A broken reference shows an error and the user re-picks.
5. **Job manager and compute-worker contract** (built 2026-12-07: `@3da/compute` `JobManager`, lanes, progress, cancel, results cache; CNC sim worker migrated; `C37` WebGL2 `OffscreenCanvas` CAM-SIM worker + fallback; `C36` `planegcsSolver.worker.ts` + async adapter/fallback).
6. **Motion:** design folder first (timeline playback, joints and mates basics), then the display-scene and time-cursor model, then code.
7. **CAM:** a later phase after editing and the motion groundwork; design folder first.
8. **Approved designs:** **Remaining build:** sketch `offset` (`design/sketch-tools`); Measure edge/face; `add-plane`, `part-mode`, `assembly`; Construct beyond `K` (needs design). **Built areas** (details in `design/DESIGN.md` & feature `design/<name>/README.md` docs): `mode-transitions`, `svg-wider`, `svg-outputs`, `svg-mode`, `trace`, `photo-trace` (Phase 1–3 ON by default via `photoTrace: true` under Draw `Convert › Photo trace`: calibrated rectification, opt-in Cache Storage AI outline + shadow/glare cleanup, CAD `circle`/`arc`/`line`/`spline` curve fitting, parallax Z-offset, multi-shot fiducial stitching, saved calibration kits, 1:1 SVG & lay-flat STL kit export), `scan-mode` (layers, cleanup, 3-2-1 align, measure/caliper, slices, Kabsch/ICP, primitives, fit sketch/offset, 3D snap, B-spline fit/trim/thicken, Parts solids, hybrid Booleans + STEP mesh warnings), `motion`, `mesh-mode` (with image depth-map `Relief` wood solid builder & `Send to CAM Mode`), `measure-mode` (Phase 1–3 ON by default via `measureMode: true`: camera/photo measuring, area/box/arc/fillet/count/note, tilt, parallax, lens checkerboard profile, Params/Draw/Scan CAD bridges, PNG/CSV/JSON/SVG/DXF exports, Schema 17 saved sets, WebXR Live AR + photo fallback, auto rect/contour, multi-photo check, floor height, BLE laser, shared `photo-calibration`), `all-features-modifiable`, `parametric-dag-topo` (`parametricDagTopo: true`), `param-addon` (Bolt/Nut, extended helical threads/rods (`paramThreadsPlus: true`), Case, Organizer Bin, Rugged Box, L-Bracket, Tophat Bracket, Hose Connector, 6in VEVOR Hose Adapter, Clamps, Track Slides, T-Track & Inserts (`paramTTrack: true`), Ball Bearing (623–6201 + custom) & Gear (Spur/Helical/Herringbone/Rack/Pair & Cylindrical/Single-/Double-Enveloping Worm/Wheel) (`paramBearingsGears: true`), Clip, Hook (`paramHooks: true`), Grip Cylinder & Rugged Jar (diamond/heart/ridges/dots + live tile preview) (`paramRuggedJar: true`), Enclosure + Cut List CSV/BOM, live previews, default-ON `Lay flat` STL/3MF + `Share…`), 3MF export, `3d-sketch`, `outliner-selection`, `solid-tools`, and `render-mode` (`Alt+0`, `renderMode: true`, `?flag-renderMode=0` opt-out: non-destructive studio lighting rig, soft shadows, crevice AO, 8 finishes with slope contrast & wood grain, Clean View, Turntable, Snapshot PNG), and `blueprints` (Part left-rail `Blueprints` white sheet: up to 3 auto-arranged line-drawing model boxes, each with its own ViewCube view; hold a body row in the Outliner to add it; Outliner `Blueprints` folder; `design/blueprints-mvp`).
9. **Inner-screen layout** (`design/inner-screen`): crease-safe chrome, 44 px touch targets, the long-press menu, and the pen and finger pointer-trace and glyph tap-through journeys are built; offline use is checked by automated Playwright offline reloads.

**Bundle caps:** **768,000 B gzipped initial-load JS** and **3,000,000 B total precached JS** (raised from 512,000 B / 1,850,000 B on 2026-12-16 with owner approval as the app grows; `ARCHITECTURE.md` §16, `TESTING.md` §7). `spike.html` and the lazy `?3da-test=1` `testHarness` chunk are excluded from Workbox precache (normal visitors never fetch the test hook); `FakeKernel` stays out of production builds. Each feature module ships as its own lazy chunk (`npm run budget`); exceeding a cap stops (§6).

## 3. Design gate and mockup rule

- **No feature code without an approved design folder** `design/<name>/` (frames at 1280 × 720, or 752 × 835 for inner-screen layout, a note, and every guess stated). Approved design and behaviour guesses are recorded as RESOLVED; an approved folder is built (§2). Code folders mirror design folders: `app/packages/features/<name>/`.
- **Every visible UI change references its mockup/frame** from `design/README.md`, or states "guess:" and lists that guess as an open question in `design/DESIGN.md` §15 **before** code.
- **Black-and-white sketches only:** mockups are black-and-white sketches created first in a batch (before app code) **only for new features or new UI**; builds never wait for approval. Changes with no visible UI and fixes to existing features (bug fixes, regressions) skip mockups and go straight to code. Existing styled frames remain in the repo until a change touches them and are then replaced by a black-and-white sketch; generated PNGs stay git-ignored, and stale frames are tracked under "Frames to redraw" in `design/README.md`.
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
- **A change that touches render, picking, kernel, solver or the document data model states the measured effect** (harness numbers before and after) or says "no hot-path change".
- **Keep cross-origin isolation** (`crossOriginIsolated` stays true, also after an offline reload) and add no dependency that breaks offline use.

## 5. Decided design answers (owner; full list in `design/DESIGN.md` §15)

- **Look:** keep the current graphite theme, radius, density, panels and icons; review the look after the viewport depth change. **Viewport depth:** soft shadows under parts, ambient occlusion plus a subtle floor gradient, stronger lighting and edge contrast.
- **3D view is a camera state, not a mode.** Sketch/Part is the mode switch. The desktop slices are landed, so the Part-mode screens get their design folder next and are then built (§2 step 8).
- **Confirmed as built:** snap tolerances 1° and 2°, glyph hold 450 ms, thickness centred, 4 px per mm, FOV 50°, unitless STL read as mm, About in More.
- **Defaults for answers the owner skipped (RESOLVED 2026-12-05 by the project agent, self-approve rule):** Assembly disabled with a reason; sketch tags show for the active sketch and hide in Model mode; Construct (beyond `K`) disabled with a reason; glyphs visible but not tappable while a drawing tool is active; the feature list and the timeline are one panel; Files and Settings in the More menu.
- **One Move, two entry points** (`G` or the rail button): solids selected in Part mode open the 3D gizmo; anything else opens the Move card.
- **Single source of truth:** one live document per topic, no backup or copy files.

## 6. Privacy, tests and stop rules

- **Privacy (public repo):** the owner's personal information never goes anywhere public (GitHub repo, commits, issues, docs, guides, mockups, test data, live site): no name, email, phone, address, family details, machine names, IPs, local paths, account ids, or quota/plan details. Commits use the GitHub no-reply author and committer with no co-author trailers; scan commits and diffs with `app/tools/privacy-scan.ts` before pushing.
- **Tests:** tests first; every tool has the test triple (`TESTING.md` §2). State test counts only in `TEST-COVERAGE.md`.
- **Regression-prevention rules (permanent, 2026-12-19):** (1) **Viewport overlay camera sync:** every viewport overlay test asserts screen coordinates after pan, zoom, and Top-locked Ortho moves; (2) **Sibling-call-site audit:** every bug fix includes a repo-wide grep audit of sibling call sites so duplicate entry points are fixed together; (3) **Chromium-accurate Web Share mock:** Web Share tests use one shared mock where `navigator.canShare` returns `true` for any file and `navigator.share` enforces the Chromium allowlist and single-use transient user activation; (4) **Fail-fast context hooks:** context hooks such as `useLiveOverlayCamera` throw in dev and test when rendered outside their provider rather than silently falling back to stale state.
- **Stop rules:** stop and record the blocker if CI is red, the privacy scan or licence check finds anything, or a bundle cap is exceeded. Never disable a lint rule to get past it.

## 7. Folders and files

| Path                             | What it is for                                                                                                       |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `AGENTS.md`                      | This file: scope, order, rules, decisions, open questions.                                                           |
| `AGENTS.local.md`                | Local-only machine details. Git-ignored.                                                                             |
| `ARCHITECTURE.md`                | Code architecture, budgets (§16), open questions and decided guesses (§18), performance architecture and plan (§19). |
| `TESTING.md`, `TEST-COVERAGE.md` | Test policy and CI gates; the hand-kept list of every test and its count.                                            |
| `design/DESIGN.md`               | Design and UX spec: look, layout, desktop spec (§4), tools, planned screens, decided and open questions (§15).       |
| `design/README.md`               | Feature folders, frame registry with status, frames to redraw, how to re-render.                                     |
| `design/<feature>/mockups/`      | Frame sources (HTML plus generator). One folder per feature area; PNGs are git-ignored.                              |
| `design/mockup-kit/`             | Shared render code (`render_v2.py`, `view_cube_kit.py`, `desktop_kit.py`).                                           |
| `app/`                           | Code and configs (`packages/`, `e2e/`, `tools/`, `public/`).                                                         |
| `.github/`                       | CI workflow (`workflows/ci.yml`).                                                                                    |

- Replaced repo docs and frames are deleted in the same change (git history keeps earlier versions); no backup or copy files in the repo. Local scratch goes to the git-ignored `_superseded/<YYYY-MM-DD>/` and is cleaned up once its work has landed.
- **No changelog file** (owner, 2026-12-05): history lives in `git log`. Remove outdated wording everywhere in the same change.

## 8. Open questions

Only questions the owner alone can answer, and open technical items. Everything else in §§2 to 6 is decided; design and behaviour guesses are resolved and recorded in the design docs.

- **Open: which docs are kept.** The owner ticked both "put everything here" and "keep specs separate", and on 2026-12-04 said he believes only this file and the design docs are kept. Until he confirms, §0 and §7 stand: `ARCHITECTURE.md`, `TESTING.md` and `TEST-COVERAGE.md` stay as specs (`< 24,000` B here).
- **Open: inner-screen frame targets** (30 fps at 50k triangles, rebuild/pick/memory figures) and **C++ CAM library choices** (licence, size, offline cost) stay open; kernel worker lazy-start (`total precached` cap) and `three-mesh-bvh` picking are decided (`ARCHITECTURE.md` §18).
- **Open: motion scope details** (joint and mate types, simulation depth) are decided in the motion design folder. An "available offline" indicator is out of scope unless needed.
- **Open: Construct** means the `K` construction toggle today; a wider Construct (planes, axes) needs a design folder.
- **Phase 1 acceptance walk** has not been done; run it on the desktop preview first.
- Every other open question is in `ARCHITECTURE.md` §18 and `design/DESIGN.md` §15 .
