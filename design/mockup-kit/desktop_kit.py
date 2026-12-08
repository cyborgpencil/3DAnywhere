# Shared desktop (1280 x 720) frame kit for the desktop mockups.
# Single source: CSS comes from main-ui/mockups/main-ui-inner-v2.html (+ outliner CSS) and the desktop density block and
# icon set are read from desktop/mockups/desktop_v2.py, so new frames look exactly like the existing desktop frame.
# part_svg() draws the bracket with a tiny painter's renderer using the same oblique camera as the view cube kit,
# in two looks: 'flat' (today's 3D view) and 'lit' (viewport proposal).
import math, os, re, sys

_KIT = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, _KIT)
from view_cube_kit import cube_block, OBLIQUE, TOP  # noqa: E402

W, H = 1280, 720
_v2 = open(os.path.join(_KIT, '..', 'main-ui', 'mockups', 'main-ui-inner-v2.html'), encoding='utf-8').read()
_outl = open(os.path.join(_KIT, '..', 'main-ui', 'mockups', 'main-ui-inner-v2-outliner.html'), encoding='utf-8').read()
CSS = re.search(r'<style>(.*?)</style>', _v2, re.S).group(1).replace('width:868px;height:964px', f'width:{W}px;height:{H}px')
CSS += f'''
/* desktop density: same rails, smaller buttons; labels stay at least 11 px */
.rail{{top:10px;bottom:52px;width:66px;padding:6px 0;gap:2px;border-radius:14px}}
.rail.l{{left:8px}}.rail.r{{right:8px}}
.btn{{width:62px;height:46px;font-size:11px;gap:2px;border-radius:10px;white-space:nowrap;letter-spacing:-.1px;position:relative}}
.btn svg{{width:18px;height:18px}}
.mdd{{width:58px;height:24px;font-size:11px;border-radius:8px;margin-bottom:2px}}
.tabs{{left:8px;right:8px;bottom:6px;height:38px}}
.slider{{top:330px;height:190px}}.slider.l{{left:80px}}.slider.r{{right:80px}}
.pill{{position:absolute;top:12px;left:50%;transform:translateX(-50%);font-size:12px;color:var(--txt);background:#262a2ef0;border:1px solid var(--line);padding:6px 14px;border-radius:12px;white-space:nowrap}}
.pill b{{color:var(--tq)}}
.dialog{{left:84px;top:62px;width:236px}}
.tip{{position:absolute;background:#0f1113;border:1px solid var(--line);color:var(--txt);font-size:12px;padding:5px 9px;border-radius:7px;box-shadow:0 4px 12px #000a;white-space:nowrap}}
.tip kbd{{font-family:inherit;color:var(--dim);margin-left:6px}}
.cmenu{{position:absolute;width:206px;background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:4px;box-shadow:0 8px 22px #000b;font-size:12.5px}}
.cmenu div{{height:30px;display:flex;align-items:center;justify-content:space-between;padding:0 10px;border-radius:6px}}
.cmenu div span{{color:var(--dim);font-size:11.5px}}
.cmenu .hov{{background:#2ec4c622;color:var(--tq)}}
.cmenu hr{{border:none;height:1px;background:var(--line);margin:3px 6px}}
.cubewrap{{right:132px;bottom:56px;transform:scale(.86);transform-origin:100% 100%}}
'''
CSS += '\n' + '\n'.join(m for m in re.findall(r'(\.(?:outl|oh|orow|car|oi|onm|ic)[^{]*\{[^}]*\})', _outl) if not m.startswith('.outl{display'))
I = dict(
 line='<path d="M5 19L19 5"/><circle cx="5" cy="19" r="1.8"/><circle cx="19" cy="5" r="1.8"/>', arc='<path d="M4 18A10 10 0 0 1 20 10"/>',
 circle='<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="1"/>', rect='<rect x="4" y="6" width="16" height="12" rx="1"/>',
 dim='<path d="M4 8v8M20 8v8M4 12h16M7 9l-3 3 3 3M17 9l3 3-3 3"/>', constrain='<path d="M6 18L18 6M8 6h-2v2M16 18h2v-2"/><path d="M4 12h3M17 12h3"/>',
 cons='<path d="M5 19L19 5" stroke-dasharray="3 3"/>', glyph='<path d="M4 7h7M4 7l3-3M13 17h7M20 17l-3 3"/><circle cx="12" cy="12" r="2"/>',
 feat='<path d="M4 6h16M4 12h16M4 18h10"/>', sel='<path d="M5 3l12 8-5 1 3 6-2 1-3-6-4 3z"/>',
 node='<circle cx="12" cy="12" r="3.5"/><circle cx="12" cy="12" r="8" stroke-dasharray="2 3"/>', spl='<path d="M3 17C7 3 11 21 21 7"/>',
 move='<path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M21 12l-3-3M21 12l-3 3"/>', rot='<path d="M20 12a8 8 0 1 1-3-6.2M20 4v5h-5"/>',
 array='<rect x="3" y="3" width="5" height="5"/><rect x="10" y="3" width="5" height="5" stroke-dasharray="2 2"/><rect x="17" y="3" width="4" height="5" stroke-dasharray="2 2"/><path d="M3 14h18M3 19h18" stroke-dasharray="2 2"/>',
  scale='<rect x="3" y="11" width="10" height="10"/><path d="M13 11l8-8M15 3h6v6"/>', meas='<path d="M3 17L17 3l4 4L7 21z M7 13l2 2M10 10l2 2M13 7l2 2"/>',
 snap='<circle cx="12" cy="12" r="3"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/>', show='<path d="M3 12s3-6 9-6 9 6 9 6-3 6-9 6-9-6-9-6z"/><circle cx="12" cy="12" r="2.5"/>',
 undo='<path d="M9 14L4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3"/>', redo='<path d="M15 14l5-5-5-5M20 9H9a5 5 0 0 0 0 10h3"/>',
 gear='<circle cx="12" cy="12" r="3"/><path d="M12 2l1.5 3 3.3-.8.8 3.3 3 1.5-1.8 2.9 1.8 2.9-3 1.5-.8 3.3-3.3-.8L12 22l-1.5-3-3.3.8-.8-3.3-3-1.5L5.2 12 3.4 9.1l3-1.5.8-3.3 3.3.8z"/>')
