# Global right rail: the same tools stay on the rail in Part, Sketch, and 3D Sketch.
# Disabled tools keep their slot and show a reason tooltip.
# Usage:
#   python design/global-rail/mockups/global_rail_v2.py
#   python design/mockup-kit/render_v2.py --size 1280x720 --scale 1 design/global-rail/mockups/global-rail-0{1,2,3}-*-desktop.html
#   python design/mockup-kit/render_v2.py --size 752x835 --scale 3 design/global-rail/mockups/global-rail-0{4,5,6}-*-inner.html
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'mockup-kit'))
from desktop_kit import (  # noqa: E402
    I,
    LIT_BG,
    OBLIQUE,
    TRIAD,
    cube_block,
    left_rail_live,
    page,
    part_svg,
    pill,
    right_slider,
    tabs,
    write,
)

ALIGN_ICON = '<path d="M4 5v14"/><path d="M7.5 7h12.5v4h-12.5z"/><path d="M7.5 13h8.5v4h-8.5z"/>'
ICONS = dict(I)
ICONS['align'] = ALIGN_ICON

# Order is the live rail order. Disabled tools stay in these slots.
RAIL = (
    ('sel', 'Select'),
    ('spl', 'Spline'),
    ('move', 'Move'),
    ('rot', 'Rotate'),
    ('scale', 'Scale'),
    ('array', 'Array'),
    ('align', 'Align'),
    ('meas', 'Measure'),
)

BOTTOM = (
    ('snap', 'Snap'),
    ('show', 'Show'),
    ('undo', 'Undo'),
    ('redo', 'Redo'),
    ('gear', 'Settings'),
)

# scene -> tools that are disabled, and the tooltip drawn on that button
SCENES = {
    'part': {
        'pill': 'Bracket · Part 1 · Select',
        'left': 'part',
        'off': {
            'Spline': 'Spline: Sketch mode only',
            'Move': 'Move (G): select a solid first',
            'Rotate': 'Rotate: select a solid first',
            'Scale': 'Scale: select a solid first',
            'Align': 'Align: create at least 2 bodies first',
            'Redo': 'Redo (Ctrl+Y): nothing to redo',
        },
        'tips': {
            'Spline': 'Spline: Sketch mode only',
            'Align': 'Align: create at least 2 bodies first',
        },
    },
    'sketch': {
        'pill': 'Bracket · Sketch 1 · Select',
        'left': 'sketch',
        'off': {
            'Scale': 'Scale: select a solid first',
            'Redo': 'Redo (Ctrl+Y): nothing to redo',
        },
        'tips': {'Align': 'Align sketch geometry to an edge'},
    },
    'sketch3d': {
        'pill': 'Bracket · 3D Sketch 1 · Select',
        'left': 'sketch',
        'off': {
            'Scale': 'Scale: select a solid first',
            'Redo': 'Redo (Ctrl+Y): nothing to redo',
        },
        'tips': {'Align': 'Align sketch geometry to an edge'},
    },
}

RAIL_CSS = '''
.rail.r .btn{height:40px}
.rail.r .slot{position:relative;width:62px}
.rail.r .tip{position:absolute;right:70px;top:2px;z-index:30}
.units{width:62px;height:28px;border:1px solid var(--tq);border-radius:9px;display:grid;grid-template-columns:1fr 1fr;padding:2px;gap:2px;background:var(--bg)}
.units span{display:flex;align-items:center;justify-content:center;border-radius:6px;font-size:11px;font-weight:700;color:var(--dim)}
.units span.on{background:#2ec4c622;color:var(--tq)}
.s3d{position:absolute;left:420px;top:250px;font-size:12px;color:var(--tq);font-weight:700}
'''

