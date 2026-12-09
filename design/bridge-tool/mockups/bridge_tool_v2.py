# Mockup generator for design/bridge-tool (13 frames: 11 desktop 1280x720 + 2 inner-screen 752x835).
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
MOCKUP_KIT = os.path.abspath(os.path.join(HERE, '..', '..', 'mockup-kit'))
SPB2_MOCKUPS = os.path.abspath(os.path.join(HERE, '..', '..', 'sketch-part-batch2', 'mockups'))
sys.path.insert(0, MOCKUP_KIT)
sys.path.insert(0, SPB2_MOCKUPS)

from desktop_kit import (  # noqa: E402
    CURSOR,
    H,
    I,
    LIT_BG,
    OBLIQUE,
    TRIAD,
    W,
    box,
    btn,
    chip,
    cube_block,
    grid_svg,
    part_svg,
    pill,
    proj,
    right_rail_live,
    right_slider,
    tabs,
    write,
)
from spb2_kit import EYE_OPEN, INNER_CSS, inner_pg, note, pg  # noqa: E402

I['bridge'] = '<circle cx="5" cy="12" r="2"/><circle cx="19" cy="12" r="2"/><rect x="7" y="9" width="10" height="6" rx="1"/>'

EXTRA_CSS = '''
.bpanel{position:absolute;left:84px;top:58px;width:248px;background:#262a2ef2;border:1px solid var(--line);border-radius:16px;padding:11px 13px;box-shadow:0 8px 24px #000a;color:var(--txt);font-size:12px;display:flex;flex-direction:column;gap:6px}
.bpanel .hd{font-size:13px;font-weight:700;display:flex;align-items:center;gap:7px}
.bpanel .hd i{width:8px;height:8px;border-radius:4px;background:var(--tq);display:inline-block}
.bseg{display:flex;background:var(--bg);border-radius:8px;padding:2px;gap:2px}
.bseg div{flex:1;text-align:center;padding:5px 4px;font-size:11px;border-radius:6px;color:var(--dim)}
.bseg .sel{background:var(--panel2);color:var(--tq);font-weight:700}
.brow{display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:11.5px;color:var(--dim)}
.bfield{min-width:106px;background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:5px 8px;color:var(--txt);font-size:12px;display:flex;justify-content:space-between;align-items:center}
.bfield.ro{color:var(--dim);background:#171a1d}
.bradio{display:flex;flex-direction:column;gap:4px;background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:6px 8px}
.bradio label{display:flex;align-items:center;gap:7px;font-size:11.5px;color:var(--txt)}
.rcirc{width:12px;height:12px;border-radius:6px;border:1.5px solid var(--dim);display:inline-block;flex:none}
.rcirc.on{border-color:var(--tq);box-shadow:inset 0 0 0 3px var(--bg);background:var(--tq)}
.bwarn{padding:6px 8px;border-radius:8px;border:1px solid #ff8a3d;background:#ff8a3d22;color:#ffd166;font-size:11px;line-height:1.3}
.dbtns .ok.dis{opacity:.42;background:var(--panel2);color:var(--dim);border:1px solid var(--line)}
.lchip{position:absolute;background:#14171af0;border:1px solid var(--tq);color:var(--tq);border-radius:999px;padding:3px 9px;font-size:11.5px;font-weight:700;box-shadow:0 4px 12px #000a}
.inset{position:absolute;left:204px;bottom:56px;width:276px;background:#262a2ef2;border:1px solid var(--line);border-radius:14px;padding:10px 12px;box-shadow:0 8px 22px #000a;font-size:11.5px}
.inset .ih{font-size:11px;font-weight:700;color:var(--tq);margin-bottom:6px;text-transform:uppercase;letter-spacing:.4px}
.cards3{position:absolute;left:96px;right:96px;top:68px;bottom:64px;display:grid;grid-template-columns:1fr 1fr 1fr;gap:14px}
.vcard{background:#262a2ef2;border:1px solid var(--line);border-radius:16px;padding:14px;display:flex;flex-direction:column;align-items:center;justify-content:space-between;box-shadow:0 8px 24px #0009}
.vcard h4{font-size:13.5px;color:var(--txt);text-align:center}
.vcard .sub{font-size:11.5px;color:var(--dim);text-align:center;margin-top:2px}
.vcard .meta{font-size:11px;color:var(--dim);text-align:center;line-height:1.4}
.featrow{display:flex;align-items:center;gap:6px;padding:5px 7px;border-radius:8px;background:var(--bg);border:1px solid var(--line);font-size:11.5px}
.featrow.warn{border-color:#ff8a3d;background:#ff8a3d1a}
.wbadge{margin-left:auto;padding:1px 6px;border-radius:999px;background:#ff8a3d;color:#0d1f20;font-weight:800;font-size:10px}
.sheet{position:absolute;left:84px;right:84px;bottom:62px;background:#262a2ef5;border:1px solid var(--line);border-radius:18px;padding:12px 14px;box-shadow:0 -4px 24px #000b;display:flex;flex-direction:column;gap:8px}
.shandle{width:42px;height:4px;border-radius:2px;background:#5d656c;align-self:center;margin-bottom:2px}
'''

EXTRA_CSS_V2 = EXTRA_CSS + '''
.bdetect{display:flex;align-items:center;gap:7px;padding:5px 8px;border-radius:8px;background:#2ec4c618;border:1px solid #2ec4c688;color:#7ee8ea;font-size:11px;font-weight:700}
.bdetect i{width:7px;height:7px;border-radius:4px;background:var(--tq);display:inline-block}
.bcards4{position:absolute;left:348px;right:118px;top:62px;height:420px;display:grid;grid-template-columns:repeat(4,1fr);gap:10px}
.bcard4{background:#262a2ef2;border:1px solid var(--line);border-radius:14px;padding:10px;display:flex;flex-direction:column;align-items:center;justify-content:space-between;box-shadow:0 8px 22px #0009}
.bcard4 h4{font-size:12.5px;color:var(--txt);text-align:center;margin:0}
.bcard4 .sub{font-size:10.5px;color:var(--dim);text-align:center;margin-top:2px}
.bcard4 .meta{font-size:10.5px;color:var(--dim);text-align:center;line-height:1.35}
.bwarnmodal{position:absolute;left:616px;top:62px;width:312px;background:#262a2ef5;border:1.5px solid #ff8a3d;border-radius:16px;padding:13px 14px;box-shadow:0 12px 30px #000b;color:var(--txt);display:flex;flex-direction:column;gap:8px}
.bwarnmodal .whd{display:flex;align-items:center;gap:7px;font-size:13px;font-weight:700;color:#ffb47d}
.bwarnmodal .wcopy{font-size:11.5px;color:var(--dim);line-height:1.4}
.wact{width:100%;box-sizing:border-box;padding:8px 10px;border-radius:9px;border:1px solid var(--line);background:var(--bg);color:var(--txt);font-size:12px;font-weight:600;text-align:center}
.wact.sub{display:flex;justify-content:space-between;align-items:center;color:var(--dim)}
.wact.foc{background:#2ec4c622;border:2px solid var(--tq);color:#e9ecef;font-weight:700;box-shadow:0 0 0 2px #2ec4c644}
'''


