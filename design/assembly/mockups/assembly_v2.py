# Assembly container on the desktop (1280 x 720):
# nested components + drag-to-reparent + row menu, New component card + disabled Assembly reason, and active component scoping.
# Design only (DF6). Reuses design/mockup-kit (desktop_kit.py + sketch_tools_kit.py).
# Usage: python assembly_v2.py, then python ../../mockup-kit/render_v2.py --size 1280x720 --scale 1 asm-0*.html
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'mockup-kit'))
from desktop_kit import *  # noqa: F401,F403
from sketch_tools_kit import EXTRA_CSS, note, row, srow  # noqa: E402

TQ = '#2ec4c6'
OFF_PART = ('Shell', 'Pattern')

CSS_ASM = EXTRA_CSS + '''
.mlabel{font-size:9.5px;letter-spacing:.6px;text-transform:uppercase;color:var(--dim);font-weight:700;margin:2px 0 2px 4px;align-self:flex-start}
.mdd{width:62px;height:30px;border-radius:9px;background:var(--bg);border:1px solid var(--line);display:flex;align-items:center;justify-content:space-between;padding:0 6px 0 8px;box-sizing:border-box;font-size:11.5px;font-weight:700;color:var(--txt);margin-bottom:4px}
.mdd i{border:4px solid transparent;border-top-color:var(--dim);margin-top:4px}
.bpanel{position:absolute;right:84px;top:54px;width:300px;display:flex;flex-direction:column;background:#262a2ed9;backdrop-filter:blur(8px);border:1px solid var(--line);border-radius:16px;box-shadow:0 8px 24px #0008;color:var(--txt);font-size:12px}
.bph{display:flex;align-items:center;justify-content:space-between;padding:8px 12px 0;font-size:13px;font-weight:700}
.bpt{display:flex;gap:5px;padding:6px 8px 0}
.bpt span{flex:1;text-align:center;font-size:11px;line-height:13px;padding:3px 2px;color:var(--txt);background:#1b1e2188;border:1px solid var(--line);border-radius:7px}
.bpt span.on{border-color:var(--tq);color:var(--tq);background:#2ec4c618;font-weight:600}
.bps{margin:6px 8px 0;height:24px;border:1px solid var(--line);border-radius:6px;background:#141619;color:var(--dim);font-size:11.5px;line-height:24px;padding:0 8px}
.bpl{padding:6px 6px 8px}
.brow{display:flex;align-items:center;gap:2px;min-height:25px;border-radius:6px;padding-right:4px}
.brow .bg{width:12px;color:#5d656c;font-size:10px;letter-spacing:-2px}
.brow .bi{width:22px;height:22px;display:flex;align-items:center;justify-content:center;color:var(--dim)}
.brow .bi.on{color:var(--txt)}
.brow .bi.tq{color:var(--tq)}
.brow .bi svg{width:13px;height:13px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.brow .bn{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px}
.brow.sel{background:#1fd1c124}
.brow.drag{background:#2ec4c618;border:1px dashed var(--tq)}
.brow .tag{flex:none;font-size:9.5px;line-height:14px;padding:0 5px;margin-right:3px;border:1px solid #8b939b80;border-radius:6px;color:#8b939b;white-space:nowrap}
.brow .tag.act{color:#0d1f20;background:var(--tq);border-color:var(--tq);font-weight:700}
.slide{position:absolute;left:84px;top:62px;width:280px;background:#262a2ed9;backdrop-filter:blur(8px);border:1px solid var(--line);border-radius:16px;padding:12px 14px;box-shadow:0 8px 24px #0009;color:var(--txt);font-size:12px}
.ctx{display:flex;justify-content:space-between;align-items:center;font-size:11.5px;color:var(--dim);margin-bottom:8px;padding-bottom:6px;border-bottom:1px solid var(--line)}
.ctx b{color:var(--txt);font-weight:700;font-size:12.5px}
.fpanel{position:absolute;left:84px;top:62px;width:236px;background:#262a2ed9;backdrop-filter:blur(8px);border:1px solid var(--line);border-radius:16px;padding:10px;box-shadow:0 8px 24px #0009;color:var(--txt);font-size:12px}
.frow{display:flex;align-items:center;justify-content:space-between;padding:6px 8px;border-radius:8px;margin-top:4px;background:#1b1e2177}
.frow.sel{background:#1fd1c124;outline:1px solid #2ec4c688}
.cmenu hr{border:none;border-top:1px solid var(--line);margin:4px 2px}
.cmenu .dis{color:#6f7780}
.dtip{position:absolute;background:#0f1113;border:1px solid var(--line);border-radius:8px;padding:5px 9px;font-size:11.5px;color:var(--txt);box-shadow:0 4px 12px #000a;white-space:nowrap}
'''

