# Command search on the desktop (1280 x 720):
# Recent commands + live filter (cmd-01) and disabled commands with reasons (cmd-02).
# Design only (DF4). Reuses design/mockup-kit (desktop_kit.py + sketch_tools_kit.py).
# Usage: python command_search_v2.py, then python ../../mockup-kit/render_v2.py --size 1280x720 --scale 1 cmd-0*.html
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'mockup-kit'))
from desktop_kit import *  # noqa: F401,F403
from sketch_tools_kit import EXTRA_CSS, note  # noqa: E402

OFF_PART = ('Shell', 'Pattern')

CSS_CMD = EXTRA_CSS + '''
.mlabel{font-size:9.5px;letter-spacing:.6px;text-transform:uppercase;color:var(--dim);font-weight:700;margin:2px 0 2px 4px;align-self:flex-start}
.mdd{width:62px;height:30px;border-radius:9px;background:var(--bg);border:1px solid var(--line);display:flex;align-items:center;justify-content:space-between;padding:0 6px 0 8px;box-sizing:border-box;font-size:11.5px;font-weight:700;color:var(--txt);margin-bottom:4px}
.mdd i{border:4px solid transparent;border-top-color:var(--dim);margin-top:4px}
.pal{position:absolute;left:380px;top:64px;width:520px;background:#262a2ef0;backdrop-filter:blur(8px);border:1px solid var(--line);border-radius:16px;padding:10px 12px;box-shadow:0 12px 32px #000b;color:var(--txt);font-size:12.5px}
.pal .inp{background:#141619;border:1.5px solid var(--tq);border-radius:10px;padding:8px 12px;font-size:13.5px;color:var(--txt);display:flex;align-items:center;justify-content:space-between}
.pal .hd{font-size:10px;font-weight:700;letter-spacing:.07em;color:var(--dim);padding:8px 6px 3px}
.pal .crow{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:6px 9px;border-radius:8px}
.pal .crow.on{background:var(--panel2);box-shadow:inset 3px 0 0 var(--tq)}
.pal .crow.dis{opacity:.55}
.pal .crow .rsn{font-size:11px;color:#ffd166;margin-left:8px}
.pal .crow.dis .rsn{color:#8b939b}
.pal .foot{border-top:1px solid var(--line);margin-top:6px;padding:6px 6px 2px;font-size:11px;color:var(--dim);display:flex;justify-content:space-between}
.kbd{min-width:18px;height:18px;padding:0 5px;font-size:10.5px}
'''


def rail():
    r = left_rail('part', on='', off=OFF_PART)
    a = r.index('<div class="mode">')
    b = r.index('</div></div>', a) + len('</div></div>')
    return r[:a] + '<div class="mlabel">Mode</div><div class="mdd">Part<i></i></div>' + r[b:]


def pg(*parts, bg=LIT_BG):
    return page(*parts, bg=bg).replace('</style>', CSS_CMD + '</style>', 1)


def cnote(x, y, n, text, w=None):
    return note(x, y, n, text.replace('<b>', '<strong style="font-weight:700">').replace('</b>', '</strong>'), w)


def crow(label, kbd='', reason='', on=False, dis=False):
    cls = 'crow' + (' on' if on else '') + (' dis' if dis else '')
    k = f'<span class="kbd">{kbd}</span>' if kbd else ''
    r = f'<span class="rsn">{reason}</span>' if reason else ''
    return f'<div class="{cls}"><span>{label}{r}</span>{k}</div>'


def common():
    return (
        rail(),
        right_rail('part', on='Select', off=('Rotate', 'Scale')),
        SLIDERS,
        cube_block(OBLIQUE, 'Persp'),
        TRIAD,
        tabs(),
    )


# ======================================================================================================================
# cmd-01: Command search with RECENT commands and filtered MATCHES
# ======================================================================================================================
pal1 = (
    '<div class="pal">'
    '<div class="inp"><span>ex<span style="color:var(--tq)">|</span></span><span style="font-size:11px;color:var(--dim)">Ctrl+K or /</span></div>'
    '<div class="hd">RECENT</div>'
    + crow('Extrude', 'E', on=True)
    + crow('Export .3da', 'Ctrl+S')
    + '<div class="hd">COMMANDS</div>'
    + crow('Export for machine…')
    + crow('Export sketch as SVG…', 'Ctrl+Shift+E')
    + crow('Export STL')
    + crow('Export 3MF')
    + crow('Export STEP')
    + '<div class="foot"><span>↑ ↓ move · Enter runs · Esc closes</span><span>7 matches</span></div>'
    '</div>'
)
f1 = pg(
    part_svg('lit', OBLIQUE, 4.0, (660, 440), solids=BRACKET),
    pal1,
    pill('Bracket · <b>Part 1</b> · Command search'),
    *common(),
    cnote(96, 108, 1, 'Opens from <b>/</b>, <b>Ctrl+K</b>, or <b>Settings › Command search</b>. Supersedes feature-audit-02.', 265),
    cnote(920, 108, 2, 'Pins up to 3 recently executed commands under <b>RECENT</b> (session-only in memory, never saved in .3da; SC3).', 265),
)
write(HERE, 'cmd-01-search', f1)


# ======================================================================================================================
# cmd-02: Command search showing disabled commands with their reason (never silently hidden or runnable)
# ======================================================================================================================
pal2 = (
    '<div class="pal">'
    '<div class="inp"><span>o<span style="color:var(--tq)">|</span></span><span style="font-size:11px;color:var(--dim)">1 enabled · 4 unavailable</span></div>'
    '<div class="hd">COMMANDS</div>'
    + crow('Move', 'G', on=True)
    + crow('Boolean (Part mode)', 'B', reason='Needs 2 solid bodies', dis=True)
    + crow('Split body', 'X', reason='Select a body in Part mode', dis=True)
    + crow('Hole', '', reason='Select a planar face in Part mode', dis=True)
    + crow('Mesh mode', 'Alt+3', reason='Coming soon', dis=True)
    + '<div class="foot"><span>Disabled items cannot run · Enter runs highlighted enabled row</span><span>SC4</span></div>'
    '</div>'
)
f2 = pg(
    part_svg('lit', OBLIQUE, 4.0, (660, 440), solids=BRACKET),
    pal2,
    pill('Bracket · <b>Part 1</b> · Command search · 1 body, nothing selected'),
    *common(),
    cnote(96, 108, 1, 'Context-disabled and coming-soon commands stay visible with their shortcut badge and muted reason (SC4).', 265),
    cnote(920, 108, 2, 'Pressing Enter or clicking a disabled row keeps the palette open; unmatched queries show “No matching commands” (SC5).', 265),
)
write(HERE, 'cmd-02-search-results-disabled', f2)
