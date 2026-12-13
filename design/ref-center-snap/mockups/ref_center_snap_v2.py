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
    if mode == 'rect-upright':
        # Upright rectangular/square prism top face: dashed cross-section axes joining Left<->Right & Top<->Bottom edge midpoints
        return (
            f'<svg viewBox="0 0 {w} {h}" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none">'
            f'<g transform="translate({cx},{cy})">'
            '<polygon points="-105,-50 5,-90 105,-42 -5,-2" fill="#a8b3be" stroke="#e8eff5" stroke-width="2"/>'
            '<polygon points="-105,-50 -5,-2 -5,78 -105,30" fill="#7c8793" stroke="#dce4ec" stroke-width="1.8"/>'
            '<polygon points="-5,-2 105,-42 105,38 -5,78" fill="#64707c" stroke="#dce4ec" stroke-width="1.8"/>'
            # Invisible cross-section guides revealed on hover: Left (-55,-26)<->Right (50,-66), Top (-50,-70)<->Bottom (55,-22)
            '<line x1="-55" y1="-26" x2="50" y2="-66" stroke="#2ec4c6aa" stroke-width="1.5" stroke-dasharray="4 4"/>'
            '<line x1="-50" y1="-70" x2="55" y2="-22" stroke="#2ec4c6aa" stroke-width="1.5" stroke-dasharray="4 4"/>'
            '<circle cx="0" cy="-46" r="4" fill="none" stroke="#2ec4c6" stroke-width="2"/>'
            '<circle cx="-55" cy="-26" r="3.5" fill="#2ec4c6aa"/>'
            '<circle cx="50" cy="-66" r="3.5" fill="#2ec4c6aa"/>'
            '<circle cx="55" cy="-22" r="3.5" fill="#2ec4c6aa"/>'
            # Active cyan reticle on Midpoint (Top) (-50, -70)
            '<circle cx="-50" cy="-70" r="9" fill="none" stroke="#2ec4c6" stroke-width="2.4"/>'
            '<rect x="-55" y="-75" width="10" height="10" transform="rotate(45 -50 -70)" fill="none" stroke="#ffd166" stroke-width="1.8"/>'
            '<circle cx="-50" cy="-70" r="2.5" fill="#ffd166"/>'
            '</g></svg>'
        )
    if mode == 'rect-rotated':
        # 30 deg rotated rectangular block showing local-plane Top/Right/Bottom/Left cross-section alignment
        return (
            f'<svg viewBox="0 0 {w} {h}" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none">'
            f'<g transform="translate({cx},{cy}) rotate(-28)">'
            '<polygon points="-100,-48 10,-86 108,-38 -2,0" fill="#a8b3be" stroke="#2ec4c6" stroke-width="2"/>'
            '<polygon points="-100,-48 -2,0 -2,72 -100,24" fill="#7c8793" stroke="#dce4ec" stroke-width="1.8"/>'
            '<polygon points="-2,0 108,-38 108,34 -2,72" fill="#64707c" stroke="#dce4ec" stroke-width="1.8"/>'
            '<line x1="-51" y1="-24" x2="59" y2="-62" stroke="#2ec4c6aa" stroke-width="1.5" stroke-dasharray="4 4"/>'
            '<line x1="-45" y1="-67" x2="53" y2="-19" stroke="#2ec4c6aa" stroke-width="1.5" stroke-dasharray="4 4"/>'
            '<circle cx="4" cy="-43" r="4" fill="none" stroke="#2ec4c6" stroke-width="2"/>'
            '<circle cx="-51" cy="-24" r="3.5" fill="#2ec4c6aa"/>'
            '<circle cx="-45" cy="-67" r="3.5" fill="#2ec4c6aa"/>'
            '<circle cx="53" cy="-19" r="3.5" fill="#2ec4c6aa"/>'
            # Active reticle on local Midpoint (Right) (59, -62)
            '<circle cx="59" cy="-62" r="9" fill="none" stroke="#2ec4c6" stroke-width="2.4"/>'
            '<rect x="54" y="-67" width="10" height="10" transform="rotate(45 59 -62)" fill="none" stroke="#ffd166" stroke-width="1.8"/>'
            '<circle cx="59" cy="-62" r="2.5" fill="#ffd166"/>'
            '</g></svg>'
        )
    if mode == 'rect-inner':
        return (
            f'<svg viewBox="0 0 {w} {h}" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none">'
            f'<g transform="translate({cx},{cy})">'
            '<polygon points="-90,-44 4,-80 92,-38 -2,-2" fill="#a8b3be" stroke="#e8eff5" stroke-width="2"/>'
            '<polygon points="-90,-44 -2,-2 -2,64 -90,22" fill="#7c8793" stroke="#dce4ec" stroke-width="1.8"/>'
            '<polygon points="-2,-2 92,-38 92,28 -2,64" fill="#64707c" stroke="#dce4ec" stroke-width="1.8"/>'
            '<line x1="-46" y1="-23" x2="48" y2="-59" stroke="#2ec4c6aa" stroke-width="1.5" stroke-dasharray="4 4"/>'
            '<line x1="-43" y1="-62" x2="45" y2="-20" stroke="#2ec4c6aa" stroke-width="1.5" stroke-dasharray="4 4"/>'
            '<circle cx="1" cy="-41" r="4" fill="none" stroke="#2ec4c6" stroke-width="2"/>'
            '<circle cx="-43" cy="-62" r="3.5" fill="#2ec4c6aa"/>'
            '<circle cx="48" cy="-59" r="3.5" fill="#2ec4c6aa"/>'
            '<circle cx="45" cy="-20" r="3.5" fill="#2ec4c6aa"/>'
            # Active reticle on Midpoint (Left) (-46, -23)
            '<circle cx="-46" cy="-23" r="9" fill="none" stroke="#2ec4c6" stroke-width="2.4"/>'
            '<rect x="-51" y="-28" width="10" height="10" transform="rotate(45 -46 -23)" fill="none" stroke="#ffd166" stroke-width="1.8"/>'
            '<circle cx="-46" cy="-23" r="2.5" fill="#ffd166"/>'
            '</g></svg>'
        )
    if mode == 'sketch-rect':
        # 2D Sketch rectangle with cyan dashed cross-section axes & Face Center snap
        return (
            f'<svg viewBox="0 0 {w} {h}" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none">'
            f'<g transform="translate({cx},{cy})">'
            '<rect x="-110" y="-65" width="220" height="130" fill="#1fd1c124" stroke="#1fd1c1" stroke-width="2.2"/>'
            '<line x1="-110" y1="0" x2="110" y2="0" stroke="#2ec4c6cc" stroke-width="1.5" stroke-dasharray="4 4"/>'
            '<line x1="0" y1="-65" x2="0" y2="65" stroke="#2ec4c6cc" stroke-width="1.5" stroke-dasharray="4 4"/>'
            '<circle cx="0" cy="-65" r="3.5" fill="#2ec4c6"/>'
            '<circle cx="110" cy="0" r="3.5" fill="#2ec4c6"/>'
            '<circle cx="0" cy="65" r="3.5" fill="#2ec4c6"/>'
            '<circle cx="-110" cy="0" r="3.5" fill="#2ec4c6"/>'
            # Active center snap reticle at (0, 0)
            '<circle cx="0" cy="0" r="14" fill="none" stroke="#5cf07c" stroke-width="2"/>'
            '<circle cx="0" cy="0" r="8.5" fill="none" stroke="#2ec4c6" stroke-width="2"/>'
            '<line x1="-12" y1="0" x2="12" y2="0" stroke="#2ec4c6" stroke-width="1.6"/>'
            '<line x1="0" y1="-12" x2="0" y2="12" stroke="#2ec4c6" stroke-width="1.6"/>'
            '<circle cx="0" cy="0" r="2.6" fill="#ffd166"/>'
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


def measure_card(touch=False, hover_target='Quadrant (Top)'):
    hbtn = ' style="min-height:44px"' if touch else ''
    return (
        '<div class="sn-card">'
        '<div class="sn-hd"><b>Measure · 2 Points</b><span class="sn-badge">Snap ON</span></div>'
        '<div class="sn-chips">'
        '<span class="sn-chip">Centers</span><span class="sn-chip">Quadrants</span>'
        '<span class="sn-chip">Midpoint</span><span class="sn-chip">Face</span><span class="sn-chip">Part</span>'
        '</div>'
        '<div class="sn-row"><span>Point A</span><strong>Center (0.00, 0.00, 20.00 mm)</strong></div>'
        f'<div class="sn-row"{hbtn}><span>Hover Target</span><strong>{hover_target}</strong></div>'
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
    measure_card(hover_target='Quadrant (Right)'),
    note(385, 56, 1, 'Local basis (u, v, n) tracks rotated cylinder & tilted hole orientations', 280),
)
write(HERE, 'ref-snap-02-rotated-body-desktop', doc2)

doc3 = pg(
    snap_scene_svg(1280, 720, 'face'),
    *desk_common('Measure'),
    reticle_tag(665, 300, 'Face Center', '0.00, 0.00, 40.00 mm'),
    reticle_tag(755, 375, 'Part Center', '0.00, 0.00, 20.00 mm'),
    pill('<b>Face & Part Centers</b> · Priority: Center > Quadrant > Midpoint > Face > Part'),
    measure_card(hover_target='Face Center'),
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
    measure_card(touch=True, hover_target='Quadrant (Left)'),
    '<div class="note" style="left:410px;top:92px;max-width:240px"><b>1</b>Shared reticle & 18 px magnetic touch radius, panels left of x = 376 px fold</div>',
)))
inner_doc = inner_body.replace('</style>', CSS_INNER_SNAP + '</style>', 1)
write(HERE, 'ref-snap-04-inner-screen', inner_doc)