UNLOCK = '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.5-2"/></svg>'
EYE_B = '<svg viewBox="0 0 24 24"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12"/><circle cx="12" cy="12" r="2.5"/></svg>'
COMP_IC = '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="12" cy="12" r="3"/></svg>'
ASM_IC = '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="13" width="8" height="8" rx="1.5"/><path d="M11 7h6v6"/></svg>'
MENU_IC = '<svg viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16"/></svg>'


def rail(on=''):
    r = left_rail('part', on=on, off=OFF_PART)
    a = r.index('<div class="mode">')
    b = r.index('</div></div>', a) + len('</div></div>')
    return r[:a] + '<div class="mlabel">Mode</div><div class="mdd">Part<i></i></div>' + r[b:]


def pg(*parts, bg=LIT_BG):
    return page(*parts, bg=bg).replace('</style>', CSS_ASM + '</style>', 1)


def anote(x, y, n, text, w=None):
    return note(x, y, n, text.replace('<b>', '<strong style="font-weight:700">').replace('</b>', '</strong>'), w)


def brow(name, depth, tag='', tag_cls='', sel=False, drag=False, ic=''):
    t = f'<span class="tag{" " + tag_cls if tag_cls else ""}">{tag}</span>' if tag else ''
    cls = (' sel' if sel else '') + (' drag' if drag else '')
    icon = f'<span class="bi{" tq" if tag_cls == "act" else ""}">{ic}</span>' if ic else ''
    return (f'<div class="brow{cls}" style="padding-left:{4 + 13 * depth}px"><span class="bg">⋮⋮</span>'
            f'<span class="bi on">{EYE_B}</span><span class="bi">{UNLOCK}</span>{icon}'
            f'<span class="bn">{name}</span>{t}<span class="bi">{MENU_IC}</span></div>')


def bpanel(rows, add_on=False, show_joint_dis=False):
    j = '<span style="opacity:.45">Joints</span>' if show_joint_dis else '<span>Show all</span>'
    return ('<div class="bpanel"><div class="bph"><span>Outliner</span><span style="color:var(--dim);font-size:11px;font-weight:500">✕</span></div>'
            f'<div class="bpt"><span>Add folder</span><span class="{"on" if add_on else ""}">Add component</span>{j}</div>'
            f'<div class="bps">Search</div><div class="bpl">{"".join(rows)}</div></div>')


def common(on_left='', show_str=True):
    sl = SLIDERS if show_str else SLIDERS.replace('<div class="slider r">', '<div class="slider r" style="display:none">')
    return (
        rail(on_left),
        right_rail('part', on='Select', off=('Rotate', 'Scale')),
        sl,
        cube_block(OBLIQUE, 'Persp'),
        TRIAD,
        tabs(),
    )


# ======================================================================================================================
# asm-01: Outliner tree with nested components, drag-to-reparent, and row menu
# ======================================================================================================================
rows1 = [
    brow('Assembly 1', 0, ic=ASM_IC),
    brow('Component 1', 1, tag='Active', tag_cls='act', ic=COMP_IC),
    brow('Extrude 1', 2),
    brow('Mount Plate (sub)', 2, ic=COMP_IC),
    brow('Sketch 2', 3, tag='moving →', drag=True),
    brow('Extrude 2', 3),
    brow('Component 2', 1, ic=COMP_IC),
    brow('Fastener', 2),
]
menu1 = (
    '<div class="cmenu" style="right:396px;top:172px;width:196px">'
    '<div>Activate</div>'
    '<div class="hov">New component</div>'
    '<div>Rename</div>'
    '<div>Move to… ›</div><hr>'
    '<div>Duplicate</div>'
    '<div class="dis">Add joint · needs Motion</div><hr>'
    '<div style="color:#f38b86">Delete</div>'
    '</div>'
)
f1 = pg(
    part_svg('lit', OBLIQUE, 4.0, (530, 415), solids=BRACKET),
    bpanel(rows1),
    menu1,
    CURSOR.format(790, 212),
    pill('Bracket · <b>Component 1</b> · Part · Select'),
    *common(show_str=False),
    anote(102, 108, 1, 'Assembly is an organizing container only: <b>Assembly › Component › Body / Sketch / Plane / Folder</b>. Components can nest (AS1, AS2).', 275),
    anote(450, 520, 2, 'Drag any row by <b>⋮⋮</b> (or use <b>Move to…</b>) to reparent across components. Joint tools stay disabled with reason until Motion lands (AS4).', 320),
)
write(HERE, 'asm-01-outliner-tree', f1)


