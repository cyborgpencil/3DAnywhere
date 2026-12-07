# Generates view-cube-01-rotate-lock.html (phone inner screen, 868 x 964 CSS px; render with ../../mockup-kit/render_v2.py).
# The part and the view cube are projected with the SAME camera rotation, so the canvas matches the cube's view.
import math, os, re
HERE = os.path.dirname(os.path.abspath(__file__))
SHELL = os.path.join(HERE, '..', '..', 'main-ui', 'mockups', 'main-ui-inner-v2.html')
YAW, PITCH = math.radians(-38), math.radians(24)   # oblique camera: front, right and top visible

def rot(p):
    x, y, z = p
    x, y = x * math.cos(YAW) - y * math.sin(YAW), x * math.sin(YAW) + y * math.cos(YAW)
    y, z = y * math.cos(PITCH) - z * math.sin(PITCH), y * math.sin(PITCH) + z * math.cos(PITCH)
    return x, y, z            # camera looks along +y; screen = (x, -z)

def proj(p, s, cx, cy):
    x, _, z = rot(p); return cx + x * s, cy - z * s

def box_faces(x0, y0, z0, x1, y1, z1):
    v = lambda i, j, k: ((x0, x1)[i], (y0, y1)[j], (z0, z1)[k])
    return {
        'front': ([v(0,0,0), v(1,0,0), v(1,0,1), v(0,0,1)], (0, -1, 0)),
        'back':  ([v(1,1,0), v(0,1,0), v(0,1,1), v(1,1,1)], (0, 1, 0)),
        'right': ([v(1,0,0), v(1,1,0), v(1,1,1), v(1,0,1)], (1, 0, 0)),
        'left':  ([v(0,1,0), v(0,0,0), v(0,0,1), v(0,1,1)], (-1, 0, 0)),
        'top':   ([v(0,0,1), v(1,0,1), v(1,1,1), v(0,1,1)], (0, 0, 1)),
        'bottom':([v(0,1,0), v(1,1,0), v(1,0,0), v(0,0,0)], (0, 0, -1)),
    }

def visible(n): return rot(n)[1] < -1e-6
def _norm(v):
    l = sum(a * a for a in v) ** 0.5 or 1
    return tuple(a / l for a in v)
def shade(n):
    k, f = _norm((0.25, -0.45, 0.86)), _norm((-0.75, -0.35, 0.2))
    lam = max(0, sum(a * b for a, b in zip(n, k))) * 0.55 + max(0, sum(a * b for a, b in zip(n, f))) * 0.22
    v = min(1, lam + 0.22 + 0.10 * n[2])
    return '#%02x%02x%02x' % tuple(int(c * (0.42 + 0.58 * v)) for c in (200, 206, 212))
def pts(ps, s, cx, cy): return ' '.join(f'{a:.1f},{b:.1f}' for a, b in (proj(p, s, cx, cy) for p in ps))

# ---- part: L-bracket (base plate + upright wall at the back), mm, lit 3D look with soft contact shadow
S, CX, CY = 1.8, 420, 590
part = ['<defs><filter id="vc-cs" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="9"/></filter></defs>']
shadow_fp = [(-63, -41, 0), (61, -41, 0), (61, 45, 0), (-63, 45, 0)]
part.append(f'<polygon points="{pts([(x - 2, y + 3, 0) for x, y, _ in shadow_fp], S, CX, CY)}" fill="#000" opacity=".48" filter="url(#vc-cs)"/>')
for name, b in (('base', (-60, -40, 0, 60, 40, 14)), ('wall', (-60, 26, 14, 60, 40, 90))):
    for fname, (ps, n) in box_faces(*b).items():
        if not visible(n): continue
        sel = name == 'base' and fname == 'top'
        fill = shade(n)
        if sel:  # draw the plate face normally, then the selection overlay on its open part
            part.append(f'<polygon points="{pts(ps,S,CX,CY)}" fill="{fill}" stroke="#22272b" stroke-opacity=".8" stroke-width="1.2"/>')
            ov = [(-56, -36, 14), (56, -36, 14), (56, 22, 14), (-56, 22, 14)]
            part.append(f'<polygon points="{pts(ov,S,CX,CY)}" fill="#2ec4c633" stroke="#2ec4c6" stroke-width="2.2"/>')
        else:
            part.append(f'<polygon points="{pts(ps,S,CX,CY)}" fill="{fill}" stroke="#22272b" stroke-opacity=".8" stroke-width="1.2"/>')
