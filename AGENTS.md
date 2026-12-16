---
description: App rules, scope, build order, desktop, performance, and privacy standards for 3DAnywhere.
---

# AGENTS.md - 3DAnywhere

Last updated: 2026-12-16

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
- **Layout today:** main UI v2, **side rails only, no top bar**: `LeftRail` (`MODE_REGISTRY` built modes `Draw`/`Part`/`Mesh`/`Materials`/`Scan`/`CAM`/`Motion`, `?flag-drawMode=0` restores `Sketch`/`SVG`; `Draw` `Alt+1`: `Node` first, `New sketch`, `Send sketch…`, Sketch Anywhere (`Auto plane`/`Pick plane…`/`Change…`/`3D Sketch` Schema 14 triad/`Depth`/XYZ & `Sweep`), `Modify` (`Offset`/`Trim`/`Mirror`/`Hatch`/`Outline`/`Combine`/`Send sketch…`), `Convert` (`Document` `Alt+4`/`Layers`/`Trace`/`Extrude Solid`/`To Mesh`/`Export SVG…`/`Machine…`), `Shapes` `Text` (`textEmboss: false`); Mesh `Alt+3` (`Add`/`Extrude`/`Subdiv`/`Merge`/`Delete`/`Bool`); Scan `Alt+5` (`Import`/`Crop`/`Clean`/`Decimate`/`Remesh`/`Reconstruct`/`Slice`/`To Mesh`); Part `Sketch` flyout (`New sketch`, draw keys, `3D Sketch`, `Send sketch…`), `Hole` (free hover cyan 3D ghost + drag/re-click + Ref 1/2 + `Flip side` + rotated-face normal + `Threaded`/`Ext. Thread` behind `paramThreadsPlus: false`), & `Bridge` (exact selected nodes on face/offset/3D planes, body-contact `Join`, Outliner `Edit feature…` + Timeline re-edit w/ downstream union cleanup), `Pattern`/`Array` (`Bodies`/`Features`, `Linear`/`Grid`/`Circular`), `More` `Text / Emboss` (`textEmboss: false`), `Bridge`, selectable sketches, auto X-ray, no `No bodies`; `Materials` presets+hex, Schema 9/10, Outliner dots, 3MF color; CAM v1-v4 (Carvera Air clean-room controller) & Laser (xTool D1 Pro vector/raster/sim, gated `camDirectSend: false`, offline `tmp.gcode`/`.nc`) CSV tools/2.5D/3D Relief/Waterline-Scallop-Pencil-SteepShallow/Flowline/4-Axis Rotary/Probe Macros/Heightmap+Cyl Sim/Post/Thread Mill + lit Carvera Air shapes), `RightRail` (global in every mode; inapplicable tools stay disabled in place; `Select` hold `Click`/`Box`/`Circle`/`Lasso`/`Paint`, `Shift` add/`Ctrl` sub, `Move` (`G`; face-picked sketch detaches free on Move so Extrude follows; drawn circle/arc moves free of position constraints, radius kept, broken ones removed w/ Undo/Redo clearing note)/`Rotate`/`Scale` separated single-mode 3D gizmos + persistent Transform panel w/ derived split/pattern support, Uniform B-Rep `Scale`, `nonUniformBrepScale: false` preview & selectable `Origin` (`Selection center`, `Pick Origin` autosnap/vertex, amber 3D pivot, `Reset`), `Array`, `Align` on the right rail in Sketch and Part (Sketch and 3D Sketch: circle/arc/line/point to a face edge, nearest quadrant or Center, cyan ghost, tangent or coincident, Offset, 1-step Undo; Part: body/face/edge/vertex), `Measure` 2-pt+saved+universal ref autosnap (`Center`/`Quadrant`/rect cross-section `Midpoint`/`Face Center`/`Part Center` + `Hover Target`), `mm/in` live toggle, global cross-mode `Undo`/`Redo` w/ automatic originating-mode switch + non-undoable mode transitions, Sketch dbl-click connected/fill), status pill, bottom timeline rail (Feature Timeline + collapsed parametric groups + downstream-remapping regen + rollback + contextual actions + sticky `Files` + far-right `Settings`, crease-safe `< 1000 px`), view cube+fan (snap ref grid across 26 views), right slider, `Settings` (`Save`/`Save As…` overwrite, no `Snapshots`—kept on `Files`; `Navigation` `Default`/`Blender`; `Copy error report`, GPU Retry/fallback/hidden release), `Features` & `Outliner` (Schema 16 `2D` folder/`DrawLayerNode`/`SvgDocumentNode`, all-object/parametric selection sync, orange `#ff9f1c` outline, group selects all, persistent no-timer hidden ghost outline, dbl-tap Look at single/avg bbox centers, all-object hide/show w/ gizmo suspend, hold/right-click/`…`/delete popup, hold `Add here` keeping selection, left chevron, combos collapsed), `Files › Projects…` Project Screen (`design/project-screen`), `Files › Import 3D…` (`STL/STEP/IGES/3MF/OBJ/PLY/glTF/GLB`, `mm` default, OCCT STEP/IGES solids + Mesh bodies), Sketch `OK`→`Select`, Move gizmo (camera locked while dragging handles), grid ON (`design/DESIGN.md` §§4, 10, 12, 13, 15).
- **Out of scope:** cloud accounts and sync, cover screen, other devices, telemetry or remote diagnostics, runtime third-party plugins (CSP blocks them), `.cadmvp` import.
- **In scope, later (owner, 2026-12-02):** **motion** (animation, kinematics, joints, mates): the motion design folder `design/motion` is approved (owner, 2026-12-03), so motion is built in queue order (§2 step 8); until joints land, Assembly stays an organizing container. **CAM** is a later phase, after editing and the motion groundwork (§2).
- **Languages (owner, 2026-12-02):** TypeScript for the app, UI and rendering. Heavy compute (CAM, material-removal simulation, solver, picking) is C++ compiled to WASM, reusing existing C++ libraries. Never hand-written assembly (WASM SIMD covers it). Rust only if the owner asks later. Details: `ARCHITECTURE.md` §19.

