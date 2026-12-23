# Electronics Mode — Reference & Implementation Plan

Technical reference for **3DAnywhere Electronics Mode**: an offline-first ECAD workspace integrated directly with 3DAnywhere's mechanical CAD and CAM workflows, covering the feature set used in Autodesk Fusion Electronics across Phases 0–9.

Design folder & B&W mockups: [`design/electronics-mode/README.md`](../../../design/electronics-mode/README.md).

---

## 1. Scope & Autodesk Fusion Electronics Feature Matrix

| Area                        | Features Covered                                                                                                                                      | Target Phase |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| Mode shell & data model     | Lazy `electronics` mode in `MODE_REGISTRY` (dropdown-only, no `Alt+digit`), Schema 17 → 18 unified `ProjectDocument.electronics`, shared UUID netlist | Phase 1      |
| Curated offline library     | 60–100 clean-room MIT parts (symbol + footprint + parametric 3D primitive): passives, headers, connectors, discretes, MCUs, mounting holes, power/GND | Phase 1      |
| Schematic capture           | Grid (`mm`/`mil`/`in`), pan/zoom, place/move/rotate/mirror/copy/paste/delete, wires, auto junctions, net labels, power/GND, No-Connect (`X`), fields  | Phase 1      |
| Multi-sheet & ERC           | Multiple sheets, frames/title blocks, ranged buses, multi-gate parts, gate/pin swap, RefDes renumbering, attributes, variants, full ERC, netlist out  | Phase 2      |
| 2D PCB core & Sketch-to-PCB | Forward/back annotation, ratsnest, cross-probing, linked 3DAnywhere sketch outline & locked holes, manual 45°/90° routing, vias, silkscreen, net cls  | Phase 3      |
| Routing assists & pours     | Walk-Around, Push-and-Shove, Quick Route, `clipper2-ts` copper pours (thermal relief, hatched/solid, rank, cutouts), keepouts, teardrops, 4-layer     | Phase 4      |
| Design Rule Check (DRC)     | Clickable error list (clearance, trace width, drill/annular, unrouted airwires, silkscreen-on-pad, courtyard overlap) + 2 built-in presets            | Phase 4      |
| 3D PCB & ECAD-MCAD sync     | Populated FR-4 board in Three.js, procedural 3D primitives, bidirectional 3D ↔ 2D sync, enclosure collision check, STEP/STL via OCCT / `manifold-3d`  | Phase 5      |
| Manufacturing & CAM handoff | Gerber RS-274X + PTH/NPTH Excellon `.zip` (`fflate`), CSV BOM, CPL (Top/Bot), SVG/PDF drawings, Design Blocks, flip dowels, `Send to CAM` isolation   | Phase 6      |
| Advanced routing & panel    | Differential pairs, Meander/QuickTune length tuning, blind/buried/micro vias, via stitching/shielding, panelization, lazy-worker autorouter           | Phase 7      |
| Library editor & interop    | Symbol/footprint/3D/device editor, IPC package generator, local Library Manager, EAGLE/Fusion & KiCad import, hierarchical modules, STEP/GLB, ODB++   | Phase 8      |
| Offline SPICE & estimates   | Lazy-worker clean-room MNA SPICE (`spiceSim.worker.ts`), DC/AC/transient, diode, digital primitives, probes/waveforms, SI & thermal estimates         | Phase 9      |

---

## 2. Engineering & Workshop Constraints

These rules reflect practical shop-milled and fabbed PCB engineering inside 3DAnywhere:

### 2.1 Mechanical-First Sketch-to-PCB

- Unlike standalone ECAD tools where board shape is imported manually via DXF, 3DAnywhere lets a user select an existing mechanical sketch (enclosure interior, standoff bosses, mounting holes, connector cutouts) to drive the 2D PCB outline and locked mounting holes directly.
- Bidirectional 3D ↔ 2D sync keeps the board outline, locked connectors, and mounting holes aligned across ECAD and MCAD edits.

### 2.2 Built-In DRC Presets

Two built-in DRC presets are provided out of the box (and unit-tested per rule value and violation):

| Rule                         | `Fab Standard (JLCPCB / 2-Layer)` | `Shop CNC Milled (Carvera Air / CNCEST 3040)` |
| ---------------------------- | --------------------------------- | --------------------------------------------- |
| Min trace width              | `0.15 mm` (`6 mil`)               | `0.40 mm` (`16 mil`)                          |
| Min trace / pad clearance    | `0.15 mm` (`6 mil`)               | `0.40 mm` (`16 mil`)                          |
| Min drill diameter           | `0.30 mm`                         | `0.80 mm`                                     |
| Min annular ring             | `0.15 mm`                         | `>= 0.50 mm`                                  |
| Copper-to-board-edge clear   | `0.30 mm`                         | `>= 0.50 mm` (recommended)                    |
| Teardrop pads                | Optional                          | ON by default                                 |
| Layer count                  | 2-layer preset (4-layer capable)  | Single- or double-sided only                  |
| Fine-pitch SMD (`< 0.8 mm`)  | Allowed                           | Non-blocking warning                          |
| Non-riveted vias             | Plated through-hole (fabbed)      | Non-blocking warning (manual wire / rivet)    |
| 2-sided flip alignment holes | Not needed                        | Optional centerline dowel pins (Phase 6)      |