# hole in the base (circle on the top face, approximated by a projected polygon)
hole = [(30 + 11 * math.cos(t), -8 + 11 * math.sin(t), 14.01) for t in [i * math.pi / 18 for i in range(36)]]
part.append(f'<polygon points="{pts(hole,S,CX,CY)}" fill="#6b7278" stroke="#22272b" stroke-width="1"/>')
whole = [(-20 + 12 * math.cos(t), 25.99, 55 + 12 * math.sin(t)) for t in [i * math.pi / 18 for i in range(36)]]
part.append(f'<polygon points="{pts(whole,S,CX,CY)}" fill="#7c838a" stroke="#22272b" stroke-width="1"/>')
# ground grid (z = 0 plane) and origin marker, same camera
grid = []
for i in range(-5, 6):
    grid.append(f'<polyline points="{pts([(i*30,-150,0),(i*30,150,0)],S,CX,CY)}" />')
    grid.append(f'<polyline points="{pts([(-150,i*30,0),(150,i*30,0)],S,CX,CY)}" />')
ox, oy = proj((0, 0, 0), S, CX, CY)

# ---- view cube: same rotation, 84 px class size
CS, CCX, CCY = 36, 706, 836
labels = {'front': 'FRONT', 'right': 'RIGHT', 'top': 'TOP', 'back': 'BACK', 'left': 'LEFT', 'bottom': 'BOTTOM'}
edge = {'front': '#e5534b', 'right': '#57ab5a', 'top': '#539bf5'}
cube = []
order = sorted(box_faces(-1, -1, -1, 1, 1, 1).items(), key=lambda kv: -sum(rot(p)[1] for p in kv[1][0]))
for fname, (ps, n) in order:
    if not visible(n): continue
    locked = fname == 'front'
    fill = '#2ec4c6' if locked else {'top': '#3a4046', 'right': '#2a2f34'}.get(fname, '#30363b')
    cube.append(f'<polygon points="{pts(ps,CS,CCX,CCY)}" fill="{fill}" fill-opacity="{0.9 if locked else 1}" stroke="{"#e9fbfb" if locked else edge.get(fname,"#454c53")}" stroke-width="{2.4 if locked else 1.5}"/>')
    # label: map face-local axes onto the projected face with an SVG matrix
    a, b, c, d = (proj(p, CS, CCX, CCY) for p in ps)
    ux, uy = (b[0] - a[0]) / 2, (b[1] - a[1]) / 2          # half edge along face "x"
    vx, vy = (d[0] - a[0]) / 2, (d[1] - a[1]) / 2          # half edge along face "up"
    mx, my = (a[0] + c[0]) / 2, (a[1] + c[1]) / 2
    k = 1 / 30
    col = '#0d1f20' if locked else '#d9dde1'
    cube.append(f'<text transform="matrix({ux*k:.4f} {uy*k:.4f} {-vx*k:.4f} {-vy*k:.4f} {mx:.1f} {my:.1f})" font-size="13" font-weight="800" text-anchor="middle" dominant-baseline="central" fill="{col}" font-family="Inter,sans-serif">{labels[fname]}</text>')
# lock badge on the locked face's corner
fx, fy = proj((1, -1, 1), CS, CCX, CCY)

