# Desktop 1280 x 720 & inner-screen 752 x 835 mockups for on-body Split Face/Plane gizmo & tilt parameters.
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
    pill,
    proj,
    right_rail_live,
    right_slider,
    tabs,
)
from mesh_kit import pg as _pg, seg  # noqa: E402
from spb2_kit import INNER_CSS, inner_pg, note  # noqa: E402

TQ = '#2ec4c6'
OR = '#ff8a3d'
RD = '#e5534b'
GN = '#57ab5a'


def at(p, s, c):
    x, y, _ = proj(p, OBLIQUE, s, c)
    return x, y


def poly3(pts, s, c, fill, fa, stroke, sw=1.6, dash=None, w=W, h=H):
    q = [proj(p, OBLIQUE, s, c) for p in pts]
    d = f' stroke-dasharray="{dash}"' if dash else ''
    return (
        f'<svg style="position:absolute;left:0;top:0;pointer-events:none" width="{w}" height="{h}" fill="none">'
        f'<polygon points="{" ".join(f"{x:.1f},{y:.1f}" for x, y, _ in q)}" '
        f'fill="{fill}" fill-opacity="{fa}" stroke="{stroke}" stroke-width="{sw}"{d} stroke-linejoin="round"/></svg>'
    )

I.update(
    split='<rect x="4" y="5" width="16" height="14" rx="1"/><path d="M12 2v20" stroke-dasharray="3 2.2"/>',
)

EXTRA_CSS = '''
.mlabel{font-size:9.5px;letter-spacing:.6px;text-transform:uppercase;color:var(--dim);font-weight:700;margin:2px 0 2px 4px;align-self:flex-start}
.mdd{width:62px;height:30px;border-radius:9px;background:var(--bg);border:1px solid var(--line);display:flex;align-items:center;justify-content:space-between;padding:0 6px 0 8px;box-sizing:border-box;font-size:11.5px;font-weight:700;color:var(--txt);margin-bottom:4px}
.mdd i{border:4px solid transparent;border-top-color:var(--dim);margin-top:4px}
.slide{width:274px}
.fw{display:flex;margin:4px 0 7px}.fw div{flex:1;text-align:center;white-space:nowrap}
.blk{font-size:11px;color:var(--dim);margin-top:5px}
.pk{display:inline-flex;align-items:center;gap:6px;padding:4px 8px;border-radius:8px;background:var(--bg);border:1px solid var(--line);font-size:12px;color:var(--txt);margin:3px 4px 0 0}
.pk i{width:9px;height:9px;border-radius:5px;display:inline-block}
.pk u{text-decoration:none;color:var(--dim);margin-left:3px}
.qrow{display:grid;grid-template-columns:repeat(3,1fr);gap:5px;margin:6px 0}
.qbtn{height:26px;border-radius:7px;background:var(--bg);border:1px solid var(--line);color:var(--txt);font-size:11px;font-weight:600;display:flex;align-items:center;justify-content:center}
.qbtn.hi{border-color:var(--tq);color:var(--tq)}
.fchip{display:flex;align-items:center;justify-content:space-between;padding:5px 8px;border-radius:8px;background:var(--bg);border:1px solid var(--tq);font-size:12px;color:var(--txt);margin:3px 0 6px}
.fchip u{text-decoration:none;color:var(--dim)}
.lchip{position:absolute;background:#14171af2;border:1px solid var(--or);color:var(--txt);border-radius:999px;padding:4px 10px;font-size:11.5px;font-weight:700;box-shadow:0 4px 12px #000a;white-space:nowrap}
.lchip b{color:var(--or)}
.inset{position:absolute;right:84px;top:62px;width:248px;background:#262a2ef2;border:1px solid var(--line);border-radius:14px;padding:10px 12px;box-shadow:0 8px 22px #000a;font-size:11.5px;display:flex;flex-direction:column;gap:6px}
.inset .ih{font-size:10.5px;font-weight:700;color:var(--tq);text-transform:uppercase;letter-spacing:.45px}
.orow{display:flex;align-items:center;gap:6px;padding:5px 7px;border-radius:8px;background:var(--bg);border:1px solid var(--line);font-size:11.5px;color:var(--txt)}
.orow.sel{border-color:var(--tq);background:#2ec4c618}
.orow i{width:8px;height:8px;border-radius:4px;display:inline-block}
'''


def pg(*parts):
    return _pg(*parts, bg=LIT_BG).replace('</style>', EXTRA_CSS + '</style>', 1)


