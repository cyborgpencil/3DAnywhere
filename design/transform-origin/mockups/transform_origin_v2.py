# Transform Origin / Pivot Point mockups (desktop 1280 x 720 + inner screen 752 x 835):
# Pick Origin active w/ autosnap, Custom Corner Rotate, Custom Corner Scale + Reset, and Inner Screen layout.
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
DESIGN = os.path.abspath(os.path.join(HERE, '..', '..'))
sys.path.insert(0, os.path.join(DESIGN, 'mockup-kit'))
sys.path.insert(0, os.path.join(DESIGN, 'sketch-part-batch2', 'mockups'))

from desktop_kit import *  # noqa: F401,F403
from sketch_tools_kit import EXTRA_CSS, note  # noqa: E402
from spb2_kit import INNER_CSS, inner_pg  # noqa: E402

CSS_TX = EXTRA_CSS + '''
.tx-card{position:absolute;left:84px;top:54px;width:278px;background:#262a2ef2;backdrop-filter:blur(8px);border:1px solid var(--line);border-radius:14px;padding:12px;box-shadow:0 12px 34px #000b;color:var(--txt);font-size:12px;display:flex;flex-direction:column;gap:8px;z-index:20}
.tx-hd{display:flex;align-items:center;justify-content:space-between;gap:8px}
.tx-hd-left{display:flex;align-items:center;gap:6px}
.tx-hd b{font-size:13.5px;font-weight:700;color:#fff}
.tx-pill{font-size:10.5px;font-weight:700;color:#2ec4c6;background:#2ec4c622;border:1px solid #2ec4c677;border-radius:99px;padding:2px 8px}
.tx-close{width:24px;height:24px;border-radius:6px;border:1px solid var(--line);background:#1b1e21;color:#8b939b;display:grid;place-items:center;font-size:11px;font-weight:700}
.tx-tabs{display:grid;grid-template-columns:1fr 1fr 1fr;gap:4px;background:#1b1e21;padding:3px;border-radius:9px;border:1px solid var(--line)}
.tx-tab{text-align:center;padding:5px 0;border-radius:7px;font-size:11.5px;font-weight:600;color:#8b939b}
.tx-tab--on{background:#2ec4c62a;color:#2ec4c6;border:1px solid #2ec4c688}
.tx-origin-box{background:#1b1e21;border:1px solid var(--line);border-radius:10px;padding:8px;display:flex;flex-direction:column;gap:6px}
.tx-origin-top{display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:11px;color:#8b939b}
.tx-origin-val{font-size:11px;font-weight:700;color:#fff;font-family:monospace;background:#262a2e;border:1px solid var(--line);border-radius:6px;padding:4px 7px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tx-origin-val--custom{border-color:#ffb70388;color:#ffd166}
.tx-origin-btns{display:flex;gap:6px}
.tx-btn{flex:1;min-height:28px;border-radius:8px;border:1px solid var(--line);background:#262a2e;color:#d9dde1;font-size:11px;font-weight:700;display:inline-flex;align-items:center;justify-content:center;gap:4px}
.tx-btn--pick-on{border-color:#2ec4c6;background:#2ec4c628;color:#2ec4c6;box-shadow:0 0 0 1px #2ec4c655}
.tx-btn--amber{border-color:#ffb70388;background:#ffb70320;color:#ffd166}
.tx-btn--dis{opacity:.45}
.tx-pick-hint{font-size:10.5px;color:#9be7e8;background:#2ec4c618;border:1px dashed #2ec4c666;border-radius:7px;padding:5px 7px}
.tx-row{display:flex;align-items:center;justify-content:space-between;gap:8px;background:#1b1e21;border:1px solid var(--line);border-radius:8px;padding:6px 8px;font-size:11.5px}
.tx-row strong{font-family:monospace;color:#fff}
.tx-actions{display:flex;gap:8px;margin-top:2px}
.tx-act{flex:1;min-height:30px;border-radius:9px;border:1px solid var(--line);background:#1b1e21;color:#d9dde1;font-size:11.5px;font-weight:700;display:grid;place-items:center}
.tx-act--ok{background:#2ec4c6;color:#0e1b1c;border-color:#2ec4c6}
.sn-pill{position:absolute;transform:translate(-50%,-135%);background:#181d22f2;border:1.5px solid var(--tq);border-radius:10px;padding:5px 10px;box-shadow:0 8px 24px #000c;color:var(--txt);font-size:11.5px;display:flex;flex-direction:column;gap:2px;white-space:nowrap;z-index:22}
.sn-pill strong{color:#fff;font-size:12px;font-weight:700}
.sn-pill span{color:#9be7e8;font-size:10.5px;font-family:monospace}
.crease{position:absolute;left:376px;top:0;bottom:0;width:0;border-left:1.5px dashed #ffd166aa;z-index:15}
.crease-tag{position:absolute;left:294px;bottom:62px;font-size:10px;color:#ffd166;background:#1b1e21cc;padding:2px 6px;border-radius:6px;border:1px solid #ffd16655;z-index:16}
'''