I.update(
    extrude='<path d="M4 16l8 4 8-4M4 16V9l8-4 8 4v7M12 13v7M4 9l8 4 8-4"/>', revolve='<path d="M12 3v18M7 6a5 6 0 0 0 0 12M17 6a5 6 0 0 1 0 12"/>',
    fillet='<path d="M4 20V10a6 6 0 0 1 6-6h10"/>', chamfer='<path d="M4 20V9l5-5h11"/>', hole='<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.5"/>',
    split='<path d="M12 3v18M4 7h5v10H4zM15 7h5v10h-5z"/>',
    shell='<rect x="4" y="4" width="16" height="16" rx="2"/><rect x="8" y="8" width="8" height="8" rx="1"/>',
    boolean='<circle cx="9" cy="12" r="5"/><circle cx="15" cy="12" r="5"/>',
    pattern='<rect x="3" y="3" width="6" height="6"/><rect x="15" y="3" width="6" height="6"/><rect x="3" y="15" width="6" height="6"/><rect x="15" y="15" width="6" height="6"/>',
    project='<path d="M12 4v10M8 10l4 4 4-4M5 19h14"/>',
    modify='<path d="M4 20V8a4 4 0 0 1 4-4h12M9 20v-8a3 3 0 0 1 3-3h8"/>',
    polygon='<path d="M12 3l8 6-3 11H7L4 9z"/>',
    ellipse='<ellipse cx="12" cy="12" rx="9" ry="5.5"/>',
    offset='<path d="M4 20V8a4 4 0 0 1 4-4h12M9 20v-8a3 3 0 0 1 3-3h8"/>',
    trim='<circle cx="6" cy="7" r="2"/><circle cx="6" cy="15" r="2"/><path d="M7.8 9.8L19 16M7.8 14.2L19 8"/>',
    mirror='<path d="M12 3v18"/><path d="M9 7L4 17h5zM15 7l5 10h-5z"/>',
    hatch='<path d="M6 4h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM4 12l8-8M4 20l16-16M12 20l8-8"/>',
    strokeOutline='<path d="M4 16c4-9 12-9 16 0M6.5 18.5c3-6.5 8-6.5 11 0M4 16l2.5 2.5M20 16l-2.5 2.5"/>',
    combine='<circle cx="9" cy="12" r="5"/><circle cx="15" cy="12" r="5"/>',
    spline='<path d="M3 17C7 3 11 21 21 7"/>')

