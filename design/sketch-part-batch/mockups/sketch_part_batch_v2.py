# Mockup generator for Sketch & Part workflow batch (PR 2: design/sketch-part-batch-mockups).
# Generates 8 desktop (1280 x 720) frames and 3 inner-screen (752 x 835 CSS px at 3x, crease x = 376) frames.
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'mockup-kit'))
from desktop_kit import (  # noqa: E402
    BRACKET,
    CURSOR,
    H,
    I,
    LIT_BG,
    OBLIQUE,
    SLIDERS,
    TOP,
    TRIAD,
    W,
    chip,
    cube_block,
    gizmo_svg,
    grid_svg,
    left_rail_live,
    page,
    part_svg,
    pill,
    proj,
    right_rail_live,
    right_slider,
    tabs,
    write,
)
from sketch_tools_kit import EXTRA_CSS, note  # noqa: E402

SPB_CSS = EXTRA_CSS + '''
.mlabel{font-size:9.5px;letter-spacing:.6px;text-transform:uppercase;color:var(--dim);font-weight:700;margin:2px 0 2px 4px;align-self:flex-start}
.mdd{width:62px;height:30px;border-radius:9px;background:var(--bg);border:1px solid var(--line);display:flex;align-items:center;justify-content:space-between;padding:0 6px 0 8px;box-sizing:border-box;font-size:11.5px;font-weight:700;color:var(--txt);margin-bottom:4px}
.mdd i{border:4px solid transparent;border-top-color:var(--dim);margin-top:4px}
.panel{position:absolute;background:#262a2ef0;border:1px solid var(--line);border-radius:16px;padding:12px 14px;box-shadow:0 8px 24px #000a;color:var(--txt);font-size:12px}
.selbar{position:absolute;left:368px;top:54px;padding:6px 10px;background:#262a2ed9;border:1px solid var(--line);border-radius:14px;display:flex;gap:8px;align-items:center;box-shadow:0 8px 24px #0008}
.selbar .seg{display:flex;background:var(--bg);border-radius:8px;padding:2px;gap:2px}
.selbar .seg div{padding:4px 8px;border-radius:6px;font-size:11px;color:var(--dim)}
.selbar .seg .sel{background:var(--panel2);color:var(--txt);font-weight:600}
.outl{position:absolute;right:84px;top:60px;bottom:56px;width:236px;background:#262a2ef2;border:1px solid var(--line);border-radius:16px;padding:10px;display:flex;flex-direction:column;gap:6px}
.oh{display:flex;align-items:center;justify-content:space-between;font-size:12px;font-weight:700;color:var(--txt);padding:2px 4px 6px;border-bottom:1px solid var(--line)}
.orow{display:flex;align-items:center;gap:6px;padding:5px 7px;border-radius:8px;font-size:12px;color:var(--txt)}
.orow.sel{background:#2ec4c622;border:1px solid #2ec4c688}
.orow.dim{color:var(--dim)}
.orow .tag{margin-left:auto;font-size:10px;padding:1px 6px;border-radius:999px;background:#1b1e21;border:1px solid var(--line);color:var(--dim)}
.orow .tag.hid{border-color:#ff8a3d88;color:#ff8a3d}
.eye{width:16px;height:16px;flex:none;display:inline-flex;align-items:center;justify-content:center;color:var(--txt)}
.eye.off{color:#6d767e}
.btn.newsk{border:1px solid var(--tq);background:#2ec4c622;color:var(--tq)}
.toggle-row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:6px 8px;border-radius:8px}
.sw{width:34px;height:18px;border-radius:999px;background:#1b1e21;border:1px solid var(--line);position:relative;flex:none}
.sw i{position:absolute;top:2px;left:2px;width:12px;height:12px;border-radius:6px;background:var(--dim)}
.sw.on{background:#2ec4c633;border-color:var(--tq)}
.sw.on i{left:18px;background:var(--tq)}
.field.focus{border:2px solid var(--tq);box-shadow:0 0 0 2px #2ec4c633}
.sfx{color:var(--dim);font-size:11.5px;margin-left:6px;flex:none}
.chipbar{display:flex;flex-wrap:wrap;gap:5px;margin-top:2px}
.pchip{font-size:11px;padding:3px 8px;border-radius:999px;background:#1b1e21;border:1px solid var(--tq);color:var(--txt)}
.ubtn{display:flex;align-items:center;justify-content:center;gap:6px;padding:6px 10px;border-radius:9px;border:1px solid #ff8a3d;background:#ff8a3d22;color:#ffd166;font-weight:700;font-size:11.5px}
.ubtn.off{border-color:var(--line);background:var(--bg);color:var(--dim);font-weight:600}
'''

