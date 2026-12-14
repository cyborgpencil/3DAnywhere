# Face-picked sketch Move + Extrude follow mockups: desktop 1280 x 720 + inner screen 752 x 835.
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
DESIGN = os.path.abspath(os.path.join(HERE, '..', '..'))
sys.path.insert(0, os.path.join(DESIGN, 'mockup-kit'))
sys.path.insert(0, os.path.join(DESIGN, 'sketch-part-batch2', 'mockups'))

from desktop_kit import *  # noqa: F401,F403
from sketch_tools_kit import EXTRA_CSS, note  # noqa: E402
from spb2_kit import INNER_CSS, inner_pg  # noqa: E402

CSS_SFM = EXTRA_CSS + '''
.sfm-card{position:absolute;left:84px;top:72px;width:246px;background:#262a2ef5;border:1px solid var(--line);border-radius:14px;padding:12px;box-shadow:0 12px 32px #000b;z-index:22;display:flex;flex-direction:column;gap:8px;font-size:12px;color:var(--txt)}
.sfm-card h3{margin:0;font-size:13px;color:#fff;display:flex;justify-content:space-between;align-items:center}
.sfm-row{display:flex;align-items:center;justify-content:space-between;gap:8px}
.sfm-lbl{color:var(--dim);font-size:11px;min-width:58px}
.sfm-val{flex:1;background:#1a1d21;border:1px solid var(--line);border-radius:8px;padding:6px 9px;color:#fff;font-size:11.5px;text-align:right;font-variant-numeric:tabular-nums}
.sfm-val--on{border-color:#2ec4c6}
.sfm-chips{display:flex;gap:4px;flex:1}
.sfm-chip{flex:1;text-align:center;padding:6px 6px;border-radius:8px;background:#1a1d21;border:1px solid var(--line);font-size:11px;color:var(--txt)}
.sfm-chip--on{background:#2ec4c622;border-color:#2ec4c6;color:#2ec4c6;font-weight:600}
.sfm-acts{display:flex;gap:8px;margin-top:4px}
.sfm-btn{flex:1;min-height:32px;border-radius:9px;border:1px solid var(--line);background:#1b1e21;color:var(--txt);font-weight:600;display:flex;align-items:center;justify-content:center}
.sfm-btn--ok{background:#2ec4c6;color:#081617;border-color:#2ec4c6}
.crease{position:absolute;left:376px;top:0;bottom:0;width:0;border-left:1.5px dashed #ffd166aa;z-index:15}
.crease-tag{position:absolute;left:294px;bottom:62px;font-size:10px;color:#ffd166;background:#1b1e21cc;padding:2px 6px;border-radius:6px;border:1px solid #ffd16655;z-index:16}
'''


def pg(*parts, bg=LIT_BG):
    return page(*parts, bg=bg).replace('</style>', CSS_SFM + '</style>', 1)