SHAPES_ITEMS = (('polygon', 'Polygon', ''), ('ellipse', 'Ellipse', ''), ('spline', 'Spline', 'S'))
CSS += '''
.btn.off{opacity:.45}
.mlabel{font-size:9.5px;letter-spacing:.6px;text-transform:uppercase;color:var(--dim);font-weight:700;margin:2px 0 2px 4px;align-self:flex-start}
.mdd{width:62px;height:30px;border-radius:9px;background:var(--bg);border:1px solid var(--line);display:flex;align-items:center;justify-content:space-between;padding:0 6px 0 8px;box-sizing:border-box;font-size:11.5px;font-weight:700;color:var(--txt);margin-bottom:4px}
.mdd i{border:4px solid transparent;border-top-color:var(--dim);margin-top:4px}
.flyc{position:absolute;right:3px;bottom:3px;border:4px solid transparent;border-bottom-color:var(--dim);border-right-color:var(--dim);width:0;height:0}
.sdot{position:absolute;top:6px;right:8px;width:6px;height:6px;border-radius:3px;background:#5cf07c;box-shadow:0 0 6px #5cf07c}
.kbd{display:inline-flex;align-items:center;justify-content:center;min-width:18px;height:18px;padding:0 5px;border:1px solid var(--line);border-bottom-width:2px;border-radius:5px;font-size:10.5px;color:var(--txt);background:var(--bg);font-weight:600}
.note{position:absolute;font-size:11px;color:#0d1f20;background:#ffd166;border-radius:10px;padding:5px 9px;box-shadow:0 3px 10px #0008;max-width:230px;line-height:1.35}
.note b{display:inline-flex;width:17px;height:17px;border-radius:9px;background:#0d1f20;color:#ffd166;align-items:center;justify-content:center;font-size:10px;margin-right:5px}
.panel{position:absolute;background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:12px 14px;box-shadow:0 8px 24px #0009;color:var(--txt);font-size:12.5px}
.ph{font-size:12px;font-weight:700;color:var(--txt);margin-bottom:6px;display:flex;justify-content:space-between;align-items:center}
.ph span{color:var(--dim);font-weight:500;font-size:11px}
.status{position:absolute;right:120px;bottom:16px;font-size:11.5px;color:var(--dim);display:flex;gap:12px;align-items:center}
.status b{color:var(--txt);font-weight:600}
.cmenu .dis{color:#5d656c}
'''


def btn(key, label, cls='', extra=''):
    return f'<div class="btn {cls}"><svg viewBox="0 0 24 24">{I[key]}</svg>{label}{extra}</div>'