## 2. What to build, in what order

**Build in batches in queue order (approved designs do not wait for steps 4 to 7). Do not add scope or "improve" other areas.** **Live-test priority:** bugs and changes the owner finds while testing the live app go to the front of the queue, after the work in progress and any land in progress. **Rewrite-scope rule:** stop any item needing a broader architectural or data-model rewrite, write a REWRITE SCOPE note, and wait for owner go-ahead. **Designed means build (owner, 2026-12-04):** design is step 1 of implementation, so an approved design folder goes straight into the build queue. Each feature goes: design folder with frames and stated guesses, then code, then proof (§3).

1. **Desktop slices D1 to D4** are landed on `main`.
2. **Frames still to do:** refresh old desktop frames (phone frames only where current). Frames for Extrude, selection, timeline, project files, errors (`err-01..05`), Sketch/Part batch (`spb-01..08`), settings, shortcuts, command search, Bridge (`bridge-01..13`), SVG Mode (`svg-mode-01`, `svg-mode-04`), Scan Mode (`scan-01..04`), Motion Mode (`motion-05`), CAM v1 (`cam-v1-01..03`), CAM v2 (`cam-v2-01..03`), CAM v3 (`cam-v3-01..03`), CAM Laser (`cam-laser-d1-01..03`), CAM v4 (`cam-v4-01..03`), Mesh Mode (`mesh-mode-01`, `05`, `06`, `08`), and the Project Screen (`proj-01..06`) are landed (`69` `frame-check` scenarios registered).
3. **Performance foundation, in this order** (owner, 2026-12-02; plan and numbers in `ARCHITECTURE.md` §16 and §19): (a) perf harness (`.github/workflows/perf-report.yml`, `app/e2e/perf/baseline.json`, `docs/reference/perf/README.md`): frame-time, pick, rebuild and 10–500-entity solver fixtures (median & p95) with report-only `>10%` baseline ratchet (never blocks merges); (b) budget split: initial-load JS and total precached JS (built 2026-12-02); (c) **plugin refactor**, an in-repo build-time feature-module manifest that generates the keymap, command catalog and left rail and emits **one lazy chunk per feature module** (no third-party runtime plugins); (d) retained renderer: kernel edges, indexed geometry, face-highlight shader, mesh versions, rAF-coalesced dirty-flag render loop & adaptive quality (built 2026-12-08/14); (e) BVH picking (`three-mesh-bvh`, built 2026-12-04).
4. **Node, edge and face editing:** move elements, face push/pull (one tool with a switch), edge fillet and chamfer, imported meshes with the same editing as solids. A broken reference shows an error and the user re-picks.
5. **Job manager and compute-worker contract** (built 2026-12-07: `@3da/compute` `JobManager`, lanes, progress, cancel, results cache; CNC sim worker migrated; `C37` WebGL2 `OffscreenCanvas` CAM-SIM worker + fallback; `C36` `planegcsSolver.worker.ts` + async adapter/fallback).
6. **Motion:** design folder first (timeline playback, joints and mates basics), then the display-scene and time-cursor model, then code.
7. **CAM:** a later phase after editing and the motion groundwork; design folder first.
8. **Approved designs:** **Build:** sketch `offset` (`design/sketch-tools`; `spline`, `polygon`, `mirror`, `trim`, `ellipse` built); Measure edge/face; `add-plane`, `part-mode`, `assembly`; Construct beyond `K` (needs design). Built areas: `mode-transitions`, `svg-wider`, `svg-outputs`, `svg-mode` (`Alt+4`), `trace` (worker), `scan-mode` (`Alt+5`, Schema 12), `motion` (`Alt+7`, `DisplayScene`), `mesh-mode` (`Alt+3`, `@3da/mesh`, `manifold-3d` Boolean worker, Schema 13), `all-features-modifiable` (`FeatureEditRegistry` 17 kinds, Extrude↔Cut, Fillet↔Chamfer, Pre-feature/Full preview, `Re-pick`, construction `Edit…`), `parametric-dag-topo` (`parametricDagTopo: true`, Schema 15, dep badges & `Re-pick`), `param-addon` (lazy `features/param-addon`, `Parametric objects…` + top `Bolt`/`Nut`, `M2–M12`/SAE `#2–1/2"` (+ helical `M200`/`UNC`/`Tr`/`ACME`/`Custom`, shared Fit/Clearance, headless rods & lead-screw nuts under `paramThreadsPlus: false`), `Case`/`Organizer Bin`/`Rugged Box`, `L-Bracket` (`grid`/`5 hole types`/`timeline`), `Hose Connector`, `Clamps`, `Track Slides`, `Clip`, `Hook` (`paramHooks: false`), `Grip Cylinder` & `Rugged Jar` (`paramRuggedJar: false`), `Enclosure` + Cut List CSV/BOM, live previews, `Lay flat for 3D print` default-ON STL/3MF + `Share…`, Schema 13), 3MF export, `3d-sketch` (Schema 14), `outliner-selection` (orange `#ff9f1c` outline, hidden ghost, dbl-tap Look at), and `solid-tools` (guesses `design/DESIGN.md` §15).
9. **Inner-screen layout** (`design/inner-screen`): crease-safe chrome, 44 px touch targets, the long-press menu, and the pen and finger pointer-trace and glyph tap-through journeys are built; offline use is checked by automated Playwright offline reloads.

