# Outliner selection (orange outline, group select-all, persistent hidden ghost) & double-tap Look at mockups.
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
DESIGN = os.path.abspath(os.path.join(HERE, '..', '..'))
sys.path.insert(0, os.path.join(DESIGN, 'mockup-kit'))

from desktop_kit import *  # noqa: F401,F403

EXTRA_CSS = '''
.outliner-panel{position:absolute;right:84px;top:54px;width:308px;display:flex;flex-direction:column;background:#262a2ef0;backdrop-filter:blur(8px);border:1px solid var(--line);border-radius:16px;box-shadow:0 10px 28px #000a;color:var(--txt);font-size:12px;z-index:22}
.oh-bar{display:flex;align-items:center;gap:6px;padding:10px 12px 6px;border-bottom:1px solid var(--line)}
.oh-bar b{font-size:13px;font-weight:700;flex:1}
.oh-sel-pill{font-size:10.5px;font-weight:700;color:#1a1204;background:#ff9f1c;border-radius:99px;padding:2px 8px;white-space:nowrap}
.oh-x{width:24px;height:24px;display:flex;align-items:center;justify-content:center;border-radius:7px;color:var(--dim);background:#1b1e21aa;font-size:12px}
.o-acts{display:flex;gap:5px;padding:8px 8px 0}
.o-acts span{flex:1;text-align:center;font-size:11px;padding:5px 4px;border-radius:8px;border:1px solid var(--line);background:#1b1e2188;color:var(--txt);font-weight:600}
.o-search{margin:6px 8px 0;height:28px;border:1px solid var(--line);border-radius:8px;background:#141619;display:flex;align-items:center;justify-content:space-between;padding:0 8px;color:var(--dim);font-size:11.5px}
.o-chips{display:flex;flex-wrap:wrap;gap:4px;padding:6px 8px 4px}
.o-chip{font-size:10.5px;padding:3px 7px;border-radius:99px;border:1px solid var(--line);background:#1b1e2188;color:var(--dim);font-weight:600}
.o-chip.on{border-color:var(--tq);background:#2ec4c61f;color:var(--tq)}
.o-list{padding:4px 8px 10px;display:flex;flex-direction:column;gap:2px;max-height:300px;overflow:hidden}
.orow-m{display:flex;align-items:center;gap:2px;min-height:30px;border-radius:7px;padding:0 4px}
.orow-m.sel{background:rgba(255,159,28,0.20);box-shadow:inset 3px 0 0 #ff9f1c}
.orow-m.sel .oname{color:#fff7e8;font-weight:600}
.orow-m.ghost-sel{background:rgba(255,159,28,0.13);box-shadow:inset 3px 0 0 #ff9f1c}
.orow-m.ghost-sel .oname{color:#ffd8a0;font-weight:600}
.orow-m.dimmed .oname{color:#8e969f}
.og{width:12px;color:#6c757e;font-size:10px;letter-spacing:-2px;text-align:center;flex:none}
.ocaret{width:14px;color:var(--dim);font-size:10px;text-align:center;flex:none}
.oib{width:22px;height:22px;display:flex;align-items:center;justify-content:center;color:var(--txt);flex:none}
.oib.dim{color:#6f7780}
.oib svg{width:13px;height:13px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.osel-dot{width:6px;height:6px;border-radius:50%;background:#ff9f1c;box-shadow:0 0 6px rgba(255,159,28,0.9);flex:none;margin:0 4px 0 2px}
.oname{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px}
.otag{font-size:9.5px;padding:1px 5px;border-radius:99px;background:var(--tq);color:#0d1f20;font-weight:700;flex:none;margin-right:3px}
.oghost-tag{font-size:9.5px;padding:1px 5px;border-radius:99px;background:rgba(255,159,28,0.22);border:1px solid #ff9f1c88;color:#ffbe6b;font-weight:700;flex:none;margin-right:3px}
.omore{width:22px;height:22px;display:flex;align-items:center;justify-content:center;border-radius:6px;color:var(--dim);font-weight:700;flex:none;background:#1b1e2188}
.note{position:absolute;font-size:11px;color:#0d1f20;background:#ffd166;border-radius:10px;padding:6px 10px;box-shadow:0 3px 10px #0009;max-width:270px;line-height:1.35;z-index:25}
.note b{display:inline-flex;width:17px;height:17px;border-radius:9px;background:#0d1f20;color:#ffd166;align-items:center;justify-content:center;font-size:10px;margin-right:5px}
.crease{position:absolute;left:376px;top:0;bottom:0;width:0;border-left:1.5px dashed #ffd166aa;z-index:15}
.crease-tag{position:absolute;left:294px;bottom:58px;font-size:10px;color:#ffd166;background:#1b1e21cc;padding:2px 6px;border-radius:6px;border:1px solid #ffd16655;z-index:16}
.vp-badge{position:absolute;padding:4px 10px;border-radius:99px;background:#1b1e21e6;border:1px solid #ff9f1c;color:#ffbe6b;font-size:11px;font-weight:600;box-shadow:0 4px 12px #0008;z-index:20}
'''