def fseg(items, sel):
    return '<div class="seg fw">' + ''.join(
        f'<div class="sel">{t}</div>' if t == sel else f'<div>{t}</div>' for t in items
    ) + '</div>'


def frow(label_, value, act=False):
    return f'<div class="row">{label_}<div class="field{" act" if act else ""}">{value}</div></div>'


def panel(ctx_l, ctx_r, body, top=62, left=84):
    return (
        f'<div class="slide" style="top:{top}px;left:{left}px">'
        f'<div class="ctx"><span>{ctx_l}</span><span>{ctx_r}</span></div>'
        f'{body}'
        '<div class="dbtns"><div class="no">✗ Cancel</div><div class="ok">✓ OK</div></div>'
        '</div>'
    )


def shell_desktop(pill_text, on_left='Split', on_right='', slider_val=38):
    return [
        f'<div class="pill">{pill_text}</div>',
        left_rail_live('part', on=on_left),
        right_rail_live('part', on=on_right),
        right_slider('OFFS', slider_val, 'var(--tq)'),
        cube_block(OBLIQUE, 'Persp'),
        TRIAD,
        tabs(active='Part 1'),
    ]


def rot_u_v(pt, cx, cy, cz, u_deg, v_deg):
    x, y, z = pt[0] - cx, pt[1] - cy, pt[2] - cz
    ru = math.radians(u_deg)
    y1 = y * math.cos(ru) - z * math.sin(ru)
    z1 = y * math.sin(ru) + z * math.cos(ru)
    rv = math.radians(v_deg)
    x2 = x * math.cos(rv) + z1 * math.sin(rv)
    z2 = -x * math.sin(rv) + z1 * math.cos(rv)
    return (cx + x2, cy + y1, cz + z2)


def draw_split_gizmo(s, c, origin, normal, u_axis, v_axis, w=W, h=H, active='offset', touch=False):
    ox, oy, oz = origin
    nx, ny, nz = normal
    ux, uy, uz = u_axis
    vx, vy, vz = v_axis
    p_orig = at(origin, s, c)
    p_pos = at((ox + nx * 24, oy + ny * 24, oz + nz * 24), s, c)
    p_neg = at((ox - nx * 24, oy - ny * 24, oz - nz * 24), s, c)

    u_arc = [
        at((ox + (vx * math.sin(a) + nx * math.cos(a)) * 18,
            oy + (vy * math.sin(a) + ny * math.cos(a)) * 18,
            oz + (vz * math.sin(a) + nz * math.cos(a)) * 18), s, c)
        for a in [math.radians(d) for d in range(-45, 46, 9)]
    ]
    v_arc = [
        at((ox + (ux * math.sin(a) + nx * math.cos(a)) * 18,
            oy + (uy * math.sin(a) + ny * math.cos(a)) * 18,
            oz + (uz * math.sin(a) + nz * math.cos(a)) * 18), s, c)
        for a in [math.radians(d) for d in range(-45, 46, 9)]
    ]
    u_knob = u_arc[-1]
    v_knob = v_arc[-1]
    r_grip = 11 if touch else 7
    r_ring = 22 if touch else 10
    hit_ring = (
        f'<circle cx="{p_neg[0]:.1f}" cy="{p_neg[1]:.1f}" r="{r_ring}" fill="#ff8a3d22" stroke="{OR}" stroke-dasharray="3 2"/>'
        if touch else ''
    )
    return (
        f'<svg style="position:absolute;left:0;top:0;pointer-events:none" width="{w}" height="{h}" fill="none">'
        f'<line x1="{p_neg[0]:.1f}" y1="{p_neg[1]:.1f}" x2="{p_pos[0]:.1f}" y2="{p_pos[1]:.1f}" stroke="{OR}" stroke-width="2.4" stroke-dasharray="5 3"/>'
        f'<path d="M{" L".join(f"{x:.1f} {y:.1f}" for x, y in u_arc)}" stroke="{RD}" stroke-width="{"3.2" if active == "tilt-u" else "2.2"}" stroke-linecap="round"/>'
        f'<path d="M{" L".join(f"{x:.1f} {y:.1f}" for x, y in v_arc)}" stroke="{GN}" stroke-width="2.2" stroke-linecap="round"/>'
        f'<circle cx="{p_orig[0]:.1f}" cy="{p_orig[1]:.1f}" r="5" fill="#fff" stroke="{TQ}" stroke-width="2"/>'
        f'<circle cx="{p_pos[0]:.1f}" cy="{p_pos[1]:.1f}" r="{r_grip}" fill="{OR}" stroke="#0d1f20" stroke-width="2"/>'
        f'<circle cx="{p_neg[0]:.1f}" cy="{p_neg[1]:.1f}" r="{r_grip + 1}" fill="{"#ffd166" if active == "offset" else OR}" stroke="#0d1f20" stroke-width="2"/>'
        + hit_ring
        + f'<circle cx="{u_knob[0]:.1f}" cy="{u_knob[1]:.1f}" r="{r_grip - 1}" fill="{RD}" stroke="#0d1f20" stroke-width="1.8"/>'
        + f'<circle cx="{v_knob[0]:.1f}" cy="{v_knob[1]:.1f}" r="{r_grip - 1}" fill="{GN}" stroke="#0d1f20" stroke-width="1.8"/>'
        + '</svg>'
    ), p_neg, u_knob


