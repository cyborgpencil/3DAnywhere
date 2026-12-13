# Desktop 1280 x 720 & inner-screen 752 x 835 mockups for Feature hold/right-click popup + delete features.
# Generates timeline-02..05 HTML files; render with design/mockup-kit/render_v2.py.
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
MOCKUP_KIT = os.path.abspath(os.path.join(HERE, '..', '..', 'mockup-kit'))
SPB2_MOCKUPS = os.path.abspath(os.path.join(HERE, '..', '..', 'sketch-part-batch2', 'mockups'))
sys.path.insert(0, MOCKUP_KIT)
sys.path.insert(0, SPB2_MOCKUPS)

from desktop_kit import (  # noqa: E402
    BRACKET,
    LIT_BG,
    OBLIQUE,
    SLIDERS,
    TRIAD,
    cube_block,
    left_rail_live,
    part_svg,
    pill,
    right_rail_live,
    write,
)
from spb2_kit import SPB_CSS, inner_pg, pg, sel_bar  # noqa: E402

S, C = 4.2, (760, 388)

POPUP_CSS = '''
.fpanel{position:absolute;left:84px;top:58px;width:262px;background:#262a2ef2;border:1px solid var(--line);border-radius:16px;padding:10px;box-shadow:0 8px 24px #000a;display:flex;flex-direction:column;gap:6px}
.fhd{display:flex;align-items:center;justify-content:space-between;font-size:11.5px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--dim)}
.foutbtn{display:flex;align-items:center;justify-content:space-between;padding:7px 10px;border-radius:10px;background:var(--panel2);border:1px solid var(--line);font-size:12px;font-weight:600;color:var(--txt)}
.frow{display:flex;align-items:center;gap:6px;padding:5px 8px;border-radius:8px;font-size:12px;color:var(--txt)}
.frow.sel{background:#2ec4c622;border:1px solid #2ec4c677}
.fmore{margin-left:auto;width:24px;height:24px;border-radius:6px;border:1px solid var(--tq);background:#2ec4c61a;color:var(--tq);display:inline-flex;align-items:center;justify-content:center;font-weight:700;font-size:13px}
.fpopup{position:absolute;z-index:25;width:230px;background:#23272bf7;border:1px solid #485058;border-radius:12px;padding:6px;box-shadow:0 12px 32px #000c;color:var(--txt);font-size:12.5px}
.fpopup-hd{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:5px 8px 7px;border-bottom:1px solid var(--line);margin-bottom:4px}
.fpopup-title{font-weight:700;font-size:12.5px;color:var(--txt)}
.fpopup-kind{font-size:10px;font-weight:700;padding:2px 6px;border-radius:999px;background:#1b1e21;border:1px solid var(--line);color:var(--tq)}
.fpopup-item{height:30px;padding:0 9px;border-radius:7px;display:flex;align-items:center;justify-content:space-between;color:var(--txt);font-size:12px}
.fpopup-item.hov{background:#2ec4c622;color:var(--tq)}
.fpopup-item.danger{color:#f06a6a}
.fpopup-item.danger.hov{background:#e5534b28;color:#ff8080}
.fpopup hr{border:none;height:1px;background:var(--line);margin:4px 4px}
.btbar{position:absolute;left:8px;right:8px;bottom:6px;height:38px;background:var(--panel);border:1px solid var(--line);border-radius:14px;display:flex;align-items:center;justify-content:space-between;padding:0 8px;gap:8px}
.btleft{display:flex;align-items:center;gap:5px}
.btstep{width:26px;height:28px;border-radius:8px;background:var(--bg);border:1px solid var(--line);display:inline-flex;align-items:center;justify-content:center;font-size:11px;color:var(--dim)}
.bchip{height:28px;padding:0 9px;border-radius:8px;background:var(--panel2);border:1px solid var(--line);display:inline-flex;align-items:center;gap:5px;font-size:11.5px;font-weight:600;color:var(--txt)}
.bchip.sel{border-color:var(--tq);background:#2ec4c624;color:var(--tq)}
.bchip .dot{width:6px;height:6px;border-radius:3px;background:var(--tq)}
.cdlg{position:absolute;z-index:30;left:50%;top:50%;transform:translate(-50%,-50%);width:356px;background:#23272bf7;border:1px solid #485058;border-radius:14px;padding:14px 16px;box-shadow:0 16px 40px #000c;color:var(--txt)}
.cdlg h2{font-size:14px;font-weight:700;margin-bottom:6px}
.cdlg p{font-size:12px;line-height:1.45;color:var(--dim);margin-bottom:12px}
.cdlg p b{color:var(--txt)}
.cdlg-acts{display:flex;justify-content:flex-end;gap:8px}
.cbtn{min-height:32px;padding:0 14px;border-radius:8px;border:1px solid var(--line);background:var(--panel2);color:var(--txt);font-size:12px;font-weight:600;display:inline-flex;align-items:center;justify-content:center}
.cbtn.danger{background:#c93b3b;border-color:#e5534b;color:#fff}
.toast{position:absolute;z-index:25;top:102px;left:50%;transform:translateX(-50%);background:#1f252af2;border:1px solid var(--tq);color:var(--txt);padding:7px 14px;border-radius:12px;font-size:12px;font-weight:600;box-shadow:0 6px 20px #000a;display:flex;align-items:center;gap:8px}
.toast b{color:var(--tq)}
'''


