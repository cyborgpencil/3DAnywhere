# Planned sketch tools (desktop 1280 x 720, design only, nothing built): Polygon, Ellipse, Spline, Offset, Trim, Mirror.
# Usage: python sketch_tools_v2.py, then python ../../mockup-kit/render_v2.py --size 1280x720 --scale 1 sketch-tools-0*.html
import math, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'mockup-kit'))
from sketch_tools_kit import *  # noqa: F401,F403

TQ, OR, TXT = '#2ec4c6', '#ff8a3d', '#e9ecef'
SHAPES = [('polygon', 'Polygon', '')]
MODIFY = [('offset', 'Offset', ''), ('trim', 'Trim', 'T'), ('mirror', 'Mirror', ''),
          ('hatch', 'Hatch fill', ''), ('strokeOutline', 'Stroke to outline', ''), ('combine', 'Combine regions', '')]
dot = lambda x, y, c=TQ, r=4.5: f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r}" fill="#1b1e21" stroke="{c}" stroke-width="2.2"/>'
svg = lambda *p: f'<svg style="position:absolute;inset:0" width="{W}" height="{H}" fill="none" stroke-linecap="round" stroke-linejoin="round">{"".join(p)}</svg>'
chip2 = lambda x, y, t, c=TQ: (f'<div style="position:absolute;left:{x}px;top:{y}px;background:#1b1e21;border:1px solid {c};border-radius:7px;padding:3px 8px;'
                               f'font-size:11.5px;font-weight:700;color:#d9dde1;white-space:nowrap">{t}</div>')
glyph = lambda x, y, t: chip2(x - 10, y - 10, t, '#8b939b').replace('padding:3px 8px', 'padding:1px 5px').replace('font-size:11.5px', 'font-size:10.5px')

# 01 Polygon ---------------------------------------------------------------------------------------------------------
cx, cy, R = X(30), Y(10), 100
vs = [(cx + R * math.cos(math.radians(60 * i + 15)), cy - R * math.sin(math.radians(60 * i + 15))) for i in range(6)]
poly = ' '.join(f'{x:.1f},{y:.1f}' for x, y in vs)
mids = [((vs[i][0] + vs[(i + 1) % 6][0]) / 2, (vs[i][1] + vs[(i + 1) % 6][1]) / 2) for i in range(6)]
body = svg(f'<polygon points="{poly}" fill="{TQ}16" stroke="{TQ}" stroke-width="2.6"/>', f'<circle cx="{cx}" cy="{cy}" r="{R}" stroke="#8b939b" stroke-width="1.2" stroke-dasharray="5 4"/>',
           f'<path d="M{cx} {cy}L{vs[0][0]:.1f} {vs[0][1]:.1f}" stroke="{OR}" stroke-width="2"/>', *[dot(x, y) for x, y in vs], dot(cx, cy, TXT))
f1 = sketch_page2('Bracket · Sketch 1 · <b>Polygon</b> · 6 sides · drag sets size and turn · Enter ✓', body, chip2(cx - 96, cy - 46, 'R 25.00'),
                  *[glyph(x, y, '═') for x, y in mids[:3]], flyout(440, SHAPES, 'Polygon', left=142),
                  dialog(row('Radius', '25.00', True, 'mm'), row('Sides', '6'), row('Center X', '30.00', unit='mm'), row('Center Y', '10.00', unit='mm'),
                         srow('Fit', ['Inscribed', 'Circumscribed'], 'Inscribed'), srow('Type', ['Sketch', 'Construction'], 'Sketch'), top=62),
                  note(560, 560, 1, 'Shapes and Modify are two rail groups (flyouts); Trim (T) takes a single key, while Polygon uses the Shapes flyout and Command search.', 310),
                  note(740, 150, 2, 'A regular polygon is N lines with equal-length and on-circle constraints (═ glyphs); Up / Down changes the sides (3 to 64).', 280),
                  on='Shapes')
write(HERE, 'sketch-tools-01-polygon', f1)