# ==============================================================================
# solid-20-split-face-gizmo (1280 x 720): preselected top face -> on-body Face gizmo
# ==============================================================================
S20, C20 = 4.5, (690, 420)
BOX20 = [box(-36, -24, 0, 36, 24, 24)]
TOP_FACE_20 = [(-36, -24, 24), (36, -24, 24), (36, 24, 24), (-36, 24, 24)]
MOVED_FACE_20 = [(-48, -34, 16), (48, -34, 16), (48, 34, 16), (-48, 34, 16)]
PREVIEW_TOP_20 = [box(-36, -24, 16, 36, 24, 24)]
PREVIEW_BOT_20 = [box(-36, -24, 0, 36, 24, 16)]

gizmo20, pneg20, _ = draw_split_gizmo(
    S20, C20, (0, 0, 16), (0, 0, 1), (1, 0, 0), (0, 1, 0), active='offset'
)
panel20_body = (
    '<div class="blk">Body to split</div>'
    '<span class="pk" style="border-color:var(--tq)"><i style="background:#2ec4c6"></i>Body 1 <u>✕</u></span>'
    '<div class="blk">Splitting tool</div>'
    + fseg(['Axis', 'Face', 'Sketch', 'Body'], 'Face')
    + '<div class="blk">Splitting face</div>'
    + '<div class="fchip"><span>Extrude 1 · top face</span><u>✕</u></div>'
    + frow('Offset', '−8.00 mm', True)
    + '<div class="qrow"><div class="qbtn hi">Center</div><div class="qbtn">Flip</div><div class="qbtn">Reset</div></div>'
    + frow('Tilt U', '0.0°')
    + frow('Tilt V', '0.0°')
    + '<div class="row">Keep' + seg(['Both', 'A', 'B'], 'Both') + '</div>'
    + '<div class="res">Bodies <b>1 → 2</b><br><b style="color:#2ec4c6">A</b> 27,648 mm³ · <b style="color:#ff8a3d">B</b> 55,296 mm³</div>'
)
f20 = pg(
    grid_svg('lit', OBLIQUE, S20, C20),
    part_svg('lit', OBLIQUE, S20, C20, solids=BOX20, grid=False),
    part_svg('lit', OBLIQUE, S20, C20, solids=PREVIEW_TOP_20, ghost=True, grid=False),
    part_svg('lit', OBLIQUE, S20, C20, solids=PREVIEW_BOT_20, ghost=True, grid=False),
    poly3(TOP_FACE_20, S20, C20, 'none', 0, '#e9ecef', 1.4, dash='5 3'),
    poly3(MOVED_FACE_20, S20, C20, TQ, .24, TQ, 2.0),
    gizmo20,
    f'<div class="lchip" style="left:{int(pneg20[0]) + 14}px;top:{int(pneg20[1]) - 10}px"><b>Offset</b> −8.00 mm</div>',
    CURSOR.format(int(pneg20[0]) + 2, int(pneg20[1]) + 2),
    panel('Part 1', 'Split 1', panel20_body),
    *shell_desktop('Bracket · Part · <b>Split body</b> · Face · Extrude 1 top face − 8.00 mm', slider_val=34),
    note(890, 140, 1, 'Preselecting a planar face opens Split in <strong style="font-weight:700">Face</strong> mode on that same body with the face bound.', 270),
    note(890, 290, 2, 'Drag the orange normal arrows to slide the transparent cutting plane, or click <strong style="font-weight:700">Center</strong> to snap to body mid-plane.', 275),
    note(385, 535, 3, 'Red/green arc handles and <strong style="font-weight:700">Tilt U / V</strong> inputs angle the transparent face directly on the body.', 280),
)