shell = open(SHELL, encoding='utf-8').read()
head = shell[:shell.index('</style>')]
rails = shell[shell.index('<!-- LEFT RAIL -->'):shell.index('<!-- SLIDERS')]
sliders = shell[shell.index('<!-- SLIDERS'):shell.index('<!-- FEATURE DIALOG')]
tabs = shell[shell.index('<!-- BOTTOM TABS -->'):shell.index('</body>')]
# Part mode, nothing active on the left rail (no feature dialog open); Select stays active on the right rail
rails = rails.replace('<div class="btn on"><svg viewBox="0 0 24 24"><path d="M4 16l8 4', '<div class="btn"><svg viewBox="0 0 24 24"><path d="M4 16l8 4', 1)
rails = rails.replace('<div class="btn"><svg viewBox="0 0 24 24"><path d="M5 3l12 8', '<div class="btn on"><svg viewBox="0 0 24 24"><path d="M5 3l12 8', 1)

extra_css = '''
.canvas{background:radial-gradient(ellipse at 50% 38%, #2a3036 0%, #1f2327 55%, #17191c 100%)!important}
.vb.on{background:#2ec4c622;border-color:var(--tq)}.vb.on svg{stroke:var(--tq)}
.vseg{position:absolute;height:36px;display:flex;background:var(--panel);border:1px solid var(--line);border-radius:18px;padding:3px;box-shadow:0 3px 8px #0006}
.vseg div{padding:0 11px;border-radius:15px;font-size:11.5px;font-weight:700;color:var(--dim);display:flex;align-items:center}
.vseg .sel{background:var(--tq);color:#0d1f20}
.cap{position:absolute;font-size:9.5px;color:var(--dim);white-space:nowrap;transform:translateX(-50%)}
.note{position:absolute;width:18px;height:18px;border-radius:9px;background:var(--or);color:#1b1e21;font-size:11px;font-weight:800;display:flex;align-items:center;justify-content:center;box-shadow:0 0 0 2px #1b1e21}
.legend{position:absolute;left:96px;top:58px;width:318px;border:1.5px dashed #ff8a3d;border-radius:12px;background:#1b1e21e8;padding:9px 11px 8px}
.legend h4{font-size:10px;letter-spacing:.06em;color:var(--or);margin-bottom:5px}
.legend p{font-size:10.5px;line-height:1.35;color:var(--txt);margin:3px 0 3px 22px;position:relative}
.legend p i{position:absolute;left:-22px;top:0;font-style:normal;width:15px;height:15px;border-radius:8px;background:var(--or);color:#1b1e21;font-size:9.5px;font-weight:800;display:flex;align-items:center;justify-content:center}
.legend p em{font-style:normal;color:var(--or);font-weight:700}
.mini{display:inline-block;font-size:10px;background:#262a2e;border:1px solid var(--line);border-radius:9px;padding:1px 7px;margin-top:2px}
.mini b{color:var(--tq)}
'''

def vb(cx, cy, svg, cap, on=False, capdy=26):
    return (f'<div class="vb{" on" if on else ""}" style="left:{cx-20}px;top:{cy-20}px"><svg viewBox="0 0 24 24">{svg}</svg></div>'
            f'<div class="cap" style="left:{cx}px;top:{cy+capdy}px">{cap}</div>')

ICON_FIT = '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'
ICON_LOOK = '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>'
ICON_CCW = '<path d="M4 12a8 8 0 1 0 3-6.2M4 4v5h5"/>'
ICON_CW = '<path d="M20 12a8 8 0 1 1-3-6.2M20 4v5h-5"/>'

fan = ''.join([
    vb(608, 856, ICON_LOOK, 'Look at…', capdy=22),
    vb(588, 794, ICON_FIT, 'Fit', capdy=22),
    vb(622, 736, ICON_CCW, '90° CCW', capdy=22),
    vb(770, 736, ICON_CW, '90° CW', capdy=22),
])
seg = '<div class="vseg" style="left:650px;top:668px"><div class="sel">Ortho</div><div>Persp</div></div>'

