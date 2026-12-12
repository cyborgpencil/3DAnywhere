# Outliner active selection for all objects, left collapse chevron, and combo default collapsed.
# Generates outliner-06-parametric-selected-desktop.html, outliner-07-combo-expanded-desktop.html,
# and outliner-08-selection-collapse-inner.html.
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'mockup-kit'))
from desktop_kit import *  # noqa: F401,F403

EXTRA_CSS = '''
.outliner-panel{position:absolute;right:84px;top:54px;width:312px;display:flex;flex-direction:column;background:#262a2ef0;backdrop-filter:blur(8px);border:1px solid var(--line);border-radius:16px;box-shadow:0 10px 28px #000a;color:var(--txt);font-size:12px}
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
.o-list{padding:4px 8px 10px;display:flex;flex-direction:column;gap:2px;max-height:340px;overflow:hidden}
.orow-m{display:flex;align-items:center;gap:2px;min-height:30px;border-radius:7px;padding:0 4px}
.orow-m.sel{background:rgba(31,209,193,0.20);box-shadow:inset 3px 0 0 #2ec4c6}
.orow-m.sel .oname{color:#f0ffff;font-weight:600}
.og{width:12px;color:#6c757e;font-size:10px;letter-spacing:-2px;text-align:center;flex:none}
.ocaret{width:24px;height:24px;color:var(--txt);font-size:12px;display:inline-flex;align-items:center;justify-content:center;border-radius:6px;flex:none}
.ocaret.hit{background:rgba(46,196,198,0.12);border:1px solid rgba(46,196,198,0.45);color:#2ec4c6}
.ocaret.empty{color:transparent}
.oib{width:24px;height:24px;display:flex;align-items:center;justify-content:center;color:var(--txt);flex:none}
.oib.dim{color:#6f7780}
.oib svg{width:13px;height:13px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.osel-dot{width:6px;height:6px;border-radius:50%;background:var(--tq);box-shadow:0 0 6px rgba(46,196,198,0.85);flex:none;margin:0 4px 0 2px}
.oname{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px}
.otag{font-size:9.5px;padding:1px 5px;border-radius:99px;background:var(--tq);color:#0d1f20;font-weight:700;flex:none}
.omuted{font-size:9.5px;padding:1px 5px;border-radius:6px;border:1px solid #5d656c;color:#9aa3ab;flex:none}
.omore{width:22px;height:22px;display:flex;align-items:center;justify-content:center;border-radius:6px;color:var(--dim);font-weight:700;flex:none;background:#1b1e2188}
.note{position:absolute;font-size:11px;color:#0d1f20;background:#ffd166;border-radius:10px;padding:6px 10px;box-shadow:0 3px 10px #0009;max-width:274px;line-height:1.35}
.note b{display:inline-flex;width:17px;height:17px;border-radius:9px;background:#0d1f20;color:#ffd166;align-items:center;justify-content:center;font-size:10px;margin-right:5px}
.crease{position:absolute;left:376px;top:0;bottom:0;width:0;border-left:1.5px dashed #ffd166aa}
.crease-tag{position:absolute;left:294px;bottom:58px;font-size:10px;color:#ffd166;background:#1b1e21cc;padding:2px 6px;border-radius:6px;border:1px solid #ffd16655}
.vp-sel-badge{position:absolute;padding:4px 10px;border-radius:99px;background:#1b1e21e0;border:1px solid var(--tq);color:var(--tq);font-size:11px;font-weight:600;box-shadow:0 4px 12px #0008}
'''

EYE = '<svg viewBox="0 0 24 24"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12"/><circle cx="12" cy="12" r="2.5"/></svg>'
EYEOFF = '<svg viewBox="0 0 24 24"><path d="M3 3l18 18"/><path d="M10.5 5.2A10 10 0 0 1 22 12s-1.7 3-4.6 5.1M6.6 6.7C3.8 8.7 2 12 2 12s4 7 10 7c1.6 0 3.1-.4 4.4-1"/></svg>'
UNLOCK = '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.5-2"/></svg>'
PARAM_IC = '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>'