def left_rail(mode='part', on='', off=()):
    if mode == 'part':
        items = [('extrude', 'Extrude'), ('revolve', 'Revolve'), ('fillet', 'Fillet'), ('chamfer', 'Chamfer'), ('hole', 'Hole'),
                 ('boolean', 'Boolean'), ('split', 'Split'), ('shell', 'Shell'), ('pattern', 'Pattern')]
        head = '<div class="mode"><div>Sketch</div><div class="sel">Part</div></div>'
    else:
        items = [('line', 'Line'), ('arc', 'Arc'), ('circle', 'Circle'), ('rect', 'Rectangle'), ('dim', 'Dimension'),
                 ('constrain', 'Constrain'), ('cons', 'Construct'), ('glyph', 'Show cons.')]
        head = '<div class="mode"><div class="sel">Sketch</div><div>Part</div></div>'
    body = ''.join(btn(k, l, 'on' if l == on else ('off' if l in off else '')) for k, l in items)
    return f'<div class="rail l">{head}{body}<div class="spacer"></div><div class="sep"></div>{btn("feat", "Features", "on" if on == "Features" else "")}</div>'


def left_rail_live(mode='part', on='', off=None, show_cons=True):
    """Live v2 left rail with Mode drop-down and exact built tool order."""
    if mode == 'part':
        if off is None:
            off = ()
        items = [('extrude', 'Extrude', ''), ('revolve', 'Revolve', ''), ('fillet', 'Fillet', ''), ('chamfer', 'Chamfer', ''),
                 ('hole', 'Hole', ''), ('boolean', 'Boolean', ''), ('split', 'Split', ''), ('shell', 'Shell', ''),
                 ('pattern', 'Pattern', ''), ('modify', 'More', '<i class="flyc"></i>')]
        head = '<div class="mlabel">Mode</div><div class="mdd">Part<i></i></div>'
    else:
        if off is None:
            off = ()
        items = [('node', 'Node', ''), ('line', 'Line', ''), ('arc', 'Arc', ''), ('circle', 'Circle', ''), ('rect', 'Rectangle', ''),
                 ('dim', 'Dimension', ''), ('constrain', 'Constrain', ''), ('cons', 'Construct', ''), ('glyph', 'Show cons.', ''),
                 ('project', 'Project', ''), ('polygon', 'Shapes', '<i class="flyc"></i>'), ('modify', 'Modify', '<i class="flyc"></i>')]
        head = '<div class="mlabel">Mode</div><div class="mdd">Sketch<i></i></div>'
    def _cls(l):
        if l == on or (l == 'Show cons.' and show_cons and mode == 'sketch'):
            return 'on'
        return 'off' if l in off else ''
    body = ''.join(btn(k, l, _cls(l), ex) for k, l, ex in items)
    return f'<div class="rail l">{head}{body}<div class="spacer"></div><div class="sep"></div>{btn("feat", "Features", "on" if on == "Features" else "")}</div>'


def right_rail(mode='part', on='Select', off=()):
    items = [('sel', 'Select')] + ([('spl', 'Spline')] if mode == 'sketch' else []) + \
            [('move', 'Move'), ('rot', 'Rotate'), ('scale', 'Scale'), ('array', 'Array'), ('meas', 'Measure')]
    b = lambda k, l: btn(k, l, 'on' if l == on else ('off' if l in off else ''))
    return ('<div class="rail r">' + ''.join(b(k, l) for k, l in items) + '<div class="sep"></div>' + b('snap', 'Snap') + b('show', 'Show')
            + '<div class="spacer"></div><div class="sep"></div>' + b('undo', 'Undo') + b('redo', 'Redo') + '<div class="sep"></div>'
            + b('gear', 'Settings') + '</div>')


def right_rail_live(mode='part', on='Select', off=None, snap_dot=True):
    """Live v2 right rail: Rotate/Scale dimmed (Spline live in Sketch), green Snap dot."""
    if off is None:
        off = ('Rotate', 'Scale')
    items = [('sel', 'Select')] + ([('spl', 'Spline')] if mode == 'sketch' else []) + \
            [('move', 'Move'), ('rot', 'Rotate'), ('scale', 'Scale'), ('array', 'Array'), ('meas', 'Measure')]
    b = lambda k, l, ex='': btn(k, l, 'on' if l == on else ('off' if l in off else ''), ex)
    dot = '<span class="sdot"></span>' if snap_dot else ''
    return ('<div class="rail r">' + ''.join(b(k, l) for k, l in items) + '<div class="sep"></div>' + b('snap', 'Snap', dot) + b('show', 'Show')
            + '<div class="spacer"></div><div class="sep"></div>' + b('undo', 'Undo') + b('redo', 'Redo') + '<div class="sep"></div>'
            + b('gear', 'Settings') + '</div>')