### 2.3 Embedded IPC-2152 / IPC-2221 Ampacity Calculator

Placed directly inside the net-class and routing bar so power-carrying traces are sized during layout:

- **Inputs:** Current `I` (A), copper weight (oz/ft², e.g., `0.5`, `1`, `2`), allowable temperature rise `ΔT` (°C, default `10 °C`), layer type (`External` / `Internal`).
- **Quick presets:** `12V`, `24V`, and `48V` shop, stepper, relay, and power-distribution boards (plus `Logic`).
- **Baseline conservative IPC-2221 equation (cross-sectional area in mil²):**
  - `A = (I / (k * ΔT^0.44))^(1 / 0.725)` where `k = 0.048` (external) or `k = 0.024` (internal).
  - `width_mils = A / (copper_oz * 1.378)` (`width_mm = width_mils * 0.0254`).
  - Example: `3.0 A`, `1 oz`, `10 °C`, external → `1.37 mm` (`53.8 mil`; `1.40 mm` rounded up to 0.05 mm step).
- **IPC-2152 note:** IPC-2152 derating/plane-proximity guidance is shown alongside the width result as an informative note; users can apply the computed minimum width directly to the active net class in one tap.

### 2.4 Shop CNC Isolation Milling Handoff (`camPcbIsolation.ts`)

- Phase 6 feeds PCB copper islands, pads, and traces directly into the existing [`app/packages/features/cam-mode/src/camPcbIsolation.ts`](../../../app/packages/features/cam-mode/src/camPcbIsolation.ts) (`generatePcbIsolation25d`), plus Excellon drill ops and board outline cutout, targeting **Carvera Air** and **CNCEST 3040** machine profiles.
- Supports optional **2-sided CNC flip alignment dowel holes** placed symmetrically on the board centerline for registering top and bottom copper cuts.

### 2.5 Clean-Room Starter Library (MIT)

- 60–100 offline starter parts authored from scratch for 3DAnywhere (never copied from proprietary or third-party vendor libraries).
- Every part bundles a **schematic symbol**, **2D PCB footprint**, and **simple parametric 3D primitive**:
  - Passives: `0603`, `0805`, `1206` resistors/capacitors/LEDs/diodes, axial resistors/diodes, radial electrolytic capacitors.
  - Connectors & electromechanical: `2.54 mm` pin headers (single/dual row), `JST-XH`, `3.5 mm` and `5.08 mm` screw terminals, DC barrel jack, `USB-C` receptacle, tactile push switch.
  - Discretes & regulators: `SOT-23`, `TO-92`, `TO-220`, `AMS1117` (`SOT-223`), `LM78xx`.
  - ICs & dev boards: `DIP-8`, `SOIC-8`, `ESP32` module/dev footprint, `Arduino Nano`, `Raspberry Pi Pico`.
  - Mechanical & schematic helpers: `M2`, `M2.5`, `M3`, `M4` mounting holes, `+5V`, `+3V3`, `VCC`, `GND`, and `No-Connect (X)` flags.

### 2.6 Foldable Inner-Screen Touch Ergonomics (`752 × 835`)

- Panels dock strictly clear of the hinge fold (`x = 376`), with every touch target `>= 44 px`.
- 2D PCB canvas provides touch- and stylus-friendly **pad snapping**, explicit **45° angle lock**, a prominent one-tap **`Top | Bottom | Via`** pill, and **tap-to-highlight whole net**.

---

## 3. Architecture, Schema 18 & Licensing

