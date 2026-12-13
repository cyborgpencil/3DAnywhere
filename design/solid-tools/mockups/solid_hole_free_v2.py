# Desktop 1280 x 720 & inner-screen 752 x 835 mockups for free-placement Part > Hole
# (no forced face pre-selection, live cyan 3D ghost cylinder, reference + offset, 2nd reference + flip side,
# and face-rotation matching on angled and rotated bodies).
# Uses design/mockup-kit, mesh_kit.py, and spb2_kit.py (read-only).
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
MOCKUP_KIT = os.path.abspath(os.path.join(HERE, '..', '..', 'mockup-kit'))
SPB2_MOCKUPS = os.path.abspath(os.path.join(HERE, '..', '..', 'sketch-part-batch2', 'mockups'))
sys.path.insert(0, HERE)
sys.path.insert(0, MOCKUP_KIT)
sys.path.insert(0, SPB2_MOCKUPS)

from desktop_kit import (  # noqa: E402
    CURSOR,
    H,
    I,
    LIT_BG,
    OBLIQUE,
    TRIAD,
    W,
    box,
    btn,
    cube_block,
    grid_svg,
    left_rail_live,
    part_svg,
    proj,
    right_rail_live,
    right_slider,
    tabs,
)
from mesh_kit import pg as _pg  # noqa: E402
from spb2_kit import INNER_CSS, inner_pg, note  # noqa: E402

TQ = '#2ec4c6'
OR = '#ff8a3d'
GN = '#6ee7b7'
RD = '#e5534b'

EXTRA_CSS = '''
.slide{width:274px}
.fw{display:flex;margin:4px 0 7px}.fw div{flex:1;text-align:center;white-space:nowrap}
.hbtn{display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;border-radius:8px;border:1px solid var(--line);background:var(--bg);color:var(--dim);font-size:10px;font-weight:700;margin-left:4px}
.rchip{display:inline-flex;align-items:center;gap:6px;padding:4px 8px;border-radius:8px;background:var(--bg);border:1px solid var(--tq);font-size:11.5px;color:var(--txt)}
.rchip.r2{border-color:#6ee7b7}
.rchip i{width:8px;height:8px;border-radius:4px;display:inline-block}
.rbtn{padding:4px 8px;border-radius:8px;background:var(--bg);border:1px solid var(--line);font-size:11px;color:var(--txt);white-space:nowrap}
.rbtn.on{border-color:var(--tq);color:var(--tq);background:#2ec4c61a}
.dimtag{position:absolute;background:#14171af2;border:1px solid var(--tq);color:var(--txt);border-radius:999px;padding:3px 9px;font-size:11.5px;font-weight:700;box-shadow:0 4px 12px #000a;white-space:nowrap}
.dimtag.or{border-color:var(--or)}
.dimtag.gn{border-color:#6ee7b7}
.dimtag b{color:var(--tq)}
.dimtag.or b{color:var(--or)}
.dimtag.gn b{color:#6ee7b7}
.resbox{background:var(--bg);border:1px solid var(--line);border-radius:9px;padding:6px 8px;font-size:11px;color:var(--dim);line-height:1.35;margin-top:6px}
.resbox b{color:var(--txt)}
.tchip{height:44px!important;min-height:44px!important;display:flex!important;align-items:center;justify-content:space-between}
'''


def pg(*parts):
    return _pg(*parts, bg=LIT_BG).replace('</style>', EXTRA_CSS + '</style>', 1)


def at(p, s, c):
    x, y, _ = proj(p, OBLIQUE, s, c)
    return x, y


def vadd(a, b):
    return (a[0] + b[0], a[1] + b[1], a[2] + b[2])


def vscale(v, s):
    return (v[0] * s, v[1] * s, v[2] * s)


def vnorm(v):
    l = math.hypot(v[0], v[1], v[2]) or 1.0
    return (v[0] / l, v[1] / l, v[2] / l)


def vcross(a, b):
    return (
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    )