SLIDERS = re.search(r'(<!-- SLIDERS.*?<div class="slider r">.*?</div></div>\n)', _v2, re.S).group(1)


def right_slider(label='SNAP', pct=42, color='var(--or)'):
    """Single contextual right-rail slider (replaces removed left SIZE slider)."""
    pct = max(0, min(100, int(pct)))
    fill_h = round(14 + pct * 1.32)
    return (f'<div class="slider r"><div class="lab">{label}</div><div class="track"></div>'
            f'<div class="fill" style="height:{fill_h}px;background:{color}"></div>'
            f'<div class="knob" style="bottom:{fill_h + 4}px;border-color:{color}"></div></div>')


def tabs(active='Part 1', extra=(), right='Files · Bracket'):
    names = ['Part 1'] + list(extra)
    t = ''.join(f'<div class="tab{" sel" if n == active else ""}"><span class="d" style="background:{"#2ec4c6" if n == active else "#8b939b"}"></span>{n}</div>' for n in names)
    return (f'<div class="tabs">{t}<div class="tab" style="padding:0 8px">+</div><div style="flex:1"></div>'
            f'<div class="tab" style="color:var(--dim)">▭ {right}</div></div>')


def pill(text):
    return f'<div class="pill">{text}</div>'


TRIAD = ('<svg style="position:absolute;left:96px;bottom:70px" width="90" height="80" viewBox="-45 -60 90 80" stroke-width="2.2">'
         '<path d="M0 0 L32 14" stroke="#e5534b"/><path d="M0 0 L-32 14" stroke="#57ab5a"/><path d="M0 0 L0 -36" stroke="#539bf5"/></svg>')


def page(*parts, bg='#1b1e21'):
    return (f'<!doctype html><html><head><meta charset="utf-8"><style>{CSS}\n.canvas{{background:{bg}}}</style></head>'
            f'<body><div class="canvas">{"".join(parts)}</div></body></html>')


def write(here, name, html):
    p = os.path.join(here, name + '.html')
    open(p, 'w', encoding='utf-8').write(html)
    print(name + '.html')
    return p


# ---------- tiny 3D renderer (same oblique camera as the view cube) ----------
def _rot(p, cam):
    yaw, pitch = cam
    x, y, z = p
    x, y = x * math.cos(yaw) - y * math.sin(yaw), x * math.sin(yaw) + y * math.cos(yaw)
    y, z = y * math.cos(pitch) - z * math.sin(pitch), y * math.sin(pitch) + z * math.cos(pitch)
    return x, y, z


def proj(p, cam=OBLIQUE, s=4.2, c=(640, 400), persp=0.0):
    x, y, z = _rot(p, cam)
    k = 1.0 / (1.0 + persp * y / 400.0) if persp else 1.0
    return c[0] + x * s * k, c[1] - z * s * k, y


def box(x0, y0, z0, x1, y1, z1):
    v = lambda i, j, k: ((x0, x1)[i], (y0, y1)[j], (z0, z1)[k])
    return [([v(0, 0, 0), v(1, 0, 0), v(1, 0, 1), v(0, 0, 1)], (0, -1, 0)), ([v(1, 1, 0), v(0, 1, 0), v(0, 1, 1), v(1, 1, 1)], (0, 1, 0)),
            ([v(1, 0, 0), v(1, 1, 0), v(1, 1, 1), v(1, 0, 1)], (1, 0, 0)), ([v(0, 1, 0), v(0, 0, 0), v(0, 0, 1), v(0, 1, 1)], (-1, 0, 0)),
            ([v(0, 0, 1), v(1, 0, 1), v(1, 1, 1), v(0, 1, 1)], (0, 0, 1)), ([v(0, 1, 0), v(1, 1, 0), v(1, 0, 0), v(0, 0, 0)], (0, 0, -1))]


