# Sketch Anywhere (Phase A) mockups: desktop 1280 x 720 + inner screen 752 x 835.
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
DESIGN = os.path.abspath(os.path.join(HERE, '..', '..'))
sys.path.insert(0, os.path.join(DESIGN, 'mockup-kit'))
sys.path.insert(0, os.path.join(DESIGN, 'sketch-part-batch2', 'mockups'))

from desktop_kit import *  # noqa: F401,F403
from sketch_tools_kit import EXTRA_CSS, note  # noqa: E402
from spb2_kit import INNER_CSS, inner_pg  # noqa: E402

CSS_SA = EXTRA_CSS + '''
.sa-strip{position:absolute;top:52px;left:50%;transform:translateX(-50%);z-index:18;display:flex;align-items:center;gap:8px;padding:5px 10px;border-radius:10px;background:#1c1f24eb;border:1px solid #3a3f46;box-shadow:0 8px 24px #0007;font-size:11.5px;color:var(--txt);white-space:nowrap}
.sa-strip strong{color:#fff}
.sa-sbtn{display:inline-flex;align-items:center;justify-content:center;min-height:24px;padding:2px 8px;border-radius:6px;border:1px solid #3a3f46;background:#1a1d21;color:var(--txt);font-size:11px;font-weight:600}
.sa-sbtn--accent{border-color:#2ec4c688;color:#2ec4c6}
.sa-flyout{position:absolute;left:82px;top:372px;width:196px;background:#262a2ef7;border:1px solid var(--line);border-radius:12px;padding:6px;box-shadow:0 10px 28px #000b;display:flex;flex-direction:column;gap:2px;z-index:24;font-size:12px}
.sa-fitem{display:flex;align-items:center;justify-content:space-between;padding:6px 9px;border-radius:8px;color:var(--txt)}
.sa-fitem--hov{background:#2ec4c622;color:#2ec4c6;font-weight:600}
.sa-fitem span.sc{color:var(--dim);font-size:11px}
.sa-picker{position:absolute;left:84px;top:92px;width:248px;background:#262a2ef5;border:1px solid var(--line);border-radius:14px;padding:12px;box-shadow:0 12px 32px #000b;z-index:22;display:flex;flex-direction:column;gap:8px;font-size:12px}
.sa-picker h3{margin:0;font-size:13px;color:#fff}
.sa-psec{font-size:10px;font-weight:700;letter-spacing:.6px;color:var(--dim)}
.sa-prow{display:flex;gap:6px}
.sa-pbtn{flex:1;padding:6px 8px;border-radius:8px;background:#1b1e21;border:1px solid var(--line);color:var(--txt);font-size:11.5px;text-align:center}
.sa-pbtn--on{border-color:#2ec4c6;color:#2ec4c6;background:#2ec4c61a}
.crease{position:absolute;left:376px;top:0;bottom:0;width:0;border-left:1.5px dashed #ffd166aa;z-index:15}
.crease-tag{position:absolute;left:294px;bottom:62px;font-size:10px;color:#ffd166;background:#1b1e21cc;padding:2px 6px;border-radius:6px;border:1px solid #ffd16655;z-index:16}
'''


def pg(*parts, bg=LIT_BG):
    return page(*parts, bg=bg).replace('</style>', CSS_SA + '</style>', 1)


def scene_svg(w, h, mode='face', offset_x=50):
    cx = w // 2 + offset_x
    cy = h // 2 + 12
    ghost = 'fill-opacity="0.30" stroke="#a6b3bf" stroke-width="1.5"'
    body1 = (
        f'<polygon points="-150,-30 -10,-72 70,-26 -70,16" fill="#9da8b3" {ghost}/>'
        f'<polygon points="-150,-30 -70,16 -70,58 -150,12" fill="#717c87" {ghost}/>'
        f'<polygon points="-70,16 70,-26 70,16 -70,58" fill="#5e6873" {ghost}/>'
    )
    body2 = (
        f'<polygon points="90,-45 190,-75 245,-43 145,-13" fill="#9da8b3" {ghost}/>'
        f'<polygon points="90,-45 145,-13 145,25 90,-7" fill="#717c87" {ghost}/>'
        f'<polygon points="145,-13 245,-43 245,-5 145,25" fill="#5e6873" {ghost}/>'
    )
    other_sketch = '<polygon points="-120,70 -30,44 25,76 -65,102" fill="none" stroke="#85d8da" stroke-opacity="0.55" stroke-width="1.5" stroke-dasharray="4 3"/>'
    if mode == 'face':
        target = (
            '<polygon points="-150,-30 -10,-72 70,-26 -70,16" fill="#2ec4c636" stroke="#2ec4c6" stroke-width="2.2"/>'
            '<circle cx="-40" cy="-28" r="5" fill="#2ec4c6" stroke="#fff" stroke-width="1.5"/>'
            '<line x1="-40" y1="-28" x2="20" y2="-45" stroke="#2ec4c6" stroke-width="2" stroke-dasharray="5 3"/>'
        )
    elif mode == 'ground':
        target = (
            '<polygon points="-170,65 180,65 235,105 -115,105" fill="#2ec4c626" stroke="#2ec4c6" stroke-width="1.8" stroke-dasharray="6 3"/>'
            '<circle cx="15" cy="84" r="5" fill="#2ec4c6" stroke="#fff" stroke-width="1.5"/>'
        )
    else:
        target = (
            '<polygon points="-150,-30 -10,-72 70,-26 -70,16" fill="#2ec4c622" stroke="#2ec4c6aa" stroke-width="1.6"/>'
        )
    return (
        f'<svg viewBox="0 0 {w} {h}" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2">'
        f'<g transform="translate({cx},{cy})">{other_sketch}{body1}{body2}{target}</g>'
        '</svg>'
    )


