# Right-Rail Alignment Tools (desktop 1280 x 720 + inner screen 752 x 835):
# Edge-to-Edge, Face-to-Face, Vertex/Point, and Body-to-Body alignment with cyan ghost + dashed guide.
# Usage:
#   python design/alignment-tools/mockups/alignment_tools_v2.py
#   python design/mockup-kit/render_v2.py --size 1280x720 --scale 1 design/alignment-tools/mockups/align-01-edge-to-edge-desktop.html design/alignment-tools/mockups/align-02-face-to-face-desktop.html design/alignment-tools/mockups/align-03-body-to-body-desktop.html
#   python design/mockup-kit/render_v2.py --size 752x835 --scale 3 design/alignment-tools/mockups/align-04-inner-screen.html
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
DESIGN = os.path.abspath(os.path.join(HERE, '..', '..'))
sys.path.insert(0, os.path.join(DESIGN, 'mockup-kit'))
sys.path.insert(0, os.path.join(DESIGN, 'sketch-part-batch2', 'mockups'))

from desktop_kit import *  # noqa: F401,F403
from sketch_tools_kit import EXTRA_CSS, note  # noqa: E402
from spb2_kit import INNER_CSS, inner_pg  # noqa: E402

ALIGN_ICON = (
    '<path d="M4 5v14"/>'
    '<rect x="7.5" y="7" width="12.5" height="4" rx="1"/>'
    '<rect x="7.5" y="13" width="8.5" height="4" rx="1"/>'
)

CSS_ALIGN = EXTRA_CSS + '''
.al-panel{position:absolute;left:84px;bottom:54px;width:276px;background:#262a2ef2;backdrop-filter:blur(8px);border:1px solid var(--line);border-radius:14px;padding:12px;box-shadow:0 12px 34px #000b;color:var(--txt);font-size:12px;display:flex;flex-direction:column;gap:9px;z-index:20}
.al-hd{display:flex;align-items:center;justify-content:space-between;gap:8px}
.al-hd b{font-size:13.5px;font-weight:700}
.al-badge{font-size:10.5px;font-weight:700;color:#0d1f20;background:var(--tq);border-radius:99px;padding:2px 8px}
.al-q{width:24px;height:24px;border-radius:99px;border:1px solid var(--line);background:#1b1e21;color:var(--dim);display:inline-flex;align-items:center;justify-content:center;font-weight:700;font-size:11.5px}
.al-slots{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:6px}
.al-slot{background:#1b1e21;border:1px solid var(--line);border-radius:9px;padding:6px 8px;display:flex;flex-direction:column;gap:2px;min-width:0;overflow:hidden}
.al-slot.pick{border-color:var(--tq);box-shadow:0 0 0 1px #2ec4c655}
.al-slot span{font-size:9.5px;letter-spacing:.06em;text-transform:uppercase;color:var(--dim);font-weight:700}
.al-slot strong{font-size:11.5px;color:var(--txt);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.al-seg{display:flex;gap:5px}
.al-seg>span{flex:1;min-height:30px;border-radius:8px;border:1px solid var(--line);background:#1b1e21;color:var(--dim);display:flex;align-items:center;justify-content:center;font-size:11.5px;font-weight:600}
.al-seg>span.on{border-color:var(--tq);background:#2ec4c622;color:var(--tq);font-weight:700}
.al-axrow{display:flex;align-items:center;gap:5px}
.al-axlbl{width:16px;font-size:11px;font-weight:700;color:var(--dim)}
.al-inp-row{display:flex;align-items:center;gap:6px;background:#141619;border:1px solid var(--line);border-radius:8px;padding:5px 9px}
.al-inp-row span:first-child{font-size:11px;color:var(--dim);flex:1}
.al-inp-row b{font-size:12.5px;color:var(--txt)}
.al-inp-row .u{font-size:11px;color:var(--tq);font-weight:700}
.al-acts{display:flex;gap:8px;margin-top:2px}
.al-acts>span{flex:1;min-height:34px;border-radius:8px;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:600;border:1px solid var(--line);background:#2f3439;color:var(--txt)}
.al-acts>span.pri{background:#0f7a7c;border-color:#0f7a7c;color:#fff}
.al-tip{background:#122426;border:1px solid #2ec4c688;border-radius:8px;padding:6px 8px;font-size:11px;color:#bdecee;line-height:1.35}
.crease{position:absolute;left:376px;top:0;bottom:0;width:0;border-left:1.5px dashed #ffd166aa;z-index:15}
.crease-tag{position:absolute;left:294px;bottom:62px;font-size:10px;color:#ffd166;background:#1b1e21cc;padding:2px 6px;border-radius:6px;border:1px solid #ffd16655;z-index:16}
'''