- **Package boundaries:** New feature code lives in `app/packages/features/electronics-mode/` (respecting `eslint-plugin-boundaries`: imports `@3da/core`, `@3da/compute`, `@3da/mesh`, `@3da/sketch`, `@3da/ui` only; never imports sibling features, `kernel`, `render`, or `input` directly). Composition wiring lives in `app/packages/app/src/electronics/` and `app/packages/app/src/modes/`.
- **Lazy loading & budgets:** Initial-load JS must stay under `768,000 B` gz and total precached JS under `3,000,000 B` gz. Heavy compute (DRC, copper pour boolean generation, Gerber/Excellon generation, autorouter, SPICE) runs off the main thread in Web Workers via `@3da/compute`.
- **Schema 17 → 18 (`ProjectDocument.electronics`):** Additive optional field storing `schematics` (sheets, symbols, wires, junctions, labels, buses, attributes), `netlist` (canonical net UUIDs + pin refs), `pcb2d` (outline, cutouts, layers, footprints, pads, traces, vias, pours, keepouts, net classes, DRC preset), and `pcb3d` (linked mechanical sketch ref, solder mask finish, enclosure body refs, clash cache). Requires migration `17 → 18`, golden fixture `schema-18.project.json`, and validator checks.
- **Reused dependencies (already licensed and pinned):** `clipper2-ts` (BSL-1.0, copper pours & isolation offsets), `fflate` (MIT, Gerber/Excellon `.zip`), `three` (MIT, 3D PCB viewport), `@3da/io` `writeBinaryStl` + OCCT `exportStep` (binary STL & STEP export of populated board).
- **Phase 9 dependency gate (`ELEC-G10` RESOLVED 2026-12-23):** `eecircuit-engine@1.9.0` (MIT) was evaluated directly on npm: `dist/eecircuit-engine.mjs` is `20,346,804 B` raw / `5,670,594 B` (5.67 MB) gzipped JS (base64-inlined ngspice WASM), exceeding both the `3,000,000 B` precached JS cap and the `12,000,000 B` total WASM gz cap. Phase 9 therefore ships a clean-room, zero-dependency, MIT MNA SPICE solver in lazy Compute Worker `spiceSim.worker.ts` behind a swappable job boundary (`spiceSimJob.ts`).

---

## 4. Phase 0 to Phase 9 Implementation Plan