EYE = '<svg viewBox="0 0 24 24"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12"/><circle cx="12" cy="12" r="2.5"/></svg>'
EYEOFF = '<svg viewBox="0 0 24 24"><path d="M3 3l18 18"/><path d="M10.5 5.2A10 10 0 0 1 22 12s-1.7 3-4.6 5.1M6.6 6.7C3.8 8.7 2 12 2 12s4 7 10 7c1.6 0 3.1-.4 4.4-1"/></svg>'
UNLOCK = '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.5-2"/></svg>'


def bodies_svg(w, h, cx=430, cy=360, s=1.0, b1='sel', b2='sel', b3='off', aim=False):
    def box(tx, ty, bw, bh, mode):
        x0, y0 = tx - bw, ty - bh
        if mode == 'ghost':
            return (
                f'<polygon points="{x0},{y0} {x0+bw*1.4},{y0-bh*0.65} {x0+bw*2.4},{y0-bh*0.15} {x0+bw},{y0+bh*0.5}" '
                'fill="rgba(255,159,28,0.09)" stroke="#ff9f1c" stroke-width="2.4" stroke-dasharray="6 4"/>'
                f'<polygon points="{x0},{y0} {x0+bw},{y0+bh*0.5} {x0+bw},{y0+bh*1.25} {x0},{y0+bh*0.75}" '
                'fill="rgba(255,159,28,0.08)" stroke="#ff9f1c" stroke-width="2.2" stroke-dasharray="6 4"/>'
                f'<polygon points="{x0+bw},{y0+bh*0.5} {x0+bw*2.4},{y0-bh*0.15} {x0+bw*2.4},{y0+bh*0.6} {x0+bw},{y0+bh*1.25}" '
                'fill="rgba(255,159,28,0.08)" stroke="#ff9f1c" stroke-width="2.2" stroke-dasharray="6 4"/>'
            )
        if mode == 'off':
            return ''
        stroke = '#ff9f1c' if mode == 'sel' else '#22272b'
        sw = '3.2' if mode == 'sel' else '1.5'
        top_fill = '#ced4da' if mode == 'sel' else '#aeb6bf'
        left_fill = '#9aa3ad' if mode == 'sel' else '#7d858e'
        right_fill = '#b4bcc5' if mode == 'sel' else '#939ba4'
        return (
            f'<polygon points="{x0},{y0} {x0+bw*1.4},{y0-bh*0.65} {x0+bw*2.4},{y0-bh*0.15} {x0+bw},{y0+bh*0.5}" '
            f'fill="{top_fill}" stroke="{stroke}" stroke-width="{sw}" stroke-linejoin="round"/>'
            f'<polygon points="{x0},{y0} {x0+bw},{y0+bh*0.5} {x0+bw},{y0+bh*1.25} {x0},{y0+bh*0.75}" '
            f'fill="{left_fill}" stroke="{stroke}" stroke-width="{sw}" stroke-linejoin="round"/>'
            f'<polygon points="{x0+bw},{y0+bh*0.5} {x0+bw*2.4},{y0-bh*0.15} {x0+bw*2.4},{y0+bh*0.6} {x0+bw},{y0+bh*1.25}" '
            f'fill="{right_fill}" stroke="{stroke}" stroke-width="{sw}" stroke-linejoin="round"/>'
        )

    aim_svg = ''
    if aim:
        aim_svg = (
            '<line x1="-110" y1="15" x2="10" y2="-15" stroke="#ff9f1c99" stroke-width="1.5" stroke-dasharray="4 4"/>'
            '<line x1="130" y1="-45" x2="10" y2="-15" stroke="#ff9f1c99" stroke-width="1.5" stroke-dasharray="4 4"/>'
            '<circle cx="-110" cy="15" r="4" fill="#ff9f1c"/>'
            '<circle cx="130" cy="-45" r="4" fill="#ff9f1c"/>'
            '<circle cx="10" cy="-15" r="10" fill="none" stroke="#2ec4c6" stroke-width="2.2"/>'
            '<circle cx="10" cy="-15" r="3.5" fill="#2ec4c6"/>'
            '<line x1="-8" y1="-15" x2="28" y2="-15" stroke="#2ec4c6" stroke-width="1.5"/>'
            '<line x1="10" y1="-33" x2="10" y2="3" stroke="#2ec4c6" stroke-width="1.5"/>'
        )

    return (
        f'<svg viewBox="0 0 {w} {h}" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2">'
        f'<g transform="translate({cx},{cy}) scale({s})">'
        f'{box(-170, -10, 68, 44, b1)}'
        f'{box(60, -70, 56, 38, b2)}'
        f'{box(-40, 68, 52, 34, b3)}'
        f'{aim_svg}'
        f'</g></svg>'
    )


