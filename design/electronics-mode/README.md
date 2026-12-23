# design/electronics-mode

**Electronics Mode (Phase 1 built behind `electronicsMode: false` — 2026-12-22; Phases 2–9 planned)** brings offline-first schematic capture, ERC, forward/back annotation, 2D PCB layout and routing, copper pours, DRC, 3D PCB enclosure sync, manufacturing export (Gerber RS-274X, Excellon, BOM, CPL), direct CNC isolation-routing handoff (`Send to CAM`), custom library editing, format interoperability, and lazy WASM SPICE simulation into 3DAnywhere.

Black-and-white wireframe sketch mockups (`1280 × 720` desktop, `752 × 835` crease-safe inner screen with the fold crease at `x = 376`) are defined in `design/electronics-mode/mockups/electronics-mode-spec.json` (generated PNGs are git-ignored). Technical reference and full Phase 0–9 breakdown live in [`docs/reference/electronics-mode/README.md`](../../docs/reference/electronics-mode/README.md).

## Mode Registration & Data Model

- **Mode entry:** Register `'electronics'` in `MODE_IDS` and `MODE_REGISTRY` (`ModeDropdown` only — no `Alt+digit` shortcut because `Alt+1..Alt+0` are assigned; searchable via Command Search `mode.electronics`).
- **Rollout flag:** Lazy-loaded chunk gated behind `electronicsMode: false` in Phases 1–2 (`?flag-electronicsMode=1`), flipped default ON in Phase 3 once 2D PCB, Sketch-to-PCB, and routing are live.
- **Schema 17 → 18:** Additive optional `ProjectDocument.electronics` storing unified `schematics`, `netlist`, `pcb2d`, and `pcb3d` records linked by stable component and net UUIDs so nets, footprints, and 3D bodies never drift.

## Frames

| Frame                                      | Viewport           | Status                                    | Shows                                                                                                                                                                                                                                                        |
| ------------------------------------------ | ------------------ | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `electronics-mode-01-desktop-schematic`    | `1280 × 720`       | Phase 1 built (`electronicsMode: false`)  | Mode dropdown open showing `Electronics` (no `Alt+digit`), Electronics left rail, offline `Parts Library`, schematic canvas with placed parts (`J1`, `U1`, `R1`, `C1`, `J2`), orthogonal wires, auto junctions, net labels, power/GND, and `No-Connect (X)`. |
| `electronics-mode-02-desktop-pcb-drc-calc` | `1280 × 720`       | designed (Phase 0 B&W mockups)            | 2D PCB view with board outline, M3 mounting holes, SMD/THT footprints, ratsnest airwires, 45° Top/Bottom routing with vias, hatched copper pour with thermal relief, `Fab Standard` & `Shop CNC Milled` DRC presets, and embedded IPC-2152/2221 calculator.  |
| `electronics-mode-03-desktop-3d-enclosure` | `1280 × 720`       | designed (Phase 0 B&W mockups)            | 3D PCB view with populated FR-4 board mounted on standoffs inside a linked mechanical enclosure, bidirectional `Push 3D→2D` / `Pull 2D→3D` sync controls, enclosure clearance check, and lid clash warning callout on `C2`.                                  |
| `electronics-mode-04-desktop-mfg-export`   | `1280 × 720`       | designed (Phase 0 B&W mockups)            | Manufacturing export panel with Gerber RS-274X + split PTH/NPTH Excellon `.zip` (`fflate`), CSV BOM, Pick-and-Place CPL, SVG/PDF drawings, 2-sided CNC flip dowel holes, `Send to CAM` (`camPcbIsolation.ts`), and layer/isolation preview.                  |
| `electronics-mode-05-inner-pcb-routing`    | `752 × 835` (`3x`) | designed (Phase 0 B&W mockups)            | Inner screen (`fold x = 376`): `Route & IPC` panel strictly left of the crease (`>= 44 px` targets); 2D PCB canvas right of the crease with pad snap crosshair, 45° lock guide, tap-to-highlight net, and one-tap `Top \| Bottom \| Via` pill.               |
| `electronics-mode-06-inner-schematic-mfg`  | `752 × 835` (`3x`) | Phase 1 built (schematic; export Phase 6) | Inner screen (`fold x = 376`): `Parts & Quick Export` card strictly left of the crease (`>= 44 px` targets); schematic view right of the crease with `U1`, `R1`, `C1`, `+3V3`/`GND`, `No-Connect (X)`, and tap-to-highlight net badge.                       |

## Phase 0–9 Build Order