| Phase | Title                                    | Key Deliverables                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Flag / Gate                                                             |
| ----- | ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| **0** | B&W Mockups, Design Spec & Reference     | 22 B&W sketch frames (`01..22`, `desktop` + `inner`), `design/electronics-mode/README.md`, `design/README.md`, `design/DESIGN.md`, `docs/reference/electronics-mode/README.md`, Notion Reference page                                                                                                                                                                                                                                                                                                                                                                                                                   | Docs-only; no approval wait                                             |
| **1** | Mode Shell & Schematic Core              | **Built (2026-12-22):** `electronics` in `MODE_IDS`/`MODE_REGISTRY` (dropdown-only, no `Alt+digit`), Schema 17 → 18 + migration/golden/validator, unified JSON model, 78 clean-room starter parts (76 in Ph 1 + 2 multi-gate in Ph 2), 2D schematic                                                                                                                                                                                                                                                                                                                                                                     | `electronicsMode: true` (since Phase 3)                                 |
| **2** | Schematic Depth & ERC                    | **Built (2026-12-22):** B&W frames `07..08`, multi-sheet schematics, sheet manager, frames/title blocks, ranged buses, multi-gate parts (LM358, 74HC00), gate/pin swap, RefDes auto-renumbering, attributes/sets, variants/DNP, replace/repackage, 6-rule clickable ERC panel, netlist/CSV export                                                                                                                                                                                                                                                                                                                       | `electronicsMode: true` (since Phase 3)                                 |
| **3** | 2D PCB Core, Sketch-to-PCB & Fold UX     | **Built (2026-12-22):** B&W frames `09..10`, additive Schema 18 `cutouts`/`mountingHoles`/`silkscreenVisible`/`copperWeightOz`, forward/back annotation + shared undo, live MST ratsnest, cross-probing, linked Sketch-to-PCB outline & locked M3 holes, manual 45°/90° routing, vias, rip-up, net classes, IPC-2152/2221 calc (`12V/24V/48V`), inner-screen `Top \| Bottom \| Via` pill                                                                                                                                                                                                                                | `electronicsMode: true` (default ON, `?flag-electronicsMode=0` opt-out) |
| **4** | Routing Assists, Copper Pours & DRC      | **Built (2026-12-23):** B&W frames `11..12`, additive Schema 18 `pours`/`keepouts`/`teardropsEnabled`, Walk-Around/Push-and-Shove/Quick Route, `clipper2-ts` copper pours (thermal relief, hatched/solid, isolate, orphans, rank, cutouts), keepouts, teardrops, 4-layer stackup, `Fab Standard` & `Shop CNC Milled` clickable DRC                                                                                                                                                                                                                                                                                      | `electronicsMode: true`                                                 |
| **5** | 3D PCB & ECAD-MCAD Enclosure Sync        | **Built (2026-12-23):** B&W frames `13..14`, additive Schema 18 `boardOffsetZMm`/`minClearanceMm`/`showCopper`/`showSilkscreen`/`showComponents`/`showInPartMode`, Three.js `pcb3dLayer.ts` (X-ray enclosure view, mask swatches, copper, silkscreen, 3D primitives), bidirectional Push 2D→3D / Pull 3D→2D sync, AABB-vs-triangle clearance/collision check with live camera-projected clash badges, binary STL & OCCT STEP export                                                                                                                                                                                     | `electronicsMode: true`                                                 |
| **6** | Manufacturing, Gerber/Excellon & CAM     | **Built (2026-12-23):** B&W frames `15..16`, additive Schema 18 `flipDowels`/`designBlocks`, CAM Processor (Gerber RS-274X `.gtl`/`.gbl`/`.gts`/`.gbs`/`.gto`/`.gbo`/`.gm1` + 4-layer `.g2l`/`.g3l` + split PTH/NPTH Excellon `.drl` `.zip` via `fflate`), variant-aware BOM CSV, Top/Bot CPL CSV, standalone SVG + 3-page `%PDF-1.4` drawings, starter/custom Design Blocks, optional 2-sided CNC flip alignment dowels (`FD1`/`FD2`), and direct `Send to CAM` (`generatePcbIsolation25d`) for Carvera Air & CNCEST 3040 profiles                                                                                     | `electronicsMode: true`                                                 |
| **7** | Advanced Routing & Autorouter            | **Built (2026-12-23):** B&W frames `17..18`, additive Schema 18 `viaKind`/`startLayer`/`endLayer`/`diffPairs`/`panelization`, coupled differential pairs with skew metrics, Meander & QuickTune length tuning, blind/buried/micro vias (4-layer guards), via stitching & shielding fences, panelization (`V-Score`/`Mouse-Bites` + 3 fiducials), and built-in multi-layer grid A* autorouter running in lazy worker `pcbAutorouter.worker.ts`                                                                                                                                                                           | `electronicsMode: true`                                                 |
| **8** | Library Editor, IPC Gen & Format Interop | **Built (2026-12-23):** B&W frames `19..20`, additive Schema 18 `customLibrary`/`ports`/`modules`/`customModel3d`, custom symbol/footprint/3D/device editor (`Lib` workspace) with pin-to-pad map & package variants, IPC-7351B/C generator (`CHIP`/`SOIC`/`QFP`/`QFN`/`DIP`/`BGA`, L/N/M), local Library Manager (search, update project, export/import `.3dalib.json`), EAGLE/Fusion (`.sch`/`.brd`) & KiCad (`.kicad_sym`/`.kicad_mod`/`.kicad_pcb`) importers, hierarchical modules & ports linked in `netlistSync.ts`, per-footprint STEP/GLB 3D model import via `footprintMeshRegistry`, and ODB++ v8 ZIP export | `electronicsMode: true`                                                 |
| **9** | Offline SPICE & SI/Thermal Estimates     | **Built (2026-12-23):** B&W frames `21..22`, additive Schema 18 `simulation`, clean-room zero-dep MIT MNA SPICE in lazy worker `spiceSim.worker.ts` (DC OP/sweep, AC Bode, transient, damped Newton-Raphson Shockley diode, digital logic primitives), starter presets & schematic netlist export, pan/zoom SVG waveform viewer with DC OP footer node pills, and `OFFLINE ESTIMATE` SI & θJA thermal readouts                                                                                                                                                                                                          | `electronicsMode: true`                                                 |

---

## 5. Testing & Verification Standards

Every implementation phase (Phases 1–9) ships with:

- **Vitest unit tests** covering core schema/migrations, netlist sync, DRC preset rules & violations, IPC calculator math, Gerber/Excellon ZIP parsing (Phase 6), and import/export codecs.
- **Playwright journeys** on both `desktop-mouse` (`1280 × 720`) and `inner-screen-touch` (`752 × 835`), including viewport overlay coordinate assertions after pan, zoom, and Top-locked Ortho moves wherever viewport overlays are drawn.
- **Sibling-call-site grep audit** for every bug fix so duplicate entry points stay aligned.
- **Offline reload & cross-origin isolation** check (`crossOriginIsolated === true`), keeping initial-load and precached JS within budget.

---

## 6. Recorded Guesses & Open Questions (`ELEC-G1`..`ELEC-G10`)

See [`design/electronics-mode/README.md`](../../../design/electronics-mode/README.md) for the authoritative live list (`ELEC-G1`..`ELEC-G10`). Key resolved technical item:

- **`ELEC-G10` (RESOLVED 2026-12-23 — Phase 9 SPICE engine):** `eecircuit-engine@1.9.0` (MIT) exceeds budget (`20,346,804 B` raw / `5,670,594 B` gz JS); Phase 9 uses a clean-room zero-dep MIT MNA SPICE solver inside lazy Compute Worker `spiceSim.worker.ts` behind a swappable job boundary, with clearly labeled `OFFLINE ESTIMATE` SI & θJA thermal readouts.
