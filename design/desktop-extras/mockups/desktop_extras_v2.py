# common desktop CAD extras (desktop 1280 x 720): box / multi-select with hover highlight and
# cursor coordinates, and the right-click menu on a selection.
# (desktop-extras-01-shortcut-help was superseded by shortcuts/mockups/short-01-help.png.)
# Usage: python desktop_extras_v2.py, then render (1280x720, scale 1).
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'mockup-kit'))
from desktop_kit import *  # noqa: F401,F403

GRID = (f'<svg style="position:absolute;inset:0" width="{W}" height="{H}"><defs><pattern id="g" width="20" height="20" patternUnits="userSpaceOnUse">'
        '<path d="M20 0H0V20" fill="none" stroke="#2c3136"/></pattern><pattern id="G" width="100" height="100" patternUnits="userSpaceOnUse">'
        f'<path d="M100 0H0V100" fill="none" stroke="#353b41"/></pattern></defs><rect width="{W}" height="{H}" fill="url(#g)"/>'
        f'<rect width="{W}" height="{H}" fill="url(#G)"/><path d="M0 460H{W}" stroke="#e5534b55" stroke-width="1.5"/>'
        f'<path d="M440 0V{H}" stroke="#57ab5a55" stroke-width="1.5"/></svg>')
sk_shell = lambda txt, on='Select': [pill(txt), left_rail_live('sketch'), right_rail_live('sketch', on=on), SLIDERS, cube_block(TOP, 'Ortho'),
                                     tabs(active='Sketch 1', extra=('Sketch 1',))]
box = ('<svg style="position:absolute;inset:0" width="1280" height="720">'
       '<path d="M440 460H740V300H440Z" fill="none" stroke="#e9ecef" stroke-width="2"/>'
       '<circle cx="590" cy="380" r="40" fill="none" stroke="#2ec4c6" stroke-width="2.6"/>'
       '<path d="M740 460V300" stroke="#2ec4c6" stroke-width="2.6"/>'
       '<path d="M440 300H740" stroke="#2ec4c6" stroke-width="7" stroke-opacity=".25"/><path d="M440 300H740" stroke="#e9ecef" stroke-width="2"/>'
       '<rect x="560" y="330" width="230" height="160" fill="#57ab5a14" stroke="#57ab5a" stroke-width="1.5" stroke-dasharray="6 4"/>'
       '</svg>')
st = '<div class="status" style="right:190px"><span>X <b>58.50</b></span><span>Y <b>−7.50</b></span><span>mm</span></div>'
write(HERE, 'desktop-extras-02-box-select-hover-status', page(
    GRID, box, CURSOR.format(560, 330), *sk_shell('Bracket · Sketch 1 · <b>Select</b> · 2 selected · crossing box'), st,
    '<div class="note" style="left:820px;top:150px"><b>1</b>Drag on empty canvas: left-to-right selects what is fully inside (solid box), right-to-left selects what it touches (dashed green, shown).</div>',
    '<div class="note" style="left:820px;top:260px"><b>2</b>Shift+click adds, Ctrl+click toggles, Ctrl+A selects all. Hover lights the line under the mouse (top edge).</div>',
    '<div class="note" style="left:590px;top:570px"><b>3</b>Cursor position in project units, at the right of the bottom bar.</div>'))
menu = ('<div class="cmenu" style="left:610px;top:380px;width:220px"><div class="hov">Move<span>G</span></div><div>Duplicate<span>Ctrl+D</span></div>'
        '<div>Copy<span>Ctrl+C</span></div><div>Paste<span>Ctrl+V</span></div><hr><div>Construct<span>K</span></div><div>Hide<span>H</span></div>'
        '<hr><div>Delete<span>Del</span></div></div>')
sel = ('<svg style="position:absolute;inset:0" width="1280" height="720">'
       '<path d="M440 460H740V300H440Z" fill="none" stroke="#e9ecef" stroke-width="2"/>'
       '<circle cx="590" cy="380" r="40" fill="#2ec4c612" stroke="#2ec4c6" stroke-width="2.6"/><path d="M740 460V300" stroke="#2ec4c6" stroke-width="2.6"/></svg>')
write(HERE, 'desktop-extras-03-selection-context-menu', page(
    GRID, sel, menu, *sk_shell('Bracket · Sketch 1 · <b>Select</b> · 2 selected'), st.replace('58.50', '42.00').replace('−7.50', '−20.00'),
    '<div class="note" style="left:860px;top:150px"><b>4</b>Right-click a selection: Move, Duplicate, Copy, Paste, Construct, Hide, Delete with their keys. Empty canvas keeps today\'s menu plus Paste, Grid and Snap.</div>'))
