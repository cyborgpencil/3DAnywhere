# Construct beyond K on the desktop (1280 x 720): construction axes and construction points (planned).
# Reuses design/mockup-kit (desktop_kit.py + sketch_tools_kit.py).
# Usage: python construct_v2.py, then python ../../mockup-kit/render_v2.py --size 1280x720 --scale 1 construct-0*.html
import math, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'mockup-kit'))
from desktop_kit import *  # noqa: F401,F403
from sketch_tools_kit import EXTRA_CSS, note, row, srow  # noqa: E402

TQ, OR, WARN = '#2ec4c6', '#ff8a3d', '#e3b341'
S, C = 4.2, (700, 415)
P = lambda p: proj(p, OBLIQUE, S, C)

CSS_C = EXTRA_CSS + '''
.slide{position:absolute;left:84px;top:54px;width:274px;background:#262a2ed9;backdrop-filter:blur(8px);border:1px solid var(--line);border-radius:16px;padding:10px 14px;box-shadow:0 8px 24px #0009;color:var(--txt);font-size:12px}
.ctx{display:flex;justify-content:space-between;align-items:center;font-size:11.5px;color:var(--dim);margin-bottom:8px;padding-bottom:6px;border-bottom:1px solid var(--line)}
.ctx b{color:var(--txt);font-weight:700;font-size:12.5px}
.pk{display:inline-flex;align-items:center;gap:6px;padding:4px 8px;border-radius:8px;background:var(--bg);border:1px solid var(--line);font-size:11.5px;color:var(--txt);margin:3px 4px 0 0}
.pk i{width:8px;height:8px;border-radius:4px;display:inline-block}
.pk u{text-decoration:none;color:var(--dim);margin-left:2px}
.res{margin-top:8px;font-size:11.5px;line-height:1.45;color:var(--dim);background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:7px 9px}
.res b{color:var(--txt);font-weight:600}
.xyz{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:6px}
.xyz .xc{display:flex;flex-direction:column;gap:2px;font-size:10px;color:var(--dim)}
.xyz .xv{background:var(--bg);border:1px solid var(--line);border-radius:7px;padding:3px 6px;font:600 11px ui-monospace,monospace;color:var(--txt);text-align:center}
.bpanel{position:absolute;right:84px;top:54px;width:286px;display:flex;flex-direction:column;background:#262a2ed9;backdrop-filter:blur(8px);border:1px solid var(--line);border-radius:16px;box-shadow:0 8px 24px #0008;color:var(--txt);font-size:12px;padding-bottom:8px}
.bph{display:flex;align-items:center;justify-content:space-between;padding:9px 12px 6px;font-size:13px;font-weight:700;border-bottom:1px solid var(--line)}
.brow{display:flex;align-items:center;gap:6px;min-height:26px;padding:0 10px;border-radius:6px;margin:1px 6px}
.brow.sel{background:#2ec4c622;color:var(--tq)}
.brow .tag{margin-left:auto;font-size:9.5px;padding:1px 5px;border:1px solid var(--line);border-radius:6px;color:var(--dim)}
.brow.sel .tag{border-color:#2ec4c666;color:var(--tq)}
'''


def pg(*parts, bg=LIT_BG):
    return page(*parts, bg=bg).replace('</style>', CSS_C + '</style>', 1)


def cnote(x, y, n, text, w=265):
    return note(x, y, n, text.replace('<b>', '<strong style="font-weight:700">').replace('</b>', '</strong>'), w)


def bore_svg():
    # Highlight cylindrical bore on bracket base plate + dashed Axis 1 through its centre
    pts_top = [P((12 + 8 * math.cos(t), -8 + 8 * math.sin(t), 12.1)) for t in [i * math.pi / 18 for i in range(36)]]
    ring = ' '.join(f'{x:.1f},{y:.1f}' for x, y, _ in pts_top)
    a0, a1 = P((12, -8, -14)), P((12, -8, 42))
    return (f'<svg style="position:absolute;left:0;top:0" width="{W}" height="{H}" fill="none">'
            f'<polygon points="{ring}" fill="#2ec4c630" stroke="{TQ}" stroke-width="2"/>'
            f'<line x1="{a0[0]:.1f}" y1="{a0[1]:.1f}" x2="{a1[0]:.1f}" y2="{a1[1]:.1f}" stroke="{OR}" stroke-width="2.4" stroke-dasharray="9 4 2 4"/>'
            f'</svg>')


