# Rugged Jar & Grip Pattern Infrastructure Reference

Status: **Phase 1A, Phase 1B & Phase 2 built** behind default-OFF feature flag `paramRuggedJar: false` (`?flag-paramRuggedJar=1` preview). Covers shared cylindrical unrolled grip-pattern infrastructure (`gripPatternTypes.ts`, `gripPatternTiles.ts`, `gripPatternFields.ts`, `gripPatternPlan.ts`), `Grip Pattern Cylinder` test generator (`gripCylinderDefinition.ts`, `gripCylinderPlan.ts`), `Rugged Jar` body/lid/gasket generator (`ruggedJarDims.ts`, `ruggedJarDefinition.ts`, `ruggedJarPlan.ts`), and Phase 2 registry-only `'heart'` (`Raised hearts`) switch + live 2D `GripTilePreview`.

## 1. Source Models & Estimates

- Primary reference: Short Rugged Threaded Container Set (BATTCAVE, `makerworld.com/models/946038`):
  - Sizes (outer diameter × closed height, ~0.70 height ratio): Small `56 × 39.25 mm`, Medium `75 × 52.6 mm`, Large `90 × 63.7 mm`.
  - Print profile baseline: `0.16 mm` layers, 6 walls, 20% infill (TPU gasket at 4 walls).
  - Knurl profile (estimated from model photos): raised diamond pyramidal crests, ~`2.0 mm` pitch (~`88–90` diamonds around `56 mm` OD, ~`140` around `90 mm` OD, ~`12–16` rows on small), `~0.4–0.6 mm` depth (`0.5 mm` default), crossing ridges angled `~30°–40°` (`35°` default) with flat-topped crests for crisp FDM printing.
- Secondary reference: Threaded Jar with Knurled Diamond Texture (3Dkastle, `makerworld.com/en/models/3418237-threaded-jar-with-knurled-diamond-texture`): full body diamond knurl, smooth lid top, support-free printing.

## 2. Architecture: Unrolled 2D Tile Registry

- Coordinates unroll a cylinder band `[activeStartZ, activeEndZ]` into normalized tile cell space `uCell, vCell ∈ [-0.5, 0.5]²` along circumference `(R·θ)` and axial height `(z)`.
- Tile registry (`gripPatternTiles.ts`, `registerGripTile`) stores closed 2D `ParametricContourBuildSpec` contours (lines + 3-point arcs), row stagger (`0.5` half-pitch stagger vs `0`), bevel plateau width, helix mode, and ring/slice sampling density.
- Exact 2D polygon signed-distance evaluation (`evaluateTileRelief`) maps any registered 2D tile contour (including concave contours in future phases) directly into cylindrical radii without writing new geometry builders.
- Built-in tiles (`gripPatternTiles.ts`): `diamond` (default), `heart` (`Raised hearts`, Phase 2 pure-data contour), `ridges`, `dots`, and `none`.
- Shared field builder (`buildGripPatternFields` in `gripPatternFields.ts`): `gripPattern` (`Grip design` selector), `gripRelief` (`raised` / `cut`), `gripSpacingMode` (`pitch` / `count`), `gripPitchAround`, `gripCountAround`, `gripPitchAlong`, `gripRows`, `gripDepth`, `gripHelixDeg` (`-60°..+60°` slider), `gripBandStart`, `gripBandHeight`, `gripMarginBottom`, and `gripMarginTop`.

## 3. OCCT Performance Spike & Chosen Geometry Strategy

Measured directly against real `replicad-opencascadejs` 1.2.1 on Small (`56 × 39.25 mm`, `88` around) and Large (`90 × 63.7 mm`, `141` around) cylinders at `2.0 mm` pitch / `0.5 mm` depth / `35°` helix:

| Strategy                                                                                                           | Cylinder                                | Build Time                                 | Tessellation Time     | Triangles       | Binary STL          | Open Edges         | Notes                                                              |
| ------------------------------------------------------------------------------------------------------------------ | --------------------------------------- | ------------------------------------------ | --------------------- | --------------- | ------------------- | ------------------ | ------------------------------------------------------------------ |
| **(a)** Single tile + circular/linear `fuse`                                                                       | 56 mm (est from 12-fuse @ 58.9 ms/fuse) | ~83.0 s (90 mm ~232.6 s)                   | —                     | —               | —                   | —                  | Too slow for interactive parametric edits                          |
| **(b1)** Stacked offset ring profiles via `replicad` ruled `loftWith` + O(N) `fastTopoCounts` / O(E) `edgeTagging` | **56 mm** (35 rings × 176 pts)          | **1,906.7 ms** (full `runRebuild < 4.5 s`) | 772.1 ms              | 29,916          | 1,461 KB            | **0 (watertight)** | **CHOSEN**: zero booleans, single watertight solid                 |
| **(b2)** Stacked ring profiles via direct `MakeLine` + `BRepOffsetAPI_ThruSections`                                | 56 mm / 90 mm (59 rings × 282 pts)      | 2,168.7 ms / 6,161.8 ms                    | 854.6 ms / 2,001.4 ms | 29,916 / 82,622 | 1,461 KB / 4,034 KB | **0 (watertight)** | Slightly slower wire setup than `draw` + `loftWith`                |
| **(c)** Procedural JS relief mesh (display-only preview)                                                           | 56 mm / 90 mm                           | **1.63 ms** / **2.01 ms**                  | 0 ms (direct)         | 12,320 / 33,276 | 602 KB / 1,625 KB   | 0                  | Powers instant `< 5 ms` live cyan ghost (`parametricGhostMesh.ts`) |

