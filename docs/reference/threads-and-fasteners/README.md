# Threads and Fasteners Reference

Technical specification for 3DAnywhere's analytical helical thread engine and standard profile library (`@3da/kernel` `solidHelix`, `features/param-addon`).

## 1. OCCT Helical Sweep Engine (`solidHelix.ts`)

1. **Feature schema:** `SweepFeature` (`@3da/core`) accepts an optional `helix?: SweepHelixSpec` describing `pitchMm` (lead per full revolution), `heightMm`, `radiusMm`, `centerMm`, `axis`, `leftHand`, `starts` (`1..8`), and optional `trimRangeMm` (`{ minAxialMm, maxAxialMm, outerRadiusMm }`).
2. **Continuous profile & fixed binormal:** Each start generates a helical spine via OCCT `makeHelix(leadMm, sweepHeightMm, radiusMm, ...)` rotated to match `profile.planeXAxis` on any XY/XZ/YZ/custom axis frame, and sweeps a closed 2D radial-axial tooth polygon `(r, z)` using `BRepOffsetAPI_MakePipeShell` with `BRepBuilderAPI_RightCorner` transition mode and `SetMode(gp_Dir(axis))` (Fixed Binormal) to keep tooth flank orientation constant along the helix without Frenet torsion twist.
3. **Flush cylindrical end trims:** Before trimming, the helix and profile plane shift backward by an integer multiple of `leadMm` (`<= minAxialMm - 0.5 * leadMm`) and sweep `>= 1 * leadMm` past `maxAxialMm`, then intersect with `makeCylinder(outerRadiusMm, maxAxialMm - minAxialMm)` aligned to `axis`. Start and end faces become clean planar caps perpendicular to the fastener axis.
4. **Multi-start & booleans:** Multi-start threads (`starts = 2..8`) rotate copies of the first trimmed start around `(centerMm, axis)` by `360 * i / starts` deg and combine sequentially against the shank core (`join`) or nut bore (`cut`) using swap-fallback fuse/cut.
5. **Non-self-intersection guard:** `computeThreadToothProfile` clamps tooth axial root width strictly below `0.92 * pitchMm` and embeds roots `0.05..0.10 mm` into the shaft/bore boundary so booleans stay watertight with zero tangent seam failures.

## 2. Standard Thread Families (Gated under `paramThreadsPlus`)

| Family / Standard               | Flank Angle | Coverage                                                                 | Geometry Notes                                                                                     |
| ------------------------------- | ----------- | ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| **ISO Metric (ISO 68-1 / 261)** | 60 deg      | Legacy `M2..M12`; extended `M14..M200` (`M64`, `M100`, `M140×6`, `M200`) | `H = (sqrt(3)/2) * P`, minor `d1 = d - (5/4)*H`, coarse & fine series, proportional ISO heads/nuts |
| **Unified (ASME B1.1)**         | 60 deg      | Legacy `#2..1/2"`; extended `5/8"..2"` (`UNC` & `UNF`)                   | `P = 25.4 / TPI`, 60 deg flank, ASME B18.2.1 / B18.2.2 proportional heads & nuts                   |
| **ISO Trapezoidal (ISO 2904)**  | 30 deg      | `Tr8x1.5`, `Tr8x8` (4-start, `P=2, Lead=8`), `Tr10x2..Tr100x12`          | `H1 = 0.5 * P`, clearance `ac = 0.15 / 0.25 / 0.5 mm`, crest `0.366 * P`, `d3 = d - P - 2*ac`      |
| **ACME (ASME B1.5 2G)**         | 29 deg      | `1/4-16`, `3/8-12`, `1/2-10`, `5/8-8`, `3/4-6`, `1-5`, `1-1/2-4`, `2-4`  | `h = P / 2`, `d2 = d - h`, crest `F = 0.3707 * P`, 2G radial/flank allowance                       |
| **Custom Helical**              | `10..90°`   | Major Dia `2..250 mm`, Pitch `0.4..25 mm`, `1..8` starts, `RH / LH`      | Configurable crest & root flats (`0` = auto) with automatic axial width safety clamping            |

## 3. Shared Fit & Clearance Options (`threadFit.ts`)

| Fit Preset             | Radial Flank Gap / Side | Total Diametral Pitch Gap | Typical Use                                            |
| ---------------------- | ----------------------- | ------------------------- | ------------------------------------------------------ |
| **Tight**              | `0.10 mm`               | `0.20 mm`                 | Well-tuned printer, small threads, holds position      |
| **Snug**               | `0.15 mm`               | `0.30 mm`                 | Firm hand fit                                          |
| **Standard (default)** | `0.20 mm`               | `0.40 mm`                 | Typical PLA/PETG on a `0.4 mm` nozzle                  |
| **Loose**              | `0.30 mm`               | `0.60 mm`                 | Large parts (`> 60 mm` `~0.2%` error), PETG, fast spin |
| **Very loose**         | `0.40 mm`               | `0.80 mm`                 | Very large or rough prints, extra-high clearance       |
| **Custom**             | `0.00..1.00 mm`         | `0.00..2.00 mm`           | Direct radial clearance input                          |