INNER_CSS = '''
:root{--bg:#1b1e21;--panel:#262a2e;--panel2:#2f3439;--line:#3a4046;--txt:#d9dde1;--dim:#8b939b;--tq:#2ec4c6;--or:#ff8a3d}
*{box-sizing:border-box;margin:0;padding:0}
body{width:752px;height:835px;overflow:hidden;position:relative;background:radial-gradient(ellipse at 50% 40%, #2a3036 0%, #17191c 100%);font-family:Inter,Roboto,"Segoe UI",sans-serif;color:var(--txt);user-select:none}
.crease{position:absolute;left:376px;top:0;bottom:0;border-left:1px dashed #3a404688;pointer-events:none}
.rail{position:absolute;top:10px;bottom:56px;width:68px;background:var(--panel);border:1px solid var(--line);border-radius:18px;padding:8px 0;display:flex;flex-direction:column;align-items:center;gap:4px}
.rail.l{left:10px}.rail.r{right:10px}
.btn{width:56px;min-height:46px;border-radius:12px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;font-size:9.5px;color:var(--txt);text-align:center}
.btn svg{width:19px;height:19px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.btn.on{border:1.5px solid var(--tq);background:#2ec4c622;color:var(--tq)}
.btn.newsk{border:1.5px solid var(--tq);background:#2ec4c622;color:var(--tq)}
.btn.off{opacity:.45}
.mdd{width:58px;min-height:44px;border-radius:10px;background:var(--bg);border:1px solid var(--line);display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;gap:4px}
.pill{position:absolute;left:50%;transform:translateX(-50%);top:12px;background:#262a2ef0;border:1px solid var(--line);border-radius:12px;padding:7px 14px;font-size:12px;white-space:nowrap}
.pill b{color:var(--tq)}
.slider{position:absolute;top:300px;height:210px;width:26px;border-radius:13px;background:#262a2ed9;border:1px solid var(--line);display:flex;flex-direction:column;align-items:center;justify-content:space-between;padding:8px 0;font-size:9px;font-weight:700}
.slider.l{left:84px;color:var(--tq)}.slider.r{right:84px;color:var(--or)}
.tabs{position:absolute;left:10px;right:10px;bottom:8px;height:46px;background:var(--panel);border:1px solid var(--line);border-radius:14px;display:flex;align-items:center;gap:6px;padding:0 8px}
.tab{min-height:44px;padding:0 12px;border-radius:9px;display:inline-flex;align-items:center;gap:6px;font-size:12px}
.tab.sel{background:var(--panel2);border-bottom:2px solid var(--tq)}
.card{position:absolute;background:#262a2ef2;border:1px solid var(--line);border-radius:16px;padding:10px;box-shadow:0 8px 24px #000a;display:flex;flex-direction:column;gap:8px;font-size:12px}
.tbtn{min-height:44px;padding:0 12px;border-radius:10px;border:1px solid var(--line);background:var(--bg);display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px;color:var(--txt)}
.tbtn.pri{border-color:var(--tq);background:#2ec4c622;color:var(--tq);font-weight:700}
.tbtn.warn{border-color:var(--or);background:#ff8a3d22;color:#ffd166;font-weight:700}
.mi{min-height:44px;padding:0 12px;border-radius:10px;display:flex;align-items:center;gap:8px;font-size:13px}
.mi.hov{background:var(--panel2);color:var(--tq)}
.note{position:absolute;font-size:10.5px;color:#0d1f20;background:#ffd166;border-radius:10px;padding:5px 8px;box-shadow:0 3px 10px #0008;max-width:210px;line-height:1.3}
.note b{display:inline-flex;width:16px;height:16px;border-radius:8px;background:#0d1f20;color:#ffd166;align-items:center;justify-content:center;font-size:9.5px;margin-right:4px}
'''

EYE_OPEN = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6z"/><circle cx="12" cy="12" r="2.5"/></svg>'
EYE_SLASH = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6z"/><path d="M4 4l16 16"/></svg>'


def pg(*parts, bg=LIT_BG):
    return page(*parts, bg=bg).replace('</style>', SPB_CSS + '</style>', 1)


def inner_pg(body_html):
    return f'<!doctype html><html><head><meta charset="utf-8"><style>{INNER_CSS}</style></head><body>{body_html}<div class="crease"></div></body></html>'


def sketch_rail_with_new(on='', new_active=False):
    r = left_rail_live('sketch', on=on)
    marker = '<div class="sep"></div>'
    new_btn = (
        '<div class="btn newsk' + (' on' if new_active else '') + '">'
        '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>New sketch</div>'
    )
    i = r.index(marker)
    return r[: i + len(marker)] + new_btn + r[i + len(marker) :]


def sel_bar(active='Body'):
    seg = ''.join(f'<div class="{"sel" if x == active else ""}">{x}</div>' for x in ('Auto', 'Body', 'Vertex', 'Edge', 'Face'))
    return f'<div class="selbar"><span style="color:var(--dim);font-size:11px">Select</span><div class="seg">{seg}</div><div class="seg"><div>X-ray</div></div></div>'


def quad_svg(pts3d, cam=OBLIQUE, s=4.2, c=(640, 400), fill='#2ec4c622', stroke='#2ec4c6', label='', lpos=None, dash=''):
    q = [proj(p, cam, s, c) for p in pts3d]
    pstr = ' '.join(f'{x:.1f},{y:.1f}' for x, y, _ in q)
    da = f' stroke-dasharray="{dash}"' if dash else ''
    lbl = ''
    if label:
        lx, ly = lpos if lpos else (sum(t[0] for t in q) / len(q), sum(t[1] for t in q) / len(q))
        lbl = f'<text x="{lx:.1f}" y="{ly:.1f}" fill="{stroke}" font-size="12" font-weight="700" text-anchor="middle" font-family="Inter">{label}</text>'
    return f'<polygon points="{pstr}" fill="{fill}" stroke="{stroke}" stroke-width="1.6"{da}/>{lbl}'


