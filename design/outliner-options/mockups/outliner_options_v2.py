# Outliner options mockups: desktop (1280 x 720) and inner screen (752 x 835).
# Generates outliner-01-desktop-options.html and outliner-02-inner-screen-options.html.
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'mockup-kit'))
from desktop_kit import *  # noqa: F401,F403

EXTRA_CSS = '''
.outliner-panel{position:absolute;right:84px;top:54px;width:308px;display:flex;flex-direction:column;background:#262a2ef0;backdrop-filter:blur(8px);border:1px solid var(--line);border-radius:16px;box-shadow:0 10px 28px #000a;color:var(--txt);font-size:12px}
.oh-bar{display:flex;align-items:center;justify-content:space-between;padding:10px 12px 6px;border-bottom:1px solid var(--line)}
.oh-bar b{font-size:13px;font-weight:700}
.oh-x{width:24px;height:24px;display:flex;align-items:center;justify-content:center;border-radius:7px;color:var(--dim);background:#1b1e21aa;font-size:12px}
.o-acts{display:flex;gap:5px;padding:8px 8px 0}
.o-acts span{flex:1;text-align:center;font-size:11px;padding:5px 4px;border-radius:8px;border:1px solid var(--line);background:#1b1e2188;color:var(--txt);font-weight:600}
.o-search{margin:6px 8px 0;height:28px;border:1px solid var(--tq);border-radius:8px;background:#141619;display:flex;align-items:center;justify-content:space-between;padding:0 8px;color:var(--txt);font-size:11.5px}
.o-clear{width:18px;height:18px;border-radius:9px;background:#2b3036;color:var(--dim);display:flex;align-items:center;justify-content:center;font-size:10px}
.o-chips{display:flex;flex-wrap:wrap;gap:4px;padding:6px 8px 4px}
.o-chip{font-size:10.5px;padding:3px 7px;border-radius:99px;border:1px solid var(--line);background:#1b1e2188;color:var(--dim);font-weight:600}
.o-chip.on{border-color:var(--tq);background:#2ec4c61f;color:var(--tq)}
.o-list{padding:4px 8px 10px;display:flex;flex-direction:column;gap:2px}
.orow-m{display:flex;align-items:center;gap:2px;min-height:28px;border-radius:7px;padding:0 4px}
.orow-m.sel{background:#1fd1c124;outline:1px solid #2ec4c666}
.orow-m.fold-drop{background:#2ec4c61a;border:1px dashed var(--tq)}
.o-drop-line{height:2px;background:var(--tq);border-radius:2px;margin:1px 10px 1px 28px;box-shadow:0 0 6px var(--tq)}
.og{width:12px;color:#6c757e;font-size:10px;letter-spacing:-2px;text-align:center;flex:none}
.ocaret{width:14px;color:var(--dim);font-size:10px;text-align:center;flex:none}
.oib{width:22px;height:22px;display:flex;align-items:center;justify-content:center;color:var(--txt);flex:none}
.oib.dim{color:#6f7780}
.oib.locked{color:#ffd166}
.oib svg{width:13px;height:13px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.oname{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px}
.otag{font-size:9.5px;padding:1px 5px;border-radius:99px;background:var(--tq);color:#0d1f20;font-weight:700;flex:none}
.omore{width:22px;height:22px;display:flex;align-items:center;justify-content:center;border-radius:6px;color:var(--dim);font-weight:700;flex:none;background:#1b1e2188}
.omore.on{color:var(--tq);border:1px solid #2ec4c688}
.rmenu{position:absolute;width:214px;background:#262a2ef8;border:1px solid var(--line);border-radius:12px;padding:5px;box-shadow:0 12px 30px #000c;font-size:12px;z-index:20}
.rm-item{height:29px;display:flex;align-items:center;justify-content:space-between;padding:0 10px;border-radius:7px;color:var(--txt)}
.rm-item.hov{background:#2ec4c622;color:var(--tq)}
.rm-item.danger{color:#ff6b6b}
.rm-item span{color:var(--dim);font-size:11px}
.rm-sep{height:1px;background:var(--line);margin:3px 6px}
.note{position:absolute;font-size:11px;color:#0d1f20;background:#ffd166;border-radius:10px;padding:6px 10px;box-shadow:0 3px 10px #0009;max-width:250px;line-height:1.35}
.note b{display:inline-flex;width:17px;height:17px;border-radius:9px;background:#0d1f20;color:#ffd166;align-items:center;justify-content:center;font-size:10px;margin-right:5px}
.crease{position:absolute;left:376px;top:0;bottom:0;width:0;border-left:1.5px dashed #ffd166aa}
.crease-tag{position:absolute;left:294px;bottom:58px;font-size:10px;color:#ffd166;background:#1b1e21cc;padding:2px 6px;border-radius:6px;border:1px solid #ffd16655}
.lpring{position:absolute;width:54px;height:54px;border-radius:99px;border:3px solid var(--tq);box-shadow:0 0 14px #2ec4c688;background:#2ec4c618}
'''

