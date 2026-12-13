# Universal Reference Autosnap (desktop 1280 x 720 + inner screen 752 x 835):
# Circle Center + 4 local-plane Quadrants (Top/Right/Bottom/Left), Midpoint, Face Center, and Part Center.
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
DESIGN = os.path.abspath(os.path.join(HERE, '..', '..'))
sys.path.insert(0, os.path.join(DESIGN, 'mockup-kit'))
sys.path.insert(0, os.path.join(DESIGN, 'sketch-part-batch2', 'mockups'))

from desktop_kit import *  # noqa: F401,F403
from sketch_tools_kit import EXTRA_CSS, note  # noqa: E402
from spb2_kit import INNER_CSS, inner_pg  # noqa: E402

CSS_SNAP = EXTRA_CSS + '''
.sn-pill{position:absolute;transform:translate(-50%,-135%);background:#181d22f2;border:1.5px solid var(--tq);border-radius:10px;padding:5px 10px;box-shadow:0 8px 24px #000c;color:var(--txt);font-size:11.5px;display:flex;flex-direction:column;gap:2px;white-space:nowrap;z-index:22}
.sn-pill strong{color:#fff;font-size:12px;font-weight:700}
.sn-pill span{color:#9be7e8;font-size:10.5px;font-family:monospace}
.sn-card{position:absolute;left:84px;bottom:54px;width:274px;background:#262a2ef2;backdrop-filter:blur(8px);border:1px solid var(--line);border-radius:14px;padding:12px;box-shadow:0 12px 34px #000b;color:var(--txt);font-size:12px;display:flex;flex-direction:column;gap:8px;z-index:20}
.sn-hd{display:flex;align-items:center;justify-content:space-between;gap:8px}
.sn-hd b{font-size:13.5px;font-weight:700}
.sn-badge{font-size:10.5px;font-weight:700;color:#0d1f20;background:var(--tq);border-radius:99px;padding:2px 8px}
.sn-chips{display:flex;flex-wrap:wrap;gap:5px}
.sn-chip{min-height:28px;padding:4px 9px;border-radius:8px;border:1px solid var(--tq);background:#2ec4c622;color:var(--tq);font-size:11px;font-weight:700;display:inline-flex;align-items:center}
.sn-row{background:#1b1e21;border:1px solid var(--line);border-radius:9px;padding:7px 9px;display:flex;justify-content:space-between;align-items:center;font-size:11.5px}
.sn-row strong{color:#fff}
.crease{position:absolute;left:376px;top:0;bottom:0;width:0;border-left:1.5px dashed #ffd166aa;z-index:15}
.crease-tag{position:absolute;left:294px;bottom:62px;font-size:10px;color:#ffd166;background:#1b1e21cc;padding:2px 6px;border-radius:6px;border:1px solid #ffd16655;z-index:16}
'''


def pg(*parts, bg=LIT_BG):
    return page(*parts, bg=bg).replace('</style>', CSS_SNAP + '</style>', 1)


def reticle_tag(x, y, title, coords):
    return (
        f'<div class="sn-pill" style="left:{x}px;top:{y}px">'
        f'<strong>{title}</strong><span>{coords}</span></div>'
    )


