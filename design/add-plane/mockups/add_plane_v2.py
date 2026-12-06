# Add plane on the desktop (1280 x 720): offset from plane/face, angled from a hinge edge,
# Outliner + New sketch picker (superseding sketch-16 "coming later"), and face-follow / fixed-placement warning.
# Design only (DF1). Reuses design/mockup-kit (desktop_kit.py + sketch_tools_kit.py).
# Usage: python add_plane_v2.py, then python ../../mockup-kit/render_v2.py --size 1280x720 --scale 1 plane-0*.html
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'mockup-kit'))
from desktop_kit import *  # noqa: F401,F403
from sketch_tools_kit import EXTRA_CSS, note, row, srow  # noqa: E402

TQ = '#2ec4c6'
OR = '#ff8a3d'
WARN = '#e3b341'
GEO = '#e9ecef'
OFF_PART = ('Shell', 'Pattern')

CSS_AP = EXTRA_CSS + '''
.mlabel{font-size:9.5px;letter-spacing:.6px;text-transform:uppercase;color:var(--dim);font-weight:700;margin:2px 0 2px 4px;align-self:flex-start}
.mdd{width:62px;height:30px;border-radius:9px;background:var(--bg);border:1px solid var(--line);display:flex;align-items:center;justify-content:space-between;padding:0 6px 0 8px;box-sizing:border-box;font-size:11.5px;font-weight:700;color:var(--txt);margin-bottom:4px}
.mdd i{border:4px solid transparent;border-top-color:var(--dim);margin-top:4px}
.slide{position:absolute;left:84px;top:62px;width:282px;background:#262a2ed9;backdrop-filter:blur(8px);border:1px solid var(--line);border-radius:16px;padding:12px 14px;box-shadow:0 8px 24px #0009;color:var(--txt);font-size:12px}
.ctx{display:flex;justify-content:space-between;align-items:center;font-size:11.5px;color:var(--dim);margin-bottom:8px;padding-bottom:6px;border-bottom:1px solid var(--line)}
.ctx b{color:var(--txt);font-weight:700;font-size:12.5px}
.plist{display:flex;flex-wrap:wrap;gap:4px;justify-content:flex-end;max-width:184px}
.pillbtn{padding:4px 8px;border-radius:7px;background:var(--bg);border:1px solid var(--line);color:var(--dim);font-size:11px;white-space:nowrap}
.pillbtn.sel{background:#2ec4c622;border-color:var(--tq);color:var(--tq);font-weight:600}
.kbtn{width:26px;height:26px;border-radius:6px;border:1px solid var(--line);background:var(--bg);display:inline-flex;align-items:center;justify-content:center;color:var(--dim);margin-left:5px}
.kbtn svg{width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:1.7}
.flip{width:26px;height:26px;border-radius:6px;border:1px solid var(--line);background:var(--bg);display:inline-flex;align-items:center;justify-content:center;color:var(--txt);margin-left:4px;font-size:12px}
.pk{display:inline-flex;align-items:center;gap:6px;padding:4px 8px;border-radius:8px;background:var(--bg);border:1px solid var(--line);font-size:11.5px;color:var(--txt)}
.pk i{width:8px;height:8px;border-radius:4px;display:inline-block}
.pk u{text-decoration:none;color:var(--dim);margin-left:2px}
.res{margin-top:8px;font-size:11.5px;line-height:1.5;color:var(--dim);background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:7px 9px}
.res b{color:var(--txt);font-weight:700}
.chipx{position:absolute;font-size:11.5px;padding:4px 9px;border-radius:8px;background:#0f1113eb;border:1px solid var(--line);color:var(--txt);white-space:nowrap;box-shadow:0 4px 12px #0009}
.bpanel{position:absolute;right:84px;top:54px;width:302px;display:flex;flex-direction:column;background:#262a2ed9;backdrop-filter:blur(8px);border:1px solid var(--line);border-radius:16px;box-shadow:0 8px 24px #0008;color:var(--txt);font-size:12px}
.bph{display:flex;align-items:center;justify-content:space-between;padding:8px 12px 0;font-size:13px;font-weight:700}
.bpt{display:flex;gap:5px;padding:6px 8px 0}
.bpt span{flex:1;text-align:center;font-size:11px;line-height:13px;padding:3px 2px;color:var(--txt);background:#1b1e2188;border:1px solid var(--line);border-radius:7px}
.bpt span.addp{border-color:var(--tq);color:var(--tq);background:#2ec4c618;font-weight:600}
.bps{margin:6px 8px 0;height:24px;border:1px solid var(--line);border-radius:6px;background:#141619;color:var(--dim);font-size:11.5px;line-height:24px;padding:0 8px}
.bpl{padding:6px 6px 8px}
.brow{display:flex;align-items:center;gap:2px;min-height:26px;border-radius:6px;padding-right:4px}
.brow .bg{width:12px;color:#5d656c;font-size:10px;letter-spacing:-2px}
.brow .bi{width:24px;height:24px;display:flex;align-items:center;justify-content:center;color:var(--dim)}
.brow .bi.on{color:var(--txt)}
.brow .bi.tq{color:var(--tq)}
.brow .bi.warn{color:#e3b341}
.brow .bi svg{width:13px;height:13px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.brow .bn{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px}
.brow.off .bn{opacity:.55}
.brow.sel{background:#1fd1c124}
.brow.warnrow .bn{color:#e3b341}
.brow .tag{flex:none;font-size:9.5px;line-height:14px;padding:0 5px;margin-right:3px;border:1px solid #8b939b80;border-radius:6px;color:#8b939b;white-space:nowrap}
.brow .tag.tq{color:var(--tq);border-color:#2ec4c670}
.brow .tag.warn{color:#e3b341;border-color:#e3b34180}
.menu-h{font-size:10.5px;font-weight:700;color:var(--dim);letter-spacing:.05em;height:24px;display:flex;align-items:center;padding:0 10px}
.cmenu div span.sub{float:right;font-size:11px;color:var(--dim)}
.cmenu .dis span.sub{color:#5d656c}
.cmenu hr{border:none;border-top:1px solid var(--line);margin:4px 2px}
'''

