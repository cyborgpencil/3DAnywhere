# DE-21 move gizmo in the 3D view (desktop 1280 x 720): axis arrows, plane handles, snapping, numeric entry.
# Usage: python move_gizmo_v2.py, then python ../../mockup-kit/render_v2.py --size 1280x720 --scale 1 move-gizmo-0*.html
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'mockup-kit'))
from desktop_kit import *  # noqa: F401,F403

OFF = ('Revolve', 'Fillet', 'Chamfer', 'Hole', 'Shell', 'Boolean', 'Pattern')
common = lambda txt: [pill(txt), left_rail('part', off=OFF), right_rail('part', on='Move'), SLIDERS, cube_block(OBLIQUE, 'Persp'), TRIAD, tabs()]
S, C = 3.6, (640, 410)
p0 = (0, 0, 6)
# 01: dragging the X arrow with snapping; ghost of the start position; live readout chip
off = (20, 0, 0)
g1 = gizmo_svg(tuple(p0[i] + off[i] for i in range(3)), s=S, c=C, active='x', ticks=True, length=44)
f1 = page(part_svg('lit', s=S, c=C, ghost=True), part_svg('lit', s=S, c=C, offset=off, sel=True, grid=False), g1,
          chip(760, 500, '<b style="color:#ffd166">X</b> +20.00 mm · snap 1 mm <span class="kbd">Ctrl</span> off'),
          CURSOR.format(745, 482), move_dialog('20.00', act='x'), *common('Bracket · Part 1 · <b>Move</b> · drag an arrow or type a value'),
          '<div class="note" style="left:340px;top:600px"><b>1</b>Arrows move along one axis, squares on a plane, the centre dot in the view plane. Hover lights a handle.</div>',
          '<div class="note" style="left:640px;top:610px"><b>2</b>Snaps to 1 mm by default (dots); hold Ctrl for free, Shift for 0.1 mm.</div>',
          '<div class="note" style="left:340px;top:150px"><b>3</b>Dashed ghost = start position. Esc or right-click cancels and puts it back.</div>',
          bg=LIT_BG)
write(HERE, 'move-gizmo-01-drag-axis-snap', f1)
# 02: typed numeric entry while dragging the XY plane handle
off2 = (35, -10, 0)
g2 = gizmo_svg(tuple(p0[i] + off2[i] for i in range(3)), s=S, c=C, plane_active='xy', length=44)
f2 = page(part_svg('lit', s=S, c=C, ghost=True), part_svg('lit', s=S, c=C, offset=off2, sel=True, grid=False), g2,
          chip(780, 500, '<b style="color:#ffd166">XY</b> X +35 · Y −10.00 mm'),
          move_dialog('35|', '-10.00', act='x'), *common('Bracket · Part 1 · <b>Move</b> · type a distance · Tab next · Enter OK · Esc cancel'),
          '<div class="note" style="left:96px;top:236px"><b>4</b>Type while dragging, or click a field: the value is exact. Tab goes X → Y → Z → Snap → Cancel → OK. Enter applies (same rules as every dialog).</div>',
          '<div class="note" style="left:820px;top:250px"><b>5</b>Plane square = move on two axes; the readout shows both.</div>',
          bg=LIT_BG)
write(HERE, 'move-gizmo-02-plane-numeric', f2)
