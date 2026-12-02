# Extrude on the desktop (1280 x 720): closed profile (Add / Cut / New) and open sketch (Thickness).
# Usage: python extrude_v2.py, then python ../../mockup-kit/render_v2.py --size 1280x720 --scale 1 extrude-0*.html
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'mockup-kit'))
from desktop_kit import *  # noqa: F401,F403

S, C = 4.2, (700, 400)
OFF = ('Revolve', 'Fillet', 'Chamfer', 'Hole', 'Shell', 'Boolean', 'Pattern')
seg = lambda *a, sel=0: '<div class="seg">' + ''.join(f'<div{" class=sel" if i == sel else ""}>{t}</div>' for i, t in enumerate(a)) + '</div>'
# 01: closed profile (a rectangle sketched on the top of the base plate) previewed as a ghost solid, Result row because a body exists
ghost = part_svg('lit', s=S, c=C, solids=[box(-20, -12, 12, 20, 12, 32)], ghost=True, grid=False)
dlg1 = ('<div class="dialog" style="top:62px"><div class="ph">Extrude <span>Sketch 2 · 1 profile</span></div>'
        '<div class="row">Depth<div class="field act">20.00 mm</div></div>'
        f'<div class="row">Direction<div class="dirc">{seg("One side", "Both")}<div class="flip">⇅</div></div></div>'
        f'<div class="row">Result{seg("Add", "Cut", "New")}</div>'
        '<div class="dbtns"><div class="no">✗ Cancel</div><div class="ok">✓ OK</div></div></div>')
f1 = page(part_svg('lit', s=S, c=C, solids=[BRACKET[0]]), ghost, dlg1,
          pill('Part 1 · <b>Extrude</b> · Sketch 2 · live preview'),
          left_rail('part', on='Extrude', off=OFF), right_rail('part', on='Select'), SLIDERS, cube_block(OBLIQUE, 'Persp'), TRIAD, tabs(),
          '<div class="note" style="left:340px;top:90px"><b>1</b>Type a depth and press Enter to accept, Esc to cancel. Tab moves between fields. The preview updates as you type.</div>',
          '<div class="note" style="left:340px;top:180px"><b>2</b>Result (Add, Cut, New) shows only when a body already exists; every closed profile in the sketch extrudes together.</div>',
          '<div class="note" style="left:480px;top:520px"><b>3</b>Opening Extrude from a sketch turns to the default iso view so the preview is visible.</div>',
          bg=LIT_BG)
write(HERE, 'extrude-01-closed-profile', f1)
# 02: open sketch, Thickness 0 = surface, thickness > 0 = solid wall
dlg2 = ('<div class="dialog" style="top:62px"><div class="ph">Extrude <span>Sketch 3 · open</span></div>'
        '<div class="row">Depth<div class="field">20.00 mm</div></div>'
        f'<div class="row">Direction<div class="dirc">{seg("One side", "Both")}<div class="flip">⇅</div></div></div>'
        '<div class="row">Thickness<div class="field act">2.00 mm</div></div>'
        f'<div class="row">Result{seg("Surface", "Solid", sel=1)}</div>'
        f'<div class="row">Body{seg("Add", "Cut", "New")}</div>'
        '<div class="dbtns"><div class="no">✗ Cancel</div><div class="ok">✓ OK</div></div></div>')
wall = '<polyline points="' + ' '.join(f'{x:.1f},{y:.1f}' for x, y, _ in (proj(p, s=S, c=C) for p in [(-25, -5, 12), (-5, 8, 12), (10, -8, 12), (30, 4, 12)])) + '" fill="none" stroke="#2ec4c6" stroke-width="3"/>'
f2 = page(part_svg('lit', s=S, c=C, solids=[BRACKET[0]]), f'<svg style="position:absolute;left:0;top:0" width="{W}" height="{H}">{wall}</svg>', dlg2,
          pill('Part 1 · <b>Extrude</b> · open sketch · thickness makes a wall'),
          left_rail('part', on='Extrude', off=OFF), right_rail('part', on='Select'), SLIDERS, cube_block(OBLIQUE, 'Persp'), TRIAD, tabs(),
          '<div class="note" style="left:340px;top:130px"><b>4</b>Thickness 0.00 mm gives a surface (Result locked to Surface). Any value above 0 turns it into a solid wall and shows Body.</div>',
          bg=LIT_BG)
write(HERE, 'extrude-02-open-sketch-thickness', f2)