def bpg(*parts):
    return pg(*parts, bg=LIT_BG).replace('</style>', EXTRA_CSS + '</style>', 1)


def bpg2(*parts):
    return pg(*parts, bg=LIT_BG).replace('</style>', EXTRA_CSS_V2 + '</style>', 1)


def part_rail_with_bridge(on='Bridge', off=()):
    items = [
        ('extrude', 'Extrude', ''),
        ('revolve', 'Revolve', ''),
        ('fillet', 'Fillet', ''),
        ('chamfer', 'Chamfer', ''),
        ('hole', 'Hole', ''),
        ('boolean', 'Boolean', ''),
        ('bridge', 'Bridge', ''),
        ('split', 'Split', ''),
        ('shell', 'Shell', ''),
        ('pattern', 'Pattern', ''),
        ('modify', 'More', '<i class="flyc"></i>'),
    ]
    body = ''.join(
        btn(k, l, 'on' if l == on else ('off' if l in off else ''), ex) for k, l, ex in items
    )
    return (
        '<div class="rail l"><div class="mlabel">Mode</div><div class="mdd">Part<i></i></div>'
        + body
        + '<div class="spacer"></div><div class="sep"></div>'
        + btn('feat', 'Features', 'on' if on == 'Features' else '')
        + '</div>'
    )


def sketch_rail_node():
    items = [
        ('node', 'Node', ''),
        ('line', 'Line', ''),
        ('arc', 'Arc', ''),
        ('circle', 'Circle', ''),
        ('rect', 'Rectangle', ''),
        ('dim', 'Dimension', ''),
        ('constrain', 'Constrain', ''),
        ('cons', 'Construct', ''),
        ('glyph', 'Show cons.', ''),
        ('project', 'Project', ''),
        ('polygon', 'Shapes', '<i class="flyc"></i>'),
    ]
    body = ''.join(btn(k, l, 'on' if l == 'Node' else '') for k, l, _ in items)
    return (
        '<div class="rail l"><div class="mlabel">Mode</div><div class="mdd">Sketch<i></i></div>'
        + body
        + '<div class="spacer"></div><div class="sep"></div>'
        + btn('feat', 'Features')
        + '</div>'
    )


BODY1 = [box(-56, -20, 0, -20, 20, 40)]
BODY2 = [box(20, -20, 0, 56, 20, 40)]
BODY2_MOVED = [box(20, -20, 20, 56, 20, 60)]
CAM_B = (0.55, 0.42)
C_B = (630, 395)
S_B = 4.0


def pt2d(p3, c=C_B, s=S_B):
    x, y, _ = proj(p3, CAM_B, s, c)
    return x, y


def outliner_box(rows, extra=''):
    return (
        '<div class="outl" style="bottom:auto;height:auto">'
        '<div class="oh"><span>Outliner</span><span style="color:var(--tq);font-size:11px">Show all</span></div>'
        + ''.join(rows)
        + extra
        + '</div>'
    )


def orow(name, tag='', sel=False, warn=False):
    cls = 'orow' + (' sel' if sel else '')
    badge = f'<span class="tag" style="{"border-color:#ff8a3d;color:#ffd166" if warn else ""}">{tag}</span>' if tag else ''
    return f'<div class="{cls}"><span class="eye">{EYE_OPEN}</span><span>{name}</span>{badge}</div>'


def node_dot(x, y, label, active=True):
    col = '#2ec4c6' if active else '#e9ecef'
    return (
        f'<circle cx="{x:.1f}" cy="{y:.1f}" r="5.5" fill="#14171a" stroke="{col}" stroke-width="2.2"/>'
        f'<circle cx="{x:.1f}" cy="{y:.1f}" r="2.2" fill="{col}"/>'
        f'<text x="{x + 9:.1f}" y="{y - 8:.1f}" fill="{col}" font-size="11.5" font-weight="800" font-family="Inter">{label}</text>'
    )


def bridge_panel(ok_enabled=False, join_checked=False, new_checked=False, warn_msg=''):
    warn_html = f'<div class="bwarn">{warn_msg}</div>' if warn_msg else ''
    new_cls = 'rcirc on' if new_checked else 'rcirc'
    join_cls = 'rcirc on' if join_checked else 'rcirc'
    ok_cls = 'ok' if ok_enabled else 'ok dis'
    return (
        '<div class="bpanel">'
        '<div class="hd"><i></i>Bridge</div>'
        + warn_html
        + '<div class="brow"><span>Profile</span><div class="bseg"><div class="sel">Rectangle</div><div>Round</div><div>Sketch</div></div></div>'
        '<div class="brow"><span>Width</span><div class="bfield"><span>10.00</span><span class="sfx">mm</span></div></div>'
        '<div class="brow"><span>Thickness</span><div class="bfield"><span>6.00</span><span class="sfx">mm</span></div></div>'
        '<div class="brow"><span>Rotate</span><div class="bfield"><span>0.0</span><span class="sfx">deg</span></div></div>'
        '<div class="brow"><span>Ends</span><div class="bfield ro"><span>Flush (v1 only)</span></div></div>'
        '<div class="brow" style="align-items:flex-start"><span style="margin-top:6px">Result</span>'
        '<div class="bradio" style="flex:1">'
        f'<label><span class="{new_cls}"></span>New body</label>'
        f'<label><span class="{join_cls}"></span>Join both bodies</label>'
        '</div></div>'
        f'<div class="dbtns" style="margin-top:4px"><div class="no">&#10007; Cancel</div><div class="{ok_cls}">&#10003; OK</div></div>'
        '</div>'
    )