def orow(name, depth, eye=True, caret='', sel=False, ghost_sel=False, vp_dot=False, active=False, touch=False):
    cls = 'orow-m'
    if ghost_sel:
        cls += ' ghost-sel'
    elif sel:
        cls += ' sel'
    if not eye:
        cls += ' dimmed'
    pad = (4 + 8 * depth) if touch else (4 + 12 * depth)
    h = f' style="min-height:44px;padding-left:{pad}px"' if touch else f' style="padding-left:{pad}px"'
    c = f'<span class="ocaret">{caret}</span>' if caret else '<span class="ocaret"></span>'
    e_cls = 'oib' if eye else 'oib dim'
    dot = '<span class="osel-dot"></span>' if vp_dot else ''
    tag = '<span class="otag">Active</span>' if active else ''
    gtag = '<span class="oghost-tag">Ghost</span>' if ghost_sel else ''
    return (
        f'<div class="{cls}"{h}>'
        f'<span class="og">⋮⋮</span>{c}'
        f'<span class="{e_cls}">{EYE if eye else EYEOFF}</span>'
        f'<span class="oib dim">{UNLOCK}</span>'
        f'{dot}<span class="oname">{name}</span>{gtag}{tag}'
        f'<span class="omore">⋯</span>'
        f'</div>'
    )


def outliner_panel(rows, sel_count):
    pill_html = f'<span class="oh-sel-pill">{sel_count} selected</span>' if sel_count > 0 else ''
    return (
        '<div class="outliner-panel">'
        f'<div class="oh-bar"><b>Outliner</b>{pill_html}<span class="oh-x">✕</span></div>'
        '<div class="o-acts"><span>Folder</span><span>Component</span><span>Show all</span></div>'
        '<div class="o-search"><span>Search</span></div>'
        '<div class="o-chips">'
        '<span class="o-chip on">All</span><span class="o-chip">Bodies</span>'
        '<span class="o-chip">Sketches</span><span class="o-chip">Construct</span><span class="o-chip">Hidden</span>'
        '</div>'
        f'<div class="o-list">{"".join(rows)}</div>'
        '</div>'
    )


def pg(*parts, bg='#1b1e21'):
    return page(*parts, bg=bg).replace('</style>', EXTRA_CSS + '</style>', 1)


def frame_orange_outline_desktop():
    rows = [
        orow('Part 1', 0, caret='▾', active=True),
        orow('Bracket Group', 1, caret='▾', sel=True, vp_dot=True),
        orow('Base Plate', 2, sel=True, vp_dot=True),
        orow('Mount Arm', 2, sel=True, vp_dot=True),
        orow('Spare Spacer', 1, eye=True),
    ]
    return pg(
        TRIAD,
        bodies_svg(1280, 720, cx=425, cy=365, s=1.05, b1='sel', b2='sel', b3='plain'),
        left_rail_live('part', 'Select'),
        right_rail_live('part', 'Select'),
        tabs('Part 1', right='Files · Bracket'),
        pill('<b>Outliner selection</b> · Group selects all &amp; draws orange #ff9f1c outlines'),
        cube_block(),
        '<div class="vp-badge" style="left:210px;top:212px">Group selected: Base Plate + Mount Arm</div>',
        outliner_panel(rows, sel_count=3),
        '<div class="note" style="left:594px;top:92px"><b>1</b>Selecting Bracket Group selects every object inside it</div>',
        '<div class="note" style="left:594px;top:510px"><b>2</b>Each selected body gets a crisp orange #ff9f1c outline</div>',
    )


