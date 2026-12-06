# Part-mode screens on the desktop (1280 x 720):
# empty Part state, selected body with context actions, and multi-body selection summary.
# Design only (DF5). Reuses design/mockup-kit (desktop_kit.py + sketch_tools_kit.py).
# Usage: python part_mode_v2.py, then python ../../mockup-kit/render_v2.py --size 1280x720 --scale 1 part-0*.html
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'mockup-kit'))
from desktop_kit import *  # noqa: F401,F403
from sketch_tools_kit import EXTRA_CSS, note  # noqa: E402

TQ = '#2ec4c6'

CSS_PM = EXTRA_CSS + '''
.mlabel{font-size:9.5px;letter-spacing:.6px;text-transform:uppercase;color:var(--dim);font-weight:700;margin:2px 0 2px 4px;align-self:flex-start}
.mdd{width:62px;height:30px;border-radius:9px;background:var(--bg);border:1px solid var(--line);display:flex;align-items:center;justify-content:space-between;padding:0 6px 0 8px;box-sizing:border-box;font-size:11.5px;font-weight:700;color:var(--txt);margin-bottom:4px}
.mdd i{border:4px solid transparent;border-top-color:var(--dim);margin-top:4px}
.selbar{position:absolute;left:340px;top:62px;padding:7px 10px;background:#262a2ed9;backdrop-filter:blur(8px);border:1px solid var(--line);border-radius:14px;display:flex;gap:10px;align-items:center;box-shadow:0 8px 24px #0008}
.kbd{min-width:16px;height:16px;padding:0 4px;font-size:9.5px;margin-left:3px}
.emptycard{position:absolute;left:430px;top:255px;width:420px;background:#262a2ed9;backdrop-filter:blur(8px);border:1px solid var(--line);border-radius:16px;padding:16px 18px;box-shadow:0 8px 24px #0009;text-align:center}
.emptycard .t{font-size:14px;font-weight:700;color:var(--txt);margin-bottom:6px}
.emptycard .b{font-size:12px;color:var(--dim);line-height:1.5;margin-bottom:12px}
.abtn{display:inline-flex;align-items:center;justify-content:center;padding:7px 13px;border-radius:9px;font-size:12px;font-weight:600;border:1px solid var(--line);background:var(--panel2);color:var(--txt)}
.abtn.pri{background:var(--tq);border-color:var(--tq);color:#0d1f20}
.dtip{position:absolute;background:#0f1113;border:1px solid var(--line);border-radius:8px;padding:5px 9px;font-size:11.5px;color:var(--txt);box-shadow:0 4px 12px #000a;white-space:nowrap}
.cmenu div span.k{float:right;color:var(--dim);font-size:11px;margin-left:18px}
.cmenu hr{border:none;border-top:1px solid var(--line);margin:4px 2px}
.chipx{position:absolute;font-size:11.5px;padding:5px 10px;border-radius:8px;background:#0f1113eb;border:1px solid var(--tq);color:var(--txt);white-space:nowrap;box-shadow:0 4px 12px #0009}
'''


def rail(off):
    r = left_rail('part', on='', off=off)
    a = r.index('<div class="mode">')
    b = r.index('</div></div>', a) + len('</div></div>')
    return r[:a] + '<div class="mlabel">Mode</div><div class="mdd">Part<i></i></div>' + r[b:]


def pg(*parts, bg=LIT_BG):
    return page(*parts, bg=bg).replace('</style>', CSS_PM + '</style>', 1)


def pnote(x, y, n, text, w=None):
    return note(x, y, n, text.replace('<b>', '<strong style="font-weight:700">').replace('</b>', '</strong>'), w)


def sel_bar(active='Body'):
    b = lambda t, k='': f'<div class="{"sel" if t == active else ""}">{t}{f"<span class=kbd>{k}</span>" if k else ""}</div>'
    return (
        '<div class="selbar">'
        '<span style="color:var(--dim);font-size:11px">Select</span>'
        f'<div class="seg">{b("Auto")}{b("Body")}{b("Vertex", 1)}{b("Edge", 2)}{b("Face", 3)}</div>'
        '<div class="seg"><div>X-ray</div></div>'
        '</div>'
    )


def common(off_left, off_right=('Rotate', 'Scale'), on_right='Select'):
    return (
        rail(off_left),
        right_rail('part', on=on_right, off=off_right),
        SLIDERS,
        cube_block(OBLIQUE, 'Persp'),
        TRIAD,
        tabs(),
    )


