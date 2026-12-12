# Outliner Hide/Show across every object type (bodies, parametric parent & child,
# Boolean combos, sketches, construction planes, images), Hidden filter & Show all.
# Generates outliner-09-hide-show-desktop.html,
# outliner-10-hidden-filter-desktop.html, and outliner-11-hide-show-inner.html.
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'mockup-kit'))
from desktop_kit import *  # noqa: F401,F403

EXTRA_CSS = '''
.outliner-panel{position:absolute;right:84px;top:54px;width:320px;display:flex;flex-direction:column;background:#262a2ef0;backdrop-filter:blur(8px);border:1px solid var(--line);border-radius:16px;box-shadow:0 10px 28px #000a;color:var(--txt);font-size:12px}
.oh-bar{display:flex;align-items:center;gap:6px;padding:10px 12px 6px;border-bottom:1px solid var(--line)}
.oh-bar b{font-size:13px;font-weight:700;flex:1}
.oh-x{width:24px;height:24px;display:flex;align-items:center;justify-content:center;border-radius:7px;color:var(--dim);background:#1b1e21aa;font-size:12px}
.o-acts{display:flex;gap:5px;padding:8px 8px 0}
.o-acts span{flex:1;text-align:center;font-size:11px;padding:5px 4px;border-radius:8px;border:1px solid var(--line);background:#1b1e2188;color:var(--txt);font-weight:600}
.o-acts span.hi{border-color:var(--tq);background:#2ec4c61f;color:#2ec4c6}
.o-search{margin:6px 8px 0;height:28px;border:1px solid var(--line);border-radius:8px;background:#141619;display:flex;align-items:center;justify-content:space-between;padding:0 8px;color:var(--dim);font-size:11.5px}
.o-chips{display:flex;flex-wrap:wrap;gap:4px;padding:6px 8px 4px}
.o-chip{font-size:10.5px;padding:3px 7px;border-radius:99px;border:1px solid var(--line);background:#1b1e2188;color:var(--dim);font-weight:600}
.o-chip.on{border-color:var(--tq);background:#2ec4c61f;color:var(--tq)}
.o-list{padding:4px 8px 10px;display:flex;flex-direction:column;gap:2px;max-height:360px;overflow:hidden}
.orow-m{display:flex;align-items:center;gap:2px;min-height:30px;border-radius:7px;padding:0 4px}
.orow-m.dimrow .oname{color:#7d868f;text-decoration:line-through;text-decoration-color:#7d868f88}
.og{width:12px;color:#6c757e;font-size:10px;letter-spacing:-2px;text-align:center;flex:none}
.ocaret{width:24px;height:24px;color:var(--txt);font-size:12px;display:inline-flex;align-items:center;justify-content:center;border-radius:6px;flex:none}
.ocaret.empty{color:transparent}
.oib{width:24px;height:24px;display:flex;align-items:center;justify-content:center;color:var(--txt);flex:none;border-radius:6px}
.oib.off{color:#e07a5f;background:rgba(224,122,95,0.14);border:1px solid rgba(224,122,95,0.4)}
.oib.hit{outline:1.5px solid #2ec4c6;outline-offset:-1px}
.oib.dim{color:#6f7780}
.oib svg{width:13px;height:13px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.oname{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px}
.otag{font-size:9.5px;padding:1px 5px;border-radius:99px;background:var(--tq);color:#0d1f20;font-weight:700;flex:none}
.omuted{font-size:9.5px;padding:1px 5px;border-radius:6px;border:1px solid #5d656c;color:#9aa3ab;flex:none}
.omore{width:22px;height:22px;display:flex;align-items:center;justify-content:center;border-radius:6px;color:var(--dim);font-weight:700;flex:none;background:#1b1e2188}
.note{position:absolute;font-size:11px;color:#0d1f20;background:#ffd166;border-radius:10px;padding:6px 10px;box-shadow:0 3px 10px #0009;max-width:274px;line-height:1.35}
.note b{display:inline-flex;width:17px;height:17px;border-radius:9px;background:#0d1f20;color:#ffd166;align-items:center;justify-content:center;font-size:10px;margin-right:5px}
.crease{position:absolute;left:376px;top:0;bottom:0;width:0;border-left:1.5px dashed #ffd166aa}
.crease-tag{position:absolute;left:294px;bottom:58px;font-size:10px;color:#ffd166;background:#1b1e21cc;padding:2px 6px;border-radius:6px;border:1px solid #ffd16655}
.vp-badge{position:absolute;padding:4px 10px;border-radius:99px;background:#1b1e21e0;border:1px solid #ffd16688;color:#ffd166;font-size:11px;font-weight:600;box-shadow:0 4px 12px #0008}
'''