- **50/50 split vs Mates with metal:** By default, radial flank clearance splits half onto the external thread (`-0.5 × gap`) and half onto the internal thread (`+0.5 × gap`). Toggling **`Mates with metal`** puts `100%` of the clearance onto the printed part (`±1.0 × gap`).
- **Crest truncation & root clearance:** Separate controls add **`0.10 mm`** default radial truncation on crests (with corresponding flank flat compensation) and **`0.10 mm`** default extra clearance at thread roots so mating crests never bottom out.
- **First-turn chamfer & > 60 mm hint:** **`First-turn chamfer`** (default ON) toggles bolt-tip and nut-entry lead-in chamfers cleanly. Threads above `60 mm` nominal major diameter with `< 0.30 mm` radial clearance show a non-blocking hint suggesting `Loose (0.30 mm/side)`.

## 4. Headless Rods, Matching Lead-Screw Nuts & Large-Size Proportions

- **Generate modes (`boltFields.ts`, `boltRodAndLeadNut.ts`):** Behind `paramThreadsPlus`, the Bolt configure panel adds `Threaded rod (no head)`, `Bolt without head`, `Bolt + Matching nut`, and `Threaded rod + Matching nut`. Headless rods emit along `Z = 0..lengthMm` with bottom & top lead-in chamfers (when enabled) and optional plain unthreaded end journals (`rodUnthreadedStartMm`, `rodUnthreadedEndMm`).
- **Automatic matching lead-screw nuts:** `Nut style` adds `Round lead-screw nut` (`leadscrew-round`) and `Flanged lead-screw nut (4-hole)` (`leadscrew-flange` with cylindrical barrel, circular flange, and 4 symmetrical mounting holes on a clearance bolt circle). Lead-screw nut height automatically scales `1.5×..2.0×` nominal major diameter (`1.75×` default).
- **ISO 4014 / 4032 large-size extrapolation (`M80..M200`, `Custom`):** Above `M64`, hex head width across flats (`AF = 1.5·d`), hex head height (`0.625·d`), and hex nut height (`0.8·d`) follow ISO proportions cleanly (e.g., `M140×6` gives `AF 210 mm`, corners `242.5 mm`, head height `87.5 mm`, nut height `112 mm`).

## 5. Threaded Hole on Any Body & External Thread on Cylindrical Boss (`paramThreadsPlus: false`)

- **Schema 13 additive fields (`holeTypes.ts`, `validateHoleFeature.ts`):** `HoleType` gains `'threaded'` (internal threaded hole on any picked planar face & point) and `'external-thread'` (external thread cut on any picked cylindrical boss face), carrying an optional `threadSpec?: HoleThreadSpec` (system, size, series, Fit & Clearance options, `entryMode: 'none' | 'chamfer' | 'countersink'`, resolved geometry, and optional `cylinderAxis?: HoleCylinderAxisSpec`).
- **Shared core thread math (`packages/core/src/threads/`):** `threadProfileData.ts`, `threadProfiles.ts`, and `threadFit.ts` live in `@3da/core` (re-exported by `features/param-addon`), keeping `features/hole` and `@3da/kernel` aligned to the exact same `ISO Metric M2–M200`, `SAE UNC/UNF`, `ISO Tr`, `ACME`, `Custom`, and `Fit` formulas (`Tight..Very loose/Custom`, `Mates with metal`, `Crest truncation`, `Root clearance`, `First-turn chamfer`, `> 60 mm` hint).
- **OCCT boolean & cylinder resolution (`solidHoleThread.ts`, `solidHoleExternalThread.ts`):** For `'threaded'` holes, OCCT cuts internal helical starts (`buildHelixSweepStarts`) along `frame.inward`, pilot bore cylinder (`minorDiaMm`), and optional entry lead-in `Chamfer` / `Countersink`. For `'external-thread'` bosses, `tryResolveOcctCylinder` (OCCT `BRepAdaptor_Surface` `GeomAbs_Cylinder`) and `estimateCylinderFromFaceGroup` (`cylinderFit.ts`) infer the boss axis, origin, radius, and length automatically; OCCT cuts 6-point exact-flank external helical grooves (`grooveOrigin` shifted `+0.5 * pitchMm`), turns oversized bosses down to `majorDiaMm`, and cuts the entry chamfer cleanly with rotated revolution seams so helical starts and mating nuts/bolts stay watertight with zero overlap.
- **Timeline editability & lazy bundle isolation:** `FeatureEditRegistry` & `rebuildSignature.ts` preserve all `HoleThreadSpec` fields on double-click timeline re-edit, `holeGhostMesh.ts` renders live cyan (`#2ec4c6`) thread preview rings/ghosts, and `threads[\\/]` barrel tree-shaking + `cylinderFit.ts` extraction keep initial-load JS within `512,000 B`.

## 6. Open Design Choices

- **Clearance split default:** Splits `50/50` between printed external and internal threads unless **`Mates with metal`** is enabled.
- **Crest truncation & root clearance defaults:** Default to `0.10 mm` each behind `paramThreadsPlus`, preserving legacy `nutClearanceMm` when the flag is OFF.
- **Custom diameter cap:** `Custom` major diameter is bounded at `[2, 250] mm` (lengths `3..300 mm`).
- **Rollout isolation:** Legacy `Metric M2..M12` and `SAE #2..1/2"` fasteners remain untouched by default (`paramThreadsPlus: false`). Enabling `paramThreadsPlus` unlocks the extended sizes, `Tr`, `ACME`, `Custom`, Fit & Clearance presets/controls, multi-start (`1..8`), left-hand (`LH`), real helical sweeps, and live helical cyan ghosts.
