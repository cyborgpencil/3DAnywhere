# Parametric Bearings and Gears

Technical reference and print-in-place tolerances for parametric bearings (`generator: 'bearing'`, feature flag `paramBearingsGears: false`).

## Metric Deep-Groove Ball Bearing Size Presets (`623`..`6201` + `custom`)

Boundary dimensions (`d x D x B`) follow ISO/DIN single-row deep-groove standards. Ball counts (`Z`) and steel ball diameters (`Dw`) come from manufacturer catalogs (GMN, NMB, NSK, SKF, EZO, Lily Bearing). Pitch diameter `dm`, inner shoulder `d1`, outer shoulder `D1`, and `edgeChamfer` are verified from 608 datasheets and **estimated for print-in-place ball trapping** on the 9 non-608 sizes (`design/DESIGN.md` §15 open question).

| Series   | Bore `d`    | OD `D`       | Width `B`   | Balls `Z` | Ball `Dw`             | Pitch `dm` | Inner `d1` | Outer `D1` | Chamfer    | Source / Notes                                         |
| -------- | ----------- | ------------ | ----------- | --------- | --------------------- | ---------- | ---------- | ---------- | ---------- | ------------------------------------------------------ |
| `623`    | `3 mm`      | `10 mm`      | `4 mm`      | `7`       | `1.588 mm` (`1/16"`)  | `6.5 mm`   | `5.9 mm`   | `7.1 mm`   | `0.20 mm`  | ISO `d/D/B` + NSK/Lily `Z`/`Dw`; `dm`/`d1`/`D1` guess  |
| `624`    | `4 mm`      | `13 mm`      | `5 mm`      | `7`       | `2.381 mm` (`3/32"`)  | `8.5 mm`   | `7.2 mm`   | `9.8 mm`   | `0.20 mm`  | ISO `d/D/B` + Lily/EZO `Z`/`Dw`; `dm`/`d1`/`D1` guess  |
| `625`    | `5 mm`      | `16 mm`      | `5 mm`      | `7`       | `2.778 mm` (`7/64"`)  | `10.5 mm`  | `8.8 mm`   | `12.2 mm`  | `0.25 mm`  | ISO `d/D/B` + Lily `Z`/`Dw`; `dm`/`d1`/`D1` guess      |
| `626`    | `6 mm`      | `19 mm`      | `6 mm`      | `8`       | `3.175 mm` (`1/8"`)   | `12.5 mm`  | `10.4 mm`  | `14.6 mm`  | `0.30 mm`  | ISO `d/D/B` + GMN/NMB `Z`/`Dw`; `dm`/`d1`/`D1` guess   |
| `688`    | `8 mm`      | `16 mm`      | `5 mm`      | `10`      | `2.000 mm`            | `12.0 mm`  | `11.0 mm`  | `13.0 mm`  | `0.20 mm`  | ISO thin-section + Lily `Z`/`Dw`; `dm`/`d1`/`D1` guess |
| `608`    | `8 mm`      | `22 mm`      | `7 mm`      | `7`       | `3.969 mm` (`5/32"`)  | `14.7 mm`  | `11.8 mm`  | `17.6 mm`  | `0.30 mm`  | GMN, NMB, SDTFL verified                               |
| `6000`   | `10 mm`     | `26 mm`      | `8 mm`      | `7`       | `4.762 mm` (`3/16"`)  | `18.0 mm`  | `14.8 mm`  | `21.2 mm`  | `0.30 mm`  | NSK/SKF `6000` `Z`/`Dw`; `dm`/`d1`/`D1` guess          |
| `6001`   | `12 mm`     | `28 mm`      | `8 mm`      | `8`       | `4.762 mm` (`3/16"`)  | `20.0 mm`  | `16.8 mm`  | `23.2 mm`  | `0.30 mm`  | NSK/SKF `6001` `Z`/`Dw`; `dm`/`d1`/`D1` guess          |
| `6200`   | `10 mm`     | `30 mm`      | `9 mm`      | `8`       | `4.762 mm` (`3/16"`)  | `20.0 mm`  | `16.8 mm`  | `23.2 mm`  | `0.30 mm`  | NSK/SKF `6200` `Z`/`Dw`; `dm`/`d1`/`D1` guess          |
| `6201`   | `12 mm`     | `32 mm`      | `10 mm`     | `7`       | `5.953 mm` (`15/64"`) | `22.0 mm`  | `18.0 mm`  | `26.0 mm`  | `0.30 mm`  | NSK/SKF `6201` `Z`/`Dw`; `dm`/`d1`/`D1` guess          |
| `custom` | user `>= 2` | user `> d+4` | user `>= 3` | `3..24`   | user `>= 1.2`         | user       | user       | user       | `0.1..0.8` | Manual input or auto-selected on dimension edit        |