# ======================================================================================================================
# part-01: Empty state (no bodies yet: hint card + left-rail tools dimmed with disabled reasons)
# ======================================================================================================================
OFF_EMPTY = ('Extrude', 'Revolve', 'Fillet', 'Chamfer', 'Hole', 'Shell', 'Boolean', 'Pattern')
card1 = (
    '<div class="emptycard">'
    '<div class="t">No bodies in Part 1 yet</div>'
    '<div class="b">Switch to <b>Sketch</b> to draw a profile and extrude, turn on a ghost sketch in the Outliner, or import a STEP, STL, or 3MF file.</div>'
    '<div style="display:flex;gap:10px;justify-content:center">'
    '<span class="abtn pri">Switch to Sketch (Alt+1)</span>'
    '<span class="abtn">Open / Import…</span>'
    '</div></div>'
)
f1 = pg(
    f'<svg style="position:absolute;left:0;top:0" width="{W}" height="{H}">{grid_svg("lit", OBLIQUE, 4.2, (640, 420))}</svg>',
    sel_bar(),
    card1,
    pill('Bracket · <b>Part</b> · Select · no bodies yet'),
    *common(OFF_EMPTY, off_right=('Move', 'Rotate', 'Scale')),
    '<div class="dtip" style="left:114px;top:382px">Boolean: needs two solid bodies <span class="kbd">B</span></div>',
    CURSOR.format(52, 396),
    pnote(112, 118, 1, 'With no bodies or sketch profiles yet, body-dependent Part tools stay dimmed and tooltips state why (PM1).', 270),
    pnote(865, 118, 2, 'The empty-state card is non-blocking: clicking <b>Switch to Sketch</b> or <b>Open / Import…</b> gets started right away.', 270),
)
write(HERE, 'part-01-empty-state', f1)


# ======================================================================================================================
# part-02: Selected body with right-click context actions (Move, Duplicate, Copy, Paste, Construct, Hide, Delete)
# ======================================================================================================================
OFF_SINGLE = ('Shell', 'Boolean', 'Pattern')
ctx2 = (
    '<div class="cmenu" style="left:755px;top:255px;width:232px">'
    '<div>Select other…</div><hr>'
    '<div class="hov">Move<span class="k">G</span></div>'
    '<div>Duplicate<span class="k">Ctrl+D</span></div>'
    '<div>Copy<span class="k">Ctrl+C</span></div>'
    '<div>Paste<span class="k">Ctrl+V</span></div><hr>'
    '<div class="dis">Construct · sketch only<span class="k">K</span></div>'
    '<div>Hide<span class="k">H</span></div><hr>'
    '<div style="color:#f38b86">Delete<span class="k">Del</span></div>'
    '</div>'
)
f2 = pg(
    part_svg('lit', OBLIQUE, 4.0, (610, 435), solids=BRACKET, sel=True),
    sel_bar('Body'),
    '<div class="chipx" style="left:340px;top:114px">Selected: <b>Extrude 1</b> · solid body · 87,500 mm³</div>',
    ctx2,
    CURSOR.format(772, 294),
    pill('Bracket · <b>Part</b> · Select · 1 body selected'),
    *common(OFF_SINGLE),
    pnote(175, 555, 1, '<b>Body</b> is the default Select bar level (PM2). Clicking a solid highlights it turquoise and enables Fillet, Chamfer, Hole, and Move.', 310),
    pnote(890, 118, 2, 'Right-click on a selected body shows Move, Duplicate, Copy, Paste, Construct (dimmed for solids), Hide, and Delete.', 275),
)
write(HERE, 'part-02-selected-body-actions', f2)


# ======================================================================================================================
# part-03: Multi-body selection summary (2 bodies via Shift+click; Boolean & Move enabled)
# ======================================================================================================================
OFF_MULTI = ('Shell', 'Pattern')
SECOND_BLOCK = [box(58, -18, 0, 96, 18, 34)]
f3 = pg(
    part_svg('lit', OBLIQUE, 3.8, (595, 435), solids=BRACKET + SECOND_BLOCK, sel=True),
    sel_bar('Body'),
    '<div class="chipx" style="left:340px;top:114px"><b>2 bodies selected</b> · Extrude 1, Extrude 2 · combined 134,024 mm³</div>',
    pill('Bracket · <b>Part</b> · Select · 2 bodies selected · Boolean (B) and Move (G) ready'),
    *common(OFF_MULTI),
    pnote(175, 555, 1, '<b>Shift+click</b> (or <b>Multi</b> on touch), <b>Ctrl+click</b>, or box select picks multiple bodies; <b>Ctrl+A</b> selects all bodies (PM3).', 300),
    pnote(855, 165, 2, 'With 2+ solid bodies selected, <b>Boolean (B)</b> enables on the left rail alongside <b>Move (G)</b> and single-body tools (PM4).', 295),
)
write(HERE, 'part-03-multi-body-selection', f3)
