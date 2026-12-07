# Feature timeline (the Features panel) on the desktop (1280 x 720): rollback marker, suppressed row, row menu, drag reorder.
# Usage: python timeline_v2.py, then python ../../mockup-kit/render_v2.py --size 1280x720 --scale 1 timeline-0*.html
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'mockup-kit'))
from desktop_kit import *  # noqa: F401,F403

S, C = 4.2, (760, 400)
OFF = ('Revolve', 'Fillet', 'Chamfer', 'Hole', 'Shell', 'Boolean', 'Pattern')
EYE = '<svg class="ic" viewBox="0 0 24 24"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12"/><circle cx="12" cy="12" r="2.5"/></svg>'


def row(n, name, kind, sel=False, dim=False, sup=False, extra=''):
    ico = '<i class="fo" style="background:#2ec4c6;border-radius:2px"></i>' if kind == 'sk' else '<i class="bo"></i>'
    st = 'padding-left:8px;' + ('opacity:.4;' if dim else '') + ('text-decoration:line-through;color:#6b737a;' if sup else '')
    return (f'<div class="orow{" sel" if sel else ""}" style="{st}"><span style="color:var(--dim);font-size:10.5px;width:16px">{n}</span>'
            f'<span class="oi">{ico}</span><span class="onm">{name}</span>{extra}</div>')


MARK = '<div style="margin:4px 8px;border-top:2px solid #ffd166;position:relative"><span style="position:absolute;right:0;top:-9px;background:var(--panel);color:#ffd166;font-size:10px;padding:0 4px">rollback</span></div>'
panel = ('<div class="outl" style="display:block;left:84px;right:auto;top:62px;width:260px"><div class="oh">Features · Part 1 <span style="float:right;color:var(--tq);font-size:11px">Outliner ›</span></div>'
         + row(1, 'Sketch 1', 'sk') + row(2, 'Extrude 1', 'ex') + row(3, 'Sketch 2 (top face)', 'sk', sel=True, extra='<span style="color:var(--dim);font-size:11px">⋮⋮</span>')
         + row(4, 'Extrude 2 · Cut', 'ex', sup=True) + MARK + row(5, 'Sketch 3', 'sk', dim=True) + row(6, 'Extrude 3', 'ex', dim=True) + '</div>')
menu = ('<div class="cmenu" style="left:350px;top:130px"><div>Edit parameters <span class="kbd" style="float:right">Enter</span></div><div>Suppress</div><div>Roll back to here</div>'
        '<div>Move up</div><div>Move down</div><div class="dis">Rename (F2)</div><div style="color:#e5534b">Delete</div></div>')
# the cut (row 4) is suppressed and rows 5-6 are after the rollback marker: only rows 1-3 are applied
f1 = page(part_svg('lit', s=S, c=C, solids=[BRACKET[0]]), panel, menu,
          pill('Part 1 · <b>Features</b> · 3 of 6 applied'),
          left_rail_live('part', on='Features'), right_rail_live('part', on='Select'), SLIDERS, cube_block(OBLIQUE, 'Persp'), TRIAD, tabs(),
          '<div class="note" style="left:570px;top:62px"><b>1</b>Click selects a feature (it highlights in 3D); Enter or double-click reopens its parameters; ✓ OK rebuilds.</div>',
          '<div class="note" style="left:570px;top:320px"><b>2</b>Right-click a row for Edit, Suppress (struck through, skipped on rebuild), Roll back, Move, Delete (asks first).</div>',
          '<div class="note" style="left:570px;top:440px"><b>3</b>Rows below the rollback line are dimmed and not applied; drag the line, or use Roll back to here, to move it. Drag ⋮⋮ to reorder.</div>',
          bg=LIT_BG)
write(HERE, 'timeline-01-rollback-suppress-menu', f1)
