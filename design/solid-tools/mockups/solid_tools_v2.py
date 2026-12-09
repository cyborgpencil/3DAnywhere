# Desktop 1280 x 720 mockups (2026-12-04, rail redrawn 2026-12-05): the solid tool set (Booleans, sketch on face, split body, fillet, pattern) and mesh Boolean.
# Design only. Uses design/mockup-kit (read only) plus mesh_kit.py (vendored from the Mesh Mode frames). Writes HTML and PNG next to this file.
# Usage: python3 solid_tools_v2.py
import math, os, re, shutil, subprocess, sys
from pathlib import Path

from mesh_kit import *  # noqa: F401,F403  (kit, Mesh, mode_head, label, tip, seg, slide CSS, pg, note, CURSOR ...)
from mesh_kit import (HERE, I, W, H, TQ, OR, OBLIQUE, cube_block, pg as _pg, note as _mnote, label, tip, mode_head, rail_mesh, rmesh, seg, bracket_dim,
                      make_box, mesh_svg, vkey, ekey, fidx, counts, SLIDERS, tabs, pill, TRIAD, CURSOR, btn, proj, _rot, _shade, box, grid_svg, part_svg,
                      BRACKET, LIT_BG, right_rail, left_rail, MESH_ITEMS, MESH_LATER, sk, P as _MP)
from desktop_kit import right_rail_live  # noqa: E402

# ---------- new icons ----------
I.update(
    create=I['m_add'],
    sweep='<circle cx="6" cy="18" r="2.6"/><path d="M8.6 17c6 0 4-9 9-10"/><path d="M15 4l4 3-4 3"/>',
    loft='<rect x="3" y="15" width="13" height="5" rx="1"/><ellipse cx="15" cy="7" rx="5" ry="3"/><path d="M3 15l7-7M16 15l3.5-5.5"/>',
    draft='<path d="M4 20h16M8 20L9.5 5h5L16 20"/>',
    split='<rect x="4" y="5" width="16" height="14" rx="1"/><path d="M12 2v20" stroke-dasharray="3 2.2"/>',
    mirror='<path d="M12 3v18" stroke-dasharray="2.5 2"/><path d="M9 7L4 12l5 5zM15 7l5 5-5 5z"/>',
    linpat='<rect x="2" y="9" width="5" height="6"/><rect x="9.5" y="9" width="5" height="6"/><rect x="17" y="9" width="5" height="6"/>',
    circpat='<circle cx="12" cy="12" r="8" stroke-dasharray="2 3"/><circle cx="12" cy="4" r="2"/><circle cx="19" cy="14.5" r="2"/><circle cx="5" cy="14.5" r="2"/>',
    m_bool='<circle cx="9" cy="12" r="5"/><circle cx="15" cy="12" r="5"/>')

CSS2 = '''
.newp{font-size:9px;font-weight:700;color:#0d1f20;background:var(--tq);border-radius:5px;padding:1px 4px;margin-left:6px;letter-spacing:.03em}
.fgrp{position:absolute;top:96px;background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:6px;box-shadow:0 8px 24px #0009;min-width:158px}
.fgrp .gh{font-size:10.5px;font-weight:700;color:var(--dim);letter-spacing:.05em;padding:4px 8px 6px}
.fgrp .fo2 span.nm{flex:1;display:flex;align-items:center}
.fw{display:flex;margin:4px 0 8px}.fw div{flex:1;text-align:center;white-space:nowrap}
.blk{font-size:11px;color:var(--dim);margin-top:6px}
.pk{display:inline-flex;align-items:center;gap:6px;padding:4px 8px;border-radius:8px;background:var(--bg);border:1px solid var(--line);font-size:12px;color:var(--txt);margin:3px 4px 0 0}
.pk i{width:9px;height:9px;border-radius:5px;display:inline-block}
.pk u{text-decoration:none;color:var(--dim);margin-left:3px}
.pk.add{color:var(--dim);border-style:dashed}
.chk{display:flex;gap:8px;align-items:center;font-size:11.5px;color:var(--dim);margin-top:3px}
.chk b{color:var(--txt);font-weight:600}
.slide{width:268px}
.dimrow{opacity:.55}
.menu-h{font-size:10.5px;font-weight:700;color:var(--dim);letter-spacing:.05em;height:26px}
'''


def pg(*parts, bg=LIT_BG):
    return _pg(*parts, bg=bg).replace('</style>', CSS2 + '</style>', 1)


def note(x, y, n, text, w=None):
    return _mnote(x, y, n, text.replace('<b>', '<strong style="font-weight:700">').replace('</b>', '</strong>'), w)


def label_c(x, y, html, color='var(--tq)', txt='var(--txt)'):
    return (f'<div style="position:absolute;left:{x}px;top:{y}px;background:#0f1113;border:1px solid {color};border-radius:8px;padding:5px 9px;'
            f'font-size:12px;color:{txt};white-space:nowrap;box-shadow:0 4px 12px #000a">{html}</div>')


def fseg(items, sel):
    return '<div class="seg fw">' + ''.join(f'<div class="sel">{t}</div>' if t == sel else f'<div>{t}</div>' for t in items) + '</div>'


def pick(text, color, sub=''):
    return f'<span class="pk"><i style="background:{color}"></i>{text}{("<u>" + sub + "</u>") if sub else ""} <u>✕</u></span>'


def pick_add(text='+ pick'):
    return f'<span class="pk add">{text}</span>'


def panel(ctx_l, ctx_r, body, ok=True, top=62, left=84, w=None):
    st = f'top:{top}px;left:{left}px' + (f';width:{w}px' if w else '')
    return (f'<div class="slide" style="{st}"><div class="ctx"><span>{ctx_l}</span><span>{ctx_r}</span></div>{body}'
            '<div class="dbtns"><div class="no">✗ Cancel</div><div class="ok">✓ OK</div></div></div>')


def frow(label_, value, act=False):
    return f'<div class="row">{label_}<div class="field{" act" if act else ""}">{value}</div></div>'


# ---------- rails (the built rails: Mode drop-down, flat Part rail; same look as design/panel-behaviour) ----------
DD_CSS = ('<style>.mlabel{font-size:9.5px;letter-spacing:.6px;text-transform:uppercase;color:var(--dim);font-weight:700;margin:2px 0 2px 4px;align-self:flex-start}'
          '.mdd{width:62px;height:30px;border-radius:9px;background:var(--bg);border:1px solid var(--line);display:flex;align-items:center;justify-content:space-between;'
          'padding:0 6px 0 8px;box-sizing:border-box;font-size:11.5px;font-weight:700;color:var(--txt);margin-bottom:4px}'
          '.mdd i{border:4px solid transparent;border-top-color:var(--dim);margin-top:4px}</style>')


def mode_dd(label_):
    return f'<div class="mlabel">Mode</div><div class="mdd">{label_}<i></i></div>'


def dd_rail(mode, on='', off=()):
    r = left_rail(mode, on=on, off=off)
    a = r.index('<div class="mode">')
    b = r.index('</div></div>', a) + len('</div></div>')
    return DD_CSS + r[:a] + mode_dd(mode.title()) + r[b:]


def rail_part(on=''):
    """Flat Part rail as built: Extrude, Revolve, Fillet, Chamfer, Hole, Boolean, Split, Pattern live; Shell disabled."""
    off = () if on == 'Shell' else ('Shell',)
    items = [('extrude', 'Extrude'), ('revolve', 'Revolve'), ('fillet', 'Fillet'), ('chamfer', 'Chamfer'),
             ('hole', 'Hole'), ('boolean', 'Boolean'), ('split', 'Split'), ('shell', 'Shell'), ('pattern', 'Pattern')]
    body = ''.join(btn(k, l, 'on' if l == on else ('off' if l in off else '')) for k, l in items)
    return f'{DD_CSS}<div class="rail l">{mode_dd("Part")}{body}<div class="spacer"></div><div class="sep"></div>{btn("feat", "Features")}</div>'