EYE = '<svg viewBox="0 0 24 24"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12"/><circle cx="12" cy="12" r="2.5"/></svg>'
EYEOFF = '<svg viewBox="0 0 24 24"><path d="M3 3l18 18"/><path d="M10.5 5.2A10 10 0 0 1 22 12s-1.7 3-4.6 5.1M6.6 6.7C3.8 8.7 2 12 2 12s4 7 10 7c1.6 0 3.1-.4 4.4-1"/></svg>'
UNLOCK = '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.5-2"/></svg>'
LOCK = '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>'
FOLD_IC = '<svg viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>'
BODY_IC = '<svg viewBox="0 0 24 24"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/></svg>'
SKETCH_IC = '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 16l8-8"/></svg>'
COMP_IC = '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="12" cy="12" r="3"/></svg>'


def orow(name, depth, icon, eye=True, locked=False, caret='', sel=False, fold_drop=False, active=False, more_on=False, touch=False):
    cls = 'orow-m' + (' sel' if sel else '') + (' fold-drop' if fold_drop else '')
    h = ' style="min-height:42px;padding-left:%dpx"' % (4 + 10 * depth) if touch else ' style="padding-left:%dpx"' % (4 + 12 * depth)
    c = f'<span class="ocaret">{caret}</span>' if caret else '<span class="ocaret"></span>'
    e_cls = 'oib' if eye else 'oib dim'
    l_cls = 'oib locked' if locked else 'oib dim'
    tag = '<span class="otag">Active</span>' if active else ''
    return (
        f'<div class="{cls}"{h}>'
        f'<span class="og">⋮⋮</span>{c}'
        f'<span class="{e_cls}">{EYE if eye else EYEOFF}</span>'
        f'<span class="{l_cls}">{LOCK if locked else UNLOCK}</span>'
        f'<span class="oib">{icon}</span>'
        f'<span class="oname">{name}</span>{tag}'
        f'<span class="omore{" on" if more_on else ""}">⋯</span>'
        f'</div>'
    )


def row_menu(x, y, touch=False):
    def item(label, shortcut='', cls=''):
        sc = f'<span>{shortcut}</span>' if (shortcut and not touch) else ''
        h = ' style="height:38px;font-size:12.5px"' if touch else ''
        return f'<div class="rm-item {cls}"{h}>{label}{sc}</div>'
    return (
        f'<div class="rmenu" style="left:{x}px;top:{y}px">'
        + item('Hide')
        + item('Lock')
        + item('Isolate')
        + '<div class="rm-sep"></div>'
        + item('Move up')
        + item('Move down')
        + '<div class="rm-sep"></div>'
        + item('Rename', 'F2')
        + item('Duplicate')
        + item('Move to…')
        + '<div class="rm-sep"></div>'
        + item('Delete', 'Del', 'danger hov')
        + '</div>'
    )


