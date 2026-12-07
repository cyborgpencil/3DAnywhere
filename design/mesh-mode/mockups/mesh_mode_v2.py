# Mesh Mode on the desktop (1280 x 720): mode switch, vertex / edge / face selection, mesh tools and Extrude face.
# Approved 2026-12-04 (design only; nothing built). Uses the shared mockup kit; writes HTML next to this file.
# Usage: python mesh_mode_v2.py, then python ../../mockup-kit/render_v2.py --size 1280x720 --scale 1 mesh-mode-0*.html
import math, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'mockup-kit'))
from desktop_kit import *  # noqa: F401,F403
from desktop_kit import I, W, H, right_rail, SLIDERS, tabs, pill, page, part_svg, box, grid_svg, proj, _rot, _shade, BRACKET, LIT_BG, CURSOR, chip, btn  # noqa: F401
from view_cube_kit import OBLIQUE, cube_block  # noqa: F401
import sketch_tools_kit as sk  # noqa: F401
from sketch_tools_kit import note as _note, EXTRA_CSS

TQ, OR = '#2ec4c6', '#ff8a3d'

# ---------- guesses used by the drawing (all listed in GUESSES.txt) ----------
S, C = 5.6, (672, 436)           # mesh frames zoom a little closer than the 4.2 px/mm of the Part frames
BOX = (3, 3, 2, 48, 48, 32)      # Mesh 1: 3 x 3 x 2 segments, 48 x 48 x 32 mm, 16 mm cells
BRACKET_OFF = (-104, 4, 0)       # the Part 1 bracket sits to the left, dimmed (locked) in Mesh Mode
EXTRUDE_MM = 12

# ---------- extra icons ----------
I.update(
    m_add='<path d="M12 3l7 4v7l-7 4-7-4V7z"/><path d="M5 7l7 4 7-4M12 11v7"/>',
    m_ext='<path d="M5 20h14v-6H5z"/><path d="M12 12V4M8 8l4-4 4 4"/>',
    m_sub='<rect x="4" y="4" width="16" height="16" rx="1"/><path d="M12 4v16M4 12h16"/>',
    m_mrg='<circle cx="5" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/><circle cx="12" cy="12" r="2.6"/><path d="M7.5 12h2M16.5 12h-2"/>',
    m_del='<path d="M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13"/>',
    m_inset='<rect x="3" y="3" width="18" height="18" rx="1"/><rect x="8" y="8" width="8" height="8"/>',
    m_loop='<rect x="4" y="4" width="16" height="16"/><path d="M4 12h16" stroke-dasharray="2 2"/>',
    m_bridge='<path d="M4 7h5M15 7h5M4 17h5M15 17h5M9 7c2 0 4 0 6 0M9 17h6M9 7v10M15 7v10"/>',
    p_cube='<path d="M12 3l7 4v10l-7 4-7-4V7z"/><path d="M5 7l7 4 7-4M12 11v10"/>',
    p_sphere='<circle cx="12" cy="12" r="8"/><ellipse cx="12" cy="12" rx="8" ry="3"/><path d="M12 4v16"/>',
    p_cyl='<ellipse cx="12" cy="6" rx="6" ry="2.5"/><path d="M6 6v12a6 2.5 0 0 0 12 0V6"/>',
    p_plane='<path d="M4 16l4-9h12l-4 9z"/>',
    p_cone='<path d="M12 4L5 18a7 2.5 0 0 0 14 0z"/>', p_torus='<ellipse cx="12" cy="12" rx="9" ry="5"/><ellipse cx="12" cy="12" rx="3.5" ry="1.6"/>')