# ======================================================================================================================
# asm-02: New component card + disabled Assembly mode / joint reason
# ======================================================================================================================
card2 = (
    '<div class="slide">'
    '<div class="ctx"><b>New component</b><span>Mount Plate</span></div>'
    + row('Name', 'Mount Plate', True)
    + '<div class="row">Parent<div class="field">Assembly 1 ▾</div></div>'
    + srow('Activate now', ['Off', 'On'], 'On')
    + '<div style="margin-top:8px;font-size:11px;color:var(--dim);background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:6px 8px">New sketches, planes, and features will land in <b>Mount Plate</b>.</div>'
    + '<div class="dbtns"><div class="no">✗ Cancel</div><div class="ok">✓ Create</div></div>'
    '</div>'
)
rows2 = [
    brow('Assembly 1', 0, ic=ASM_IC),
    brow('Component 1', 1, tag='Active', tag_cls='act', ic=COMP_IC),
    brow('Extrude 1', 2),
    brow('Component 2', 1, ic=COMP_IC),
]
f2 = pg(
    part_svg('lit', OBLIQUE, 4.0, (560, 420), solids=BRACKET),
    card2,
    bpanel(rows2, add_on=True, show_joint_dis=True),
    '<div class="dtip" style="right:88px;top:116px">Assembly joints &amp; mates: coming later with Motion</div>',
    CURSOR.format(1142, 98),
    pill('Bracket · <b>Component 1</b> · New component'),
    *common(show_str=False),
    anote(122, 345, 1, '<b>Add component</b> (or row menu <b>New component</b>) creates a nested or top-level container in one undo step and optionally activates it (AS2).', 270),
    anote(430, 560, 2, 'Any Assembly/Joint entry stays disabled with the explicit reason until Motion lands (AS1, AS4).', 300),
)
write(HERE, 'asm-02-new-component-card', f2)


# ======================================================================================================================
# asm-03: Active component (activeComponentId): Outliner badge, status pill, and scoped Features timeline
# ======================================================================================================================
SECOND = [box(56, -16, 0, 96, 16, 30)]
rows3 = [
    brow('Assembly 1', 0, ic=ASM_IC),
    brow('Component 1', 1, ic=COMP_IC),
    brow('Extrude 1', 2),
    brow('Mount Plate', 1, tag='Active', tag_cls='act', sel=True, ic=COMP_IC),
    brow('Sketch 3', 2),
    brow('Extrude 2', 2),
]
feat3 = (
    '<div class="fpanel">'
    '<div class="ph">Features<span>Mount Plate</span></div>'
    '<div style="font-size:10.5px;color:var(--dim);margin-bottom:4px">Timeline scoped to active component</div>'
    '<div class="frow"><span>▤ Sketch 3</span><span style="color:var(--dim);font-size:11px">ok</span></div>'
    '<div class="frow sel"><span>▣ Extrude 2</span><span style="color:var(--tq);font-size:11px">ok</span></div>'
    '</div>'
)
f3 = pg(
    part_svg('lit', OBLIQUE, 3.8, (555, 425), solids=BRACKET + SECOND),
    feat3,
    bpanel(rows3),
    pill('Bracket · <b>Mount Plate</b> · Part · Select'),
    *common(on_left='Features', show_str=False),
    anote(102, 235, 1, '<b>Features</b> displays only the active component’s timeline (<code>Mount Plate</code> here), keeping each part’s feature list focused (AS3).', 260),
    anote(440, 560, 2, '<code>activeComponentId</code> is stored on the document; switching it updates the status pill, Outliner <b>Active</b> badge, and where new sketches land (AS3).', 350),
)
write(HERE, 'asm-03-active-component', f3)