UNLOCK = '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.5-2"/></svg>'
EYE_B = '<svg viewBox="0 0 24 24"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12"/><circle cx="12" cy="12" r="2.5"/></svg>'
EYE_OFF = '<svg viewBox="0 0 24 24"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12"/><circle cx="12" cy="12" r="2.5"/><path d="M4 4l16 16"/></svg>'
PLANE_IC = '<svg viewBox="0 0 24 24"><path d="M4 15l8-8 8 2-8 8z"/></svg>'
KEYPAD_IC = '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M8 9h.01M12 9h.01M16 9h.01M8 13h.01M12 13h.01M16 13h.01M8 17h8"/></svg>'
MENU_IC = '<svg viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16"/></svg>'


def rail(on=''):
    r = left_rail('part', on=on, off=OFF_PART)
    a = r.index('<div class="mode">')
    b = r.index('</div></div>', a) + len('</div></div>')
    return r[:a] + '<div class="mlabel">Mode</div><div class="mdd">Part<i></i></div>' + r[b:]


def pg(*parts, bg=LIT_BG):
    return page(*parts, bg=bg).replace('</style>', CSS_AP + '</style>', 1)


def ap_note(x, y, n, text, w=None):
    return note(x, y, n, text.replace('<b>', '<strong style="font-weight:700">').replace('</b>', '</strong>'), w)


def common(on_right='Select', show_str=True):
    sl = SLIDERS if show_str else SLIDERS.replace('<div class="slider r">', '<div class="slider r" style="display:none">')
    return (
        rail(''),
        right_rail('part', on=on_right, off=('Rotate', 'Scale')),
        sl,
        cube_block(OBLIQUE, 'Persp'),
        TRIAD,
        tabs(),
    )


def svg_wrap(*parts):
    return f'<svg style="position:absolute;left:0;top:0" width="{W}" height="{H}">{"".join(parts)}</svg>'