def poly3(pts, s, c, fill, fa, stroke, sw=1.5, dash=None, w=W, h=H):
    q = [proj(p, OBLIQUE, s, c) for p in pts]
    d = f' stroke-dasharray="{dash}"' if dash else ''
    return (
        f'<polygon points="{" ".join(f"{x:.1f},{y:.1f}" for x, y, _ in q)}" '
        f'fill="{fill}" fill-opacity="{fa}" stroke="{stroke}" stroke-width="{sw}"{d} stroke-linejoin="round"/>'
    )


def hole_cylinder_svg(s, c, entry, normal, x_axis, radius, depth, steps=24, fill=TQ, stroke=TQ):
    n = vnorm(normal)
    x = vnorm(x_axis)
    y = vnorm(vcross(n, x))
    top_pts = []
    bot_pts = []
    for i in range(steps):
        t = (i / steps) * 2.0 * math.pi
        off = vadd(vscale(x, math.cos(t) * radius), vscale(y, math.sin(t) * radius))
        tp = vadd(entry, off)
        bp = vadd(tp, vscale(n, -depth))
        top_pts.append(at(tp, s, c))
        bot_pts.append(at(bp, s, c))

    parts = []
    # Side wall strips (cyan translucent sleeve)
    for i in range(steps):
        j = (i + 1) % steps
        quad = [top_pts[i], top_pts[j], bot_pts[j], bot_pts[i]]
        pts_s = ' '.join(f'{px:.1f},{py:.1f}' for px, py in quad)
        parts.append(f'<polygon points="{pts_s}" fill="{fill}" fill-opacity="0.22" stroke="none"/>')

    bot_s = ' '.join(f'{px:.1f},{py:.1f}' for px, py in bot_pts)
    top_s = ' '.join(f'{px:.1f},{py:.1f}' for px, py in top_pts)
    parts.append(
        f'<polygon points="{bot_s}" fill="{fill}" fill-opacity="0.16" stroke="{stroke}" stroke-width="1.3" stroke-dasharray="3 2.5"/>'
    )
    parts.append(
        f'<polygon points="{top_s}" fill="{fill}" fill-opacity="0.35" stroke="#dffafa" stroke-width="2.0"/>'
    )
    # Normal axis centerline
    ax0 = at(vadd(entry, vscale(n, 7)), s, c)
    ax1 = at(vadd(entry, vscale(n, -depth - 4)), s, c)
    parts.append(
        f'<line x1="{ax0[0]:.1f}" y1="{ax0[1]:.1f}" x2="{ax1[0]:.1f}" y2="{ax1[1]:.1f}" stroke="{stroke}" stroke-width="1.6" stroke-dasharray="4 3"/>'
    )
    ec = at(entry, s, c)
    parts.append(f'<circle cx="{ec[0]:.1f}" cy="{ec[1]:.1f}" r="3.6" fill="#fff" stroke="{stroke}" stroke-width="1.8"/>')
    return ''.join(parts)


def shell_desktop(pill_text):
    return [
        f'<div class="pill">{pill_text}</div>',
        left_rail_live('part', on='Hole'),
        right_rail_live('part', on=''),
        right_slider('OFFS', 42, TQ),
        cube_block(OBLIQUE, 'Persp'),
        TRIAD,
        tabs(active='Part 1'),
    ]


def fseg(items, sel):
    return '<div class="seg fw">' + ''.join(
        f'<div class="sel">{t}</div>' if t == sel else f'<div>{t}</div>' for t in items
    ) + '</div>'


def frow(lbl, val, act=False, help_btn=True):
    hb = '<span class="hbtn">?</span>' if help_btn else ''
    return f'<div class="row"><span>{lbl}{hb}</span><div class="field{" act" if act else ""}">{val}</div></div>'