# ==============================================================================
# solid-21-split-face-tilted-cut (1280 x 720): tilted Face cut + applied cut result inset
# ==============================================================================
S21, C21 = 4.5, (660, 425)
TILTED_FACE_21 = [rot_u_v(p, 0, 0, 12, 15, 0) for p in [(-48, -34, 12), (48, -34, 12), (48, 34, 12), (-48, 34, 12)]]
ru15 = math.radians(15)
N21 = (0, -math.sin(ru15), math.cos(ru15))
V21 = (0, math.cos(ru15), math.sin(ru15))
gizmo21, _, uknob21 = draw_split_gizmo(
    S21, C21, (0, 0, 12), N21, (1, 0, 0), V21, active='tilt-u'
)
panel21_body = (
    '<div class="blk">Body to split</div>'
    '<span class="pk" style="border-color:var(--tq)"><i style="background:#2ec4c6"></i>Body 1 <u>✕</u></span>'
    '<div class="blk">Splitting tool</div>'
    + fseg(['Axis', 'Face', 'Sketch', 'Body'], 'Face')
    + '<div class="blk">Splitting face</div>'
    + '<div class="fchip"><span>Extrude 1 · top face</span><u>✕</u></div>'
    + frow('Offset', '−12.00 mm')
    + '<div class="qrow"><div class="qbtn">Center</div><div class="qbtn">Flip</div><div class="qbtn">Reset</div></div>'
    + frow('Tilt U', '15.0°', True)
    + frow('Tilt V', '0.0°')
    + '<div class="row">Keep' + seg(['Both', 'A', 'B'], 'Both') + '</div>'
    + '<div class="res">Bodies <b>1 → 2</b><br><b style="color:#2ec4c6">A</b> 41,472 mm³ · <b style="color:#ff8a3d">B</b> 41,472 mm³</div>'
)
result_inset_21 = (
    '<div class="inset">'
    '<div class="ih">After ✓ OK · Result cut (Select)</div>'
    '<div class="orow sel"><i style="background:#2ec4c6"></i><span>Body 1</span><span style="margin-left:auto;color:var(--dim)">41,472 mm³</span></div>'
    '<div class="orow"><i style="background:#ff8a3d"></i><span>Body 1 (2)</span><span style="margin-left:auto;color:var(--dim)">41,472 mm³</span></div>'
    '<div style="font-size:11px;color:var(--dim);line-height:1.35">Angled cut splits Body 1 cleanly along the tilted face; double-click <b>Split 1</b> to adjust offset or tilt.</div>'
    '</div>'
)
f21 = pg(
    grid_svg('lit', OBLIQUE, S21, C21),
    part_svg('lit', OBLIQUE, S21, C21, solids=BOX20, grid=False),
    poly3(TOP_FACE_21 := TOP_FACE_20, S21, C21, 'none', 0, '#e9ecef', 1.2, dash='5 3'),
    poly3(TILTED_FACE_21, S21, C21, TQ, .28, TQ, 2.2),
    gizmo21,
    f'<div class="lchip" style="left:{int(uknob21[0]) + 12}px;top:{int(uknob21[1]) - 18}px;border-color:{RD}"><b>Tilt U</b> 15.0°</div>',
    CURSOR.format(int(uknob21[0]) + 2, int(uknob21[1]) + 2),
    panel('Part 1', 'Split 1', panel21_body),
    result_inset_21,
    *shell_desktop('Bracket · Part · <b>Split body</b> · Face · top face − 12.00 mm · U 15.0°', slider_val=42),
    note(890, 260, 1, 'Tilted cutting plane updates the live turquoise split preview and A/B volumes before apply.', 260),
    note(890, 385, 2, 'Enter / OK cuts Body 1 into two independent solid bodies and returns to Select.', 260),
)