def pg(*parts, bg=LIT_BG):
    return page(*parts, bg=bg).replace('</style>', CSS_ALIGN + '</style>', 1)


def right_rail_with_align(on='Align'):
    I_WITH = dict(I)
    I_WITH['align'] = ALIGN_ICON
    items = [
        ('sel', 'Select'),
        ('move', 'Move'),
        ('rot', 'Rotate'),
        ('scale', 'Scale'),
        ('array', 'Array'),
        ('align', 'Align'),
        ('meas', 'Measure'),
    ]
    off = ('Rotate', 'Scale')
    b = lambda k, l, ex='': f'<div class="btn {"on" if l == on else ("off" if l in off else "")}"><svg viewBox="0 0 24 24">{I_WITH[k]}</svg>{l}{ex}</div>'
    dot = '<span class="sdot"></span>'
    return (
        '<div class="rail r">'
        + ''.join(b(k, l) for k, l in items)
        + '<div class="sep"></div>'
        + b('snap', 'Snap', dot)
        + b('show', 'Show')
        + '<div class="spacer"></div><div class="sep"></div>'
        + b('undo', 'Undo')
        + b('redo', 'Redo')
        + '<div class="sep"></div>'
        + b('gear', 'Settings')
        + '</div>'
    )


def inner_right_with_align(on='Align'):
    I_WITH = dict(I)
    I_WITH['align'] = ALIGN_ICON
    items = [
        ('sel', 'Select'),
        ('move', 'Move'),
        ('array', 'Array'),
        ('align', 'Align'),
        ('meas', 'Measure'),
        ('snap', 'Snap'),
        ('undo', 'Undo'),
        ('redo', 'Redo'),
        ('gear', 'Settings'),
    ]
    btns = []
    for k, label in items:
        cls = 'btn on' if label == on else 'btn'
        btns.append(f'<div class="{cls}"><svg viewBox="0 0 24 24">{I_WITH[k]}</svg>{label}</div>')
    return '<div class="rail r">' + ''.join(btns) + '</div>'


