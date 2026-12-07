# Keyboard shortcuts overlay on the desktop (1280 x 720):
# Refreshed §14 map + 2026-12-06 resolved keys (S, T, Alt+M, Shift+P, B, X, Shift+F, Shift+C).
# Design only (DF4). Reuses design/mockup-kit (desktop_kit.py + sketch_tools_kit.py).
# Usage: python shortcuts_v2.py, then python ../../mockup-kit/render_v2.py --size 1280x720 --scale 1 short-01-help.html
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'mockup-kit'))
from desktop_kit import *  # noqa: F401,F403
from sketch_tools_kit import EXTRA_CSS, GRID, note  # noqa: E402

OFF_PART = ('Shell', 'Pattern')

CSS_SH = EXTRA_CSS + '''
.mlabel{font-size:9.5px;letter-spacing:.6px;text-transform:uppercase;color:var(--dim);font-weight:700;margin:2px 0 2px 4px;align-self:flex-start}
.mdd{width:62px;height:30px;border-radius:9px;background:var(--bg);border:1px solid var(--line);display:flex;align-items:center;justify-content:space-between;padding:0 6px 0 8px;box-sizing:border-box;font-size:11.5px;font-weight:700;color:var(--txt);margin-bottom:4px}
.mdd i{border:4px solid transparent;border-top-color:var(--dim);margin-top:4px}
.smodal{position:absolute;left:130px;top:64px;width:1020px;background:#262a2ef0;backdrop-filter:blur(8px);border:1px solid var(--line);border-radius:16px;padding:14px 18px;box-shadow:0 12px 32px #000b;color:var(--txt)}
.scols{display:grid;grid-template-columns:repeat(4,1fr);gap:20px;margin-top:8px}
.shd{font-size:10px;font-weight:700;letter-spacing:.07em;color:var(--tq);text-transform:uppercase;margin:0 0 6px;padding-bottom:4px;border-bottom:1px solid var(--line)}
.srow{display:flex;align-items:center;justify-content:space-between;gap:6px;padding:3px 0;font-size:11.5px}
.srow .lbl2{color:var(--txt);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.srow .soon{font-size:9.5px;color:#ffd166;margin-left:4px}
.ks{display:inline-flex;gap:3px;align-items:center;flex:none}
.kbd{min-width:17px;height:18px;padding:0 5px;font-size:10px}
'''


def rail():
    r = left_rail('part', on='', off=OFF_PART)
    a = r.index('<div class="mode">')
    b = r.index('</div></div>', a) + len('</div></div>')
    return r[:a] + '<div class="mlabel">Mode</div><div class="mdd">Part<i></i></div>' + r[b:]


def pg(*parts, bg=LIT_BG):
    return page(*parts, bg=bg).replace('</style>', CSS_SH + '</style>', 1)


def snote(x, y, n, text, w=None):
    return note(x, y, n, text.replace('<b>', '<strong style="font-weight:700">').replace('</b>', '</strong>'), w)


K = lambda *ks: '<span class="ks">' + ''.join(f'<span class="kbd">{k}</span>' for k in ks) + '</span>'


def col(title, items):
    rows = ''.join(
        f'<div class="srow"><span class="lbl2">{name}{"<span class=soon>planned</span>" if planned else ""}</span>{keys}</div>'
        for name, keys, planned in items
    )
    return f'<div><div class="shd">{title}</div>{rows}</div>'


help_modal = (
    '<div style="position:absolute;inset:0;background:#0008"></div>'
    '<div class="smodal">'
    '<div class="ph" style="font-size:13.5px;margin-bottom:2px">Keyboard shortcuts'
    '<span>? · Shift+/ · F1 opens · Esc closes · single non-remappable map (SC1)</span></div>'
    '<div class="scols">'
    + col('General &amp; Edit', [
        ('Leave / cancel', K('Esc'), False),
        ('Apply dialog', K('Enter'), False),
        ('Undo', K('Ctrl+Z'), False),
        ('Redo', K('Ctrl+Y'), False),
        ('Delete', K('Del'), False),
        ('Duplicate', K('Ctrl+D'), False),
        ('Copy / Paste', K('Ctrl+C', 'Ctrl+V'), False),
        ('Select all', K('Ctrl+A'), False),
        ('Command search', K('/', 'Ctrl+K'), False),
        ('Open / Import', K('Ctrl+O'), False),
        ('Export .3da', K('Ctrl+S'), False),
    ])
    + col('Sketch &amp; Project', [
        ('Line / Rect', K('L', 'R'), False),
        ('Circle / Arc', K('C', 'A'), False),
        ('Node / Dimension', K('N', 'D'), False),
        ('Construct toggle', K('K'), False),
        ('Measure', K('M'), False),
        ('Project / Copy', K('Shift+P'), False),
        ('Spline (Sketch)', K('S'), False),
        ('Trim (Sketch)', K('T'), False),
        ('Import SVG…', K('Ctrl+I'), False),
        ('Export SVG…', K('Ctrl+Shift+E'), False),
        ('Move', K('G'), False),
    ])
    + col('Part &amp; Mesh', [
        ('Extrude', K('E'), False),
        ('Boolean (Part)', K('B'), False),
        ('Split body (Part)', K('X'), False),
        ('Fillet (Part)', K('Shift+F'), False),
        ('Chamfer (Part)', K('Shift+C'), False),
        ('New sketch on face', K('S'), False),
        ('Add primitive (Mesh)', K('Shift+A'), True),
        ('Merge (Mesh)', K('Alt+M'), True),
        ('Mode: Sketch', K('Alt+1'), False),
        ('Mode: Part', K('Alt+2'), False),
        ('Mode: Mesh', K('Alt+3'), True),
    ])
    + col('View &amp; Select', [
        ('Ortho / Persp', K('P', 'Num 5'), False),
        ('Front / Back view', K('Num 1', 'Ctrl+Num 1'), False),
        ('Right / Left view', K('Num 3', 'Ctrl+Num 3'), False),
        ('Top / Bottom view', K('Num 7', 'Ctrl+Num 7'), False),
        ('Zoom in / out', K('=', '-'), False),
        ('Fit all', K('F', 'Home'), False),
        ('Grid / Snap toggle', K('Shift+G', 'Shift+S'), False),
        ('Vertex / Edge / Face', K('1', '2', '3'), False),
        ('Body / sub-element', K('Tab'), False),
        ('Free / Fine move', K('Ctrl', 'Shift'), False),
        ('Shortcut help', K('?', 'F1'), False),
    ])
    + '</div></div>'
)

f1 = pg(
    part_svg('lit', OBLIQUE, 4.0, (660, 410), solids=BRACKET),
    pill('Bracket · <b>Part 1</b> · Select'),
    left_rail_live('part', on=''),
    right_rail_live('part', on='Select'),
    SLIDERS,
    cube_block(OBLIQUE, 'Persp'),
    TRIAD,
    tabs(),
    help_modal,
    snote(130, 520, 1, 'Replaces desktop-extras-01 with the full §14 map and 2026-12-06 resolved keys: <b>S</b> (Spline in Sketch / sketch on face in Part), <b>T</b> (Trim), <b>Alt+M</b> (Mesh Merge), and <b>Shift+P</b> (Project).', 460),
    snote(650, 520, 2, 'Keys marked <b>planned</b> stay unbound at runtime until their tool ships (SC2). Key remapping is out of Phase 1, so short-02 is omitted (SC1).', 460),
)
write(HERE, 'short-01-help', f1)