def panel(ctx_l, ctx_r, body, top=60, left=84):
    return (
        f'<div class="slide" style="top:{top}px;left:{left}px">'
        f'<div class="ctx"><span>{ctx_l}</span><span>{ctx_r}</span></div>'
        f'{body}'
        '<div class="dbtns"><div class="no">✗ Cancel</div><div class="ok">✓ OK</div></div>'
        '</div>'
    )


def hole_card_body(face_lbl, ref1_html, ref2_html, res_text, count='1', offset1='12.00 mm', offset2='15.00 mm', show_ref2=True):
    ref2_rows = ''
    if show_ref2:
        ref2_rows = (
            f'<div class="row"><span>2nd Ref</span><div style="display:flex;gap:4px;align-items:center">{ref2_html}</div></div>'
            + frow('2nd Offset', offset2, act=True)
        )
    else:
        ref2_rows = (
            '<div class="row"><span>2nd Ref</span>'
            '<div class="rbtn">+ 2nd Reference</div></div>'
        )
    return (
        fseg(['Simple', "C'bore", "C'sink"], 'Simple')
        + frow('Diameter', '6.40 mm')
        + '<div class="row"><span>Depth<span class="hbtn">?</span></span>' + fseg(['Through', 'Distance'], 'Through') + '</div>'
        + frow('Count', count)
        + f'<div class="row"><span>Reference<span class="hbtn">?</span></span><div style="display:flex;gap:4px;align-items:center;flex-wrap:wrap;justify-content:flex-end">{ref1_html}</div></div>'
        + frow('Offset', offset1)
        + ref2_rows
        + f'<div class="resbox">{res_text}</div>'
    )


# Frame 23: Hover cyan 3D ghost before click (no pre-selection required)
S23, C23 = 6.8, (W * 0.56, H * 0.55)
BOX23 = [box(-22, -16, 0, 22, 16, 16)]
HOV23 = (2, 1, 16)
hp23 = at(HOV23, S23, C23)
ghost23 = hole_cylinder_svg(S23, C23, HOV23, (0, 0, 1), (1, 0, 0), 3.6, 16)
f23 = pg(
    f'<svg style="position:absolute;inset:0" width="{W}" height="{H}">'
    + grid_svg('lit', OBLIQUE, S23, C23)
    + '</svg>',
    part_svg('lit', OBLIQUE, S23, C23, solids=BOX23, grid=False),
    f'<svg style="position:absolute;left:0;top:0;pointer-events:none" width="{W}" height="{H}" fill="none">'
    + ghost23
    + '</svg>',
    f'<div class="dimtag" style="left:{int(hp23[0]) + 18}px;top:{int(hp23[1]) - 36}px"><b>X 2.00 mm</b> · Y 1.00 mm</div>',
    f'<div style="position:absolute;left:{hp23[0]:.1f}px;top:{hp23[1]:.1f}px;pointer-events:none">{CURSOR}</div>',
    *shell_desktop('Part · <b>Hole</b> · hover &amp; click any face (no pre-selection needed)'),
    panel(
        'Part 1',
        'Hole 1',
        hole_card_body(
            'Top face',
            '<div class="rbtn">Select Reference</div>',
            '',
            'Hover any planar or curved face for live cyan <b>3D ghost</b>; click to place or drag to move.',
            show_ref2=False,
        ),
    ),
    note(395, 558, 1, 'Open <strong style="font-weight:700">Part &gt; Hole</strong> anytime with nothing selected; hovering any face previews the cyan 3D cylinder ghost aligned to that face.', 350),
)