## 608 Skateboard Reference Details & Print-in-Place Guidelines

- **608 extra datasheet specs:** NMB shield seat diameters (`10.8 mm` inner, `19.1 mm` outer), abutment (`10.5 mm` shaft min, `19 mm` housing max), steel ratings (`Cr ~3.3..3.65 kN`, `C0r ~1.37 kN`, `~12 g`), `ZZ` shields / `2RS` seals.
- **Circular raceway groove:** Each ring carries a revolved circular-arc raceway with radius `~0.515..0.53 x ballDia` (`0.52 x ballDia` default).
- **Ball trapping across all 10 presets:** Every preset satisfies `2 * rBallEff > (D1 - d1) / 2 + 0.15 mm` across the entire `0.15..0.40 mm` Ease slider so balls cannot fall out horizontally or circumferentially overlap (`chord > ballDia + 0.3 mm`).
- **Miniature shield/cage clearance guard (`validateOptionalAccessories`):** On tight miniature sizes (`623` / tight `easeGap`), enabling `ZZ shields` or `Retainer cage` checks radial shoulder clearance (`>= 0.4 mm` net shield/cage ring width) and axial/inter-ball spacing before building.
- **Ease running gap & elephant-foot chamfers:** Defaults to `0.25 mm` per side (`Stiff 0.15 mm` to `Easy 0.40 mm`, MakerWorld 3380441 and Apexion practices) plus outer-rim debossed gap digits (`min(3.4, width * 0.48, rOuter * 0.36)` digit height).
- **Separate watertight bodies & OCCT pole handling:** Revolved on `YZ` around world `Z` (`innerRing`, `outerRing`) + `0.005 mm` non-singular polar core ball contour around construction `axisLine` (`0` open edges, `< 1e-3 mm^3` pairwise intersection).
- **Real-OCCT benchmark measurements (`bearingOcct.test.ts`):**
  - `608` PIP default (`9` bodies): `251.5 ms`, `29,764` tris, `1,488,284 B` STL; `engrave`: `594.1 ms` / `31,052` tris; `shields` (`11` bodies): `140.2 ms` / `31,780` tris; `cage` (`10` bodies): `195.5 ms` / `33,124` tris; `Replica ZZ + cage` (`12` bodies): `195.6 ms` / `36,204` tris.
  - All 9 additional standard presets + `custom` (`15x35x11`): `623` (`118.3 ms`, `9` bodies, `33,796` tris), `624` (`129.9 ms`, `9`, `31,780`), `625` (`111.8 ms`, `9`, `31,108`), `626` (`106.7 ms`, `10`, `34,848`), `688` (`122.9 ms`, `12`, `39,592`), `6000` (`114.7 ms`, `9`, `22,594`), `6001` (`119.2 ms`, `10`, `24,336`), `6200` (`103.3 ms`, `10`, `24,336`), `6201` (`95.4 ms`, `9`, `22,596`), `custom 15x35x11` (`125.1 ms`, `11`, `26,072`); `0` open edges and `< 1e-3 mm^3` overlap across every case, clean `Lay flat` STL & 3MF export.

## Sources

- GMN 608 / 626: https://www.gmn.de/en/ball-bearings/products/608/
- NMB 608 datasheet: https://nmbtc.com/wp-content/uploads/parts/spec-sheets/608.pdf
- NSK metric series (`6000`/`6001`/`6200`/`6201`): NSK Rolling Bearings catalog (`Z` and `Dw`)
- SDTFL 608 guide: https://www.sdtflbearing.com/blog/guide-608-bearing-dimensions/
- Lily Bearing / EZO miniature series (`623`..`688`): metric deep-groove `Z` / `Dw` specifications
- MakerWorld 3380441 (PIP 608 ease/chamfer practice): https://makerworld.com/en/models/3380441-print-in-place-roller-bearing-608-no-support
- Apexion FDM fit guide: https://apexionstudio.com/en/tolerances

## Open Questions (also tracked in `design/DESIGN.md` §15)

