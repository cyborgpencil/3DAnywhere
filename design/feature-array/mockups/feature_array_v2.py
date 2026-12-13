# Feature Array / Pattern Tool mockups (desktop 1280 x 720 + inner screen 752 x 835):
# Linear hole pattern, Grid 3x2 hole pattern, Circular bolt circle, and Inner Screen layout.
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
DESIGN = os.path.abspath(os.path.join(HERE, '..', '..'))
sys.path.insert(0, os.path.join(DESIGN, 'mockup-kit'))
sys.path.insert(0, os.path.join(DESIGN, 'sketch-part-batch2', 'mockups'))

from desktop_kit import *  # noqa: F401,F403
from sketch_tools_kit import EXTRA_CSS, note  # noqa: E402
from spb2_kit import INNER_CSS, inner_pg  # noqa: E402

CSS_FA = EXTRA_CSS + '''
.fa-card{position:absolute;left:84px;top:54px;width:274px;background:#262a2ef2;backdrop-filter:blur(8px);border:1px solid var(--line);border-radius:14px;padding:11px;box-shadow:0 12px 34px #000b;color:var(--txt);font-size:12px;display:flex;flex-direction:column;gap:7px;z-index:20}
.fa-hd{display:flex;align-items:center;justify-content:space-between;gap:8px}
.fa-hd b{font-size:13.5px;font-weight:700;color:#fff}
.fa-pill{font-size:10.5px;font-weight:700;color:#2ec4c6;background:#2ec4c622;border:1px solid #2ec4c677;border-radius:99px;padding:2px 8px}
.fa-seg{display:flex;gap:3px;background:#1b1e21;padding:3px;border-radius:9px;border:1px solid var(--line)}
.fa-seg-opt{flex:1;text-align:center;padding:5px 4px;border-radius:7px;font-size:11px;font-weight:600;color:#8b939b}
.fa-seg-opt--on{background:#2ec4c62a;color:#2ec4c6;border:1px solid #2ec4c688}
.fa-chips{display:flex;flex-wrap:wrap;gap:5px}
.fa-chip{display:inline-flex;align-items:center;gap:5px;padding:4px 8px;border-radius:8px;background:#1b1e21;border:1px solid var(--line);font-size:11px;color:#d9dde1}
.fa-chip--sel{border-color:#2ec4c6;background:#2ec4c620;color:#fff}
.fa-chip-kind{font-size:9.5px;color:#9be7e8;font-weight:700;text-transform:uppercase}
.fa-row{display:flex;align-items:center;justify-content:space-between;gap:8px;background:#1b1e21;border:1px solid var(--line);border-radius:8px;padding:5px 8px;font-size:11.5px}
.fa-row strong{font-family:monospace;color:#fff}
.fa-dir-btns{display:flex;gap:4px}
.fa-dir-b{padding:3px 7px;border-radius:6px;background:#262a2e;border:1px solid var(--line);font-size:11px;color:#9ea6ae}
.fa-dir-b--on{border-color:#2ec4c6;color:#2ec4c6;background:#2ec4c622}
.fa-summary{background:#1b1e21;border-radius:8px;padding:6px 8px;font-size:11px;color:#8b939b}
.fa-summary b{color:#fff}
.fa-actions{display:flex;gap:8px;margin-top:2px}
.fa-act{flex:1;min-height:30px;border-radius:9px;border:1px solid var(--line);background:#1b1e21;color:#d9dde1;font-size:11.5px;font-weight:700;display:grid;place-items:center}
.fa-act--ok{background:#2ec4c6;color:#0e1b1c;border-color:#2ec4c6}
.crease{position:absolute;left:376px;top:0;bottom:0;width:0;border-left:1.5px dashed #ffd166aa;z-index:15}
.crease-tag{position:absolute;left:294px;bottom:62px;font-size:10px;color:#ffd166;background:#1b1e21cc;padding:2px 6px;border-radius:6px;border:1px solid #ffd16655;z-index:16}
'''


def pg(*parts, bg=LIT_BG):
    return page(*parts, bg=bg).replace('</style>', CSS_FA + '</style>', 1)