def scene_svg(w, h, offset_x=60):
    cx = w // 2 + offset_x
    cy = h // 2 + 12
    # L-bracket body in the background (with zero ghost disc on its top face)
    bracket = (
        '<polygon points="-170,-12 40,-68 95,-36 -115,20" fill="#707a84" stroke="#aab5c0" stroke-width="1.3"/>'
        '<polygon points="-170,-12 -115,20 -115,48 -170,16" fill="#545d66" stroke="#8b96a2" stroke-width="1.2"/>'
        '<polygon points="-115,20 95,-36 95,-8 -115,48" fill="#464f57" stroke="#8b96a2" stroke-width="1.2"/>'
        '<circle cx="-75" cy="-14" r="4" fill="#2c333a" stroke="#9da8b3" stroke-width="1"/>'
        '<circle cx="15" cy="-38" r="4" fill="#2c333a" stroke="#9da8b3" stroke-width="1"/>'
    )
    # Dashed origin guide from former face pick to moved sketch position
    guide = (
        '<line x1="-45" y1="-22" x2="115" y2="38" stroke="#ffd166" stroke-opacity="0.7" stroke-width="1.5" stroke-dasharray="5 4"/>'
        '<circle cx="-45" cy="-22" r="3.5" fill="none" stroke="#ffd166" stroke-opacity="0.75" stroke-width="1.4"/>'
    )
    # Moved sketch + single Extrude preview cylinder + depth handle at moved location only
    moved_extrude = (
        '<ellipse cx="115" cy="38" rx="22" ry="34" fill="#2ec4c644" stroke="#2ec4c6" stroke-width="2"/>'
        '<path d="M 115,4 L 145,4 A 22,34 0 0,1 145,72 L 115,72 Z" fill="#2ec4c636" stroke="#2ec4c6" stroke-width="1.8"/>'
        '<ellipse cx="145" cy="38" rx="22" ry="34" fill="#2ec4c652" stroke="#6ee7e9" stroke-width="2.2"/>'
        '<line x1="145" y1="38" x2="185" y2="38" stroke="#2ec4c6" stroke-width="2"/>'
        '<circle cx="185" cy="38" r="7" fill="#0b1416" stroke="#2ec4c6" stroke-width="2.4"/>'
    )
    return (
        f'<svg viewBox="0 0 {w} {h}" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2">'
        f'<g transform="translate({cx},{cy})">{bracket}{guide}{moved_extrude}</g>'
        '</svg>'
    )


def extrude_card(touch=False):
    bh = ' style="min-height:44px"' if touch else ''
    return (
        '<div class="sfm-card">'
        '<h3><span>Extrude</span><span style="font-size:11px;color:#2ec4c6">Detached free</span></h3>'
        '<div class="sfm-row"><span class="sfm-lbl">Profile</span><div class="sfm-val sfm-val--on">Sketch 6 · 1 of 1</div></div>'
        '<div class="sfm-row"><span class="sfm-lbl">Depth</span><div class="sfm-val">10.00 mm</div></div>'
        '<div class="sfm-row"><span class="sfm-lbl">Direction</span><div class="sfm-chips"><div class="sfm-chip sfm-chip--on">One side</div><div class="sfm-chip">Both</div></div></div>'
        '<div class="sfm-row"><span class="sfm-lbl">Result</span><div class="sfm-chips"><div class="sfm-chip">New</div><div class="sfm-chip sfm-chip--on">Join</div><div class="sfm-chip">Cut</div></div></div>'
        f'<div class="sfm-acts"><div class="sfm-btn"{bh}>Cancel</div><div class="sfm-btn sfm-btn--ok"{bh}>✓ OK</div></div>'
        '</div>'
    )


doc1 = pg(
    scene_svg(1280, 720, 60),
    left_rail_live('part', on='Extrude'),
    right_rail_live(),
    extrude_card(False),
    cube_block(OBLIQUE, 'Ortho'),
    TRIAD,
    tabs(),
    pill('<b>Extrude</b> · Sketch 6 moved freely from bracket face · single preview at moved position'),
    note(355, 86, 1, 'Face-picked sketch keeps the face normal, detaches to free on Move (in-plane, normal offset, rotate), and clears host face refs', 300),
    note(710, 480, 2, 'Extrude preview, region overlay, depth handle, and solid all follow the moved plane — zero ghost disc left on the bracket face', 310),
)
write(HERE, 'sketch-face-move-01-extrude-moved', doc1)

inner_body = inner_pg(''.join((
    scene_svg(752, 835, 90),
    left_rail_live('part', on='Extrude'),
    right_rail_live(),
    tabs(),
    pill('<b>Extrude</b> · Sketch 6 · moved free of bracket face'),
    extrude_card(True),
    '<div class="crease"></div><div class="crease-tag">Fold crease 376 px</div>',
)))
doc2 = inner_body.replace('</style>', CSS_SFM + '</style>', 1)
write(HERE, 'sketch-face-move-02-inner', doc2)
