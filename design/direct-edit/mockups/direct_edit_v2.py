# Direct sub-element editing on the desktop (1280 x 720, planned):
# face push/pull on a solid, and imported-mesh editing with broken-reference re-pick.
# Reuses design/mockup-kit (desktop_kit.py + sketch_tools_kit.py).
# Usage: python direct_edit_v2.py, then python ../../mockup-kit/render_v2.py --size 1280x720 --scale 1 direct-edit-0*.html
import os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'mockup-kit'))
from desktop_kit import *  # noqa: F401,F403
from desktop_kit import _rot  # noqa: E402
from sketch_tools_kit import EXTRA_CSS, note, row, srow  # noqa: E402

TQ, OR, WARN = '#2ec4c6', '#ff8a3d', '#e3b341'
S, C = 4.2, (720, 415)
P = lambda p: proj(p, OBLIQUE, S, C)

CSS_DE = EXTRA_CSS + '''
.slide{position:absolute;left:84px;top:62px;width:270px;background:#262a2ed9;backdrop-filter:blur(8px);border:1px solid var(--line);border-radius:16px;padding:12px 14px;box-shadow:0 8px 24px #0009;color:var(--txt);font-size:12px}
.ctx{display:flex;justify-content:space-between;align-items:center;font-size:11.5px;color:var(--dim);margin-bottom:8px;padding-bottom:6px;border-bottom:1px solid var(--line)}
.ctx b{color:var(--txt);font-weight:700;font-size:12.5px}
.pk{display:inline-flex;align-items:center;gap:6px;padding:4px 8px;border-radius:8px;background:var(--bg);border:1px solid var(--line);font-size:11.5px;color:var(--txt);margin:3px 4px 0 0}
.pk i{width:8px;height:8px;border-radius:4px;display:inline-block}
.pk u{text-decoration:none;color:var(--dim);margin-left:2px}
.res{margin-top:8px;font-size:11.5px;line-height:1.45;color:var(--dim);background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:7px 9px}
.res b{color:var(--txt);font-weight:600}
.banner{position:absolute;left:372px;top:56px;display:flex;align-items:center;gap:10px;background:#2b2119eb;backdrop-filter:blur(8px);border:1px solid #ff8a3d;border-radius:12px;padding:8px 12px;box-shadow:0 8px 24px #0009;color:var(--txt);font-size:12px;white-space:nowrap}
.abtn{padding:5px 10px;border-radius:8px;font-size:11.5px;font-weight:600;border:1px solid #ff8a3d;background:#ff8a3d;color:#1b1e21}
'''


def pg(*parts, bg=LIT_BG):
    return page(*parts, bg=bg).replace('</style>', CSS_DE + '</style>', 1)


def dnote(x, y, n, text, w=265):
    return note(x, y, n, text.replace('<b>', '<strong style="font-weight:700">').replace('</b>', '</strong>'), w)


def tint_box(b_box, col=TQ, op=.34):
    faces = []
    for ps, n in box(*b_box):
        q = [P(p) for p in ps]
        faces.append((sum(t[2] for t in q) / 4, q, _rot(n, OBLIQUE)[1] >= -0.02))
    faces.sort(key=lambda f: -f[0])
    out = ''.join(
        f'<polygon points="{" ".join(f"{x:.1f},{y:.1f}" for x, y, _ in q)}" fill="{col}" fill-opacity="{op * (.4 if back else 1):.2f}" '
        f'stroke="{col}" stroke-opacity="{.35 if back else .95}" stroke-width="1.4" stroke-linejoin="round"/>'
        for _, q, back in faces
    )
    return f'<svg style="position:absolute;left:0;top:0" width="{W}" height="{H}">{out}</svg>'


