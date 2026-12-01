# DE-21 common desktop CAD extras (desktop 1280 x 720): shortcut help overlay, box / multi-select with hover highlight and
# cursor coordinates, and the right-click menu on a selection. Usage: python desktop_extras_v2.py, then render (1280x720, scale 1).
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'mockup-kit'))
from desktop_kit import *  # noqa: F401,F403

GRID = (f'<svg style="position:absolute;inset:0" width="{W}" height="{H}"><defs><pattern id="g" width="20" height="20" patternUnits="userSpaceOnUse">'
        '<path d="M20 0H0V20" fill="none" stroke="#2c3136"/></pattern><pattern id="G" width="100" height="100" patternUnits="userSpaceOnUse">'
        f'<path d="M100 0H0V100" fill="none" stroke="#353b41"/></pattern></defs><rect width="{W}" height="{H}" fill="url(#g)"/>'
        f'<rect width="{W}" height="{H}" fill="url(#G)"/><path d="M0 460H{W}" stroke="#e5534b55" stroke-width="1.5"/>'
        f'<path d="M440 0V{H}" stroke="#57ab5a55" stroke-width="1.5"/></svg>')
sk_shell = lambda txt, on='Select': [pill(txt), left_rail('sketch'), right_rail('sketch', on=on), SLIDERS, cube_block(TOP, 'Ortho'),
                                     tabs(active='Sketch 1', extra=('Sketch 1',))]
K = lambda *ks: ' '.join(f'<span class="kbd">{k}</span>' for k in ks)
NEW = '<span style="color:#ffd166;font-size:10px;margin-left:4px">new</span>'


def col(title, rows):
    r = ''.join(f'<div class="row" style="margin:5px 0"><span style="color:var(--txt)">{a}{NEW if n else ""}</span><span>{b}</span></div>' for a, b, n in rows)
    return f'<div style="flex:1;min-width:0"><div style="font-size:10px;color:var(--dim);font-weight:700;letter-spacing:.6px;margin:2px 0 4px">{title}</div>{r}</div>'


help_ = ('<div style="position:absolute;inset:0;background:#0009"></div><div class="panel" style="left:190px;top:70px;width:900px">'
         '<div class="ph">Keyboard shortcuts<span>? or F1 opens · Esc closes</span></div><div style="display:flex;gap:26px">'
         + col('GENERAL', [('Leave tool / cancel', K('Esc'), 0), ('Undo', K('Ctrl', 'Z'), 0), ('Redo', K('Ctrl', 'Y'), 0), ('Delete selection', K('Del'), 0),
                           ('Duplicate', K('Ctrl', 'D'), 1), ('Copy', K('Ctrl', 'C'), 1), ('Paste', K('Ctrl', 'V'), 1), ('Select all', K('Ctrl', 'A'), 1),
                           ('Command search', K('Ctrl', 'K'), 1), ('Export .3da', K('Ctrl', 'S'), 0), ('Import SVG…', K('Ctrl', 'I'), 1)])
         + col('TOOLS', [('Line · Rectangle', K('L') + ' ' + K('R'), 0), ('Circle · Arc', K('C') + ' ' + K('A'), 0), ('Node · Dimension', K('N') + ' ' + K('D'), 0),
                         ('Extrude', K('E'), 0), ('Move', K('G'), 1), ('Construct', K('K'), 1), ('Measure', K('M'), 1)])
         + col('VIEW', [('Ortho / Persp', K('P'), 0), ('Zoom in / out', K('=') + ' ' + K('-'), 0), ('Fit all', K('F') + ' ' + K('Home'), 0),
                        ('Grid on / off', K('Shift', 'G'), 1), ('Snap on / off', K('Shift', 'S'), 1)])
         + col('WHILE MOVING', [('Exact value', 'type a number', 1), ('Next field', K('Tab'), 0), ('Free (no snap)', K('Ctrl') + ' hold', 1),
                                ('Fine snap', K('Shift') + ' hold', 1), ('Apply / Cancel', K('Enter') + ' ' + K('Esc'), 0)])
         + '</div></div>')
write(HERE, 'desktop-extras-01-shortcut-help', page(GRID, *sk_shell('Bracket · Sketch 1 · <b>Select</b>'), help_))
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