def desktop_pg(*parts):
    return pg(*parts).replace('</style>', POPUP_CSS + '</style>', 1)


def bottom_bar_desktop(chips_html, right_status='1 body · <b>Part</b>'):
    ctx = '<div style="display:flex;align-items:center;gap:6px"><span class="bchip" style="border-color:var(--tq);color:var(--tq)">+ Hole on Face</span><span class="bchip">+</span><span style="font-size:11.5px;color:var(--dim)">' + right_status + '</span><span class="bchip">Files · Bracket</span></div>'
    return (
        '<div class="btbar">'
        '<div class="btleft">'
        '<span class="btstep">⏮</span><span class="btstep">◀</span>'
        f'{chips_html}'
        '<span style="width:3px;height:20px;border-radius:2px;background:var(--tq)"></span>'
        '<span class="btstep">▶</span>'
        '</div>'
        f'{ctx}'
        '</div>'
    )


def hole_solid_svg(has_hole=True):
    hole = (
        '<ellipse cx="758" cy="306" rx="18" ry="10" fill="#1b1e21" stroke="#2ec4c6" stroke-width="2"/>'
        if has_hole
        else ''
    )
    return part_svg('lit', s=S, c=C, solids=[BRACKET[0]]) + f'<svg style="position:absolute;inset:0;width:1280px;height:720px;pointer-events:none">{hole}</svg>'


def popup_html(style, title, kind, items, show_kbd=True):
    rows = []
    for item in items:
        if item == '---':
            rows.append('<hr/>')
            continue
        label, kbd, cls = item
        k_html = f'<span class="kbd">{kbd}</span>' if (show_kbd and kbd) else ''
        rows.append(f'<div class="fpopup-item {cls}"><span>{label}</span>{k_html}</div>')
    return (
        f'<div class="fpopup" style="{style}">'
        f'<div class="fpopup-hd"><span class="fpopup-title">{title}</span><span class="fpopup-kind">{kind}</span></div>'
        f'{"".join(rows)}'
        f'</div>'
    )


# 1. Desktop: Features panel right-click / "..." popup on Hole 1
fpanel_2 = (
    '<div class="fpanel">'
    '<div class="fhd"><span>Features</span><span>×</span></div>'
    '<div class="foutbtn"><span>Outliner</span><span style="font-size:11px;color:var(--dim)">Tree</span></div>'
    '<div style="font-size:10.5px;letter-spacing:.05em;text-transform:uppercase;color:var(--dim);margin:2px 4px">Timeline</div>'
    '<div class="frow"><span>Extrude 1</span></div>'
    '<div class="frow sel"><span>Hole 1</span><span class="fmore">⋯</span></div>'
    '<div class="frow"><span>Fillet 1</span></div>'
    '</div>'
)
popup_2 = popup_html(
    'left:354px;top:148px;',
    'Hole 1',
    'Hole',
    [
        ('Edit', 'Enter', ''),
        ('Rename', 'F2', ''),
        ('Suppress', '', ''),
        ('Hide body', '', ''),
        ('Roll back to here', '', ''),
        '---',
        ('Delete', 'Del', 'danger hov'),
    ],
)
chips_full = (
    '<span class="bchip">Ex1</span>'
    '<span class="bchip sel"><span class="dot"></span>Ho1</span>'
    '<span class="bchip">Fi1</span>'
)
f2 = desktop_pg(
    hole_solid_svg(True),
    fpanel_2,
    popup_2,
    pill('Part 1 · <b>Hole 1</b> selected'),
    sel_bar('Body'),
    left_rail_live('part', on='Features'),
    right_rail_live('part', on='Select'),
    SLIDERS,
    cube_block(OBLIQUE, 'Persp'),
    TRIAD,
    bottom_bar_desktop(chips_full),
    '<div class="note" style="left:602px;top:146px"><b>1</b>Right-click a feature or tap <strong>⋯</strong> in Features or the bottom timeline to open the action popup (with danger <strong>Delete</strong> or <strong>Del</strong> shortcut).</div>',
)
write(HERE, 'timeline-02-feature-popup-desktop', f2)