1. **Roller option later?** All Phase 1–2 sizes model deep-groove steel-size balls; cylindrical or V-roller style remains an open UI/geometry choice for a follow-up rather than shipping a no-op stub.
2. **Estimated shoulder/pitch/chamfer presets:** Non-`608` shoulder (`d1`/`D1`), pitch (`dm`), and edge chamfer values (`623`..`6201`) are print-in-place estimates pending per-brand datasheet comparison and physical test prints.
3. **Default Ease gap & miniature accessory clearance:** `0.25 mm/side` (range `0.15..0.40 mm`), `0.52 x ballDia` conformity, and `0.4 mm` minimum radial shield/cage wall clearance are guesses to confirm with physical test prints.

## Parametric Involute Spur Gears (ISO 53 Metric, `generator: 'gear'`)

Ships behind the same default-OFF `paramBearingsGears: false` flag (`?flag-paramBearingsGears=1`) using the shared involute contour helper (`gearInvolute.ts`).

### ISO 53 Involute Formulas & FDM Practice

- **Sizing modes:** Module + teeth (`m * z`) or pitch diameter + teeth (`m = d / z`).
- **Basic circles & tooth heights:** Pitch diameter `d = m * z`, addendum `ha = m * (1 + x)`, dedendum `hf = m * (1.25 - x)`, outside diameter `da = m * (z + 2 + 2x)` (`33.000 mm` for default `m = 1.5, z = 20, x = 0`), root diameter `df = m * (z - 2.5 + 2x)`, base diameter `db = d * cos(alpha)` (`20°` ISO standard or `14.5°` legacy).
- **Undercut warning threshold:** `z_min = ceil(2 / sin^2(alpha))` (`17` teeth at `20°`, `32` at `14.5°`) unless positive profile shift `x >= 1 - z * sin^2(alpha) / 2`.
- **Ease / backlash & elephant-foot chamfer:** Tight `0.05` to Loose `0.30 mm` (default `0.15 mm`) subtracted from pitch circular tooth thickness (`easeBacklash / 2` per flank), plus `0.3 mm` `45°` top/bottom perimeter bevel via 4-section ruled `loftStep` (`12` star-shaped contour vertices per tooth).
- **Bores, hub & web relief:** Supports `Round`, `NEMA 17 D-flat` (`5 mm` shaft, `0.5 mm` flat), `Keyway`, and `Hex` across-flats bores, optional cylindrical hub boss, and radial lightening holes.
- **Real-OCCT benchmarks (`gearOcct.test.ts`):**
  - Default `20T m1.5` NEMA 17 D-flat (`33.0 mm` OD, `8 mm` face, `0.3 mm` tooth chamfer): `1547.0..1588.8 ms` cold-first rebuild (`2,196` tris, `5,317.4 mm^3`, `109,884 B` STL, `0` open boundary edges, clean STL/3MF export).
  - `24T` pitch-driven (`36 mm` PD, `14.5°` PA): `1142.6..1370.7 ms` (`2,580` tris, `0` open edges).
  - `12T m2` shifted pinion (`x = +0.35`, `6 mm` hex bore, unchamfered): `409.4..446.0 ms` (`600` tris, `0` open edges).
  - `28T m1.5` keyway bore + hub + 4 lightening holes: `2997.7..3382.3 ms` (`4,708` tris, `0` open edges).
  - `20T` Helical (`mn = 1.5`, `beta = 20°`, `mt = 1.596 mm`, `OD = 34.925 mm`, `10 mm` face, RH & LH): `1668.1..1670.5 ms` (`38,484..38,616` tris, `0` open boundary edges).
  - `20T` Herringbone (`mn = 1.5`, `beta = 25°`, `mt = 1.655 mm`, `OD = 36.102 mm`, `12 mm` face): `1937.4 ms` (`47,396` tris, `9,831.2 mm^3`, `2,369,884 B` STL, `0` open boundary edges, clean STL/3MF export).

### Helical & Herringbone Gears (`gearType: 'helical' | 'herringbone'`)

- **ISO 53 transverse transformation:** Normal module `mn` drives transverse module `mt = mn / cos(beta)` (or `mt = pitchDia / z`, `mn = mt * cos(beta)` in Pitch Diameter mode), transverse pressure angle `alpha_t = atan(tan(alpha_n) / cos(beta))`, and undercut minimum teeth `ceil(2 * cos^3(beta) / sin^2(alpha_n))`.
- **Architecture decision (stacked rotated `loftStep` vs single-tooth `MakePipeShell` helix sweep):** Uses ONE continuous ruled `loftStep` across stacked `Z`-rotated `2D` involute contours (`computeGearTwistRad`, `2..6` twist steps on helical; `2..4` symmetric chevron steps per half meeting at `z = faceWidth / 2` on herringbone) rather than sweeping each tooth separately with `MakePipeShell` + boolean union (`20` fuses). This eliminates herringbone midplane seam booleans, keeps exact `12`-vertex-per-tooth index alignment, runs in `< 2 s` in OCCT, and renders directly in the existing `parametricGhostMesh` loft pipeline.