# 02 Ellipse ---------------------------------------------------------------------------------------------------------
ex, ey, a, b, ang = X(30), Y(10), 120, 64, 20
r = math.radians(ang)
ax = lambda t, k: (ex + k * math.cos(r + t), ey - k * math.sin(r + t))
A1, A2, B1, B2 = ax(0, a), ax(math.pi, a), ax(math.pi / 2, b), ax(-math.pi / 2, b)
body = svg(f'<ellipse cx="{ex}" cy="{ey}" rx="{a}" ry="{b}" transform="rotate({-ang} {ex} {ey})" fill="{TQ}16" stroke="{TQ}" stroke-width="2.6"/>',
           f'<path d="M{A1[0]:.1f} {A1[1]:.1f}L{A2[0]:.1f} {A2[1]:.1f}M{B1[0]:.1f} {B1[1]:.1f}L{B2[0]:.1f} {B2[1]:.1f}" stroke="#8b939b" stroke-width="1.2" stroke-dasharray="5 4"/>',
           dot(*A1), dot(*A2), dot(*B1), dot(*B2), dot(ex, ey, TXT))
f2 = sketch_page2('Bracket · Sketch 1 · <b>Ellipse</b> · drag the major axis, then the minor · Enter ✓', body, chip2(A1[0] + 14, A1[1] - 30, 'Major 60.00'),
                  chip2(B1[0] + 14, B1[1] - 10, 'Minor 32.00'), chip2(ex + 18, ey + 12, '20.0°', OR), flyout(440, SHAPES, 'Ellipse', left=142),
                  dialog(row('Major (full)', '60.00', True, 'mm'), row('Minor (full)', '32.00', unit='mm'), row('Angle', '20.0', unit='°'),
                         row('Center X', '30.00', unit='mm'), row('Center Y', '10.00', unit='mm'), srow('Type', ['Center + axes', 'Corner box'], 'Center + axes')),
                  note(560, 580, 1, 'One closed curve with a major and a minor axis; the axes show dashed while the tool is on and are not kept.', 300),
                  note(790, 150, 2, 'Needs an ellipse in the solver and the kernel bridge (open question); until then it would be a spline (guess).', 280), on='Shapes')
write(HERE, 'sketch-tools-02-ellipse', f2)

# 03 Spline ----------------------------------------------------------------------------------------------------------
P = [(X(-30), Y(-5)), (X(-8), Y(28)), (X(18), Y(-10)), (X(44), Y(26)), (X(70), Y(2))]


def catmull(p):
    q = [p[0]] + p + [p[-1]]
    d = f'M{p[0][0]:.1f} {p[0][1]:.1f}'
    for i in range(1, len(q) - 2):
        c1 = (q[i][0] + (q[i + 1][0] - q[i - 1][0]) / 6, q[i][1] + (q[i + 1][1] - q[i - 1][1]) / 6)
        c2 = (q[i + 1][0] - (q[i + 2][0] - q[i][0]) / 6, q[i + 1][1] - (q[i + 2][1] - q[i][1]) / 6)
        d += f'C{c1[0]:.1f} {c1[1]:.1f} {c2[0]:.1f} {c2[1]:.1f} {q[i + 1][0]:.1f} {q[i + 1][1]:.1f}'
    return d


sel = P[2]
tg = (sel[0] + (P[3][0] - P[1][0]) / 6 * 1.6, sel[1] + (P[3][1] - P[1][1]) / 6 * 1.6)
tg2 = (2 * sel[0] - tg[0], 2 * sel[1] - tg[1])
body = svg(f'<path d="{catmull(P)}" stroke="{TQ}" stroke-width="2.8"/>', f'<path d="M{tg2[0]:.1f} {tg2[1]:.1f}L{tg[0]:.1f} {tg[1]:.1f}" stroke="{OR}" stroke-width="1.6"/>',
           f'<circle cx="{tg[0]:.1f}" cy="{tg[1]:.1f}" r="4.5" fill="{OR}"/><circle cx="{tg2[0]:.1f}" cy="{tg2[1]:.1f}" r="4.5" fill="{OR}"/>',
           *[dot(x, y, OR if (x, y) == sel else TQ, 5 if (x, y) == sel else 4.5) for x, y in P])