def frame_hidden_ghost_desktop():
    rows = [
        orow('Part 1', 0, caret='▾', active=True),
        orow('Base Plate', 1, eye=True),
        orow('Hidden Bracket', 1, eye=False, ghost_sel=True, vp_dot=True),
        orow('Mount Arm', 1, eye=True),
    ]
    return pg(
        TRIAD,
        bodies_svg(1280, 720, cx=425, cy=365, s=1.05, b1='plain', b2='ghost', b3='off'),
        left_rail_live('part', 'Select'),
        right_rail_live('part', 'Select'),
        tabs('Part 1', right='Files · Bracket'),
        pill('<b>Hidden object selected</b> · Persistent ghost outline (eye stays off, no timer)'),
        cube_block(),
        '<div class="vp-badge" style="left:415px;top:196px">Ghost outline (still hidden)</div>',
        outliner_panel(rows, sel_count=1),
        '<div class="note" style="left:594px;top:92px"><b>1</b>Eye stays off — Hidden Bracket is NOT unhidden</div>',
        '<div class="note" style="left:594px;top:510px"><b>2</b>Ghost outline stays until unhidden or selection changes</div>',
    )


def frame_double_tap_lookat_desktop():
    rows = [
        orow('Part 1', 0, caret='▾', active=True),
        orow('Mount Group', 1, caret='▾', sel=True, vp_dot=True),
        orow('Base Plate', 2, sel=True, vp_dot=True),
        orow('Mount Arm', 2, sel=True, vp_dot=True),
    ]
    return pg(
        TRIAD,
        bodies_svg(1280, 720, cx=425, cy=365, s=1.05, b1='sel', b2='sel', b3='off', aim=True),
        left_rail_live('part', 'Select'),
        right_rail_live('part', 'Select'),
        tabs('Part 1', right='Files · Bracket'),
        pill('<b>Looking at Mount Group</b> · Double-tap aims at average of bounding-box centers'),
        cube_block(),
        '<div class="vp-badge" style="left:368px;top:312px;border-color:#2ec4c6;color:#7ef2f3">Avg center target</div>',
        outliner_panel(rows, sel_count=3),
        '<div class="note" style="left:594px;top:92px"><b>1</b>Double-tap row (single, multi-select, or group) runs Look at</div>',
        '<div class="note" style="left:594px;top:510px"><b>2</b>Multi-object aim = average of individual bounding-box centers</div>',
    )


def frame_inner_screen():
    css_inner = EXTRA_CSS + '''
    .canvas{width:752px;height:835px}
    .rail{top:10px;bottom:58px;width:68px;padding:6px 0;gap:3px;border-radius:14px}
    .rail.l{left:8px}.rail.r{right:8px}
    .btn{width:64px;height:48px;font-size:10.5px}
    .tabs{left:8px;right:8px;bottom:8px;height:44px}
    .pill{top:10px;font-size:11px;padding:5px 12px}
    .outliner-panel{right:82px;top:52px;width:284px}
    .o-chip{padding:6px 9px;font-size:10.5px}
    .oib,.omore{width:30px;height:38px}
    .og{display:none}
    .cubewrap{right:92px;bottom:62px;transform:scale(.76);transform-origin:100% 100%}
    '''
    rows = [
        orow('Part 1', 0, caret='▾', active=True, touch=True),
        orow('Mount Group', 1, caret='▾', sel=True, vp_dot=True, touch=True),
        orow('Base Plate', 2, sel=True, vp_dot=True, touch=True),
        orow('Hidden Arm', 2, eye=False, ghost_sel=True, vp_dot=True, touch=True),
    ]
    return page(
        bodies_svg(752, 835, cx=205, cy=435, s=0.76, b1='sel', b2='ghost', b3='off', aim=True),
        left_rail_live('part', 'Select'),
        right_rail_live('part', 'Select'),
        tabs('Part 1', right='Files'),
        pill('<b>Looking at Mount Group</b> · Orange outline &amp; ghost'),
        '<div class="crease"></div><div class="crease-tag">Crease x=376</div>',
        outliner_panel(rows, sel_count=3),
        '<div class="note" style="left:86px;top:116px"><b>1</b>Right half (x &ge; 386), 44 px targets</div>',
        '<div class="note" style="left:86px;top:206px"><b>2</b>Double-tap selects group + ghost hidden &amp; aims Look at</div>',
        bg='#1b1e21',
    ).replace('</style>', css_inner + '</style>', 1)


if __name__ == '__main__':
    write(HERE, 'outliner-sel-01-orange-outline-desktop', frame_orange_outline_desktop())
    write(HERE, 'outliner-sel-02-hidden-ghost-desktop', frame_hidden_ghost_desktop())
    write(HERE, 'outliner-sel-03-double-tap-lookat-desktop', frame_double_tap_lookat_desktop())
    write(HERE, 'outliner-sel-04-inner-screen', frame_inner_screen())