# Frame 24: Angled wedge face + rotated body (hole normal matches face rotation)
S24, C24 = 6.2, (W * 0.58, H * 0.56)
# Wedge with 35-deg sloped top face + rotated block on right
# Draw wedge face quad + ghost hole perpendicular to sloped face
SLOPE_RAD = math.radians(32)
SN = (0.0, -math.sin(SLOPE_RAD), math.cos(SLOPE_RAD))
SX = (1.0, 0.0, 0.0)
SY = vcross(SN, SX)
WEDGE_BASE = [box(-38, -14, 0, -6, 10, 14)]
SLOPE_QUAD = [(-38, -14, 14), (-6, -14, 14), (-6, 10, 26), (-38, 10, 26)]
ROT_BLOCK = [(14, -10, 0, 26, 20, 14, None)]
# Rotate second body 28 deg around Z and 20 deg around X for rotated-body visual
def rot_pt(p, pivot, rx_deg, rz_deg):
    x, y, z = p[0] - pivot[0], p[1] - pivot[1], p[2] - pivot[2]
    rx, rz = math.radians(rx_deg), math.radians(rz_deg)
    y1 = y * math.cos(rx) - z * math.sin(rx)
    z1 = y * math.sin(rx) + z * math.cos(rx)
    x2 = x * math.cos(rz) - y1 * math.sin(rz)
    y2 = x * math.sin(rz) + y1 * math.cos(rz)
    return (pivot[0] + x2, pivot[1] + y2, pivot[2] + z1)

RP = (27, 0, 7)
R_TOP = [rot_pt(p, RP, 22, 32) for p in [(14, -10, 14), (40, -10, 14), (40, 10, 14), (14, 10, 14)]]
R_FRT = [rot_pt(p, RP, 22, 32) for p in [(14, -10, 0), (40, -10, 0), (40, -10, 14), (14, -10, 14)]]
R_SIDE = [rot_pt(p, RP, 22, 32) for p in [(40, -10, 0), (40, 10, 0), (40, 10, 14), (40, -10, 14)]]
rn_top = vnorm(vcross((R_TOP[1][0] - R_TOP[0][0], R_TOP[1][1] - R_TOP[0][1], R_TOP[1][2] - R_TOP[0][2]),
                      (R_TOP[3][0] - R_TOP[0][0], R_TOP[3][1] - R_TOP[0][1], R_TOP[3][2] - R_TOP[0][2])))
rx_top = vnorm((R_TOP[1][0] - R_TOP[0][0], R_TOP[1][1] - R_TOP[0][1], R_TOP[1][2] - R_TOP[0][2]))
r_center = ((R_TOP[0][0] + R_TOP[2][0]) * 0.5, (R_TOP[0][1] + R_TOP[2][1]) * 0.5, (R_TOP[0][2] + R_TOP[2][2]) * 0.5)

SLOPE_N = vnorm(vcross(
    (SLOPE_QUAD[1][0] - SLOPE_QUAD[0][0], SLOPE_QUAD[1][1] - SLOPE_QUAD[0][1], SLOPE_QUAD[1][2] - SLOPE_QUAD[0][2]),
    (SLOPE_QUAD[3][0] - SLOPE_QUAD[0][0], SLOPE_QUAD[3][1] - SLOPE_QUAD[0][1], SLOPE_QUAD[3][2] - SLOPE_QUAD[0][2]),
))
s_mid = (-22, -2, 20)
s_p2 = (-12, -2, 20)
g24_a = hole_cylinder_svg(S24, C24, s_mid, SLOPE_N, (1, 0, 0), 2.8, 13)
g24_b = hole_cylinder_svg(S24, C24, s_p2, SLOPE_N, (1, 0, 0), 2.8, 13)
g24_rot = hole_cylinder_svg(S24, C24, r_center, rn_top, rx_top, 3.2, 14, fill='#6ee7b7', stroke='#6ee7b7')
p24_s = at(s_mid, S24, C24)
p24_r = at(r_center, S24, C24)

