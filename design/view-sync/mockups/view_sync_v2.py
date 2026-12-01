# DE-21 Ortho / Persp switching and two-way view cube sync (desktop 1280 x 720).
# Usage: python view_sync_v2.py, then python ../../mockup-kit/render_v2.py --size 1280x720 --scale 1 view-sync-0*.html
import math, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'mockup-kit'))
from desktop_kit import *  # noqa: F401,F403

OFF = ('Revolve', 'Fillet', 'Chamfer', 'Hole', 'Shell', 'Boolean', 'Pattern')
base = lambda txt, cam, proj_name: [pill(txt), left_rail('part', off=OFF), right_rail('part'), SLIDERS, cube_block(cam, proj_name), TRIAD, tabs()]
frame = '<div style="position:absolute;left:{0}px;top:{1}px;width:{2}px;height:{3}px;border:1.5px dashed #ffd16699;border-radius:6px"></div>'

write(HERE, 'view-sync-01-persp', page(
    part_svg('lit', persp=0.45), *base('Bracket · Part 1 · <b>Persp</b>', OBLIQUE, 'Persp'), frame.format(430, 78, 425, 405),
    '<div class="note" style="left:880px;top:96px"><b>1</b>P, the fan or a face click switches Ortho / Persp. The target and the part\'s on-screen size stay the same (dashed box).</div>',
    bg=LIT_BG))
write(HERE, 'view-sync-02-ortho', page(
    part_svg('lit'), *base('Bracket · Part 1 · <b>Ortho</b>', OBLIQUE, 'Ortho'), frame.format(430, 78, 425, 405),
    '<div class="note" style="left:880px;top:96px"><b>2</b>Same view in Ortho: same framing, parallel edges. Fan, pill and cube always agree.</div>',
    bg=LIT_BG))
cam2 = (math.radians(-68), math.radians(32))
write(HERE, 'view-sync-03-cube-drag', page(
    part_svg('lit', cam=cam2, persp=0.45), *base('Orbit · drag the cube or the canvas · <b>Persp</b>', cam2, 'Persp'),
    '<svg style="position:absolute;left:1030px;top:610px" width="26" height="26" viewBox="0 0 24 24"><path d="M8 11V6a1.5 1.5 0 0 1 3 0v4m0-1V4.5a1.5 1.5 0 0 1 3 0V10m0-3.5a1.5 1.5 0 0 1 3 0V11m0-2a1.5 1.5 0 0 1 3 0v5c0 4-3 7-7 7s-6-2-8-5l-2-3a1.5 1.5 0 0 1 2.5-1.5L8 13" fill="#e9ecef" stroke="#1b1e21" stroke-width="1.2"/></svg>',
    '<svg style="position:absolute;left:1000px;top:560px" width="90" height="40" viewBox="0 0 90 40"><path d="M5 30 C30 8 60 8 85 26" fill="none" stroke="#ffd166" stroke-width="2" stroke-dasharray="4 4"/><path d="M85 26l-9-1 5-7z" fill="#ffd166"/></svg>',
    '<div class="note" style="left:560px;top:560px"><b>3</b>Dragging the cube orbits the view; orbiting the canvas turns the cube. Both use the same camera, so faces always match.</div>',
    '<div class="note" style="left:400px;top:84px"><b>4</b>A face click still snaps and locks (approved rotate-and-lock design, unchanged).</div>',
    bg=LIT_BG))