# 01: Push / Pull on a parametric solid face (live turquoise extension + orange normal arrow)
base_p = P((0, -6, 12))
tip_p = P((0, -6, 22))
arrow1 = (
    f'<svg style="position:absolute;left:0;top:0" width="{W}" height="{H}" fill="none">'
    f'<line x1="{base_p[0]:.1f}" y1="{base_p[1]:.1f}" x2="{tip_p[0]:.1f}" y2="{tip_p[1] - 28:.1f}" stroke="{OR}" stroke-width="2.4"/>'
    f'<path d="M{tip_p[0] - 6:.1f} {tip_p[1] - 20:.1f}L{tip_p[0]:.1f} {tip_p[1] - 30:.1f}L{tip_p[0] + 6:.1f} {tip_p[1] - 20:.1f}" stroke="{OR}" stroke-width="2.4" stroke-linejoin="round"/>'
    f'<circle cx="{tip_p[0]:.1f}" cy="{tip_p[1]:.1f}" r="5" fill="{OR}" stroke="#1b1e21" stroke-width="1.5"/>'
    f'</svg>'
)
card1 = (
    '<div class="slide">'
    '<div class="ctx"><span>Part 1 · Face</span><span>Push/Pull 1</span></div>'
    '<div class="row">Mode<div class="seg"><div class="sel">Push / Pull</div><div>Move face</div></div></div>'
    '<div style="font-size:11px;color:var(--dim);margin-top:6px">Face</div>'
    f'<span class="pk"><i style="background:{TQ}"></i>Extrude 1 · top face <u>✕</u></span>'
    + row('Distance', '+8.00', True, 'mm')
    + '<div class="res">Adds timeline row <b>Push/Pull 1</b>.<br>Adjacent side walls extend cleanly with the face.</div>'
    + '<div class="dbtns"><div class="no">✗ Cancel</div><div class="ok">✓ OK</div></div></div>'
)
f1 = pg(
    part_svg('lit', OBLIQUE, S, C),
    tint_box((-40, -25, 12, 40, 13, 20)),
    arrow1,
    chip(tip_p[0] + 16, tip_p[1] - 32, '<b style="color:#ff8a3d">+8.00 mm</b> · normal'),
    card1,
    pill('Bracket · <b>Push / Pull</b> · Extrude 1 top face · +8.00 mm'),
    left_rail_live('part'), right_rail_live('part', on=''), SLIDERS, cube_block(OBLIQUE, 'Persp'), TRIAD, tabs(),
    dnote(380, 110, 1, 'One tool with a Mode switch: <b>Push / Pull</b> offsets faces along their normal; <b>Move face</b> translates with the 3D gizmo (DE1).'),
    dnote(890, 150, 2, 'Live preview draws the offset volume in translucent turquoise over the unchanged solid; one ✓ OK creates one timeline row (DE2).'),
)
write(HERE, 'direct-edit-01-face-push-pull', f1)

# 02: Imported mesh direct edit + broken-reference recovery banner
banner2 = (
    '<div class="banner">'
    '<span style="color:#ff8a3d;font-weight:700">⚠ Broken reference</span>'
    '<span style="color:#d9c2b2">Push/Pull 1: original face missing after upstream change</span>'
    '<span class="abtn">Re-pick face</span></div>'
)
card2 = (
    '<div class="slide">'
    '<div class="ctx"><span>Imported STL</span><span>Direct edit</span></div>'
    '<div class="row">Mode<div class="seg"><div class="sel">Push / Pull</div><div>Move face</div></div></div>'
    '<div style="font-size:11px;color:var(--dim);margin-top:6px">Region</div>'
    f'<span class="pk" style="border-color:#ff8a3d88"><i style="background:{OR}"></i>Coplanar patch · 24 tris <u>✕</u></span>'
    + row('Distance', '+4.00', True, 'mm')
    + '<div class="res">Imported mesh edit · one undo step (no timeline row).</div>'
    + '<div class="dbtns"><div class="no">✗ Cancel</div><div class="ok">✓ OK</div></div></div>'
)
mesh_ov = tint_box((-40, 13, 12, 40, 25, 66), col=OR, op=.18)
f2 = pg(
    part_svg('flat', OBLIQUE, S, C),
    mesh_ov,
    banner2,
    card2,
    pill('Imported bracket.stl · <b>Direct edit</b> · coplanar region · +4.00 mm'),
    left_rail_live('part'), right_rail_live('part', on=''), SLIDERS, cube_block(OBLIQUE, 'Persp'), TRIAD, tabs(active='Part 1'),
    dnote(380, 118, 1, 'Imported STL / 3MF meshes use the same Push / Pull card on coplanar triangle patches without requiring timeline history (DE2).'),
    dnote(890, 150, 2, 'If an upstream solid edit removes a referenced face, the last good solid stays intact and offers <b>Re-pick face</b> (DE3).'),
)
write(HERE, 'direct-edit-02-imported-mesh-edit', f2)