# ==============================================================================
# solid-22-split-face-inner-screen (752 x 835): inner screen crease-safe
# ==============================================================================
S22, C22 = 3.4, (545, 420)
gizmo22, pneg22, _ = draw_split_gizmo(
    S22, C22, (0, 0, 16), (0, 0, 1), (1, 0, 0), (0, 1, 0), w=752, h=835, active='offset', touch=True
)
inner_left = (
    '<div class="rail l"><div class="mdd">Part ▾</div>'
    + btn('extrude', 'Extrude')
    + btn('revolve', 'Revolve')
    + btn('fillet', 'Fillet')
    + btn('hole', 'Hole')
    + btn('boolean', 'Boolean')
    + btn('split', 'Split', 'on')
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
    + btn('redo', 'Redo')
    + btn('gear', 'Settings')
    + '</div>'
)
inner_panel22 = (
    '<div class="card" style="left:84px;top:58px;width:258px">'
    '<div style="display:flex;justify-content:space-between;font-size:11px;color:var(--dim)"><span>Part 1</span><span>Split 1</span></div>'
    '<div class="tbtn" style="min-height:44px"><span><i style="display:inline-block;width:8px;height:8px;border-radius:4px;background:#2ec4c6;margin-right:6px"></i>Body 1</span><span style="color:var(--dim)">✕</span></div>'
    '<div style="display:flex;background:var(--bg);border-radius:9px;padding:3px;gap:3px;font-size:11px">'
    '<div style="flex:1;min-height:38px;display:flex;align-items:center;justify-content:center;color:var(--dim)">Axis</div>'
    '<div style="flex:1;min-height:38px;display:flex;align-items:center;justify-content:center;background:var(--panel2);border-radius:7px;color:var(--tq);font-weight:700">Face</div>'
    '<div style="flex:1;min-height:38px;display:flex;align-items:center;justify-content:center;color:var(--dim)">Sketch</div>'
    '<div style="flex:1;min-height:38px;display:flex;align-items:center;justify-content:center;color:var(--dim)">Body</div>'
    '</div>'
    '<div class="tbtn" style="border-color:var(--tq)"><span>Extrude 1 · top face</span><span style="color:var(--dim)">✕</span></div>'
    '<div class="tbtn" style="border-color:var(--tq)"><span>Offset</span><b>−8.00 mm</b></div>'
    '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px">'
    '<div class="tbtn" style="justify-content:center;padding:0;border-color:var(--tq);color:var(--tq)">Center</div>'
    '<div class="tbtn" style="justify-content:center;padding:0">Flip</div>'
    '<div class="tbtn" style="justify-content:center;padding:0">Reset</div>'
    '</div>'
    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">'
    '<div class="tbtn"><span>Tilt U</span><b>0.0°</b></div>'
    '<div class="tbtn"><span>Tilt V</span><b>0.0°</b></div>'
    '</div>'
    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">'
    '<div class="tbtn" style="justify-content:center">✗ Cancel</div>'
    '<div class="tbtn pri" style="justify-content:center">✓ OK</div>'
    '</div>'
    '</div>'
)
inner_tabs = (
    '<div class="tabs"><div class="tab sel">Part 1</div><div class="tab">+</div>'
    '<div style="flex:1"></div><div class="tab">Files · Bracket</div></div>'
)
f22 = inner_pg(
    '<style>' + INNER_CSS + EXTRA_CSS + '</style>'
    + f'<svg style="position:absolute;inset:0" width="752" height="835">'
    + grid_svg('lit', OBLIQUE, S22, C22)
    + '</svg>'
    + part_svg('lit', OBLIQUE, S22, C22, solids=BOX20, grid=False)
    + part_svg('lit', OBLIQUE, S22, C22, solids=PREVIEW_TOP_20, ghost=True, grid=False)
    + poly3(TOP_FACE_20, S22, C22, 'none', 0, '#e9ecef', 1.2, dash='5 3', w=752, h=835)
    + poly3(MOVED_FACE_20, S22, C22, TQ, .24, TQ, 2.0, w=752, h=835)
    + gizmo22
    + f'<div class="lchip" style="left:{int(pneg22[0]) - 54}px;top:{int(pneg22[1]) + 22}px"><b>Offset</b> −8.00 mm</div>'
    + '<div class="pill">Part · <b>Split</b> · Face − 8.00 mm</div>'
    + inner_left
    + inner_right
    + '<div class="slider r"><span>OFFS</span><div style="width:4px;height:130px;background:#3a4046;border-radius:2px;position:relative"><div style="position:absolute;bottom:0;left:0;width:4px;height:52px;background:var(--tq);border-radius:2px"></div></div><span>mm</span></div>'
    + inner_panel22
    + inner_tabs
    + note(392, 96, 1, 'Card stays left of the x = 376 crease (84..342 px) with 44 px targets and Cancel / OK always visible.', 260)
    + note(392, 600, 2, 'Body and 44 px touch gizmo grips stay unobstructed on the right half beside the OFFS slider.', 260)
)

FRAMES = {
    'solid-20-split-face-gizmo': f20,
    'solid-21-split-face-tilted-cut': f21,
    'solid-22-split-face-inner-screen': f22,
}

if __name__ == '__main__':
    for name, html in FRAMES.items():
        out_path = os.path.join(HERE, f'{name}.html')
        with open(out_path, 'w', encoding='utf-8') as f:
            f.write(html)
        print(out_path)