def rail_sketch3(on=''):
    return dd_rail('sketch', on=on)


MESH_ITEMS2 = [('m_add', 'Add'), ('m_ext', 'Extrude'), ('m_sub', 'Subdivide'), ('m_mrg', 'Merge'), ('m_bool', 'Boolean'), ('m_del', 'Delete')]
MESH_LATER2 = [('m_inset', 'Inset'), ('chamfer', 'Bevel'), ('m_loop', 'Loop cut')]


def rail_mesh2(on='', enabled=('Add', 'Extrude', 'Subdivide', 'Merge', 'Boolean', 'Delete')):
    body = ''.join(btn(k, l, 'on' if l == on else ('' if l in enabled else 'off')) for k, l in MESH_ITEMS2)
    body += ''.join(btn(k, l, 'off') for k, l in MESH_LATER2)
    return f'{DD_CSS}<div class="rail l">{mode_dd("Mesh")}{body}<div class="spacer"></div><div class="sep"></div>{btn("feat", "Features")}</div>'


def shell2(pill_text, left, right=None, *extra, tab='Part 1', extra_tabs=(), cube=OBLIQUE, slider_r=True):
    sl = SLIDERS if slider_r else SLIDERS.replace('<div class="slider r">', '<div class="slider r" style="display:none">')
    return (pill(pill_text), left, right or right_rail('part', on='Select', off=('Rotate', 'Scale')), sl, cube_block(cube, 'Persp'), TRIAD,
            tabs(active=tab, extra=extra_tabs), *extra)


def sel_part(active='Face', left=350):
    segs = ''.join(f'<div class="{"sel" if n == active else ""}">{n}</div>' for n in ('Body', 'Face', 'Edge'))
    return (f'<div class="panel" style="left:{left}px;top:62px;padding:8px 10px;display:flex;gap:10px;align-items:center">'
            f'<span style="color:var(--dim);font-size:11px">Select</span><div class="seg">{segs}</div><div class="seg"><div>Multi</div></div></div>')


# ---------- voxel solids (flat-faced bodies drawn as unit quads; feature edges only) ----------
FACE_DIRS = [((1, 0, 0), 'x1'), ((-1, 0, 0), 'x0'), ((0, 1, 0), 'y1'), ((0, -1, 0), 'y0'), ((0, 0, 1), 'z1'), ((0, 0, -1), 'z0')]


def vox_faces(cells, cell, org):
    cs = set(cells); dx, dy, dz = cell; out = []
    for (i, j, k) in cells:
        x0, y0, z0 = org[0] + i * dx, org[1] + j * dy, org[2] + k * dz
        x1, y1, z1 = x0 + dx, y0 + dy, z0 + dz
        for n, t in FACE_DIRS:
            if (i + n[0], j + n[1], k + n[2]) in cs:
                continue
            if t == 'x1': pts = [(x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1)]
            elif t == 'x0': pts = [(x0, y0, z0), (x0, y1, z0), (x0, y1, z1), (x0, y0, z1)]
            elif t == 'y1': pts = [(x0, y1, z0), (x1, y1, z0), (x1, y1, z1), (x0, y1, z1)]
            elif t == 'y0': pts = [(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)]
            elif t == 'z1': pts = [(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
            else: pts = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0)]
            out.append({'pts': pts, 'n': n, 'cell': (i, j, k)})
    return out


def _hex(h):
    h = h.lstrip('#'); return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def blend(base, tint, a):
    b, t = _hex(base), _hex(tint)
    return '#%02x%02x%02x' % tuple(int(b[i] * (1 - a) + t[i] * a) for i in range(3))


def vox_svg(cells, cell, org, s, c, wire=False, tri=False, tint=None, shadow=True, edge='#22272b', dim=1.0):
    faces = vox_faces(cells, cell, org)
    key = lambda p: tuple(round(v, 2) for v in p)
    emap = {}
    for f in faces:
        for a in range(4):
            e = frozenset((key(f['pts'][a]), key(f['pts'][(a + 1) % 4])))
            emap.setdefault(e, set()).add(f['n'])
    pr = lambda p: proj(p, OBLIQUE, s, c)
    out = ['<defs><filter id="csv" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="9"/></filter></defs>']
    if shadow and cells:
        xs = [org[0] + i * cell[0] for i, _, _ in cells] + [org[0] + (i + 1) * cell[0] for i, _, _ in cells]
        ys = [org[1] + j * cell[1] for _, j, _ in cells] + [org[1] + (j + 1) * cell[1] for _, j, _ in cells]
        fp = [(min(xs) - 3, min(ys) - 1), (max(xs) + 1, min(ys) - 1), (max(xs) + 1, max(ys) + 5), (min(xs) - 3, max(ys) + 5)]
        q = [pr((x - 2, y + 3, 0)) for x, y in fp]
        out.append(f'<polygon points="{" ".join(f"{x:.1f},{y:.1f}" for x, y, _ in q)}" fill="#000" opacity=".5" filter="url(#csv)"/>')
    vis = [f for f in faces if _rot(f['n'], OBLIQUE)[1] < -0.02]
    items = []
    for f in vis:
        q = [pr(p) for p in f['pts']]
        items.append((sum(t[2] for t in q) / 4, q, f))
    items.sort(key=lambda t: -t[0])
    for _, q, f in items:
        fill = _shade(f['n'], 'lit')
        if tint:
            tc = tint(f['cell'])
            if tc:
                fill = blend(fill, tc[0], tc[1])
        pts = ' '.join(f'{x:.1f},{y:.1f}' for x, y, _ in q)
        out.append(f'<polygon points="{pts}" fill="{fill}" stroke="{fill}" stroke-width="0.8" stroke-linejoin="round"/>')
        if tri:
            out.append(f'<path d="M{q[0][0]:.1f} {q[0][1]:.1f}L{q[2][0]:.1f} {q[2][1]:.1f}" stroke="#1b1f23" stroke-opacity=".38" stroke-width=".8"/>')
        for a in range(4):
            e = frozenset((key(f['pts'][a]), key(f['pts'][(a + 1) % 4])))
            p0, p1 = q[a], q[(a + 1) % 4]
            if wire:
                out.append(f'<path d="M{p0[0]:.1f} {p0[1]:.1f}L{p1[0]:.1f} {p1[1]:.1f}" stroke="#1b1f23" stroke-opacity=".55" stroke-width="1"/>')
            elif len(emap[e]) > 1:
                out.append(f'<path d="M{p0[0]:.1f} {p0[1]:.1f}L{p1[0]:.1f} {p1[1]:.1f}" stroke="{edge}" stroke-opacity=".8" stroke-width="1.3" stroke-linecap="round"/>')
    return f'<svg style="position:absolute;left:0;top:0;opacity:{dim}" width="{W}" height="{H}" fill="none">{"".join(out)}</svg>'