**Bundle caps:** **512,000 B gzipped initial-load JS** and **1,450,000 B total precached JS** (owner-approved 2026-12-03; `ARCHITECTURE.md` §16, `TESTING.md` §7). `spike.html` and the lazy `?3da-test=1` `testHarness` chunk are excluded from Workbox precache (normal visitors never fetch the test hook); `FakeKernel` stays out of production builds. Each feature module ships as its own lazy chunk (`npm run budget`); exceeding a cap stops (§6).

## 3. Design gate and mockup rule

- **No feature code without an approved design folder** `design/<name>/` (frames at 1280 × 720, or 752 × 835 for inner-screen layout, a note, and every guess stated). Approved design and behaviour guesses are recorded as RESOLVED (owner, 2026-12-04); an approved folder is built (§2). Code folders mirror design folders: `app/packages/features/<name>/`.
- **Every UI change names its desktop frame(s)** from `design/README.md`, or states "guess:" and lists that guess as an open question in `design/DESIGN.md` §15 **before** code.
- **Render only needed frames.** HTML + Python generators (`design/<name>/mockups/`) render via `design/mockup-kit/` (`1280 × 720` headless Chromium); PNGs stay git-ignored. Stale frames go under "Frames to redraw" in `design/README.md` until redrawn.
- **Compare side by side:** screenshot the built screen at 1280 × 720 next to the cited frame before pushing; fix deviations or log dated guesses.
- **Confirm exception:** when the owner asks to confirm mockups, hold only that feature's build until confirmed.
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