### Linear Rack & Mating-Pair Helper (`gearType: 'rack'`, `pairEnabled`)

- **Linear Rack (`gearRackPlan.ts`):** Uses ISO 53 basic rack pitch `p = pi * m`, addendum `m`, dedendum `1.25 * m`, pitch tooth thickness `p / 2 - ease`, `45°` `0.3 mm` tooth chamfer loft, two optional M3 (`3.4 mm`) end mounting holes through the backing rail, and an optional aligned spur pinion engaged along the pitch line (`yPitch = rackHeight - m`, center `y = yPitch + rp + x*m + ease`, phase `rot = -pi/2 + (nTeeth % 2 === 1 ? pi/z : 0)`). Real-OCCT `60 mm m1.5 Rack + 20T Pinion`: `1629.8 ms`, `2` solids, `3,384` tris, `0` open edges, `0.00e+0 mm^3` intersection.
- **Mating-Pair Helper (`gearPairPlan.ts`, `gearPairFields.ts`):** Places Gear 1 at `(0, 0)` and Gear 2 at exact center distance `a = mt * (z1 + z2) / 2 + easeBacklash` (`45.15 mm` for `20T:40T m1.5` at `0.15 mm` ease), displays gear ratio (`1:2.00`), computes tooth/valley engagement rotation `rot2 = z2 % 2 === 0 ? pi / z2 : 0`, mirrors `helixHand` (`RH + LH`) on Helical/Herringbone pairs, and optionally adds a shaft mounting plate (`z = -0.3 mm` clearance below gears) with bores spaced `centerDistMm` apart. Real-OCCT `20T:40T Spur Pair + Plate`: `4134.9 ms`, `3` solids, `7,460` tris, `373,084 B` STL, `0` open edges, `0.00e+0 mm^3` pairwise intersection; `20T:30T Helical 20° RH+LH Pair`: `4867.4 ms`, `2` solids, `78,432` tris, `0` open edges, `0.00e+0 mm^3` intersection.

### Gear Sources

- ISO 53 involute spur & herringbone reference: https://almighty.you/3d-gear-stl-generator
- Involute spur gear generator: https://depthue.com/studio/gear-generator/
- Gear generator (STL, SVG, DXF): https://www.3d-editor.com/tools/gear-generator
- Parametric spur gear STL reference: https://www.parametricstudio.ai/parts/spur-gear

### Gear Open Questions (Guesses Tracked in `design/DESIGN.md` §15)

4. **Default module, teeth & face width:** Guess `m = 1.5 mm`, `20` teeth (`33.0 mm` OD), `20°` pressure angle, `8 mm` face width (`10 mm` helical preset, `12 mm` herringbone preset).
5. **Default bore:** Guess `5 mm NEMA 17 D-flat` (`0.5 mm` flat) instead of keyway or round.
6. **Ease backlash split:** Subtracting full `easeBacklash` (`0.15 mm` default) per gear (`easeBacklash / cos(beta)` transversely) assumes user-chosen single-gear clearance.
7. **Helix angle & section step density:** Default `20°` (`5..45°` range, right-hand default) and rotated ruled-loft sampling (`~5°` twist per section) are guesses tuned for watertight FDM printability; internal/planetary gears stay deferred.
8. **Linear rack & mating-pair mounting plate guesses:** Rack defaults (`60 mm` length, `10 mm` height with `>= 1.5 mm` backing below `2.25*m`, `2` M3 end mounting holes) and optional mating-pair shaft plate (`4 mm` thick seated `max(0.3, easeBacklash)` below the gear bottom faces so bores align cleanly with zero boolean union) are guesses to tune with print tests.

## Parametric Cylindrical Worm & Wheel (`gearType: 'worm'`)

Ships behind the same default-OFF `paramBearingsGears: false` flag (`?flag-paramBearingsGears=1`) inside the Parametric Gear tool (`wormGearMath.ts`, `wormGearFields.ts`, `wormGearPlan.ts`).

### Worm & Wheel Formulas & Practice