CSS_MESH = EXTRA_CSS + '''
.mlabel{font-size:9.5px;letter-spacing:.6px;text-transform:uppercase;color:var(--dim);font-weight:700;margin:2px 0 2px 4px;align-self:flex-start}
.mdd{width:62px;height:30px;border-radius:9px;background:var(--bg);border:1px solid var(--line);display:flex;align-items:center;justify-content:space-between;padding:0 6px 0 8px;box-sizing:border-box;font-size:11.5px;font-weight:700;color:var(--txt);margin-bottom:4px}
.mdd i{border:4px solid transparent;border-top-color:var(--dim);margin-top:4px}
.fo2.dis{opacity:.4}
.mini{font-size:11px;color:var(--dim)}
.cardrow{display:flex;gap:8px;margin-top:10px}
.cardrow div{flex:1;text-align:center;padding:8px 6px;border-radius:10px;font-size:12px;font-weight:600;border:1px solid var(--line);background:var(--bg);color:var(--txt)}
.cardrow .pri{background:var(--tq);color:#0d1f20;border-color:var(--tq)}
.slide{position:absolute;left:84px;top:62px;width:262px;background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:12px 14px;box-shadow:0 8px 24px #0009;color:var(--txt);font-size:12.5px}
.slide .ctx{font-size:11px;color:var(--dim);margin-bottom:8px;display:flex;justify-content:space-between}
.slide .res{margin-top:10px;padding:8px 10px;border-radius:10px;background:var(--bg);font-size:11.5px;color:var(--dim);line-height:1.5}
.slide .res b{color:var(--txt);font-weight:600}
.kb{display:inline-flex;align-items:center;justify-content:center;min-width:16px;height:16px;padding:0 4px;border:1px solid var(--line);border-bottom-width:2px;border-radius:4px;font-size:10px;color:var(--txt);background:var(--bg);font-weight:600;margin-left:6px}
'''


def pg(*parts, bg=LIT_BG):
    return page(*parts, bg=bg).replace('</style>', CSS_MESH + '</style>', 1)


def note(x, y, n, text, w=None):
    return _note(x, y, n, text, w)


# ---------- left rail with the Mode drop-down ----------
def mode_head(sel):
    return f'<div class="mlabel">Mode</div><div class="mdd">{sel}<i></i></div>'


MESH_LIVE = ('Add', 'Extrude', 'Subdivide', 'Merge', 'Delete')
MESH_ITEMS = [('m_add', 'Add'), ('m_ext', 'Extrude'), ('m_sub', 'Subdivide'), ('m_mrg', 'Merge'), ('m_del', 'Delete')]


def rail_mesh(on='', enabled=MESH_LIVE):
    body = ''.join(btn(k, l, 'on' if l == on else ('' if l in enabled else 'off')) for k, l in MESH_ITEMS)
    return f'<div class="rail l">{mode_head("Mesh")}{body}<div class="spacer"></div><div class="sep"></div>{btn("feat", "Features")}</div>'


def rmesh(on='Select'):
    return right_rail_live('part', on=on)


def seg(items, sel):
    return '<div class="seg">' + ''.join(f'<div class="sel">{t}</div>' if t == sel else f'<div>{t}</div>' for t in items) + '</div>'


def sel_panel(mode, xray=False, left=350, extra=''):
    names = {'body': 'Body', 'vertex': 'Vertex', 'edge': 'Edge', 'face': 'Face'}
    k = {'Vertex': '1', 'Edge': '2', 'Face': '3'}
    segs = ''.join(f'<div class="{"sel" if names[mode] == n else ""}">{n}{("<span class=kb>" + k[n] + "</span>") if n in k else ""}</div>' for n in names.values())
    return (f'<div class="panel" style="left:{left}px;top:62px;padding:8px 10px;display:flex;gap:10px;align-items:center">'
            f'<span style="color:var(--dim);font-size:11px">Select</span><div class="seg">{segs}</div>'
            f'<div class="seg"><div class="{"sel" if xray else ""}">X-ray</div></div>{extra}</div>')