def enclosure_svg(cx=440, cy=360, s=1.0, sel_all=True, sel_bottom=False):
    all_fill = 'rgba(46,196,198,0.25)' if sel_all else 'rgba(130,145,160,0.20)'
    all_stroke = '#2ec4c6' if sel_all else '#9ba4ad'
    bot_fill = 'rgba(46,196,198,0.34)' if (sel_all or sel_bottom) else 'rgba(130,145,160,0.20)'
    bot_stroke = '#2ec4c6' if (sel_all or sel_bottom) else '#9ba4ad'
    return (
        f'<svg class="vp-svg" viewBox="0 0 1280 720" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none">'
        f'<g transform="translate({cx},{cy}) scale({s})">'
        # Carcass top & sides
        f'<polygon points="-150,-95 30,-150 160,-85 -20,-30" fill="{all_fill}" stroke="{all_stroke}" stroke-width="2.2"/>'
        f'<polygon points="-150,-95 -20,-30 -20,105 -150,40" fill="{all_fill}" stroke="{all_stroke}" stroke-width="2.2"/>'
        f'<polygon points="-20,-30 160,-85 160,50 -20,105" fill="{all_fill}" stroke="{all_stroke}" stroke-width="2.2"/>'
        # Bottom panel highlight
        f'<polygon points="-150,40 -20,105 160,50 160,64 -20,119 -150,54" fill="{bot_fill}" stroke="{bot_stroke}" stroke-width="2.4"/>'
        f'</g></svg>'
    )


def orow(name, depth, eye=True, caret='', icon_html=None, sel=False, vp_dot=False, active=False, tag='', touch=False, caret_hit=False):
    cls = 'orow-m' + (' sel' if sel else '')
    pad = (2 + 6 * depth) if touch else (4 + 12 * depth)
    h = f' style="min-height:44px;padding-left:{pad}px"' if touch else f' style="padding-left:{pad}px"'
    c_cls = 'ocaret' + (' hit' if caret_hit else '') + ('' if caret else ' empty')
    c_style = ' style="width:44px;min-width:44px;height:44px;font-size:14px"' if touch else ''
    c = f'<span class="{c_cls}"{c_style}>{caret or "•"}</span>'
    e_cls = 'oib' if eye else 'oib dim'
    e_style = ' style="width:44px;height:44px"' if touch else ''
    lock_html = icon_html if icon_html is not None else UNLOCK
    dot = '<span class="osel-dot"></span>' if vp_dot else ''
    badge = '<span class="otag">Active</span>' if active else (f'<span class="omuted">{tag}</span>' if tag else '')
    more_style = ' style="width:44px;height:44px"' if touch else ''
    drag = '' if touch else '<span class="og">⋮⋮</span>'
    return (
        f'<div class="{cls}"{h}>'
        f'{drag}'
        f'<span class="{e_cls}"{e_style}>{EYE if eye else EYEOFF}</span>'
        f'<span class="oib dim"{e_style}>{lock_html}</span>'
        f'{c}'
        f'{dot}<span class="oname">{name}</span>{badge}'
        f'<span class="omore"{more_style}>⋯</span>'
        f'</div>'
    )


def outliner_panel(rows, sel_count):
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


def build_parametric_selected_desktop():
    rows = [
        orow('Assembly', 0, caret='▾'),
        orow('Part 1', 1, caret='▾', active=True),
        orow('Parametric Enclosure', 2, caret='▸', icon_html=PARAM_IC, sel=True, vp_dot=True, tag='9 bodies', caret_hit=True),
        orow('Boolean 1', 2, caret='▸', tag='union'),
        orow('Mount Plate', 2, caret=''),
        orow('Sketch 1', 2, eye=False, caret=''),
    ]
    parts = [
        TRIAD,
        enclosure_svg(cx=440, cy=365, s=1.0, sel_all=True),
        left_rail_live('part', 'Select'),
        right_rail_live('part', 'Select'),
        tabs('Part 1', right='Files · Enclosure'),
        pill('<b>Outliner</b> · Parametric &amp; combo rows show active selection; collapsed by default'),
        cube_block(),
        '<div class="vp-sel-badge" style="left:255px;top:198px">Selected: Parametric Enclosure (collapsed)</div>',
        outliner_panel(rows, sel_count=1),
        '<div class="note" style="left:596px;top:92px"><b>1</b>Collapse chevron ▸ sits directly to the left of the object name; non-collapsible rows align cleanly</div>',
        '<div class="note" style="left:596px;top:492px"><b>2</b>Parametric &amp; Boolean combos default to collapsed and highlight active selection without forced auto-expand</div>',
    ]
    return page(*parts, bg='#1b1e21').replace('</style>', EXTRA_CSS + '</style>', 1)