- **Ratio & pitch diameters:** Ratio `i = z2 / z1` (`z1` worm starts `1..6`, `z2` wheel teeth `12..120`, or target ratio drive solving `z2 = round(ratio * z1)`). Worm pitch diameter `d1 = q * m` (`q` standard presets `8`, `10`, `12.5`, `16`, or solved from pitch diameter `d1`, lead angle `gamma`, or center-distance override `q = 2a / m - z2`); wheel pitch diameter `d2 = m * z2`; nominal center distance `a = m * (q + z2) / 2` (`30.00 mm` for default `m = 1.5, q = 10, z1 = 1, z2 = 30`). Supports Metric module (`mm`) and inch Diametral Pitch (`m = 25.4 / DP`), pressure angles `14.5°`, `20°`, and `25°`, and `Right` or `Left` helix hand (worm and wheel share the same hand).
- **Lead angle & self-locking advisory:** Lead `L = pi * m * z1`, lead angle `gamma = atan(z1 / q)` (`5.71°` default). Self-locking comparison `gamma <= atan(mu / cos(alpha_n))` for `PLA dry` (`mu = 0.25`), `PETG dry` (`mu = 0.20`), and `Greased` (`mu = 0.05`) always surfaces an explicit warning that worm gears are **not a dependable brake** under vibration or wear.
- **Zero-overlap meshing & Lay flat:** `Ease / backlash` (`0.05..0.40 mm`, default `0.20 mm`) trims wheel and worm tooth flanks (`0.5 * ease` each) and adds `+ease` to shaft center distance (`30.20 mm` default). Cylindrical worm (`+X`) uses an axial involute-rack section swept by `solidHelix` on a `23°`-offset core seam (`0` seam collisions across `1..6` starts) meshing orthogonally with a plain helical wheel (`+Z` ruled `loftStep`). Optional `Print-in-place frame` holds both shaft journals at `a + ease` with `>= ease` radial/axial clearance (`< 1e-3 mm^3` overlap). `Lay flat` (`layFlatGrouping.ts` center-containment + `layFlatLayout.ts` worm axis candidates) keeps separate wheels face down (`10.0 mm` Z) and worms axis-vertical (`24.0 mm` Z).
- **Real-OCCT benchmarks (`wormGearOcct.test.ts`):**
  - Default `30:1 m1.5` (`z1 = 1, z2 = 30, q = 10`, `0.20 mm` ease, `5 mm` D-flat bores): `7115.2 ms` (`2` solids, `9,894` tris, `494,784 B` STL, `0` open edges, `< 1e-3 mm^3` overlap, `Lay flat` wheel `10.0 mm` / worm `24.0 mm`).
  - Left-hand `2`-start (`24T`, keyway `6 mm` / hex `8 mm`, hubs): `11083.8 ms` (`2` solids, `9,438` tris, `0` open edges, `< 1e-3 mm^3` overlap).
  - Print-in-place frame (`30:1 m1.5`): `6329.4 ms` (`3` solids: wheel, worm, frame; `10,606` tris, `0` open edges, `< 1e-3 mm^3` pairwise overlap across all 3 bodies).

### Single-Enveloping (Throated) Wheel (`wormType: 'single-enveloping'`)

- **Concave throat formulas (`wormGearMath.ts`, `wormGearThroat.ts`):** Throat diameter `dt = d2 + 2m` (`48.00 mm` default), throat radius `rt = d1/2 - m` (`6.00 mm` default), wrap (face) angle `60..90°` (`75°` default), auto face width `w = 2m * sqrt(q + 1)` (`9.95 mm` for `m = 1.5, q = 10`, with manual override toggle), and flared rim outside diameter `OD = dt + min(m, 2 * flare)` (`49.50 mm` default, overridable alongside `dt` and `rt`).
- **Architectural choice (multi-section flared involute loft vs 60–120 step OCCT boolean subtraction):** Uses an even-section (`midSteps = 8`, hitting exact `dt` at `zMid`) flared involute helical `loftStep` across `rTipZ = min(OD/2, dt/2 + deltaTip)` and `rRootZ = rf2 + deltaRoot` instead of 60–120 repeated boolean cuts in WASM. Print-in-place stanchions (`emitPrintInPlaceFrame`) clear `wheelOuterRadiusMm + 1.2 mm`, and `Lay flat` keeps the throated wheel face down and worm axis vertical.
- **Real-OCCT benchmarks (`wormGearOcct.test.ts`):**
  - Default `30:1` single-enveloping (`75°` wrap, auto `9.95 mm` face): `8554.9 ms` (`2` solids, `12,734` tris, `midR = 24.00 mm`, `rimR = 24.75 mm`, `636,784 B` STL, `0` open edges, `< 1e-3 mm^3` overlap, clean `Lay flat` STL/3MF).
  - Left-hand `90°` wrap with custom `dt = 48.2, rt = 6.2, OD = 50.0`: `8414.5 ms` (`2` solids, `12,752` tris, `0` open edges, `< 1e-3 mm^3` overlap).
  - Print-in-place frame (`30:1` single-enveloping): `9326.5 ms` (`3` solids, `13,446` tris, `0` open edges, `< 1e-3 mm^3` pairwise overlap).