BRACKET = [box(-40, -25, 0, 40, 25, 12), box(-40, 13, 12, 40, 25, 62)]  # base plate 80 x 50 x 12 and back wall
KEY, FILL_L = (0.25, -0.45, 0.86), (-0.75, -0.35, 0.2)


def _norm(v):
    l = math.sqrt(sum(a * a for a in v)) or 1
    return tuple(a / l for a in v)


def _shade(n, look):
    if look == 'flat':
        return '#868c92'
    k, f = _norm(KEY), _norm(FILL_L)
    lam = max(0, sum(a * b for a, b in zip(n, k))) * 0.55 + max(0, sum(a * b for a, b in zip(n, f))) * 0.22
    hemi = 0.22 + 0.10 * n[2]
    v = min(1, lam + hemi)
    base = (200, 206, 212)
    return '#%02x%02x%02x' % tuple(int(b * (0.42 + 0.58 * v)) for b in base)


def part_svg(look='lit', cam=OBLIQUE, s=4.2, c=(640, 400), persp=0.0, solids=None, offset=(0, 0, 0), sel=False, ghost=False, grid=True):
    solids = solids or BRACKET
    out = []
    if grid:
        out.append(grid_svg(look, cam, s, c, persp))
    if look == 'lit' and not ghost:
        # soft contact shadow: the footprint of each solid on the ground, blurred, nudged away from the key light
        out.append('<defs><filter id="cs" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="9"/></filter></defs>')
        for b in solids:
            xs = [p[0] for ps, _ in b for p in ps]; ys = [p[1] for ps, _ in b for p in ps]
            fp = [(min(xs) - 3, min(ys) - 1), (max(xs) + 1, min(ys) - 1), (max(xs) + 1, max(ys) + 5), (min(xs) - 3, max(ys) + 5)]
            q = [proj((x + offset[0] - 2, y + offset[1] + 3, 0), cam, s, c, persp) for x, y in fp]
            out.append(f'<polygon points="{" ".join(f"{x:.1f},{y:.1f}" for x, y, _ in q)}" fill="#000" opacity=".5" filter="url(#cs)"/>')
    faces = []
    for b in solids:
        for ps, n in b:
            ps = [(p[0] + offset[0], p[1] + offset[1], p[2] + offset[2]) for p in ps]
            if _rot(n, cam)[1] >= -0.02:
                continue
            q = [proj(p, cam, s, c, persp) for p in ps]
            faces.append((sum(t[2] for t in q) / 4, q, n))
    faces.sort(key=lambda f: -f[0])
    for _, q, n in faces:
        pts = ' '.join(f'{x:.1f},{y:.1f}' for x, y, _ in q)
        if ghost:
            out.append(f'<polygon points="{pts}" fill="#2ec4c614" stroke="#2ec4c6" stroke-width="1.2" stroke-dasharray="5 4"/>')
            continue
        fill = _shade(n, look)
        stroke = ('#2ec4c6' if sel else '#22272b') if look == 'lit' else ('#2ec4c6' if sel else '#5f666c')
        sw = 1.6 if sel else (1.1 if look == 'lit' else 0.8)
        op = '' if sel or look != 'lit' else ' stroke-opacity=".75"'
        out.append(f'<polygon points="{pts}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"{op} stroke-linejoin="round"/>')
        if look == 'flat':  # today's look shows the triangle diagonals of the mesh
            a, b2, cc, d = q
            out.append(f'<path d="M{a[0]:.1f} {a[1]:.1f}L{cc[0]:.1f} {cc[1]:.1f}" stroke="#4f565c" stroke-width=".8"/>')
        elif not sel:
            out.append(f'<polygon points="{pts}" fill="url(#spec)" opacity=".25"/>')
    defs = ('<defs><linearGradient id="spec" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".5"/>'
            '<stop offset=".6" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>')
    return f'<svg style="position:absolute;left:0;top:0" width="{W}" height="{H}">{defs}{"".join(out)}</svg>'