def build_desktop():
    rows = [
        orow('Part 1', 0, COMP_IC, caret='▾', active=True),
        orow('Mount Group', 1, FOLD_IC, caret='▾', fold_drop=True),
        '<div class="o-drop-line"></div>',
        orow('Plate Body', 2, BODY_IC, sel=True),
        orow('Flange Rib', 2, BODY_IC, locked=True),
        orow('Base Profile', 1, SKETCH_IC, eye=False, more_on=True),
    ]
    panel = (
        '<div class="outliner-panel">'
        '<div class="oh-bar"><b>Outliner</b><span class="oh-x">✕</span></div>'
        '<div class="o-acts"><span>Show all</span><span>Add folder</span><span>New component</span></div>'
        '<div class="o-search"><span>plate</span><span class="o-clear">✕</span></div>'
        '<div class="o-chips">'
        '<span class="o-chip on">All</span><span class="o-chip">Bodies</span>'
        '<span class="o-chip">Sketches</span><span class="o-chip">Construct</span><span class="o-chip">Hidden</span>'
        '</div>'
        f'<div class="o-list">{"".join(rows)}</div>'
        '</div>'
    )
    parts = [
        part_svg('lit'),
        TRIAD,
        left_rail_live('part', 'Split'),
        right_rail_live('part', 'Select'),
        tabs('Part 1', right='Files · Bracket'),
        pill('<b>Outliner</b> · Right-click or ⋯ opens row menu'),
        cube_block(),
        panel,
        row_menu(658, 224, touch=False),
        '<div class="note" style="left:610px;top:92px"><b>1</b>Search clear (✕), type filter chips, and collapse carets (▾ / ▸)</div>',
        '<div class="note" style="left:610px;top:518px"><b>2</b>Viewport-clamped row menu flips above bottom rows; never clips Delete or Rename</div>',
    ]
    html = page(*parts, bg='#1b1e21').replace('</style>', EXTRA_CSS + '</style>', 1)
    return html


def build_inner():
    css_inner = EXTRA_CSS + '''
    .canvas{width:752px;height:835px}
    .rail{top:10px;bottom:58px;width:68px;padding:6px 0;gap:3px;border-radius:14px}
    .rail.l{left:8px}.rail.r{right:8px}
    .btn{width:64px;height:48px;font-size:10.5px}
    .tabs{left:8px;right:8px;bottom:8px;height:44px}
    .pill{top:10px;font-size:11.5px;padding:5px 12px}
    .outliner-panel{right:82px;top:52px;width:286px}
    .o-chip{padding:4px 7px;font-size:10.5px}
    .oib,.omore{width:28px;height:36px}
    .og{width:10px}
    .ocaret{width:12px}
    .cubewrap{right:92px;bottom:62px;transform:scale(.76);transform-origin:100% 100%}
    '''
    rows = [
        orow('Part 1', 0, COMP_IC, caret='▾', active=True, touch=True),
        orow('Mount Group', 1, FOLD_IC, caret='▸', touch=True),
        orow('Plate Body', 1, BODY_IC, sel=True, more_on=True, touch=True),
        orow('Base Sketch', 1, SKETCH_IC, locked=True, touch=True),
    ]
    panel = (
        '<div class="outliner-panel">'
        '<div class="oh-bar"><b>Outliner</b><span class="oh-x" style="width:34px;height:34px">✕</span></div>'
        '<div class="o-acts"><span>Show all</span><span>+ Folder</span><span>+ Comp</span></div>'
        '<div class="o-search" style="height:34px"><span>Search…</span><span class="o-clear">✕</span></div>'
        '<div class="o-chips">'
        '<span class="o-chip on">All</span><span class="o-chip">Bodies</span>'
        '<span class="o-chip">Sketches</span><span class="o-chip">Construct</span><span class="o-chip">Hidden</span>'
        '</div>'
        f'<div class="o-list">{"".join(rows)}</div>'
        '</div>'
    )
    parts = [
        part_svg('lit', c=(220, 420), s=3.2),
        left_rail_live('part', 'Select'),
        right_rail_live('part', 'Select'),
        tabs('Part 1', right='Files'),
        pill('<b>Inner screen</b> · Right-half Outliner + long-press menu'),
        '<div class="crease"></div><div class="crease-tag">Crease x=376</div>',
        panel,
        '<div class="lpring" style="left:502px;top:276px"></div>',
        row_menu(416, 404, touch=True),
        '<div class="note" style="left:88px;top:110px"><b>1</b>Outliner fits right of x=376 crease; all row controls &amp; ⋯ remain inside bounds</div>',
        '<div class="note" style="left:88px;top:210px"><b>2</b>450 ms touch hold opens full menu with 44 px targets and no key badges</div>',
    ]
    html = page(*parts, bg='#1b1e21').replace('</style>', css_inner + '</style>', 1)
    return html


if __name__ == '__main__':
    write(HERE, 'outliner-01-desktop-options', build_desktop())
    write(HERE, 'outliner-02-inner-screen-options', build_inner())
