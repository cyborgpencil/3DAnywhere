# Parametric T-Track & T-Track Inserts Reference

Status: **T-Track Profile Tool and T-Track Inserts Tool built** behind default-OFF feature flag `paramTTrack: false` (`?flag-paramTTrack=1` preview).

## 1. Standard Profiles & Measurements

- **Universal 3/4 × 3/8 in woodworking T-track (`19.05 × 9.5 mm`):**
  - Accepts `1/4 in` hex bolts and `1/4-20` / `5/16-18` T-bolts.
  - Maker examples (Rockler Universal T-Track, Taytools 112110): `4 in` (`101.6 mm`) on-center mounting holes (`2 in` / `3 in` from ends), `#6` flat-head countersunk wood screws (`82°` seat, `~7.6 mm` head / `~4.0 mm` bore).
  - Estimated internal pocket dimensions (`tTrackProfiles.ts`, confirm against physical track): inner slot width `14.0 mm`, top opening `8.5 mm`, bottom wall under lip `2.5 mm`, lip thickness `2.2 mm`.
- **Metric & miter T-track profiles (`tTrackProfiles.ts`, WoodFan compatibility baseline):**
  - `Slim 19 × 9.5 mm`: outer `19.0 × 9.5 mm`, slot `14.0 / 9.2 mm`, floor wall `2.2 mm`, lip `2.2 mm`.
  - `Standard 18.9 × 12.6 mm`: outer `18.9 × 12.6 mm`, slot `12.1 / 8.3 mm`, floor wall `3.0 mm`, lip `2.6 mm`.
  - `Miter 3/4 in (30.8 × 13.2 mm)`: outer `30.8 × 13.2 mm`, slot `23.8 / 19.2 mm`, floor wall `3.2 mm`, lip `2.5 mm`.

## 2. Implementation Architecture

- **Shared profile registry (`tTrackProfiles.ts`):** Exports `TTRACK_PROFILES`, `TTRACK_PROFILE_OPTIONS`, `resolveTTrackProfileDims()`, and `buildTTrackProfileFields()` so both `Parametric T-Track` and `Parametric T-Track Insert` share identical slot geometry.
- **T-Track Profile Generator (`tTrackDefinition.ts`, `tTrackPlan.ts`):**
  - Closed 12-vertex CCW T-track contour on `YZ` extruded `+X` (`length` `300 mm` default, `Z = 0` bottom bed).
  - Symmetric floor mounting holes (`HoleFeature`, `holeType: 'countersink'`) placed at `z = wallUnderLip` along `y = 0` (`25 mm` end offsets, `100 mm` spacing -> `4` holes at `25, 108.333, 191.667, 275 mm` on a `300 mm` track).
  - Negative `Groove cutter` mode emits a solid dado routing cutter block widened by `2 × cutterClearance` (`0.2 mm`/side) and heightened by `cutterOvercut` (`0.2 mm`) for cutting matching tabletop grooves.
- **T-Track Inserts Generator (`tTrackInsertDefinition.ts`, `tTrackInsertPlan.ts`, `tTrackInsertShapes.ts`):**
  - Reuses `buildTTrackProfileFields()` + `resolveTTrackProfileDims()` (`tTrackProfiles.ts`) and `resolveBoltSpec()` (`boltTables.ts` for `M6`, `M8`, `1/4-20`, `5/16-18`) with default `0.25 mm`/side slip clearance (`13.5 mm` head width & `8.0 mm` neck on Universal).
  - Supports 7 insert types behind `paramTTrack: false`: `T-Bolt Slider`, `Threaded Insert Plate` (`80 mm`, holes every `40 mm` / `20 mm` end offset per MakerWorld 965551), `Stop Block`, `Hold-Down Clamp`, `End Cap`, `Track Connector`, and `Miter Bar Slider`.
  - When a large fastener bore (`M8`, `5/16-18`) exceeds narrow track neck width, automatically emits a low-profile flat T-nut bar inside the wide lower pocket (and preserves full inverted-T + bottom hex pockets on wider profiles such as `Miter 3/4 in` or `M6` / `1/4-20` on Universal).
- **Real OCCT verification (`tTrackOcct.test.ts`, `tTrackInsertOcct.test.ts`):** Default `300 mm` Universal T-Track rebuilds in `425.1 ms` (`3,084` tris, `154,284 B` STL, `0` open edges); all 7 insert types + M8 flat/Miter variants rebuild cleanly (`19.9..311.7 ms`, `0` open edges, `layFlatForPrint` + binary STL + 3MF verified).

## 3. Open Questions (Recorded in `design/DESIGN.md`)

- Confirm `mm` vs inch UI display default for `Universal 3/4 × 3/8 in` (currently stored in `mm`, toggling live with right-rail `mm/in`).
- Measure a physical 3/4 in aluminum T-track to confirm guessed slot inner width (`14.0 mm`), top opening (`8.5 mm`), floor thickness (`2.5 mm`), and lip thickness (`2.2 mm`).
- Confirm printable slip clearance (`0.25 mm`/side default) and whether M8 / 5/16-18 on narrow Universal tracks should default to a flat T-nut head or a proud above-track collar.