### Double-Enveloping (Globoid) Worm (`wormType: 'double-enveloping'`)

- **Globoid worm formulas (`wormGearGloboid.ts`, `wormGearMath.ts`):** Pairs a concave single-enveloping wheel with an hourglass worm wrapping `25..65°` (`48°` default) of the wheel pitch circle: auto worm length `L = 2 * r2 * sin(wrap / 2)` (`18.30 mm` for `30T m1.5`), wheel teeth in contact `z2 * wrap / 360` (`4.0` teeth), optional `Override worm throat dia` (nominal `q * m = 15.0 mm`), flared outer tip radius `cy - sqrt((cy - ra1)^2 - x^2)` (`9.24 mm` at waist flaring to `10.72 mm` at chamfered ends), and mandatory accurate axial & center-distance alignment warning.
- **Architectural choice (3-step analytical revolve + effective-arc helix + revolve cut vs 74-section twisted loft):** Uses 3 analytical OCCT features: (1) revolved hourglass root core (`revolveStep` `op='new'` on `23°` seam-offset plane), (2) enveloping helical thread (`helixSweepStep` `op='add'` with straight-flank 4-vertex trapezoid and effective arc pitch `pEff = p * sin(phiMax) / phiMax`), and (3) revolved outer tip envelope + end-chamfer cut (`revolveStep` `op='cut'`), avoiding the `2,445` open edges and `~120 s` WASM cost of a 74-section twisted `loftStep` as well as the `2` open edges of a 6-vertex tangent-knee trapezoid. Print-in-place frame (`wormGearFrame.ts`) clears `wormMaxTipRadiusMm + 1.2 mm` across the flared worm ends.
- **Real-OCCT benchmarks (`wormGearGloboidOcct.test.ts`):**
  - Default `30:1` globoid (`48°` wrap, `18.30 mm` auto length): `13184.8 ms` (`2` solids, `15,806` tris, `midR = 9.24 mm`, `endR = 10.72 mm`, `790,384 B` STL, `0` open edges, `< 1e-3 mm^3` overlap, clean `Lay flat` STL/3MF).
  - Left-hand `56°` wrap with custom worm throat dia (`16.0 mm`): `12394.3 ms` (`2` solids, `16,442` tris, `0` open edges, `< 1e-3 mm^3` overlap).
  - Print-in-place frame (`30:1` globoid): `11624.1 ms` (`3` solids, `16,518` tris, `0` open edges, `< 1e-3 mm^3` pairwise overlap).

### Worm Gear Sources

- RoyMech Worm Gears design tables: https://www.roymech.co.uk/Useful_Tables/Drive/Worm_Gears.html
- KHK Worm Gear formulas & self-locking guidance: https://khkgears.net/new/worm_gear.html
- Orinovate Worm Gear Design: https://design.orinovate.com/en/library/learn/worm-gear-design

### Worm Gear Open Questions (Tracked in `design/DESIGN.md` §15)

9. **Worm gear default set:** Guess `m = 1.5 mm`, `1` start, `30` teeth, `q = 10`, `20°` PA, right hand, `0.20 mm` ease, `24 mm` worm length, `10 mm` wheel face width (`75°` wrap & `2m*sqrt(q+1)` auto face width on single-enveloping; `48°` worm wrap & `2*r2*sin(wrap/2)` auto length on double-enveloping), `5 mm` NEMA 17 D-flat bores.
10. **Friction assumptions for self-locking check:** Guess `PLA 0.25`, `PETG 0.20`, `Greased 0.05`.
11. **Wheel & worm tooth form:** Phase 1 uses a plain helical wheel (`7.12 s` OCCT rebuild), Phase 2 adds a multi-section flared single-enveloping throated wheel (`8.55 s` OCCT rebuild), and Phase 3 adds the analytical 3-step double-enveloping globoid worm (`13.18 s` OCCT rebuild) — all three built behind `paramBearingsGears: false`.
