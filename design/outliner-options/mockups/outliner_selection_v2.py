# Outliner viewport selection sync mockups: desktop (1280 x 720) and inner screen (752 x 835).
# Generates outliner-03-viewport-selection-desktop.html, outliner-04-viewport-selection-multi.html,
# and outliner-05-viewport-selection-inner.html.
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'mockup-kit'))
from desktop_kit import *  # noqa: F401,F403

EXTRA_CSS = '''
.outliner-panel{position:absolute;right:84px;top:54px;width:308px;display:flex;flex-direction:column;background:#262a2ef0;backdrop-filter:blur(8px);border:1px solid var(--line);border-radius:16px;box-shadow:0 10px 28px #000a;color:var(--txt);font-size:12px}
.oh-bar{display:flex;align-items:center;gap:6px;padding:10px 12px 6px;border-bottom:1px solid var(--line)}
.oh-bar b{font-size:13px;font-weight:700;flex:1}
.oh-sel-pill{font-size:10.5px;font-weight:700;color:#0d1f20;background:var(--tq);border-radius:99px;padding:2px 8px;white-space:nowrap}
.oh-x{width:24px;height:24px;display:flex;align-items:center;justify-content:center;border-radius:7px;color:var(--dim);background:#1b1e21aa;font-size:12px}
.o-acts{display:flex;gap:5px;padding:8px 8px 0}
.o-acts span{flex:1;text-align:center;font-size:11px;padding:5px 4px;border-radius:8px;border:1px solid var(--line);background:#1b1e2188;color:var(--txt);font-weight:600}
.o-search{margin:6px 8px 0;height:28px;border:1px solid var(--line);border-radius:8px;background:#141619;display:flex;align-items:center;justify-content:space-between;padding:0 8px;color:var(--dim);font-size:11.5px}
.o-chips{display:flex;flex-wrap:wrap;gap:4px;padding:6px 8px 4px}
.o-chip{font-size:10.5px;padding:3px 7px;border-radius:99px;border:1px solid var(--line);background:#1b1e2188;color:var(--dim);font-weight:600}
.o-chip.on{border-color:var(--tq);background:#2ec4c61f;color:var(--tq)}
.o-list{padding:4px 8px 10px;display:flex;flex-direction:column;gap:2px;max-height:290px;overflow:hidden}
.orow-m{display:flex;align-items:center;gap:2px;min-height:30px;border-radius:7px;padding:0 4px}
.orow-m.sel{background:rgba(31,209,193,0.20);box-shadow:inset 3px 0 0 #2ec4c6}
.orow-m.sel .oname{color:#f0ffff;font-weight:600}
.og{width:12px;color:#6c757e;font-size:10px;letter-spacing:-2px;text-align:center;flex:none}
.ocaret{width:14px;color:var(--dim);font-size:10px;text-align:center;flex:none}
.oib{width:22px;height:22px;display:flex;align-items:center;justify-content:center;color:var(--txt);flex:none}
.oib.dim{color:#6f7780}
.oib svg{width:13px;height:13px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.osel-dot{width:6px;height:6px;border-radius:50%;background:var(--tq);box-shadow:0 0 6px rgba(46,196,198,0.85);flex:none;margin:0 4px 0 2px}
.oname{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px}
.otag{font-size:9.5px;padding:1px 5px;border-radius:99px;background:var(--tq);color:#0d1f20;font-weight:700;flex:none}
.omore{width:22px;height:22px;display:flex;align-items:center;justify-content:center;border-radius:6px;color:var(--dim);font-weight:700;flex:none;background:#1b1e2188}
.note{position:absolute;font-size:11px;color:#0d1f20;background:#ffd166;border-radius:10px;padding:6px 10px;box-shadow:0 3px 10px #0009;max-width:268px;line-height:1.35}
.note b{display:inline-flex;width:17px;height:17px;border-radius:9px;background:#0d1f20;color:#ffd166;align-items:center;justify-content:center;font-size:10px;margin-right:5px}
.crease{position:absolute;left:376px;top:0;bottom:0;width:0;border-left:1.5px dashed #ffd166aa}
.crease-tag{position:absolute;left:294px;bottom:58px;font-size:10px;color:#ffd166;background:#1b1e21cc;padding:2px 6px;border-radius:6px;border:1px solid #ffd16655}
.vp-sel-badge{position:absolute;padding:4px 10px;border-radius:99px;background:#1b1e21e0;border:1px solid var(--tq);color:var(--tq);font-size:11px;font-weight:600;box-shadow:0 4px 12px #0008}
.vp-box-rect{position:absolute;border:1.5px solid #2ec4c6;background:rgba(46,196,198,0.12);border-radius:2px}
'''