# 2. Desktop: Bottom timeline popup + Downstream dependency confirm dialog on Extrude 1
chips_ex_sel = (
    '<span class="bchip sel"><span class="dot"></span>Ex1</span>'
    '<span class="bchip">Ho1</span>'
    '<span class="bchip">Fi1</span>'
)
popup_3 = popup_html(
    'left:84px;bottom:54px;',
    'Extrude 1',
    'Extrude',
    [
        ('Edit', 'Enter', ''),
        ('Rename', 'F2', ''),
        ('Suppress', '', ''),
        ('Hide body', '', ''),
        ('Roll back to here', '', ''),
        '---',
        ('Delete', 'Del', 'danger hov'),
    ],
)
confirm_3 = (
    '<div class="cdlg">'
    '<h2>Delete "Extrude 1"?</h2>'
    '<p>Affected downstream features: <b>Hole 1, Fillet 1</b>.<br/>'
    'Deleting this feature removes it from the timeline and rebuilds remaining geometry. This can be undone.</p>'
    '<div class="cdlg-acts">'
    '<div class="cbtn danger">Delete</div>'
    '<div class="cbtn">Cancel</div>'
    '</div>'
    '</div>'
)
f3 = desktop_pg(
    hole_solid_svg(True),
    popup_3,
    confirm_3,
    pill('Part 1 · <b>Delete confirmation</b>'),
    sel_bar('Body'),
    left_rail_live('part', on='Select'),
    right_rail_live('part', on='Select'),
    SLIDERS,
    cube_block(OBLIQUE, 'Persp'),
    TRIAD,
    bottom_bar_desktop(chips_ex_sel),
    '<div class="note" style="left:820px;top:248px"><b>2</b>Deleting an upstream feature with dependents lists affected downstream features cleanly with Delete / Cancel.</div>',
)
write(HERE, 'timeline-03-bottom-timeline-popup-desktop', f3)


# 3. Desktop: After deleting leaf feature Hole 1 (rebuilt + Undo toast)
chips_after_del = (
    '<span class="bchip">Ex1</span>'
    '<span class="bchip">Fi1</span>'
)
fpanel_4 = (
    '<div class="fpanel">'
    '<div class="fhd"><span>Features</span><span>×</span></div>'
    '<div class="foutbtn"><span>Outliner</span><span style="font-size:11px;color:var(--dim)">Tree</span></div>'
    '<div style="font-size:10.5px;letter-spacing:.05em;text-transform:uppercase;color:var(--dim);margin:2px 4px">Timeline</div>'
    '<div class="frow"><span>Extrude 1</span></div>'
    '<div class="frow"><span>Fillet 1</span></div>'
    '</div>'
)
toast_4 = '<div class="toast">Deleted <b>"Hole 1"</b> · Ctrl+Z to Undo</div>'
f4 = desktop_pg(
    hole_solid_svg(False),
    fpanel_4,
    toast_4,
    pill('Part 1 · <b>Select</b>'),
    sel_bar('Body'),
    left_rail_live('part', on='Features'),
    right_rail_live('part', on='Select'),
    SLIDERS,
    cube_block(OBLIQUE, 'Persp'),
    TRIAD,
    bottom_bar_desktop(chips_after_del),
    '<div class="note" style="left:602px;top:148px"><b>3</b>Leaf feature delete updates Timeline, Features, and 3D solid immediately in one undoable step (Undo restores Hole 1).</div>',
)
write(HERE, 'timeline-04-after-delete-undo-desktop', f4)


# 4. Inner screen 752 x 835 at 3x: Touch long-press popup + crease-safe confirm
INNER_EXTRA_CSS = '''
.fpop-in{position:absolute;z-index:25;left:80px;bottom:64px;width:248px;background:#23272bf7;border:1px solid #485058;border-radius:14px;padding:8px;box-shadow:0 12px 32px #000c;display:flex;flex-direction:column;gap:4px}
.fpop-in-hd{display:flex;align-items:center;justify-content:space-between;padding:4px 8px 6px;border-bottom:1px solid var(--line);margin-bottom:2px}
.fpop-in-item{min-height:44px;padding:0 12px;border-radius:10px;display:flex;align-items:center;justify-content:space-between;font-size:13px;color:var(--txt);background:#1b1e21aa;border:1px solid #3a404688}
.fpop-in-item.danger{color:#ff8080;border-color:#e5534b88;background:#e5534b22;font-weight:700}
.hold-ring{position:absolute;left:118px;bottom:14px;width:36px;height:36px;border-radius:18px;border:2.5px solid var(--tq);box-shadow:0 0 0 4px #2ec4c633;pointer-events:none}
.cdlg-in{position:absolute;z-index:30;left:80px;top:138px;width:284px;background:#23272bf7;border:1px solid #485058;border-radius:14px;padding:12px 14px;box-shadow:0 14px 36px #000c;display:flex;flex-direction:column;gap:8px}
.cdlg-in h2{font-size:13.5px;font-weight:700}
.cdlg-in p{font-size:12px;color:var(--dim);line-height:1.4}
.cdlg-in b{color:var(--txt)}
.cdlg-in-acts{display:flex;gap:8px}
.cdlg-in-btn{flex:1;min-height:44px;border-radius:10px;display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:700;border:1px solid var(--line);background:var(--panel2);color:var(--txt)}
.cdlg-in-btn.danger{background:#c93b3b;border-color:#e5534b;color:#fff}
'''

