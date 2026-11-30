# Sketch and constraints mockup brief (started Nov 29 2026)

Rendered on the owner's "go" (2026-11-30): 16 frames `mockups/sketch-1` … `sketch-16`, generator `mockups/sketch_v2.py` (reuses `../main-ui/mockups/main-ui-inner-v2.html`), rendered with `../mockup-kit/render_v2.py`. Inner screen (2256 x 2504), same shell as main UI v2 (left rail in Sketch mode). Built in the app on 2026-11-30.

## The owner's workflow (confirmed)
- Draw a sketch freely.
- Hover over a point to snap.
- Constraints are added automatically but are easy to remove or add.
- An open sketch can stay open; the owner can add to it later or select a point and snap it to close.
- Features work on any sketch: not fully constrained, open, or closed.

## Decisions (Nov 29)
- Snap on touch: all of these together. Drag with a loupe above the finger and snap on lift; an offset crosshair sits above the finger; a snap ring grows near snap points; stylus hover also snaps.
- Features never require a fully constrained sketch.
- Open sketch + Extrude makes a surface; a thickness can be entered to thicken it into a solid (confirmed 2026-11-29; replaces "locked to Surface, 0 mm read-only").
- Sketch rail (confirmed 2026-11-29): Line, Arc, Circle, Rectangle, Dimension, Constrain, Construct, Show constraints toggle.
- Auto constraints while drawing (confirmed 2026-11-29): horizontal, vertical, perpendicular, coincident on snap, tangent for arcs.
- Dimension stays active after Apply; it uses a default label spot if the label isn't placed (confirmed 2026-11-29).
- Cutting tool: dropped for now (Nov 29). Old app reference kept for later: the earlier app's sketch slice/split tool.
- Mockup screens, in order: drawing with snap and loupe; auto constraints shown; closing an open sketch; extrude on an open sketch.
- Blocked move (added Nov 29): when dragging geometry and a constraint stops it, highlight the blocking constraint, explain the problem and the fix in the hint pill, and show an auto-fix prompt at bottom center just above the bottom tab strip asking whether to apply the fix.
- Mockup screen 5: blocked move with auto-fix.
- Over-constraint (confirmed 2026-11-29): highlight the conflict and explain it in the hint pill; no automatic swap and no automatic reference-dimension offer.
- Number pad (confirmed 2026-11-29): bottom row `.`, `0` and a wide Done; a Next key jumps to the next field; fields accept math such as 20+5 (a + − × ÷ row above the digits; ± toggles the sign).
- Empty-canvas tap while a sketch tool is open (confirmed 2026-11-29): never shrinks the tool dialog mid-drag or before the last point is placed.
- Mockup sketch-4 re-rendered 2026-11-30 as `sketch-4-extrude-open-sketch-v2`: Thickness 0.00 mm, Result Surface; typing a thickness makes a solid.

## Open questions
- Guess: drawing = tap points to chain lines (drag to arc) plus line, arc, circle and rectangle tools on the left rail.
- Proposed constraint editing (discussing): glyphs on geometry; tap selects and the hint pill names it; hold opens a small pop-up with trash and swap; removed auto constraints are not re-added; add by selecting geometry and picking from the rail.
- Guess: glyph visibility: the Show constraints toggle starts ON (glyphs shown by default); turning it off hides them, except they always show while Constrain is active.
- Guess: open-sketch Extrude starts at 0 mm (surface); entering a thickness makes a solid.
- Guess, awaiting the owner: glyphs stay visible but are not tappable while Dimension is active (current design).
- Guess, awaiting the owner: an empty-canvas tap after the last point is placed shrinks the dialog to a pill; the tool stays active; tapping the pill reopens it (current design).
- Guess: over-constrained dimension, Apply greyed out until the conflict is resolved; Cancel drops it.
- Guess (built 2026-11-30): auto H / V / ⊥ within 1°, arc tangent within 2°; glyph hold menu after about 450 ms, centred above the glyph; closing a gap removes constraints the merge makes impossible; open-sketch thickness is a wall centred on the path.

## v1 render (Nov 29) guesses to confirm
- Blocked move: "tool tip" = the top-center hint pill; "bottom rail" = the bottom tab strip; the auto-fix is usually "remove this constraint" (or swap or turn it into a reference dimension), with Apply and Not now buttons; the blocking glyph glows orange.
- Constraint glyph letters: H, V, ⊥ (perpendicular); hold pop-up = Delete + swap.
