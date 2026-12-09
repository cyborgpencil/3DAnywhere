# design\solid-tools

**Solid tools** (19 frames; the owner approved the build on 2026-12-04): the Part rail and tool set, solid Boolean, mesh Boolean, sketch on a face or object, split body & reopened split edit, fillet / chamfer, shell, linear pattern, hole and revolve. Frames: `solid-tools\mockups\` (desktop 1280 × 720). Source: `solid_tools_v2.py` (with `mesh_kit.py`, the Mesh Mode frame helpers, so the mesh look matches; rails redrawn 2026-12-05 to the built flat rail under the Mode drop-down). PNGs are git-ignored; rebuild them with `python solid_tools_v2.py` (it writes the HTML and renders the PNGs with headless Chrome).

These frames are the **approved design**: the guesses Q1 to Q32 in `DESIGN.md` §15 (single source) are RESOLVED (the owner kept the Q1 to Q27 defaults on 2026-12-04; Q28 to Q32 resolved at defaults). The topological naming strategy for sketch on face is `ARCHITECTURE.md` §18 item 28.

## Frames

| Frame | Shows |
| --- | --- |
| `solid-01-part-rail` | The flat Part rail under the Mode drop-down (Extrude `E`, Revolve, Fillet `Shift+F`, Chamfer `Shift+C`, Hole, Boolean `B`, Split `X`, Pattern live; Shell disabled) and a table of each tool's status and key (matches `PART_FEATURE_MANIFESTS` order). |
| `solid-02-boolean-in-progress` | Solid Boolean card (Operation Union / Subtract / Intersect, Target body, Tool bodies, Keep tools, result line); the whole result previewed as one translucent turquoise ghost over the two unchanged bodies; Enter / OK applies and returns to Select, Esc discards, double-click re-edits; Intersect with nothing in common shows "No shared volume". |
| `solid-03-mesh-boolean-in-progress` | Mesh Boolean in Mesh Mode: the same card, a watertight check line per mesh, all-triangle result. |
| `solid-04-sketch-on-face-pick` | New sketch picker with "Selected face" turned on by one planar face; right-click "New sketch on face"; key `S`. |
| `solid-05-sketch-on-face-active` | A sketch open on a face: tinted plane sheet with dot grid, dashed source-face outline, plane strip with Look at plane and Change… |
| `solid-06-split-body` | Split body card (Body, Splitting tool Plane / Face / Body, Offset, Keep Both / A / B or Outside / Inside); both pieces preview together as one turquoise ghost over the unchanged body; Enter / OK applies, Esc discards, double-click re-edits Tool and Offset. |
| `solid-07-fillet-panel` | Fillet card (Radius 3.00 mm, Type Constant / Variable later, Tangent chain); picked edges; the whole filleted body previews translucent turquoise over the unchanged original, with bands marking the rounds (panel v2). |
| `solid-08-linear-pattern` | **Built (2026-12-06):** Linear pattern card (Objects body picker, Direction `X \| Y \| Z` or picked straight 3D edge + `⇅` Flip, Count `2..200`, Spacing / Total, Join / New bodies, Copies & Span summary + compound-body warning); whole-result turquoise preview, Enter / OK applies `Pattern N`, Esc discards, double-click re-edits. |
| `solid-09-hole-panel` | Hole card (Type Simple / Counterbore / Countersink, Diameter, Depth Through all / Distance, Points); holes placed by clicking a planar face, white dashed hover preview with live X / Y; the whole holed body previews translucent turquoise over the unchanged original (panel v2). |
| `solid-10-revolve-panel` | Revolve card (Profile, Axis line or X / Y / Z base axis chips, Angle 360.00° Full / One side / Two sides, Operation New body / Join / Cut); closed XZ profile next to an orange dashed axis with a live turquoise revolved preview. |
| `solid-11-chamfer-panel` | Chamfer card (`Edges`, `Type: Equal \| Two distances \| Distance + angle`, `Distance`, `✗ Cancel`, `✓ OK`); picked top edges with a live translucent turquoise bevel preview over the unchanged solid (`features/fillet`). |
| `solid-12-shell-panel` | **Built (2026-12-08):** Shell card (`Remove faces`, `Direction: Inside \| Outside`, `Thickness`, `✗ Cancel`, `✓ OK`); picked face with hollow preview (`features/solid-tools-plus`). |
| `solid-13-draft-panel` | **Built (2026-12-08):** Draft card (`Faces`, `Neutral plane`, `Angle`, `✗ Cancel`, `✓ OK`) tapering solid side faces (`features/solid-tools-plus`). |
| `solid-14-sweep-panel` | **Built (2026-12-08):** Sweep card (`Profile`, `Path`, `Operation: New body \| Join \| Cut`, `✗ Cancel`, `✓ OK`). |
| `solid-15-loft-panel` | **Built (2026-12-08):** Loft card (`Profiles`, `Smooth \| Ruled`, `Operation`, `✗ Cancel`, `✓ OK`). |
| `solid-16-circular-pattern` | **Built (2026-12-08):** Circular pattern card (`Objects`, `Axis: X \| Y \| Z \| Axis node`, `Count`, `Angle`, `Join \| New bodies`). |
| `solid-17-mirror-body` | **Built (2026-12-08):** Mirror body card (`Objects`, `Plane: XY \| XZ \| YZ \| Plane node`, `Join \| New body`). |
| `solid-18-hole-reference` | **Built (2026-12-08):** Hole card with `Reference` pick (`edge`, `node`, `object`, or Outliner item), live `Offset` / `Offset X/Y`, highlighted reference + dashed orange offset line, and `OFFS` right slider. |
| `solid-19-split-reopen-edit` | **Planned (`not built`):** Reopening `Split 1` from Features unlocks both `Body to split` (`Body 1` / `Body 2`) and `Keep` (`Both / A / B` or `Outside / Inside`), previewing the kept piece and dimmed dropped side. |

Frames `solid-13`..`solid-18` live beside `solid_tools_b3b_v2.py`; `solid-19` lives in `solid_tools_v2.py`. **Chamfer**, **Shell**, **Draft**, **Sweep**, **Loft**, **Circular pattern**, **Mirror body**, and **Hole Reference** are all built.

## Build order (guess, Q21)

Solid Boolean (`B`), sketch on a selected face or object (`S`), fillet and chamfer, hole, split body, then shell and draft, pattern and mirror, revolve / sweep / loft, and mesh Boolean (`manifold-3d`, Apache-2.0, as a lazy chunk once Mesh Mode exists). One feature per PR; each tool is its own lazy feature module (`app/packages/features/<tool>/`).

## Architecture fit (notes for the build, not decisions)

- Solid tools are timeline features replayed by the kernel worker (replicad / OCCT); one OK is one command and one undo step.
- Extrude's Result row (Add / Cut / New) stays as the quick path; the Boolean tool is the general one.
- Mesh Booleans are destructive mesh edits (undo only, no timeline row) and never mix a mesh with a solid.
