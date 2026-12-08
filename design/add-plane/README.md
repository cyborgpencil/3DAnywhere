# design/add-plane

**Add plane** (4 desktop frames at 1280 × 720, drawn 2026-12-06; design approved under the project agent's self-approve rule). Frames live in `design/add-plane/mockups/`; source `mockups/add_plane_v2.py` (reuses `design/mockup-kit/desktop_kit.py` and `sketch_tools_kit.py`). PNGs are git-ignored; rebuild with:

```powershell
python design/add-plane/mockups/add_plane_v2.py
python design/mockup-kit/render_v2.py --size 1280x720 --scale 1 design/add-plane/mockups/plane-0*.html
```

Construction planes (`PlaneNode` with `source: PlaneSource`) let users create offset or angled reference planes from base planes (`XY`, `XZ`, `YZ`), existing construction planes, or planar solid faces, then sketch directly on them (`New sketch +`). Construction axes and points ("Construct beyond `K`") remain separate and will get their own design folder later. Rules and RESOLVED guesses (`AP1` to `AP7`): `design/DESIGN.md` §8 and §15.

## Frames

| Frame                             | Shows                                                                                                                                                                                                                                                       | Status        |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| `plane-01-offset-from-plane`      | Add plane card (panel v2 style): `Mode: Offset \| Angle`, `From` (`XY`, `XZ`, `YZ`, `Plane…`, `Selected face`), `Offset` distance (`20.00 mm`) with flip, `Name`; live faint turquoise sheet floating above `XY` with an offset arrow and `+20.00 mm` chip. | built (`C26`) |
| `plane-02-angled-from-edge`       | Angle mode: `From` planar face or plane, `Hinge` pick (`Extrude 1 · front edge`, sketch line, or base axis), `Angle` (`45.0°`) with flip; live tilted turquoise plane sheet and orange angle arc.                                                           | built (`C26`) |
| `plane-03-in-outliner-and-sketch` | `Plane 1` in the Outliner (`offset 20 mm from XY` badge, eye, lock) and the bottom `+` New sketch picker with `Selected plane or sketch: Plane 1` and live `Add plane…` (superseding the old "coming later" state in `sketch-16`).                          | built (`C26`) |
| `plane-04-follow-and-warning`     | Rebuild behaviour: `Plane 1` follows an upstream planar face change (`12 → 24 mm`); `Plane 2` whose source face vanished or became non-planar turns amber with `⚠ Fixed placement · face not found · not linked` (`offset-04` style).                       | built (`C26`) |

## Planned build outline

1. **Core & resolve:** Extend `PlaneSource` with `angle` (`referencePlaneId` or `face`, `hinge`, `angleDeg`), add `addPlaneCommand` / `updatePlaneCommand` with document validation and a schema version bump (`schemaVersion` + migration + golden per the schema-bump rule), and resolve angled planes in `features/sketch-on-face/src/resolve.ts`.
2. **UI & Outliner:** Lazy `features/add-plane` slide-out panel (`Offset | Angle`), Outliner `+` / New sketch `+` / Command search entry points, source badges and `⚠ Fixed placement` amber state in the Outliner and 3D canvas.
3. **E2E & matrix:** Add `added-plane` to the sketch matrix `PLACES` table, verify unit + e2e journeys, and update `sketch-16` / `solid-04` registry status to `built`.

## Resolved guesses (AP1 to AP7)

All RESOLVED 2026-12-06 by the project agent under the self-approve rule; also recorded in `design/DESIGN.md` §15:

- **AP1 (Scope):** Add plane ships first in `design/add-plane/`; construction axes and points ("Construct beyond `K`") stay separate in a later design folder.
- **AP2 (Document nodes):** Added planes are document `PlaneNode`s (like `XY`, `XZ`, `YZ`), not timeline feature rows; creation is one undo step.
- **AP3 (Angle mode):** `PlaneSource` adds `angle` referencing a plane or planar face, a hinge (solid edge, sketch line, or `X`/`Y`/`Z` base axis coplanar with the reference), and `angleDeg` with direction flip.
- **AP4 (Face rebuilds & warning):** Planes anchored to a planar face follow upstream rebuilds (plane-only face naming); if the face vanishes, is suppressed, or stops being planar, the plane keeps its last pose as an amber `⚠ Fixed placement · face not found · not linked` (`offset-04` style) and recovers if the face returns.
- **AP5 (Entry points):** New sketch `+` picker (`Add plane…`), Outliner `+` / header action, and Command search (`Add plane`); no rail button (rails stay clean).
- **AP6 (Move):** Existing `Move` (`G`) moves construction planes and keeps/updates their offset or pose cleanly.
- **AP7 (No export):** Construction planes are visual/sketching aids only and never export (SVG, STL, 3MF, STEP, G-code).