f24 = pg(
    f'<svg style="position:absolute;inset:0" width="{W}" height="{H}">'
    + grid_svg('lit', OBLIQUE, S24, C24)
    + '</svg>',
    part_svg('lit', OBLIQUE, S24, C24, solids=WEDGE_BASE, grid=False),
    f'<svg style="position:absolute;left:0;top:0;pointer-events:none" width="{W}" height="{H}" fill="none">'
    + poly3(SLOPE_QUAD, S24, C24, TQ, 0.16, TQ, 1.8)
    + g24_a + g24_b
    + poly3(R_FRT, S24, C24, '#3a4046', 0.92, '#7d8590', 1.4)
    + poly3(R_SIDE, S24, C24, '#32383e', 0.92, '#7d8590', 1.4)
    + poly3(R_TOP, S24, C24, '#4c545d', 0.92, TQ, 1.8)
    + g24_rot
    + '</svg>',
    f'<div class="dimtag" style="left:{int(p24_s[0]) - 65}px;top:{int(p24_s[1]) - 68}px"><b>Angled face normal</b> · 2 holes</div>',
    f'<div class="dimtag gn" style="left:{int(p24_r[0]) - 55}px;top:{int(p24_r[1]) - 66}px"><b>Rotated body normal</b></div>',
    *shell_desktop('Part · <b>Hole</b> · axis &amp; pattern follow face rotation'),
    panel(
        'Part 1',
        'Hole 2',
        hole_card_body(
            'Angled top face',
            '<div class="rchip"><i style="background:var(--tq)"></i>Front edge <u>✕</u></div><div class="rbtn">⇄ Flip</div>',
            '',
            'Hole axis &amp; spacing follow exact face normal on <b>angled, tilted, vertical, underside &amp; rotated bodies</b>.',
            count='2',
            offset1='8.00 mm',
            show_ref2=False,
        ),
    ),
    note(395, 560, 2, 'Cutter axis, counterbore/countersink &amp; multi-hole spacing axes match the exact selected face orientation.', 350),
)


# Frame 25: 1st & 2nd Reference + Flip side + non-overlapping callouts + friendly names
S25, C25 = 6.8, (W * 0.57, H * 0.55)
BOX25 = [box(-22, -16, 0, 22, 16, 16)]
H25_A = (-10, -4, 16)
H25_B = (6, -4, 16)
E_FRONT = [(-22, -16, 16), (22, -16, 16)]
E_LEFT = [(-22, -16, 16), (-22, 16, 16)]
REF1_F = (-10, -16, 16)
REF2_F = (-22, -4, 16)
p_ef0, p_ef1 = at(E_FRONT[0], S25, C25), at(E_FRONT[1], S25, C25)
p_el0, p_el1 = at(E_LEFT[0], S25, C25), at(E_LEFT[1], S25, C25)
p_r1f = at(REF1_F, S25, C25)
p_r2f = at(REF2_F, S25, C25)
p_ha = at(H25_A, S25, C25)
p_hb = at(H25_B, S25, C25)