def grid_svg(look, cam=OBLIQUE, s=4.2, c=(640, 400), persp=0.0, ext=150, step=10):
    out = []
    for i in range(-ext, ext + 1, step):
        for a, b in (((i, -ext, 0), (i, ext, 0)), ((-ext, i, 0), (ext, i, 0))):
            if look == 'lit':  # fade with distance from the origin, in short pieces
                n = 12
                for k in range(n):
                    p0 = tuple(a[j] + (b[j] - a[j]) * k / n for j in range(3))
                    p1 = tuple(a[j] + (b[j] - a[j]) * (k + 1) / n for j in range(3))
                    m = [(p0[j] + p1[j]) / 2 for j in range(2)]
                    dist = math.hypot(*m) / ext
                    op = max(0.0, 1 - dist * 1.15) * (0.95 if i % 50 == 0 else 0.72)
                    if op <= 0.02:
                        continue
                    x0, y0, _ = proj(p0, cam, s, c, persp)
                    x1, y1, _ = proj(p1, cam, s, c, persp)
                    col = '#e5534b' if (i == 0 and a[1] == b[1]) else ('#57ab5a' if (i == 0 and a[0] == b[0]) else ('#5e6c78' if i % 50 == 0 else '#48535e'))
                    out.append(f'<path d="M{x0:.1f} {y0:.1f}L{x1:.1f} {y1:.1f}" stroke="{col}" stroke-opacity="{op:.2f}"/>')
            else:
                x0, y0, _ = proj(a, cam, s, c, persp)
                x1, y1, _ = proj(b, cam, s, c, persp)
                col = '#e5534b99' if (i == 0 and a[1] == b[1]) else ('#57ab5a99' if (i == 0 and a[0] == b[0]) else '#3f4852')
                out.append(f'<path d="M{x0:.1f} {y0:.1f}L{x1:.1f} {y1:.1f}" stroke="{col}"/>')
    return ''.join(out)


LIT_BG = 'radial-gradient(ellipse at 50% 38%, #2a3036 0%, #1f2327 55%, #17191c 100%)'


# ---------- move gizmo ----------
AX = {'x': ((1, 0, 0), '#e5534b'), 'y': ((0, 1, 0), '#57ab5a'), 'z': ((0, 0, 1), '#539bf5')}