| Phase | Summary                                                                                                                           |
| ----- | --------------------------------------------------------------------------------------------------------------------------------- |
| 0     | B&W sketch mockups, `design/electronics-mode/`, and `docs/reference/electronics-mode/README.md` (this doc)                        |
| 1     | **Built (2026-12-22):** Mode shell (`electronicsMode: false`), Schema 17 → 18, unified JSON model, 76 starter parts, 2D schematic |
| 2     | Multi-sheet schematics, buses, multi-gate parts, RefDes renumbering, variants, full ERC, netlist/partlist                         |
| 3     | 2D PCB core, forward/back annotation, Sketch-to-PCB, routing, IPC-2152/2221 calc, inner-screen UX, flag ON                        |
| 4     | Walk-Around / Push-and-Shove, Quick Route, `clipper2-ts` copper pours, 4-layer stackup, 2 DRC presets & DRC                       |
| 5     | 3D PCB in Three.js, bidirectional 3D ↔ 2D enclosure sync, clearance/collision check, STEP/STL export                              |
| 6     | Gerber RS-274X + Excellon `.zip` (`fflate`), BOM/CPL, drawings, flip dowels, `Send to CAM` isolation routing                      |
| 7     | Differential pairs, length tuning (Meander/QuickTune), blind/buried/micro vias, stitching, panel, autorouter                      |
| 8     | Library editor, IPC package generator, KiCad/EAGLE import, hierarchical modules, per-part STEP/GLB, ODB++                         |
| 9     | Lazy worker SPICE (`eecircuit-engine` after MIT check), waveform viewer, SI & thermal readouts (estimates)                        |

## Guesses & Open Questions (`ELEC-G1`..`ELEC-G10`)

- **`ELEC-G1` (Mode entry & shortcut — guess):** Register `electronics` in `MODE_REGISTRY` as a dropdown-only entry with no `Alt+digit` shortcut because `Alt+1..Alt+0` are already assigned; Command Search exposes `mode.electronics`.
- **`ELEC-G2` (Feature flag rollout — guess):** Keep `electronicsMode: false` during Phases 1–2 (`?flag-electronicsMode=1`) and flip default `true` in Phase 3 once 2D PCB, Sketch-to-PCB, and manual routing are complete.
- **`ELEC-G3` (Unified Schema 18 model — guess):** Add optional `ProjectDocument.electronics` (Schema 17 → 18) holding unified `schematics`, `netlist`, `pcb2d`, and `pcb3d` structures linked by stable component and net UUIDs so forward/back annotation and 3D sync never drift.
- **`ELEC-G4` (Clean-room starter library — guess):** Author 60–100 offline parts from scratch under MIT (never copied from proprietary or vendor libraries), each bundling symbol, footprint, and parametric 3D primitive (0603/0805/1206 passives, axial/radial THT, 2.54 mm pin headers, JST-XH, 3.5/5.08 mm screw terminals, barrel jack, USB-C, tactile switch, SOT-23, TO-92, TO-220, AMS1117, LM78xx, DIP-8, SOIC-8, ESP32, Arduino Nano, Pi Pico, M2–M4 mounting holes, plus power/GND symbols).
- **`ELEC-G5` (Two built-in DRC presets — decided):** Provide `Fab Standard (JLCPCB / 2-Layer)` (`0.15 mm` / 6 mil trace & space, `0.30 mm` min drill, `0.15 mm` annular ring, `0.30 mm` edge clearance) and `Shop CNC Milled (Carvera Air / CNCEST 3040)` (`0.40 mm` / 16 mil trace & space, `0.80 mm` min drill, `>= 0.50 mm` annular ring, teardrop pads, 1–2 layer only, warnings for fine-pitch SMD `< 0.8 mm` and non-riveted vias).
- **`ELEC-G6` (IPC-2152 / IPC-2221 ampacity calculator — guess):** Embed conservative IPC-2152/2221 calculations (`I`, copper weight oz, ΔT °C → min width in mm/mil) directly in the net-class and routing bar with `12V / 24V / 48V` shop, stepper, and relay presets.
- **`ELEC-G7` (Mechanical-first Sketch-to-PCB & 3D sync — guess):** Link any 3DAnywhere mechanical sketch (enclosure interior, standoffs, mounting holes, connector cutouts) to drive the 2D PCB outline and locked mounting holes; run bidirectional 3D ↔ 2D sync and enclosure clearance/collision checks.
- **`ELEC-G8` (Manufacturing & CAM handoff — guess):** Package Gerber RS-274X + split PTH/NPTH Excellon `.drl` into one `.zip` via `fflate`, export CSV BOM and Pick-and-Place CPL, support optional 2-sided CNC flip alignment dowel holes, and hand copper geometry straight into `camPcbIsolation.ts` (`generatePcbIsolation25d`) plus drill and board cutout for Carvera Air and CNCEST 3040 profiles.
- **`ELEC-G9` (Crease-safe inner-screen ergonomics — decided):** On `752 × 835` inner screens, dock panels strictly clear of `fold x = 376` with `>= 44 px` touch targets; include touch/stylus pad snapping, explicit 45° lock, one-tap `Top / Bottom / Via` pill, and tap-to-highlight whole net.
- **`ELEC-G10` (Open question — Phase 9 SPICE WASM & estimates):** Offline SPICE (`eecircuit-engine` / ngspice WASM) runs inside a lazy Web Worker in Phase 9 **only after** its MIT license passes `npm run license-check` and the lazy asset stays within the initial-load (`768,000 B` gz) and precache (`3,000,000 B` gz) budgets. Signal-integrity (trace length, resistance, impedance) and thermal readouts are clearly labeled as offline estimates.