def part_sketch_flyout(top_px=398, left_px=82, touch=False):
    hstyle = ' style="min-height:44px"' if touch else ''
    rows = [
        ('Line', 'L', True),
        ('Rectangle', 'R', False),
        ('Circle', 'C', False),
        ('Arc', 'A', False),
        ('Node', 'N', False),
        ('Polygon', '', False),
        ('Ellipse', '', False),
        ('Spline', 'S', False),
    ]
    items = ''.join(
        f'<div class="sa-fitem{" sa-fitem--hov" if hov else ""}"{hstyle}><span>{lbl}</span><span class="sc">{sc}</span></div>'
        for lbl, sc, hov in rows
    )
    return f'<div class="sa-flyout" style="left:{left_px}px;top:{top_px}px">{items}</div>'


def sa_strip(text, btn_label='Pick plane…', touch=False):
    cls = 'sa-sbtn sa-sbtn--accent'
    h = ' style="min-height:44px;padding:0 12px"' if touch else ''
    dock = 'left:84px;transform:none;max-width:284px;flex-wrap:wrap;white-space:normal' if touch else ''
    style_attr = f' style="{dock}"' if dock else ''
    return (
        f'<div class="sa-strip"{style_attr}>'
        f'<span>Sketch plane · <strong>{text}</strong></span>'
        f'<div class="{cls}"{h}>{btn_label}</div>'
        '</div>'
    )


doc1 = pg(
    scene_svg(1280, 720, 'face'),
    left_rail_live('sketch', on='Line'),
    right_rail_live(),
    cube_block(OBLIQUE, 'Persp'),
    TRIAD,
    tabs(),
    pill('<b>Sketch · Auto plane</b> · Hovering <b>Extrude 1 · top face</b> · Click/tap to start Line'),
    sa_strip('Extrude 1 · top face', 'Pick plane…'),
    note(390, 96, 1, 'Entering Sketch keeps all bodies, other sketches, and planes visible (dimmed 30% ghost, pickable)', 290),
    note(720, 96, 2, 'First tap sets the plane from pointer: any object face -> existing plane -> ground -> camera view plane', 295),
)
write(HERE, 'sketch-anywhere-01-auto-face-desktop', doc1)

picker = (
    '<div class="sa-picker">'
    '<h3>Change sketch plane</h3>'
    '<div class="sa-psec">BASE PLANE</div>'
    '<div class="sa-prow"><div class="sa-pbtn">XY</div><div class="sa-pbtn">XZ</div><div class="sa-pbtn">YZ</div></div>'
    '<div class="sa-pbtn">View plane (camera)</div>'
    '<div class="sa-psec">FACE OR PLANE</div>'
    '<div class="sa-pbtn sa-pbtn--on">Selected face · Part 2 · top face</div>'
    '<div class="sa-pbtn">Plane 1 (offset 15 mm)</div>'
    '</div>'
)
doc2 = pg(
    scene_svg(1280, 720, 'ground'),
    left_rail_live('sketch', on='Rectangle'),
    right_rail_live(),
    cube_block(OBLIQUE, 'Persp'),
    TRIAD,
    tabs(),
    pill('<b>Change plane</b> · Pick a face on any object, base/construction plane, or View plane'),
    sa_strip('Ground (XY)', 'Change…'),
    picker,
    note(360, 96, 1, 'Ground grid (XY) or camera-facing View plane used when not over a face/plane; Change… remains 1 click away', 300),
)
write(HERE, 'sketch-anywhere-02-ground-and-view-desktop', doc2)

doc3 = pg(
    scene_svg(1280, 720, 'part'),
    left_rail_live('part', on='More'),
    right_rail_live(),
    cube_block(OBLIQUE, 'Persp'),
    TRIAD,
    tabs(),
    pill('<b>Part</b> · Pick a tool from <b>Sketch</b> (or press L/R/C/A/N) to sketch on any surface'),
    part_sketch_flyout(top_px=316, left_px=82),
    note(100, 120, 1, 'Sketch anytime: starting any sketch tool from Part mode enters Sketch Anywhere with no setup dialog', 300),
)
write(HERE, 'sketch-anywhere-03-part-sketch-anytime-desktop', doc3)

CSS_INNER_SA = CSS_SA + INNER_CSS + '''
.mlabel{font-size:9.5px;letter-spacing:.6px;text-transform:uppercase;color:var(--dim);font-weight:700;margin:2px 0 2px 4px;align-self:flex-start}
.spacer{flex:1}
.sep{width:38px;height:1px;background:var(--line);margin:2px 0}
.sa-flyout{width:196px}
.sa-strip{z-index:20}
'''
inner_body = inner_pg(''.join((
    scene_svg(752, 835, 'face', offset_x=30),
    left_rail_live('part'),
    right_rail_live(),
    tabs(),
    pill('<b>Sketch · Auto plane</b> · Tap any face or plane'),
    sa_strip('Extrude 1 · top face', 'Pick plane…', touch=True),
    part_sketch_flyout(top_px=340, left_px=84, touch=True),
    '<div class="crease"></div><div class="crease-tag">x = 376 px fold</div>',
)))
doc4 = inner_body.replace('</style>', CSS_INNER_SA + '</style>', 1)
write(HERE, 'sketch-anywhere-04-inner-screen', doc4)