EYE = '<svg viewBox="0 0 24 24"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12"/><circle cx="12" cy="12" r="2.5"/></svg>'
EYEOFF = '<svg viewBox="0 0 24 24"><path d="M3 3l18 18"/><path d="M10.5 5.2A10 10 0 0 1 22 12s-1.7 3-4.6 5.1M6.6 6.7C3.8 8.7 2 12 2 12s4 7 10 7c1.6 0 3.1-.4 4.4-1"/></svg>'
UNLOCK = '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.5-2"/></svg>'
FOLD_IC = '<svg viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>'
BODY_IC = '<svg viewBox="0 0 24 24"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/></svg>'
SKETCH_IC = '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 16l8-8"/></svg>'
COMP_IC = '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="12" cy="12" r="3"/></svg>'


def two_bodies_svg(cx=440, cy=360, s=1.0, sel1=True, sel2=False):
    b1_fill = 'rgba(46,196,198,0.28)' if sel1 else 'rgba(130,145,160,0.22)'
    b1_stroke = '#2ec4c6' if sel1 else '#9ba4ad'
    b2_fill = 'rgba(46,196,198,0.28)' if sel2 else 'rgba(130,145,160,0.22)'
    b2_stroke = '#2ec4c6' if sel2 else '#9ba4ad'
    return (
        f'<svg class="vp-svg" viewBox="0 0 1280 720" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none">'
        f'<g transform="translate({cx},{cy}) scale({s})">'
        # Body 1 (Base Plate)
        f'<polygon points="-180,-30 -40,-95 60,-45 -80,20" fill="{b1_fill}" stroke="{b1_stroke}" stroke-width="2.4"/>'
        f'<polygon points="-180,-30 -80,20 -80,75 -180,25" fill="{b1_fill}" stroke="{b1_stroke}" stroke-width="2.2"/>'
        f'<polygon points="-80,20 60,-45 60,10 -80,75" fill="{b1_fill}" stroke="{b1_stroke}" stroke-width="2.2"/>'
        # Body 2 (Clamp Bracket)
        f'<polygon points="70,-60 170,-110 240,-75 140,-25" fill="{b2_fill}" stroke="{b2_stroke}" stroke-width="2.4"/>'
        f'<polygon points="70,-60 140,-25 140,45 70,10" fill="{b2_fill}" stroke="{b2_stroke}" stroke-width="2.2"/>'
        f'<polygon points="140,-25 240,-75 240,-5 140,45" fill="{b2_fill}" stroke="{b2_stroke}" stroke-width="2.2"/>'
        f'</g></svg>'
    )


def orow(name, depth, icon, eye=True, caret='', sel=False, vp_dot=False, active=False, touch=False):
    cls = 'orow-m' + (' sel' if sel else '')
    h = ' style="min-height:44px;padding-left:%dpx"' % (4 + 8 * depth) if touch else ' style="padding-left:%dpx"' % (4 + 12 * depth)
    c = f'<span class="ocaret">{caret}</span>' if caret else '<span class="ocaret"></span>'
    e_cls = 'oib' if eye else 'oib dim'
    dot = '<span class="osel-dot"></span>' if vp_dot else ''
    tag = '<span class="otag">Active</span>' if active else ''
    return (
        f'<div class="{cls}"{h}>'
        f'<span class="og">⋮⋮</span>{c}'
        f'<span class="{e_cls}">{EYE if eye else EYEOFF}</span>'
        f'<span class="oib dim">{UNLOCK}</span>'
        f'{dot}<span class="oname">{name}</span>{tag}'
        f'<span class="omore">⋯</span>'
        f'</div>'
    )


def outliner_panel(rows, sel_count, touch=False):
    pill_html = f'<span class="oh-sel-pill">{sel_count} selected</span>' if sel_count > 0 else ''
    acts = '<span>Folder</span><span>Component</span><span>Show all</span>'
    return (
        '<div class="outliner-panel">'
        f'<div class="oh-bar"><b>Outliner</b>{pill_html}<span class="oh-x">✕</span></div>'
        f'<div class="o-acts">{acts}</div>'
        '<div class="o-search"><span>Search</span></div>'
        '<div class="o-chips">'
        '<span class="o-chip on">All</span><span class="o-chip">Bodies</span>'
        '<span class="o-chip">Sketches</span><span class="o-chip">Construct</span><span class="o-chip">Hidden</span>'
        '</div>'
        f'<div class="o-list">{"".join(rows)}</div>'
        '</div>'
    )