doc5 = pg(
    snap_scene_svg(1280, 720, 'rect-upright'),
    *desk_common('Measure'),
    reticle_tag(615, 290, 'Midpoint (Top)', '0.00, 20.00, 20.00 mm'),
    pill('<b>Square & Rectangle Cross-Section</b> · Face Center + 4 local-plane edge midpoints on hover'),
    measure_card(hover_target='Midpoint (Top)'),
    note(385, 56, 1, 'Rectangular faces reveal dashed cross-section axes and live Hover Target readout on approach', 285),
)
write(HERE, 'ref-snap-05-square-cross-desktop', doc5)

doc6 = pg(
    snap_scene_svg(1280, 720, 'rect-rotated'),
    *desk_common('Measure'),
    reticle_tag(725, 275, 'Midpoint (Right)', '17.32, 10.00, 20.00 mm'),
    pill('<b>Rotated Rectangle Local Plane</b> · Cross-section midpoints follow body & face rotation'),
    measure_card(hover_target='Midpoint (Right)'),
    note(385, 56, 1, 'Edge-aligned local frame (u, v, n) keeps Top/Right/Bottom/Left accurate on rotated boxes', 290),
)
write(HERE, 'ref-snap-06-rotated-rect-desktop', doc6)

doc7 = pg(
    snap_scene_svg(1280, 720, 'sketch-rect'),
    left_rail_live('sketch', on='Rectangle'),
    right_rail_live(on='Snap'),
    cube_block(TOP, 'Top'),
    TRIAD,
    tabs(),
    reticle_tag(665, 345, 'Snap · Face Center', '20.00, 15.00 mm'),
    pill('<b>2D Sketch Square/Rect Cross-Section</b> · Invisible center & 4 edge midpoints appear on hover'),
    note(385, 56, 1, '2D sketch rectangles & squares show dashed cyan cross-section guides on Center & Midpoints', 290),
)
write(HERE, 'ref-snap-07-sketch-rect-desktop', doc7)

inner_sq_body = inner_pg(''.join((
    snap_scene_svg(752, 835, 'rect-inner', offset_x=-20),
    left_rail_live('part', on=''),
    right_rail_live(on='Measure'),
    tabs(),
    reticle_tag(335, 388, 'Midpoint (Left)', '-20.00, 0.00, 20.00 mm'),
    '<div class="pill"><b>Square Cross-Section</b> · Touch 18 px snap radius</div>',
    '<div class="crease"></div><div class="crease-tag">fold 376 px</div>',
    measure_card(touch=True, hover_target='Midpoint (Left)'),
    '<div class="note" style="left:410px;top:92px;max-width:240px"><b>1</b>Shared rectangular cross-section reticle & live Hover Target readout left of x = 376 px fold</div>',
)))
inner_sq_doc = inner_sq_body.replace('</style>', CSS_INNER_SNAP + '</style>', 1)
write(HERE, 'ref-snap-08-square-inner-screen', inner_sq_doc)