# ------------------------------------------------------------------------------
# bridge-01-snap-nodes
# ------------------------------------------------------------------------------
n1x, n1y = pt2d((-20, 0, 20))
n2x, n2y = pt2d((20, 0, 20))
emx, emy = pt2d((-20, 0, 40))
ccx, ccy = pt2d((-38, -20, 18))
ov1 = (
    f'<svg style="position:absolute;inset:0" width="{W}" height="{H}">'
    f'<circle cx="{ccx:.1f}" cy="{ccy:.1f}" r="16" fill="none" stroke="#aeb6bd" stroke-width="1.6"/>'
    f'<path d="M{ccx-6:.1f} {ccy:.1f}h12M{ccx:.1f} {ccy-6:.1f}v12" stroke="#ffd166" stroke-width="1.6"/>'
    f'<polygon points="{emx:.1f},{emy-6:.1f} {emx-5:.1f},{emy+4:.1f} {emx+5:.1f},{emy+4:.1f}" fill="none" stroke="#ffd166" stroke-width="1.6"/>'
    f'<rect x="{n1x-7:.1f}" y="{n1y-7:.1f}" width="14" height="14" fill="none" stroke="#2ec4c6" stroke-width="1.6" stroke-dasharray="3 2"/>'
    + node_dot(n1x, n1y, 'P1')
    + node_dot(n2x, n2y, 'P2', active=False)
    + '</svg>'
)
write(
    HERE,
    'bridge-01-snap-nodes',
    bpg(
        part_svg('lit', cam=CAM_B, s=S_B, c=C_B, solids=BODY1 + BODY2, grid=True),
        ov1,
        CURSOR.format(int(n1x) + 6, int(n1y) + 8),
        chip(int(n1x) - 36, int(n1y) + 18, 'Snap &middot; <b>face center</b>'),
        pill('Bracket &middot; <b>Sketch 2</b> &middot; Node &middot; tap or snap to place point'),
        sketch_rail_node(),
        right_rail_live('sketch', on='Snap'),
        right_slider('SNAP', 42, 'var(--or)'),
        outliner_box([orow('Body 1', 'body'), orow('Body 2', 'body'), orow('Sketch 2', 'face 1', sel=True), orow('Sketch 3', 'face 2')]),
        cube_block(OBLIQUE, 'Persp'),
        TRIAD,
        tabs(active='Sketch 2', extra=('Sketch 2', 'Sketch 3')),
        note(100, 96, 1, 'Nodes are ordinary sketch points placed in separate face sketches (one sketch per plane, G10).', 240),
        note(100, 560, 2, 'Existing snapping targets: midpoint (edge center), center (circle/arc), and new face center snap.', 255),
    ),
)

# ------------------------------------------------------------------------------
# bridge-02-pick-nodes
# ------------------------------------------------------------------------------
midx, midy = (n1x + n2x) / 2, (n1y + n2y) / 2
ov2 = (
    f'<svg style="position:absolute;inset:0" width="{W}" height="{H}">'
    f'<line x1="{n1x:.1f}" y1="{n1y:.1f}" x2="{n2x:.1f}" y2="{n2y:.1f}" stroke="#2ec4c6" stroke-width="2.4" stroke-dasharray="6 4"/>'
    + node_dot(n1x, n1y, '1')
    + node_dot(n2x, n2y, '2')
    + '</svg>'
)
write(
    HERE,
    'bridge-02-pick-nodes',
    bpg(
        part_svg('lit', cam=CAM_B, s=S_B, c=C_B, solids=BODY1 + BODY2, grid=True),
        ov2,
        f'<div class="lchip" style="left:{int(midx)-34}px;top:{int(midy)-34}px">100.0 mm</div>',
        CURSOR.format(int(n2x) + 8, int(n2y) + 8),
        pill('Bracket &middot; <b>Part</b> &middot; Bridge: pick node 2 of 2'),
        part_rail_with_bridge(on='Bridge'),
        right_rail_live('part', on=''),
        right_slider('SNAP', 42, 'var(--or)'),
        outliner_box([orow('Body 1', 'body'), orow('Body 2', 'body'), orow('Sketch 2', 'P1'), orow('Sketch 3', 'P2')]),
        cube_block(OBLIQUE, 'Persp'),
        TRIAD,
        tabs(active='Part 1'),
        note(98, 96, 1, 'Part rail adds Bridge (order 65, after Boolean, no shortcut). Only sketch points are selectable (G9).', 250),
        note(460, 540, 2, 'Live read-only distance chip updates between Node 1 and Node 2 in document units (mm).', 250),
    ),
)

# ------------------------------------------------------------------------------
# bridge-03-preview-panel
# ------------------------------------------------------------------------------
prev_bridge = [box(-20, -5, 17, 20, 5, 23)]
ov3 = (
    f'<svg style="position:absolute;inset:0" width="{W}" height="{H}">'
    + node_dot(n1x, n1y, '1')
    + node_dot(n2x, n2y, '2')
    + '</svg>'
)
write(
    HERE,
    'bridge-03-preview-panel',
    bpg(
        part_svg('lit', cam=CAM_B, s=S_B, c=C_B, solids=BODY1 + BODY2, grid=True),
        part_svg('lit', cam=CAM_B, s=S_B, c=C_B, solids=prev_bridge, ghost=True, grid=False),
        ov3,
        f'<div class="lchip" style="left:{int(midx)-34}px;top:{int(midy)-34}px">100.0 mm</div>',
        bridge_panel(ok_enabled=False),
        pill('Bracket &middot; <b>Part</b> &middot; Bridge &middot; choose New body or Join'),
        part_rail_with_bridge(on='Bridge'),
        right_rail_live('part', on=''),
        right_slider('WIDTH', 38, 'var(--tq)'),
        outliner_box([orow('Body 1', 'body'), orow('Body 2', 'body'), orow('Sketch 2', 'P1'), orow('Sketch 3', 'P2'), orow('Bridge (preview)', 'draft')]),
        cube_block(OBLIQUE, 'Persp'),
        TRIAD,
        tabs(active='Part 1'),
        note(350, 96, 1, 'Neither Result radio is preselected (G4): OK stays disabled until New body or Join both bodies is picked.', 260),
    ),
)

