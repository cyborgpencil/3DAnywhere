# Parametric Bearings and Gears

Technical reference and print-in-place tolerances for parametric bearings (`generator: 'bearing'`, feature flag `paramBearingsGears: false`).

## Real 608 Deep-Groove Ball Bearing Geometry

| Item                                  | Value                                                                                          | Source          |
| ------------------------------------- | ---------------------------------------------------------------------------------------------- | --------------- |
| Bore `d` x OD `D` x width `B`         | `8 x 22 x 7 mm`                                                                                | GMN, NMB, SDTFL |
| Type                                  | Single-row deep-groove ball bearing (`6` = deep groove, `0` = light series, `8` = `8 mm` bore) | SDTFL           |
| Balls                                 | `7` balls, `3.969 mm` (`5/32 in`)                                                              | GMN, NMB, SDTFL |
| Pitch circle diameter `dm`            | `14.7 mm`                                                                                      | GMN             |
| Inner ring shoulder diameter `d1`     | `11.8 mm`                                                                                      | GMN             |
| Outer ring shoulder diameter `D1`     | `17.6 mm`                                                                                      | GMN             |
| NMB shield seat / reference diameters | Inner `10.8 mm`, outer `19.1 mm`                                                               | NMB             |
| Edge chamfer `r min`                  | `0.3 mm`                                                                                       | GMN, NMB        |
| Recommended shaft/housing abutment    | Shaft min `10.5 mm`, housing max `19 mm`                                                       | GMN             |
| Standard cage & shields               | Open, `608ZZ` (two shields), `608-2RS` (two seals); steel ribbon or polyamide (`T9H`) cage     | GMN, SDTFL      |
| Steel reference load & mass           | `Cr ~3.3..3.65 kN`, `C0r ~1.37 kN`, `~12 g`                                                    | NMB, SDTFL      |

### Raceway Conformity & Print-in-Place Guidelines

- **Circular raceway groove:** Each ring carries a revolved circular-arc raceway with radius `~0.515..0.53 x ballDia` (`0.52 x 3.969 = ~2.064 mm` default; general deep-groove practice rather than a published 608 datasheet field).
- **Ball trapping:** Radial opening between shoulders is `(17.6 - 11.8) / 2 = 2.90 mm`, while shrunk print-in-place ball diameter at maximum `0.40 mm` Ease gap is `3.169 mm > 2.90 mm`, so balls stay captured in the raceways across the entire `0.15..0.40 mm` slider range.
- **Ease running gap & elephant-foot chamfers:** Defaults to `0.25 mm` per side (slider range `Stiff 0.15 mm` to `Easy 0.40 mm`, matching FDM print-in-place practice such as MakerWorld 3380441 and Apexion tolerances). Bottom edges next to every gap carry a `0.3 mm` `45 deg` chamfer.
- **Separate watertight bodies & OCCT pole handling:** Revolved on the `YZ` plane around world `Z` (`innerRing`, `outerRing`) plus a `0.005 mm` non-singular radial pole core (`ct` chord at `rPitch + 0.005 mm` revolved around construction `axisLine` at `rPitch`) circular-patterned `7` times (`ballCount` bodies) and optional `ZZ shields` (`0.5 mm` PIP / `0.4 mm` replica thickness) + optional `cage finger retainer` (OFF by default). Real-OCCT verification (`bearingOcct.test.ts`):
  - Default `Print-in-Place` (`9` bodies): `240.6 ms`, `29,764` tris, `1,488,284 B` STL, `0` open edges, `< 1e-3 mm^3` pairwise body intersection.
  - `Engrave gap` outer rim (`9` bodies, `0.35 mm` debossed 7-segment digits): `631.3 ms`, `31,052` tris, `0` open edges.
  - `ZZ shields` (`11` bodies): `140.7 ms`, `31,780` tris, `0` open edges.
  - `Retainer cage` (`10` bodies): `202.7 ms`, `33,124` tris, `0` open edges.
  - `Replica` + shields + cage (`12` bodies): `236.8 ms`, `36,204` tris, `0` open edges.

## Sources

- GMN 608: https://www.gmn.de/en/ball-bearings/products/608/
- NMB 608 datasheet: https://nmbtc.com/wp-content/uploads/parts/spec-sheets/608.pdf
- SDTFL 608 guide: https://www.sdtflbearing.com/blog/guide-608-bearing-dimensions/
- MakerWorld 3380441 (PIP 608 ease/chamfer practice): https://makerworld.com/en/models/3380441-print-in-place-roller-bearing-608-no-support
- Apexion FDM fit guide: https://apexionstudio.com/en/tolerances

## Open Questions (also tracked in `design/DESIGN.md` §15)

1. **Roller option later?** Skateboard 608 bearings are ball bearings, so Phase 1 models 7 steel-size spheres (`3.969 mm`); confirm whether to add a cylindrical or V-roller style option later (guess: balls now, rollers as a later style choice).
2. **Default Ease gap:** `0.25 mm/side` (range `0.15..0.40 mm`), matching community 608 PIP tolerance tests.
3. **ZZ shields default:** OFF in `Print in place` mode (so trapped balls are inspectable and free-spinning on the plate) and ON in `Replica` mode (`0.5 mm` PIP / `0.4 mm` replica thickness).
4. **Groove conformity & outer-rim engraving depth:** `0.52 x ballDia` conformity and `0.35 mm` 7-segment outer rim cut depth are guesses to confirm with test prints.