def sketch_wire_svg(pts3d, cam=OBLIQUE, s=4.2, c=(640, 400), stroke='#2ec4c6', fill='#2ec4c618', dash=''):
    q = [proj(p, cam, s, c) for p in pts3d]
    pstr = ' '.join(f'{x:.1f},{y:.1f}' for x, y, _ in q)
    da = f' stroke-dasharray="{dash}"' if dash else ''
    dots = ''.join(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="3.5" fill="{stroke}"/>' for x, y, _ in q)
    return f'<polygon points="{pstr}" fill="{fill}" stroke="{stroke}" stroke-width="2"{da}/>{dots}'


def world_origin_svg(cam=OBLIQUE, s=4.2, c=(640, 400)):
    ox, oy, _ = proj((0, 0, 0), cam, s, c)
    xx, xy, _ = proj((55, 0, 0), cam, s, c)
    yx, yy, _ = proj((0, 55, 0), cam, s, c)
    zx, zy, _ = proj((0, 0, 40), cam, s, c)
    return (
        f'<path d="M{ox:.1f} {oy:.1f}L{xx:.1f} {xy:.1f}" stroke="#e5534b" stroke-width="2.2"/>'
        f'<path d="M{ox:.1f} {oy:.1f}L{yx:.1f} {yy:.1f}" stroke="#57ab5a" stroke-width="2.2"/>'
        f'<path d="M{ox:.1f} {oy:.1f}L{zx:.1f} {zy:.1f}" stroke="#539bf5" stroke-width="1.8" stroke-dasharray="4 3"/>'
        f'<circle cx="{ox:.1f}" cy="{oy:.1f}" r="7" fill="#ffd166" stroke="#1b1e21" stroke-width="2"/>'
        f'<circle cx="{ox:.1f}" cy="{oy:.1f}" r="2.2" fill="#1b1e21"/>'
        f'<text x="{ox + 12:.1f}" y="{oy + 16:.1f}" fill="#ffd166" font-size="11" font-weight="700" font-family="Inter">Origin (fixed)</text>'
        f'<text x="{xx + 8:.1f}" y="{xy + 4:.1f}" fill="#e5534b" font-size="11" font-weight="700" font-family="Inter">+X</text>'
        f'<text x="{yx - 12:.1f}" y="{yy + 4:.1f}" fill="#57ab5a" font-size="11" font-weight="700" font-family="Inter">+Y</text>'
    )


# --------------------------------------------------------------------------------------
# spb-01: Items 6 & 7 — Sketch mode keeps 3D angle (no Top snap); New sketch at top; Edit sketch
# --------------------------------------------------------------------------------------
sk1_3d = sketch_wire_svg([(-28, -16, 12), (28, -16, 12), (28, 12, 12), (-28, 12, 12)], stroke='#d9dde1', fill='#d9dde114')
cmenu_01 = (
    '<div class="cmenu" style="left:652px;top:292px">'
    '<div class="hov">Edit sketch<span>dbl-click</span></div>'
    '<div>New sketch on face…</div>'
    '<hr><div>Hide</div><div>Rename</div><div>Delete</div>'
    '</div>'
)
write(HERE, 'spb-01-sketch-idle-and-new-sketch', pg(
    part_svg('lit', grid=True),
    f'<svg style="position:absolute;inset:0" width="{W}" height="{H}">{world_origin_svg()}{sk1_3d}</svg>',
    pill('Bracket · <b>Sketch</b> · no active sketch (camera stays in 3D view)'),
    sketch_rail_with_new(),
    right_rail_live('sketch', on='Select'),
    SLIDERS,
    cube_block(OBLIQUE, 'Persp'),
    TRIAD,
    tabs(active='Part 1', extra=('Sketch 1',)),
    cmenu_01,
    CURSOR.format(644, 294),
    note(102, 74, 1, 'Item 6: "New sketch" sits at top of Sketch rail; keeps sketches separate.', 225),
    note(420, 122, 2, 'Item 7: Picking Sketch mode keeps current 3D view (no auto Top snap). Double-click or right-click -> Edit sketch enters a sketch.', 280),
))

# --------------------------------------------------------------------------------------
# spb-02: Items 2, 3 & 8 (REWRITE SCOPE) — Plane picker + View plane + Face sketch
# --------------------------------------------------------------------------------------
xy_q = quad_svg([(-48, -48, 0), (48, -48, 0), (48, 48, 0), (-48, 48, 0)], fill='#539bf524', stroke='#539bf5', label='XY')
xz_q = quad_svg([(-48, 0, -32), (48, 0, -32), (48, 0, 56), (-48, 0, 56)], fill='#57ab5a22', stroke='#57ab5a', label='XZ')
yz_q = quad_svg([(0, -48, -32), (0, 48, -32), (0, 48, 56), (0, -48, 56)], fill='#e5534b22', stroke='#e5534b', label='YZ')
view_q = (
    '<polygon points="485,205 795,205 795,435 485,435" fill="#ffd1661c" stroke="#ffd166" stroke-width="1.8" stroke-dasharray="6 4"/>'
    '<text x="710" y="226" fill="#ffd166" font-size="12" font-weight="700" font-family="Inter">View plane (origin)</text>'
)
plane_card = (
    '<div class="panel" style="left:86px;top:72px;width:238px;display:flex;flex-direction:column;gap:8px">'
    '<div style="font-weight:700;color:var(--tq)">Pick a sketch plane</div>'
    '<div style="font-size:11.5px;color:var(--dim)">Click an origin plane, a solid face, or project from the current camera view:</div>'
    '<div class="row">Origin<div class="seg"><div class="sel">XY</div><div>XZ</div><div>YZ</div></div></div>'
    '<div class="row">Face<span style="color:var(--tq);font-weight:600">Extrude 1 · top</span></div>'
    '<div class="ubtn" style="border-color:#ffd166;background:#ffd16622;color:#ffd166">Project View plane (origin)</div>'
    '<div class="dbtns"><div class="no">✗ Cancel</div><div class="ok">✓ Start sketch</div></div>'
    '</div>'
)
write(HERE, 'spb-02-plane-picker-and-view-plane', pg(
    part_svg('lit', grid=True),
    f'<svg style="position:absolute;inset:0" width="{W}" height="{H}">{xy_q}{xz_q}{yz_q}{view_q}{world_origin_svg()}</svg>',
    pill('Bracket · <b>New sketch</b> · pick XY / XZ / YZ, a face, or View plane'),
    sketch_rail_with_new(new_active=True),
    right_rail_live('sketch', on=''),
    SLIDERS,
    cube_block(OBLIQUE, 'Persp'),
    TRIAD,
    tabs(active='Part 1', extra=('Sketch 1',)),
    plane_card,
    note(840, 198, 1, 'Item 2 & 8 [REWRITE SCOPE]: translucent 3D plane picker (Fusion Create Sketch style) or last selected solid face; auto-switches to Sketch.', 240),
    note(840, 296, 2, 'Item 3 [REWRITE SCOPE]: camera-facing View plane centered at origin (0,0,0).', 240),
))

# --------------------------------------------------------------------------------------
# spb-03: Item 4 + Fix-list #2 (Fix C) — Sketch visibility on mode switch + unified Outliner
# --------------------------------------------------------------------------------------
sk2_vis = sketch_wire_svg([(-26, -14, 12), (26, -14, 12), (26, 10, 12), (-26, 10, 12)], stroke='#2ec4c6', fill='#2ec4c620')
outliner_03 = (
    '<div class="outl">'
    '<div class="oh"><span>Outliner</span><span style="color:var(--tq);font-size:11px;font-weight:600">Show all</span></div>'
    f'<div class="orow"><span class="eye">{EYE_OPEN}</span><span>Origin</span></div>'
    f'<div class="orow"><span class="eye">{EYE_OPEN}</span><span>Bodies (1)</span><span class="tag">group</span></div>'
    f'<div class="orow" style="padding-left:20px"><span class="eye">{EYE_OPEN}</span><span>Bracket Body</span></div>'
    f'<div class="orow"><span class="eye">{EYE_OPEN}</span><span>Sketches (3)</span><span class="tag">group</span></div>'
    f'<div class="orow dim" style="padding-left:20px"><span class="eye off">{EYE_SLASH}</span><span>Sketch 1</span><span class="tag hid">used · hidden</span></div>'
    f'<div class="orow sel" style="padding-left:20px"><span class="eye">{EYE_OPEN}</span><span>Sketch 2</span><span class="tag">unused · visible</span></div>'
    f'<div class="orow dim"><span class="eye off">{EYE_SLASH}</span><span>Refs Folder</span><span class="tag hid">parent off</span></div>'
    f'<div class="orow dim" style="padding-left:20px"><span class="eye off">{EYE_SLASH}</span><span>Sketch 3</span><span class="tag">overridden</span></div>'
    '</div>'
)
ctx_03 = (
    '<div class="cmenu" style="left:820px;top:248px;width:160px">'
    '<div class="hov">Hide<span>H</span></div>'
    '<div>Isolate</div><div>Edit sketch</div><hr><div>Show all</div>'
    '</div>'
)
write(HERE, 'spb-03-sketch-visibility-and-outliner', pg(
    part_svg('lit', grid=True),
    f'<svg style="position:absolute;inset:0" width="{W}" height="{H}">{world_origin_svg()}{sk2_vis}</svg>',
    sel_bar('Body'),
    pill('Bracket · <b>Part</b> · Select · Sketch 2 stays visible until consumed'),
    left_rail_live('part'),
    right_rail_live('part', on='Select'),
    SLIDERS,
    outliner_03,
    ctx_03,
    cube_block(OBLIQUE, 'Persp'),
    TRIAD,
    tabs(active='Part 1', extra=('Sketch 1', 'Sketch 2')),
    note(104, 112, 1, 'Item 4: Mode switch keeps sketches visible until an operation consumes one -> only Sketch 1 hides.', 235),
    note(420, 492, 2, 'Fix C (Fix-list #2): eye on every object & folder; hidden parent overrides children; slashed eye; right-click Show/Hide; Show all.', 300),
))

# --------------------------------------------------------------------------------------
# spb-04: Items 5 & 8 — Part Extrude across all sketches + edge/closed profile + Boolean modifiers
# --------------------------------------------------------------------------------------
ext_panel = (
    '<div class="panel" style="left:86px;top:64px;width:248px;display:flex;flex-direction:column;gap:8px">'
    '<div class="row">Sketch<div class="field act">All visible sketches (2)</div></div>'
    '<div class="row">Select<div class="seg"><div class="sel">Profiles</div><div>Edges</div></div></div>'
    '<div class="chipbar"><span class="pchip">Sk 2 · Profile 1</span><span class="pchip">Sk 3 · Edge 2</span></div>'
    '<div class="row">Depth<div class="field">18.00 <span class="sfx">mm</span></div></div>'
    '<div class="row">Boolean<div class="seg"><div>New</div><div>Join</div><div>Cut</div><div class="sel">Intersect</div></div></div>'
    '<div class="dbtns"><div class="no">✗ Cancel</div><div class="ok">✓ OK</div></div>'
    '</div>'
)
sk_edges_svg = (
    sketch_wire_svg([(-26, -14, 12), (26, -14, 12), (26, 10, 12), (-26, 10, 12)], stroke='#2ec4c6', fill='#2ec4c62c')
    + f'<path d="M{proj((-34, -20, 12), OBLIQUE, 4.2, (640, 400))[0]:.1f} {proj((-34, -20, 12), OBLIQUE, 4.2, (640, 400))[1]:.1f}'
      f'L{proj((34, -20, 12), OBLIQUE, 4.2, (640, 400))[0]:.1f} {proj((34, -20, 12), OBLIQUE, 4.2, (640, 400))[1]:.1f}" stroke="#ffd166" stroke-width="3"/>'
)
write(HERE, 'spb-04-part-all-sketches-and-boolean', pg(
    part_svg('lit', grid=True),
    f'<svg style="position:absolute;inset:0" width="{W}" height="{H}">{world_origin_svg()}{sk_edges_svg}</svg>',
    sel_bar('Body'),
    pill('Bracket · <b>Part</b> · Extrude · pick closed profiles or edges across all sketches'),
    left_rail_live('part', on='Extrude'),
    right_rail_live('part', on=''),
    right_slider('DEPTH', 28, 'var(--tq)'),
    cube_block(OBLIQUE, 'Persp'),
    TRIAD,
    tabs(active='Part 1', extra=('Sketch 2', 'Sketch 3')),
    ext_panel,
    note(356, 122, 1, 'Item 5: With no sketch pre-selected, Part op runs on all visible sketches; closed profiles or edges are pickable.', 255),
    note(356, 232, 2, 'Item 8: Boolean modifiers New | Join | Cut | Intersect (Fusion Extrude/Combine rules).', 255),
))

# --------------------------------------------------------------------------------------
# spb-05: Items 1 & 12 — Part > Split defaults (Axis / Face / Closed sketch) + Apply -> autohide -> Select
# --------------------------------------------------------------------------------------
split_panel = (
    '<div class="panel" style="left:86px;top:64px;width:248px;display:flex;flex-direction:column;gap:8px">'
    '<div class="row">Body<div class="field">Bracket Body</div></div>'
    '<div class="row">Split by<div class="seg"><div class="sel">Axis</div><div>Face</div><div>Sketch</div></div></div>'
    '<div class="row">Target<div class="field act">Z axis (default)</div></div>'
    '<div class="row">Keep<div class="seg"><div class="sel">Both</div><div>Side A</div><div>Side B</div></div></div>'
    '<div class="dbtns"><div class="no">✗ Cancel</div><div class="ok">✓ OK</div></div>'
    '</div>'
)
split_cut_plane = quad_svg([(0, -35, -8), (0, 35, -8), (0, 35, 70), (0, -35, 70)], fill='#ff8a3d24', stroke='#ff8a3d', label='Split cut', dash='6 4')
write(HERE, 'spb-05-split-defaults-and-panel-autohide', pg(
    part_svg('lit', grid=True),
    f'<svg style="position:absolute;inset:0" width="{W}" height="{H}">{world_origin_svg()}{split_cut_plane}</svg>',
    sel_bar('Body'),
    pill('Bracket · <b>Part</b> · Split · defaults to Axis, Selected Face, or Closed Sketch'),
    left_rail_live('part', on='Split'),
    right_rail_live('part', on=''),
    right_slider('OFFS', 50, 'var(--tq)'),
    cube_block(OBLIQUE, 'Persp'),
    TRIAD,
    tabs(active='Part 1', extra=('Sketch 1',)),
    split_panel,
    note(356, 118, 1, 'Item 12: Part > Split defaults to an axis (X/Y/Z or construction axis), a selected face, or a closed sketch profile.', 255),
    note(356, 224, 2, 'Item 1: Clicking ✓ OK / Apply autohides the tool panel and automatically switches active tool to Select (right rail).', 260),
))

# --------------------------------------------------------------------------------------
# spb-06: Items 9 & 10 (REWRITE SCOPE) — Standard Move gizmo + Plane unlock + Fixed Origin
# --------------------------------------------------------------------------------------
moved_sk = sketch_wire_svg([(-20, -10, 32), (30, -10, 32), (30, 18, 32), (-20, 18, 32)], stroke='#2ec4c6', fill='#2ec4c622')
orig_sk = sketch_wire_svg([(-20, -10, 0), (30, -10, 0), (30, 18, 0), (-20, 18, 0)], stroke='#8b939b', fill='none', dash='4 4')
ox0, oy0, _ = proj((5, 4, 0), OBLIQUE, 4.2, (640, 400))
ox1, oy1, _ = proj((5, 4, 32), OBLIQUE, 4.2, (640, 400))
z_lift_line = f'<path d="M{ox0:.1f} {oy0:.1f}L{ox1:.1f} {oy1:.1f}" stroke="#539bf5" stroke-width="1.8" stroke-dasharray="5 3"/>'
move_panel = (
    '<div class="panel" style="left:86px;top:64px;width:244px;display:flex;flex-direction:column;gap:8px">'
    '<div class="row">Target<div class="field">Sketch 2 (unlocked)</div></div>'
    '<div class="ubtn">🔓 Plane unlocked — Z free</div>'
    '<div class="row">X<div class="field">0.00 <span class="sfx">mm</span></div></div>'
    '<div class="row">Y<div class="field">0.00 <span class="sfx">mm</span></div></div>'
    '<div class="row">Z<div class="field act">32.00 <span class="sfx">mm</span></div></div>'
    '<div class="row">Snap<div class="seg"><div>Off</div><div class="sel">1 mm</div><div>Grid</div></div></div>'
    '<div class="dbtns"><div class="no">✗ Cancel</div><div class="ok">✓ OK</div></div>'
    '</div>'
)
write(HERE, 'spb-06-move-widget-plane-unlock-origin', pg(
    part_svg('lit', grid=True, ghost=True),
    f'<svg style="position:absolute;inset:0" width="{W}" height="{H}">{world_origin_svg()}{orig_sk}{z_lift_line}{moved_sk}</svg>',
    gizmo_svg((5, 4, 32), active='z', rings=True),
    chip(675, 224, 'ΔZ <b>+32.00 mm</b> (off original plane)'),
    pill('Bracket · <b>Sketch 2</b> · Move · Plane unlocked (world Origin stays fixed)'),
    left_rail_live('sketch'),
    right_rail_live('sketch', on='Move'),
    right_slider('STEP', 25, 'var(--tq)'),
    cube_block(OBLIQUE, 'Persp'),
    TRIAD,
    tabs(active='Sketch 2', extra=('Sketch 2',)),
    move_panel,
    note(350, 96, 1, 'Item 9 [REWRITE SCOPE]: standard CAD 3D Move widget (axes, planes, rotation rings) + Plane Unlock button lets sketch move off original Z.', 255),
    note(350, 480, 2, 'Item 10: Origin (gold) & X (red) / Y (green) axes stay visually fixed at world (0,0,0) while sketch moves.', 250),
))

# --------------------------------------------------------------------------------------
# spb-07: Restored ground/sketch grid (ON by default in Sketch, Part & CAM; Shift+G / Settings toggle)
# --------------------------------------------------------------------------------------
locked_grid = (
    f'<svg style="position:absolute;inset:0" width="{W}" height="{H}">'
    '<defs><pattern id="lg" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0H0V24" fill="none" stroke="#3b434c"/></pattern></defs>'
    f'<rect width="{W}" height="{H}" fill="url(#lg)"/>'
    f'{world_origin_svg(TOP, 4.4, (620, 380))}'
    f'{sketch_wire_svg([(-30, -20, 0), (30, -20, 0), (30, 20, 0), (-30, 20, 0)], TOP, 4.4, (620, 380))}'
    '</svg>'
)
settings_07 = (
    '<div class="panel" style="right:84px;top:58px;width:236px;display:flex;flex-direction:column;gap:6px">'
    '<div style="font-weight:700;padding:2px 4px;border-bottom:1px solid var(--line)">Settings</div>'
    '<div class="toggle-row"><span>Show grid</span><span class="sw on"><i></i></span></div>'
    '<div style="font-size:11px;color:var(--dim);padding:0 8px">Default: On · shown in Sketch, Part, and CAM (Shift+G).</div>'
    '<div class="toggle-row"><span>Units</span><span style="color:var(--tq)">mm</span></div>'
    '<div class="toggle-row"><span>Command search…</span><span class="kbd">/</span></div>'
    '<div class="toggle-row"><span>About</span><span style="color:var(--dim)">›</span></div>'
    '</div>'
)
write(HERE, 'spb-07-locked-view-grid-and-settings', pg(
    locked_grid,
    pill('Bracket · <b>Sketch 1</b> · Grid ON by default (Sketch, Part &amp; CAM)'),
    left_rail_live('sketch'),
    right_rail_live('sketch', on='Settings'),
    cube_block(TOP, 'Ortho'),
    '<div style="position:absolute;right:152px;bottom:146px;padding:2px 6px;border-radius:6px;background:#2ec4c6;color:#0d1f20;font-size:10px;font-weight:800">🔒 TOP</div>',
    TRIAD,
    tabs(active='Sketch 1', extra=('Sketch 1',)),
    settings_07,
    note(110, 120, 1, 'Ground &amp; sketch grid is visible by default across Sketch (2D/3D), Part, and CAM (supersedes locked-only hiding).', 260),
    note(740, 290, 2, 'Show/Hide grid toggle in Settings &amp; Snap (Shift+G; default On). Right slider hides while right menu is open.', 215),
))

# --------------------------------------------------------------------------------------
# spb-08: Fix-list #4 (C42), #5 (C46), #6 (C43), #7 (Features/Pattern vs SelectionBar), #16 (C47)
# --------------------------------------------------------------------------------------
feat_panel_08 = (
    '<div class="panel" style="left:84px;top:64px;width:258px;display:flex;flex-direction:column;gap:8px">'
    '<div style="font-weight:700">Features &amp; Pattern (clear of SelectionBar)</div>'
    '<div class="row">Spacing<div class="field focus">25.00</div><span class="sfx">mm</span></div>'
    '<div style="font-size:11px;color:var(--dim)">Fix #6 (C43): 6 px gap between focus ring and "mm" suffix.</div>'
    '</div>'
)
snap_menu_08 = (
    '<div class="panel" style="right:84px;top:248px;width:190px;display:flex;flex-direction:column;gap:5px">'
    '<div class="toggle-row"><b>Snap</b><span class="sw on"><i></i></span></div>'
    '<div style="font-size:11.5px;color:var(--dim);padding:2px 8px">Grid · 5 mm ✓</div>'
    '<div style="font-size:11.5px;color:var(--dim);padding:2px 8px">Node / Mid / Center ✓</div>'
    '</div>'
)
ctx_08 = (
    '<div class="cmenu" style="left:162px;top:370px">'
    '<div class="hov">Move<span>G</span></div>'
    '<div>Duplicate<span>Ctrl+D</span></div><div>Hide</div>'
    '</div>'
)
empty_part_08 = (
    '<div class="panel" style="left:450px;top:280px;width:360px;text-align:center;display:flex;flex-direction:column;gap:8px">'
    '<div style="font-weight:700">No bodies in Part 1 yet (Fix #16 · C47)</div>'
    '<div style="font-size:11.5px;color:var(--dim)">Non-blocking card: orbit &amp; ViewCube keep working around it.</div>'
    '</div>'
)
write(HERE, 'spb-08-ui-bugfixes-layout-and-anchors', pg(
    f'<svg style="position:absolute;inset:0" width="{W}" height="{H}">{grid_svg("lit")}{world_origin_svg()}</svg>',
    sel_bar('Body'),
    feat_panel_08,
    snap_menu_08,
    ctx_08,
    empty_part_08,
    pill('Bracket · <b>Part</b> · UI Bugfix Layout &amp; Anchors (1280 × 720)'),
    left_rail_live('part', on='Features'),
    right_rail_live('part', on='Snap'),
    SLIDERS,
    cube_block(OBLIQUE, 'Persp'),
    TRIAD,
    tabs(active='Part 1'),
    note(368, 108, 1, 'Fix #7: SelectionBar shifts right (x=368) so Features (right <= 342) and Pattern never overlap at 1280×720.', 270),
    note(162, 488, 2, 'Fix #4 (C42): Context menu clears rails &amp; right slider. Fix #14 error modals in design/errors/err-01..05.', 245),
    note(740, 212, 3, 'Fix #5 (C46): Snap menu anchors beside right-rail Snap button (not left rail).', 235),
))

# --------------------------------------------------------------------------------------
# Inner screen 1: spb-inner-01-plane-picker-and-new-sketch (752 x 835 at 3x)
# --------------------------------------------------------------------------------------
inner1 = (
    f'<svg style="position:absolute;inset:0" width="752" height="835">'
    f'{grid_svg("lit", OBLIQUE, 3.2, (530, 410))}'
    f'{quad_svg([(-36, -36, 0), (36, -36, 0), (36, 36, 0), (-36, 36, 0)], OBLIQUE, 3.2, (530, 410), fill="#539bf524", stroke="#539bf5", label="XY")}'
    f'{quad_svg([(-36, 0, -26), (36, 0, -26), (36, 0, 42), (-36, 0, 42)], OBLIQUE, 3.2, (530, 410), fill="#57ab5a22", stroke="#57ab5a", label="XZ")}'
    '<rect x="415" y="210" width="230" height="170" fill="#ffd1661c" stroke="#ffd166" stroke-width="1.6" stroke-dasharray="6 4"/>'
    '<text x="530" y="232" fill="#ffd166" font-size="11" font-weight="700" text-anchor="middle">View plane (origin)</text>'
    f'{world_origin_svg(OBLIQUE, 3.2, (530, 410))}'
    '</svg>'
    '<div class="rail l">'
    '<div class="mdd">Sketch ▾</div>'
    '<div class="btn newsk"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>New sketch</div>'
    f'<div class="btn"><svg viewBox="0 0 24 24">{I["line"]}</svg>Line</div>'
    f'<div class="btn"><svg viewBox="0 0 24 24">{I["rect"]}</svg>Rect</div>'
    f'<div class="btn"><svg viewBox="0 0 24 24">{I["circle"]}</svg>Circle</div>'
    f'<div class="btn"><svg viewBox="0 0 24 24">{I["dim"]}</svg>Dim</div>'
    '</div>'
    f'<div class="rail r"><div class="btn on"><svg viewBox="0 0 24 24">{I["sel"]}</svg>Select</div><div class="btn"><svg viewBox="0 0 24 24">{I["move"]}</svg>Move</div><div class="btn"><svg viewBox="0 0 24 24">{I["snap"]}</svg>Snap</div><div class="btn"><svg viewBox="0 0 24 24">{I["gear"]}</svg>Settings</div></div>'
    '<div class="slider r"><span>S</span><span>N</span></div>'
    '<div class="pill">Bracket · <b>New sketch</b> · 3D view preserved</div>'
    '<div class="card" style="left:86px;top:64px;width:278px">'
    '<div style="font-weight:700;color:var(--tq)">Pick sketch plane (&gt;=44 px)</div>'
    '<div class="tbtn pri"><span>XY / XZ / YZ plane</span><span>3D pick</span></div>'
    '<div class="tbtn"><span>Selected solid face</span><span>Face</span></div>'
    '<div class="tbtn warn"><span>Project View plane</span><span>Origin</span></div>'
    '</div>'
    '<div class="tabs"><div class="tab sel">Part 1</div><div class="tab">Sketch 1</div><div class="tab">+</div></div>'
    '<div class="note" style="left:88px;top:290px"><b>1</b>Left of x=376 crease, >=44 px targets; Sketch mode keeps 3D angle until plane picked.</div>'
)
write(HERE, 'spb-inner-01-plane-picker-and-new-sketch', inner_pg(inner1))

# --------------------------------------------------------------------------------------
# Inner screen 2: spb-inner-02-move-gizmo-and-unlock (752 x 835 at 3x)
# --------------------------------------------------------------------------------------
inner2 = (
    f'<svg style="position:absolute;inset:0" width="752" height="835">'
    f'{grid_svg("lit", OBLIQUE, 3.2, (520, 440))}'
    f'{world_origin_svg(OBLIQUE, 3.2, (520, 440))}'
    f'{sketch_wire_svg([(-20, -10, 30), (26, -10, 30), (26, 16, 30), (-20, 16, 30)], OBLIQUE, 3.2, (520, 440))}'
    '</svg>'
    f'<div style="position:absolute;inset:0">{gizmo_svg((4, 4, 30), OBLIQUE, 3.2, (520, 440), active="z", rings=True)}</div>'
    '<div class="rail l"><div class="mdd">Sketch ▾</div><div class="btn newsk">+ New</div></div>'
    f'<div class="rail r"><div class="btn"><svg viewBox="0 0 24 24">{I["sel"]}</svg>Select</div><div class="btn on"><svg viewBox="0 0 24 24">{I["move"]}</svg>Move</div></div>'
    '<div class="pill">Bracket · <b>Sketch 2</b> · Move · Plane unlocked</div>'
    '<div class="card" style="left:86px;top:64px;width:278px">'
    '<div class="tbtn warn"><span>🔓 Plane unlocked (Z free)</span></div>'
    '<div class="tbtn"><span>X · 0.00 mm</span><span>Tap</span></div>'
    '<div class="tbtn"><span>Y · 0.00 mm</span><span>Tap</span></div>'
    '<div class="tbtn pri"><span>Z · +30.00 mm</span><span>Active</span></div>'
    '</div>'
    '<div class="tabs"><div class="tab">Part 1</div><div class="tab sel">Sketch 2</div><div class="tab">+</div></div>'
    '<div class="note" style="left:88px;top:310px"><b>2</b>Move card &amp; Unlock plane left of fold crease; 3D gizmo + fixed Origin in right half.</div>'
)
write(HERE, 'spb-inner-02-move-gizmo-and-unlock', inner_pg(inner2))

# --------------------------------------------------------------------------------------
# Inner screen 3: spb-inner-03-outliner-and-long-press-fix (752 x 835 at 3x)
# --------------------------------------------------------------------------------------
inner3 = (
    f'<svg style="position:absolute;inset:0" width="752" height="835">{grid_svg("lit", OBLIQUE, 3.2, (460, 430))}</svg>'
    '<div class="rail l"><div class="mdd">Part ▾</div><div class="btn">Extrude</div><div class="btn">Split</div></div>'
    f'<div class="rail r"><div class="btn on"><svg viewBox="0 0 24 24">{I["sel"]}</svg>Select</div><div class="btn"><svg viewBox="0 0 24 24">{I["snap"]}</svg>Snap</div><div class="btn"><svg viewBox="0 0 24 24">{I["gear"]}</svg>Settings</div></div>'
    '<div class="pill">Bracket · <b>Part</b> · Long-press (no text select) &amp; Outliner</div>'
    '<div style="position:absolute;left:134px;top:388px;padding:8px 12px;border-radius:10px;background:#262a2e;border:1px solid var(--tq);font-size:12px">Profile 1 · closed</div>'
    '<div class="card" style="left:122px;top:156px;width:210px">'
    '<div class="mi hov">Select other…</div>'
    '<div class="mi">Move</div>'
    '<div class="mi">Hide</div>'
    '<div class="mi">Delete</div>'
    '</div>'
    '<div class="card" style="left:416px;top:64px;width:248px">'
    '<div style="font-weight:700;border-bottom:1px solid var(--line);padding-bottom:6px;display:flex;justify-content:space-between"><span>Outliner (Fix C)</span><span style="color:var(--tq)">Show all</span></div>'
    f'<div class="mi">{EYE_OPEN}<span>Bodies (1)</span></div>'
    f'<div class="mi" style="color:var(--dim)">{EYE_SLASH}<span>Sketch 1 (used)</span></div>'
    f'<div class="mi" style="color:var(--tq)">{EYE_OPEN}<span>Sketch 2 (visible)</span></div>'
    f'<div class="mi" style="color:var(--dim)">{EYE_SLASH}<span>Folder (parent off)</span></div>'
    '</div>'
    '<div class="tabs"><div class="tab sel">Part 1</div><div class="tab">Sketch 2</div><div class="tab">+</div></div>'
    '<div class="note" style="left:88px;top:450px"><b>3</b>Fix #1 + #4: user-select:none stops text highlight &amp; Touch to Search; 44 px menu clears right slider.</div>'
)
write(HERE, 'spb-inner-03-outliner-and-long-press-fix', inner_pg(inner3))
