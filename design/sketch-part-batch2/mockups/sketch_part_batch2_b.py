# Mockup generator for the Sketch & Part batch 2, part B (desktop 1280 x 720):
# spb2-06 X-ray while a Part tool is open, spb2-07/08 Cut editing and error-on-OK, spb2-09 Measure two points + saved list,
# spb2-10 Array in Sketch, spb2-11 Array in Part.
# Usage: python sketch_part_batch2_b.py, then render with design/mockup-kit/render_v2.py (see design/README.md).
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from spb2_kit import *  # noqa: F401,F403,E402
from spb2_kit import (  # noqa: E402
    CURSOR, EYE_OPEN, EYE_SLASH, H, I, OBLIQUE, SLIDERS, TOP, TRIAD, W, cube_block, left_rail_live, note, part_svg, pg,
    pill, proj, right_rail_live, right_slider, tabs, write,
)
from desktop_kit import _rot, _shade, box, grid_svg  # noqa: E402
from sketch_tools_kit import GRID, X, Y  # noqa: E402

TQ, OR, AMB, RED = '#2ec4c6', '#ff8a3d', '#f2c94c', '#ff5b52'

B_CSS = '''
.selbar .seg .xr.lit{background:#2ec4c633;color:#2ec4c6;font-weight:700;box-shadow:inset 0 0 0 1px #2ec4c6}
.autotag{font-size:11px;color:#0d1f20;background:#2ec4c6;border-radius:6px;padding:2px 6px;font-weight:700}
.pcard{position:absolute;background:#262a2ef2;border:1px solid var(--line);border-radius:16px;padding:12px 14px;box-shadow:0 8px 24px #000a;color:var(--txt);font-size:12px;display:flex;flex-direction:column;gap:9px}
.pcard .row{margin:0;gap:8px;white-space:nowrap}
.pcard .dbtns{margin-top:4px}
.pcard .seg div{padding:4px 7px;white-space:nowrap}
.pcard .field{min-width:84px;white-space:nowrap}
.pcard.dash{border-style:dashed;border-color:#ffd16688;background:#262a2ee6}
.vtag{font-size:11px;font-weight:700;color:#ffd166;margin:-2px 0 0 0}
.flipb{width:28px;height:28px;border-radius:8px;background:var(--bg);border:1px solid var(--line);display:flex;align-items:center;justify-content:center;color:var(--txt);font-size:14px;flex:none}
.hintm{font-size:11px;color:#8b939b}
.fchip{position:absolute;background:#0f1113;border:1px solid var(--tq);border-radius:8px;padding:4px 9px;font-size:11.5px;color:var(--txt);white-space:nowrap;box-shadow:0 4px 12px #000a}
.fchip b{color:var(--tq)}
.rtoast{position:absolute;left:366px;bottom:52px;width:560px;display:flex;align-items:center;gap:12px;background:#2b2119f2;border:1px solid #ff8a3d;border-radius:12px;padding:10px 12px;box-shadow:0 8px 24px #000a;color:var(--txt);font-size:12px}
.rtoast .tx{display:flex;flex-direction:column;gap:3px;white-space:normal;flex:1}
.rtoast .tx b{font-size:12.5px;color:#ffb27a}
.rtoast .sub{font-size:11px;color:#d9c2b2}
.abtn{padding:6px 11px;border-radius:8px;font-size:11.5px;font-weight:600;border:1px solid var(--line);background:var(--panel2);color:var(--txt);white-space:nowrap}
.abtn.org{background:#ff8a3d;border-color:#ff8a3d;color:#1b1e21}
.tl{position:absolute;background:#262a2ef2;border:1px solid var(--line);border-radius:14px;padding:8px 10px;box-shadow:0 8px 24px #000a;font-size:12px;display:flex;flex-direction:column;gap:5px}
.tl .r{display:flex;align-items:center;gap:7px;padding:4px 6px;border-radius:7px;color:var(--txt)}
.tl .r.ghost{border:1px dashed #5d656c;color:#6d767e;text-decoration:line-through}
.mcard{position:absolute;background:#262a2ef2;border:1px solid var(--line);border-radius:16px;padding:12px 12px;box-shadow:0 8px 24px #000a;color:var(--txt);font-size:12px;display:flex;flex-direction:column;gap:8px}
.mcard .row{margin:0;white-space:nowrap}
.mcard .seg div{padding:4px 9px}
.kind{font-size:11px;padding:3px 8px;border-radius:999px;background:#1b1e21;border:1px solid var(--line);color:var(--dim)}
.kind.on{border-color:var(--tq);color:var(--tq);background:#2ec4c622}
.mread{background:#1b1e21;border:1px solid #f2c94c66;border-radius:10px;padding:7px 10px;display:flex;flex-direction:column;gap:2px}
.mread .big{font-size:20px;font-weight:700;color:#f2c94c}
.mread .sm{font-size:11.5px;color:var(--dim)}
.sbtn{height:30px;border-radius:9px;border:1px solid var(--tq);color:var(--tq);display:flex;align-items:center;justify-content:center;font-size:12.5px;font-weight:700;background:transparent}
.mhead{display:flex;justify-content:space-between;align-items:center;font-size:11.5px;font-weight:700;color:var(--dim);padding:4px 4px 5px;border-top:1px solid var(--line);margin-top:2px}
.mrow{display:flex;align-items:center;gap:8px;height:30px;padding:0 6px;border-radius:8px;font-size:12px;color:var(--txt)}
.mrow .nm{flex:1;white-space:nowrap}
.mrow.hov{background:var(--panel2);box-shadow:inset 0 0 0 1px #3a4046}
.mrow.dim{color:#6d767e}
.mrow .tr{width:16px;height:16px;flex:none;color:#8b939b}
.mrow.hov .tr{color:#ff8a8a}
.clr{font-size:11.5px;color:var(--tq);font-weight:600;padding:4px 6px}
.tip2{position:absolute;background:#0f1113;border:1px solid var(--line);color:var(--txt);font-size:12px;padding:6px 10px;border-radius:8px;box-shadow:0 4px 12px #000a;white-space:nowrap}
'''