def align_scene_svg(w, h, mode='edge', offset_x=0):
    cx = w // 2 + 30 + offset_x
    cy = h // 2 - 10
    if mode == 'edge':
        # Fixed Body 2 (right), Body 1 original (left-up), cyan Ghost of Body 1 aligned edge-to-edge + dashed guide
        return (
            f'<svg viewBox="0 0 {w} {h}" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none">'
            f'<g transform="translate({cx},{cy})">'
            # Body 1 original
            '<polygon points="-160,-75 -95,-100 -45,-75 -110,-50" fill="#a8b3be" stroke="#dce4ec" stroke-width="1.6"/>'
            '<polygon points="-160,-75 -110,-50 -110,10 -160,-15" fill="#7d8995" stroke="#dce4ec" stroke-width="1.6"/>'
            '<polygon points="-110,-50 -45,-75 -45,-15 -110,10" fill="#636e7a" stroke="#dce4ec" stroke-width="1.6"/>'
            '<line x1="-110" y1="10" x2="-45" y2="-15" stroke="#ffd166" stroke-width="3"/>'
            # Body 2 fixed
            '<polygon points="35,10 115,-20 175,10 95,40" fill="#c6cfd7" stroke="#e8eff5" stroke-width="1.8"/>'
            '<polygon points="35,10 95,40 95,105 35,75" fill="#8b96a1" stroke="#e8eff5" stroke-width="1.8"/>'
            '<polygon points="95,40 175,10 175,75 95,105" fill="#6d7883" stroke="#e8eff5" stroke-width="1.8"/>'
            '<line x1="35" y1="75" x2="95" y2="105" stroke="#2ec4c6" stroke-width="3.2"/>'
            # Cyan Ghost of Body 1 aligned to bottom edge of Body 2
            '<polygon points="-35,10 35,-16 85,10 15,36" fill="rgba(46,196,198,0.32)" stroke="#2ec4c6" stroke-width="2"/>'
            '<polygon points="-35,10 15,36 15,98 -35,72" fill="rgba(46,196,198,0.28)" stroke="#2ec4c6" stroke-width="2"/>'
            '<polygon points="15,36 85,10 85,72 15,98" fill="rgba(46,196,198,0.22)" stroke="#2ec4c6" stroke-width="2"/>'
            # Dashed guide line from Body 1 midpoint to Target midpoint
            '<line x1="-78" y1="-2" x2="65" y2="90" stroke="#2ec4c6" stroke-width="2.2" stroke-dasharray="6 4"/>'
            '<circle cx="-78" cy="-2" r="4.5" fill="#ffd166" stroke="#0d1f20" stroke-width="1.5"/>'
            '<circle cx="65" cy="90" r="6" fill="none" stroke="#2ec4c6" stroke-width="2.2"/>'
            '<circle cx="65" cy="90" r="2.2" fill="#2ec4c6"/>'
            '</g></svg>'
        )
    if mode == 'face':
        return (
            f'<svg viewBox="0 0 {w} {h}" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none">'
            f'<g transform="translate({cx},{cy})">'
            '<polygon points="-175,-60 -105,-86 -55,-60 -125,-34" fill="#9ea9b4" stroke="#dce4ec" stroke-width="1.6"/>'
            '<polygon points="-175,-60 -125,-34 -125,36 -175,10" fill="#77828d" stroke="#dce4ec" stroke-width="1.6"/>'
            '<polygon points="-125,-34 -55,-60 -55,10 -125,36" fill="#2ec4c644" stroke="#ffd166" stroke-width="2.4"/>'
            '<polygon points="65,-50 145,-80 200,-50 120,-20" fill="#c6cfd7" stroke="#e8eff5" stroke-width="1.8"/>'
            '<polygon points="65,-50 120,-20 120,60 65,30" fill="#2ec4c640" stroke="#2ec4c6" stroke-width="2.6"/>'
            '<polygon points="120,-20 200,-50 200,30 120,60" fill="#6d7883" stroke="#e8eff5" stroke-width="1.8"/>'
            # Cyan ghost mated flush against target face
            '<polygon points="-5,-50 65,-76 65,-20 -5,6" fill="rgba(46,196,198,0.32)" stroke="#2ec4c6" stroke-width="2"/>'
            '<polygon points="-5,-50 65,-20 65,50 -5,20" fill="rgba(46,196,198,0.24)" stroke="#2ec4c6" stroke-width="2"/>'
            '<line x1="-90" y1="-12" x2="92" y2="5" stroke="#2ec4c6" stroke-width="2.2" stroke-dasharray="6 4"/>'
            '<circle cx="-90" cy="-12" r="4.5" fill="#ffd166" stroke="#0d1f20" stroke-width="1.5"/>'
            '<circle cx="92" cy="5" r="6" fill="none" stroke="#2ec4c6" stroke-width="2.2"/>'
            '</g></svg>'
        )
    # body mode
    return (
        f'<svg viewBox="0 0 {w} {h}" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none">'
        f'<g transform="translate({cx},{cy})">'
        '<polygon points="-145,-90 -80,-114 -30,-90 -95,-66" fill="#9ea9b4" stroke="#dce4ec" stroke-width="1.6"/>'
        '<polygon points="-145,-90 -95,-66 -95,-16 -145,-40" fill="#77828d" stroke="#dce4ec" stroke-width="1.6"/>'
        '<polygon points="-95,-66 -30,-90 -30,-40 -95,-16" fill="#636e7a" stroke="#dce4ec" stroke-width="1.6"/>'
        '<polygon points="50,0 130,-30 190,0 110,30" fill="#c6cfd7" stroke="#e8eff5" stroke-width="1.8"/>'
        '<polygon points="50,0 110,30 110,100 50,70" fill="#8b96a1" stroke="#e8eff5" stroke-width="1.8"/>'
        '<polygon points="110,30 190,0 190,70 110,100" fill="#6d7883" stroke="#e8eff5" stroke-width="1.8"/>'
        # Cyan ghost aligned Bottom (Z min)
        '<polygon points="-145,-10 -80,-34 -30,-10 -95,14" fill="rgba(46,196,198,0.32)" stroke="#2ec4c6" stroke-width="2"/>'
        '<polygon points="-145,-10 -95,14 -95,70 -145,46" fill="rgba(46,196,198,0.26)" stroke="#2ec4c6" stroke-width="2"/>'
        '<polygon points="-95,14 -30,-10 -30,46 -95,70" fill="rgba(46,196,198,0.20)" stroke="#2ec4c6" stroke-width="2"/>'
        '<line x1="-88" y1="-55" x2="-88" y2="30" stroke="#2ec4c6" stroke-width="2.2" stroke-dasharray="6 4"/>'
        '</g></svg>'
    )