def plane_sheet(corners, s, c, col=TQ, fa=0.11, dash='6 4', dots=True, sw=1.5):
    P = lambda p: proj(p, OBLIQUE, s, c)
    q = [P(p) for p in corners]
    pts = ' '.join(f'{x:.1f},{y:.1f}' for x, y, _ in q)
    d = f' stroke-dasharray="{dash}"' if dash else ''
    out = [f'<polygon points="{pts}" fill="{col}" fill-opacity="{fa}" stroke="{col}" stroke-width="{sw}"{d} stroke-linejoin="round"/>']
    if dots:
        c0, c1, c2, c3 = corners
        for i in range(1, 5):
            for j in range(1, 4):
                u, v = i / 5.0, j / 4.0
                px = c0[0] * (1 - u) * (1 - v) + c1[0] * u * (1 - v) + c2[0] * u * v + c3[0] * (1 - u) * v
                py = c0[1] * (1 - u) * (1 - v) + c1[1] * u * (1 - v) + c2[1] * u * v + c3[1] * (1 - u) * v
                pz = c0[2] * (1 - u) * (1 - v) + c1[2] * u * (1 - v) + c2[2] * u * v + c3[2] * (1 - u) * v
                sx, sy, _ = P((px, py, pz))
                out.append(f'<circle cx="{sx:.1f}" cy="{sy:.1f}" r="1.2" fill="{col}" fill-opacity=".55"/>')
    return ''.join(out)


def arrow3(a, b, s, c, col=OR, sw=2.4):
    P = lambda p: proj(p, OBLIQUE, s, c)
    p, q = P(a), P(b)
    ang = math.atan2(q[1] - p[1], q[0] - p[0])
    hl, hw = 10, 4.8
    bx, by = q[0] - math.cos(ang) * hl, q[1] - math.sin(ang) * hl
    head = f'{q[0]:.1f},{q[1]:.1f} {bx + math.sin(ang) * hw:.1f},{by - math.cos(ang) * hw:.1f} {bx - math.sin(ang) * hw:.1f},{by + math.cos(ang) * hw:.1f}'
    return (
        f'<line x1="{p[0]:.1f}" y1="{p[1]:.1f}" x2="{bx:.1f}" y2="{by:.1f}" stroke="{col}" stroke-width="{sw}" stroke-linecap="round"/>'
        f'<polygon points="{head}" fill="{col}"/>'
    )


def brow(name, depth, eye=True, tag='', tag_cls='', sel=False, warn_row=False, plane_ic=False):
    t = f'<span class="tag{" " + tag_cls if tag_cls else ""}">{tag}</span>' if tag else ''
    off = ' off' if tag == 'auto-hidden' else ''
    s = ' sel' if sel else ''
    w = ' warnrow' if warn_row else ''
    ic = f'<span class="bi{" warn" if warn_row else " tq"}">{PLANE_IC}</span>' if plane_ic else ''
    return (f'<div class="brow{off}{s}{w}" style="padding-left:{4 + 13 * depth}px"><span class="bg">⋮⋮</span>'
            f'<span class="bi on">{EYE_B if eye else EYE_OFF}</span><span class="bi">{UNLOCK}</span>{ic}'
            f'<span class="bn">{name}</span>{t}<span class="bi">{MENU_IC}</span></div>')


def bpanel(rows):
    return ('<div class="bpanel"><div class="bph"><span>Outliner</span><span style="color:var(--dim);font-size:11px;font-weight:500">✕</span></div>'
            '<div class="bpt"><span>Add folder</span><span>Add component</span><span class="addp">+ Plane</span></div>'
            f'<div class="bps">Search</div><div class="bpl">{"".join(rows)}</div></div>')