def bpg(*parts, bg=None):
    h = pg(*parts) if bg is None else pg(*parts, bg=bg)
    return h.replace('</style>', B_CSS + '</style>', 1)


TRASH = ('<svg class="tr" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">'
         '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg>')


# ---------------------------------------------------------------- small UI builders
def sg(items, sel, cls=''):
    return f'<div class="seg {cls}">' + ''.join(f'<div class="{"sel" if i == sel else ""}">{i}</div>' for i in items) + '</div>'


def prow(label, inner):
    return f'<div class="row">{label}{inner}</div>'


def fld(v, unit='', act=False, drop=False):
    u = f' <span class="sfx">{unit}</span>' if unit else ''
    d = ' <span style="color:var(--dim);font-size:11px">▾</span>' if drop else ''
    return f'<div class="field{" act" if act else ""}">{v}{u}{d}</div>'


def btns(ok='✓ OK', cancel='✗ Cancel'):
    return f'<div class="dbtns"><div class="no">{cancel}</div><div class="ok">{ok}</div></div>'


def sel_bar_x(active='Body', xray=None):
    """SelectionBar; xray = None (off) or 'auto' (lit with the auto tag) or 'manual' (lit)."""
    sg_ = ''.join(f'<div class="{"sel" if x == active else ""}">{x}</div>' for x in ('Auto', 'Body', 'Vertex', 'Edge', 'Face'))
    xr = f'<div class="seg"><div class="xr{" lit" if xray else ""}">X-ray</div></div>'
    tag = '<span class="autotag">auto</span>' if xray == 'auto' else ''
    return f'<div class="selbar"><span style="color:var(--dim);font-size:11px">Select</span><div class="seg">{sg_}</div>{xr}{tag}</div>'


def fchip(x, y, html):
    return f'<div class="fchip" style="left:{x}px;top:{y}px">{html}</div>'


def extrude_card(sketch, depth, direction='One side', op='Cut', left=86, top=62, width=262, depth_act=False, hint=None):
    rows = [
        prow('Sketch', fld(sketch, drop=True)),
        prow('Select', sg(('Profiles', 'Edges', 'Faces', 'Bodies'), 'Profiles')),
        prow('Depth', fld(depth, 'mm', act=depth_act)),
        prow('Direction', f'<div style="display:flex;gap:6px;align-items:center">{sg(("One side", "Both"), direction)}<div class="flipb">⇅</div></div>'),
        prow('Operation', sg(('New', 'Join', 'Cut', 'Intersect'), op)),
        prow('Regions', sg(('All closed', 'Pick'), 'All closed')),
    ]
    if hint:
        rows.append(hint)
    rows.append(btns())
    return f'<div class="pcard" style="left:{left}px;top:{top}px;width:{width}px">' + ''.join(rows) + '</div>'


# ---------------------------------------------------------------- tiny 3D helpers
def prism_faces(profile_yz, x0, x1):
    """L-profile (CCW in y,z) extruded along x. Returns [(pts, normal)] like desktop_kit.box."""
    out = []
    n = len(profile_yz)
    for i in range(n):
        (y0, z0), (y1, z1) = profile_yz[i], profile_yz[(i + 1) % n]
        dy, dz = y1 - y0, z1 - z0
        l = math.hypot(dy, dz)
        nrm = (0, dz / l, -dy / l)
        out.append(([(x0, y0, z0), (x1, y0, z0), (x1, y1, z1), (x0, y1, z1)], nrm))
    out.append(([(x1, y, z) for y, z in profile_yz], (1, 0, 0)))
    out.append(([(x0, y, z) for y, z in reversed(profile_yz)], (-1, 0, 0)))
    return out


def bracket(x0=-40, x1=40):
    return prism_faces([(-25, 0), (25, 0), (25, 62), (13, 62), (13, 12), (-25, 12)], x0, x1)


def _front(n, cam):
    return _rot(n, cam)[1] < -0.02


def _edges(faces, cam, s, c):
    ed = {}
    for ps, n in faces:
        fr = _front(n, cam)
        q = [proj(p, cam, s, c) for p in ps]
        for i in range(len(ps)):
            a, b = ps[i], ps[(i + 1) % len(ps)]
            k = tuple(sorted((tuple(round(v, 3) for v in a), tuple(round(v, 3) for v in b))))
            e = ed.setdefault(k, [q[i], q[(i + 1) % len(ps)], False])
            e[2] = e[2] or fr
    return list(ed.values())