def panel_html(mode='edge', touch=False):
    hbtn = ' style="min-height:44px"' if touch else ''
    badge = {'edge': 'Edge to Edge', 'face': 'Face to Face', 'body': 'Body to Body'}[mode]
    slots = {
        'edge': ('Body 1 · Bottom edge', 'Body 2 · Bottom edge'),
        'face': ('Body 1 · Right face', 'Body 2 · Left face'),
        'body': ('Body 1 (Box)', 'Body 2 (Block)'),
    }[mode]
    if mode == 'edge':
        controls = (
            '<div class="al-seg"><span class="on">Keep rotation</span><span>Match angle</span></div>'
            '<div class="al-seg"><span>Flip direction</span></div>'
        )
    elif mode == 'face':
        controls = '<div class="al-seg"><span class="on">Mate (oppose)</span><span>Flush (flip)</span></div>'
    else:
        controls = (
            '<div class="al-axrow"><span class="al-axlbl">X</span><div class="al-seg" style="flex:1"><span>Left</span><span>Center</span><span>Right</span></div></div>'
            '<div class="al-axrow"><span class="al-axlbl">Y</span><div class="al-seg" style="flex:1"><span>Front</span><span>Center</span><span>Back</span></div></div>'
            '<div class="al-axrow"><span class="al-axlbl">Z</span><div class="al-seg" style="flex:1"><span class="on">Bottom</span><span>Center</span><span>Top</span></div></div>'
        )
    tip = (
        '<div class="al-tip">Align moves Body 1 so the picked features line up without altering Body 2.</div>'
        if mode == 'edge' else ''
    )
    width_style = ' style="width:270px;left:84px;bottom:62px"' if touch else ''
    return (
        f'<div class="al-panel"{width_style}>'
        f'<div class="al-hd"><b>Align</b><span class="al-badge">{badge}</span><span class="al-q">?</span></div>'
        f'{tip}'
        '<div class="al-slots">'
        f'<div class="al-slot"><span>From (moves)</span><strong>{slots[0]}</strong></div>'
        f'<div class="al-slot pick"><span>To (fixed)</span><strong>{slots[1]}</strong></div>'
        '</div>'
        f'{controls}'
        f'<div class="al-inp-row"{hbtn}><span>Offset</span><b>0.0</b><span class="u">mm</span></div>'
        f'<div class="al-acts"><span class="pri"{hbtn}>Apply</span><span{hbtn}>Cancel</span></div>'
        '</div>'
    )


def inner_left_rail(mode_label, items, active=''):
    btns = []
    for k, label in items:
        cls = 'btn on' if label == active else 'btn'
        svg_path = I.get(k, I['extrude'])
        btns.append(f'<div class="{cls}"><svg viewBox="0 0 24 24">{svg_path}</svg>{label}</div>')
    return (
        f'<div class="rail l"><div class="mdd">{mode_label} <i></i></div>'
        + ''.join(btns)
        + f'<div style="flex:1"></div><div class="btn"><svg viewBox="0 0 24 24">{I["feat"]}</svg>Features</div></div>'
    )


def inner_tabs(active_tab='Part 1'):
    return (
        f'<div class="tabs"><div class="tab sel">{active_tab}</div>'
        '<div class="tab">+</div><div style="flex:1"></div>'
        '<div class="tab" style="color:var(--dim)">Files · Untitled.3da</div></div>'
    )


