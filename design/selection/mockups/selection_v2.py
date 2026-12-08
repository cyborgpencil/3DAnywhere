# Part-mode & Sketch-mode selection on the desktop (1280 x 720):
# 01: Select bar + face hover; 02: window box; 03: press-and-hold Select pop-up; 04: Paint select + right RAD slider; 05: Sketch select linked.
# Usage: python selection_v2.py, then python ../../mockup-kit/render_v2.py --size 1280x720 --scale 1 selection-0*.html
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'mockup-kit'))
from desktop_kit import *  # noqa: F401,F403

S, C = 4.2, (700, 400)


def filt(auto=False, vertex=False, edge=False, face=False, body=True):
    """The built Select bar: Select  Auto Body Vertex 1 Edge 2 Face 3  X-ray (Multi joins it on touch only)."""
    b = lambda t, on, k='': f'<div class="{"sel" if on else ""}">{t}{f" <span class=kbd>{k}</span>" if k else ""}</div>'
    return ('<div class="panel" style="left:340px;top:62px;padding:8px 10px;display:flex;gap:10px;align-items:center">'
            '<span style="color:var(--dim);font-size:11px">Select</span>'
            f'<div class="seg">{b("Auto", auto)}{b("Body", body)}{b("Vertex", vertex, 1)}{b("Edge", edge, 2)}{b("Face", face, 3)}</div>'
            f'<div class="seg">{b("X-ray", False)}</div></div>')


# 01: one planar face selected (turquoise), another hovered (lighter), filter Face
top_face = [(-40, -25, 12), (40, -25, 12), (40, 13, 12), (-40, 13, 12)]
poly = lambda pts, st: '<polygon points="' + ' '.join(f'{x:.1f},{y:.1f}' for x, y, _ in (proj(p, s=S, c=C) for p in pts)) + f'" {st}/>'
wall_face = [(-40, 13, 12), (40, 13, 12), (40, 13, 62), (-40, 13, 62)]
ov = (f'<svg style="position:absolute;left:0;top:0" width="{W}" height="{H}">' + poly(top_face, 'fill="#2ec4c633" stroke="#2ec4c6" stroke-width="2.6"')
      + poly(wall_face, 'fill="#ffffff14" stroke="#e9ecef" stroke-width="1.5"') + '</svg>')
f1 = page(part_svg('lit', s=S, c=C), ov, filt(face=True, body=False), chip(930, 150, 'Selected: top face · planar · 3 040 mm²'),
          '<div class="chipx" style="position:absolute;left:918px;top:266px;font-size:11px;padding:4px 8px;border-radius:8px;background:#0d0f11e6;border:1px solid #e9ecef;color:#e9ecef;white-space:nowrap">Extrude 1 · back face</div>',
          pill('Part 1 · <b>Select</b> · 1 face'),
          left_rail_live('part'), right_rail_live('part', on='Select'), right_slider('SNAP', 42, 'var(--or)'), cube_block(OBLIQUE, 'Persp'), TRIAD, tabs(),
          '<div class="note" style="left:340px;top:110px"><b>1</b>Exclusive one-mode bar (Auto, Body, Vertex 1, Edge 2, Face 3; Body is default). Click/Box/Circle/Lasso map the right slider to SNAP (orange); Paint maps to RAD (turquoise).</div>',
          '<div class="note" style="left:905px;top:330px"><b>2</b>Hover lights the topmost item under the cursor and a label names it; click selects (turquoise). Click empty space clears. Shift+click adds, or removes one already selected; Ctrl+click toggles.</div>',
          '<div class="note" style="left:185px;top:550px"><b>3</b>A selected planar face can start a sketch (Use selected face) or be a Cut target.</div>',
          CURSOR.format(900, 250), bg=LIT_BG)
write(HERE, 'selection-01-face-filter-hover', f1)