# 01: Add axis panel (Cylinder axis through bore)
ax_lbl = P((12, -8, 40))
card1 = (
    '<div class="slide">'
    '<div class="ctx"><span>Construction · Axis</span><span>Axis 1</span></div>'
    '<div class="row">Method<div class="seg"><div class="sel">Cylinder</div><div>2 pts</div><div>Edge</div></div></div>'
    '<div style="font-size:11px;color:var(--dim);margin-top:6px">Reference</div>'
    f'<span class="pk"><i style="background:{TQ}"></i>Hole 1 · bore face <u>✕</u></span>'
    + row('Name', 'Axis 1', True)
    + '<div class="res">Direction <b>+Z (0, 0, 1)</b> · through <b>(12.00, −8.00, 0.00)</b><br>Infinite non-exporting reference axis.</div>'
    + '<div class="dbtns"><div class="no">✗ Cancel</div><div class="ok">✓ OK</div></div></div>'
)
f1 = pg(
    part_svg('lit', OBLIQUE, S, C),
    bore_svg(),
    chip(ax_lbl[0] + 12, ax_lbl[1] - 14, '<b style="color:#ff8a3d">Axis 1</b> · Cylinder center'),
    card1,
    pill('Bracket · <b>Add axis</b> · Hole 1 bore · Enter ✓'),
    left_rail_live('part'), right_rail_live('part', on=''), SLIDERS, cube_block(OBLIQUE, 'Persp'), TRIAD, tabs(),
    cnote(380, 120, 1, 'Add axis creates a non-exporting line from a cylindrical face, two points, a straight edge, or two intersecting planes (C1).'),
    cnote(880, 150, 2, 'Usable directly as a Revolve axis, Pattern direction, or Measure target; hidden/locked in the Outliner like planes (C3).'),
)
write(HERE, 'construct-01-axis-panel', f1)

# 02: Add point panel + Outliner showing Plane 1, Axis 1, Point 1
pt_xy = P((40, -25, 12))
pt_svg = (
    f'<svg style="position:absolute;left:0;top:0" width="{W}" height="{H}" fill="none">'
    f'<circle cx="{pt_xy[0]:.1f}" cy="{pt_xy[1]:.1f}" r="11" fill="#ff8a3d24" stroke="{OR}" stroke-width="1.8" stroke-dasharray="4 3"/>'
    f'<circle cx="{pt_xy[0]:.1f}" cy="{pt_xy[1]:.1f}" r="4.5" fill="{OR}" stroke="#1b1e21" stroke-width="1.5"/>'
    f'</svg>'
)
card2 = (
    '<div class="slide">'
    '<div class="ctx"><span>Construction · Point</span><span>Point 1</span></div>'
    '<div class="row">Method<div class="seg"><div class="sel">Center</div><div>Coords</div><div>Midpt</div></div></div>'
    f'<div class="row"><span>Pick</span><span class="pk"><i style="background:{OR}"></i>Vertex / corner <u>✕</u></span></div>'
    '<div class="xyz"><div class="xc"><span>X (mm)</span><div class="xv">40.00</div></div>'
    '<div class="xc"><span>Y (mm)</span><div class="xv">−25.00</div></div>'
    '<div class="xc"><span>Z (mm)</span><div class="xv">12.00</div></div></div>'
    + row('Name', 'Point 1', True)
    + '<div class="res">Non-exporting snap &amp; measure target.</div>'
    + '<div class="dbtns"><div class="no">✗ Cancel</div><div class="ok">✓ OK</div></div></div>'
)
outliner = (
    '<div class="bpanel">'
    '<div class="bph"><span>Outliner</span><span style="font-size:11px;color:var(--tq);font-weight:600">+ Construct ▾</span></div>'
    '<div class="brow" style="color:var(--dim)">▸ Origin</div>'
    '<div class="brow">▾ Construction</div>'
    '<div class="brow" style="padding-left:22px">◇ Plane 1 <span class="tag">offset 20</span></div>'
    '<div class="brow" style="padding-left:22px">╱ Axis 1 <span class="tag">bore +Z</span></div>'
    '<div class="brow sel" style="padding-left:22px">⌖ Point 1 <span class="tag">construction</span></div>'
    '<div class="brow">▾ Bodies</div>'
    '<div class="brow" style="padding-left:22px">▣ Bracket <span class="tag">solid</span></div>'
    '</div>'
)
sl_no_r = SLIDERS.replace('<div class="slider r">', '<div class="slider r" style="display:none">')
f2 = pg(
    part_svg('lit', OBLIQUE, S, C),
    pt_svg,
    chip(pt_xy[0] + 14, pt_xy[1] - 28, '<b style="color:#ff8a3d">Point 1</b> · (40, −25, 12) mm'),
    card2,
    outliner,
    pill('Bracket · <b>Add point</b> · Construction · Point 1'),
    left_rail_live('part'), right_rail_live('part', on=''), sl_no_r, cube_block(OBLIQUE, 'Persp'), TRIAD, tabs(),
    cnote(380, 120, 1, 'Add point pins a 3D reference point by coordinates, midpoint, circle/hole center, or line-plane intersection.'),
    cnote(380, 520, 2, 'Planes, axes, and points live under Construction in the Outliner (never on the timeline, never exported; C2).'),
)
write(HERE, 'construct-02-point-and-outliner', f2)