def gizmo_svg(pivot, cam=OBLIQUE, s=4.2, c=(640, 400), active=None, plane_active=None, axes='xyz', length=24, ticks=False, rings=False):
    """Translate gizmo: 3 axis arrows (cone heads), 3 plane squares, a centre view-plane handle; constant screen size."""
    px, py, _ = proj(pivot, cam, s, c)
    out = []
    end = {}
    for k in axes:
        d, col = AX[k]
        e = tuple(pivot[i] + d[i] * length for i in range(3))
        ex, ey, _ = proj(e, cam, s, c)
        end[k] = (ex, ey)
        hi = active == k
        colr = '#ffd166' if hi else col
        if ticks and hi:
            for t in range(-6, 13):
                q = tuple(pivot[i] + d[i] * t * 5 for i in range(3))
                qx, qy, _ = proj(q, cam, s, c)
                out.append(f'<circle cx="{qx:.1f}" cy="{qy:.1f}" r="{2.2 if t % 2 == 0 else 1.4}" fill="#ffd166" opacity=".7"/>')
            a0 = proj(tuple(pivot[i] - d[i] * 60 for i in range(3)), cam, s, c)
            a1 = proj(tuple(pivot[i] + d[i] * 90 for i in range(3)), cam, s, c)
            out.append(f'<path d="M{a0[0]:.1f} {a0[1]:.1f}L{a1[0]:.1f} {a1[1]:.1f}" stroke="#ffd166" stroke-width="1" stroke-dasharray="6 5" opacity=".7"/>')
        out.append(f'<path d="M{px:.1f} {py:.1f}L{ex:.1f} {ey:.1f}" stroke="{colr}" stroke-width="{4 if hi else 3}" stroke-linecap="round"/>')
        ang = math.atan2(ey - py, ex - px)
        hl, hw = 16, 7
        bx, by = ex - math.cos(ang) * hl, ey - math.sin(ang) * hl
        pts = [(ex + math.cos(ang) * 4, ey + math.sin(ang) * 4), (bx + math.sin(ang) * hw, by - math.cos(ang) * hw), (bx - math.sin(ang) * hw, by + math.cos(ang) * hw)]
        out.append(f'<polygon points="{" ".join(f"{x:.1f},{y:.1f}" for x, y in pts)}" fill="{colr}"/>')
        out.append(f'<text x="{ex + math.cos(ang) * 16:.1f}" y="{ey + math.sin(ang) * 16 + 4:.1f}" fill="{colr}" font-size="12" font-weight="800" text-anchor="middle" font-family="Inter">{k.upper()}</text>')
    planes = {'xy': ('x', 'y', '#539bf5'), 'yz': ('y', 'z', '#e5534b'), 'zx': ('z', 'x', '#57ab5a')}
    for name, (a, b, col) in planes.items():
        if a not in axes or b not in axes:
            continue
        da, db = AX[a][0], AX[b][0]
        f0, f1 = 6, 11
        q = [tuple(pivot[i] + da[i] * u + db[i] * v for i in range(3)) for u, v in ((f0, f0), (f1, f0), (f1, f1), (f0, f1))]
        pts = ' '.join(f'{x:.1f},{y:.1f}' for x, y, _ in (proj(p, cam, s, c) for p in q))
        hi = plane_active == name
        out.append(f'<polygon points="{pts}" fill="{"#ffd166" if hi else col}" fill-opacity="{.85 if hi else .45}" stroke="{"#ffd166" if hi else col}" stroke-width="1.4"/>')
    if rings:
        out.append(f'<ellipse cx="{px:.1f}" cy="{py:.1f}" rx="78" ry="34" fill="none" stroke="#539bf5" stroke-opacity=".55" stroke-width="2"/>')
    out.append(f'<circle cx="{px:.1f}" cy="{py:.1f}" r="7" fill="#e9ecef" stroke="#1b1e21" stroke-width="2"/>')
    return f'<svg style="position:absolute;left:0;top:0;overflow:visible" width="{W}" height="{H}">{"".join(out)}</svg>'


def chip(x, y, html):
    return (f'<div style="position:absolute;left:{x}px;top:{y}px;background:#0f1113;border:1px solid var(--tq);border-radius:8px;padding:5px 9px;'
            f'font-size:12px;color:var(--txt);white-space:nowrap;box-shadow:0 4px 12px #000a">{html}</div>')


def move_dialog(x='0.00', y='0.00', z='0.00', act='x', snap='1 mm', top=62, title_rows=''):
    f = lambda k, v: f'<div class="row">{k.upper()}<div class="field{" act" if act == k else ""}">{v} mm</div></div>'
    return (f'<div class="dialog" style="top:{top}px">{title_rows}{f("x", x)}{f("y", y)}{f("z", z)}'
            f'<div class="row">Snap<div class="seg"><div>Off</div><div class="sel">{snap}</div><div>Grid</div></div></div>'
            '<div class="dbtns"><div class="no">✗ Cancel</div><div class="ok">✓ OK</div></div></div>')


CURSOR = ('<svg style="position:absolute;left:{0}px;top:{1}px" width="22" height="22" viewBox="0 0 24 24">'
          '<path d="M5 3l12 8-5 1 3 6-2 1-3-6-4 3z" fill="#e9ecef" stroke="#1b1e21" stroke-width="1.3"/></svg>')