def _pts(q):
    return ' '.join(f'{x:.1f},{y:.1f}' for x, y, *_ in q)


def xray_svg(faces, cam=OBLIQUE, s=4.2, c=(640, 400), op=0.28, edge_col='#e9ecef', ew=1.3, sel=False):
    """See-through body: every face drawn at opacity `op`, all edges visible; hidden back edges lighter and dashed."""
    items = []
    for ps, n in faces:
        q = [proj(p, cam, s, c) for p in ps]
        items.append((sum(t[2] for t in q) / len(q), q, n))
    items.sort(key=lambda t: -t[0])
    out = []
    for _, q, n in items:
        fr = _front(n, cam)
        out.append(f'<polygon points="{_pts(q)}" fill="{_shade(n, "lit")}" fill-opacity="{op if fr else op * 0.5:.2f}" stroke="none"/>')
    for a, b, fr in _edges(faces, cam, s, c):
        if fr:
            out.append(f'<path d="M{a[0]:.1f} {a[1]:.1f}L{b[0]:.1f} {b[1]:.1f}" stroke="{TQ if sel else edge_col}" stroke-width="{ew}" stroke-linecap="round"/>')
        else:
            out.append(f'<path d="M{a[0]:.1f} {a[1]:.1f}L{b[0]:.1f} {b[1]:.1f}" stroke="#aab3bb" stroke-opacity=".55" stroke-width="1" stroke-dasharray="4 3"/>')
    return ''.join(out)


def ghost_svg(faces, color=RED, fill_op=0.24, cam=OBLIQUE, s=4.2, c=(640, 400), ew=1.3):
    """Tool preview volume: translucent faces and all edges (hidden ones dashed)."""
    out = []
    for ps, n in faces:
        q = [proj(p, cam, s, c) for p in ps]
        out.append(f'<polygon points="{_pts(q)}" fill="{color}" fill-opacity="{fill_op}" stroke="none"/>')
    for a, b, fr in _edges(faces, cam, s, c):
        dash = '' if fr else ' stroke-dasharray="4 3" stroke-opacity=".75"'
        out.append(f'<path d="M{a[0]:.1f} {a[1]:.1f}L{b[0]:.1f} {b[1]:.1f}" stroke="{color}" stroke-width="{ew}"{dash}/>')
    return ''.join(out)