def snap_scene_svg(w, h, mode='upright', offset_x=0):
    cx = w // 2 + 25 + offset_x
    cy = h // 2 + 5
    if mode == 'upright':
        # Cylinder with top circular edge: dashed invisible cross-section axes + glowing Quadrant (Top) & faint Center
        return (
            f'<svg viewBox="0 0 {w} {h}" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none">'
            f'<g transform="translate({cx},{cy})">'
            '<path d="M-85,-30 L-85,70 A85,32 0 0,0 85,70 L85,-30 Z" fill="#7c8793" stroke="#dce4ec" stroke-width="1.8"/>'
            '<ellipse cx="0" cy="-30" rx="85" ry="32" fill="#a8b3be" stroke="#e8eff5" stroke-width="2"/>'
            # Local-plane subtle cross-section quadrant guides & dots
            '<line x1="-85" y1="-30" x2="85" y2="-30" stroke="#2ec4c688" stroke-width="1.4" stroke-dasharray="4 4"/>'
            '<line x1="0" y1="-62" x2="0" y2="2" stroke="#2ec4c688" stroke-width="1.4" stroke-dasharray="4 4"/>'
            '<circle cx="0" cy="-30" r="4.5" fill="none" stroke="#2ec4c6" stroke-width="2"/>'
            '<circle cx="0" cy="-30" r="1.8" fill="#2ec4c6"/>'
            '<circle cx="85" cy="-30" r="3.5" fill="#2ec4c6aa"/>'
            '<circle cx="0" cy="2" r="3.5" fill="#2ec4c6aa"/>'
            '<circle cx="-85" cy="-30" r="3.5" fill="#2ec4c6aa"/>'
            # Active snap reticle on Top quadrant (0, -62)
            '<circle cx="0" cy="-62" r="9" fill="none" stroke="#2ec4c6" stroke-width="2.4"/>'
            '<line x1="-13" y1="-62" x2="13" y2="-62" stroke="#2ec4c6" stroke-width="1.8"/>'
            '<line x1="0" y1="-75" x2="0" y2="-49" stroke="#2ec4c6" stroke-width="1.8"/>'
            '<circle cx="0" cy="-62" r="3" fill="#ffd166"/>'
            '</g></svg>'
        )
    if mode == 'rotated':
        # 45 deg tilted cylinder showing rotated local-plane quadrants
        return (
            f'<svg viewBox="0 0 {w} {h}" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none">'
            f'<g transform="translate({cx},{cy}) rotate(-32)">'
            '<path d="M-78,-35 L-78,65 A78,30 0 0,0 78,65 L78,-35 Z" fill="#7c8793" stroke="#dce4ec" stroke-width="1.8"/>'
            '<ellipse cx="0" cy="-35" rx="78" ry="30" fill="#a8b3be" stroke="#2ec4c6" stroke-width="2"/>'
            '<line x1="-78" y1="-35" x2="78" y2="-35" stroke="#2ec4c6aa" stroke-width="1.5" stroke-dasharray="4 4"/>'
            '<line x1="0" y1="-65" x2="0" y2="-5" stroke="#2ec4c6aa" stroke-width="1.5" stroke-dasharray="4 4"/>'
            '<circle cx="0" cy="-35" r="4" fill="#2ec4c6"/>'
            '<circle cx="0" cy="-65" r="3.5" fill="#2ec4c6aa"/>'
            '<circle cx="0" cy="-5" r="3.5" fill="#2ec4c6aa"/>'
            '<circle cx="-78" cy="-35" r="3.5" fill="#2ec4c6aa"/>'
            # Active snap reticle on local Right quadrant (78, -35)
            '<circle cx="78" cy="-35" r="9" fill="none" stroke="#2ec4c6" stroke-width="2.4"/>'
            '<rect x="73" y="-40" width="10" height="10" transform="rotate(45 78 -35)" fill="none" stroke="#ffd166" stroke-width="1.8"/>'
            '<circle cx="78" cy="-35" r="2.5" fill="#ffd166"/>'
            '</g></svg>'
        )
    # face & part center on box
    return (
        f'<svg viewBox="0 0 {w} {h}" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none">'
        f'<g transform="translate({cx},{cy})">'
        '<polygon points="-95,-55 0,-90 95,-55 0,-20" fill="#b4bec8" stroke="#e8eff5" stroke-width="1.8"/>'
        '<polygon points="-95,-55 0,-20 0,70 -95,35" fill="#828d98" stroke="#e8eff5" stroke-width="1.8"/>'
        '<polygon points="0,-20 95,-55 95,35 0,70" fill="#6b7682" stroke="#e8eff5" stroke-width="1.8"/>'
        # Face center diamond on Top face (0, -55) + Part center crosshair inside (0, -10)
        '<rect x="-6" y="-61" width="12" height="12" transform="rotate(45 0 -55)" fill="#2ec4c633" stroke="#2ec4c6" stroke-width="2.2"/>'
        '<circle cx="0" cy="-55" r="2.5" fill="#ffd166"/>'
        '<circle cx="0" cy="-10" r="8" fill="none" stroke="#ffd166aa" stroke-width="1.6" stroke-dasharray="3 3"/>'
        '<circle cx="0" cy="-10" r="2.5" fill="#ffd166"/>'
        '</g></svg>'
    )


