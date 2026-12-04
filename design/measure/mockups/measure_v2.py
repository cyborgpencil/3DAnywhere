# Measure tool visuals on the desktop (1280 x 720): nodes, dimension line, label on the geometry, live readout pill.
# Drawn 2026-12-04 (owner lifted the design-only hold). Frames 01, 02 and 05 (angle from the X axis) are built;
# 03 (edge length), 04 (face area) and 05's line-to-line angle are later. Guesses: ../README.md and design/DESIGN.md section 15.
# Usage: python measure_v2.py, then python ../../mockup-kit/render_v2.py --size 1280x720 --scale 1 measure-0*.html
import math, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'mockup-kit'))
from desktop_kit import left_rail, right_rail, SLIDERS, tabs, pill, page, part_svg, LIT_BG, CURSOR, write, proj, box  # noqa: E402,F401
from view_cube_kit import OBLIQUE, TOP, cube_block  # noqa: E402
import sketch_tools_kit as sk  # noqa: E402
from sketch_tools_kit import note, X, Y, EXTRA_CSS  # noqa: E402

AM = '#f2c94c'   # guess: measure colour (amber), distinct from turquoise sketch geometry and the orange Move arrow
CSS_M = EXTRA_CSS + f'''
.mlab{{position:absolute;transform:translate(-50%,-50%);background:#14171a;border:1px solid {AM};color:{AM};border-radius:8px;padding:3px 8px;font-size:12px;font-weight:700;white-space:nowrap}}
.mlab small{{color:var(--dim);font-weight:500;margin-left:6px}}
.mpill{{position:absolute;left:50%;top:12px;transform:translateX(-50%);background:var(--panel);border:1px solid {AM};border-radius:999px;padding:6px 14px;font-size:12.5px;color:var(--txt);display:flex;gap:12px;align-items:center;box-shadow:0 4px 14px #0008;white-space:nowrap}}
.mpill b{{color:{AM}}}
.mpill .k{{color:var(--dim)}}
'''


def svg(*els):
    return f'<svg style="position:absolute;inset:0" width="1280" height="720">{"".join(els)}</svg>'


def node(x, y, filled=True):
    return f'<circle cx="{x:.1f}" cy="{y:.1f}" r="5.5" fill="{AM if filled else "#14171a"}" stroke="{AM}" stroke-width="2"/>'


def dim_line(a, b, dash=False):
    d = ' stroke-dasharray="6 4"' if dash else ''
    return f'<line x1="{a[0]:.1f}" y1="{a[1]:.1f}" x2="{b[0]:.1f}" y2="{b[1]:.1f}" stroke="{AM}" stroke-width="2"{d}/>'


def leg(a, b):
    return f'<line x1="{a[0]:.1f}" y1="{a[1]:.1f}" x2="{b[0]:.1f}" y2="{b[1]:.1f}" stroke="{AM}" stroke-opacity=".55" stroke-width="1.2" stroke-dasharray="3 4"/>'


def lab(x, y, html):
    return f'<div class="mlab" style="left:{x:.0f}px;top:{y:.0f}px">{html}</div>'


def angle_arc(o, r, a0, a1):
    p0 = (o[0] + r * math.cos(a0), o[1] - r * math.sin(a0))
    p1 = (o[0] + r * math.cos(a1), o[1] - r * math.sin(a1))
    return f'<path d="M{p0[0]:.1f} {p0[1]:.1f} A{r} {r} 0 0 0 {p1[0]:.1f} {p1[1]:.1f}" fill="none" stroke="{AM}" stroke-width="1.5"/>'


def mpill(*parts):
    return '<div class="mpill">' + ''.join(p if p.startswith('<') else f'<span>{p}</span>' for p in parts) + '</div>'


def sketch_frame(geom, overlay, readout, notes, right='Measure'):
    html = sk.sketch_page2('', on='', right=right).replace('</style>', CSS_M + '</style>', 1)
    html = html.replace('<div class="pill"></div>', '', 1)
    return html.replace('</div></body>', geom + overlay + readout + notes + '</div></body>', 1)


def rect_geom(x0, y0, x1, y1):
    return svg(f'<rect x="{X(x0):.1f}" y="{Y(y1):.1f}" width="{X(x1) - X(x0):.1f}" height="{Y(y0) - Y(y1):.1f}" fill="none" stroke="#2ec4c6" stroke-width="2"/>')


