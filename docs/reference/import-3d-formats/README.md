# Multi-Format 3D Import Reference (`Files › Import 3D…`)

Status: **Built** (no feature flag; extends `Files › Import 3D…`, `Settings › Import 3D…`, and `Open / Import…`).

## 1. Format Routing & Parser Reuse

| Format | Extensions | Target Body Type | Lazy Decoder / Engine | Units Behavior |
| --- | --- | --- | --- | --- |
| **STL** | `.stl` | Editable Mesh Body (`PolygonMesh`) | Lazy `stlParser.ts` -> `@3da/io` `parseStl` (ASCII + binary) | User-picked `Units` (`mm` default) scales coordinates into mm |
| **3MF** | `.3mf` | Editable Mesh Body (`PolygonMesh`) | Lazy `threeMfParser.ts` -> `@3da/io` `parseThreeMf` (multi-object + unzip safety) | Honors `<model unit>` by default; overrides when user changes `Units` |
| **OBJ** | `.obj` | Editable Mesh Body (`PolygonMesh`) | Lazy `objParser.ts` -> `@3da/io` `parseObjMesh` -> shared `@3da/core` `parseObjRaw` (reused by Scan mode) | User-picked `Units` (`mm` default); requires >= 1 triangle/quad/n-gon face |
| **PLY** | `.ply` | Editable Mesh Body (`PolygonMesh`) | Lazy `plyParser.ts` -> `@3da/io` `parsePlyMesh` -> shared `@3da/core` `parsePlyRaw` (ASCII, binary LE/BE + `element face`) | User-picked `Units` (`mm` default); guides point-cloud-only files to Scan mode |
| **glTF / GLB** | `.gltf`, `.glb` | Editable Mesh Body (`PolygonMesh`) | Lazy `gltfParser.ts` -> `@3da/io` `parseGltfMesh` (zero-dep GLB v2 + embedded data-URI `.gltf`, scene TRS, Y-up to Z-up) | User-picked `Units` (`mm` default); external unbundled `.bin` rejected cleanly |
| **STEP** | `.step`, `.stp` | OCCT B-Rep Solid (`ImportedBodyRecord`) | Lazy OCCT Worker `importStep` (`replicad` `importSTEP` + optional `unitScale`) | Native STEP unit honored by default; user unit override applies `.scale(...)` |
| **IGES** | `.iges`, `.igs` | OCCT B-Rep Solid (`ImportedBodyRecord`) | Lazy OCCT Worker `importIges` (`igesParser.ts`, `igesGeometry.ts`, `solidIges.ts` sewing + `ShapeFix_Solid`) | Native IGES Global unit flag (`1=in`, `2=mm`, `4=ft`, `6=m`, `10=cm`) honored by default; user override supported |

## 2. Performance & Bundle Constraints

- All 3D parsers live in dedicated lazy dynamic chunks (`import3d/parsers/*.ts`) and `fileTransferFeature` so the eager initial bundle pays zero parser overhead.
- Imported meshes with `<= 25,000` faces weld vertices (`1e-4 mm` tolerance) for immediate Mesh-mode face/edge editing; larger meshes (`> 25,000` faces, e.g., 200k-tri STLs) skip vertex welding and edge-segment building on the main thread (`meshToWorldSolid.ts`) and build BVH in the background worker cleanly under `< 16 ms` pick budget.
- Opening via `Files › Import 3D…` (or `Settings › Import 3D…`) automatically switches Sketch mode to Part view, ensures a 3D isometric angle if flat top-down, and frames the imported model with `applyFitAll`.

## 3. Open Questions / Guesses (Recorded in `design/DESIGN.md`)

- Unitless formats (`STL`, `OBJ`, `PLY`, `glTF/GLB`) default to `Millimeters (mm)` in the `Import 3D Model` dialog (`Units` selector supports `mm`, `cm`, `m`, `in`, `ft`).
- `glTF` / `GLB` converts standard Y-up coordinates `(x, y, z)` to 3DAnywhere CAD Z-up `(x, -z, y)`.
- IGES reader targets standard ASCII IGES 5.3 MSBO solids (`186/514/510/508/504/502`), trimmed parametric surfaces (`144/142`), and NURBS/analytic geometry (`128/190/108/192/194/120/122/110/100/102/106/126/124`); binary compressed IGES is out of scope.