f25 = pg(
    f'<svg style="position:absolute;inset:0" width="{W}" height="{H}">'
    + grid_svg('lit', OBLIQUE, S25, C25)
    + '</svg>',
    part_svg('lit', OBLIQUE, S25, C25, solids=BOX25, grid=False),
    f'<svg style="position:absolute;left:0;top:0;pointer-events:none" width="{W}" height="{H}" fill="none">'
    + hole_cylinder_svg(S25, C25, H25_A, (0, 0, 1), (1, 0, 0), 3.2, 16)
    + hole_cylinder_svg(S25, C25, H25_B, (0, 0, 1), (1, 0, 0), 3.2, 16)
    + f'<line x1="{p_ef0[0]:.1f}" y1="{p_ef0[1]:.1f}" x2="{p_ef1[0]:.1f}" y2="{p_ef1[1]:.1f}" stroke="{OR}" stroke-width="3.2" stroke-linecap="round"/>'
    + f'<line x1="{p_el0[0]:.1f}" y1="{p_el0[1]:.1f}" x2="{p_el1[0]:.1f}" y2="{p_el1[1]:.1f}" stroke="{GN}" stroke-width="3.2" stroke-linecap="round"/>'
    + f'<line x1="{p_r1f[0]:.1f}" y1="{p_r1f[1]:.1f}" x2="{p_ha[0]:.1f}" y2="{p_ha[1]:.1f}" stroke="{OR}" stroke-width="2" stroke-dasharray="4 3"/>'
    + f'<line x1="{p_r2f[0]:.1f}" y1="{p_r2f[1]:.1f}" x2="{p_ha[0]:.1f}" y2="{p_ha[1]:.1f}" stroke="{GN}" stroke-width="2" stroke-dasharray="4 3"/>'
    + f'<line x1="{p_ha[0]:.1f}" y1="{p_ha[1]:.1f}" x2="{p_hb[0]:.1f}" y2="{p_hb[1]:.1f}" stroke="{TQ}" stroke-width="1.8" stroke-dasharray="4 3"/>'
    + '</svg>',
    f'<div class="dimtag or" style="left:{int((p_r1f[0] + p_ha[0]) * 0.5) - 24}px;top:{int((p_r1f[1] + p_ha[1]) * 0.5) + 18}px"><b>Ref 1:</b> 12.00 mm</div>',
    f'<div class="dimtag gn" style="left:{int(p_r2f[0]) - 118}px;top:{int((p_r2f[1] + p_ha[1]) * 0.5) - 18}px"><b>Ref 2:</b> 12.00 mm</div>',
    f'<div class="dimtag" style="left:{int(p_hb[0]) + 18}px;top:{int(p_hb[1]) - 36}px"><b>Spacing:</b> 16.00 mm</div>',
    *shell_desktop('Part · <b>Hole</b> · Ref Front edge (12.00 mm) · Ref2 Left edge (12.00 mm)'),
    panel(
        'Part 1',
        'Hole 1',
        hole_card_body(
            'Top face',
            '<div class="rchip"><i style="background:var(--or)"></i>Front edge <u>✕</u></div><div class="rbtn on">⇄ Flip</div>',
            '<div class="rchip r2"><i style="background:#6ee7b7"></i>Left edge <u>✕</u></div><div class="rbtn">⇄ Flip</div>',
            '<b>2 holes</b> on Top face · center-to-reference offsets stay clear without label overlap.',
            count='2',
            offset1='12.00 mm',
            offset2='12.00 mm',
            show_ref2=True,
        ),
    ),
    note(395, 560, 3, 'Friendly reference names (Front edge, Left edge, Hole 1 center), Flip side, optional + 2nd Reference &amp; non-overlapping badges.', 360),
)