def ghost_box(b, s, c, color=OR, fa=.10, dash='5 4', sw=1.5):
    x0, y0, z0, x1, y1, z1 = b
    pr = lambda p: proj(p, OBLIQUE, s, c)
    out = []
    for ps, n in box(*b):
        if _rot(n, OBLIQUE)[1] < -0.02:
            q = [pr(p) for p in ps]
            out.append(f'<polygon points="{" ".join(f"{x:.1f},{y:.1f}" for x, y, _ in q)}" fill="{color}" fill-opacity="{fa}"/>')
    v = lambda i, j, k: pr(((x0, x1)[i], (y0, y1)[j], (z0, z1)[k]))
    for a, b2 in [((0, 0, 0), (1, 0, 0)), ((0, 1, 0), (1, 1, 0)), ((0, 0, 1), (1, 0, 1)), ((0, 1, 1), (1, 1, 1)),
                  ((0, 0, 0), (0, 1, 0)), ((1, 0, 0), (1, 1, 0)), ((0, 0, 1), (0, 1, 1)), ((1, 0, 1), (1, 1, 1)),
                  ((0, 0, 0), (0, 0, 1)), ((1, 0, 0), (1, 0, 1)), ((0, 1, 0), (0, 1, 1)), ((1, 1, 0), (1, 1, 1))]:
        p, q = v(*a), v(*b2)
        out.append(f'<path d="M{p[0]:.1f} {p[1]:.1f}L{q[0]:.1f} {q[1]:.1f}" stroke="{color}" stroke-width="{sw}" stroke-dasharray="{dash}" stroke-linecap="round"/>')
    return f'<svg style="position:absolute;left:0;top:0" width="{W}" height="{H}" fill="none">{"".join(out)}</svg>'


def poly3(pts, s, c, fill, fa, stroke, sw=1.6, dash=None, extra=''):
    q = [proj(p, OBLIQUE, s, c) for p in pts]
    d = f' stroke-dasharray="{dash}"' if dash else ''
    return (f'<svg style="position:absolute;left:0;top:0" width="{W}" height="{H}" fill="none"><polygon points="{" ".join(f"{x:.1f},{y:.1f}" for x, y, _ in q)}" '
            f'fill="{fill}" fill-opacity="{fa}" stroke="{stroke}" stroke-width="{sw}"{d} stroke-linejoin="round"/>{extra}</svg>')


def line3(a, b, s, c, color, sw=2.2, dash=None, arrow=False):
    p, q = proj(a, OBLIQUE, s, c), proj(b, OBLIQUE, s, c)
    d = f' stroke-dasharray="{dash}"' if dash else ''
    out = f'<path d="M{p[0]:.1f} {p[1]:.1f}L{q[0]:.1f} {q[1]:.1f}" stroke="{color}" stroke-width="{sw}"{d} stroke-linecap="round"/>'
    if arrow:
        ang = math.atan2(q[1] - p[1], q[0] - p[0])
        for da in (2.6, -2.6):
            out += f'<path d="M{q[0]:.1f} {q[1]:.1f}L{q[0] - 11 * math.cos(ang + da / 5 * 1.0 + (0.5 if da > 0 else -0.5) - da / 5):.1f} {q[1] - 11 * math.sin(ang + (0.5 if da > 0 else -0.5)):.1f}" stroke="{color}" stroke-width="{sw}" stroke-linecap="round"/>'
    return f'<svg style="position:absolute;left:0;top:0" width="{W}" height="{H}" fill="none">{out}</svg>'


def grid(s, c, ext=170):
    return f'<svg style="position:absolute;left:0;top:0" width="{W}" height="{H}" fill="none" stroke-width="1">{grid_svg("lit", OBLIQUE, s, c, 0.0, ext, 10)}</svg>'


def at(p, s, c):
    x, y, _ = proj(p, OBLIQUE, s, c)
    return x, y


FRAMES = {}

# ================= 01: the Part rail (flat, under the Mode drop-down) =================
S1, C1 = 3.6, (960, 450)
leg_rows = [
    ('Extrude', 'built, panel v2', 'E'), ('Revolve', 'built, panel v2', ''), ('Fillet', 'built, panel v2', 'Shift+F'), ('Chamfer', 'built, panel v2', 'Shift+C'),
    ('Hole', 'built, panel v2', ''), ('Boolean', 'built, panel v2', 'B'), ('Split', 'built, panel v2', 'X'), ('Shell', 'disabled, coming later', ''), ('Pattern', 'built, panel v2', ''),
]
leg_html = ''.join(f'<tr><td style="padding:3px 14px 3px 0;color:var(--txt);font-weight:600">{n}</td><td style="padding:3px 14px 3px 0;color:var(--dim)">{st}</td>'
                   f'<td style="padding:3px 0;color:var(--dim)">{kb}</td></tr>' for n, st, kb in leg_rows)
leg = ('<div class="panel" style="left:116px;top:96px;width:430px;padding:12px 16px;font-size:12px">'
       '<div style="font-size:10.5px;font-weight:700;color:var(--dim);letter-spacing:.05em;padding-bottom:6px">PART RAIL, TOP TO BOTTOM</div>'
       f'<table style="border-collapse:collapse">{leg_html}</table></div>')
f1 = pg(grid(S1, C1), part_svg('lit', OBLIQUE, S1, C1, solids=BRACKET, grid=False), leg,
        *shell2('Bracket · Part · <b>Select</b> · the Part rail', rail_part(), None,
                note(116, 400, 1, 'One flat rail under the <b>Mode</b> drop-down (Sketch, Part, Mesh). Every Part tool is one click: no groups or flyouts. Tools that need a selection are dimmed until you have one, with a tooltip that says why.', 330),
                note(480, 400, 2, 'A tool opens its slide-out panel with a live see-through preview; Enter or OK applies and returns to Select, Esc cancels (frames pb-01 to pb-03).', 300),
                note(820, 400, 3, 'Mesh Mode gets its own Boolean button (solid-03). Solids and meshes are never mixed in one Boolean.', 250)))
FRAMES['solid-01-part-rail'] = f1

# ================= 02: Boolean (Subtract) in progress, solid bodies =================
S2, C2 = 4.2, (690, 440)
CELL, ORG = (10, 10, 10), (-35, -25, 0)
block = {(i, j, k) for i in range(7) for j in range(5) for k in range(3)}
removed = {(i, j, k) for i in (4, 5, 6) for j in (2, 3, 4) for k in (1, 2)}
res = block - removed
tool_cells = {(i, j, k) for i in range(4, 8) for j in range(2, 6) for k in range(1, 4)}
body = (
    fseg(['Union', 'Subtract', 'Intersect'], 'Subtract')
    + '<div class="blk">Target body</div>' + pick('Body 1', TQ)
    + '<div class="blk">Tool bodies</div>' + pick('Body 2', OR) + pick_add('+ pick another')
    + '<div class="row" style="margin-top:10px">Keep tools' + seg(['Off', 'On'], 'Off') + '</div>'
    + f'<div class="res">Bodies <b>2 → 1</b> · Volume <b>{len(block)*1000:,} → {len(res)*1000:,} mm³</b><br>Removes <b>{len(removed)*1000:,} mm³</b> where Body 2 overlaps Body 1.</div>')
f2 = pg(grid(S2, C2), vox_svg(block, CELL, ORG, S2, C2), vox_svg(tool_cells, CELL, ORG, S2, C2),
        vox_svg(res, CELL, ORG, S2, C2, tint=lambda cell: (TQ, .30)),
        panel('Part 1 · 2 bodies', 'Boolean 1', body),
        *shell2('Bracket · Part · <b>Boolean</b> · Subtract · Body 1 − Body 2', rail_part(on='Boolean'), None,
                note(116, 420, 1, 'No title in the card (house rule). The Operation row picks Union, Subtract or Intersect; one target body and one or more tool bodies, each applied in turn (Intersect keeps only what every body shares). Pick bodies in the Outliner or on the canvas.', 250),
                note(900, 130, 2, 'The whole result previews as one translucent turquoise ghost over the two unchanged bodies, the notch already cut. Bodies that share no volume under Intersect show "No shared volume", no ghost, and OK stays off.', 240),
                note(900, 340, 3, 'Enter / OK applies one <b>Boolean</b> row and returns to Select; Esc discards with no row. Double-click the row or the result body to edit it again. Keep tools On leaves Body 2 after OK; Off consumes it.', 240),
                slider_r=True, tab='Part 1'),
        )