def desk_common():
    return (
        left_rail_live('part', on=''),
        right_rail_with_align('Align'),
        cube_block(OBLIQUE, 'Persp'),
        TRIAD,
        tabs(),
    )


doc1 = pg(
    align_scene_svg(1280, 720, 'edge'),
    *desk_common(),
    pill('<b>Align · Edge to Edge</b> · Cyan ghost shows Body 1 aligned before Apply'),
    panel_html('edge'),
    note(390, 56, 1, 'Right rail adds Align beside Move / Array / Measure', 240),
    note(390, 540, 2, 'Edge-to-Edge: Keep rotation vs Match angle + Offset (mm|in)', 270),
)
write(HERE, 'align-01-edge-to-edge-desktop', doc1)

doc2 = pg(
    align_scene_svg(1280, 720, 'face'),
    *desk_common(),
    pill('<b>Align · Face to Face</b> · Mate opposes normals, Flush aligns same way'),
    panel_html('face'),
    note(390, 540, 1, 'Face-to-Face Mate (opposing) / Flush (flip) + coplanar ghost', 270),
)
write(HERE, 'align-02-face-to-face-desktop', doc2)

doc3 = pg(
    align_scene_svg(1280, 720, 'body'),
    *desk_common(),
    pill('<b>Align · Body to Body</b> · Align X/Y/Z bounds relative to Body 2'),
    panel_html('body'),
    note(390, 540, 1, 'Bounding-box X / Y / Z chips align moving body(s) to target', 270),
)
write(HERE, 'align-03-body-to-body-desktop', doc3)

CSS_INNER_ALIGN = CSS_ALIGN + INNER_CSS
inner_body = inner_pg(''.join((
    align_scene_svg(752, 835, 'edge', offset_x=-20),
    inner_left_rail('Part', [('extrude', 'Extrude'), ('revolve', 'Revolve'), ('fillet', 'Fillet'), ('boolean', 'Boolean'), ('hole', 'Hole')]),
    inner_right_with_align('Align'),
    inner_tabs('Part 1'),
    '<div class="pill"><b>Align · Edge to Edge</b> · Previewing cyan ghost</div>',
    '<div class="crease"></div><div class="crease-tag">fold 376 px</div>',
    panel_html('edge', touch=True),
    '<div class="note" style="left:410px;top:92px;max-width:240px"><b>1</b>Panel strictly left of fold (&lt;= 368 px) with &gt;= 44 px touch targets</div>',
)))
inner_doc = inner_body.replace('</style>', CSS_INNER_ALIGN + '</style>', 1)
write(HERE, 'align-04-inner-screen', inner_doc)


def circle_face_svg(w, h, phase='ghost'):
    """Face rectangle. The circle's bottom moves down onto the highlighted bottom edge."""
    face_x = 160 if w < 1000 else 470
    face_y = 280 if h > 800 else 230
    face_w, face_h, radius = 250, 170, 34
    edge_y = face_y + face_h
    ccx = face_x + 150
    orig_cy = face_y - radius - 36
    ghost_cy = edge_y - radius
    orig = ''
    if phase != 'result':
        orig = (
            f'<circle cx="{ccx}" cy="{orig_cy}" r="{radius}" fill="none" stroke="#e9ecef" stroke-width="2.2"/>'
        )
    ghost = ''
    if phase == 'ghost':
        ghost = (
            f'<circle cx="{ccx}" cy="{ghost_cy}" r="{radius}" fill="rgba(46,196,198,0.28)" stroke="#2ec4c6" stroke-width="2.2"/>'
            f'<line x1="{ccx}" y1="{orig_cy + radius}" x2="{ccx}" y2="{edge_y}" stroke="#2ec4c6" stroke-width="2.2" stroke-dasharray="6 4"/>'
            f'<circle cx="{ccx}" cy="{orig_cy + radius}" r="4" fill="#ffd166"/>'
            f'<circle cx="{ccx}" cy="{edge_y}" r="5" fill="none" stroke="#2ec4c6" stroke-width="2"/>'
        )
    result = ''
    if phase == 'result':
        result = (
            f'<circle cx="{ccx}" cy="{ghost_cy}" r="{radius}" fill="none" stroke="#e9ecef" stroke-width="2.4"/>'
            f'<circle cx="{ccx}" cy="{edge_y}" r="4" fill="#2ec4c6"/>'
        )
    return (
        f'<svg viewBox="0 0 {w} {h}" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none">'
        f'<rect x="{face_x}" y="{face_y}" width="{face_w}" height="{face_h}" fill="#8b96a1" stroke="#dce4ec" stroke-width="1.6"/>'
        f'<line x1="{face_x}" y1="{edge_y}" x2="{face_x + face_w}" y2="{edge_y}" stroke="#ffd166" stroke-width="3"/>'
        f'{orig}{ghost}{result}'
        f'</svg>'
    )