FRAMES = {}
A, B = (-40.0, -10.0), (30.0, 30.0)
pa, pb = (X(A[0]), Y(A[1])), (X(B[0]), Y(B[1]))
dx, dy = B[0] - A[0], B[1] - A[1]
dist, ang = math.hypot(dx, dy), math.degrees(math.atan2(dy, dx))
corner = (pb[0], pa[1])
FRAMES['measure-01-point-to-point'] = sketch_frame(
    rect_geom(-40, -10, 30, 30),
    svg(leg(pa, corner), leg(corner, pb), dim_line(pa, pb), node(*pa), node(*pb), angle_arc(pa, 34, 0, math.radians(ang)))
    + lab((pa[0] + pb[0]) / 2 - 18, (pa[1] + pb[1]) / 2 - 18, f'{dist:.2f} mm')
    + lab((pa[0] + corner[0]) / 2, pa[1] + 18, f'ΔX {dx:.2f}') + lab(corner[0] + 44, (corner[1] + pb[1]) / 2, f'ΔY {dy:.2f}')
    + lab(pa[0] + 62, pa[1] - 14, f'{ang:.1f}°'),
    mpill('<span class="k">Measure</span>', f'<b>{dist:.2f} mm</b>', f'ΔX {dx:.2f}', f'ΔY {dy:.2f}', f'∠ {ang:.1f}°', '<span class="k">Esc clears</span>'),
    note(860, 120, 1, 'Two clicks: amber nodes with a solid line between, the distance on the line, dashed ΔX / ΔY legs and the angle from the X axis. Amber keeps it apart from turquoise sketch geometry; it is not part of the sketch and is never saved.', 270)
    + note(860, 300, 2, 'The readout pill replaces the hint pill while Measure is on (same place, amber edge). The result stays until Esc, a new first click or leaving the tool.', 270))

hover = (X(55.0), Y(-25.0))
hdx, hdy = 55.0 - A[0], -25.0 - A[1]
FRAMES['measure-02-live-readout'] = sketch_frame(
    rect_geom(-40, -10, 30, 30),
    svg(dim_line(pa, hover, dash=True), node(*pa), node(*hover, filled=False))
    + lab((pa[0] + hover[0]) / 2, (pa[1] + hover[1]) / 2 + 20, f'{math.hypot(hdx, hdy):.2f} mm') + CURSOR.format(int(hover[0]) + 4, int(hover[1]) + 4),
    mpill('<span class="k">Measure · second point</span>', f'<b>{math.hypot(hdx, hdy):.2f} mm</b>', f'ΔX {hdx:.2f}', f'ΔY {hdy:.2f}', f'∠ {math.degrees(math.atan2(hdy, hdx)):.1f}°'),
    note(860, 120, 1, 'After the first click a dashed line follows the pointer with a live distance; the pill updates as you move. The second click makes it solid (frame 01).', 260))


def part_frame(extra, readout, notes):
    html = page(part_svg('lit'), left_rail('part'), right_rail('part', on='Measure'), SLIDERS, cube_block(OBLIQUE, 'Persp'), tabs(), extra, readout, notes, bg=LIT_BG)
    return html.replace('</style>', CSS_M + '</style>', 1)


e0, e1 = proj((-40, -25, 12)), proj((40, -25, 12))  # front top edge of the bracket base plate (80 mm)
FRAMES['measure-03-edge-length-later'] = part_frame(
    svg(dim_line(e0, e1), node(*e0), node(*e1)) + lab((e0[0] + e1[0]) / 2 - 40, (e0[1] + e1[1]) / 2 + 22, 'Edge 80.00 mm'),
    mpill('<span class="k">Measure · edge</span>', '<b>80.00 mm</b>', '<span class="k">click an edge</span>'),
    note(860, 120, 1, 'Later (needs edge picking from the selection groundwork): click one edge to get its length; the edge turns amber with end nodes.', 260))

FRAMES['measure-04-face-area-later'] = part_frame(
    lab(560, 330, 'Face 1,920.00 mm² <small>48 × 40</small>'),
    mpill('<span class="k">Measure · face</span>', '<b>1,920.00 mm²</b>', '<span class="k">perimeter 176.00 mm</span>'),
    note(860, 120, 1, 'Later (needs face picking): click a face for its area and perimeter; the face gets a thin amber outline, not a fill, so the shading stays readable.', 260))

o = (X(-20.0), Y(-20.0))
l1 = (X(40.0), Y(-20.0))
l2 = (X(10.0), Y(32.0))
FRAMES['measure-05-angle'] = sketch_frame(
    svg(f'<line x1="{o[0]}" y1="{o[1]}" x2="{l1[0]}" y2="{l1[1]}" stroke="#2ec4c6" stroke-width="2"/>',
        f'<line x1="{o[0]}" y1="{o[1]}" x2="{l2[0]}" y2="{l2[1]}" stroke="#2ec4c6" stroke-width="2"/>'),
    svg(angle_arc(o, 54, 0, math.atan2(52, 30)), node(*o)) + lab(o[0] + 82, o[1] - 36, '60.0°'),
    mpill('<span class="k">Measure · angle</span>', '<b>60.0°</b>', '<span class="k">between two lines</span>'),
    note(860, 120, 1, 'Built now: every point-to-point result also shows its angle from the X axis (frame 01). Later: Shift+click two lines for the angle between them, drawn as an amber arc at their meeting point.', 270))

if __name__ == '__main__':
    for name, html in FRAMES.items():
        write(HERE, name, html)