# 02: window box (left to right, solid line) selects only what is fully inside
box_ = '<rect x="470" y="250" width="440" height="300" fill="#2ec4c61a" stroke="#2ec4c6" stroke-width="1.5"/>'
f2 = page(part_svg('lit', s=S, c=C), f'<svg style="position:absolute;left:0;top:0" width="{W}" height="{H}">{box_}'
          + poly(top_face, 'fill="#2ec4c633" stroke="#2ec4c6" stroke-width="2.6"') + '</svg>',
          filt(auto=True, body=False), chip(930, 150, '1 face · 4 edges'),
          pill('Part 1 · <b>Select</b> · window box · 1 face, 4 edges'),
          left_rail_live('part'), right_rail_live('part', on='Select'), right_slider('SNAP', 42, 'var(--or)'), cube_block(OBLIQUE, 'Persp'), TRIAD, tabs(),
          '<div class="note" style="left:930px;top:300px"><b>4</b>Drag left to right (solid box) selects what is fully inside; right to left (dashed) selects anything the box crosses. A Shift box only adds.</div>',
          bg=LIT_BG)
write(HERE, 'selection-02-window-box', f2)

# 03: Press-and-hold Select pop-up (Click, Box, Circle, Lasso, Paint) + touch Add/Subtract toggle
pop_css = '''
<style>
.selpop{position:absolute;right:84px;top:14px;width:214px;background:#262a2ef2;border:1px solid var(--line);border-radius:16px;padding:10px;box-shadow:0 10px 28px #000b;display:flex;flex-direction:column;gap:6px}
.selpop .hd{font-size:11px;font-weight:700;color:var(--dim);letter-spacing:.04em;display:flex;justify-content:space-between;padding:0 4px 4px;border-bottom:1px solid var(--line)}
.selpop .opt{min-height:36px;padding:0 10px;border-radius:10px;display:flex;align-items:center;gap:10px;font-size:12.5px;color:var(--txt);border:1px solid transparent}
.selpop .opt.on{background:#2ec4c622;border-color:var(--tq);color:var(--tq);font-weight:700}
.selpop .opt svg{width:17px;height:17px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
.selpop .mseg{display:flex;background:var(--bg);border-radius:8px;padding:2px;gap:2px;margin-top:4px}
.selpop .mseg div{flex:1;text-align:center;padding:5px 4px;border-radius:6px;font-size:11px;color:var(--dim)}
.selpop .mseg .sel{background:var(--panel2);color:var(--tq);font-weight:700}
</style>'''
sel_popup = (
    pop_css
    + '<div class="selpop">'
    '<div class="opt"><svg viewBox="0 0 24 24"><path d="M5 3l12 8-5 1 3 6-2 1-3-6-4 3z"/></svg>Click</div>'
    '<div class="opt"><svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="14" stroke-dasharray="3 2"/></svg>Box</div>'
    '<div class="opt"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" stroke-dasharray="3 2"/></svg>Circle</div>'
    '<div class="opt"><svg viewBox="0 0 24 24"><path d="M6 15c-2.5-4.5 1.5-10.5 7.5-10 4.5.4 6.5 4.2 4.5 7.8-1.5 2.7-4.5 3.2-6 4.7-.8.8-.5 2.2.8 2.5"/></svg>Lasso</div>'
    '<div class="opt on"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/></svg>Paint</div>'
    '<div class="mseg"><div class="sel">Replace</div><div>Add</div><div>Subtract</div></div>'
    '<div style="font-size:10.5px;color:var(--dim);padding:2px 4px">Desktop: Shift adds · Ctrl subtracts</div>'
    '</div>'
)
f3 = page(part_svg('lit', s=S, c=C), filt(face=True, body=False),
          pill('Part 1 · <b>Select</b> · Hold Select for Click / Box / Circle / Lasso / Paint'),
          left_rail_live('part'), right_rail_live('part', on='Select'), right_slider('RAD', 30, 'var(--tq)'),
          sel_popup, cube_block(OBLIQUE, 'Persp'), TRIAD, tabs(),
          '<div class="note" style="left:690px;top:150px"><b>5</b>Press-and-hold (450 ms) on Select opens this pop-up (Click, Box, Circle, Lasso, Paint) plus Replace/Add/Subtract for touch. A tap keeps the last-used tool.</div>',
          bg=LIT_BG)