def sketch_quad_panel(touch=False, result=False):
    hbtn = ' style="min-height:44px"' if touch else ''
    tip = (
        '<div class="al-tip">Bottom of the circle touches the face edge. Radius stays 10 mm.</div>'
        if result
        else '<div class="al-tip">Bottom quadrant moves to the edge. The face edge stays fixed.</div>'
    )
    width_style = ' style="width:270px;left:84px;bottom:62px"' if touch else ''
    return (
        f'<div class="al-panel"{width_style}>'
        '<div class="al-hd"><b>Align</b><span class="al-badge">Circle to edge</span><span class="al-q">?</span></div>'
        f'{tip}'
        '<div class="al-slots">'
        '<div class="al-slot"><span>From (moves)</span><strong>Circle 1</strong></div>'
        '<div class="al-slot pick"><span>To (fixed)</span><strong>Ref · bottom edge</strong></div>'
        '</div>'
        '<div class="al-seg"><span class="on">Bottom</span><span>Top</span><span>Left</span><span>Right</span><span>Center</span></div>'
        f'<div class="al-inp-row"{hbtn}><span>Offset</span><b>0.0</b><span class="u">mm</span></div>'
        f'<div class="al-acts"><span class="pri"{hbtn}>Apply</span><span{hbtn}>Cancel</span></div>'
        '</div>'
    )


def sketch_desk(phase, pill_text, note_text):
    return pg(
        circle_face_svg(1280, 720, phase),
        left_rail_live('sketch'),
        right_rail_with_align('Align'),
        cube_block(OBLIQUE, 'Persp'),
        TRIAD,
        tabs(active='Sketch 1'),
        pill(pill_text),
        sketch_quad_panel(result=phase == 'result'),
        note(390, 56, 1, note_text, 280),
    )


write(HERE, 'align-05-sketch-rail-desktop', sketch_desk(
    'rail',
    '<b>Sketch · Align</b> · The Align button stays on the right rail',
    'Align stays on the right rail in Sketch and 3D Sketch',
))
write(HERE, 'align-06-circle-edge-ghost-desktop', sketch_desk(
    'ghost',
    '<b>Align · Circle to edge</b> · Cyan ghost and dashed guide before Apply',
    'Nearest quadrant (Bottom) touches the face edge. Radius stays.',
))
write(HERE, 'align-07-circle-edge-result-desktop', sketch_desk(
    'result',
    '<b>Align · Applied</b> · Circle is tangent to the face edge',
    'One undo step restores the circle. Tangent keeps the edge.',
))

inner_circle = inner_pg(''.join((
    circle_face_svg(752, 835, 'ghost'),
    inner_left_rail('Sketch', [('node', 'Node'), ('line', 'Line'), ('circle', 'Circle'), ('rect', 'Rect')]),
    inner_right_with_align('Align'),
    inner_tabs('Sketch 1'),
    '<div class="pill"><b>Align · Circle to edge</b></div>',
    '<div class="crease"></div><div class="crease-tag">fold 376 px</div>',
    sketch_quad_panel(touch=True),
    '<div class="note" style="left:400px;top:88px;max-width:250px"><b>1</b>Align stays on the right rail. Panel is left of the fold with &gt;= 44 px targets</div>',
)))
write(HERE, 'align-08-circle-edge-inner', inner_circle.replace('</style>', CSS_INNER_ALIGN + '</style>', 1))
