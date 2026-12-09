# Mockup generator for design/bridge-tool (8 frames: 7 desktop 1280x720 + 1 inner-screen 752x835).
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


def bpg(*parts):
    return pg(*parts, bg=LIT_BG).replace('</style>', EXTRA_CSS + '</style>', 1)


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