# ------------------------------------------------------------------------------
# bridge-04-result-new-and-join
# ------------------------------------------------------------------------------
join_inset = (
    '<div class="inset">'
    '<div class="ih">If Join both bodies picked</div>'
    '<svg width="248" height="72" viewBox="0 0 248 72">'
    '<rect x="14" y="14" width="52" height="44" fill="#a2a9af" stroke="#22272b" stroke-width="1.4"/>'
    '<rect x="64" y="29" width="120" height="14" fill="#b8bfc5" stroke="#22272b" stroke-width="1.4"/>'
    '<rect x="182" y="14" width="52" height="44" fill="#a2a9af" stroke="#22272b" stroke-width="1.4"/>'
    '<text x="124" y="67" text-anchor="middle" fill="#2ec4c6" font-size="10.5" font-weight="700" font-family="Inter">Merged into Body 1 (0.5 mm end overlap)</text>'
    '</svg>'
    '</div>'
)
write(
    HERE,
    'bridge-04-result-new-and-join',
    bpg(
        part_svg('lit', cam=CAM_B, s=S_B, c=C_B, solids=BODY1 + prev_bridge + BODY2, grid=True),
        join_inset,
        pill('Bracket &middot; <b>Part</b> &middot; Bridge 1 added (New body)'),
        part_rail_with_bridge(on=''),
        right_rail_live('part', on='Select'),
        right_slider('SNAP', 42, 'var(--or)'),
        outliner_box([
            orow('Body 1', 'body'),
            orow('Body 2', 'body'),
            orow('Bridge 1', 'new body', sel=True),
            orow('Sketch 2', 'P1'),
            orow('Sketch 3', 'P2'),
        ], '<div class="featrow" style="margin-top:4px"><span>Features:</span><b>Bridge 1</b><span class="tag" style="margin-left:auto">ok</span></div>'),
        cube_block(OBLIQUE, 'Persp'),
        TRIAD,
        tabs(active='Part 1'),
        note(390, 96, 1, 'New body creates Bridge 1 as its own solid body and feature row. Join fuses bridge + both bodies into Body 1 (G12).', 270),
    ),
)

# ------------------------------------------------------------------------------
# bridge-05-nodes-move-follow
# ------------------------------------------------------------------------------
n2mx, n2my = pt2d((20, 0, 40))
tl = [pt2d((-20, -5, 17)), pt2d((20, -5, 37)), pt2d((20, 5, 43)), pt2d((-20, 5, 23))]
tl_pts = ' '.join(f'{x:.1f},{y:.1f}' for x, y in tl)
ov5 = (
    f'<svg style="position:absolute;inset:0" width="{W}" height="{H}">'
    f'<polygon points="{tl_pts}" fill="#b5bbc0" stroke="#22272b" stroke-width="1.3"/>'
    + node_dot(n1x, n1y, '1')
    + node_dot(n2mx, n2my, '2')
    + '</svg>'
)
write(
    HERE,
    'bridge-05-nodes-move-follow',
    bpg(
        part_svg('lit', cam=CAM_B, s=S_B, c=C_B, solids=BODY1 + BODY2_MOVED, grid=True),
        part_svg('lit', cam=CAM_B, s=S_B, c=C_B, solids=BODY2 + prev_bridge, ghost=True, grid=False),
        ov5,
        f'<div class="lchip" style="left:{int((n1x+n2mx)/2)-34}px;top:{int((n1y+n2my)/2)-42}px">104.4 mm</div>',
        pill('Bracket &middot; <b>Part</b> &middot; Move Body 2 &middot; Bridge 1 recomputed'),
        part_rail_with_bridge(on=''),
        right_rail_live('part', on='Select'),
        right_slider('SNAP', 42, 'var(--or)'),
        outliner_box([orow('Body 1', 'body'), orow('Body 2', 'moved +20 Z'), orow('Bridge 1', 'updated', sel=True)]),
        cube_block(OBLIQUE, 'Persp'),
        TRIAD,
        tabs(active='Part 1'),
        note(98, 96, 1, 'Moving Body 2 moves its face-hosted Sketch 3; dirty-sketch tracking rebuilds Bridge 1 parametrically (G11).', 270),
    ),
)

# ------------------------------------------------------------------------------
# bridge-06-profile-variants
# ------------------------------------------------------------------------------
cards6 = (
    '<div class="cards3">'
    '<div class="vcard"><div><h4>Rectangle (default)</h4><div class="sub">Width &times; Thickness (10 &times; 6 mm)</div></div>'
    '<svg width="240" height="190" viewBox="0 0 240 190">'
    '<rect x="92" y="24" width="56" height="34" fill="#2ec4c622" stroke="#2ec4c6" stroke-width="2.2"/>'
    '<rect x="26" y="102" width="38" height="62" fill="#94999d" stroke="#22272b" stroke-width="1.4"/>'
    '<rect x="176" y="102" width="38" height="62" fill="#94999d" stroke="#22272b" stroke-width="1.4"/>'
    '<rect x="64" y="123" width="112" height="20" fill="#c8ced4" stroke="#22272b" stroke-width="1.4"/>'
    '</svg>'
    '<div class="meta">Profile up = node-1 normal projected &perp; axis (G5)<br/>Ends: Flush (v1 only)</div></div>'
    '<div class="vcard"><div><h4>Round</h4><div class="sub">Diameter (8 mm default)</div></div>'
    '<svg width="240" height="190" viewBox="0 0 240 190">'
    '<circle cx="120" cy="41" r="21" fill="#2ec4c622" stroke="#2ec4c6" stroke-width="2.2"/>'
    '<rect x="26" y="102" width="38" height="62" fill="#94999d" stroke="#22272b" stroke-width="1.4"/>'
    '<rect x="176" y="102" width="38" height="62" fill="#94999d" stroke="#22272b" stroke-width="1.4"/>'
    '<rect x="64" y="123" width="112" height="20" rx="8" fill="#c8ced4" stroke="#22272b" stroke-width="1.4"/>'
    '<line x1="64" y1="133" x2="176" y2="133" stroke="#2ec4c6" stroke-dasharray="4 3" stroke-width="1.4"/>'
    '</svg>'
    '<div class="meta">Last-used sizes remembered in workspace<br/>Ends: Flush (v1 only)</div></div>'
    '<div class="vcard"><div><h4>Custom closed sketch</h4><div class="sub">Pick any closed sketch profile</div></div>'
    '<svg width="240" height="190" viewBox="0 0 240 190">'
    '<path d="M90 56 L90 36 Q120 18 150 36 L150 56 Z" fill="#2ec4c622" stroke="#2ec4c6" stroke-width="2.2"/>'
    '<rect x="26" y="102" width="38" height="62" fill="#94999d" stroke="#22272b" stroke-width="1.4"/>'
    '<rect x="176" y="102" width="38" height="62" fill="#94999d" stroke="#22272b" stroke-width="1.4"/>'
    '<path d="M64 142 L64 128 Q120 112 176 128 L176 142 Z" fill="#c8ced4" stroke="#22272b" stroke-width="1.4"/>'
    '</svg>'
    '<div class="meta">Centered on axis by bbox, unscaled (G6)<br/>Sketch auto-hides on OK</div></div>'
    '</div>'
)
write(
    HERE,
    'bridge-06-profile-variants',
    bpg(
        cards6,
        pill('Bracket &middot; <b>Part</b> &middot; Bridge profile variants'),
        part_rail_with_bridge(on='Bridge'),
        right_rail_live('part', on=''),
        right_slider('WIDTH', 38, 'var(--tq)'),
        tabs(active='Part 1'),
    ),
)