f3 = sketch_page2('Bracket · Sketch 1 · <b>Spline</b> · 5 points · click adds · Enter or double-click finishes', body, chip2(sel[0] + 12, sel[1] + 14, 'Point 3 · X 18.00 · Y −10.00', OR),
                  flyout(440, SHAPES, 'Spline', left=142),
                  dialog(row('Point X', '18.00', True, 'mm'), row('Point Y', '−10.00', unit='mm'), srow('Type', ['Through points', 'Control points'], 'Through points'),
                         srow('Closed', ['Off', 'On'], 'Off'), srow('Curvature', ['Hide', 'Show'], 'Hide'), srow('Kind', ['Sketch', 'Construction'], 'Sketch')),
                  note(560, 580, 1, 'The selected point shows its tangent handles (orange); dragging a handle sets the direction, a point is dragged like any node.', 300),
                  note(790, 150, 2, 'Closed splines form profiles; an open spline is an open path like an arc (Extrude on open sketches already works).', 280), on='Shapes')
# 03 Spline skipped (S4 Spline is in an open build PR)


# 04 Offset ----------------------------------------------------------------------------------------------------------
def rrect(x0, y0, x1, y1, r):
    return f'M{x0 + r} {y0}H{x1 - r}A{r} {r} 0 0 1 {x1} {y0 + r}V{y1 - r}A{r} {r} 0 0 1 {x1 - r} {y1}H{x0 + r}A{r} {r} 0 0 1 {x0} {y1 - r}V{y0 + r}A{r} {r} 0 0 1 {x0 + r} {y0}Z'


x0, y0, x1, y1 = X(0), Y(36), X(60), Y(0)
d = 16
body = svg(f'<path d="{rrect(x0, y0, x1, y1, 24)}" stroke="{TXT}" stroke-width="2.2"/>', f'<path d="{rrect(x0 - d, y0 - d, x1 + d, y1 + d, 24 + d)}" stroke="{TQ}" stroke-width="2.6" stroke-dasharray="7 5" fill="{TQ}10"/>',
           f'<path d="M{(x0 + x1) // 2} {y0}V{y0 - d}" stroke="{OR}" stroke-width="2.2"/><path d="M{(x0 + x1) // 2 - 5} {y0 - 8}l5 8l5 -8" stroke="{OR}" stroke-width="0"/>')