FRAMES['solid-02-boolean-in-progress'] = f2

# ================= 03: Mesh Boolean in Mesh Mode =================
S3, C3 = 5.6, (672, 446)
MC, MO = (16, 16, 16), (-24, -24, 0)
mblock = {(i, j, k) for i in range(3) for j in range(3) for k in range(2)}
mres = mblock - {(1, 1, 1)}
mtool = (-8, -8, 16, 8, 8, 48)
mt_top = at((8, 8, 48), S3, C3)
mbody = (
    fseg(['Union', 'Subtract', 'Intersect'], 'Subtract')
    + '<div class="blk">Target mesh</div>' + pick('Mesh 1', TQ)
    + '<div class="blk">Tool meshes</div>' + pick('Mesh 2', OR) + pick_add('+ pick another')
    + '<div class="row" style="margin-top:10px">Keep tools' + seg(['Off', 'On'], 'Off') + '</div>'
    + '<div class="chk"><b>Mesh 1</b> ✓ closed &nbsp;<b>Mesh 2</b> ✓ closed</div>'
    + f'<div class="res">Triangles <b>{len(vox_faces(mblock, MC, MO))*2} → {len(vox_faces(mres, MC, MO))*2}</b> (preview, illustrative)<br>The result is all triangles. Coplanar faces are not merged back into quads.</div>')
f3 = pg(grid(S3, C3), bracket_dim(.30, 4.2, (520, 440), (0, 0, 0)), vox_svg(mres, MC, MO, S3, C3, wire=True, tri=True), ghost_box(mtool, S3, C3),
        label_c(int(mt_top[0]) + 16, int(mt_top[1]) - 24, '<span style="font-weight:700;color:#ff8a3d">Tool</span> · Mesh 2 · 16 × 16 × 32 mm', OR),
        panel('Mesh 1, Mesh 2', 'Mesh Boolean', mbody),
        *shell2('Bracket · Mesh · <b>Boolean</b> · Subtract · Mesh 1 − Mesh 2', rail_mesh2(on='Boolean'), rmesh(),
                note(116, 450, 1, 'Same card as the solid Boolean, so one habit. It runs a mesh Boolean (Manifold; guesses in DESIGN §15) and is a destructive edit: one undo step, no timeline row.', 255),
                note(900, 250, 2, 'The check line says whether both meshes are watertight (closed). A mesh with holes cannot be Boolean-ed: the card shows ✗ and the count of open edges instead.', 245),
                note(900, 385, 3, 'Part 1 stays dimmed and locked: no Boolean between a mesh and a solid. Convert the solid to a mesh first (copy), as in the Mesh Mode frames.', 250),
                slider_r=False))
FRAMES['solid-03-mesh-boolean-in-progress'] = f3

# ================= 04: sketch on a selected face (picker) =================
S4, C4 = 4.2, (700, 400)
face = [(-40, -25, 12), (40, -25, 12), (40, 13, 12), (-40, 13, 12)]
fc = at((0, -6, 12), S4, C4)
selface = poly3(face, S4, C4, TQ, .38, TQ, 2.6)
dot = f'<svg style="position:absolute;left:0;top:0" width="{W}" height="{H}"><circle cx="{fc[0]:.1f}" cy="{fc[1]:.1f}" r="3.4" fill="#fff" stroke="{TQ}" stroke-width="1.5"/></svg>'
picker = ('<div class="cmenu" style="left:100px;top:428px;width:268px">'
          '<div class="menu-h" style="display:flex;align-items:center;padding:0 10px">NEW SKETCH ON</div>'
          '<div>XY plane<span>Top</span></div><div>XZ plane<span>Front</span></div><div>YZ plane<span>Right</span></div><hr>'
          '<div class="hov">Selected face<span>Extrude 1 · top face</span></div>'
          '<div class="dis">Selected plane or sketch<span>none selected</span></div><hr>'
          '<div class="dis">Add plane…<span>later (Construct)</span></div></div>')
f4 = pg(grid(S4, C4), part_svg('lit', OBLIQUE, S4, C4, solids=BRACKET, grid=False), selface, dot,
        label_c(int(fc[0]) - 120, int(fc[1]) - 62, 'Face · planar · 80 × 38 mm · <span class="kbd">S</span> sketches on it'),
        sel_part('Face'), picker, CURSOR.format(122, 468),
        *shell2('Bracket · Part · <b>Select</b> · Face · 1 selected', rail_part(), None,
                note(400, 470, 1, 'The bottom <b>+</b> picker already lists XY, XZ and YZ. <b>Selected face</b> turns on when exactly one planar face is selected; it names the face. A curved face leaves it dimmed with the reason "pick a planar face".', 300),
                note(900, 170, 2, 'Other ways in: right-click a face → <b>New sketch on face</b>, or press <span class="kbd">S</span> with a face, plane or sketch selected. A body alone is not enough: the card says "pick a face".', 270),
                note(900, 330, 3, 'A selected plane (base or construction) or an existing sketch also works: the new sketch shares that plane. <b>Add plane…</b> stays later (Construct).', 250)))
FRAMES['solid-04-sketch-on-face-pick'] = f4

# ================= 05: sketch on the face is open (plane indicator, look-at) =================
S5, C5 = 4.2, (700, 410)
plane = [(-54, -38, 12), (54, -38, 12), (54, 13, 12), (-54, 13, 12)]
dots = ''.join(f'<circle cx="{at((x, y, 12), S5, C5)[0]:.1f}" cy="{at((x, y, 12), S5, C5)[1]:.1f}" r="1" fill="#2ec4c6" fill-opacity=".55"/>'
               for x in range(-50, 51, 10) for y in range(-35, 11, 10))