# ------------------------------------------------------------------------------
# bridge-07-inner-touch (752 x 835 inner screen)
# ------------------------------------------------------------------------------
icx, icy = 376, 260
ip1 = (248, 252)
ip2 = (504, 252)
inner_left = (
    '<div class="rail l">'
    '<div class="mdd">Part &#9662;</div>'
    + btn('extrude', 'Extrude')
    + btn('fillet', 'Fillet')
    + btn('boolean', 'Boolean')
    + btn('bridge', 'Bridge', 'on')
    + '<div style="flex:1"></div>'
    + btn('feat', 'Features')
    + '</div>'
)
inner_right = (
    '<div class="rail r">'
    + btn('sel', 'Select')
    + btn('move', 'Move')
    + btn('meas', 'Measure')
    + '<div style="flex:1"></div>'
    + btn('snap', 'Snap')
    + btn('gear', 'Settings')
    + '</div>'
)
inner_svg = (
    f'<svg style="position:absolute;inset:0" width="752" height="835">'
    + grid_svg('lit', CAM_B, 3.2, (icx, icy))
    + '<rect x="168" y="206" width="84" height="92" fill="#9da3a8" stroke="#22272b" stroke-width="1.3"/>'
    + '<rect x="500" y="206" width="84" height="92" fill="#9da3a8" stroke="#22272b" stroke-width="1.3"/>'
    + f'<line x1="{ip1[0]}" y1="{ip1[1]}" x2="{ip2[0]}" y2="{ip2[1]}" stroke="#2ec4c6" stroke-width="2.4" stroke-dasharray="6 4"/>'
    + f'<circle cx="{ip2[0]}" cy="{ip2[1]}" r="26" fill="#2ec4c618" stroke="#2ec4c6" stroke-width="1.5" stroke-dasharray="4 3"/>'
    + node_dot(ip1[0], ip1[1], '1')
    + node_dot(ip2[0], ip2[1], '2')
    + '</svg>'
)
inner_sheet = (
    '<div class="sheet">'
    '<div class="shandle"></div>'
    '<div style="display:flex;justify-content:space-between;align-items:center">'
    '<b style="font-size:13px">Bridge</b>'
    '<span style="font-size:11px;color:var(--dim)">Ends: Flush (v1 only)</span>'
    '</div>'
    '<div style="display:flex;gap:8px;align-items:center">'
    '<span style="font-size:11.5px;color:var(--dim)">Profile</span>'
    '<div class="bseg" style="flex:1"><div class="sel" style="min-height:36px;display:flex;align-items:center;justify-content:center">Rectangle</div><div style="min-height:36px;display:flex;align-items:center;justify-content:center">Round</div><div style="min-height:36px;display:flex;align-items:center;justify-content:center">Sketch</div></div>'
    '</div>'
    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">'
    '<div class="tbtn"><span>Width</span><b>10.0 mm</b></div>'
    '<div class="tbtn"><span>Thick</span><b>6.0 mm</b></div>'
    '</div>'
    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">'
    '<div class="tbtn"><span class="rcirc"></span><span>New body</span></div>'
    '<div class="tbtn"><span class="rcirc on"></span><span>Join both bodies</span></div>'
    '</div>'
    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:2px">'
    '<div class="tbtn" style="justify-content:center">&#10007; Cancel</div>'
    '<div class="tbtn pri" style="justify-content:center">&#10003; OK</div>'
    '</div>'
    '</div>'
)
inner_tabs = (
    '<div class="tabs">'
    '<div class="tab sel">Part 1</div><div class="tab">Sketch 2</div>'
    '<div style="flex:1"></div><div class="tab" style="color:var(--dim)">Files</div>'
    '</div>'
)
write(
    HERE,
    'bridge-07-inner-touch',
    inner_pg(
        f'<style>{EXTRA_CSS}</style>'
        + inner_svg
        + '<div class="pill">Part &middot; <b>Bridge:</b> tap node 2 [1 of 2]</div>'
        + f'<div class="lchip" style="left:340px;top:216px">100.0 mm</div>'
        + inner_left
        + inner_right
        + inner_sheet
        + inner_tabs
        + note(390, 96, 1, 'Touch uses the larger snap radius ring (no magnifier or swipe-down in v1, G17).', 250)
    ),
)

# ------------------------------------------------------------------------------
# bridge-08-node-lost-warning
# ------------------------------------------------------------------------------
ov8 = (
    f'<svg style="position:absolute;inset:0" width="{W}" height="{H}">'
    + node_dot(n1x, n1y, '1')
    + f'<circle cx="{n2x:.1f}" cy="{n2y:.1f}" r="9" fill="#ff8a3d22" stroke="#ff8a3d" stroke-width="2" stroke-dasharray="3 3"/>'
    + f'<text x="{n2x+12:.1f}" y="{n2y-6:.1f}" fill="#ffd166" font-size="12" font-weight="800" font-family="Inter">! missing</text>'
    + '</svg>'
)
write(
    HERE,
    'bridge-08-node-lost-warning',
    bpg(
        part_svg('lit', cam=CAM_B, s=S_B, c=C_B, solids=BODY1 + prev_bridge + BODY2, grid=True),
        ov8,
        bridge_panel(ok_enabled=True, new_checked=True, warn_msg='Bridge node 2 missing &middot; Re-pick a sketch point to update.'),
        pill('Bracket &middot; <b>Part</b> &middot; Bridge 1 warning (last good shape kept)'),
        part_rail_with_bridge(on='Bridge'),
        right_rail_live('part', on=''),
        right_slider('WIDTH', 38, 'var(--tq)'),
        outliner_box(
            [orow('Body 1', 'body'), orow('Body 2', 'body'), orow('Bridge 1', '! warning', sel=True, warn=True), orow('Sketch 2', 'P1')],
            '<div class="featrow warn" style="margin-top:4px"><span>Bridge 1</span><span class="wbadge">!</span></div>',
        ),
        cube_block(OBLIQUE, 'Persp'),
        TRIAD,
        tabs(active='Part 1'),
        note(350, 96, 1, 'If a node sketch or point is deleted, Bridge 1 shows a ! warning and keeps the last good shape until re-picked (G13).', 270),
    ),
)