# ---------- tiny polygon-mesh model (indexed vertices, quad faces) ----------
class Mesh:
    def __init__(self):
        self.v, self.f, self._k = [], [], {}

    def vid(self, p):
        key = tuple(round(c, 3) for c in p)
        if key not in self._k:
            self._k[key] = len(self.v)
            self.v.append(key)
        return self._k[key]

    def add(self, pts, outward, tag=None):
        ids = [self.vid(p) for p in pts]
        self.f.append({'v': ids, 'tag': tag, 'out': outward})

    def finish(self):
        for fc in self.f:
            ps = [self.v[i] for i in fc['v']]
            e1 = [ps[1][k] - ps[0][k] for k in range(3)]
            e2 = [ps[3][k] - ps[0][k] for k in range(3)]
            n = (e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0])
            if sum(a * b for a, b in zip(n, fc['out'])) < 0:
                fc['v'] = [fc['v'][0], fc['v'][3], fc['v'][2], fc['v'][1]]
                n = tuple(-a for a in n)
            l = math.sqrt(sum(a * a for a in n)) or 1
            fc['n'] = tuple(a / l for a in n)
            fc['c'] = tuple(sum(p[k] for p in ps) / 4 for k in range(3))
        self.e = {}
        for i, fc in enumerate(self.f):
            for k in range(4):
                a, b = fc['v'][k], fc['v'][(k + 1) % 4]
                self.e.setdefault((min(a, b), max(a, b)), []).append(i)
        return self


def make_box(nx, ny, nz, sx, sy, sz, off=(0, 0, 0)):
    m = Mesh()
    xs = [-sx / 2 + sx * i / nx + off[0] for i in range(nx + 1)]
    ys = [-sy / 2 + sy * j / ny + off[1] for j in range(ny + 1)]
    zs = [sz * k / nz + off[2] for k in range(nz + 1)]
    for i in range(nx):
        for j in range(ny):
            q = lambda z: [(xs[i], ys[j], z), (xs[i + 1], ys[j], z), (xs[i + 1], ys[j + 1], z), (xs[i], ys[j + 1], z)]
            m.add(q(zs[-1]), (0, 0, 1), ('top', i, j))
            m.add(q(zs[0]), (0, 0, -1), ('bottom', i, j))
    for i in range(nx):
        for k in range(nz):
            for y, out, t in ((ys[0], (0, -1, 0), 'front'), (ys[-1], (0, 1, 0), 'back')):
                m.add([(xs[i], y, zs[k]), (xs[i + 1], y, zs[k]), (xs[i + 1], y, zs[k + 1]), (xs[i], y, zs[k + 1])], out, (t, i, k))
    for j in range(ny):
        for k in range(nz):
            for x, out, t in ((xs[-1], (1, 0, 0), 'right'), (xs[0], (-1, 0, 0), 'left')):
                m.add([(x, ys[j], zs[k]), (x, ys[j + 1], zs[k]), (x, ys[j + 1], zs[k + 1]), (x, ys[j], zs[k + 1])], out, (t, j, k))
    return m.finish()


def base_mesh():
    return make_box(*BOX)