# ======================================================================================================================
# plane-01: Add plane card (Offset from XY, XZ, YZ, Plane..., or Selected face) + offset sheet & arrow
# ======================================================================================================================
S1, C1 = 4.2, (730, 420)
P1 = lambda p: proj(p, OBLIQUE, S1, C1)
xy_base = [(-56, -38, 0), (56, -38, 0), (56, 38, 0), (-56, 38, 0)]
pl_off = [(-56, -38, 22), (56, -38, 22), (56, 38, 22), (-56, 38, 22)]
scene1 = svg_wrap(
    grid_svg('lit', OBLIQUE, S1, C1),
    plane_sheet(xy_base, S1, C1, col='#8b939b', fa=0.05, dash='4 4', dots=False, sw=1.1),
    plane_sheet(pl_off, S1, C1, col=TQ, fa=0.14, dash='', dots=True, sw=1.8),
    arrow3((0, 0, 0), (0, 0, 22), S1, C1, col=OR, sw=2.6),
    f'<circle cx="{P1((0, 0, 0))[0]:.1f}" cy="{P1((0, 0, 0))[1]:.1f}" r="3.5" fill="{OR}"/>',
)
card1 = (
    '<div class="slide">'
    '<div class="ctx"><b>Add plane</b><span>Plane 1</span></div>'
    + srow('Mode', ['Offset', 'Angle'], 'Offset')
    + '<div class="row" style="align-items:flex-start;padding-top:4px">'
      '<span style="padding-top:4px">From</span>'
      '<div class="plist">'
      '<div class="pillbtn sel">XY</div>'
      '<div class="pillbtn">XZ</div>'
      '<div class="pillbtn">YZ</div>'
      '<div class="pillbtn">Plane…</div>'
      '<div class="pillbtn">Selected face</div>'
      '</div></div>'
    + '<div class="row">Offset<div style="display:flex;align-items:center"><div class="field act">20.00 mm</div><span class="flip" title="Flip direction">⇅</span><span class="kbtn" title="Show number pad">' + KEYPAD_IC + '</span></div></div>'
    + row('Name', 'Plane 1')
    + '<div class="res">Parallel to <b>XY Plane</b> · offset <b>+20.00 mm</b></div>'
    + '<div class="dbtns"><div class="no">✗ Cancel</div><div class="ok">✓ OK</div></div>'
    '</div>'
)
arr_mid = P1((0, 0, 11))
corn1 = P1((-56, 38, 22))
f1 = pg(
    scene1,
    card1,
    f'<div class="chipx" style="left:{arr_mid[0] + 12:.0f}px;top:{arr_mid[1] - 12:.0f}px;border-color:{OR};color:{OR};font-weight:700">+20.00 mm</div>',
    f'<div class="chipx" style="left:{corn1[0] - 8:.0f}px;top:{corn1[1] - 34:.0f}px;border-color:{TQ}88">Plane 1 · offset 20.00 mm from XY</div>',
    pill('Bracket · <b>Add plane</b> · offset from XY · Enter applies'),
    *common(),
    ap_note(395, 575, 1, 'Offset mode creates a construction plane parallel to XY, XZ, YZ, another construction plane, or a selected planar face.', 315),
    ap_note(810, 95, 2, 'Planes are document nodes (not timeline rows). Creation is one undo step; flip reverses the offset side.', 290),
)
write(HERE, 'plane-01-offset-from-plane', f1)


# ======================================================================================================================
# plane-02: Angle mode: pick a hinge (edge, sketch line, or axis) and angle from reference plane/face
# ======================================================================================================================
S2, C2 = 4.2, (720, 425)
P2 = lambda p: proj(p, OBLIQUE, S2, C2)
# Hinge along front edge of plate: (-40, -25, 12) to (40, -25, 12), rotating 45 deg up into the plate space
ang_rad = math.radians(45.0)
depth_w = 54.0
dy = depth_w * math.cos(ang_rad)
dz = depth_w * math.sin(ang_rad)
hinge_a, hinge_b = (-40, -25, 12), (40, -25, 12)
pl_ang = [(-44, -25, 12), (44, -25, 12), (44, -25 + dy, 12 + dz), (-44, -25 + dy, 12 + dz)]

# Angle arc at x=30 from horizontal reference (12) to 45 deg plane
arc_pts = [P2((30, -25 + 24 * math.cos(math.radians(a)), 12 + 24 * math.sin(math.radians(a)))) for a in range(0, 46, 5)]
arc_d = 'M' + ' L'.join(f'{x:.1f} {y:.1f}' for x, y, _ in arc_pts)
ha, hb = P2(hinge_a), P2(hinge_b)
ref_edge_end = P2((30, -25 + 30, 12))
ref_edge_start = P2((30, -25, 12))