# ------------------------------------------------------------------------------
# Same-body Bridge & Support mode helpers (bridge-09..12)
# ------------------------------------------------------------------------------
def bridge_panel_v2(
    mode='Two nodes',
    detect_msg='Same body detected',
    direction=None,
    contact_end=None,
    contact_gap=None,
    result_join=True,
    ok_enabled=True,
    warn_msg='',
    width_val='10.00',
    thick_val='6.00',
):
    m_two = 'sel' if mode == 'Two nodes' else ''
    m_sup = 'sel' if mode == 'Support' else ''
    warn_html = f'<div class="bwarn">{warn_msg}</div>' if warn_msg else ''
    detect_html = f'<div class="bdetect"><i></i>{detect_msg}</div>' if detect_msg else ''
    dir_html = (
        f'<div class="brow"><span>Direction</span><div class="bfield"><span>{direction}</span><span class="sfx">&#9662;</span></div></div>'
        if direction else ''
    )
    end_html = ''
    if contact_end:
        opts = ''.join(f'<div class="{"sel" if o == contact_end else ""}">{o}</div>' for o in ('None', 'Taper', 'Foot'))
        end_html = f'<div class="brow"><span>Contact end</span><div class="bseg" style="flex:1">{opts}</div></div>'
    gap_html = (
        f'<div class="brow"><span>Contact gap</span><div class="bfield"><span>{contact_gap}</span><span class="sfx">mm</span></div></div>'
        if contact_gap else ''
    )
    new_cls = 'rcirc' if result_join else 'rcirc on'
    join_cls = 'rcirc on' if result_join else 'rcirc'
    ok_cls = 'ok' if ok_enabled else 'ok dis'
    return (
        '<div class="bpanel">'
        '<div class="hd"><i></i>Bridge</div>'
        + f'<div class="brow"><span>Mode</span><div class="bseg" style="flex:1"><div class="{m_two}">Two nodes</div><div class="{m_sup}">Support</div></div></div>'
        + detect_html
        + warn_html
        + dir_html
        + '<div class="brow"><span>Profile</span><div class="bseg" style="flex:1"><div class="sel">Rectangle</div><div>Round</div><div>Sketch</div></div></div>'
        + f'<div class="brow"><span>Width</span><div class="bfield"><span>{width_val}</span><span class="sfx">mm</span></div></div>'
        + f'<div class="brow"><span>Thickness</span><div class="bfield"><span>{thick_val}</span><span class="sfx">mm</span></div></div>'
        + ('' if mode == 'Support' else '<div class="brow"><span>Rotate</span><div class="bfield"><span>0.0</span><span class="sfx">deg</span></div></div><div class="brow"><span>Ends</span><div class="bfield ro"><span>Flush</span></div></div>')
        + end_html
        + gap_html
        + '<div class="brow" style="align-items:flex-start"><span style="margin-top:6px">Result</span>'
        '<div class="bradio" style="flex:1">'
        f'<label><span class="{new_cls}"></span>New body</label>'
        f'<label><span class="{join_cls}"></span>Join (auto)</label>'
        '</div></div>'
        + f'<div class="dbtns" style="margin-top:4px"><div class="no">&#10007; Cancel</div><div class="{ok_cls}">&#10003; OK</div></div>'
        '</div>'
    )


# ------------------------------------------------------------------------------
# bridge-09-same-body
# ------------------------------------------------------------------------------
U_BODY = [
    box(-56, -20, 0, 56, 20, 14),
    box(-56, -20, 14, -22, 20, 52),
    box(22, -20, 14, 56, 20, 52),
]
u_strut = [box(-22, -5, 31, 22, 5, 37)]
C_SB = (675, 420)
S_SB = 3.8
sn1x, sn1y = pt2d((-22, 0, 34), C_SB, S_SB)
sn2x, sn2y = pt2d((22, 0, 34), C_SB, S_SB)
smidx, smidy = (sn1x + sn2x) / 2, (sn1y + sn2y) / 2
ov9 = (
    f'<svg style="position:absolute;inset:0" width="{W}" height="{H}">'
    f'<line x1="{sn1x:.1f}" y1="{sn1y:.1f}" x2="{sn2x:.1f}" y2="{sn2y:.1f}" stroke="#2ec4c6" stroke-width="2.2" stroke-dasharray="6 4"/>'
    + node_dot(sn1x, sn1y, '1')
    + node_dot(sn2x, sn2y, '2')
    + '</svg>'
)
write(
    HERE,
    'bridge-09-same-body',
    bpg2(
        part_svg('lit', cam=CAM_B, s=S_SB, c=C_SB, solids=U_BODY, grid=True),
        part_svg('lit', cam=CAM_B, s=S_SB, c=C_SB, solids=u_strut, ghost=True, grid=False),
        ov9,
        f'<div class="lchip" style="left:{int(smidx)-34}px;top:{int(smidy)-36}px">120.0 mm</div>',
        bridge_panel_v2(mode='Two nodes', detect_msg='Same body detected', result_join=True, ok_enabled=True),
        pill('Bracket &middot; <b>Part</b> &middot; Bridge &middot; Same body detected (Join preselected)'),
        part_rail_with_bridge(on='Bridge'),
        right_rail_live('part', on=''),
        right_slider('WIDTH', 38, 'var(--tq)'),
        outliner_box([
            orow('Body 1', 'body', sel=True),
            orow('Sketch 4', 'left wall'),
            orow('Sketch 5', 'right wall'),
            orow('Bridge 1 (preview)', 'join'),
        ]),
        cube_block(OBLIQUE, 'Persp'),
        TRIAD,
        tabs(active='Part 1'),
        note(84, 488, 1, 'When both nodes belong to Body 1, Bridge auto-detects same-body mode and preselects Join (New body remains available).', 260),
        note(360, 566, 2, 'Self-union builds one clean solid with flush ends inside the U-slot.', 270),
    ),
)