def build_combo_expanded_desktop():
    rows = [
        orow('Assembly', 0, caret='▾'),
        orow('Part 1', 1, caret='▾', active=True),
        orow('Parametric Enclosure', 2, caret='▾', icon_html=PARAM_IC, tag='9 bodies', caret_hit=True),
        orow('Bottom Panel', 3, caret='', sel=True, vp_dot=True),
        orow('Top Panel', 3, caret=''),
        orow('Left Side Panel', 3, caret=''),
        orow('Right Side Panel', 3, caret=''),
        orow('Back Panel', 3, caret=''),
        orow('Bottom Sketch', 3, eye=False, caret=''),
        orow('Boolean 1', 2, caret='▸', tag='union'),
    ]
    parts = [
        TRIAD,
        enclosure_svg(cx=440, cy=365, s=1.0, sel_all=False, sel_bottom=True),
        left_rail_live('part', 'Select'),
        right_rail_live('part', 'Select'),
        tabs('Part 1', right='Files · Enclosure'),
        pill('<b>Chevron expand</b> · Toggling ▸ / ▾ reveals child bodies while keeping active selection'),
        cube_block(),
        '<div class="vp-sel-badge" style="left:285px;top:212px">Selected child: Bottom Panel</div>',
        outliner_panel(rows, sel_count=1),
        '<div class="note" style="left:596px;top:92px"><b>1</b>Clicking the left chevron ▾ expands children without altering or clearing the active selection</div>',
        '<div class="note" style="left:596px;top:514px"><b>2</b>Boolean combo &amp; other combos remain collapsed until expanded by user</div>',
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
    .outliner-panel{right:82px;top:52px;width:284px;max-width:calc(50vw - 92px)}
    .oh-bar{padding:8px 10px 6px}
    .o-acts span{min-height:44px;display:inline-flex;align-items:center;justify-content:center}
    .o-chip{padding:6px 9px;font-size:10.5px}
    .o-list{padding:4px 4px 10px}
    .cubewrap{right:92px;bottom:62px;transform:scale(.76);transform-origin:100% 100%}
'''
    rows = [
        orow('Assembly', 0, caret='▾', touch=True),
        orow('Part 1', 1, caret='▾', active=True, touch=True),
        orow('Parametric Enclosure', 2, caret='▸', icon_html=PARAM_IC, sel=True, vp_dot=True, touch=True, caret_hit=True),
        orow('Boolean 1', 2, caret='▸', touch=True),
        orow('Bracket Body', 2, caret='', touch=True),
    ]
    parts = [
        '<div class="crease"></div><div class="crease-tag">fold x=376</div>',
        enclosure_svg(cx=205, cy=395, s=0.72, sel_all=True),
        left_rail_live('part', 'Select'),
        right_rail_live('part', 'Select'),
        '<div class="vp-sel-badge" style="left:86px;top:172px">Parametric selected</div>',
        outliner_panel(rows, sel_count=1),
        '<div class="note" style="left:86px;top:586px;max-width:280px"><b>1</b>Inner screen (752×835): right-half Outliner (x ≥ 384), 44×44 touch chevron left of name, unclipped ⋯</div>',
        tabs('Part 1', right='Files'),
        pill('<b>Outliner</b> · Right pane · 44px touch targets'),
        cube_block(),
    ]
    return page(*parts, bg='#1b1e21').replace('</style>', css_inner + '</style>', 1)


if __name__ == '__main__':
    write(HERE, 'outliner-06-parametric-selected-desktop', build_parametric_selected_desktop())
    write(HERE, 'outliner-07-combo-expanded-desktop', build_combo_expanded_desktop())
    write(HERE, 'outliner-08-selection-collapse-inner', build_inner())