# Frame 26: Inner screen (752 x 835 at 3x) crease-safe left pane + >= 44 px targets
S26, C26 = 4.9, (566.0, 420.0)
BOX26 = [box(-18, -14, 0, 18, 14, 14)]
H26 = (-4, -2, 14)
p26_h = at(H26, S26, C26)
p26_e0, p26_e1 = at((-18, -14, 14), S26, C26), at((18, -14, 14), S26, C26)
p26_f = at((-4, -14, 14), S26, C26)
inner_left = (
    '<div class="rail l">'
    + btn('extrude', 'Extrude')
    + btn('fillet', 'Fillet')
    + btn('hole', 'Hole', 'on')
    + btn('split', 'Split')
    + '<div class="spacer"></div>'
    + btn('feat', 'Features')
    + '</div>'
)
inner_right = (
    '<div class="rail r">'
    + btn('sel', 'Select')
    + btn('move', 'Move')
    + btn('meas', 'Measure')
    + btn('snap', 'Snap')
    + '<div class="spacer"></div>'
    + btn('undo', 'Undo')
    + btn('gear', 'Settings')
    + '</div>'
)
inner_panel26 = (
    '<div class="card" style="left:82px;top:56px;width:274px">'
    '<div style="display:flex;justify-content:space-between;font-size:11px;color:var(--dim)"><span>Part 1</span><span>Hole 1</span></div>'
    '<div style="display:flex;background:var(--bg);border-radius:9px;padding:3px;gap:3px;font-size:11px">'
    '<div style="flex:1;min-height:40px;display:flex;align-items:center;justify-content:center;background:var(--panel2);border-radius:7px;color:var(--tq);font-weight:700">Simple</div>'
    '<div style="flex:1;min-height:40px;display:flex;align-items:center;justify-content:center;color:var(--dim)">C\'bore</div>'
    '<div style="flex:1;min-height:40px;display:flex;align-items:center;justify-content:center;color:var(--dim)">C\'sink</div>'
    '</div>'
    '<div class="tbtn tchip"><span>Diameter</span><b>6.40 mm</b></div>'
    '<div class="tbtn tchip" style="border-color:var(--tq)"><span>Ref 1: Front edge</span><span style="color:var(--dim)">✕</span></div>'
    '<div style="display:grid;grid-template-columns:1fr auto;gap:6px">'
    '<div class="tbtn tchip"><span>Offset</span><b>12.00 mm</b></div>'
    '<div class="tbtn tchip" style="padding:0 12px;border-color:var(--tq);color:var(--tq)">⇄ Flip</div>'
    '</div>'
    '<div class="tbtn tchip" style="justify-content:center">+ 2nd Reference</div>'
    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">'
    '<div class="tbtn tchip" style="justify-content:center">✗ Cancel</div>'
    '<div class="tbtn tchip pri" style="justify-content:center">✓ OK</div>'
    '</div>'
    '</div>'
)
inner_tabs = (
    '<div class="tabs"><div class="tab sel">Part 1</div><div class="tab">+</div>'
    '<div style="flex:1"></div><div class="tab">Files · Part</div></div>'
)
f26 = inner_pg(
    '<style>' + INNER_CSS + EXTRA_CSS + '</style>'
    + f'<svg style="position:absolute;inset:0" width="752" height="835">'
    + grid_svg('lit', OBLIQUE, S26, C26)
    + '</svg>'
    + part_svg('lit', OBLIQUE, S26, C26, solids=BOX26, grid=False)
    + '<svg style="position:absolute;left:0;top:0;pointer-events:none" width="752" height="835" fill="none">'
    + hole_cylinder_svg(S26, C26, H26, (0, 0, 1), (1, 0, 0), 3.2, 14)
    + f'<line x1="{p26_e0[0]:.1f}" y1="{p26_e0[1]:.1f}" x2="{p26_e1[0]:.1f}" y2="{p26_e1[1]:.1f}" stroke="{OR}" stroke-width="3.0" stroke-linecap="round"/>'
    + f'<line x1="{p26_f[0]:.1f}" y1="{p26_f[1]:.1f}" x2="{p26_h[0]:.1f}" y2="{p26_h[1]:.1f}" stroke="{OR}" stroke-width="2.0" stroke-dasharray="4 3"/>'
    + '</svg>'
    + f'<div class="dimtag or" style="left:{int(p26_h[0]) - 56}px;top:{int(p26_h[1]) - 56}px"><b>Offset:</b> 12.00 mm</div>'
    + '<div class="pill">Part · <b>Hole</b> · Ref Front edge (12.00 mm)</div>'
    + inner_left
    + inner_right
    + '<div class="slider r"><span>OFFS</span><div style="width:4px;height:130px;background:#3a4046;border-radius:2px;position:relative"><div style="position:absolute;bottom:0;left:0;width:4px;height:62px;background:var(--tq);border-radius:2px"></div></div><span>mm</span></div>'
    + inner_panel26
    + inner_tabs
    + note(392, 92, 1, 'Inner-screen Hole card clears the x = 376 crease (82..356 px) with >= 44 px Ref, Flip &amp; + 2nd Reference targets.', 276)
)

FRAMES = {
    'solid-23-hole-hover-ghost-desktop': f23,
    'solid-24-hole-angled-rotated-desktop': f24,
    'solid-25-hole-two-refs-flip-desktop': f25,
    'solid-26-hole-free-inner-screen': f26,
}

if __name__ == '__main__':
    for name, html in FRAMES.items():
        out_path = os.path.join(HERE, f'{name}.html')
        with open(out_path, 'w', encoding='utf-8') as f:
            f.write(html)
        print(out_path)