def build_single_desktop():
    rows = [
        orow('Part 1', 0, COMP_IC, caret='▾', active=True),
        orow('Mount Group', 1, FOLD_IC, caret='▾'),
        orow('Base Plate', 2, BODY_IC, sel=True, vp_dot=True),
        orow('Clamp Bracket', 2, BODY_IC),
        orow('Base Sketch', 1, SKETCH_IC, eye=False),
    ]
    parts = [
        TRIAD,
        two_bodies_svg(cx=440, cy=365, s=1.05, sel1=True, sel2=False),
        left_rail_live('part', 'Select'),
        right_rail_live('part', 'Select'),
        tabs('Part 1', right='Files · Bracket'),
        pill('<b>Part mode</b> · Selected body synced with Outliner'),
        cube_block(),
        '<div class="vp-sel-badge" style="left:270px;top:248px">Selected in viewport: Base Plate</div>',
        outliner_panel(rows, sel_count=1),
        '<div class="note" style="left:600px;top:92px"><b>1</b>Viewport click marks the matching Outliner row (3 px bar, dot &amp; 1 selected pill)</div>',
        '<div class="note" style="left:600px;top:492px"><b>2</b>Clicking a body row in Outliner selects the body in the 3D viewport (two-way sync)</div>',
    ]
    return page(*parts, bg='#1b1e21').replace('</style>', EXTRA_CSS + '</style>', 1)


def build_multi_desktop():
    rows = [
        orow('Part 1', 0, COMP_IC, caret='▾', active=True),
        orow('Folder 1', 1, FOLD_IC, caret='▸'),
        orow('Folder 2', 1, FOLD_IC, caret='▸'),
        orow('Auto-expanded Group', 1, FOLD_IC, caret='▾'),
        orow('Base Plate', 2, BODY_IC, sel=True, vp_dot=True),
        orow('Clamp Bracket', 2, BODY_IC, sel=True, vp_dot=True),
        orow('Top Cover', 2, BODY_IC),
    ]
    parts = [
        TRIAD,
        two_bodies_svg(cx=440, cy=365, s=1.05, sel1=True, sel2=True),
        '<div class="vp-box-rect" style="left:235px;top:232px;width:468px;height:230px"></div>',
        left_rail_live('part', 'Select'),
        right_rail_live('part', 'Select'),
        tabs('Part 1', right='Files · Bracket'),
        pill('<b>Multi-select</b> · Box or Shift+click highlights all selected rows'),
        cube_block(),
        '<div class="vp-sel-badge" style="left:242px;top:202px">Box select: 2 bodies</div>',
        outliner_panel(rows, sel_count=2),
        '<div class="note" style="left:596px;top:92px"><b>1</b>Multi-selection marks every matching row and shows 2 selected in header</div>',
        '<div class="note" style="left:596px;top:514px"><b>2</b>Off-screen or collapsed rows auto-expand &amp; scroll into view; empty click clears</div>',
    ]
    return page(*parts, bg='#1b1e21').replace('</style>', EXTRA_CSS + '</style>', 1)


def build_inner():
    css_inner = EXTRA_CSS + '''
    .canvas{width:752px;height:835px}
    .rail{top:10px;bottom:58px;width:68px;padding:6px 0;gap:3px;border-radius:14px}
    .rail.l{left:8px}.rail.r{right:8px}
    .btn{width:64px;height:48px;font-size:10.5px}
    .tabs{left:8px;right:8px;bottom:8px;height:44px}
    .pill{top:10px;font-size:11.5px;padding:5px 12px}
    .outliner-panel{right:82px;top:52px;width:284px}
    .o-chip{padding:6px 9px;font-size:10.5px}
    .oib,.omore{width:30px;height:38px}
    .og{display:none}
    .ocaret{width:14px}
    .cubewrap{right:92px;bottom:62px;transform:scale(.76);transform-origin:100% 100%}
    '''
    rows = [
        orow('Part 1', 0, COMP_IC, caret='▾', active=True, touch=True),
        orow('Base Plate', 1, BODY_IC, sel=True, vp_dot=True, touch=True),
        orow('Clamp Bracket', 1, BODY_IC, touch=True),
        orow('Base Sketch', 1, SKETCH_IC, eye=False, touch=True),
    ]
    parts = [
        two_bodies_svg(cx=200, cy=430, s=0.78, sel1=True, sel2=False),
        left_rail_live('part', 'Select'),
        right_rail_live('part', 'Select'),
        tabs('Part 1', right='Files'),
        pill('<b>Inner screen</b> · Viewport selection synced to Outliner'),
        '<div class="crease"></div><div class="crease-tag">Crease x=376</div>',
        outliner_panel(rows, sel_count=1, touch=True),
        '<div class="note" style="left:86px;top:116px"><b>1</b>Tap body in viewport -> Outliner stays open in right half (x &gt;= 384)</div>',
        '<div class="note" style="left:86px;top:216px"><b>2</b>Selected row highlighted with turquoise bar, dot &amp; 44 px touch targets</div>',
    ]
    return page(*parts, bg='#1b1e21').replace('</style>', css_inner + '</style>', 1)


if __name__ == '__main__':
    write(HERE, 'outliner-03-viewport-selection-desktop', build_single_desktop())
    write(HERE, 'outliner-04-viewport-selection-multi', build_multi_desktop())
    write(HERE, 'outliner-05-viewport-selection-inner', build_inner())