def poly3(pts, cam=OBLIQUE, s=4.2, c=(640, 400), stroke=TQ, fill='none', w=2, dash='', dots=False, op=1):
    q = [proj(p, cam, s, c) for p in pts]
    da = f' stroke-dasharray="{dash}"' if dash else ''
    d = ''.join(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="3.4" fill="{stroke}"/>' for x, y, _ in q) if dots else ''
    return f'<polygon points="{_pts(q)}" fill="{fill}" stroke="{stroke}" stroke-width="{w}"{da} stroke-opacity="{op}"/>{d}'


def line3(a, b, cam=OBLIQUE, s=4.2, c=(640, 400), stroke=TQ, w=2, dash='', op=1, arrow=False):
    (x0, y0, _), (x1, y1, _) = proj(a, cam, s, c), proj(b, cam, s, c)
    da = f' stroke-dasharray="{dash}"' if dash else ''
    out = f'<path d="M{x0:.1f} {y0:.1f}L{x1:.1f} {y1:.1f}" stroke="{stroke}" stroke-width="{w}" stroke-linecap="round"{da} stroke-opacity="{op}"/>'
    if arrow:
        ang = math.atan2(y1 - y0, x1 - x0)
        hl, hw = 10, 5
        bx, by = x1 - math.cos(ang) * hl, y1 - math.sin(ang) * hl
        out += (f'<polygon points="{x1:.1f},{y1:.1f} {bx + math.sin(ang) * hw:.1f},{by - math.cos(ang) * hw:.1f} '
                f'{bx - math.sin(ang) * hw:.1f},{by + math.cos(ang) * hw:.1f}" fill="{stroke}"/>')
    return out


def svg(inner, extra=''):
    return f'<svg style="position:absolute;inset:0;overflow:visible" width="{W}" height="{H}" {extra}>{inner}</svg>'


def dot(x, y, r=5, fill=AMB, stroke='#1b1e21', sw=2):
    return f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"/>'


def label_chip(x, y, text, color=AMB, w=None, fs=12, border=None, op=1):
    w = w or (len(text) * 7 + 16)
    return (f'<g opacity="{op}"><rect x="{x - w / 2:.1f}" y="{y - 11:.1f}" width="{w}" height="22" rx="7" fill="#0f1113" stroke="{border or color}" stroke-width="1"/>'
            f'<text x="{x:.1f}" y="{y + 4.3:.1f}" fill="{color}" font-size="{fs}" font-weight="700" text-anchor="middle" font-family="Inter, Roboto, Segoe UI, sans-serif">{text}</text></g>')


# ======================================================================================================================
# spb2-06: Item 12. X-ray turns on automatically while a Part tool with a live preview is open
# ======================================================================================================================
S6, C6 = 4.2, (640, 450)
body6 = bracket(-40, 40)
cut6 = box(-16, -18, 4, 16, 4, 12)
prof6 = [(-16, -18, 12), (16, -18, 12), (16, 4, 12), (-16, 4, 12)]
floor6 = [(-16, -18, 4), (16, -18, 4), (16, 4, 4), (-16, 4, 4)]
hv = proj((40, 25, 0), OBLIQUE, S6, C6)
scene6 = (
    xray_svg(body6, s=S6, c=C6)
    + ghost_svg(cut6, s=S6, c=C6, fill_op=0.20)
    + poly3(floor6, s=S6, c=C6, stroke=RED, w=2.2, fill='#ff5b5233')
    + poly3(prof6, s=S6, c=C6, stroke=TQ, w=2.2, dots=True)
    + dot(hv[0], hv[1], 5, AMB)
)
ext6 = extrude_card('Sketch 2', '8.00', depth_act=False)
write(HERE, 'spb2-06-part-xray-while-editing', bpg(
    svg(grid_svg('lit', OBLIQUE, S6, C6)),
    svg(scene6),
    sel_bar_x('Body', 'auto'),
    pill('Bracket · <b>Part</b> · Extrude · Cut preview · X-ray is on while the tool is open'),
    left_rail_live('part', on='Extrude'),
    right_rail_live('part', on=''),
    right_slider('DEPTH', 30, 'var(--tq)'),
    cube_block(OBLIQUE, 'Persp'),
    TRIAD,
    tabs(active='Part 1', extra=('Sketch 2',)),
    ext6,
    fchip(368, 98, 'X-ray: <b>auto</b> (tool open)'),
    fchip(hv[0] + 12, hv[1] - 4, 'snaps to hidden vertex'),
    note(930, 118, 1, 'X-ray turns on AUTOMATICALLY while any Part tool panel with a live preview is open (Extrude, Revolve, Fillet, Chamfer, Hole, Boolean, Split, Shell, Move gizmo) and while dragging in them. Geometry behind faces is visible and snappable.', 232),
    note(930, 312, 2, 'On OK, Cancel or Esc it returns to the X-ray state the user had before. The manual X-ray toggle in the SelectionBar still works and is remembered (manual-on stays on).', 232),
    note(100, 400, 3, 'Body faces use opacity 0.28, edges stay full contrast (hidden back edges lighter and dashed); the tool preview (red = removed, turquoise = added) is drawn above the body.', 236),
    note(100, 498, 4, 'Picking in X-ray still picks the nearest surface under the pointer; hold Alt to pick through (guess). No document change, no undo entry.', 236),
))



# ======================================================================================================================
# spb2-07: Item 5 (part 1). Cut editing never shows an error; default direction is into the body
# ======================================================================================================================
S7, C7 = 4.6, (640, 440)
cube7 = box(-30, -30, 0, 30, 30, 50)
prof7 = [(-14, -12, 50), (14, -12, 50), (14, 14, 50), (-14, 14, 50)]
ghost7 = box(-14, -12, 49.9, 14, 14, 50)
k0 = proj((0, 1, 49.9), OBLIQUE, S7, C7)
k1 = proj((0, 1, 33), OBLIQUE, S7, C7)
LC, LR = (1040, 196), 70
cn = proj((-14, -12, 50), OBLIQUE, 92, (0, 0))
C_L = (LC[0] - cn[0], LC[1] - cn[1])
lens_inner = (
    xray_svg(cube7, s=92, c=C_L, op=0.34, ew=1.2)
    + ghost_svg(ghost7, s=92, c=C_L, fill_op=0.5, ew=1.5)
    + poly3(prof7, s=92, c=C_L, stroke=TQ, w=2, fill='none')
)
mz = proj((-14, -12, 50), OBLIQUE, S7, C7)
lens7 = (
    f'<defs><clipPath id="lc"><circle cx="{LC[0]}" cy="{LC[1]}" r="{LR}"/></clipPath></defs>'
    f'<circle cx="{LC[0]}" cy="{LC[1]}" r="{LR}" fill="#161a1d"/><g clip-path="url(#lc)">{lens_inner}</g>'
    f'<circle cx="{LC[0]}" cy="{LC[1]}" r="{LR}" fill="none" stroke="{TQ}" stroke-width="2"/>'
    f'<circle cx="{mz[0]:.1f}" cy="{mz[1]:.1f}" r="12" fill="none" stroke="{TQ}" stroke-width="1.6" stroke-dasharray="3 3"/>'
    f'<path d="M{mz[0] + 12:.1f} {mz[1] - 6:.1f}L{LC[0] - LR + 6} {LC[1] + 30}" stroke="{TQ}" stroke-width="1" stroke-dasharray="3 3" stroke-opacity=".7"/>'
)
scene7 = (
    xray_svg(cube7, s=S7, c=C7)
    + ghost_svg(ghost7, s=S7, c=C7, fill_op=0.45, ew=1.6)
    + poly3(prof7, s=S7, c=C7, stroke=TQ, w=2.2, dots=True)
    + line3((0, 1, 49), (0, 1, 33), s=S7, c=C7, stroke=TQ, w=2.5, arrow=True)
    + dot(k0[0], k0[1], 8, '#e9ecef', TQ, 3)
    + f'<text x="{k1[0] + 14:.1f}" y="{k1[1] + 4:.1f}" fill="#9fe3e4" font-size="11.5" font-weight="700" font-family="Inter, Roboto, Segoe UI, sans-serif">cut runs INTO the body</text>'
    + lens7
)
hint7 = ('<div class="pcard dash" style="left:930px;top:300px;width:232px;padding:10px 12px;gap:7px">'
         '<div class="vtag">Variant: preview cannot build</div>'
         '<div class="row">Depth' + fld('0.10', 'mm') + '</div>'
         '<div class="hintm">Preview: nothing to cut yet</div>'
         '<div class="dbtns" style="margin-top:2px"><div class="no" style="height:30px">✗ Cancel</div><div class="ok" style="height:30px">✓ OK</div></div></div>')
write(HERE, 'spb2-07-extrude-cut-editing-no-error', bpg(
    svg(grid_svg('lit', OBLIQUE, S7, C7)),
    svg(scene7),
    sel_bar_x('Body', 'auto'),
    pill('Bracket · <b>Part</b> · Extrude · Cut · dragging the depth handle'),
    left_rail_live('part', on='Extrude'),
    right_rail_live('part', on=''),
    right_slider('DEPTH', 6, 'var(--tq)'),
    cube_block(OBLIQUE, 'Persp'),
    TRIAD,
    tabs(active='Part 1', extra=('Sketch 4',)),
    extrude_card('Sketch 4', '0.10', depth_act=True),
    fchip(k0[0] + 16, k0[1] - 40, 'Depth <b>0.10 mm</b>'),
    CURSOR.format(int(k0[0]) + 2, int(k0[1]) + 2),
    f'<div style="position:absolute;left:{LC[0] - 70}px;top:{LC[1] + LR + 6}px;width:140px;text-align:center;font-size:11px;color:var(--dim)">x20 zoom of the cut ghost</div>',
    note(100, 400, 1, 'While editing or dragging (every field change, handle drag, preview) the app NEVER shows "Rebuild failed". A failed preview shows no ghost plus a muted inline hint in the panel and keeps OK enabled.', 236),
    note(100, 500, 2, 'Errors appear only after OK / Apply (next frame). The inline hint is grey, 11 px, inside the panel; no toast anywhere.', 236),
    note(380, 590, 3, 'Rule: for a Cut from a sketch on a body face with One side, the default direction is INTO the body (opposite to the face normal). The flip button reverses it.', 340),
    hint7,
))

# ======================================================================================================================
# spb2-08: Item 5 (part 2). A Cut that removes nothing: error appears only after OK; panel stays open
# ======================================================================================================================
prof8 = [(36, -10, 50), (58, -10, 50), (58, 12, 50), (36, 12, 50)]
cut8 = box(36, -10, 44, 58, 12, 50)
floor8 = [(36, -10, 44), (58, -10, 44), (58, 12, 44), (36, 12, 44)]
gx = proj((47, 1, 50), OBLIQUE, S7, C7)
scene8 = (
    xray_svg(cube7, s=S7, c=C7)
    + ghost_svg(cut8, s=S7, c=C7, fill_op=0.22)
    + poly3(floor8, s=S7, c=C7, stroke=RED, w=2.2, fill='#ff5b5233')
    + poly3(prof8, s=S7, c=C7, stroke=TQ, w=2.2, dots=True)
)
toast8 = (
    '<div class="rtoast"><span style="color:#ff8a3d;font-size:18px;font-weight:700">⚠</span>'
    '<div class="tx"><b>Rebuild failed</b>'
    '<div>Cut removed no material from Body 1. Move the cut so it overlaps the body, or flip the direction.</div>'
    '<div class="sub">Previous solid kept.</div></div>'
    '<span class="abtn org">Retry</span><span class="abtn">Diagnostics…</span><span class="abtn">Dismiss</span></div>'
)
tl8 = (
    '<div class="tl" style="left:930px;top:70px;width:232px">'
    '<div style="font-size:11px;font-weight:700;color:var(--dim)">Features · unchanged</div>'
    '<div class="r">▤ Sketch 4<span style="margin-left:auto;color:var(--dim);font-size:11px">ok</span></div>'
    '<div class="r">▣ Extrude 1<span style="margin-left:auto;color:var(--dim);font-size:11px">ok</span></div>'
    '<div class="r ghost">Cut 1 (not added)</div></div>'
)
write(HERE, 'spb2-08-extrude-cut-error-on-ok', bpg(
    svg(grid_svg('lit', OBLIQUE, S7, C7)),
    svg(scene8),
    sel_bar_x('Body', 'auto'),
    pill('Bracket · <b>Part</b> · Extrude · Cut failed on OK · panel stays open'),
    left_rail_live('part', on='Extrude'),
    right_rail_live('part', on=''),
    right_slider('DEPTH', 40, 'var(--tq)'),
    cube_block(OBLIQUE, 'Persp'),
    TRIAD,
    tabs(active='Part 1', extra=('Sketch 4',)),
    extrude_card('Sketch 4', '6.00'),
    fchip(gx[0] - 70, gx[1] + 52, '<span style="color:#ff8a8a">no overlap with Body 1</span>'),
    toast8,
    tl8,
    note(100, 400, 1, 'The error is shown ONLY on OK / Apply, never while editing. The panel is not closed, no timeline row is added, the tool stays Extrude.', 236),
    note(100, 490, 2, 'On a failed OK the panel stays open with the preview intact so the user can fix and press OK again. Esc cancels cleanly.', 236),
    note(930, 200, 3, 'A successful Cut closes the panel and returns to Select. Toast text: what failed + how to fix + "Previous solid kept."', 232),
))

# ======================================================================================================================
# spb2-09: Item 14. Measure: Auto | 2 points, snap chips, Save, saved list
# ======================================================================================================================
S9, C9 = 4.6, (580, 440)
blk9 = box(-35, -20, 0, 35, 20, 16)
pa, pb = (-35, -20, 16), (35, 20, 16)
m1a, m1b = (35, -20, 16), (-35, 20, 16)
A = proj(pa, OBLIQUE, S9, C9)
B = proj(pb, OBLIQUE, S9, C9)
M1a = proj(m1a, OBLIQUE, S9, C9)
M1b = proj(m1b, OBLIQUE, S9, C9)
lerp = lambda p, q, t: (p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t)
la = lerp(A, B, 0.34)
lm = lerp(M1a, M1b, 0.8)
scene9 = (
    f'<path d="M{M1a[0]:.1f} {M1a[1]:.1f}L{M1b[0]:.1f} {M1b[1]:.1f}" stroke="{AMB}" stroke-width="1.6" stroke-dasharray="6 4" stroke-opacity=".8"/>'
    + dot(M1a[0], M1a[1], 3.4, AMB, '#1b1e21', 1.2) + dot(M1b[0], M1b[1], 3.4, AMB, '#1b1e21', 1.2)
    + label_chip(lm[0], lm[1], 'M1 · 80.62 mm', '#c9a93f', 100, 11, '#c9a93f66', 0.9)
    + f'<path d="M{A[0]:.1f} {A[1]:.1f}L{B[0]:.1f} {B[1]:.1f}" stroke="#e9ecef" stroke-width="2" stroke-linecap="round"/>'
    + dot(A[0], A[1], 3, '#e9ecef', '#1b1e21', 1) + dot(B[0], B[1], 3, '#e9ecef', '#1b1e21', 1)
    + dot(A[0], A[1], 6.5) + dot(B[0], B[1], 6.5)
    + label_chip(la[0], la[1], '80.62 mm', AMB, 82, 12)
)
mcard = (
    '<div class="mcard" style="left:918px;top:64px;width:248px">'
    + prow('Mode', sg(('Auto', '2 points'), '2 points'))
    + prow('Snap', '<div style="display:flex;align-items:center;gap:8px"><span style="color:var(--dim);font-size:11.5px">On</span><div class="sw on"><i></i></div></div>')
    + '<div class="chipbar" style="margin:-2px 0 0"><span class="kind on">Vertex</span><span class="kind">Midpoint</span><span class="kind">Edge</span><span class="kind">Grid</span></div>'
    + '<div class="mread"><span class="big">80.62 mm</span><span class="sm">dX 70.00 · dY 40.00 · dZ 0.00</span></div>'
    + '<div class="sbtn">Save</div>'
    + '<div class="mhead"><span>Saved measurements</span><span style="font-weight:600">3</span></div>'
    + f'<div class="mrow hov"><span class="eye">{EYE_OPEN}</span><span class="nm">M1 - 80.62 mm</span>{TRASH}</div>'
    + f'<div class="mrow dim"><span class="eye off">{EYE_SLASH}</span><span class="nm">M2 - 45.00 mm</span>{TRASH}</div>'
    + f'<div class="mrow"><span class="eye">{EYE_OPEN}</span><span class="nm">M3 - 12.50 mm</span>{TRASH}</div>'
    + '<div class="clr">Clear all</div></div>'
)
write(HERE, 'spb2-09-measure-two-point-saved-list', bpg(
    svg(grid_svg('lit', OBLIQUE, S9, C9)),
    part_svg('lit', OBLIQUE, S9, C9, solids=[blk9], grid=False),
    svg(scene9),
    sel_bar_x('Body'),
    pill('Bracket · <b>Part</b> · Measure · 2 points · point B snapped'),
    left_rail_live('part'),
    right_rail_live('part', on='Measure'),
    cube_block(OBLIQUE, 'Persp'),
    TRIAD,
    tabs(active='Part 1'),
    mcard,
    CURSOR.format(int(B[0]) + 6, int(B[1]) + 4),
    fchip(B[0] + 22, B[1] + 14, 'Vertex'),
    note(100, 70, 1, '2-point mode: click point A, then point B. Snaps to vertices, edge midpoints, edge points and sketch nodes with the same snap radius as other tools (right slider hides while the Measure card is open). Esc clears the pending point.', 250),
    note(100, 190, 2, 'Save stores the measurement in a session list: it survives mode switches and reloads via workspace autosave, is not part of the .3da file yet, and adds no undo entries.', 250),
    note(100, 300, 3, 'Saved lines stay drawn (thinner, dimmer, dashed, with a label) until their eye is off (M2 hidden). Per row: eye shows or hides, trash deletes; Clear all empties the list.', 250),
    note(100, 410, 4, 'Auto keeps today\'s click-element behaviour (edge length, face area, sketch two-click).', 250),
))

# ======================================================================================================================
# spb2-10: Item 15. Array in Sketch (Linear, with a Circular variant inset)
# ======================================================================================================================
bx, by = 50, 5
NX, NY, SX, SY = 4, 2, 12, 10


def sk_group(dx, dy, stroke, w, dash='', op=1.0, nodes=True):
    gx_, gy_ = bx + dx, by + dy
    da = f' stroke-dasharray="{dash}"' if dash else ''
    s_ = (f'<circle cx="{X(gx_):.1f}" cy="{Y(gy_ + 2.5):.1f}" r="{3 * 4}" fill="none" stroke="{stroke}" stroke-width="{w}"{da} stroke-opacity="{op}"/>'
          f'<path d="M{X(gx_ - 4.5):.1f} {Y(gy_ - 3):.1f}L{X(gx_ + 4.5):.1f} {Y(gy_ - 3):.1f}" stroke="{stroke}" stroke-width="{w}" stroke-linecap="round"{da} stroke-opacity="{op}"/>')
    if nodes:
        s_ += ''.join(f'<circle cx="{X(gx_ + sx_):.1f}" cy="{Y(gy_ - 3):.1f}" r="3" fill="{stroke}" fill-opacity="{op}"/>' for sx_ in (-4.5, 4.5))
    return s_


copies = ''.join(sk_group(i * SX, j * SY, '#d9f7f7', 1.8, '5 3', 0.6, False) for i in range(NX) for j in range(NY) if (i, j) != (0, 0))
orig = sk_group(0, 0, TQ, 2.4)
sel_box = f'<rect x="{X(bx - 6.5):.1f}" y="{Y(by + 6.5):.1f}" width="{13 * 4}" height="{10.5 * 4:.0f}" rx="6" fill="#2ec4c614" stroke="{TQ}" stroke-width="1" stroke-dasharray="3 3"/>'
y_dim = Y(by - 8)
x_dim_x = X(bx + (NX - 1) * SX + 9)
dims10 = (
    f'<path d="M{X(bx):.1f} {y_dim:.1f}H{X(bx + SX):.1f}M{X(bx):.1f} {y_dim - 5:.1f}V{y_dim + 5:.1f}M{X(bx + SX):.1f} {y_dim - 5:.1f}V{y_dim + 5:.1f}" stroke="#e9ecef" stroke-width="1.2"/>'
    f'<text x="{(X(bx) + X(bx + SX)) / 2:.1f}" y="{y_dim + 18:.1f}" fill="#e9ecef" font-size="11.5" font-weight="700" text-anchor="middle" font-family="Inter, Roboto, Segoe UI, sans-serif">12.00 mm</text>'
    f'<path d="M{x_dim_x + 14:.1f} {Y(by):.1f}V{Y(by + SY):.1f}M{x_dim_x + 9:.1f} {Y(by):.1f}H{x_dim_x + 19:.1f}M{x_dim_x + 9:.1f} {Y(by + SY):.1f}H{x_dim_x + 19:.1f}" stroke="#e9ecef" stroke-width="1.2"/>'
    f'<text x="{x_dim_x + 26:.1f}" y="{(Y(by) + Y(by + SY)) / 2 + 4:.1f}" fill="#e9ecef" font-size="11.5" font-weight="700" font-family="Inter, Roboto, Segoe UI, sans-serif">10.00 mm</text>'
    + label_chip((X(bx) + X(bx + (NX - 1) * SX)) / 2, Y(by + SY) - 40, 'x4 (incl. original)', TQ, 130, 11.5)
    + label_chip(x_dim_x + 14, Y(by + SY) - 26, 'x2', TQ, 40, 11.5)
    + f'<text x="{X(bx):.1f}" y="{Y(by - 3) + 38:.1f}" fill="{TQ}" font-size="11" font-weight="600" text-anchor="middle" font-family="Inter, Roboto, Segoe UI, sans-serif" opacity="0">.</text>'
)
arr_card = (
    '<div class="pcard" style="left:912px;top:64px;width:248px">'
    + prow('Type', sg(('Linear', 'Circular'), 'Linear'))
    + prow('Count X', fld('4'))
    + prow('Spacing X', fld('12.00', 'mm'))
    + prow('Count Y', fld('2'))
    + prow('Spacing Y', fld('10.00', 'mm'))
    + prow('Direction', fld('X / Y of sketch', drop=True))
    + prow('Angle', fld('0.00', 'deg'))
    + prow('Copy as', fld('Entities', drop=True))
    + btns()
    + '</div>'
)
circ_card = (
    '<div class="pcard dash" style="left:86px;top:64px;width:248px">'
    '<div class="vtag">Later: Circular (not in this build)</div>'
    + prow('Type', sg(('Linear', 'Circular'), 'Circular'))
    + prow('Center', fld('Pick point', act=True))
    + prow('Count', fld('6'))
    + prow('Total angle', fld('360.00', 'deg'))
    + '</div>'
)
nosel10 = ('<div class="tip2" style="left:360px;top:590px">Nothing selected: Array shows <b style="color:#ffd166">Select sketch geometry first</b></div>')
write(HERE, 'spb2-10-array-tool-sketch', bpg(
    GRID,
    svg(copies + sel_box + orig + dims10),
    pill('Sketch 1 · <b>Array</b> · Linear 4 x 2 · live preview'),
    left_rail_live('sketch', on=''),
    right_rail_live('sketch', on='Array'),
    cube_block(TOP, 'Ortho'),
    tabs(active='Sketch 1', extra=('Sketch 1',)),
    arr_card,
    circ_card,
    nosel10,
    note(350, 70, 1, 'Array applies to the current sketch selection (entities). With nothing selected the Array button asks "Select sketch geometry first" and no card opens.', 270),
    note(350, 166, 2, 'Copies are ordinary independent entities in the same sketch (guess: no constraint link); the first copy is the original, so the count includes it. One undo step.', 270),
    note(350, 262, 3, 'Linear: Count and Spacing for X and Y, direction = sketch X/Y rotated by Angle. Right slider hides while the Array card is open.', 270),
    note(100, 318, 4, 'Circular (inset, designed, not built yet): center, count, total angle; the Circular type is disabled for now. Built: Linear. OK commits and returns to Select; Esc cancels.', 236),
    bg='#1b1e21',
))

# ======================================================================================================================
# spb2-11: Item 15. Array in Part = the Pattern feature (Linear / Circular)
# ======================================================================================================================
S11, C11 = 4.2, (550, 450)
br11 = bracket(-10, 10)
dim_y = -32
d0 = proj((0, dim_y, 0), OBLIQUE, S11, C11)
d1 = proj((25, dim_y, 0), OBLIQUE, S11, C11)
dm = lerp(d0, d1, 0.5)
ax0 = proj((0, 0, 78), OBLIQUE, S11, C11)
top3 = proj((50, 0, 70), OBLIQUE, S11, C11)
scene11 = (
    ghost_svg(prism_faces([(-25, 0), (25, 0), (25, 62), (13, 62), (13, 12), (-25, 12)], 15, 35), TQ, 0.16, s=S11, c=C11, ew=1.4)
    + ghost_svg(prism_faces([(-25, 0), (25, 0), (25, 62), (13, 62), (13, 12), (-25, 12)], 40, 60), TQ, 0.14, s=S11, c=C11, ew=1.4)
    + line3((0, dim_y, 0), (25, dim_y, 0), s=S11, c=C11, stroke='#e9ecef', w=1.4)
    + dot(d0[0], d0[1], 3, '#e9ecef', '#1b1e21', 1) + dot(d1[0], d1[1], 3, '#e9ecef', '#1b1e21', 1)
    + line3((0, 0, 72), (62, 0, 72), s=S11, c=C11, stroke='#e5534b', w=2.2, arrow=True)
    + label_chip(dm[0], dm[1] + 22, '25.00 mm', '#e9ecef', 82, 11.5)
    + label_chip(ax0[0] - 52, ax0[1] - 16, 'Direction +X', '#ff8a8a', 96, 11.5)
    + label_chip(top3[0] + 6, top3[1] - 34, 'x3 (incl. original)', TQ, 130, 11.5)
)
pat_card = (
    '<div class="pcard" style="left:912px;top:64px;width:248px">'
    + prow('Type', sg(('Linear', 'Circular'), 'Linear'))
    + prow('Direction', fld('X axis', drop=True))
    + prow('Count', fld('3'))
    + prow('Spacing', fld('25.00', 'mm'))
    + prow('Set by', sg(('Spacing', 'Total'), 'Spacing'))
    + prow('Result', sg(('Join', 'New bodies'), 'Join'))
    + btns()
    + '</div>'
)
circ11 = (
    '<div class="pcard dash" style="left:86px;top:64px;width:248px">'
    '<div class="vtag">Later: Circular (not in this build)</div>'
    + prow('Type', sg(('Linear', 'Circular'), 'Circular'))
    + prow('Axis', fld('Z axis', drop=True))
    + prow('Count', fld('6'))
    + prow('Angle', fld('360.00', 'deg'))
    + '</div>'
)
write(HERE, 'spb2-11-array-tool-part', bpg(
    part_svg('lit', OBLIQUE, S11, C11, solids=[br11], sel=True, grid=True),
    svg(scene11),
    sel_bar_x('Body'),
    pill('Bracket · <b>Part</b> · Array · Body 1 selected · Linear pattern'),
    left_rail_live('part'),
    right_rail_live('part', on='Array'),
    cube_block(OBLIQUE, 'Persp'),
    TRIAD,
    tabs(active='Part 1'),
    pat_card,
    circ11,
    note(100, 276, 1, 'In Part mode Array on a selected body opens the existing Linear pattern feature (a timeline feature row, Pattern 1). Built: the Linear pattern card as it is today; the Type row is the later unified card. Circular pattern stays under More.', 236),
    note(930, 372, 2, 'Linear: Direction (X / Y / Z axis or an Edge), Count, Spacing or Total, Result Join or New bodies. Ghosts are translucent turquoise. Right slider hides while the card is open.', 232),
    note(100, 410, 3, 'Circular (inset): designed, not built into Array yet; use Part > More > Circular pattern. The Pattern button in the Part left rail stays and opens the same feature.', 236),
))