def pg(*parts, bg=LIT_BG):
    return page(*parts, bg=bg).replace('</style>', CSS_TX + '</style>', 1)


def scene_svg(w, h, mode='pick', offset_x=0):
    cx = w // 2 + 65 + offset_x
    cy = h // 2 + 12
    box = (
        '<polygon points="-80,-45 20,-80 100,-45 0,-10" fill="#b4bec8" stroke="#e8eff5" stroke-width="1.8"/>'
        '<polygon points="-80,-45 0,-10 0,70 -80,35" fill="#828d98" stroke="#e8eff5" stroke-width="1.8"/>'
        '<polygon points="0,-10 100,-45 100,35 0,70" fill="#6b7682" stroke="#e8eff5" stroke-width="1.8"/>'
    )
    if mode == 'pick':
        # Reticle hovering front-bottom corner vertex (0, 70) + faint Selection center at (10, -5)
        extra = (
            '<circle cx="10" cy="-5" r="4.5" fill="none" stroke="#e9ecef" stroke-width="1.8"/>'
            '<line x1="10" y1="-5" x2="62" y2="-5" stroke="#e5534b" stroke-width="2.4"/>'
            '<line x1="10" y1="-5" x2="10" y2="-55" stroke="#539bf5" stroke-width="2.4"/>'
            '<line x1="10" y1="-5" x2="-30" y2="12" stroke="#57ab5a" stroke-width="2.4"/>'
            '<circle cx="0" cy="70" r="10" fill="none" stroke="#2ec4c6" stroke-width="2.4"/>'
            '<line x1="-14" y1="70" x2="14" y2="70" stroke="#2ec4c6" stroke-width="1.8"/>'
            '<line x1="0" y1="56" x2="0" y2="84" stroke="#2ec4c6" stroke-width="1.8"/>'
            '<circle cx="0" cy="70" r="3" fill="#ffd166"/>'
        )
    elif mode == 'rotate':
        # Amber custom pivot marker at (0, 70), Rotate rings centered at (0, 70), cyan rotated ghost pivoted around (0, 70)
        extra = (
            '<g transform="translate(0,70) rotate(-32)">'
            '<polygon points="0,-80 -80,-45 0,0 100,-45" fill="#2ec4c626" stroke="#2ec4c6" stroke-width="1.8" stroke-dasharray="5 3"/>'
            '<polygon points="-80,-45 0,0 0,-80" fill="none" stroke="#2ec4c688" stroke-width="1.4" stroke-dasharray="4 3"/>'
            '</g>'
            '<ellipse cx="0" cy="70" rx="58" ry="22" fill="none" stroke="#539bf5" stroke-width="2.6"/>'
            '<ellipse cx="0" cy="70" rx="22" ry="56" fill="none" stroke="#e5534b" stroke-width="2.2" opacity="0.85"/>'
            '<rect x="-7" y="63" width="14" height="14" transform="rotate(45 0 70)" fill="#ffb70344" stroke="#ffb703" stroke-width="2.2"/>'
            '<circle cx="0" cy="70" r="3.5" fill="#ffb703"/>'
        )
    else:
        # Scale outward from custom corner origin (0, 70), cyan larger ghost pinned at (0, 70)
        extra = (
            '<polygon points="-135,-105 32,-165 168,-105 0,-42" fill="#2ec4c622" stroke="#2ec4c6" stroke-width="1.8" stroke-dasharray="5 3"/>'
            '<polygon points="-135,-105 0,-42 0,70 -135,12" fill="#2ec4c618" stroke="#2ec4c6" stroke-width="1.8" stroke-dasharray="5 3"/>'
            '<polygon points="0,-42 168,-105 168,12 0,70" fill="#2ec4c618" stroke="#2ec4c6" stroke-width="1.8" stroke-dasharray="5 3"/>'
            '<line x1="0" y1="70" x2="72" y2="70" stroke="#e5534b" stroke-width="2.4"/>'
            '<rect x="66" y="64" width="11" height="11" fill="#e5534b"/>'
            '<line x1="0" y1="70" x2="0" y2="-4" stroke="#539bf5" stroke-width="2.4"/>'
            '<rect x="-5.5" y="-12" width="11" height="11" fill="#539bf5"/>'
            '<rect x="-8" y="62" width="16" height="16" fill="#ffb70333" stroke="#ffb703" stroke-width="2.2"/>'
            '<circle cx="0" cy="70" r="3.5" fill="#ffb703"/>'
        )
    return (
        f'<svg viewBox="0 0 {w} {h}" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none">'
        f'<g transform="translate({cx},{cy})">{box}{extra}</g></svg>'
    )