def plate_scene(w, h, mode='linear', offset_x=65):
    cx = w // 2 + offset_x
    cy = h // 2 + 10
    if mode == 'circular':
        holes = []
        import math
        for k in range(6):
            ang = math.radians(k * 60 - 90)
            hx = int(math.cos(ang) * 76)
            hy = int(math.sin(ang) * 44) - 24
            if k == 0:
                holes.append(
                    f'<ellipse cx="{hx}" cy="{hy}" rx="12" ry="7" fill="#3a4149" stroke="#e8eff5" stroke-width="1.6"/>'
                )
            else:
                holes.append(
                    f'<ellipse cx="{hx}" cy="{hy}" rx="12" ry="7" fill="#2ec4c636" stroke="#2ec4c6" stroke-width="1.8" stroke-dasharray="4 2"/>'
                )
        body = (
            '<ellipse cx="0" cy="-24" rx="135" ry="76" fill="#9da7b2" stroke="#e8eff5" stroke-width="1.8"/>'
            '<path d="M-135,-24 L-135,14 A135,76 0 0,0 135,14 L135,-24 A135,76 0 0,1 -135,-24 Z" fill="#6d7883" stroke="#e8eff5" stroke-width="1.6"/>'
            '<ellipse cx="0" cy="-24" rx="135" ry="76" fill="#aeb8c2" stroke="#e8eff5" stroke-width="1.8"/>'
            '<ellipse cx="0" cy="-24" rx="76" ry="44" fill="none" stroke="#2ec4c688" stroke-width="1.3" stroke-dasharray="5 4"/>'
            '<circle cx="0" cy="-24" r="4" fill="#ffd166"/>'
            + ''.join(holes)
        )
    else:
        rows = 2 if mode == 'grid' else 1
        cols = 3 if mode == 'grid' else 4
        holes = []
        for j in range(rows):
            for i in range(cols):
                hx = -78 + i * 50 + j * 16
                hy = -26 + j * 28 - i * 8
                if i == 0 and j == 0:
                    holes.append(
                        f'<ellipse cx="{hx}" cy="{hy}" rx="11" ry="6.5" fill="#3a4149" stroke="#e8eff5" stroke-width="1.6"/>'
                    )
                else:
                    holes.append(
                        f'<ellipse cx="{hx}" cy="{hy}" rx="11" ry="6.5" fill="#2ec4c638" stroke="#2ec4c6" stroke-width="1.8" stroke-dasharray="4 2"/>'
                    )
        body = (
            '<polygon points="-130,-35 90,-92 175,-42 -45,15" fill="#b4bec8" stroke="#e8eff5" stroke-width="1.8"/>'
            '<polygon points="-130,-35 -45,15 -45,45 -130,-5" fill="#828d98" stroke="#e8eff5" stroke-width="1.8"/>'
            '<polygon points="-45,15 175,-42 175,-12 -45,45" fill="#6b7682" stroke="#e8eff5" stroke-width="1.8"/>'
            '<line x1="-78" y1="-26" x2="72" y2="-50" stroke="#2ec4c699" stroke-width="1.5" stroke-dasharray="5 3"/>'
            + (
                '<line x1="-78" y1="-26" x2="-62" y2="2" stroke="#57ab5a" stroke-width="1.8" stroke-dasharray="4 2"/>'
                if mode == 'grid'
                else ''
            )
            + ''.join(holes)
        )
    return (
        f'<svg viewBox="0 0 {w} {h}" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2">'
        f'<g transform="translate({cx},{cy})">{body}</g>'
        '</svg>'
    )