f4 = sketch_page2('Bracket · Sketch 1 · <b>Offset</b> · click a shape · drag or type the distance · Enter ✓', body, chip2((x0 + x1) // 2 + 10, y0 - 34, '4.00 mm', OR),
                  flyout(480, MODIFY, 'Offset', left=142),
                  dialog(row('Distance', '4.00', True, 'mm'), srow('Side', ['Outside', 'Inside'], 'Outside'), srow('Chain', ['Whole loop', 'One piece'], 'Whole loop'),
                         srow('Corners', ['Round', 'Sharp'], 'Round'), srow('Keep original', ['Yes', 'No'], 'Yes'), srow('Type', ['Sketch', 'Construction'], 'Sketch')),
                  note(560, 580, 1, 'Offsets the clicked piece or its whole connected loop; the preview is dashed turquoise, the original stays white.', 300),
                  note(790, 150, 2, 'Guess: the result is plain new geometry with no live link to the original (a linked offset needs a solver constraint that does not exist yet).', 300), on='Modify')
write(HERE, 'sketch-tools-04-offset', f4)

# 05 Trim ------------------------------------------------------------------------------------------------------------
rx0, ry0, rx1, ry1 = X(0), Y(40), X(70), Y(0)
c5 = (X(35), Y(20), 100)
body = svg(f'<rect x="{rx0}" y="{ry0}" width="{rx1 - rx0}" height="{ry1 - ry0}" stroke="{TXT}" stroke-width="2.2"/>', f'<path d="M{X(-10)} {Y(10)}L{X(80)} {Y(30)}" stroke="{TXT}" stroke-width="2.2"/>',
           f'<circle cx="{c5[0]}" cy="{c5[1]}" r="{c5[2] - 40}" stroke="{TXT}" stroke-width="2.2"/>')
# the piece of the slanted line that lies between the rectangle's left edge and the circle is hovered
lx = lambda mm: (X(mm), Y(10 + (mm + 10) * 20 / 90))
hv = svg(f'<path d="M{lx(0)[0]} {lx(0)[1]:.1f}L{lx(17)[0]} {lx(17)[1]:.1f}" stroke="{OR}" stroke-width="5"/>',
         *[dot(*p, '#8b939b', 3.5) for p in (lx(0), lx(17))])
f5 = sketch_page2('Bracket · Sketch 1 · <b>Trim</b> · click a piece to remove it · Shift extends · Esc leaves', body, hv, CURSOR.format(lx(8)[0] + 8, lx(8)[1] + 8),
                  chip2(lx(8)[0] + 34, lx(8)[1] - 38, 'Remove 1 piece', OR), flyout(480, MODIFY, 'Trim', left=142),
                  dialog(srow('Mode', ['Trim', 'Extend'], 'Trim'), srow('Remove', ['One piece', 'Drag across'], 'One piece'), srow('Clean up', ['Merge nodes', 'Keep nodes'], 'Merge nodes')),
                  note(560, 580, 1, 'The hovered piece (between two crossings) turns orange; the grey dots are the crossings that bound it.', 300),
                  note(790, 150, 2, 'Constraints on a removed piece go with it; the kept pieces keep theirs, and a new coincident is added where a piece was cut. One undo step.', 300), on='Modify')
write(HERE, 'sketch-tools-05-trim', f5)

# 06 Mirror ----------------------------------------------------------------------------------------------------------
mx = X(60)
src = [(X(10), Y(0)), (X(10), Y(34)), (X(30), Y(34)), (X(30), Y(18)), (X(50), Y(8)), (X(50), Y(0))]
mir = [(2 * mx - x, y) for x, y in src]
pl = lambda ps: ' '.join(f'{x:.1f},{y:.1f}' for x, y in ps)
body = svg(f'<path d="M{mx} {Y(-8)}V{Y(44)}" stroke="{OR}" stroke-width="2" stroke-dasharray="14 4 3 4"/>', f'<polyline points="{pl(mir)}" stroke="{TQ}" stroke-width="2.4" stroke-dasharray="7 5"/>',
           f'<polyline points="{pl(src)}" stroke="{TQ}" stroke-width="2.8" fill="{TQ}12"/>', *[dot(x, y) for x, y in src], *[dot(x, y, '#8b939b', 3.5) for x, y in mir])
f6 = sketch_page2('Bracket · Sketch 1 · <b>Mirror</b> · 5 lines selected · pick the mirror line · Enter ✓', body, chip2(mx + 8, Y(44) - 4, 'Mirror line · Line 6', OR),
                  *[glyph((a + b2) / 2, y, 'sym') for (a, y), (b2, _) in zip(src[1:3], mir[1:3])], flyout(480, MODIFY, 'Mirror', left=142),
                  dialog(row('Mirror line', 'Line 6', True), row('Selected', '5 lines'),
                         srow('Pick', ['Shapes', 'Mirror line'], 'Mirror line'),
                         srow('Axis', ['Line', 'X axis', 'Y axis'], 'Line'),
                         srow('Keep original', ['Yes', 'No'], 'Yes'),
                         srow('Keep symmetric', ['Yes', 'No'], 'Yes'), srow('Type', ['Sketch', 'Construction'], 'Sketch')),
                  note(560, 580, 1, 'Select shapes first (click, Shift+click, box), then pick any line or an axis; the mirrored copy previews dashed.', 300),
                  note(790, 150, 2, '"Keep symmetric" adds the existing symmetric constraint between each node and its copy, so editing one side moves the other.', 300), on='Modify')
write(HERE, 'sketch-tools-06-mirror', f6)
