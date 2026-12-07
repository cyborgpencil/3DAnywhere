# SVG drag-and-drop import (desktop 1280 x 720).
# (svg-01-import-dialog and svg-03-export-menu were superseded by svg-wider-01, svg-wider-03, and set-01-menu.)
# Usage: python svg_v2.py, then python ../../mockup-kit/render_v2.py --size 1280x720 --scale 1 svg-02-drag-drop.html
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'mockup-kit'))
from desktop_kit import *  # noqa: F401,F403

GRID = (f'<svg style="position:absolute;inset:0" width="{W}" height="{H}"><defs><pattern id="g" width="20" height="20" patternUnits="userSpaceOnUse">'
        '<path d="M20 0H0V20" fill="none" stroke="#2c3136"/></pattern><pattern id="G" width="100" height="100" patternUnits="userSpaceOnUse">'
        f'<path d="M100 0H0V100" fill="none" stroke="#353b41"/></pattern></defs><rect width="{W}" height="{H}" fill="url(#g)"/>'
        f'<rect width="{W}" height="{H}" fill="url(#G)"/><path d="M0 460H{W}" stroke="#e5534b55" stroke-width="1.5"/>'
        f'<path d="M440 0V{H}" stroke="#57ab5a55" stroke-width="1.5"/></svg>')
shell = lambda txt, on=None: [pill(txt), left_rail_live('sketch'), right_rail_live('sketch', on=on or 'Select'), SLIDERS, cube_block(TOP, 'Ortho'),
                              tabs(active='Sketch 1', extra=('Sketch 1',))]
drop = ('<div style="position:absolute;left:84px;right:84px;top:52px;bottom:58px;border:2.5px dashed #2ec4c6;border-radius:18px;background:#2ec4c60f"></div>'
        '<div class="panel" style="left:470px;top:300px;width:340px;text-align:center;font-size:14px">'
        '<svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="#2ec4c6" stroke-width="2"><path d="M12 3v12M7 10l5 5 5-5M4 19h16"/></svg>'
        '<div style="margin-top:6px">Drop <b>logo.svg</b> to import into <b style="color:var(--tq)">Sketch 1</b></div>'
        '<div style="color:var(--dim);font-size:11.5px;margin-top:4px">Opens the import options first</div></div>'
        '<div style="position:absolute;left:700px;top:420px;background:var(--panel2);border:1px solid var(--line);border-radius:8px;padding:6px 10px;font-size:12px;box-shadow:0 6px 16px #000b">▤ logo.svg</div>')
write(HERE, 'svg-02-drag-drop', page(GRID, *shell('Bracket · Sketch 1 · drop an SVG file'), drop,
      '<div class="note" style="left:860px;top:440px"><b>1</b>Drag an .svg file from the desktop onto the canvas; in Part mode it goes into a new sketch on XY.</div>'))