# ------------------------------------------------------------------------------
# bridge-10-support-mode
# ------------------------------------------------------------------------------
C_OVERHANG = [
    box(-56, -20, 0, 56, 20, 12),
    box(-56, -20, 12, -24, 20, 58),
    box(-24, -20, 46, 46, 20, 58),
]
sup_col = [box(11, -5, 12, 21, 5, 46)]
C_SUP = (675, 425)
S_SUP = 3.8
sp1x, sp1y = pt2d((16, 0, 46), C_SUP, S_SUP)
sp2x, sp2y = pt2d((16, 0, 12), C_SUP, S_SUP)
ov10 = (
    f'<svg style="position:absolute;inset:0" width="{W}" height="{H}">'
    f'<line x1="{sp1x:.1f}" y1="{sp1y:.1f}" x2="{sp2x:.1f}" y2="{sp2y:.1f}" stroke="#ff8a3d" stroke-width="2.2" stroke-dasharray="6 4"/>'
    f'<ellipse cx="{sp2x:.1f}" cy="{sp2y:.1f}" rx="9" ry="5" fill="#2ec4c622" stroke="#2ec4c6" stroke-width="2"/>'
    + node_dot(sp1x, sp1y, '1')
    + '</svg>'
)
write(
    HERE,
    'bridge-10-support-mode',
    bpg2(
        part_svg('lit', cam=CAM_B, s=S_SUP, c=C_SUP, solids=C_OVERHANG, grid=True),
        part_svg('lit', cam=CAM_B, s=S_SUP, c=C_SUP, solids=sup_col, ghost=True, grid=False),
        ov10,
        f'<div class="lchip" style="left:{int(sp1x)+16}px;top:{int((sp1y+sp2y)/2)-12}px;border-color:#ff8a3d;color:#ffd166">&minus;Z &middot; 190.0 mm</div>',
        bridge_panel_v2(
            mode='Support',
            detect_msg='Hits Body 1 below',
            direction='&minus;Z (down)',
            contact_end='None',
            contact_gap='0.0 (fused)',
            result_join=True,
            ok_enabled=True,
        ),
        pill('Bracket &middot; <b>Part</b> &middot; Bridge Support &middot; pick 1 overhang node'),
        part_rail_with_bridge(on='Bridge'),
        right_rail_live('part', on=''),
        right_slider('WIDTH', 38, 'var(--tq)'),
        outliner_box([
            orow('Body 1', 'body', sel=True),
            orow('Sketch 6', 'ledge'),
            orow('Bridge 1 (support)', 'ray hit'),
        ]),
        cube_block(OBLIQUE, 'Persp'),
        TRIAD,
        tabs(active='Part 1'),
        note(84, 514, 1, 'Support mode takes 1 node and casts a kernel ray along Direction (-Z default) to the first face below; no hit disables OK.', 270),
        note(372, 574, 2, 'Contact point re-evaluates automatically on every rebuild when the ledge or floor moves.', 275),
    ),
)

# ------------------------------------------------------------------------------
# bridge-11-support-options
# ------------------------------------------------------------------------------
def support_opt_card(title, sub, meta, kind):
    svg_body = (
        '<rect x="16" y="14" width="128" height="22" rx="3" fill="#8b939b" stroke="#22272b" stroke-width="1.3"/>'
        '<rect x="16" y="182" width="128" height="22" rx="3" fill="#8b939b" stroke="#22272b" stroke-width="1.3"/>'
    )
    if kind == 'fused':
        svg_body += '<rect x="68" y="36" width="24" height="146" fill="#2ec4c644" stroke="#2ec4c6" stroke-width="2"/>'
    elif kind == 'taper':
        svg_body += '<polygon points="68,36 92,36 84,182 76,182" fill="#2ec4c644" stroke="#2ec4c6" stroke-width="2"/>'
    elif kind == 'foot':
        svg_body += (
            '<rect x="68" y="36" width="24" height="134" fill="#2ec4c644" stroke="#2ec4c6" stroke-width="2"/>'
            '<rect x="54" y="170" width="52" height="12" rx="2" fill="#2ec4c666" stroke="#2ec4c6" stroke-width="2"/>'
        )
    else:
        svg_body += (
            '<rect x="68" y="36" width="24" height="130" fill="#2ec4c644" stroke="#2ec4c6" stroke-width="2"/>'
            '<line x1="60" y1="166" x2="108" y2="166" stroke="#ff8a3d" stroke-width="1.5"/>'
            '<line x1="60" y1="182" x2="108" y2="182" stroke="#ff8a3d" stroke-width="1.5"/>'
            '<text x="112" y="178" fill="#ffd166" font-size="11" font-weight="700" font-family="Inter">0.2</text>'
        )
    return (
        '<div class="bcard4">'
        f'<div><h4>{title}</h4><div class="sub">{sub}</div></div>'
        f'<svg width="160" height="218" viewBox="0 0 160 218">{svg_body}</svg>'
        f'<div class="meta">{meta}</div>'
        '</div>'
    )


cards4 = (
    '<div class="bcards4">'
    + support_opt_card('Fused (gap 0)', 'one solid union', 'Default: joins directly to hit face', 'fused')
    + support_opt_card('Taper', 'narrower tip', '50% contact tip for easier snap-off', 'taper')
    + support_opt_card('Foot', 'wider base pad', 'Flared pad spreads contact load', 'foot')
    + support_opt_card('Breakaway gap', '0.2 mm clearance', 'Separate New body for 3D printing', 'gap')
    + '</div>'
)
write(
    HERE,
    'bridge-11-support-options',
    bpg2(
        cards4,
        bridge_panel_v2(
            mode='Support',
            detect_msg='Hits Body 1 below',
            direction='&minus;Z (down)',
            contact_end='Taper',
            contact_gap='0.2 (breakaway)',
            result_join=False,
            ok_enabled=True,
        ),
        pill('Bracket &middot; <b>Part</b> &middot; Bridge Support options &middot; End &amp; Gap'),
        part_rail_with_bridge(on='Bridge'),
        right_rail_live('part', on=''),
        right_slider('WIDTH', 38, 'var(--tq)'),
        tabs(active='Part 1'),
        note(348, 500, 1, 'Contact end (None | Taper | Foot) shapes the hit end only. Contact gap &gt; 0 (default 0.2 mm) creates a separate New body.', 390),
    ),
)