EYE = '<svg viewBox="0 0 24 24"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12"/><circle cx="12" cy="12" r="2.5"/></svg>'
EYEOFF = '<svg viewBox="0 0 24 24"><path d="M3 3l18 18"/><path d="M10.5 5.2A10 10 0 0 1 22 12s-1.7 3-4.6 5.1M6.6 6.7C3.8 8.7 2 12 2 12s4 7 10 7c1.6 0 3.1-.4 4.4-1"/></svg>'
UNLOCK = '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.5-2"/></svg>'
PARAM_IC = '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>'
PLANE_IC = '<svg viewBox="0 0 24 24"><polygon points="4,8 12,4 20,8 12,12"/><polyline points="4,15 12,19 20,15"/></svg>'
SKETCH_IC = '<svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="14" rx="2"/><path d="M8 15l8-6"/></svg>'


def scene_svg(w, h, cx, cy, s, hide_top=False, hide_all_enclosure=False, show_plate=True):
    carc_fill = 'rgba(130,145,160,0.22)' if not hide_all_enclosure else 'none'
    carc_stroke = '#9ba4ad' if not hide_all_enclosure else 'rgba(155,164,173,0.32)'
    carc_dash = '' if not hide_all_enclosure else ' stroke-dasharray="5 5"'
    top_el = '' if (hide_top or hide_all_enclosure) else (
        f'<polygon points="-140,-95 30,-145 150,-85 -20,-35" fill="rgba(148,163,178,0.28)" stroke="#cbd5e1" stroke-width="2"/>'
    )
    hidden_top_outline = (
        '<polygon points="-140,-95 30,-145 150,-85 -20,-35" fill="none" stroke="rgba(224,122,95,0.45)" stroke-dasharray="5 4" stroke-width="1.6"/>'
        if (hide_top and not hide_all_enclosure) else ''
    )
    plate = (
        '<g transform="translate(155,35)">'
        '<polygon points="-50,-20 30,-45 75,-20 -5,5" fill="rgba(46,196,198,0.20)" stroke="#2ec4c6" stroke-width="2"/>'
        '<polygon points="-50,-20 -5,5 -5,28 -50,3" fill="rgba(46,196,198,0.16)" stroke="#2ec4c6" stroke-width="2"/>'
        '<polygon points="-5,5 75,-20 75,3 -5,28" fill="rgba(46,196,198,0.14)" stroke="#2ec4c6" stroke-width="2"/>'
        '</g>'
    ) if show_plate else ''
    return (
        f'<svg class="vp-svg" viewBox="0 0 {w} {h}" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none">'
        f'<g transform="translate({cx},{cy}) scale({s})">'
        f'<polygon points="-140,-95 -20,-35 -20,95 -140,35" fill="{carc_fill}" stroke="{carc_stroke}" stroke-width="2"{carc_dash}/>'
        f'<polygon points="-20,-35 150,-85 150,45 -20,95" fill="{carc_fill}" stroke="{carc_stroke}" stroke-width="2"{carc_dash}/>'
        f'{top_el}{hidden_top_outline}{plate}'
        f'</g></svg>'
    )


def orow(name, depth, eye=True, caret='', icon_html=None, active=False, tag='', touch=False, eye_hit=False):
    cls = 'orow-m' + ('' if eye else ' dimrow')
    pad = (2 + 6 * depth) if touch else (4 + 12 * depth)
    h = f' style="min-height:44px;padding-left:{pad}px"' if touch else f' style="padding-left:{pad}px"'
    c_cls = 'ocaret' + ('' if caret else ' empty')
    c_style = ' style="width:44px;min-width:44px;height:44px;font-size:14px"' if touch else ''
    c = f'<span class="{c_cls}"{c_style}>{caret or "•"}</span>'
    e_cls = 'oib' + ('' if eye else ' off') + (' hit' if eye_hit else '')
    e_style = ' style="width:44px;height:44px"' if touch else ''
    lock_html = icon_html if icon_html is not None else UNLOCK
    badge = '<span class="otag">Active</span>' if active else (f'<span class="omuted">{tag}</span>' if tag else '')
    more_style = ' style="width:44px;height:44px"' if touch else ''
    drag = '' if touch else '<span class="og">⋮⋮</span>'
    return (
        f'<div class="{cls}"{h}>'
        f'{drag}'
        f'<span class="{e_cls}"{e_style}>{EYE if eye else EYEOFF}</span>'
        f'<span class="oib dim"{e_style}>{lock_html}</span>'
        f'{c}'
        f'<span class="oname">{name}</span>{badge}'
        f'<span class="omore"{more_style}>⋯</span>'
        f'</div>'
    )


def outliner_panel(rows, active_chip='All', show_all_hi=True):
    chips = ['All', 'Bodies', 'Sketches', 'Construct', 'Hidden']
    chip_html = ''.join(
        f'<span class="o-chip{" on" if c == active_chip else ""}">{c}</span>' for c in chips
    )
    sa_cls = ' class="hi"' if show_all_hi else ''
    acts = f'<span>Folder</span><span>Component</span><span{sa_cls}>Show all</span>'
    return (
        '<div class="outliner-panel">'
        '<div class="oh-bar"><b>Outliner</b><span class="oh-x">✕</span></div>'
        f'<div class="o-acts">{acts}</div>'
        '<div class="o-search"><span>Search</span></div>'
        f'<div class="o-chips">{chip_html}</div>'
        f'<div class="o-list">{"".join(rows)}</div>'
        '</div>'
    )