def extruded_mesh(d):
    """Mesh 1 with the centre quad of the top face pushed up by d mm (the operation preview in frame 06)."""
    m = Mesh()
    nx, ny, nz, sx, sy, sz = BOX
    src = make_box(*BOX)
    for fc in src.f:
        ps = [src.v[i] for i in fc['v']]
        if fc['tag'] == ('top', 1, 1):
            hi = [(p[0], p[1], p[2] + d) for p in ps]
            m.add(hi, (0, 0, 1), ('cap', 1, 1))
            for a in range(4):
                p0, p1 = ps[a], ps[(a + 1) % 4]
                q0, q1 = hi[a], hi[(a + 1) % 4]
                mid = ((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2)
                out = (mid[0], mid[1], 0)
                m.add([p0, p1, q1, q0], out, ('wall', a, 0))
        else:
            m.add(ps, fc['out'], fc['tag'])
    return m.finish()


def counts(m):
    return len(m.v), len(m.e), len(m.f)


# ---------- drawing ----------
def P(p, off=(0, 0, 0)):
    return proj((p[0] + off[0], p[1] + off[1], p[2] + off[2]), OBLIQUE, S, C)


def vis(n):
    return _rot(n, OBLIQUE)[1] < -0.02


def pts_of(m, ids):
    return ' '.join(f'{P(m.v[i])[0]:.1f},{P(m.v[i])[1]:.1f}' for i in ids)


def mesh_svg(m, mode=None, sel=(), hov=None, wire=True, preview=(), faint_walls=(), xray=False):
    """mode in (None, 'vertex', 'edge', 'face'). sel / hov are vertex ids, (a, b) edge keys or face indexes by mode."""
    out = ['<defs><filter id="cs2" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="9"/></filter></defs>']
    xs = [p[0] for p in m.v]; ys = [p[1] for p in m.v]
    fp = [(min(xs) - 3, min(ys) - 1), (max(xs) + 1, min(ys) - 1), (max(xs) + 1, max(ys) + 5), (min(xs) - 3, max(ys) + 5)]
    out.append('<polygon points="' + ' '.join(f'{P((x - 2, y + 3, 0))[0]:.1f},{P((x - 2, y + 3, 0))[1]:.1f}' for x, y in fp) + '" fill="#000" opacity=".5" filter="url(#cs2)"/>')
    order = sorted([i for i, fc in enumerate(m.f) if vis(fc['n'])], key=lambda i: -sum(P(m.v[k])[2] for k in m.f[i]['v']))
    for i in order:
        fc = m.f[i]
        fill = _shade(fc['n'], 'lit')
        out.append(f'<polygon points="{pts_of(m, fc["v"])}" fill="{fill}" stroke="{fill}" stroke-width="0.8" stroke-linejoin="round"/>')
    visible_e = [e for e, fs in m.e.items() if any(vis(m.f[i]['n']) for i in fs)]
    visible_v = sorted({k for e in visible_e for k in e})
    if wire:
        for a, b in visible_e:
            (x0, y0, _), (x1, y1, _) = P(m.v[a]), P(m.v[b])
            out.append(f'<path d="M{x0:.1f} {y0:.1f}L{x1:.1f} {y1:.1f}" stroke="#1b1f23" stroke-opacity=".55" stroke-width="1"/>')
    # operation preview: turquoise tint on the new faces
    for i in preview:
        if vis(m.f[i]['n']):
            out.append(f'<polygon points="{pts_of(m, m.f[i]["v"])}" fill="{TQ}" fill-opacity=".38" stroke="{TQ}" stroke-width="1.6" stroke-linejoin="round"/>')
    if mode == 'face':
        for i in sel:
            if vis(m.f[i]['n']):
                out.append(f'<polygon points="{pts_of(m, m.f[i]["v"])}" fill="{TQ}" fill-opacity=".42" stroke="{TQ}" stroke-width="2.6" stroke-linejoin="round"/>')
        if hov is not None and hov not in sel and vis(m.f[hov]['n']):
            out.append(f'<polygon points="{pts_of(m, m.f[hov]["v"])}" fill="#ffffff" fill-opacity=".22" stroke="#e9ecef" stroke-width="1.8" stroke-linejoin="round"/>')
        for i in order:  # face dots at the face centres (the click targets in Face mode)
            x, y, _ = P(m.f[i]['c'])
            on = i in sel
            out.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{3.4 if on else 2.4}" fill="{"#ffffff" if on else "#1b1f23"}" fill-opacity="{1 if on else .7}" stroke="{TQ if on else "none"}" stroke-width="1.5"/>')
    elif mode == 'edge':
        for e in sel:
            (x0, y0, _), (x1, y1, _) = P(m.v[e[0]]), P(m.v[e[1]])
            out.append(f'<path d="M{x0:.1f} {y0:.1f}L{x1:.1f} {y1:.1f}" stroke="{TQ}" stroke-width="3.6" stroke-linecap="round"/>')
        if hov is not None:
            (x0, y0, _), (x1, y1, _) = P(m.v[hov[0]]), P(m.v[hov[1]])
            out.append(f'<path d="M{x0:.1f} {y0:.1f}L{x1:.1f} {y1:.1f}" stroke="#ffffff" stroke-opacity=".55" stroke-width="6.5" stroke-linecap="round"/>'
                       f'<path d="M{x0:.1f} {y0:.1f}L{x1:.1f} {y1:.1f}" stroke="#e9ecef" stroke-width="2.4" stroke-linecap="round"/>')
        for k in visible_v:  # small, quiet corner dots only where a selected edge ends
            if any(k in e for e in sel):
                x, y, _ = P(m.v[k])
                out.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="2.6" fill="#ffffff" stroke="{TQ}" stroke-width="1.4"/>')
    elif mode == 'vertex':
        for k in visible_v:
            x, y, _ = P(m.v[k])
            if k in sel:
                out.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="5.4" fill="{TQ}" stroke="#ffffff" stroke-width="1.6"/>')
            elif k == hov:
                out.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="8.5" fill="#ffffff" fill-opacity=".25"/><circle cx="{x:.1f}" cy="{y:.1f}" r="5.2" fill="#e9ecef" stroke="{TQ}" stroke-width="1.8"/>')
            else:
                out.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="3.2" fill="#1b1f23" stroke="#e9ecef" stroke-width="1" stroke-opacity=".8"/>')
    return f'<svg style="position:absolute;left:0;top:0" width="{W}" height="{H}" fill="none">{"".join(out)}</svg>'


def scene_grid():
    return f'<svg style="position:absolute;left:0;top:0" width="{W}" height="{H}" fill="none" stroke-width="1">{grid_svg("lit", OBLIQUE, S, C, 0.0, 170, 10)}</svg>'


def bracket_dim(opacity=.3, s=None, c=None, off=None):
    svg = part_svg('lit', OBLIQUE, s or S, c or C, solids=BRACKET, offset=off or BRACKET_OFF, grid=False)
    return f'<div style="position:absolute;inset:0;opacity:{opacity};filter:saturate(.3)">{svg}</div>'


def vkey(m, p):
    return m.vid(p) if tuple(round(c, 3) for c in p) in m._k else None


def ekey(m, p, q):
    a, b = vkey(m, p), vkey(m, q)
    return (min(a, b), max(a, b))


def fidx(m, tag):
    return next(i for i, f in enumerate(m.f) if f['tag'] == tag)


def label(x, y, html, color='var(--txt)'):
    return (f'<div style="position:absolute;left:{x}px;top:{y}px;background:#0f1113;border:1px solid var(--tq);border-radius:8px;padding:5px 9px;'
            f'font-size:12px;color:{color};white-space:nowrap;box-shadow:0 4px 12px #000a">{html}</div>')


def tip(x, y, text):
    return (f'<div style="position:absolute;left:{x}px;top:{y}px;background:#0f1113;border:1px solid var(--line);border-radius:7px;padding:5px 9px;'
            f'font-size:11.5px;color:var(--txt);white-space:nowrap;box-shadow:0 4px 12px #000a">{text}</div>')


def shell(m_pill, left, right, *extra, active_tab='Part 1', cube=OBLIQUE, slider_r=True):
    sl = SLIDERS if slider_r else SLIDERS.replace('<div class="slider r">', '<div class="slider r" style="display:none">')
    return (pill(m_pill), left, right, sl, cube_block(cube, 'Persp'), sk.TRIAD if hasattr(sk, 'TRIAD') else TRIAD, tabs(active=active_tab), *extra)


FRAMES = {}

# ================= 01: switching into Mesh Mode (nothing to edit yet) =================
card = ('<div class="panel" style="left:800px;top:190px;width:300px;padding:14px 16px">'
        '<div class="ph" style="font-size:13px">No mesh body yet</div>'
        '<div class="mini" style="line-height:1.45">Mesh Mode edits polygon meshes: new primitives and imported STL or 3MF bodies. '
        'Part 1 is a solid, so it is locked here.</div>'
        '<div class="cardrow"><div class="pri">+ Add primitive</div><div>Convert Part 1…</div></div>'
        '<div class="mini" style="margin-top:8px">Convert makes a mesh copy. The copy cannot go back to a solid and cannot export STEP; Part 1 stays as it is.</div></div>')
f1 = pg(scene_grid(), bracket_dim(.5, 4.2, (520, 420), (0, 0, 0)),
        label(330, 540, 'Part 1 · solid · locked in Mesh Mode', 'var(--dim)'),
        card, *shell('Bracket · Mesh · <b>Select</b> · no mesh body yet', rail_mesh(enabled=('Add',)), rmesh()),
        note(130, 120, 1, 'Mesh joins Sketch and Part in the Mode drop-down (Alt+3). Switching ends open tools just like Sketch to Part does.', 250),
        note(130, 330, 2, 'With no mesh body, only Add works; the other tools are dimmed.', 190),
        note(330, 580, 3, 'Part 1 still shows, dimmed and not selectable. Booleans between mesh and solid are not offered.', 300),
        note(800, 400, 4, 'This card is a hint, not a dialog: it goes away when you add or import a mesh.', 220))
FRAMES['mesh-mode-01-mode-switch'] = f1

# ================= 02: vertex mode =================
m = base_mesh()
top = BOX[5]
hx = BOX[3] / 2
step = BOX[3] / BOX[0]
tv = lambda i, j: (-hx + step * i, -hx + step * j, top)
sel_v = [vkey(m, tv(1, 1)), vkey(m, tv(2, 1)), vkey(m, tv(2, 2))]
hov_v = vkey(m, tv(1, 2))
f2 = pg(scene_grid(), bracket_dim(), mesh_svg(m, 'vertex', sel_v, hov_v),
        sel_panel('vertex'),
        label(P(m.v[hov_v])[0] + 16, P(m.v[hov_v])[1] - 44, f'Vertex {hov_v} · ({m.v[hov_v][0]:.2f}, {m.v[hov_v][1]:.2f}, {m.v[hov_v][2]:.2f}) mm'),
        label(930, 150, '3 vertices selected'),
        tip(90, 176, 'Extrude: select a face first'),
        CURSOR.format(int(P(m.v[hov_v])[0]) + 6, int(P(m.v[hov_v])[1]) + 4),
        *shell('Bracket · Mesh · <b>Select</b> · Vertex · 3 selected', rail_mesh(enabled=('Add', 'Merge', 'Delete')), rmesh()),
        note(350, 112, 1, 'One sub-element mode at a time: Vertex, Edge or Face (keys 1, 2, 3). Body selects the whole mesh. X-ray lets you pick vertices on the far side.', 250),
        note(900, 330, 2, 'Click selects, Shift+click adds, box drag selects. Selected is turquoise; the vertex under the cursor shows a halo.', 230),
        note(130, 470, 3, 'Tools enable by selection: Merge needs 2+ vertices; Extrude needs a face; Subdivide needs a face or edge.', 235))
FRAMES['mesh-mode-02-select-vertex'] = f2

# ================= 03: edge mode (edge loop) =================
m = base_mesh()
z = BOX[5] / 2
ring = [(-hx + step * i, -hx, z) for i in range(4)] + [(hx, -hx + step * j, z) for j in range(1, 4)] + [(hx - step * i, hx, z) for i in range(1, 4)] + [(-hx, hx - step * j, z) for j in range(1, 3)]
sel_e = [ekey(m, ring[i], ring[(i + 1) % len(ring)]) for i in range(len(ring))]
hov_e = ekey(m, (-hx + step, -hx + step, top), (-hx + 2 * step, -hx + step, top))
mid = [(P(m.v[hov_e[0]])[0] + P(m.v[hov_e[1]])[0]) / 2, (P(m.v[hov_e[0]])[1] + P(m.v[hov_e[1]])[1]) / 2]
f3 = pg(scene_grid(), bracket_dim(), mesh_svg(m, 'edge', sel_e, hov_e),
        sel_panel('edge'),
        label(mid[0] + 18, mid[1] - 46, f'Edge {sorted(m.e).index(hov_e)} · 16.00 mm'),
        label(930, 150, 'Edge loop · 12 edges · 192 mm'),
        CURSOR.format(int(mid[0]) + 2, int(mid[1]) + 2),
        *shell('Bracket · Mesh · <b>Select</b> · Edge · loop of 12', rail_mesh(enabled=('Add', 'Subdivide', 'Delete')), rmesh()),
        note(350, 112, 1, 'Edge mode: Alt+click on an edge selects its whole loop (Blender convention); Shift+Alt+click adds a loop.', 240),
        note(930, 340, 2, 'The loop shows as a thick turquoise line; the hovered edge is white with a soft halo.', 220),
        note(130, 470, 3, 'Subdivide on an edge selection adds a vertex at each midpoint and splits the faces.', 220))
FRAMES['mesh-mode-03-select-edge'] = f3

# ================= 04: face mode =================
m = base_mesh()
sel_f = [fidx(m, ('top', 1, 1))]
hov_f = fidx(m, ('right', 1, 1))
c = P(m.f[sel_f[0]]['c'])
f4 = pg(scene_grid(), bracket_dim(), mesh_svg(m, 'face', sel_f, hov_f),
        sel_panel('face'),
        label(c[0] - 60, c[1] - 76, f'Face {sel_f[0]} · quad · 256 mm² · normal +Z'),
        label(930, 150, '1 face selected'),
        CURSOR.format(int(P(m.f[hov_f]['c'])[0]) + 4, int(P(m.f[hov_f]['c'])[1]) + 2),
        *shell('Bracket · Mesh · <b>Select</b> · Face · 1 selected', rail_mesh(enabled=('Add', 'Extrude', 'Subdivide', 'Delete')), rmesh()),
        note(350, 112, 1, 'Face mode: a small dot marks each face centre; click anywhere on a face. A selected face is turquoise filled; the hovered face is lighter.', 250),
        note(930, 340, 2, 'Extrude and Subdivide are live now. Imported STL triangles select as single triangles, with Select coplanar as a later helper.', 230),
        note(130, 470, 3, 'Normal and area show in the label; it replaces the Part-mode "Selected: face" chip.', 220))
FRAMES['mesh-mode-04-select-face'] = f4

# ================= 05: tools rail and the Add primitive flyout =================
m = make_box(3, 3, 2, 48, 48, 32, off=(-12, -8, 0))
sph = []
cx, cy, r = 34, 58, 14
def sp(lat, lon):
    return (cx + r * math.cos(lat) * math.cos(lon), cy + r * math.cos(lat) * math.sin(lon), r + r * math.sin(lat))
for lat_d in (-60, -30, 0, 30, 60):
    la = math.radians(lat_d)
    pts = [P(sp(la, math.radians(a))) for a in range(0, 361, 15)]
    sph.append('<polyline points="' + ' '.join(f'{x:.1f},{y:.1f}' for x, y, _ in pts) + f'" stroke="{TQ}" stroke-width="1.3" stroke-dasharray="5 4"/>')
for lon_d in range(0, 180, 22):
    lo = math.radians(lon_d)
    pts = [P(sp(math.radians(a), lo)) for a in range(-90, 271, 12)]
    sph.append('<polyline points="' + ' '.join(f'{x:.1f},{y:.1f}' for x, y, _ in pts) + f'" stroke="{TQ}" stroke-width="1.3" stroke-dasharray="5 4"/>')
sc = P((cx, cy, r))
ghost = (f'<svg style="position:absolute;left:0;top:0" width="{W}" height="{H}" fill="none">'
         f'<circle cx="{sc[0]:.1f}" cy="{sc[1]:.1f}" r="{r * S:.1f}" fill="{TQ}" fill-opacity=".10"/>' + ''.join(sph) + '</svg>')
rows = [('p_cube', 'Cube'), ('p_sphere', 'Sphere'), ('p_cyl', 'Cylinder'), ('p_plane', 'Plane')]
fly_rows = ''.join(
    f'<div class="fo2{" on" if n == "Sphere" else ""}"><svg viewBox="0 0 24 24">{I[k]}</svg><span>{n}</span></div>' for k, n in rows)
fly_rows += ''.join(f'<div class="fo2 dis"><svg viewBox="0 0 24 24">{I[k]}</svg><span>{n}</span><span class="mini">later</span></div>' for k, n in (('p_cone', 'Cone'), ('p_torus', 'Torus')))
flyout = f'<div class="cmenu flym" style="left:88px;top:112px;min-width:150px">{fly_rows}</div>'
f5 = pg(scene_grid(), bracket_dim(.35), mesh_svg(m, None, wire=True), ghost,
        flyout,
        label(sc[0] - 150, sc[1] - 118, 'Sphere · Ø 28 mm · 16 × 8 segments'),
        CURSOR.format(int(sc[0]) - 2, int(sc[1]) - 2),
        *shell('Bracket · Mesh · <b>Add</b> · Sphere · click to place, drag for size', rail_mesh(on='Add'), rmesh()),
        note(300, 112, 1, 'Add (Shift+A) opens a small menu: Cube, Sphere, Cylinder, Plane. Cone and Torus wait. Pick one, then click on the grid or a face to place it and drag to size.', 250),
        note(300, 420, 2, 'Typing a number while dragging sets the size. A slide-out panel like frame 06 holds the segment counts. The new body is Mesh 1, listed in the Outliner and not on the timeline.', 250),
        note(130, 560, 3, 'Rail order is the Blender order: Add, Extrude, Subdivide, Merge, Delete. Unbuilt tools (Inset, Bevel, Loop cut, Bridge) stay off the rail until built.', 255))
FRAMES['mesh-mode-05-tools-add-primitive'] = f5

# ================= 06: Extrude face in progress, with its slide-out panel =================
m = extruded_mesh(EXTRUDE_MM)
prev = [i for i, fc in enumerate(m.f) if fc['tag'][0] in ('cap', 'wall')]
cap = fidx(m, ('cap', 1, 1))
cc = m.f[cap]['c']
b0, b1 = P((cc[0], cc[1], top)), P(cc)
arrow = (f'<svg style="position:absolute;left:0;top:0" width="{W}" height="{H}" fill="none">'
         f'<path d="M{b1[0]:.1f} {b1[1]:.1f}L{b1[0]:.1f} {b1[1] - 46:.1f}" stroke="{OR}" stroke-width="2.2"/>'
         f'<path d="M{b1[0] - 7:.1f} {b1[1] - 38:.1f}L{b1[0]:.1f} {b1[1] - 48:.1f}L{b1[0] + 7:.1f} {b1[1] - 38:.1f}" stroke="{OR}" stroke-width="2.2" stroke-linejoin="round"/>'
         f'<circle cx="{b1[0]:.1f}" cy="{b1[1]:.1f}" r="5" fill="{OR}" stroke="#1b1e21" stroke-width="2"/>'
         f'<path d="M{b0[0] + 26:.1f} {b0[1]:.1f}L{b1[0] + 26:.1f} {b1[1]:.1f}" stroke="{OR}" stroke-width="1.2" stroke-dasharray="3 3"/></svg>')
v0, e0, fa0 = counts(base_mesh())
v1, e1, fa1 = counts(m)
slide = (f'<div class="slide"><div class="ctx"><span>Mesh 1</span><span>1 face</span></div>'
         '<div class="row">Distance<div class="field act">12.00 mm</div></div>'
         f'<div class="row">Direction{seg(["Normal", "Z"], "Normal")}</div>'
         f'<div class="row">Faces{seg(["Region", "Each"], "Region")}</div>'
         f'<div class="res">Faces <b>{fa0} → {fa1}</b> · Vertices <b>{v0} → {v1}</b><br>Adds 4 side faces; the face is moved up, not copied.</div>'
         '<div class="dbtns"><div class="no">✗ Cancel</div><div class="ok">✓ OK</div></div></div>')
f6 = pg(scene_grid(), bracket_dim(.35), mesh_svg(m, 'face', [cap], None, preview=prev), arrow,
        label(b1[0] + 30, b1[1] - 52, '<span style="color:#ff8a3d;font-weight:700">12.00 mm</span>'),
        sel_panel('face', left=352),
        slide,
        CURSOR.format(int(b1[0]) + 6, int(b1[1]) - 52),
        *shell('Bracket · Mesh · <b>Extrude</b> · Mesh 1 · drag the arrow or type a distance', rail_mesh(on='Extrude', enabled=MESH_LIVE), rmesh(on=''), slider_r=False),
        note(130, 410, 1, 'The slide-out panel is the tool card: values, one ✗ Cancel / ✓ OK pair, no tool-name heading. The same panel would hold the segment counts when you add a primitive.', 250),
        note(930, 300, 2, 'Live preview: the moved face and the four new side faces are tinted turquoise. The orange arrow and number are the distance (drag or type; Enter accepts, Esc cancels).', 235),
        note(185, 585, 3, 'One ✓ OK is one undo step for the whole mesh edit.', 200))
FRAMES['mesh-mode-06-extrude-face-in-progress'] = f6


for name, html in FRAMES.items():
    write(HERE, name, html)