# ------------------------------------------------------------------------------
# bridge-12-self-intersect-warning
# ------------------------------------------------------------------------------
W_BODY = [
    box(-66, -20, 0, 66, 20, 12),
    box(-66, -20, 12, -44, 20, 52),
    box(-12, -20, 12, 12, 20, 52),
    box(44, -20, 12, 66, 20, 52),
]
C_W = (455, 465)
S_W = 3.4
wn1x, wn1y = pt2d((-44, 0, 34), C_W, S_W)
wn2x, wn2y = pt2d((44, 0, 34), C_W, S_W)
hx0, hy0 = pt2d((-12, 0, 37), C_W, S_W)
hx1, hy1 = pt2d((12, 0, 37), C_W, S_W)
hx2, hy2 = pt2d((12, 0, 31), C_W, S_W)
hx3, hy3 = pt2d((-12, 0, 31), C_W, S_W)
ov12 = (
    f'<svg style="position:absolute;inset:0" width="{W}" height="{H}">'
    '<defs><pattern id="bhatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">'
    '<line x1="0" y1="0" x2="0" y2="7" stroke="#ff8a3d" stroke-width="2"/></pattern></defs>'
    f'<line x1="{wn1x:.1f}" y1="{wn1y:.1f}" x2="{wn2x:.1f}" y2="{wn2y:.1f}" stroke="#2ec4c6" stroke-width="2.2" stroke-dasharray="6 4"/>'
    f'<polygon points="{hx0:.1f},{hy0:.1f} {hx1:.1f},{hy1:.1f} {hx2:.1f},{hy2:.1f} {hx3:.1f},{hy3:.1f}" fill="url(#bhatch)" stroke="#ff8a3d" stroke-width="2"/>'
    + node_dot(wn1x, wn1y, '1')
    + node_dot(wn2x, wn2y, '2')
    + '</svg>'
)
warn_modal_12 = (
    '<div class="bwarnmodal">'
    '<div class="whd"><span>&#9888;</span><span>Bridge passes through Body 1</span></div>'
    '<div class="wcopy">Straight bridge path crosses 24.0 mm of internal material in the middle wall.</div>'
    '<div class="wact">Keep (fuse anyway)</div>'
    '<div class="wact sub"><span>Flip direction</span><span style="font-size:10.5px;color:var(--dim)">Support only</span></div>'
    '<div class="wact foc">Cancel</div>'
    '</div>'
)
write(
    HERE,
    'bridge-12-self-intersect-warning',
    bpg2(
        part_svg('lit', cam=CAM_B, s=S_W, c=C_W, solids=W_BODY, grid=True),
        ov12,
        warn_modal_12,
        pill('Bracket &middot; <b>Part</b> &middot; Bridge warning &middot; passes through Body 1'),
        part_rail_with_bridge(on='Bridge'),
        right_rail_live('part', on=''),
        right_slider('SNAP', 42, 'var(--or)'),
        outliner_box([
            orow('Body 1', 'body', sel=True),
            orow('Sketch 4', 'left pocket'),
            orow('Sketch 7', 'right pocket'),
        ]),
        cube_block(OBLIQUE, 'Persp'),
        TRIAD,
        tabs(active='Part 1'),
        note(92, 96, 1, 'Hatched zone marks where a straight bridge intersects Body 1 itself (no automatic re-route in v1).', 270),
        note(616, 332, 2, 'Cancel is focused safely by default; Keep fuses anyway and Flip direction reverses a Support ray.', 312),
    ),
)

# ------------------------------------------------------------------------------
# bridge-13-inner-same-body (752 x 835 inner screen)
# ------------------------------------------------------------------------------
ip13_a = (284, 240)
ip13_b = (468, 240)
inner_svg_13 = (
    f'<svg style="position:absolute;inset:0" width="752" height="835">'
    + grid_svg('lit', CAM_B, 3.2, (icx, icy))
    + '<path d="M160 176 H284 V280 H468 V176 H592 V348 H160 Z" fill="#9da3a8" stroke="#22272b" stroke-width="1.4"/>'
    + f'<line x1="{ip13_a[0]}" y1="{ip13_a[1]}" x2="{ip13_b[0]}" y2="{ip13_b[1]}" stroke="#2ec4c6" stroke-width="2.4" stroke-dasharray="6 4"/>'
    + f'<circle cx="{ip13_b[0]}" cy="{ip13_b[1]}" r="26" fill="#2ec4c618" stroke="#2ec4c6" stroke-width="1.5" stroke-dasharray="4 3"/>'
    + node_dot(ip13_a[0], ip13_a[1], '1')
    + node_dot(ip13_b[0], ip13_b[1], '2')
    + '</svg>'
)
inner_sheet_13 = (
    '<div class="sheet" style="left:84px;right:84px;bottom:62px">'
    '<div class="shandle"></div>'
    '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px">'
    '<b style="font-size:13px">Bridge</b>'
    '<div class="bdetect" style="padding:3px 8px"><i></i>Same body detected</div>'
    '</div>'
    '<div style="display:flex;gap:8px;align-items:center">'
    '<span style="font-size:11.5px;color:var(--dim)">Mode</span>'
    '<div class="bseg" style="flex:1"><div class="sel" style="min-height:36px;display:flex;align-items:center;justify-content:center">Two nodes</div><div style="min-height:36px;display:flex;align-items:center;justify-content:center">Support</div></div>'
    '</div>'
    '<div style="display:flex;gap:8px;align-items:center">'
    '<span style="font-size:11.5px;color:var(--dim)">Profile</span>'
    '<div class="bseg" style="flex:1"><div class="sel" style="min-height:36px;display:flex;align-items:center;justify-content:center">Rectangle</div><div style="min-height:36px;display:flex;align-items:center;justify-content:center">Round</div><div style="min-height:36px;display:flex;align-items:center;justify-content:center">Sketch</div></div>'
    '</div>'
    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">'
    '<div class="tbtn"><span>Width</span><b>10.0 mm</b></div>'
    '<div class="tbtn"><span>Thick</span><b>6.0 mm</b></div>'
    '</div>'
    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">'
    '<div class="tbtn"><span class="rcirc"></span><span>New body</span></div>'
    '<div class="tbtn"><span class="rcirc on"></span><span>Join (auto)</span></div>'
    '</div>'
    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:2px">'
    '<div class="tbtn" style="justify-content:center">&#10007; Cancel</div>'
    '<div class="tbtn pri" style="justify-content:center">&#10003; OK</div>'
    '</div>'
    '</div>'
)
write(
    HERE,
    'bridge-13-inner-same-body',
    inner_pg(
        f'<style>{EXTRA_CSS_V2}</style>'
        + inner_svg_13
        + '<div class="pill">Part &middot; <b>Bridge:</b> tap node 2 on Body 1</div>'
        + '<div class="lchip" style="left:344px;top:204px">120.0 mm</div>'
        + inner_left
        + inner_right
        + inner_sheet_13
        + inner_tabs
        + note(390, 96, 1, 'Same-body detection preselects Join (auto); Support mode takes 1 tap then OK.', 255)
    ),
)