- **Kernel O(N²) bottleneck eliminated:** Calling `replicad`'s `shape.faces` / `shape.edges` (`iterTopo`) on a `5,986`-face / `12,144`-edge knurled loft previously spent `~118 s` inside deduplication and `computeTangentChains`. Replacing high-N counting/cap-tagging with O(N) hash-bucketed `ReplicadShapeHasher` (`fastTopoCounts.ts`) and spatial-hashed O(E) `computeTangentChains` (`edgeTagging.ts`) — plus routing `inspectShapeFaces` and `inspectShapeEdges` (`solidFaceTags.ts`, `solidFaceAttach.ts`) through the O(N) high-facet guards during booleans (`cut`/`fuse`) — cut full `runRebuild` on the 56 mm diamond cylinder under `4.5 s` and enabled 3-body knurled Rugged Jar rebuilds.

## 4. Phase 1B: Rugged Jar Body, Threaded Lid & TPU Gasket

- **Radial & axial stackup (`ruggedJarDims.ts`, `ruggedJarPlan.ts`):**
  - Sizes & presets: Small `56 × 39.25 mm` (default), Medium `75 × 52.6 mm`, Large `90 × 63.7 mm`, `Small Tall Lid` (`56 × 48 mm`, `lidHeight = 20 mm` fitting all `4` turns at `3.5 mm` pitch), and `Smooth Jar (No Knurl)`.
  - Mateable smooth trapezoidal single-start threads (`threadPitch: 3.5 mm`, `threadTurns: 4`, `threadClearance: 0.3 mm`): `lidThreadMajorD = shellSolidOuterD - 2·wall`, `lidThreadMinorD = lidThreadMajorD - 2·threadDepth`, `jarThreadMajorD = lidThreadMajorD - 2·clearance`, `jarThreadMinorD = jarThreadMajorD - 2·threadDepth`, `jarInnerD = jarThreadMinorD - 2·wall`. When shallow `lidHeight` (e.g. `10 mm`) cannot fit all requested turns at full pitch, turns clamp smoothly to the available neck height with a non-blocking form warning while keeping male and female threads matched.
  - Annular lid ceiling gasket groove (`gasketGrooveWidth: 2.4 mm`, `gasketGrooveDepth: 1.6 mm`, centered over the jar rim wall) and optional separate press-in TPU gasket ring body (`includeGasket: true`, `0.1 mm` radial groove fit clearance, `+0.4 mm` proud press-in height).
  - Dual layout modes: `'plate'` (default: upright knurled Jar at `(0, 0)`, upside-down knurled Lid at `(outerDiameter + 10, 0)` with open threaded mouth & gasket groove facing `+Z`, and TPU Gasket ring at `(outerDiameter * 2 + 12, 0)` for support-free slicing) and `'assembled'` (lid and gasket seated on jar).
- **Boolean consolidation & sampling performance:** Coaxial circular features collapse into one unified `Jar Threaded Neck & Rim` (`add`), one `Jar Cavity & Floor Dome` (`cut`), and one `Lid Cavity, Threads & Groove` (`cut`) loft (reducing OCCT booleans on knurled solids from `9` down to `4`), with jar/lid knurl resolution bounded at `maxRingPoints: 144`, `maxAxialSlices: 32`. Full 3-body Small `56 × 39.25 mm` diamond-knurled jar + lid + gasket rebuilds in `23.8 s` locally (under parallel Vitest load; `0.8 s` smooth) with **`0` open boundary edges** across all three solids and clean STL/3MF export.

## 5. Phase 2: Raised Hearts Switch & Live Tile Preview

- **Registry-only `'heart'` tile (`gripPatternTiles.ts`, zero geometry builder edits):** `HEART_CONTOUR` defines a closed point-up contour inside `[-0.5, 0.5]²` (top apex `(0, 0.43)`, flanks `(±0.42, -0.07)`, lower-lobe 3-point arcs through `(±0.21, -0.39)` to concave cleft `(0, -0.22)`), registered directly via `registerGripTile` (`rowStagger: 0.5`, `bevelFraction: 0.22`, `helixMode: 'twist'`, `samplesPerTile: 2`, `slicesPerRow: 2`, `valleyBias: 0.12`). Both default `35°` helix switches and `0°` (`Raised Hearts` preset) emit watertight `0`-open-edge 3-body solids through the untouched `gripPatternPlan.ts` loft builder (`17.1 s` real-OCCT rebuild, `25,956` triangles, `1,297,884 B` binary STL across Jar + Lid + Gasket).
- **`Grip design` selector & `GripTilePreview.tsx`:** `gripPatternFields.ts` labels `gripPattern` as `'Grip design'` (`diamond`, `heart`, `ridges`, `dots`, `none`), `ruggedJarDefinition.ts` adds the `'raised-hearts'` preset (`56 × 39.25 mm`, `gripHelixDeg: 0`), and `GripTilePreview.tsx` renders a live Y-inverted `3 × 2` staggered SVG preview directly from `getGripTileSpec()` inside `ParamAddonForm.tsx`.

## 6. Open Questions (Recorded in `design/DESIGN.md`)

- Exact source knurl pitch, depth, and helix angle (`2.0 mm`, `0.5 mm`, `35°`) are photo estimates — confirm against a physical test print.
- Thread profile for the Rugged Jar neck/lid (`3.5 mm` pitch, `4` turns, `0.3 mm` clearance, beveled neck rim, shallow floor dome/dish) is a smooth single-start trapezoid guess; when `lidHeight = 10 mm`, turns clamp to fit `availThreadH` unless `Small Tall Lid` (`20 mm`) is selected.
- Heart tile layout (`heart` point-up contour, half-pitch offset rows at `2.0 mm` pitch, `samplesPerTile: 2`, `slicesPerRow: 2`, `valleyBias: 0.12`, `GripTilePreview` card layout) is a Phase 2 design choice to confirm in physical test prints.
