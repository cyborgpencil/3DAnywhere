# viewport look (desktop 1280 x 720): the lit 3D view (built). The old flat 'before' and the split before/after frames were retired 2026-12-04.
# Usage: python viewport_v2.py, then python ../../mockup-kit/render_v2.py --size 1280x720 --scale 1 viewport-02-after.html
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'mockup-kit'))
from desktop_kit import *  # noqa: F401,F403

OFF_PART = ('Revolve', 'Fillet', 'Chamfer', 'Hole', 'Shell', 'Boolean', 'Pattern')
shell = lambda p: [pill('Bracket · Part 1 · <b>Select</b>'), left_rail('part', off=OFF_PART), right_rail('part', off=('Move', 'Rotate', 'Scale', 'Measure', 'Redo')), SLIDERS,
                   cube_block(OBLIQUE, 'Persp'), TRIAD, tabs()]

notes = ('<div class="note" style="left:470px;top:64px"><b>1</b>Key + fill + sky/ground light: three clear face tones</div>'
         '<div class="note" style="left:760px;top:150px"><b>2</b>Thin dark edge lines at real edges; no mesh diagonals</div>'
         '<div class="note" style="left:330px;top:500px"><b>3</b>Soft contact shadow under the part</div>'
         '<div class="note" style="left:250px;top:300px"><b>4</b>Grid fades out with distance (no hard edge)</div>'
         '<div class="note" style="left:96px;top:64px;margin-left:0"><b>5</b>Subtle background gradient, same graphite</div>')
write(HERE, 'viewport-02-after', page(part_svg('lit'), *shell(None), notes, bg=LIT_BG))
