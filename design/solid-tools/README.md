# design\solid-tools

**Solid tools** (26 frames; the owner approved the build on 2026-12-04): the Part rail and tool set, solid Boolean, mesh Boolean, sketch on a face or object, split body & reopened split edit & on-body Face split gizmo, fillet / chamfer, shell, linear pattern, hole (free hover ghost + Ref 1 / 2nd Ref + Flip + face rotation), and revolve. Frames: `solid-tools\mockups\` (desktop 1280 × 720, plus inner screen `solid-22` & `solid-26` at 752 × 835). Source: `solid_tools_v2.py` (with `mesh_kit.py`, the Mesh Mode frame helpers, so the mesh look matches; rails redrawn 2026-12-05 to the built flat rail under the Mode drop-down), `solid_tools_b3b_v2.py`, `solid_split_face_v2.py`, and `solid_hole_free_v2.py`. PNGs are git-ignored; rebuild them with `python solid_tools_v2.py`, `python solid_split_face_v2.py`, and `python solid_hole_free_v2.py` (writes the HTML and renders PNGs with headless Chromium).

These frames are the **approved design**: the guesses Q1 to Q32 in `DESIGN.md` §15 (single source) are RESOLVED (the owner kept the Q1 to Q27 defaults on 2026-12-04; Q28 to Q32 resolved at defaults). The topological naming strategy for sketch on face is `ARCHITECTURE.md` §18 item 28.

## Frames

| Frame | Shows |
| --- | --- |
| `solid-01-part-rail` | The flat Part rail under the Mode drop-down (Extrude `E`, Revolve, Fillet `Shift+F`, Chamfer `Shift+C`, Hole, Boolean `B`, Split `X`, Pattern live; Shell disabled) and a table of each tool's status and key (matches `PART_FEATURE_MANIFESTS` order). |
| `solid-02-boolean-in-progress` | Solid Boolean card (Operation Union / Subtract / Intersect, Target body, Tool bodies, Keep tools, result line); the whole result previewed as one translucent turquoise ghost over the two unchanged bodies; Enter / OK applies and returns to Select, Esc discards, double-click re-edits; Intersect with nothing in common shows "No shared volume". |
| `solid-03-mesh-boolean-in-progress` | Mesh Boolean in Mesh Mode: the same card, a watertight check line per mesh, all-triangle result. |
| `solid-04-sketch-on-face-pick` | New sketch picker with "Selected face" turned on by one planar face; right-click "New sketch on face"; key `S`. |
| `solid-05-sketch-on-face-active` | A sketch open on a face: tinted plane sheet with dot grid, dashed source-face outline, plane strip with Look at plane and Change… |
| `solid-06-split-body` | Split body card (Body, Splitting tool Axis / Face / Sketch / Body, Offset, Center / Flip / Reset, Tilt U / V, Keep Both / A / B or Outside / Inside); both pieces preview together as one turquoise ghost plus translucent cutting plane and on-body 3D gizmo (`solid-20..22`); Enter / OK applies, Esc discards, double-click re-edits. |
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
| `solid-19-split-reopen-edit` | **Built (2026-12-09):** Reopening `Split 1` from Features unlocks both `Body to split` (`Body 1` / `Body 2`) and `Keep` (`Both / A / B` or `Outside / Inside`), previewing the kept piece and dimmed dropped side. |
| `solid-20-split-face-gizmo` | **Built (2026-12-09):** Preselected planar face opens `Split > Face` targeting the body itself with live translucent cutting plane sheet, stationary original-face ghost, on-body 3D normal + Tilt U/V SVG gizmo, `Center` / `Flip` / `Reset` buttons, and `OFFS` right slider. |
| `solid-21-split-face-tilted-cut` | **Built (2026-12-09):** Moved & tilted Face cutting plane (`Offset`, `Tilt U`, `Tilt V`) cutting diagonally through the body into `A` and `B` pieces with two-piece preview and `1`-step undo. |
| `solid-22-split-face-inner-screen` | **Built (2026-12-09):** Inner screen (`752 × 835 at 3x`): crease-safe `Split` card left of fold (`x <= 376`) with `>= 44 px` action targets and on-body 3D SVG gizmo on the right canvas half. |
| `solid-23-hole-hover-ghost-desktop` | **Built (2026-12-12):** `Part > Hole` opens without pre-selection; hovering any planar or curved face shows a live semi-transparent cyan 3D cylinder ghost (`#2ec4c6`) and click/drag placement (`buildHoleGhostMeshes`, `HoleCanvasOverlay`). |
| `solid-24-hole-angled-rotated-desktop` | **Built (2026-12-12):** Hole ghost cylinder, spaced pattern, counterbore/countersink, and OCCT cut align perpendicular to angled, tilted, vertical, underside, and rotated-body faces (`shiftFeatureFacesForMove`, `resolveHoleFaceAndTarget`). |
| `solid-25-hole-two-refs-flip-desktop` | **Built (2026-12-12):** Friendly reference names (`Front edge`, `Left edge`, `Hole 1 center`), `Flip side`, optional `+ 2nd Reference` (`solveTwoHoleReferences2D`), highlighted references, dashed offset lines, and non-overlapping dimension badges (`layoutHoleCallouts`). |
| `solid-26-hole-free-inner-screen` | **Built (2026-12-12):** Inner screen (`752 × 835 at 3x`): crease-safe `Hole` card left of fold (`x < 376`) with `>= 44 px` `Ref`, `Flip`, `+ 2nd Reference`, `?`, and `Cancel`/`OK` targets. |

Frames `solid-13`..`solid-18` live beside `solid_tools_b3b_v2.py`; `solid-19` lives in `solid_tools_v2.py`; `solid-20`..`solid-22` live in `solid_split_face_v2.py`; `solid-23`..`solid-26` live in `solid_hole_free_v2.py`. **Chamfer**, **Shell**, **Draft**, **Sweep**, **Loft**, **Circular pattern**, **Mirror body**, **Hole Reference / Free Hover Ghost / 2nd Ref / Face Rotation**, and **On-body Split Face Gizmo** are all built.

## Build order (guess, Q21)

Solid Boolean (`B`), sketch on a selected face or object (`S`), fillet and chamfer, hole, split body, then shell and draft, pattern and mirror, revolve / sweep / loft, and mesh Boolean (`manifold-3d`, Apache-2.0, as a lazy chunk once Mesh Mode exists). One feature per PR; each tool is its own lazy feature module (`app/packages/features/<tool>/`).

## Architecture fit (notes for the build, not decisions)

- Solid tools are timeline features replayed by the kernel worker (replicad / OCCT); one OK is one command and one undo step.
- Extrude's Result row (Add / Cut / New) stays as the quick path; the Boolean tool is the general one.
- Mesh Booleans are destructive mesh edits (undo only, no timeline row) and never mix a mesh with a solid.