def measure_card(touch=False):
    hbtn = ' style="min-height:44px"' if touch else ''
    return (
        '<div class="sn-card">'
        '<div class="sn-hd"><b>Measure · 2 Points</b><span class="sn-badge">Snap ON</span></div>'
        '<div class="sn-chips">'
        '<span class="sn-chip">Centers</span><span class="sn-chip">Quadrants</span>'
        '<span class="sn-chip">Midpoint</span><span class="sn-chip">Face</span><span class="sn-chip">Part</span>'
        '</div>'
        '<div class="sn-row"><span>Point A</span><strong>Center (0.00, 0.00, 20.00 mm)</strong></div>'
        f'<div class="sn-row"{hbtn}><span>Hover Target</span><strong>Quadrant (Top)</strong></div>'
        '</div>'
    )


def desk_common(active='Measure'):
    return (
        left_rail_live('part', on=''),
        right_rail_live(on=active),
        cube_block(OBLIQUE, 'Persp'),
        TRIAD,
        tabs(),
    )


doc1 = pg(
    snap_scene_svg(1280, 720, 'upright'),
    *desk_common('Measure'),
    reticle_tag(665, 290, 'Quadrant (Top)', '0.00, 15.00, 20.00 mm'),
    pill('<b>Reference Autosnap</b> · Invisible circle quadrants appear on hover'),
    measure_card(),
    note(385, 56, 1, 'Circle Center + 4 invisible local-plane Quadrants appear only on hover', 270),
)
write(HERE, 'ref-snap-01-circle-quadrants-desktop', doc1)

doc2 = pg(
    snap_scene_svg(1280, 720, 'rotated'),
    *desk_common('Measure'),
    reticle_tag(720, 275, 'Quadrant (Right)', '10.61, 10.61, 24.14 mm'),
    pill('<b>Rotated Body Local Plane</b> · 0/90/180/270 deg quadrants stay coplanar with tilted face'),
    measure_card(),
    note(385, 56, 1, 'Local basis (u, v, n) tracks rotated cylinder & tilted hole orientations', 280),
)
write(HERE, 'ref-snap-02-rotated-body-desktop', doc2)

doc3 = pg(
    snap_scene_svg(1280, 720, 'face'),
    *desk_common('Measure'),
    reticle_tag(665, 300, 'Face Center', '0.00, 0.00, 40.00 mm'),
    reticle_tag(755, 375, 'Part Center', '0.00, 0.00, 20.00 mm'),
    pill('<b>Face & Part Centers</b> · Priority: Center > Quadrant > Midpoint > Face > Part'),
    measure_card(),
    note(385, 540, 1, 'Shared provider used by Measure, Align, Move/Rotate/Scale, Hole, and Sketch', 290),
)
write(HERE, 'ref-snap-03-face-part-center-desktop', doc3)

CSS_INNER_SNAP = CSS_SNAP + INNER_CSS + '''
.sn-card{width:264px;left:84px;bottom:62px}
'''
inner_body = inner_pg(''.join((
    snap_scene_svg(752, 835, 'upright', offset_x=-20),
    left_rail_live('part', on=''),
    right_rail_live(on='Measure'),
    tabs(),
    reticle_tag(290, 390, 'Quadrant (Left)', '-15.00, 0.00, 20.00 mm'),
    '<div class="pill"><b>Reference Autosnap</b> · Touch 18 px magnetic radius</div>',
    '<div class="crease"></div><div class="crease-tag">fold 376 px</div>',
    measure_card(touch=True),
    '<div class="note" style="left:410px;top:92px;max-width:240px"><b>1</b>Shared reticle & 18 px magnetic touch radius, panels left of x = 376 px fold</div>',
)))
inner_doc = inner_body.replace('</style>', CSS_INNER_SNAP + '</style>', 1)
write(HERE, 'ref-snap-04-inner-screen', inner_doc)
