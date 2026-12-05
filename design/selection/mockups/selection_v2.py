# Part-mode selection on the desktop (1280 x 720): the built Select bar (Auto / Body / Vertex / Edge / Face, X-ray), hover with its label, window and crossing box.
# Usage: python selection_v2.py, then python ../../mockup-kit/render_v2.py --size 1280x720 --scale 1 selection-0*.html
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'mockup-kit'))
from desktop_kit import *  # noqa: F401,F403

S, C = 4.2, (700, 400)
MDD = ('<div style="font-size:9.5px;letter-spacing:.6px;text-transform:uppercase;color:var(--dim);font-weight:700;margin:2px 0 2px 4px">Mode</div>'
       '<div style="width:62px;height:30px;border-radius:9px;background:var(--bg);border:1px solid var(--line);display:flex;align-items:center;'
       'justify-content:space-between;padding:0 6px 0 8px;box-sizing:border-box;font-size:11.5px;font-weight:700;color:var(--txt);margin-bottom:4px">Part'
       '<i style="border:4px solid transparent;border-top-color:var(--dim);margin-top:4px"></i></div>')


def rail():
    """The Part rail with the built Mode drop-down in place of the old two-way switch."""
    r = left_rail('part', off=OFF)
    a = r.index('<div class="mode">'); b = r.index('</div></div>', a) + len('</div></div>')
    return r[:a] + MDD + r[b:]

OFF = ('Revolve', 'Fillet', 'Chamfer', 'Hole', 'Shell', 'Boolean', 'Pattern')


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
          rail(), right_rail('part', on='Select'), SLIDERS, cube_block(OBLIQUE, 'Persp'), TRIAD, tabs(),
          '<div class="note" style="left:340px;top:110px"><b>1</b>Levels (Body, Vertex, Edge, Face) combine; the default is Body. Auto turns vertex, edge and face on together. Multi (touch only) is the way of holding Shift.</div>',
          '<div class="note" style="left:960px;top:330px"><b>2</b>Hover lights the topmost item under the cursor and a label names it; click selects (turquoise). Click empty space clears. Shift+click adds, or removes one already selected; Ctrl+click toggles.</div>',
          '<div class="note" style="left:140px;top:540px"><b>3</b>A selected planar face can start a sketch (Use selected face) or be a Cut target.</div>',
          CURSOR.format(900, 250), bg=LIT_BG)
write(HERE, 'selection-01-face-filter-hover', f1)
# 02: window box (left to right, solid line) selects only what is fully inside
box_ = '<rect x="470" y="250" width="440" height="300" fill="#2ec4c61a" stroke="#2ec4c6" stroke-width="1.5"/>'
f2 = page(part_svg('lit', s=S, c=C), f'<svg style="position:absolute;left:0;top:0" width="{W}" height="{H}">{box_}'
          + poly(top_face, 'fill="#2ec4c633" stroke="#2ec4c6" stroke-width="2.6"') + '</svg>',
          filt(edge=True, face=True, body=False), chip(930, 150, '1 face · 4 edges'),
          pill('Part 1 · <b>Select</b> · window box · 1 face, 4 edges'),
          rail(), right_rail('part', on='Select'), SLIDERS, cube_block(OBLIQUE, 'Persp'), TRIAD, tabs(),
          '<div class="note" style="left:930px;top:300px"><b>4</b>Drag left to right (solid box) selects what is fully inside; right to left (dashed) selects anything the box touches. A Shift box only adds.</div>',
          bg=LIT_BG)
write(HERE, 'selection-02-window-box', f2)