def build_desktop_hide_show():
    rows = [
        orow('Assembly', 0, caret='▾'),
        orow('Part 1', 1, caret='▾', active=True),
        orow('Parametric Enclosure', 2, caret='▾', icon_html=PARAM_IC, tag='9 bodies'),
        orow('Bottom Panel', 3, eye=True, caret=''),
        orow('Top Panel', 3, eye=False, caret='', tag='hidden', eye_hit=True),
        orow('Boolean 1', 2, eye=False, caret='▸', tag='union'),
        orow('Mount Plate', 2, eye=True, caret=''),
        orow('Sketch 1', 2, eye=False, caret='', icon_html=SKETCH_IC),
        orow('Work Plane 1', 2, eye=False, caret='', icon_html=PLANE_IC),
    ]
    parts = [
        TRIAD,
        scene_svg(1280, 720, cx=420, cy=365, s=1.0, hide_top=True, show_plate=True),
        left_rail_live('part', 'Select'),
        right_rail_live('part', 'Select'),
        tabs('Part 1', right='Files · Outliner'),
        pill('<b>Hide / Show</b> · Eye icon toggles every object in 3D without altering selection'),
        cube_block(),
        '<div class="vp-badge" style="left:265px;top:178px">Hidden in 3D: Top Panel · Boolean 1 · Sketch 1 · Work Plane 1</div>',
        outliner_panel(rows, active_chip='All', show_all_hi=True),
        '<div class="note" style="left:580px;top:88px"><b>1</b>Crossed dimmed eye marks each hidden parametric slot, combo, sketch, plane, or body</div>',
        '<div class="note" style="left:580px;top:492px"><b>2</b>Hiding a selected body also clears its Move gizmo so hidden geometry cannot be dragged</div>',
    ]
    return page(*parts, bg='#1b1e21').replace('</style>', EXTRA_CSS + '</style>', 1)


def build_desktop_hidden_filter():
    rows = [
        orow('Assembly', 0, caret='▾'),
        orow('Part 1', 1, caret='▾', active=True),
        orow('Parametric Enclosure', 2, caret='▾', icon_html=PARAM_IC),
        orow('Top Panel', 3, eye=False, caret='', tag='hidden'),
        orow('Boolean 1', 2, eye=False, caret='▸', tag='union'),
        orow('Sketch 1', 2, eye=False, caret='', icon_html=SKETCH_IC),
        orow('Work Plane 1', 2, eye=False, caret='', icon_html=PLANE_IC),
    ]
    parts = [
        TRIAD,
        scene_svg(1280, 720, cx=420, cy=365, s=1.0, hide_top=True, show_plate=True),
        left_rail_live('part', 'Select'),
        right_rail_live('part', 'Select'),
        tabs('Part 1', right='Files · Outliner'),
        pill('<b>Hidden filter &amp; Show all</b> · Finds hidden children inside collapsed combos &amp; restores all'),
        cube_block(),
        outliner_panel(rows, active_chip='Hidden', show_all_hi=True),
        '<div class="note" style="left:580px;top:88px"><b>1</b>Show all stays enabled whenever any hidden item exists, even inside a collapsed combo</div>',
        '<div class="note" style="left:580px;top:450px"><b>2</b>Hidden chip surfaces only hidden objects &amp; their ancestor path</div>',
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
        orow('Parametric Enclosure', 2, eye=False, caret='▸', icon_html=PARAM_IC, touch=True, eye_hit=True),
        orow('Mount Plate', 2, eye=True, caret='', touch=True),
        orow('Sketch 1', 2, eye=False, caret='', icon_html=SKETCH_IC, touch=True),
    ]
    parts = [
        '<div class="crease"></div><div class="crease-tag">fold x=376</div>',
        scene_svg(752, 835, cx=190, cy=405, s=0.72, hide_all_enclosure=True, show_plate=True),
        left_rail_live('part', 'Select'),
        right_rail_live('part', 'Select'),
        tabs('Part 1', right='Files · Outliner'),
        pill('<b>Outliner</b> · 44 px eye targets on inner screen'),
        cube_block(),
        outliner_panel(rows, active_chip='All', show_all_hi=True),
        '<div class="note" style="left:92px;top:52px;max-width:255px"><b>1</b>44×44 px eye &amp; chevron targets keep right pane clear of crease x=376 and never alter selection</div>',
    ]
    return page(*parts, bg='#1b1e21').replace('</style>', css_inner + '</style>', 1)


def main():
    os.makedirs(HERE, exist_ok=True)
    files = {
        'outliner-09-hide-show-desktop.html': build_desktop_hide_show(),
        'outliner-10-hidden-filter-desktop.html': build_desktop_hidden_filter(),
        'outliner-11-hide-show-inner.html': build_inner(),
    }
    for name, html in files.items():
        with open(os.path.join(HERE, name), 'w', encoding='utf-8') as f:
            f.write(html)
    print(f'Wrote {len(files)} outliner hide/show frames in {HERE}')


if __name__ == '__main__':
    main()