inner_solid = (
    '<svg style="position:absolute;inset:0;width:752px;height:835px;pointer-events:none">'
    '<polygon points="440,390 595,335 675,382 520,442" fill="#525b63" stroke="#8ea0ae" stroke-width="1.5"/>'
    '<polygon points="440,390 520,442 520,486 440,432" fill="#3a4148" stroke="#8ea0ae" stroke-width="1.5"/>'
    '<polygon points="520,442 675,382 675,425 520,486" fill="#464f57" stroke="#8ea0ae" stroke-width="1.5"/>'
    '<ellipse cx="556" cy="388" rx="18" ry="10" fill="#1b1e21" stroke="#2ec4c6" stroke-width="2"/>'
    '</svg>'
)

inner_popup = (
    '<div class="fpop-in">'
    '<div class="fpop-in-hd">'
    '<span style="font-weight:700;font-size:13px">Hole 1</span>'
    '<span style="font-size:10px;font-weight:700;padding:2px 7px;border-radius:999px;background:#1b1e21;border:1px solid var(--line);color:var(--tq)">Hole</span>'
    '</div>'
    '<div class="fpop-in-item">Edit</div>'
    '<div class="fpop-in-item">Rename</div>'
    '<div class="fpop-in-item">Suppress</div>'
    '<div class="fpop-in-item">Roll back to here</div>'
    '<div class="fpop-in-item danger">Delete</div>'
    '</div>'
)

inner_confirm_inset = (
    '<div class="cdlg-in">'
    '<h2>Delete "Extrude 1"?</h2>'
    '<p>Affected downstream features: <b>Hole 1</b>. Deleting removes it and rebuilds geometry.</p>'
    '<div class="cdlg-in-acts">'
    '<div class="cdlg-in-btn danger">Delete</div>'
    '<div class="cdlg-in-btn">Cancel</div>'
    '</div>'
    '</div>'
)

inner_tabs = (
    '<div class="tabs">'
    '<span class="tab" style="background:var(--bg);border:1px solid var(--line)">◀</span>'
    '<span class="tab">Ex1</span>'
    '<span class="tab sel" style="border-color:var(--tq);color:var(--tq)">Ho1</span>'
    '<span class="tab">Fi1</span>'
    '<span class="tab" style="margin-left:auto;background:var(--bg);border:1px solid var(--line)">Files</span>'
    '</div>'
)

inner_left_rail = (
    '<div class="rail l" style="top:10px;bottom:62px;width:62px">'
    '<div class="mdd" style="width:52px">Part</div>'
    '<div class="btn">Ex</div><div class="btn">Hole</div><div class="btn">Fillet</div>'
    '<div style="flex:1"></div>'
    '<div class="btn">Feat</div>'
    '</div>'
)
inner_right_rail = (
    '<div class="rail r" style="top:10px;bottom:62px;width:62px">'
    '<div class="btn on">Select</div><div class="btn">Move</div><div class="btn">Align</div>'
    '<div style="flex:1"></div><div class="btn">Gear</div>'
    '</div>'
)

f5 = inner_pg(
    f'<style>{INNER_EXTRA_CSS}</style>'
    + inner_solid
    + '<div class="pill">Part 1 · <b>Hold feature</b> popup</div>'
    + inner_left_rail
    + inner_right_rail
    + inner_tabs
    + inner_popup
    + '<div class="hold-ring"></div>'
    + inner_confirm_inset
    + '<div class="note" style="left:402px;top:68px"><b>4</b>450 ms touch/stylus long-press on timeline or Features opens popup with ≥44 px buttons clear of x=376 fold crease (no shortcut badges). Confirm dialog also docks wholly left of x=376.</div>'
)
write(HERE, 'timeline-05-feature-popup-inner', f5)
print('Generated timeline-02..05 HTML mockups.')