def pattern_card(mode='linear', touch=False):
    hbtn = ' style="min-height:44px"' if touch else ''
    hseg = ' style="min-height:40px;display:flex;align-items:center;justify-content:center"' if touch else ''
    arr_tabs = ''.join(
        f'<div class="fa-seg-opt{" fa-seg-opt--on" if m == mode else ""}"{hseg}>{m.title()}</div>'
        for m in ('linear', 'grid', 'circular')
    )
    if mode == 'circular':
        fields = (
            '<div class="fa-row"><span>Axis</span><div class="fa-dir-btns"><span class="fa-dir-b">X</span><span class="fa-dir-b">Y</span><span class="fa-dir-b fa-dir-b--on">Z</span></div></div>'
            '<div class="fa-row"><span>Center</span><div class="fa-dir-btns"><span class="fa-dir-b fa-dir-b--on">Body</span><span class="fa-dir-b">Origin</span></div></div>'
            '<div class="fa-row"><span>Count</span><strong>6</strong></div>'
            '<div class="fa-row"><span>Angle</span><strong>360.0° (Total)</strong></div>'
            '<div class="fa-summary">Instances <b>6</b> · Step <b>60.0°</b></div>'
        )
    elif mode == 'grid':
        fields = (
            '<div class="fa-row"><span>Dir 1</span><div class="fa-dir-btns"><span class="fa-dir-b fa-dir-b--on">X</span><span class="fa-dir-b">Y</span><span class="fa-dir-b">Z</span></div></div>'
            '<div class="fa-row"><span>Count 1 / Spacing</span><strong>3 · 18.0 mm</strong></div>'
            '<div class="fa-row"><span>Dir 2</span><div class="fa-dir-btns"><span class="fa-dir-b">X</span><span class="fa-dir-b fa-dir-b--on">Y</span><span class="fa-dir-b">Z</span></div></div>'
            '<div class="fa-row"><span>Count 2 / Spacing</span><strong>2 · 16.0 mm</strong></div>'
            '<div class="fa-summary">Instances <b>6 (3×2)</b> · Span <b>36 × 16 mm</b></div>'
        )
    else:
        fields = (
            '<div class="fa-row"><span>Direction</span><div class="fa-dir-btns"><span class="fa-dir-b fa-dir-b--on">X</span><span class="fa-dir-b">Y</span><span class="fa-dir-b">Z</span></div></div>'
            '<div class="fa-row"><span>Count</span><strong>4</strong></div>'
            '<div class="fa-row"><span>Distance</span><strong>Spacing · 18.0 mm</strong></div>'
            '<div class="fa-summary">Copies <b>3</b> · Span <b>54.0 mm</b></div>'
        )
    return (
        '<div class="fa-card">'
        '<div class="fa-hd"><b>Feature Pattern</b><span class="fa-pill">Body 1</span></div>'
        '<div class="fa-seg">'
        f'<div class="fa-seg-opt"{hseg}>Bodies</div>'
        f'<div class="fa-seg-opt fa-seg-opt--on"{hseg}>Features</div>'
        '</div>'
        f'<div class="fa-seg">{arr_tabs}</div>'
        '<div class="fa-chips">'
        f'<div class="fa-chip fa-chip--sel"{hbtn}><span class="fa-chip-kind">Hole</span>Hole 1</div>'
        f'<div class="fa-chip"{hbtn}><span class="fa-chip-kind">Boss</span>Extrude 2</div>'
        '</div>'
        f'{fields}'
        '<div class="fa-actions">'
        f'<div class="fa-act"{hbtn}>Cancel</div>'
        f'<div class="fa-act fa-act--ok"{hbtn}>OK</div>'
        '</div>'
        '</div>'
    )


def desk_common():
    return (
        left_rail_live('part', on='Pattern'),
        right_rail_live(on='Array'),
        cube_block(OBLIQUE, 'Persp'),
        TRIAD,
        tabs(),
    )


doc1 = pg(
    plate_scene(1280, 720, 'linear'),
    *desk_common(),
    pill('<b>Feature Pattern · Linear</b> · Patterning Hole 1 (4 × 18.0 mm along +X) · Edit Hole 1 regenerates all'),
    pattern_card('linear'),
    note(390, 56, 1, 'Target switch (Bodies | Features) lets Pattern array Holes, Cuts, Bosses, or Fillets directly on their host body', 280),
)
write(HERE, 'feature-array-01-linear-holes-desktop', doc1)

doc2 = pg(
    plate_scene(1280, 720, 'grid'),
    *desk_common(),
    pill('<b>Feature Pattern · Grid</b> · 3 × 2 grid of Hole 1 on top face (18.0 mm × 16.0 mm)'),
    pattern_card('grid'),
    note(390, 56, 2, 'Grid arrangement pairs independent Dir 1 and Dir 2 counts and spacing; up to 200 total instances', 280),
)
write(HERE, 'feature-array-02-grid-holes-desktop', doc2)

doc3 = pg(
    plate_scene(1280, 720, 'circular'),
    *desk_common(),
    pill('<b>Feature Pattern · Circular</b> · 6 × Hole 1 around Body center Z-axis (bolt hole circle)'),
    pattern_card('circular'),
    note(390, 56, 3, 'Circular arrangement arrays Holes around Body center, World origin, construction axis, or clicked face normal', 280),
)
write(HERE, 'feature-array-03-circular-holes-desktop', doc3)

CSS_INNER_FA = CSS_FA + INNER_CSS + '''
.fa-card{width:262px;left:84px;top:52px}
'''
inner_body = inner_pg(''.join((
    plate_scene(752, 835, 'circular', offset_x=155),
    left_rail_live('part', on='Pattern'),
    right_rail_live(on='Array'),
    tabs(),
    '<div class="pill"><b>Feature Pattern</b> · Left of x = 376 px fold · ≥ 44 px targets</div>',
    '<div class="crease"></div><div class="crease-tag">fold 376 px</div>',
    pattern_card('circular', touch=True),
    '<div class="note" style="left:410px;top:88px;max-width:250px"><b>4</b>Feature chips, arrangement tabs, and OK/Cancel stay left of the 376 px fold with ≥ 44 px touch targets</div>',
)))
inner_doc = inner_body.replace('</style>', CSS_INNER_FA + '</style>', 1)
write(HERE, 'feature-array-04-inner-screen', inner_doc)
print('Generated 4 Feature Array HTML mockups in', HERE)