pl = poly3(plane, S5, C5, TQ, .07, TQ, 1.4, extra=dots)
outline = poly3(face, S5, C5, 'none', 0, '#e9ecef', 1.4, dash='6 4')
rect = [(-22, -20, 12), (22, -20, 12), (22, -4, 12), (-22, -4, 12)]
rq = [at(p, S5, C5) for p in rect]
nodes = ''.join(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="4.6" fill="{TQ}" stroke="#fff" stroke-width="1.4"/>' for x, y in rq)
rsk = poly3(rect, S5, C5, TQ, .10, TQ, 2.4, extra=nodes)
org = (0, -6, 12)
ax = line3(org, (16, -6, 12), S5, C5, '#e5534b', 2.2) + line3(org, (0, 10, 12), S5, C5, '#57ab5a', 2.2)
ptl = at((-54, -38, 12), S5, C5)
pt_r = at((22, -12, 12), S5, C5)
indic = ('<div class="panel" style="left:350px;top:62px;padding:8px 10px;display:flex;gap:10px;align-items:center;font-size:12px">'
         '<span style="color:var(--dim);font-size:11px">Sketch plane</span>'
         f'<span class="pk" style="margin:0"><i style="background:{TQ}"></i>Extrude 1 · top face</span>'
         '<div class="seg"><div>Look at plane</div></div><div class="seg"><div>Change…</div></div></div>')
f5 = pg(grid(S5, C5), part_svg('lit', OBLIQUE, S5, C5, solids=BRACKET, grid=False), pl, outline, ax, rsk,
        label_c(int(ptl[0]) - 215, int(ptl[1]) - 6, 'Sketch 3 · on Extrude 1 · top face', TQ),
        label_c(int(pt_r[0]) + 26, int(pt_r[1]) - 8, '<span style="color:var(--orange,#ff8a3d)">44.00 × 16.00 mm</span>'),
        indic,
        *shell2('Bracket · Sketch · <b>Rectangle</b> · Sketch 3 on a face · 3D view', rail_sketch3('Rectangle'), right_rail('sketch', on='Select'),
                note(116, 420, 1, 'The plane is drawn as a tinted sheet with a dot grid, larger than the face it came from. A dashed white outline shows the face itself as read-only reference.', 250),
                note(900, 150, 2, 'The strip under the pill names the plane. <b>Look at plane</b> turns the camera square-on to it (same as the fan\'s Look at… with the sketch as target). New sketches look at their plane automatically.', 270),
                note(900, 330, 3, 'If the face later changes (an earlier feature is edited), the sketch follows it. If the face disappears the sketch shows an error and you pick a new plane.', 250),
                extra_tabs=('Sketch 3',), tab='Sketch 3'))
FRAMES['solid-05-sketch-on-face-active'] = f5

# ================= 06: Split body by a plane =================
S6, C6 = 4.2, (690, 430)
O6 = (-40, -25, 0)
bracket_cells = {(i, j, 0) for i in range(8) for j in range(5)} | {(i, 4, k) for i in range(8) for k in (1, 2, 3)}
tintf = lambda cell: (TQ, .30)  # built: one whole-result tone, A and B alike
sbody = (
    '<div class="blk">Body to split</div>' + pick('Body 1', TQ)
    + '<div class="blk">Splitting tool</div>' + fseg(['Plane', 'Face', 'Body'], 'Plane')
    + frow('Plane', 'YZ ▾') + frow('Offset', '10.00 mm', True)
    + '<div class="row">Keep' + seg(['Both', 'A', 'B'], 'Both') + '</div>'
    + f'<div class="res">Bodies <b>1 → 2</b><br><b style="color:#2ec4c6">A</b> {sum(1 for c_ in bracket_cells if c_[0] < 5)*1000:,} mm³ · <b style="color:#ff8a3d">B</b> {sum(1 for c_ in bracket_cells if c_[0] >= 5)*1000:,} mm³</div>')
f6 = pg(grid(S6, C6), vox_svg(bracket_cells, CELL, O6, S6, C6, tint=tintf),
        panel('Part 1', 'Split 1', sbody),
        *shell2('Bracket · Part · <b>Split body</b> · Plane · YZ + 10.00 mm', rail_part(on='Split'), None,
                note(116, 450, 1, 'Splitting tool supports Plane (XY / XZ / YZ + offset), Face (picked planar face + offset), and Body (Outside / Inside cut keeping the cutting body intact). A miss shows an error and blocks OK.', 255),
                note(900, 190, 2, 'Both pieces preview together as a translucent turquoise ghost over the unchanged body. After ✓ OK both are ordinary bodies named Body 1 and Body 1 (2), listed in the Outliner. Enter / OK applies and returns to Select; Esc discards with no timeline row.', 240),
                note(900, 370, 3, 'Type the offset for Plane or Face. Keep Both, A / B (or Outside / Inside) drops the other side. Double-click the Split row or a piece to edit tool and offset; Body and Keep are fixed.', 235)))
FRAMES['solid-06-split-body'] = f6

# ================= 07: Fillet (Chamfer shares the panel) =================
S7, C7 = 4.2, (700, 410)
R = 6
e_top = [(-40, -25, 12), (40, -25, 12)]
band_top = [(-40, -25 + R, 12), (40, -25 + R, 12), (40, -25, 12 - R), (-40, -25, 12 - R)]
band_l = [(-40 + R, -25, 0), (-40, -25 + R, 0), (-40, -25 + R, 12), (-40 + R, -25, 12)]
band_r = [(40 - R, -25, 0), (40, -25 + R, 0), (40, -25 + R, 12), (40 - R, -25, 12)]
bands = ''.join(poly3(b, S7, C7, TQ, .38, TQ, 1.2) for b in (band_top, band_l, band_r))
hot = ''.join(line3(a, b, S7, C7, TQ, 3.6) for a, b in [e_top, ((-40, -25, 0), (-40, -25, 12)), ((40, -25, 0), (40, -25, 12))])
hov = line3((40, -25, 12), (40, 13, 12), S7, C7, '#ffffff', 3.0)
# Panel behaviour v2 (2026-12-05): a fillet changes the existing body, so the live preview is the WHOLE filleted body,
# translucent turquoise, drawn over the unchanged original (a self-approved guess, DESIGN.md section 15).
body_tint = ''.join(poly3(ps, S7, C7, TQ, .22, TQ, 1.1) for b in BRACKET for ps, n in b)
rl = at((0, -25, 12 - R), S7, C7)
fbody = (
    frow('Radius', '6.00 mm', True)
    + '<div class="row">Type' + seg(['Constant', 'Variable'], 'Constant') + '</div>'
    + '<div class="row">Tangent chain' + seg(['On', 'Off'], 'On') + '</div>'
    + '<div class="res">Edges <b>3 picked</b> · <b>0</b> added by the tangent chain<br>Fails (and keeps the last good solid) if the radius is bigger than the faces it touches.</div>')
f7 = pg(grid(S7, C7), part_svg('lit', OBLIQUE, S7, C7, solids=BRACKET, grid=False), body_tint, bands, hot, hov,
        label_c(int(rl[0]) - 30, int(rl[1]) + 20, '<span style="color:#ff8a3d;font-weight:700">R 6.00 mm</span>'),
        panel('Part 1 · Extrude 1', 'Fillet 1', fbody),
        sel_part('Edge', left=372),
        *shell2('Bracket · Part · <b>Fillet</b> · 3 edges · type a radius', rail_part(on='Fillet'), None,
                note(116, 405, 1, '<b>Chamfer</b> uses this same card: Distance instead of Radius, and a Type row: Equal, Two distances, Distance + angle. Shell follows the same pattern; Hole has its own frame (solid-09).', 255),
                note(900, 190, 2, 'Pick edges with the Edge filter on (shown). Shift+click adds, Ctrl+click toggles. Picked edges are turquoise; the hovered edge is white. The whole filleted body previews translucent turquoise over the unchanged original; the bands mark the rounds. Enter / OK applies, Esc cancels.', 250),
                note(900, 340, 3, 'The fillet stores its edges as "feature + role" references. If an earlier edit makes one vanish, the Fillet row shows an error and you re-pick (AGENTS §2 step 4).', 250)))
FRAMES['solid-07-fillet-panel'] = f7

# ================= 08: Linear pattern =================
S8, C8 = 4.2, (700, 420)
boss = box(-34, -19, 12, -22, -7, 26)
seed = part_svg('lit', OBLIQUE, S8, C8, solids=BRACKET, grid=False) + re.sub(r'<polygon[^>]*filter="url\(#cs\)"/>', '', part_svg('lit', OBLIQUE, S8, C8, solids=[boss], grid=False))
ghosts = ''.join(ghost_box((-34 + 20 * n, -19, 12, -22 + 20 * n, -7, 26), S8, C8, TQ, .16, '5 4', 1.6) for n in (1, 2, 3))
arr = line3((-28, -26, 26), (32, -26, 26), S8, C8, OR, 2.2, arrow=False)
dl = at((-18, -26, 26), S8, C8)
pbody = (
    '<div class="blk">Objects</div>' + pick('Body 2', TQ)
    + '<div class="row" style="margin-top:8px">Direction<div class="dirc">' + seg(['X', 'Y', 'Z'], 'X') + '<div class="flip">⇅</div></div></div>'
    + frow('Count', '4', True)
    + '<div class="row">Distance' + seg(['Spacing', 'Total'], 'Spacing') + '</div>'
    + frow('Spacing', '20.00 mm')
    + '<div class="row">Result' + seg(['Join', 'New bodies'], 'Join') + '</div>'
    + '<div class="res">Copies <b>3</b> · Span <b>60.00 mm</b><br>Overlapping copies fuse; disjoint Join forms a compound body.</div>')
f8 = pg(grid(S8, C8), seed, ghosts, arr,
        label_c(int(dl[0]) - 8, int(dl[1]) - 50, '<span style="color:#ff8a3d;font-weight:700">20.00 mm</span> × 3'),
        panel('Part 1', 'Linear pattern 1', pbody),
        *shell2('Bracket · Part · <b>Linear pattern</b> · Body 2 × 4 along X', rail_part(on='Pattern'), None,
                note(116, 495, 1, 'v1 patterns <b>bodies</b> (Objects picker; Join fuses overlaps, disjoint Join warns about a compound body; New bodies makes <code>&lt;id&gt;.1..N</code>). Patterning a feature stays a later step.', 255),
                note(900, 200, 2, 'Pick <b>X | Y | Z</b> or click a straight 3D edge (chip replaces X/Y/Z with × clear) and ⇅ Flip. Up to 20 copies preview live in turquoise; double-click <b>Pattern N</b> to re-edit.', 250),
                note(900, 350, 3, '<b>Circular pattern</b> has Axis, Count and Angle (Full or Total) instead of Direction and Spacing. <b>Mirror</b> has a plane and Keep original.', 250)))
FRAMES['solid-08-linear-pattern'] = f8


# ================= 09: Hole (click points on a planar face) =================
S9, C9 = 4.2, (700, 410)
def circ3(cx, cy, z, r, n=36):
    return [(cx + r * math.cos(2 * math.pi * k / n), cy + r * math.sin(2 * math.pi * k / n), z) for k in range(n)]
HZ = 12
holes = [(-20, -8), (20, -8)]
hsvg = ''
for i, (hx, hy) in enumerate(holes):
    hsvg += poly3(circ3(hx, hy, HZ, 3.2), S9, C9, '#15181b', .92, TQ, 2.0)
    hsvg += poly3(circ3(hx, hy, HZ - 12, 3.2), S9, C9, OR, .0, OR, 1.2, dash='4 3')
    hsvg += line3((hx - 3.2, hy, HZ), (hx - 3.2, hy, 0), S9, C9, OR, 1.2, dash='4 3') + line3((hx + 3.2, hy, HZ), (hx + 3.2, hy, 0), S9, C9, OR, 1.2, dash='4 3')
hov9 = poly3(circ3(0, 4, HZ, 3.2), S9, C9, '#ffffff', .10, '#ffffff', 1.4, dash='3 3')
# Panel behaviour v2 (2026-12-05): a hole changes the existing body, so the live preview is the WHOLE holed body,
# translucent turquoise over the unchanged original (self-approved guess, DESIGN.md section 15).
body_tint9 = ''.join(poly3(ps, S9, C9, TQ, .22, TQ, 1.1) for b in BRACKET for ps, n in b)
hl = at((-20, -8, HZ), S9, C9)
cur = at((0, 4, HZ), S9, C9)
hbody = (
    '<div class="row">Type' + seg(['Simple', 'Counterbore', 'Countersink'], 'Simple') + '</div>'
    + frow('Diameter', '6.40 mm', True)
    + '<div class="row">Depth' + seg(['Through all', 'Distance'], 'Through all') + '</div>'
    + '<div class="row">Points<div style="flex:1;text-align:right">' + pick('Point 1', TQ) + pick('Point 2', TQ) + pick_add('+ click face') + '</div></div>'
    + '<div class="res">Holes <b>2</b> on <b>Extrude 1 top face</b> · Ø 6.40 mm through<br>Click more points on the same face; type X / Y in the point chip to place exactly.</div>')
f9 = pg(grid(S9, C9), part_svg('lit', OBLIQUE, S9, C9, solids=BRACKET, grid=False), body_tint9, hsvg, hov9,
        label_c(int(hl[0]) - 70, int(hl[1]) - 48, '<span style="color:#ff8a3d;font-weight:700">Ø 6.40 mm</span> · through'),
        label_c(int(cur[0]) - 10, int(cur[1]) - 44, 'X 0.00 · Y 4.00 mm', color='#ffffff'),
        panel('Part 1 · Extrude 1', 'Hole 1', hbody),
        sel_part('Face', left=372),
        *shell2('Bracket · Part · <b>Hole</b> · click points on a planar face', rail_part(on='Hole'), None,
                note(116, 450, 1, 'Hole is on the Part rail after Chamfer, with no key (H is Hide). Click points on one planar face; each click adds a hole there. Counterbore and Countersink add their own size rows.', 255),
                note(900, 190, 2, 'The whole holed body previews translucent turquoise over the unchanged original; placed holes show turquoise rims and an orange dashed bore. The hovered spot shows a white dashed ring with live X / Y. Enter / OK applies and returns to Select, Esc cancels.', 250),
                note(900, 340, 3, 'The face is stored as feature + role (ARCHITECTURE §18 item 28); point positions are in that face\'s plane. One OK adds one Hole row (one cut of all holes).', 250)))
FRAMES['solid-09-hole-panel'] = f9


# ================= 10: Revolve (closed XZ profile + axis -> turquoise preview) =================
def revolve_svg(profile_rz, s, c, segs=48):
    pr = lambda p: proj(p, OBLIQUE, s, c)
    out = ['<defs><filter id="csr" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="9"/></filter></defs>']
    rmax = max(r for r, _ in profile_rz)
    shadow_pts = [pr((-2 + (rmax + 1) * math.cos(2 * math.pi * k / 24), 3 + (rmax + 1) * math.sin(2 * math.pi * k / 24), 0)) for k in range(24)]
    out.append(f'<polygon points="{" ".join(f"{x:.1f},{y:.1f}" for x, y, _ in shadow_pts)}" fill="#000" opacity=".48" filter="url(#csr)"/>')
    faces = []
    edge_vis = {}
    n_pts = len(profile_rz)
    for ei in range(n_pts):
        r0, z0 = profile_rz[ei]
        r1, z1 = profile_rz[(ei + 1) % n_pts]
        dr, dz = r1 - r0, z1 - z0
        ln = math.hypot(dr, dz) or 1.0
        nr, nz = dz / ln, -dr / ln
        for k in range(segs):
            t0 = 2 * math.pi * k / segs
            t1 = 2 * math.pi * (k + 1) / segs
            tm = (t0 + t1) / 2
            n3 = (nr * math.cos(tm), nr * math.sin(tm), nz)
            is_vis = _rot(n3, OBLIQUE)[1] < -0.02
            if is_vis:
                edge_vis.setdefault((ei, k), True)
                edge_vis.setdefault(((ei + 1) % n_pts, k), True)
                pts3 = [(r0 * math.cos(t0), r0 * math.sin(t0), z0),
                        (r1 * math.cos(t0), r1 * math.sin(t0), z1),
                        (r1 * math.cos(t1), r1 * math.sin(t1), z1),
                        (r0 * math.cos(t1), r0 * math.sin(t1), z0)]
                q = [pr(p) for p in pts3]
                faces.append((sum(t[2] for t in q) / 4, q, n3))
    faces.sort(key=lambda f: -f[0])
    out.append('<g opacity=".82">')
    for _, q, n3 in faces:
        fill = blend(_shade(n3, 'lit'), TQ, 0.52)
        pts = ' '.join(f'{x:.1f},{y:.1f}' for x, y, _ in q)
        out.append(f'<polygon points="{pts}" fill="{fill}" stroke="{fill}" stroke-width="0.9" stroke-linejoin="round"/>')
    out.append('</g>')
    for vi, (rv, zv) in enumerate(profile_rz):
        for k in range(segs):
            t0 = 2 * math.pi * k / segs
            t1 = 2 * math.pi * (k + 1) / segs
            p0 = pr((rv * math.cos(t0), rv * math.sin(t0), zv))
            p1 = pr((rv * math.cos(t1), rv * math.sin(t1), zv))
            if edge_vis.get((vi, k)):
                out.append(f'<path d="M{p0[0]:.1f} {p0[1]:.1f}L{p1[0]:.1f} {p1[1]:.1f}" stroke="{TQ}" stroke-opacity=".9" stroke-width="1.35" stroke-linecap="round"/>')
            else:
                out.append(f'<path d="M{p0[0]:.1f} {p0[1]:.1f}L{p1[0]:.1f} {p1[1]:.1f}" stroke="{TQ}" stroke-opacity=".24" stroke-width="0.9" stroke-dasharray="3 3"/>')
    return f'<svg style="position:absolute;left:0;top:0" width="{W}" height="{H}" fill="none">{"".join(out)}</svg>'


S10, C10 = 4.4, (685, 445)
prof_rz = [(10, 0), (32, 0), (32, 10), (21, 10), (21, 36), (10, 36)]
vol_mm3 = round(math.pi * ((32**2 - 10**2) * 10 + (21**2 - 10**2) * 26))
xz_plane = [(-10, 0, -4), (42, 0, -4), (42, 0, 44), (-10, 0, 44)]
prof_3d = [(r, 0, z) for r, z in prof_rz]
pq = [at(p, S10, C10) for p in prof_3d]
pnodes = ''.join(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="4.2" fill="{TQ}" stroke="#ffffff" stroke-width="1.4"/>' for x, y in pq)
arc_pts = [at((9 * math.cos(a), 9 * math.sin(a), 49), S10, C10) for a in [math.radians(d) for d in range(-25, 250, 12)]]
arc_d = 'M' + 'L'.join(f'{x:.1f} {y:.1f}' for x, y in arc_pts)
ax_ang = math.atan2(arc_pts[-1][1] - arc_pts[-2][1], arc_pts[-1][0] - arc_pts[-2][0])
ax_tip = arc_pts[-1]
ah1 = (ax_tip[0] - 8 * math.cos(ax_ang - 0.55), ax_tip[1] - 8 * math.sin(ax_ang - 0.55))
ah2 = (ax_tip[0] - 8 * math.cos(ax_ang + 0.55), ax_tip[1] - 8 * math.sin(ax_ang + 0.55))
rev_arc = (f'<svg style="position:absolute;left:0;top:0" width="{W}" height="{H}" fill="none">'
           f'<path d="{arc_d}" stroke="{OR}" stroke-width="2.0" stroke-linecap="round"/>'
           f'<path d="M{ah1[0]:.1f} {ah1[1]:.1f}L{ax_tip[0]:.1f} {ax_tip[1]:.1f}L{ah2[0]:.1f} {ah2[1]:.1f}" stroke="{OR}" stroke-width="2.0" stroke-linecap="round" stroke-linejoin="round"/>'
           '</svg>')
ax_top = at((0, 0, 55), S10, C10)
pr_lbl = at((32, 0, 5), S10, C10)
arc_lbl = at((9 * math.cos(math.radians(150)), 9 * math.sin(math.radians(150)), 49), S10, C10)
rbody = (
    '<div class="blk">Profile</div>' + pick('Profile 1', TQ, '1 picked') + pick_add('+ pick')
    + '<div class="blk">Axis</div>'
    + '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:3px">'
    + f'<span class="pk" style="margin:0"><i style="background:{OR}"></i>Line 1 <u>✕</u></span>'
    + seg(['X', 'Y', 'Z'], '') + '</div>'
    + frow('Angle', '360.00°', True)
    + fseg(['Full', 'One side', 'Two sides'], 'Full')
    + '<div class="blk">Operation</div>'
    + fseg(['New body', 'Join', 'Cut'], 'New body')
    + f'<div class="res">Body <b>New (Body 1)</b> · <b>360.00°</b> full revolve<br>Volume <b>{vol_mm3:,} mm³</b> · Sketch 1 on XZ</div>')
f10 = pg(grid(S10, C10),
         poly3(xz_plane, S10, C10, '#8b939b', .04, '#8b939b', 1.0, dash='4 4'),
         revolve_svg(prof_rz, S10, C10),
         poly3(prof_3d, S10, C10, TQ, .28, '#e9ecef', 2.4, extra=pnodes),
         line3((0, 0, -14), (0, 0, 55), S10, C10, OR, 2.4, dash='7 4'),
         rev_arc,
         label_c(int(ax_top[0]) - 132, int(ax_top[1]) - 16, '<span style="color:#ff8a3d;font-weight:700">Axis</span> · Line 1 (Z)', OR),
         label_c(int(arc_lbl[0]) + 42, int(arc_lbl[1]) - 16, '<span style="color:#ff8a3d;font-weight:700">360.00°</span> · Full', OR),
         label_c(int(pr_lbl[0]) + 16, int(pr_lbl[1]) + 8, '<span style="color:#2ec4c6;font-weight:700">Profile</span> · Sketch 1 (XZ)', TQ),
         *shell2('Bracket · Part · <b>Revolve</b> · Sketch 1 · 360.00°', rail_part(on='Revolve'), None,
                 note(116, 480, 1, 'On the Part rail after Extrude (no key; R stays Rectangle). Pick a closed profile, then a sketch/construction line or an <b>X / Y / Z</b> base axis chip. A profile cannot cross the axis.', 260),
                 note(900, 150, 2, 'Angle defaults to <b>360.00° Full</b>. <b>One side</b> sweeps an angle with a flip; <b>Two sides</b> adds a second angle. Partial revolves get planar <b>cap:start</b> / <b>cap:end</b> roles; curved faces have no stable role yet.', 255),
                 note(900, 315, 3, '<b>Operation</b> (New body, Join, Cut) matches Extrude. One ✓ OK adds one <b>Revolve N</b> row to the Features timeline and one undo step.', 255)),
         panel('Part 1 · Sketch 1', 'Revolve 1', rbody))
FRAMES['solid-10-revolve-panel'] = f10

# ================= 11: Chamfer (built, shared panel architecture with Fillet) =================
S11, C11 = 4.2, (700, 410)
D11 = 4.5
cband_top = [(-40, -25 + D11, 12), (40, -25 + D11, 12), (40, -25, 12 - D11), (-40, -25, 12 - D11)]
cband_l = [(-40 + D11, -25, 0), (-40, -25 + D11, 0), (-40, -25 + D11, 12), (-40 + D11, -25, 12)]
cband_r = [(40 - D11, -25, 0), (40, -25 + D11, 0), (40, -25 + D11, 12), (40 - D11, -25, 12)]
cbands = ''.join(poly3(b, S11, C11, TQ, .42, TQ, 1.4) for b in (cband_top, cband_l, cband_r))
chot = ''.join(line3(a, b, S11, C11, TQ, 3.4) for a, b in [((-40, -25, 12), (40, -25, 12)), ((-40, -25, 0), (-40, -25, 12)), ((40, -25, 0), (40, -25, 12))])
cbody_tint = ''.join(poly3(ps, S11, C11, TQ, .22, TQ, 1.1) for b in BRACKET for ps, n in b)
clab = at((0, -25, 12 - D11), S11, C11)
cbody = (
    '<div class="row">Type' + seg(['Equal', '2 dist.', 'Dist. + ∠'], 'Equal') + '</div>'
    + frow('Distance', '3.00 mm', True)
    + '<div class="row">Tangent chain' + seg(['On', 'Off'], 'On') + '</div>'
    + '<div class="res">Edges <b>3 picked</b> · <b>0</b> added by the tangent chain<br>Fails (and keeps the last good solid) if the size is bigger than the faces it touches.</div>')
f11 = pg(grid(S11, C11), part_svg('lit', OBLIQUE, S11, C11, solids=BRACKET, grid=False), cbody_tint, cbands, chot,
         label_c(int(clab[0]) - 36, int(clab[1]) + 22, '<span style="color:#ff8a3d;font-weight:700">3.00 mm</span> · 45°'),
         panel('Part 1', 'Chamfer 1', cbody),
         sel_part('Edge', left=372),
         *shell2('Bracket · Part · <b>Chamfer</b> (Shift+C) · 3 edges · Equal 3.00 mm', rail_part(on='Chamfer'), right_rail_live('part', on=''),
                 note(116, 405, 1, 'Chamfer (<b>Shift+C</b>) is built alongside Fillet: choose <b>Equal</b>, <b>2 dist.</b> (Distance 1 + Distance 2), or <b>Dist. + ∠</b>.', 255),
                 note(900, 190, 2, 'The whole chamfered body previews translucent turquoise over the unchanged original; flat bevel bands show the cut faces. Enter / OK applies, Esc cancels.', 255),
                 note(900, 340, 3, 'Edges store feature + role references so upstream edits re-apply cleanly; fails safely keeping the last good solid if oversized.', 255)))
FRAMES['solid-11-chamfer-panel'] = f11

# ================= 12: Shell (planned: hollow solid with removed faces and uniform wall thickness) =================
S12, C12 = 4.2, (700, 410)
T12 = 4.0
shell_outer = ''.join(poly3(ps, S12, C12, TQ, .18, TQ, 1.2) for b in BRACKET for ps, n in b)
inner_cavity = [
    [(-40 + T12, -25 + T12, 12), (40 - T12, -25 + T12, 12), (40 - T12, 13, 12), (-40 + T12, 13, 12)],
    [(-40 + T12, -25 + T12, T12), (40 - T12, -25 + T12, T12), (40 - T12, 13, T12), (-40 + T12, 13, T12)],
    [(-40 + T12, 13 + T12, 62), (40 - T12, 13 + T12, 62), (40 - T12, 25 - T12, 62), (-40 + T12, 25 - T12, 62)],
]
cavity_svg = ''.join(poly3(q, S12, C12, OR, .24, OR, 1.6, dash='5 3') for q in inner_cavity)
slab = at((0, -6, 12), S12, C12)
sbody = (
    '<div class="blk">Faces to remove</div>' + pick('Top face', OR) + pick('Wall top', OR) + pick_add('+ pick')
    + frow('Thickness', '2.00 mm', True)
    + '<div class="row">Direction' + seg(['Inside', 'Outside', 'Centered'], 'Inside') + '</div>'
    + '<div class="res">Wall <b>2.00 mm</b> inward · <b>2 open faces</b><br>Uniform wall across the remaining faces; closed shell if 0 faces picked.</div>')
f12 = pg(grid(S12, C12), part_svg('lit', OBLIQUE, S12, C12, solids=BRACKET, grid=False), shell_outer, cavity_svg,
         label_c(int(slab[0]) - 20, int(slab[1]) - 36, '<span style="color:#ff8a3d;font-weight:700">Removed</span> · 2.00 mm wall', OR),
         panel('Part 1', 'Shell 1', sbody),
         sel_part('Face', left=372),
         *shell2('Bracket · Part · <b>Shell</b> (planned) · 2 faces · 2.00 mm inward', rail_part(on='Shell'), right_rail_live('part', on=''),
                 note(116, 455, 1, 'Planned Shell tool: pick faces to open (orange) or leave empty for a hollow closed cavity, then set wall Thickness.', 255),
                 note(900, 190, 2, 'Guess (Q33): Inside offsets inward (safe default), Outside offsets outward, Centered splits half each way.', 255),
                 note(900, 325, 3, 'Guess (Q34): One ✓ OK records one <b>Shell N</b> timeline row; oversized thickness keeps the last good solid with a warning.', 255)))
FRAMES['solid-12-shell-panel'] = f12

# ================= 19: Split body reopened for editing (Body and Keep unlocked) =================
S19, C19 = 4.2, (720, 420)
O19 = (-40, -25, 0)
split_a_cells = {c_ for c_ in bracket_cells if c_[0] < 5}
split_b_cells = {c_ for c_ in bracket_cells if c_[0] >= 5}
split_reopen_body = (
    '<div class="blk" style="display:flex;justify-content:space-between;align-items:center">'
    '<span>Body to split</span><span style="color:#2ec4c6;font-size:10.5px;font-weight:700">Unlocked</span></div>'
    '<div>'
    '<span class="pk" style="border-color:#2ec4c6;box-shadow:0 0 0 1px #2ec4c644"><i style="background:#2ec4c6"></i>Body 1</span>'
    '<span class="pk" style="color:var(--dim)"><i style="background:#8b939b"></i>Body 2</span>'
    '</div>'
    '<div class="blk">Splitting tool</div>'
    + fseg(['Axis', 'Face', 'Sketch', 'Body'], 'Axis')
    + '<div class="row">Plane' + seg(['X', 'Y', 'Z'], 'Z') + '</div>'
    + frow('Offset', '10.00 mm', True)
    + '<div class="row"><span>Keep</span>' + seg(['Both', 'A', 'B'], 'A') + '</div>'
    + f'<div class="res">Bodies <b>1 → 1</b> · <b style="color:#2ec4c6">A</b> {len(split_a_cells)*1000:,} mm³<br>Side B dropped on re-apply; downstream features rebuild.</div>'
)
cut_plane_pts = [(10, -30, -4), (10, 30, -4), (10, 30, 50), (10, -30, 50)]
f19 = pg(
    grid(S19, C19),
    vox_svg(split_b_cells, CELL, O19, S19, C19, dim=.25),
    vox_svg(split_a_cells, CELL, O19, S19, C19, tint=lambda cell: (TQ, .34)),
    poly3(cut_plane_pts, S19, C19, OR, .12, OR, 1.5, dash='5 4'),
    label_c(760, 215, '<span style="color:#ff8a3d;font-weight:700">Z (YZ)</span> + 10.00 mm', OR),
    panel('Split 1 · editing', 'Body & Keep unlocked', split_reopen_body, w=276),
    *shell2(
        'Bracket · Part · <b>Editing Split 1</b> · Body &amp; Keep unlocked',
        left_rail_live('part', on='Split'),
        right_rail_live('part', on=''),
        note(84, 488, 1, 'Reopening Split 1 from Features unlocks both <b>Body to split</b> (pick Body 1 or Body 2) and <b>Keep</b> (Both / A / B or Outside / Inside).', 276),
        note(890, 175, 2, 'Switching Keep from Both to A drops side B cleanly on OK and rebuilds downstream timeline features with one undo entry.', 260),
        slider_r=False,
    ),
    right_slider('OFFS', 45, 'var(--tq)'),
)
FRAMES['solid-19-split-reopen-edit'] = f19


def render(names=None, html_only=False):
    items = [(n, FRAMES[n]) for n in names] if names else FRAMES.items()
    for name, html in items:
        hp = os.path.join(HERE, name + '.html')
        open(hp, 'w', encoding='utf-8').write(html)
        if html_only:
            print(name + '.html')
            continue
        CHROME = os.environ.get('CHROME') or shutil.which('google-chrome') or shutil.which('chromium') or shutil.which('chrome')
        from PIL import Image
        png = os.path.join(HERE, name + '.png')
        subprocess.run([CHROME, '--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1', '--window-size=1280,720',
                        f'--screenshot={png}', Path(hp).as_uri()], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        im = Image.open(png).convert('RGB')
        im.crop((0, 0, 1280, 720)).save(png)
        print(name + '.png', Image.open(png).size)


if __name__ == '__main__':
    args = sys.argv[1:]
    html_only = '--html-only' in args
    args = [a for a in args if a != '--html-only']
    render(args or None, html_only=html_only)
