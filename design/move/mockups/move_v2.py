# one Move tool for every object (desktop 1280 x 720): solids, whole sketches, sketch entities, planes.
# Usage: python move_v2.py, then python ../../mockup-kit/render_v2.py --size 1280x720 --scale 1 move-0*.html
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'mockup-kit'))
from desktop_kit import *  # noqa: F401,F403

OFF = ('Revolve', 'Fillet', 'Chamfer', 'Hole', 'Shell', 'Boolean', 'Pattern')
EYE = '<svg class="ic" viewBox="0 0 24 24"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12"/><circle cx="12" cy="12" r="2.5"/></svg>'


def row(name, kind, sel=False, new=False):
    ico = {'sk': '<i class="fo" style="background:#2ec4c6;border-radius:2px"></i>', 'ex': '<i class="bo"></i>', 'mv': '<i class="gr"></i>'}[kind]
    extra = ' style="padding-left:8px;box-shadow:inset 3px 0 0 #ffd166"' if new else ' style="padding-left:8px"'
    tag = ' <span style="color:#ffd166;font-size:10.5px">new</span>' if new else ''
    return f'<div class="orow{" sel" if sel else ""}"{extra}><span class="car"></span><span class="oi">{ico}</span><span class="onm">{name}{tag}</span>{EYE}</div>'


features = ('<div class="outl" style="display:block;left:84px;right:auto;top:62px;width:236px"><div class="oh">Features</div>'
            + row('Sketch 1', 'sk') + row('Extrude 1', 'ex') + row('Sketch 2 (top face)', 'sk', sel=True) + row('Extrude 2 · Cut', 'ex')
            + row('Move 1 · Sketch 2', 'mv', new=True) + '</div>')
S, C = 3.6, (700, 420)
# sketch 2 = a circle-ish slot drawn on the top face of the base plate (z = 12), shown as a 3D wire, selected + gizmo
import math
pts = [(14 + 9 * math.cos(t / 20 * 2 * math.pi), -6 + 9 * math.sin(t / 20 * 2 * math.pi), 12.2) for t in range(21)]
pts2 = [(p[0] + 10, p[1], p[2]) for p in pts]
wire = lambda ps, st: '<polyline points="' + ' '.join(f'{x:.1f},{y:.1f}' for x, y, _ in (proj(p, s=S, c=C) for p in ps)) + f'" fill="none" {st}/>'
sk = (f'<svg style="position:absolute;left:0;top:0" width="{W}" height="{H}">' + wire(pts, 'stroke="#8b939b" stroke-dasharray="5 4" stroke-width="1.5"')
      + wire(pts2, 'stroke="#2ec4c6" stroke-width="2.6"') + '</svg>')
f1 = page(part_svg('lit', s=S, c=C), sk, gizmo_svg((24, -6, 12.2), s=S, c=C, active='x', length=40),
          chip(860, 470, '<b style="color:#ffd166">X</b> +10.00 mm · Sketch 2'), features,
          pill('Sketch 2 · <b>Move</b> <span class="kbd">G</span> · one tool for solids, sketches and planes'),
          left_rail_live('part', on='Features'), right_rail_live('part', on='Move'), SLIDERS, cube_block(OBLIQUE, 'Persp'), TRIAD, tabs(extra=('Sketch 2',)),
          '<div class="note" style="left:340px;top:600px"><b>1</b>Select anything (canvas, Features list, box select), press G or click Move: the same gizmo and numeric panel for every type.</div>',
          '<div class="note" style="left:340px;top:330px"><b>2</b>Moving a sketch moves its geometry and dimensions; features built on it rebuild (the cut follows).</div>',
          '<div class="note" style="left:330px;top:170px;margin-left:0"><b>3</b>Each move is one timeline row (Move 1); Ctrl+Z / Ctrl+Y undo and redo it.</div>',
          bg=LIT_BG)
write(HERE, 'move-01-sketch-in-3d-timeline', f1)
# 02: inside an active sketch (2D, looking down at XY): selected entities move in-plane, only X and Y handles
grid = (f'<svg style="position:absolute;inset:0" width="{W}" height="{H}"><defs><pattern id="g" width="20" height="20" patternUnits="userSpaceOnUse">'
        '<path d="M20 0H0V20" fill="none" stroke="#2c3136"/></pattern><pattern id="G" width="100" height="100" patternUnits="userSpaceOnUse">'
        f'<path d="M100 0H0V100" fill="none" stroke="#353b41"/></pattern></defs><rect width="{W}" height="{H}" fill="url(#g)"/>'
        f'<rect width="{W}" height="{H}" fill="url(#G)"/><path d="M0 460H{W}" stroke="#e5534b55" stroke-width="1.5"/>'
        f'<path d="M440 0V{H}" stroke="#57ab5a55" stroke-width="1.5"/>'
        '<rect x="440" y="300" width="300" height="160" fill="none" stroke="#e9ecef" stroke-width="2"/>'
        '<rect x="520" y="340" width="80" height="60" fill="none" stroke="#8b939b" stroke-width="1.5" stroke-dasharray="5 4"/>'
        '<rect x="600" y="320" width="80" height="60" fill="#2ec4c612" stroke="#2ec4c6" stroke-width="2.6"/>'
        '<g fill="#1b1e21" stroke="#2ec4c6" stroke-width="2.2"><circle cx="600" cy="320" r="4.5"/><circle cx="680" cy="320" r="4.5"/><circle cx="680" cy="380" r="4.5"/><circle cx="600" cy="380" r="4.5"/></g>'
        '<rect x="612" y="290" width="56" height="20" rx="6" fill="#1b1e21" stroke="#2ec4c6" stroke-width="1.5"/><text x="640" y="304" fill="#d9dde1" font-size="11.5" font-weight="700" text-anchor="middle" font-family="Inter">20.00</text>'
        '<path d="M640 350h70" stroke="#ffd166" stroke-width="4" stroke-linecap="round"/><path d="M722 350l-14-7v14z" fill="#ffd166"/><text x="736" y="355" fill="#ffd166" font-size="12" font-weight="800" font-family="Inter">X</text>'
        '<path d="M640 350v-70" stroke="#57ab5a" stroke-width="3" stroke-linecap="round"/><path d="M640 268l-7 14h14z" fill="#57ab5a"/><text x="640" y="260" fill="#57ab5a" font-size="12" font-weight="800" text-anchor="middle" font-family="Inter">Y</text>'
        '<rect x="652" y="324" width="14" height="14" fill="#539bf5" fill-opacity=".5" stroke="#539bf5"/><circle cx="640" cy="350" r="7" fill="#e9ecef" stroke="#1b1e21" stroke-width="2"/>'
        '</svg>')
f2 = page(grid, chip(700, 400, '<b style="color:#ffd166">X</b> +20.00 · Y −5.00 mm · 4 entities'), move_dialog('20.00', '-5.00', '—', act='x'),
          pill('Bracket · Sketch 1 · <b>Move</b> · 4 entities · in the sketch plane'),
          left_rail_live('sketch'), right_rail_live('sketch', on='Move'), SLIDERS, cube_block(TOP, 'Ortho'), tabs(active='Sketch 1', extra=('Sketch 1',)),
          '<div class="note" style="left:770px;top:150px"><b>4</b>In a sketch the gizmo shows only the in-plane X and Y (Z is greyed in the panel). Shift+click or a box adds entities.</div>',
          '<div class="note" style="left:770px;top:440px"><b>5</b>Constraints solve as it moves; a locked size that blocks it shows the existing blocked-move prompt.</div>')
write(HERE, 'move-02-sketch-entities-in-plane', f2)