scene2 = svg_wrap(
    f'<path d="M{ha[0]:.1f} {ha[1]:.1f}L{hb[0]:.1f} {hb[1]:.1f}" stroke="{OR}" stroke-width="3.6" stroke-linecap="round"/>',
    plane_sheet(pl_ang, S2, C2, col=TQ, fa=0.16, dash='', dots=True, sw=1.8),
    f'<path d="M{ref_edge_start[0]:.1f} {ref_edge_start[1]:.1f}L{ref_edge_end[0]:.1f} {ref_edge_end[1]:.1f}" stroke="{OR}" stroke-width="1.4" stroke-dasharray="4 3"/>',
    f'<path d="{arc_d}" fill="none" stroke="{OR}" stroke-width="2.2"/>',
)
card2 = (
    '<div class="slide">'
    '<div class="ctx"><b>Add plane</b><span>Plane 2</span></div>'
    + srow('Mode', ['Offset', 'Angle'], 'Angle')
    + '<div class="row">From<span class="pk"><i style="background:#2ec4c6"></i>Extrude 1 · top face</span></div>'
    + '<div class="row">Hinge<span class="pk"><i style="background:#ff8a3d"></i>Extrude 1 · front edge <u>✕</u></span></div>'
    + '<div class="row">Angle<div style="display:flex;align-items:center"><div class="field act">45.0°</div><span class="flip" title="Flip angle">⇅</span><span class="kbtn" title="Show number pad">' + KEYPAD_IC + '</span></div></div>'
    + row('Name', 'Plane 2')
    + '<div class="res">Rotated <b>45.0°</b> around <b>front edge</b> from top face</div>'
    + '<div class="dbtns"><div class="no">✗ Cancel</div><div class="ok">✓ OK</div></div>'
    '</div>'
)
arc_lbl = P2((30, -25 + 28 * math.cos(math.radians(22)), 12 + 28 * math.sin(math.radians(22))))
h_lbl = P2((-40, -25, 12))
pl_lbl = P2((-44, -25 + dy, 12 + dz))
f2 = pg(
    part_svg('lit', OBLIQUE, S2, C2, solids=BRACKET),
    scene2,
    card2,
    f'<div class="chipx" style="left:{arc_lbl[0] + 10:.0f}px;top:{arc_lbl[1] - 12:.0f}px;border-color:{OR};color:{OR};font-weight:700">45.0°</div>',
    f'<div class="chipx" style="left:{h_lbl[0] - 30:.0f}px;top:{h_lbl[1] + 12:.0f}px;border-color:{OR}">Hinge · front edge</div>',
    f'<div class="chipx" style="left:{pl_lbl[0] - 10:.0f}px;top:{pl_lbl[1] - 32:.0f}px;border-color:{TQ}88">Plane 2 · 45.0°</div>',
    pill('Bracket · <b>Add plane</b> · pick a hinge edge, sketch line, or axis · Enter applies'),
    *common(),
    ap_note(395, 575, 1, 'Angle mode rotates around a picked hinge (solid edge, sketch line, or X/Y/Z axis) coplanar with the reference plane or face.', 315),
    ap_note(835, 95, 2, 'Live sheet updates as you type or flip the angle. Enter or ✓ OK creates Plane 2 in one undo step.', 270),
)
write(HERE, 'plane-02-angled-from-edge', f2)


# ======================================================================================================================
# plane-03: Plane 1 in the Outliner + New sketch picker (superseding sketch-16 "coming later")
# ======================================================================================================================
S3, C3 = 4.0, (560, 415)
P3 = lambda p: proj(p, OBLIQUE, S3, C3)
pl3 = [(-54, -36, 26), (54, -36, 26), (54, 36, 26), (-54, 36, 26)]
rows3 = [
    brow('Assembly 1', 0),
    brow('Component 1', 1),
    brow('XY Plane', 2),
    brow('XZ Plane', 2),
    brow('YZ Plane', 2),
    brow('Plane 1', 2, eye=True, tag='offset 20 mm · XY', tag_cls='tq', sel=True, plane_ic=True),
    brow('Sketch 1', 2, eye=False, tag='auto-hidden'),
    brow('Extrude 1', 2),
]
picker3 = (
    '<div class="cmenu" style="left:184px;bottom:48px;width:274px">'
    '<div class="menu-h">NEW SKETCH ON</div>'
    '<div>XY plane<span class="sub">Top</span></div>'
    '<div>XZ plane<span class="sub">Front</span></div>'
    '<div>YZ plane<span class="sub">Right</span></div><hr>'
    '<div class="dis">Selected face<span class="sub">none selected</span></div>'
    '<div class="hov">Selected plane or sketch<span class="sub">Plane 1</span></div><hr>'
    '<div>Add plane…<span class="sub">Offset / Angle</span></div>'
    '</div>'
)
p3_top = P3((-54, 36, 26))
f3 = pg(
    part_svg('lit', OBLIQUE, S3, C3, solids=BRACKET),
    svg_wrap(plane_sheet(pl3, S3, C3, col=TQ, fa=0.14, dash='', dots=True, sw=1.8)),
    f'<div class="chipx" style="left:{p3_top[0] - 10:.0f}px;top:{p3_top[1] - 32:.0f}px;border-color:{TQ}">Plane 1 · selected</div>',
    bpanel(rows3),
    picker3,
    CURSOR.format(345, 598),
    pill('Bracket · <b>Part</b> · Select · Plane 1 selected'),
    *common(show_str=False),
    ap_note(102, 108, 1, 'Outliner shows <b>Plane 1</b> with eye, lock, source badge (offset 20 mm · XY), and row menu; <b>Move (G)</b> also works on planes.', 275),
    ap_note(485, 565, 2, 'New sketch (<b>+</b>) opens directly on the selected <b>Plane 1</b>, and <b>Add plane…</b> is live here (superseding sketch-16 “coming later”).', 320),
)
write(HERE, 'plane-03-in-outliner-and-sketch', f3)