INNER_CSS = '''
:root{--bg:#1b1e21;--panel:#262a2e;--line:#3a4046;--txt:#d9dde1;--dim:#8b939b;--tq:#2ec4c6}
*{box-sizing:border-box;margin:0;padding:0}
body{width:752px;height:835px;overflow:hidden;background:radial-gradient(ellipse at 50% 40%, #2a3036 0%, #17191c 100%);font-family:Inter,Roboto,"Segoe UI",sans-serif;color:var(--txt)}
.crease{position:absolute;left:376px;top:0;bottom:0;border-left:1px dashed #ffd16688}
.tag{position:absolute;left:88px;top:48px;font-size:11px;color:#ffd166;background:#1b1e21cc;border:1px solid #ffd16655;border-radius:6px;padding:3px 6px;max-width:270px}
.pill{position:absolute;left:50%;transform:translateX(-50%);top:12px;background:#262a2ef0;border:1px solid var(--line);border-radius:12px;padding:7px 14px;font-size:12px;white-space:nowrap}
.pill b{color:var(--tq)}
.rail{position:absolute;top:10px;bottom:56px;width:68px;background:var(--panel);border:1px solid var(--line);border-radius:18px;padding:6px 0;display:flex;flex-direction:column;align-items:center;gap:3px}
.rail.r{right:10px}
.btn,.slot .btn{width:56px;min-height:44px;height:44px;border-radius:12px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;font-size:11px;color:var(--txt)}
.btn svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.btn.on{border:1.5px solid var(--tq);background:#2ec4c622;color:var(--tq)}
.btn.off{opacity:.45}
.slot{position:relative;width:56px}
.sep{width:40px;height:1px;background:var(--line);margin:2px 0;flex:none}
.spacer{flex:1}
.tip{position:absolute;right:64px;top:4px;background:#0f1113;border:1px solid var(--line);color:var(--txt);font-size:11px;padding:5px 8px;border-radius:7px;white-space:nowrap;z-index:5}
.units{width:56px;min-height:44px;height:44px;border:1px solid var(--tq);border-radius:9px;display:grid;grid-template-columns:1fr 1fr;padding:3px;gap:2px;background:var(--bg)}
.units span{display:flex;align-items:center;justify-content:center;border-radius:6px;font-size:11px;font-weight:700;color:var(--dim)}
.units span.on{background:#2ec4c622;color:var(--tq)}
.s3d{position:absolute;left:430px;top:280px;color:var(--tq);font-size:13px;font-weight:700}
.sdot{position:absolute;top:6px;right:8px;width:6px;height:6px;border-radius:3px;background:#5cf07c}
'''


def _btn(key, label, off, tips):
    cls = 'off' if label in off else ('on' if label == 'Select' else '')
    icon = f'<svg viewBox="0 0 24 24">{ICONS[key]}</svg>'
    button = f'<div class="btn {cls}">{icon}{label}</div>'
    if label not in tips:
        return button
    return f'<div class="slot">{button}<div class="tip">{tips[label]}</div></div>'


def units():
    return '<div class="units"><span class="on">mm</span><span>in</span></div>'


def rail_html(scene_id):
    scene = SCENES[scene_id]
    off = scene['off']
    tips = scene['tips']
    top = ''.join(_btn(k, label, off, tips) for k, label in RAIL)
    snap = _btn('snap', 'Snap', off, tips).replace('Snap', 'Snap<span class="sdot"></span>', 1)
    show = _btn('show', 'Show', off, tips)
    undo = _btn('undo', 'Undo', off, tips)
    redo = _btn('redo', 'Redo', off, tips)
    gear = _btn('gear', 'Settings', off, tips)
    return (
        '<div class="rail r">'
        + top
        + '<div class="sep"></div>'
        + snap
        + show
        + units()
        + '<div class="spacer"></div><div class="sep"></div>'
        + undo
        + redo
        + '<div class="sep"></div>'
        + gear
        + '</div>'
    )


def desktop(scene_id):
    scene = SCENES[scene_id]
    mark = '<div class="s3d">3D Sketch · XY / XZ / YZ</div>' if scene_id == 'sketch3d' else ''
    return page(
        part_svg('lit', OBLIQUE),
        left_rail_live(scene['left'], on=''),
        rail_html(scene_id),
        right_slider(),
        cube_block(OBLIQUE, 'Persp'),
        TRIAD,
        pill(scene['pill']),
        tabs('Part 1') if scene_id == 'part' else tabs('Sketch 1', extra=('Sketch 1',)),
        mark,
        bg=LIT_BG,
    ).replace('</style>', RAIL_CSS + '</style>', 1)


def inner(scene_id):
    scene = SCENES[scene_id]
    mark = '<div class="s3d">3D Sketch</div>' if scene_id == 'sketch3d' else ''
    body = (
        f'<div class="crease"></div><div class="tag">fold · rail is right of x = 384</div>'
        f'{pill(scene["pill"])}{rail_html(scene_id)}{mark}'
    )
    return (
        '<!doctype html><html><head><meta charset="utf-8"><style>'
        + INNER_CSS
        + '</style></head><body>'
        + body
        + '</body></html>'
    )


def main():
    frames = (
        ('global-rail-01-part-desktop', desktop('part')),
        ('global-rail-02-sketch-desktop', desktop('sketch')),
        ('global-rail-03-3d-sketch-desktop', desktop('sketch3d')),
        ('global-rail-04-part-inner', inner('part')),
        ('global-rail-05-sketch-inner', inner('sketch')),
        ('global-rail-06-3d-sketch-inner', inner('sketch3d')),
    )
    for name, html in frames:
        write(HERE, name, html)


if __name__ == '__main__':
    main()
