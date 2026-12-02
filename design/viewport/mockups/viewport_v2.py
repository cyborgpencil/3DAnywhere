# DE-21 viewport look (desktop 1280 x 720): today's flat 3D view vs the proposed lit view, plus a split before/after.
# Usage: python viewport_v2.py, then python ../../mockup-kit/render_v2.py --size 1280x720 --scale 1 viewport-0*.html
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'mockup-kit'))
from desktop_kit import *  # noqa: F401,F403

OFF_PART = ('Revolve', 'Fillet', 'Chamfer', 'Hole', 'Shell', 'Boolean', 'Pattern')
shell = lambda p: [pill('Bracket · Part 1 · <b>Select</b>'), left_rail('part', off=OFF_PART), right_rail('part', off=('Move', 'Rotate', 'Scale', 'Measure', 'Redo')), SLIDERS,
                   cube_block(OBLIQUE, 'Persp'), TRIAD, tabs()]

before = page(part_svg('flat'), *shell(None))
after = page(part_svg('lit'), *shell(None), bg=LIT_BG)
notes = ('<div class="note" style="left:470px;top:64px"><b>1</b>Key + fill + sky/ground light: three clear face tones</div>'
         '<div class="note" style="left:760px;top:150px"><b>2</b>Thin dark edge lines at real edges; no mesh diagonals</div>'
         '<div class="note" style="left:330px;top:500px"><b>3</b>Soft contact shadow under the part</div>'
         '<div class="note" style="left:250px;top:300px"><b>4</b>Grid fades out with distance (no hard edge)</div>'
         '<div class="note" style="left:96px;top:64px;margin-left:0"><b>5</b>Subtle background gradient, same graphite</div>')
write(HERE, 'viewport-01-before', before)
write(HERE, 'viewport-02-after', page(part_svg('lit'), *shell(None), notes, bg=LIT_BG))
# split: left half today, right half proposal (same camera); a divider with labels
split = page(
    '<div style="position:absolute;inset:0;clip-path:inset(0 640px 0 0)">' + part_svg('flat') + '</div>',
    f'<div style="position:absolute;inset:0;clip-path:inset(0 0 0 640px);background:{LIT_BG}">' + part_svg('lit') + '</div>',
    '<div style="position:absolute;left:639px;top:0;bottom:0;width:2px;background:#ffd166"></div>',
    '<div class="note" style="left:520px;top:60px">Today: flat grey</div><div class="note" style="left:660px;top:60px">Proposed: lit</div>',
    *shell(None))
write(HERE, 'viewport-03-before-after', split)