write(HERE, 'selection-03-select-tool-popup', f3)

# 04: Paint select active (brush circle sweeping faces) + Right slider mapped to Brush Radius (RAD)
brush_x, brush_y = 700, 390
paint_ov = (
    f'<svg style="position:absolute;left:0;top:0" width="{W}" height="{H}">'
    + poly(top_face, 'fill="#2ec4c633" stroke="#2ec4c6" stroke-width="2.6"')
    + poly(wall_face, 'fill="#2ec4c628" stroke="#2ec4c6" stroke-width="2.2"')
    + f'<path d="M560 415 Q630 400 {brush_x} {brush_y}" fill="none" stroke="#2ec4c688" stroke-width="2" stroke-dasharray="5 4"/>'
    + f'<circle cx="{brush_x}" cy="{brush_y}" r="38" fill="#2ec4c61a" stroke="#2ec4c6" stroke-width="2"/>'
    + f'<circle cx="{brush_x}" cy="{brush_y}" r="2.5" fill="#2ec4c6"/>'
    + '</svg>'
)
f4 = page(part_svg('lit', s=S, c=C), paint_ov, filt(face=True, body=False),
          chip(920, 150, 'Paint · 2 faces · Brush 24 px'),
          pill('Part 1 · <b>Paint select</b> · brush over items to select (RAD 24 px)'),
          left_rail_live('part'), right_rail_live('part', on='Select'), right_slider('RAD', 30, 'var(--tq)'),
          cube_block(OBLIQUE, 'Persp'), TRIAD, tabs(),
          '<div class="note" style="left:905px;top:310px"><b>6</b>Paint select (Blender-style): brush over faces, edges or sketch entities to add them; Shift adds, Ctrl subtracts.</div>',
          '<div class="note" style="left:410px;top:520px"><b>7</b>Left slider removed. Click/Box/Circle/Lasso map right slider to SNAP (orange); Paint maps to RAD (turquoise, 8–96 px).</div>',
          CURSOR.format(brush_x, brush_y), bg=LIT_BG)
write(HERE, 'selection-04-paint-select', f4)

# 05: Sketch mode select linked (double-click / double-tap edge selects connected chain/loop)
sk_pts = [(460, 260), (760, 260), (820, 380), (720, 480), (490, 460)]
sk_loop = ' '.join(f'{x},{y}' for x, y in sk_pts)
sk_island = '<line x1="900" y1="300" x2="980" y2="430" stroke="#e9ecef" stroke-width="2.4"/><circle cx="900" cy="300" r="4" fill="#e9ecef"/><circle cx="980" cy="430" r="4" fill="#e9ecef"/>'
sk_dots = ''.join(f'<circle cx="{x}" cy="{y}" r="4.5" fill="#2ec4c6" stroke="#1b1e21" stroke-width="1.5"/>' for x, y in sk_pts)
sk_grid = f'<svg style="position:absolute;left:0;top:0" width="{W}" height="{H}">' + grid_svg('lit', TOP, 4.2, (640, 360)) + f'<polygon points="{sk_loop}" fill="#2ec4c618" stroke="#2ec4c6" stroke-width="3.2" stroke-linejoin="round"/>{sk_dots}{sk_island}</svg>'
f5 = page(sk_grid,
          chip(600, 210, 'Select linked · 5 connected edges'),
          pill('Sketch 1 · <b>Select</b> · double-click / double-tap edge selects connected loop'),
          left_rail_live('sketch'), right_rail_live('sketch', on='Select'), right_slider('SNAP', 42, 'var(--or)'),
          cube_block(TOP, 'Ortho'), TRIAD, tabs(active='Sketch 1', extra=('Sketch 1',)),
          '<div class="note" style="left:460px;top:510px"><b>8</b>Select linked (Sketch): double-click or double-tap any edge to select the entire connected chain or closed loop, leaving disconnected islands untouched.</div>',
          CURSOR.format(610, 260), bg=LIT_BG)
write(HERE, 'selection-05-sketch-select-linked', f5)
