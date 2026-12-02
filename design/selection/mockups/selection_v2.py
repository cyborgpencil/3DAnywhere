# Part-mode selection on the desktop (1280 x 720): Face / Edge / Body filters, hover, window and crossing box.
# Usage: python selection_v2.py, then python ../../mockup-kit/render_v2.py --size 1280x720 --scale 1 selection-0*.html
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'mockup-kit'))
from desktop_kit import *  # noqa: F401,F403

S, C = 4.2, (700, 400)
OFF = ('Revolve', 'Fillet', 'Chamfer', 'Hole', 'Shell', 'Boolean', 'Pattern')


def filt(face=False, edge=False, body=True, multi=False):
    b = lambda t, on: f'<div class="{"sel" if on else ""}">{t}</div>'
    return ('<div class="panel" style="left:340px;top:62px;padding:8px 10px;display:flex;gap:10px;align-items:center">'
            f'<span style="color:var(--dim);font-size:11px">Filter</span><div class="seg">{b("Face", face)}{b("Edge", edge)}{b("Body", body)}</div>'
            f'<div class="seg">{b("Multi", multi)}</div></div>')


# 01: one planar face selected (turquoise), another hovered (lighter), filter Face
top_face = [(-40, -25, 12), (40, -25, 12), (40, 13, 12), (-40, 13, 12)]
poly = lambda pts, st: '<polygon points="' + ' '.join(f'{x:.1f},{y:.1f}' for x, y, _ in (proj(p, s=S, c=C) for p in pts)) + f'" {st}/>'
wall_face = [(-40, 13, 12), (40, 13, 12), (40, 13, 62), (-40, 13, 62)]
ov = (f'<svg style="position:absolute;left:0;top:0" width="{W}" height="{H}">' + poly(top_face, 'fill="#2ec4c633" stroke="#2ec4c6" stroke-width="2.6"')
      + poly(wall_face, 'fill="#ffffff14" stroke="#e9ecef" stroke-width="1.5"') + '</svg>')
f1 = page(part_svg('lit', s=S, c=C), ov, filt(face=True, body=False), chip(930, 150, 'Selected: top face · planar · 3 040 mm²'),
          pill('Part 1 · <b>Select</b> · 1 face'),
          left_rail('part', off=OFF), right_rail('part', on='Select'), SLIDERS, cube_block(OBLIQUE, 'Persp'), TRIAD, tabs(),
          '<div class="note" style="left:340px;top:110px"><b>1</b>Filters (Face, Edge, Body) combine; the default is Body. Multi is the touch way of holding Shift.</div>',
          '<div class="note" style="left:960px;top:330px"><b>2</b>Hover lights the item under the cursor; click selects (turquoise). Click empty space clears. Shift+click adds or removes.</div>',
          '<div class="note" style="left:140px;top:540px"><b>3</b>A selected planar face can start a sketch (Use selected face) or be a Cut target.</div>',
          CURSOR.format(900, 250), bg=LIT_BG)
write(HERE, 'selection-01-face-filter-hover', f1)
# 02: window box (left to right, solid line) selects only what is fully inside
box_ = '<rect x="470" y="250" width="440" height="300" fill="#2ec4c61a" stroke="#2ec4c6" stroke-width="1.5"/>'
f2 = page(part_svg('lit', s=S, c=C), f'<svg style="position:absolute;left:0;top:0" width="{W}" height="{H}">{box_}'
          + poly(top_face, 'fill="#2ec4c633" stroke="#2ec4c6" stroke-width="2.6"') + '</svg>',
          filt(face=True, edge=True, body=False), chip(930, 150, '1 face · 4 edges'),
          pill('Part 1 · <b>Select</b> · window box · 1 face, 4 edges'),
          left_rail('part', off=OFF), right_rail('part', on='Select'), SLIDERS, cube_block(OBLIQUE, 'Persp'), TRIAD, tabs(),
          '<div class="note" style="left:930px;top:300px"><b>4</b>Drag left to right (solid box) selects what is fully inside; right to left (dashed) selects anything the box touches.</div>',
          bg=LIT_BG)
write(HERE, 'selection-02-window-box', f2)