def transform_card(mode='move', origin_text='Selection center', pick_on=False, custom=False, values=None, touch=False):
    tabs_html = ''.join(
        f'<div class="tx-tab{" tx-tab--on" if m == mode else ""}">{m.title()}</div>'
        for m in ('move', 'rotate', 'scale')
    )
    hbtn = ' style="min-height:44px"' if touch else ''
    pick_cls = 'tx-btn tx-btn--pick-on' if pick_on else ('tx-btn tx-btn--amber' if custom else 'tx-btn')
    rst_cls = 'tx-btn' if custom else 'tx-btn tx-btn--dis'
    val_cls = 'tx-origin-val tx-origin-val--custom' if custom else 'tx-origin-val'
    pick_label = 'Picking...' if pick_on else 'Pick Origin'
    hint = '<div class="tx-pick-hint">Click any vertex, center, quadrant, or world origin · Esc cancels</div>' if pick_on else ''
    rows = values or [('X', '0.00 mm'), ('Y', '0.00 mm'), ('Z', '0.00 mm')]
    rows_html = ''.join(f'<div class="tx-row"><span>{k}</span><strong>{v}</strong></div>' for k, v in rows)
    return (
        '<div class="tx-card">'
        '<div class="tx-hd"><div class="tx-hd-left"><b>Transform</b><span class="tx-pill">Body 1</span></div>'
        '<div class="tx-close">X</div></div>'
        f'<div class="tx-tabs">{tabs_html}</div>'
        '<div class="tx-origin-box">'
        '<div class="tx-origin-top"><span>Origin</span><span>?</span></div>'
        f'<div class="{val_cls}">{origin_text}</div>'
        '<div class="tx-origin-btns">'
        f'<div class="{pick_cls}"{hbtn}>{pick_label}</div>'
        f'<div class="{rst_cls}"{hbtn}>Reset</div>'
        '</div>'
        f'{hint}'
        '</div>'
        f'{rows_html}'
        '<div class="tx-actions"><div class="tx-act">Close</div><div class="tx-act tx-act--ok">Apply</div></div>'
        '</div>'
    )


def desk_common(active='Move'):
    return (
        left_rail_live('part', on=''),
        right_rail_live(on=active),
        cube_block(OBLIQUE, 'Persp'),
        TRIAD,
        tabs(),
    )


doc1 = pg(
    scene_svg(1280, 720, 'pick'),
    *desk_common('Move'),
    '<div class="sn-pill" style="left:705px;top:418px"><strong>Vertex</strong><span>20.00, 10.00, 0.00 mm</span></div>',
    pill('<b>Transform · Origin</b> · Click Pick Origin, then any autosnap target, vertex, or world origin'),
    transform_card('move', 'Selection center', pick_on=True, custom=False),
    note(385, 56, 1, 'Shared Origin row persists across Move, Rotate, and Scale tabs; Pick Origin probes universal autosnap + vertices', 270),
)
write(HERE, 'transform-origin-01-pick-active-desktop', doc1)

doc2 = pg(
    scene_svg(1280, 720, 'rotate'),
    *desk_common('Rotate'),
    pill('<b>Transform · Rotate</b> · Rotating +45° around picked corner origin (Body stays pinned at corner)'),
    transform_card(
        'rotate',
        'Vertex · 20.00, 10.00, 0.00 mm',
        custom=True,
        values=[('Rx', '0.0°'), ('Ry', '0.0°'), ('Rz', '45.0°')],
    ),
    note(835, 340, 2, 'Distinct amber custom-pivot marker + Rotate rings move directly to picked corner; cyan ghost previews corner-anchored spin', 270),
)
write(HERE, 'transform-origin-02-custom-rotate-desktop', doc2)

doc3 = pg(
    scene_svg(1280, 720, 'scale'),
    *desk_common('Scale'),
    pill('<b>Transform · Scale</b> · Scaling 1.65× outward from custom corner origin; Reset returns to Selection center'),
    transform_card(
        'scale',
        'Corner · 20.00, 10.00, 0.00 mm',
        custom=True,
        values=[('Uniform', 'ON'), ('Sxyz', '1.65×')],
    ),
    note(835, 340, 3, 'Tab switch preserves picked custom origin while selection stays active; Reset returns pivot to Selection center', 270),
)
write(HERE, 'transform-origin-03-custom-scale-reset-desktop', doc3)

CSS_INNER_TX = CSS_TX + INNER_CSS + '''
.tx-card{width:264px;left:84px;top:52px}
'''
inner_body = inner_pg(''.join((
    scene_svg(752, 835, 'rotate', offset_x=90),
    left_rail_live('part', on=''),
    right_rail_live(on='Rotate'),
    tabs(),
    '<div class="pill"><b>Transform · Custom Origin</b> · Left of x = 376 px fold · ≥ 44 px targets</div>',
    '<div class="crease"></div><div class="crease-tag">fold 376 px</div>',
    transform_card(
        'rotate',
        'Corner · 20.00, 10.00, 0.00 mm',
        custom=True,
        values=[('Rx', '0.0°'), ('Ry', '0.0°'), ('Rz', '45.0°')],
        touch=True,
    ),
    '<div class="note" style="left:410px;top:92px;max-width:240px"><b>4</b>Pick Origin and Reset use ≥ 44 px touch targets and fit cleanly left of the fold</div>',
)))
inner_doc = inner_body.replace('</style>', CSS_INNER_TX + '</style>', 1)
write(HERE, 'transform-origin-04-inner-screen', inner_doc)
print('Generated 4 HTML mockups in', HERE)