# ======================================================================================================================
# plane-04: Face-anchored plane follows rebuilds; missing/non-planar face turns amber "Fixed placement" (offset-04 style)
# ======================================================================================================================
S4, C4 = 3.9, (520, 425)
P4 = lambda p: proj(p, OBLIQUE, S4, C4)
# Taller rebuilt bracket (wall/plate shifted up from 12 -> 24)
BRACKET_TALL = [box(-40, -25, 0, 40, 25, 24), box(-40, 13, 24, 40, 25, 68)]
pl_follow = [(-50, -34, 34), (50, -34, 34), (50, 20, 34), (-50, 20, 34)]
pl_old_ghost = [(-50, -34, 22), (50, -34, 22), (50, 20, 22), (-50, 20, 22)]
pl_warn = [(48, -28, 18), (112, -28, 18), (112, 22, 18), (48, 22, 18)]

rows4 = [
    brow('Assembly 1', 0),
    brow('Component 1', 1),
    brow('XY Plane', 2),
    brow('Plane 1', 2, eye=True, tag='face +10 mm', tag_cls='tq', plane_ic=True),
    brow('Plane 2', 2, eye=True, tag='⚠ Fixed', tag_cls='warn', warn_row=True, plane_ic=True),
    brow('Extrude 1', 2),
]
c_fol = P4((-50, 20, 34))
c_wrn = P4((72, 22, 18))
f4 = pg(
    part_svg('lit', OBLIQUE, S4, C4, solids=BRACKET_TALL),
    svg_wrap(
        plane_sheet(pl_old_ghost, S4, C4, col='#8b939b', fa=0.03, dash='3 4', dots=False, sw=1.0),
        plane_sheet(pl_follow, S4, C4, col=TQ, fa=0.13, dash='', dots=True, sw=1.8),
        arrow3((-30, -10, 22), (-30, -10, 34), S4, C4, col=TQ, sw=2.2),
        plane_sheet(pl_warn, S4, C4, col=WARN, fa=0.14, dash='6 4', dots=True, sw=1.8),
    ),
    f'<div class="chipx" style="left:{c_fol[0] - 20:.0f}px;top:{c_fol[1] - 32:.0f}px;border-color:{TQ}">↻ Plane 1 · followed Extrude 1 · top face</div>',
    f'<div class="chipx" style="left:{c_wrn[0] - 20:.0f}px;top:{c_wrn[1] - 28:.0f}px;border-color:{WARN};color:{WARN};font-weight:700">⚠ Fixed placement · face not found · not linked</div>',
    bpanel(rows4),
    pill('Bracket · <b>Part</b> · Plane 2 source face not found — kept as fixed placement'),
    *common(show_str=False),
    ap_note(102, 110, 1, 'Planar face sources follow upstream rebuilds (<b>Plane 1</b> shifted up when Extrude 1 grew from 12 to 24 mm).', 275),
    ap_note(360, 560, 2, 'If a source face is deleted, suppressed, or stops being planar, the plane keeps its last pose in amber with <b>Fixed placement</b> (same rule as offset-04). Planes never export.', 350),
)
write(HERE, 'plane-04-follow-and-warning', f4)