# thumb-drag hint over the cube
drag = f'''<svg style="position:absolute;left:0;top:0;pointer-events:none" width="868" height="964" viewBox="0 0 868 964">
 <defs><marker id="ah" markerWidth="8" markerHeight="8" refX="5" refY="4" orient="auto"><path d="M0 0 L8 4 L0 8 z" fill="#ff8a3d"/></marker></defs>
 <path d="M650 878 Q703 912 760 870" fill="none" stroke="#ff8a3d" stroke-width="2.4" stroke-dasharray="6 4" marker-end="url(#ah)"/>
 <path d="M650 878 Q640 830 664 790" fill="none" stroke="#ff8a3d" stroke-width="2.4" stroke-dasharray="6 4" marker-end="url(#ah)"/>
 <circle cx="650" cy="878" r="13" fill="#ff8a3d33" stroke="#ff8a3d" stroke-width="2"/>
 <g transform="translate({fx:.1f},{fy:.1f})"><circle r="9" fill="#1b1e21" stroke="#2ec4c6" stroke-width="1.8"/>
  <path d="M-3.5 0.5h7v4.5h-7z M-2 0.5v-2.2a2 2 0 0 1 4 0v2.2" fill="none" stroke="#2ec4c6" stroke-width="1.5"/></g>
</svg>'''

notes = ''.join(f'<div class="note" style="left:{x}px;top:{y}px">{n}</div>' for n, x, y in (
    (1, 752, 790), (2, 744, 900), (3, 628, 662), (4, 552, 786), (5, 562, 846), (6, 596, 712)))

legend = '''<div class="legend"><h4>DESIGN NOTES (NOT UI) · VIEW CUBE</h4>
<p><i>1</i>The cube turns with the camera and follows the pointer on drag; the canvas shows the same view (synced with <em>Ortho | Persp</em> framing).</p>
<p><i>2</i>Tap a face: the view snaps to it, <em>locks</em> and switches to <em>Ortho</em>; the locked face stays lit with a lock badge. A thumb drag on the cube still rotates freely.</p>
<p><i>3</i>Iso is replaced by an <em>Ortho | Persp</em> toggle (guess: two segments, active one lit).</p>
<p><i>4</i>Zoom and Home are gone (pinch to zoom; Fit to reframe).</p>
<p><i>5</i><em>Look at…</em> aims at the selection, or 0,0,0 when nothing is selected. Pill: <span class="mini">Looking at <b>Face 3</b></span> / <span class="mini">Looking at <b>origin</b></span></p>
<p><i>6</i>Rotate 90° counter-clockwise next to 90° clockwise (guess: about the view axis).</p></div>'''

html = head + extra_css + '</style></head><body>\n<div class="canvas">\n'
html += f'<svg style="position:absolute;left:0;top:0" width="868" height="964" viewBox="0 0 868 964"><g stroke="#3a4046" stroke-width="1" fill="none" opacity=".75">{"".join(grid)}</g>'
html += f'<g stroke-linejoin="round">{"".join(part)}</g><circle cx="{ox:.1f}" cy="{oy:.1f}" r="3" fill="#ff8a3d"/></svg>\n'
html += '<div class="badge">Bracket · Front locked · <b>Ortho</b></div>\n'
html += rails + sliders + legend
html += '<!-- feature list pull tab --><div style="position:absolute;left:78px;top:640px;width:16px;height:64px;background:var(--panel);border:1px solid var(--line);border-left:none;border-radius:0 9px 9px 0"></div>\n'
html += f'<!-- VIEW CUBE (rotates with the camera) + FAN --><svg style="position:absolute;left:0;top:0" width="868" height="964" viewBox="0 0 868 964">{"".join(cube)}</svg>\n'
html += fan + seg + drag + notes
html += '<div style="position:absolute;right:78px;top:640px;width:16px;height:64px;background:var(--panel);border:1px solid var(--line);border-right:none;border-radius:9px 0 0 9px"></div>\n'
html += tabs + '</body></html>\n'
out = os.path.join(HERE, 'view-cube-01-rotate-lock.html')
open(out, 'w', encoding='utf-8').write(html)
print('wrote', os.path.basename(out))
