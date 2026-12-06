# Project images on the desktop (1280 x 720): Outliner Images folder, Place card, Two-point scale,
# face-on image under a 2D sketch, and Remove confirm / import-rejected limits.
# Design only (D2). Reuses design/mockup-kit (desktop_kit.py + sketch_tools_kit.py).
# Usage: python project_images_v2.py, then python ../../mockup-kit/render_v2.py --size 1280x720 --scale 1 pi-0*.html
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'mockup-kit'))
from desktop_kit import *  # noqa: F401,F403
from sketch_tools_kit import (  # noqa: E402
    EXTRA_CSS,
    GRID,
    OX,
    OY,
    PPM,
    X,
    Y,
    note,
    row,
    seg,
    srow,
)

TQ = '#2ec4c6'
OR = '#ff8a3d'
GEO = '#e9ecef'
WARN = '#e3b341'
RED = '#e5534b'
OFF_PART = ('Shell', 'Pattern')

CSS_PI = EXTRA_CSS + '''
.mlabel{font-size:9.5px;letter-spacing:.6px;text-transform:uppercase;color:var(--dim);font-weight:700;margin:2px 0 2px 4px;align-self:flex-start}
.mdd{width:62px;height:30px;border-radius:9px;background:var(--bg);border:1px solid var(--line);display:flex;align-items:center;justify-content:space-between;padding:0 6px 0 8px;box-sizing:border-box;font-size:11.5px;font-weight:700;color:var(--txt);margin-bottom:4px}
.mdd i{border:4px solid transparent;border-top-color:var(--dim);margin-top:4px}
.bpanel{position:absolute;right:84px;top:54px;width:296px;display:flex;flex-direction:column;background:#262a2ed9;backdrop-filter:blur(8px);border:1px solid var(--line);border-radius:16px;box-shadow:0 8px 24px #0008;color:var(--txt);font-size:12px}
.bph{display:flex;align-items:center;justify-content:space-between;padding:8px 12px 0;font-size:13px;font-weight:700}
.bpt{display:flex;gap:6px;padding:6px 8px 0}
.bpt span{flex:1;text-align:center;font-size:11px;line-height:13px;padding:3px 2px;color:var(--txt);background:#1b1e2188;border:1px solid var(--line);border-radius:7px}
.bps{margin:6px 8px 0;height:24px;border:1px solid var(--line);border-radius:6px;background:#141619;color:var(--dim);font-size:11.5px;line-height:24px;padding:0 8px}
.bpl{padding:6px 6px 8px}
.brow{display:flex;align-items:center;gap:2px;min-height:26px;border-radius:6px;padding-right:4px}
.brow .bg{width:12px;color:#5d656c;font-size:10px;letter-spacing:-2px}
.brow .bi{width:24px;height:24px;display:flex;align-items:center;justify-content:center;color:var(--dim)}
.brow .bi.on{color:var(--txt)}
.brow .bi.lock{color:#ff8a3d}
.brow .bi svg{width:13px;height:13px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.brow .bn{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px}
.brow.off .bn{opacity:.55}
.brow.sel{background:#1fd1c124}
.brow .tag{flex:none;font-size:9.5px;line-height:14px;padding:0 5px;margin-right:3px;border:1px solid #8b939b80;border-radius:6px;color:#8b939b;white-space:nowrap}
.brow .tag.warn{color:#e3b341;border-color:#e3b34180}
.addimg{flex:none;font-size:10.5px;font-weight:600;color:#0d1f20;background:var(--tq);border-radius:7px;padding:2px 7px;margin-right:4px;white-space:nowrap}
.thumb{flex:none;width:24px;height:17px;border-radius:4px;border:1px solid var(--line);overflow:hidden;margin-right:5px;background:#141619;display:inline-flex;align-items:center;justify-content:center}
.ctx{display:flex;justify-content:space-between;align-items:center;font-size:11.5px;color:var(--dim);margin-bottom:8px;padding-bottom:6px;border-bottom:1px solid var(--line)}
.ctx b{color:var(--txt);font-weight:700;font-size:12.5px}
.slide{position:absolute;left:84px;top:62px;width:276px;background:#262a2ed9;backdrop-filter:blur(8px);border:1px solid var(--line);border-radius:16px;padding:12px 14px;box-shadow:0 8px 24px #0009;color:var(--txt);font-size:12px}
.plist{display:flex;flex-wrap:wrap;gap:4px;justify-content:flex-end;max-width:176px}
.pillbtn{padding:4px 8px;border-radius:7px;background:var(--bg);border:1px solid var(--line);color:var(--dim);font-size:11px;white-space:nowrap}
.pillbtn.sel{background:#2ec4c622;border-color:var(--tq);color:var(--tq);font-weight:600}
.sbar{flex:1;height:6px;border-radius:3px;background:#141619;border:1px solid var(--line);position:relative;margin:0 8px 0 10px}
.sbar .fill{position:absolute;left:0;top:0;bottom:0;border-radius:3px;background:var(--tq)}
.sbar .knob{position:absolute;top:-5px;width:14px;height:14px;border-radius:7px;background:var(--tq);border:2px solid #0d1f20;transform:translateX(-7px)}
.res{margin-top:8px;font-size:11.5px;line-height:1.5;color:var(--dim);background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:7px 9px}
.res b{color:var(--txt);font-weight:700}
.res .tq{color:var(--tq)}
.kbtn{width:26px;height:26px;border-radius:6px;border:1px solid var(--line);background:var(--bg);display:inline-flex;align-items:center;justify-content:center;color:var(--dim);margin-left:5px}
.kbtn svg{width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:1.7}
.chipx{position:absolute;font-size:11.5px;padding:4px 9px;border-radius:8px;background:#0f1113eb;border:1px solid var(--line);color:var(--txt);white-space:nowrap;box-shadow:0 4px 12px #0009}
.cmenu .danger{color:#f38b86}
.cmenu .val{color:var(--dim);font-size:11px;float:right}
.cmenu hr{border:none;border-top:1px solid var(--line);margin:4px 2px}
.imbadge{position:absolute;font-size:11px;padding:3px 8px;border-radius:7px;background:#141619e0;border:1px solid #ff8a3d;color:#ff8a3d;font-weight:600;display:inline-flex;align-items:center;gap:5px;white-space:nowrap}
'''

DOTS = '<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="19" cy="12" r="1.6" fill="currentColor"/></svg>'
UNLOCK = '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.5-2"/></svg>'
LOCK = '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>'
EYE_B = '<svg viewBox="0 0 24 24"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12"/><circle cx="12" cy="12" r="2.5"/></svg>'
EYE_OFF = '<svg viewBox="0 0 24 24"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12"/><circle cx="12" cy="12" r="2.5"/><path d="M4 4l16 16"/></svg>'
FOLDER_IC = '<svg viewBox="0 0 24 24"><path d="M3 6h6l2 2h10v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>'
KEYPAD_IC = '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M8 9h.01M12 9h.01M16 9h.01M8 13h.01M12 13h.01M16 13h.01M8 17h8"/></svg>'

THUMB_BRACKET = ('<svg width="24" height="17" viewBox="0 0 24 17"><rect width="24" height="17" fill="#2c333a"/>'
                 '<rect x="3" y="3" width="18" height="11" rx="3" fill="#6f7a85" stroke="#c8d0d8" stroke-width="0.9"/>'
                 '<circle cx="7.5" cy="8.5" r="2" fill="#22272c"/><circle cx="16.5" cy="8.5" r="2" fill="#22272c"/></svg>')
THUMB_LOGO = ('<svg width="24" height="17" viewBox="0 0 24 17"><rect width="24" height="17" fill="#252c32"/>'
              '<circle cx="12" cy="8.5" r="5" fill="none" stroke="#2ec4c6" stroke-width="1.6"/>'
              '<path d="M9 8.5h6M12 5.5v6" stroke="#e9ecef" stroke-width="1.2"/></svg>')


def rail(mode, on=''):
    r = left_rail('part' if mode == 'Part' else 'sketch', on=on, off=OFF_PART if mode == 'Part' else ())
    a = r.index('<div class="mode">')
    b = r.index('</div></div>', a) + len('</div></div>')
    return r[:a] + f'<div class="mlabel">Mode</div><div class="mdd">{mode}<i></i></div>' + r[b:]


def pg(*parts, bg=LIT_BG):
    return page(*parts, bg=bg).replace('</style>', CSS_PI + '</style>', 1)


def sliders_view(show_r=True):
    return SLIDERS if show_r else SLIDERS.replace('<div class="slider r">', '<div class="slider r" style="display:none">')


def pi_note(x, y, n, text, w=None):
    return note(x, y, n, text.replace('<b>', '<strong style="font-weight:700">').replace('</b>', '</strong>'), w)


def common(mode, on_left='', on_right='Select', cube=OBLIQUE, proj_lbl='Persp', show_str=True, active_tab='Part 1', extra_tabs=()):
    off_r = ('Spline', 'Rotate', 'Scale') if mode == 'Sketch' else ('Rotate', 'Scale')
    return (
        rail(mode, on_left),
        right_rail('part' if mode == 'Part' else 'sketch', on=on_right, off=off_r),
        sliders_view(show_str),
        cube_block(cube, proj_lbl),
        TRIAD,
        tabs(active=active_tab, extra=extra_tabs),
    )


def brow(name, depth, eye=True, locked=False, tag='', tag_warn=False, thumb='', sel=False, extra_btn='', dots=False, icon=''):
    t = f'<span class="tag{" warn" if tag_warn else ""}">{tag}</span>' if tag else ''
    off = ' off' if tag == 'auto-hidden' else ''
    s = ' sel' if sel else ''
    ic = f'<span class="bi">{icon}</span>' if icon else ''
    th = f'<span class="thumb">{thumb}</span>' if thumb else ''
    lk = f'<span class="bi{" lock" if locked else ""}">{LOCK if locked else UNLOCK}</span>' if not icon else ''
    m = DOTS if dots else '<svg viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16"/></svg>'
    return (f'<div class="brow{off}{s}" style="padding-left:{4 + 13 * depth}px"><span class="bg">⋮⋮</span>'
            f'<span class="bi on">{EYE_B if eye else EYE_OFF}</span>{lk}{ic}{th}'
            f'<span class="bn">{name}</span>{t}{extra_btn}<span class="bi{" on" if dots else ""}">{m}</span></div>')


def bpanel(rows):
    return ('<div class="bpanel"><div class="bph"><span>Outliner</span><span style="color:var(--dim);font-size:11px;font-weight:500">✕</span></div>'
            '<div class="bpt"><span>Add folder</span><span>Add component</span><span>Show all</span></div>'
            f'<div class="bps">Search</div><div class="bpl">{"".join(rows)}</div></div>')


def projected_ref_image_3d(cx, cy, w, h, cam=OBLIQUE, s=4.2, c=(560, 400), op=0.60, border_col='#2ec4c6'):
    """Draws the bracket reference blueprint image projected onto XY (z=0) in 3D space."""
    P = lambda x, y, z=0: proj((x, y, z), cam=cam, s=s, c=c)
    x0, x1 = cx - w / 2, cx + w / 2
    y0, y1 = cy - h / 2, cy + h / 2
    corners = [P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)]
    quad = ' '.join(f'{px:.1f},{py:.1f}' for px, py, _ in corners)

    def poly_pts(pts):
        return ' '.join(f'{P(px, py)[0]:.1f},{P(px, py)[1]:.1f}' for px, py in pts)

    def circle_pts(hx, hy, r, n=28):
        return [(hx + r * math.cos(2 * math.pi * i / n), hy + r * math.sin(2 * math.pi * i / n)) for i in range(n)]

    # Outer machined bracket silhouette inside image
    mw, mh = w * 0.72, h * 0.66
    bx0, bx1 = cx - mw / 2, cx + mw / 2
    by0, by1 = cy - mh / 2, cy + mh / 2
    cr = 7.0
    plate_pts = []
    for corner_x, corner_y, a0 in [(bx1 - cr, by1 - cr, 0), (bx0 + cr, by1 - cr, 90), (bx0 + cr, by0 + cr, 180), (bx1 - cr, by0 + cr, 270)]:
        for k in range(6):
            ang = math.radians(a0 + k * 18)
            plate_pts.append((corner_x + cr * math.cos(ang), corner_y + cr * math.sin(ang)))

    h1 = circle_pts(cx - mw * 0.28, cy, 5.5)
    h2 = circle_pts(cx + mw * 0.28, cy, 5.5)
    slot = [(cx - 8, cy - 3.5), (cx + 8, cy - 3.5), (cx + 8, cy + 3.5), (cx - 8, cy + 3.5)]

    # Subtle registration grid lines inside the image
    ticks = []
    for t in (-0.3, 0.0, 0.3):
        a, b = P(cx + t * w, y0), P(cx + t * w, y1)
        ticks.append(f'<line x1="{a[0]:.1f}" y1="{a[1]:.1f}" x2="{b[0]:.1f}" y2="{b[1]:.1f}" stroke="#8b939b" stroke-width="0.6" stroke-opacity="{op * 0.35:.2f}"/>')

    out = [
        f'<polygon points="{quad}" fill="#323a42" fill-opacity="{op:.2f}" stroke="{border_col}" stroke-opacity="0.72" stroke-width="1.3" stroke-dasharray="6 4"/>',
        *ticks,
        f'<polygon points="{poly_pts(plate_pts)}" fill="#7f8b96" fill-opacity="{op * 0.85:.2f}" stroke="#cfd6dd" stroke-opacity="{op:.2f}" stroke-width="1.2"/>',
        f'<polygon points="{poly_pts(h1)}" fill="#1f2429" fill-opacity="{op:.2f}" stroke="#cfd6dd" stroke-opacity="{op * 0.9:.2f}" stroke-width="1.0"/>',
        f'<polygon points="{poly_pts(h2)}" fill="#1f2429" fill-opacity="{op:.2f}" stroke="#cfd6dd" stroke-opacity="{op * 0.9:.2f}" stroke-width="1.0"/>',
        f'<polygon points="{poly_pts(slot)}" fill="#1f2429" fill-opacity="{op:.2f}" stroke="#cfd6dd" stroke-opacity="{op * 0.85:.2f}" stroke-width="1.0"/>',
    ]
    return ''.join(out)


def flat_ref_image_2d(ix, iy, iw, ih, op=0.50, border_col='#8b939b', dash='6 4'):
    """Draws the crisp 2D bracket reference image centered at (ix, iy) with size (iw, ih)."""
    x0, y0 = ix - iw / 2, iy - ih / 2
    mw, mh = iw * 0.74, ih * 0.68
    bx0, by0 = ix - mw / 2, iy - mh / 2
    hr = ih * 0.095
    h1x, h2x = ix - mw * 0.30, ix + mw * 0.30
    sw, sh = mw * 0.24, mh * 0.20

    # Faint scan shading lines to distinguish the raster image from vector sketch lines
    lines = ''.join(
        f'<line x1="{x0 + 12}" y1="{y0 + 16 + i * 24}" x2="{x0 + iw - 12}" y2="{y0 + 16 + i * 24}" stroke="#4e5862" stroke-width="0.7" opacity=".28"/>'
        for i in range(int((ih - 24) // 24))
    )
    return (
        f'<g opacity="{op:.2f}">'
        f'<rect x="{x0:.1f}" y="{y0:.1f}" width="{iw:.1f}" height="{ih:.1f}" rx="4" fill="#2c333a" stroke="{border_col}" stroke-width="1.4" stroke-dasharray="{dash}"/>'
        f'{lines}'
        f'<rect x="{bx0:.1f}" y="{by0:.1f}" width="{mw:.1f}" height="{mh:.1f}" rx="22" fill="#6b7682" stroke="#bcc5ce" stroke-width="1.6"/>'
        f'<rect x="{bx0 + 10:.1f}" y="{by0 + 10:.1f}" width="{mw - 20:.1f}" height="{mh - 20:.1f}" rx="14" fill="#7c8793" opacity=".55"/>'
        f'<circle cx="{h1x:.1f}" cy="{iy:.1f}" r="{hr:.1f}" fill="#1b1e21" stroke="#d5dde4" stroke-width="1.5"/>'
        f'<circle cx="{h2x:.1f}" cy="{iy:.1f}" r="{hr:.1f}" fill="#1b1e21" stroke="#d5dde4" stroke-width="1.5"/>'
        f'<rect x="{ix - sw / 2:.1f}" y="{iy - sh / 2:.1f}" width="{sw:.1f}" height="{sh:.1f}" rx="{sh / 2:.1f}" fill="#1b1e21" stroke="#d5dde4" stroke-width="1.4"/>'
        f'</g>',
        (h1x, iy),
        (h2x, iy),
        (x0, y0, x0 + iw, y0 + ih),
    )


def svg_wrap(*parts):
    return f'<svg style="position:absolute;left:0;top:0" width="{W}" height="{H}">{"".join(parts)}</svg>'


# ======================================================================================================================
# pi-01: Outliner with Images folder, two image rows (thumb, eye, lock, ... menu) and + Add image
# ======================================================================================================================
C1 = (510, 410)
S1 = 4.0
img_bg1 = svg_wrap(projected_ref_image_3d(-5, -4, 110, 74, s=S1, c=C1, op=0.45, border_col='#8b939b'))
rows1 = [
    brow('Assembly 1', 0),
    brow('Component 1', 1),
    brow('XY Plane', 2),
    brow('XZ Plane', 2),
    brow('YZ Plane', 2),
    brow('Sketch 1', 2, eye=False, tag='auto-hidden'),
    brow('Extrude 1', 2),
    brow('Images', 1, eye=True, icon=FOLDER_IC, extra_btn='<span class="addimg">+ Add image</span>'),
    brow('bracket-ref.png', 2, eye=True, thumb=THUMB_BRACKET, sel=True, dots=True),
    brow('logo-mark.webp', 2, eye=True, thumb=THUMB_LOGO, dots=True),
]
menu1 = (
    '<div class="cmenu" style="right:390px;top:256px;width:184px">'
    '<div>Rename</div>'
    '<div>Scale…</div>'
    '<div>Opacity<span class="val">60%</span></div>'
    '<div>Go to image</div>'
    '<hr>'
    '<div class="danger">Remove</div>'
    '</div>'
)
f1 = pg(
    part_svg('lit', s=S1, c=C1, solids=BRACKET),
    img_bg1,
    bpanel(rows1),
    menu1,
    pill('Bracket · <b>Part</b> · Select · 2 images'),
    *common('Part', on_right='Select', show_str=False),
    pi_note(112, 110, 1, 'Built-in <b>Images</b> folder in the Outliner (PI1): independent of sketches and SVG / Trace tools. Click <b>+ Add image</b>, drop an image on the canvas, or use Files › Import › Image… (PI5).', 275),
    pi_note(485, 505, 2, 'Each image row shows a thumbnail, eye, lock and <b>…</b> menu (Rename, Scale…, Opacity, Go to image, Remove). Missing bytes on open keep the row with an amber “Image missing” tag (PI8).', 310),
)
write(HERE, 'pi-01-images-folder', f1)


# ======================================================================================================================
# pi-02: Place card (panel v2 look) + image drawn under the plane in 3D with a faint border
# ======================================================================================================================
C2 = (740, 390)
S2 = 4.2
P2 = lambda p: proj(p, s=S2, c=C2)
plane_pts = [P2((-68, -46, 0)), P2((68, -46, 0)), P2((68, 46, 0)), P2((-68, 46, 0))]
plane_poly = ' '.join(f'{x:.1f},{y:.1f}' for x, y, _ in plane_pts)
scene2 = svg_wrap(
    grid_svg('lit', s=S2, c=C2),
    projected_ref_image_3d(0, 0, 112, 74, s=S2, c=C2, op=0.60, border_col='#8b939b'),
    f'<polygon points="{plane_poly}" fill="#2ec4c612" stroke="{TQ}" stroke-width="1.3" stroke-dasharray="6 5"/>',
)
place_card = (
    '<div class="slide" style="top:62px;width:286px">'
    '<div class="ctx"><b>Place image</b><span>bracket-ref.png · 2400 × 1600</span></div>'
    f'<div class="row">Image<span style="display:flex;align-items:center;gap:6px;color:var(--txt)">{THUMB_BRACKET}bracket-ref.png</span></div>'
    '<div class="row" style="align-items:flex-start;padding-top:4px">'
    '<span style="padding-top:4px">Place on</span>'
    '<div class="plist">'
    '<div class="pillbtn sel">XY</div>'
    '<div class="pillbtn">XZ</div>'
    '<div class="pillbtn">YZ</div>'
    '<div class="pillbtn">Offset Plane 1</div>'
    '<div class="pillbtn">Selected face</div>'
    '</div></div>'
    + row('Offset', '0.00', False, 'mm')
    + '<div class="row">Opacity<div class="sbar"><div class="fill" style="width:60%"></div><div class="knob" style="left:60%"></div></div><span style="min-width:34px;text-align:right;color:var(--txt)">60%</span></div>'
    + srow('Lock after placing', ['Off', 'On'], 'On')
    + '<div class="res">Default size <b>635.0 × 423.3 mm</b> (96 dpi) · XY Plane</div>'
    '<div class="dbtns"><div class="no">✗ Cancel</div><div class="ok">✓ OK</div></div>'
    '</div>'
)
f2 = pg(
    scene2,
    place_card,
    f'<div class="chipx" style="left:{P2((-68, 46, 0))[0] - 8:.0f}px;top:{P2((-68, 46, 0))[1] - 34:.0f}px;border-color:{TQ}88">XY Plane · image drawn under plane (60%)</div>',
    pill('Bracket · <b>Place image</b> · pick plane or planar face · Enter applies'),
    *common('Part', on_right='Select'),
    pi_note(395, 555, 1, 'Place on any base plane, offset plane or planar face (PI4). Default size reads 96 dpi until scaled; default opacity is 60%.', 300),
    pi_note(785, 92, 2, 'A planar face source follows rebuilds; if the face vanishes or stops being planar, an amber “Fixed placement” chip marks the image and keeps its last pose (PI4).', 310),
)
write(HERE, 'pi-02-place-image', f2)


# ======================================================================================================================
# pi-03: Scale by two points: two amber nodes on the image, typed distance 120.00 mm, "1 px = 0.31 mm", Apply scale / Cancel
# ======================================================================================================================
img3, p1_3, p2_3, box3 = flat_ref_image_2d(730, 345, 580, 386, op=0.88, border_col=TQ, dash='6 4')
scale_svg = svg_wrap(
    img3,
    f'<line x1="{p1_3[0]:.1f}" y1="{p1_3[1]:.1f}" x2="{p2_3[0]:.1f}" y2="{p2_3[1]:.1f}" stroke="{OR}" stroke-width="2.4" stroke-dasharray="7 4"/>',
    f'<line x1="{p1_3[0]:.1f}" y1="{p1_3[1] - 12:.1f}" x2="{p1_3[0]:.1f}" y2="{p1_3[1] + 12:.1f}" stroke="{OR}" stroke-width="1.6"/>',
    f'<line x1="{p2_3[0]:.1f}" y1="{p2_3[1] - 12:.1f}" x2="{p2_3[0]:.1f}" y2="{p2_3[1] + 12:.1f}" stroke="{OR}" stroke-width="1.6"/>',
    f'<circle cx="{p1_3[0]:.1f}" cy="{p1_3[1]:.1f}" r="7.5" fill="#1b1e21" stroke="{OR}" stroke-width="3"/>',
    f'<circle cx="{p1_3[0]:.1f}" cy="{p1_3[1]:.1f}" r="2.5" fill="{OR}"/>',
    f'<circle cx="{p2_3[0]:.1f}" cy="{p2_3[1]:.1f}" r="7.5" fill="#1b1e21" stroke="{OR}" stroke-width="3"/>',
    f'<circle cx="{p2_3[0]:.1f}" cy="{p2_3[1]:.1f}" r="2.5" fill="{OR}"/>',
)
scale_card = (
    '<div class="slide" style="top:62px;width:276px">'
    '<div class="ctx"><b>Scale image</b><span>bracket-ref.png</span></div>'
    '<div class="row">Point 1<span style="color:var(--txt);font-weight:600"><span style="color:#ff8a3d">●</span> Picked (520, 800 px)</span></div>'
    '<div class="row">Point 2<span style="color:var(--txt);font-weight:600"><span style="color:#ff8a3d">●</span> Picked (907, 800 px)</span></div>'
    f'<div class="row">Distance<div style="display:flex;align-items:center"><div class="field act">120.00 mm</div><span class="kbtn" title="Show number pad">{KEYPAD_IC}</span></div></div>'
    '<div class="res"><b class="tq">1 px = 0.31 mm</b> · span 387.1 px<br>Image size <b>744.0 × 496.0 mm</b></div>'
    '<div class="dbtns"><div class="no">✗ Cancel</div><div class="ok">✓ Apply scale</div></div>'
    '</div>'
)
f3 = pg(
    GRID,
    scale_svg,
    f'<div class="chipx" style="left:{p1_3[0] - 28:.0f}px;top:{p1_3[1] + 18:.0f}px;border-color:{OR}">Point 1</div>',
    f'<div class="chipx" style="left:{p2_3[0] - 28:.0f}px;top:{p2_3[1] + 18:.0f}px;border-color:{OR}">Point 2</div>',
    f'<div class="chipx" style="left:{(p1_3[0] + p2_3[0]) / 2 - 42:.0f}px;top:{p1_3[1] - 36:.0f}px;border-color:{OR}"><b>120.00 mm</b></div>',
    scale_card,
    pill('Bracket · <b>Scale image</b> · 1 px = 0.31 mm · Enter applies'),
    *common('Part', on_right='Select', cube=TOP, proj_lbl='Ortho'),
    pi_note(92, 415, 1, 'Click two points on the image (amber nodes), type the real distance, and press Enter or Apply scale. One undo step; sets mmPerPixel for this image only (PI6).', 270),
    pi_note(420, 580, 2, 'Images can only be picked for Scale or Remove while unlocked in the Outliner (PI7).', 320),
)
write(HERE, 'pi-03-scale-two-points', f3)


# ======================================================================================================================
# pi-04: Face-on 2D sketch with image under geometry at 50% opacity, locked (padlock, not pickable)
# ======================================================================================================================
img4, p1_4, p2_4, box4 = flat_ref_image_2d(540, 360, 520, 346, op=0.50, border_col='#8b939b', dash='6 4')
mw4, mh4 = 520 * 0.74, 346 * 0.68
bx4, by4 = 540 - mw4 / 2, 360 - mh4 / 2
hr4 = 346 * 0.095
sw4, sh4 = mw4 * 0.24, mh4 * 0.20

sk_node = lambda x, y, col=TQ: f'<circle cx="{x:.1f}" cy="{y:.1f}" r="4.2" fill="#1b1e21" stroke="{col}" stroke-width="2.2"/>'
glyph4 = lambda x, y, t: f'<rect x="{x - 9:.1f}" y="{y - 9:.1f}" width="18" height="18" rx="4" fill="#16191c" stroke="#5d656c"/><text x="{x:.1f}" y="{y + 4:.1f}" fill="#cfd5da" font-size="10.5" font-weight="700" text-anchor="middle" font-family="Inter,sans-serif">{t}</text>'

sketch_geo = (
    # Traced outer contour in solid white sketch geometry
    f'<rect x="{bx4:.1f}" y="{by4:.1f}" width="{mw4:.1f}" height="{mh4:.1f}" rx="22" fill="none" stroke="{GEO}" stroke-width="2.4"/>'
    # Two traced circles + active turquoise slot being drawn
    f'<circle cx="{p1_4[0]:.1f}" cy="{p1_4[1]:.1f}" r="{hr4:.1f}" fill="#2ec4c618" stroke="{GEO}" stroke-width="2.4"/>'
    f'<circle cx="{p2_4[0]:.1f}" cy="{p2_4[1]:.1f}" r="{hr4:.1f}" fill="#2ec4c618" stroke="{GEO}" stroke-width="2.4"/>'
    f'<rect x="{540 - sw4 / 2:.1f}" y="{360 - sh4 / 2:.1f}" width="{sw4:.1f}" height="{sh4:.1f}" rx="{sh4 / 2:.1f}" fill="#2ec4c622" stroke="{TQ}" stroke-width="2.4"/>'
    + sk_node(p1_4[0], p1_4[1], GEO)
    + sk_node(p2_4[0], p2_4[1], GEO)
    + sk_node(bx4 + 22, by4, GEO)
    + sk_node(bx4 + mw4 - 22, by4, GEO)
    + sk_node(bx4 + mw4 - 22, by4 + mh4, GEO)
    + sk_node(bx4 + 22, by4 + mh4, GEO)
    # Dimension between the two hole centers (120.00 mm)
    + f'<line x1="{p1_4[0]:.1f}" y1="{p1_4[1] - 64:.1f}" x2="{p2_4[0]:.1f}" y2="{p2_4[1] - 64:.1f}" stroke="{OR}" stroke-width="1.6"/>'
    + f'<line x1="{p1_4[0]:.1f}" y1="{p1_4[1]:.1f}" x2="{p1_4[0]:.1f}" y2="{p1_4[1] - 70:.1f}" stroke="{OR}" stroke-width="1.2" stroke-dasharray="3 3"/>'
    + f'<line x1="{p2_4[0]:.1f}" y1="{p2_4[1]:.1f}" x2="{p2_4[0]:.1f}" y2="{p2_4[1] - 70:.1f}" stroke="{OR}" stroke-width="1.2" stroke-dasharray="3 3"/>'
    + glyph4(540, by4 - 16, 'H')
    + glyph4(bx4 - 16, 360, 'V')
)
rows4 = [
    brow('Assembly 1', 0),
    brow('Component 1', 1),
    brow('XY Plane', 2),
    brow('Sketch 1', 2, eye=True, sel=True),
    brow('Images', 1, eye=True, icon=FOLDER_IC),
    brow('bracket-ref.png', 2, eye=True, locked=True, tag='50%', thumb=THUMB_BRACKET),
]
f4 = pg(
    GRID,
    svg_wrap(img4, sketch_geo),
    f'<div class="chipx" style="left:{540 - 38}px;top:{p1_4[1] - 88:.0f}px;border-color:{OR};color:{OR};font-weight:700">🔒 120.00 mm</div>',
    f'<div class="imbadge" style="left:{box4[0]:.0f}px;top:{box4[1] - 28:.0f}px">🔒 bracket-ref.png · 50% · locked (not pickable)</div>',
    CURSOR.format(465, 295),
    bpanel(rows4),
    pill('Sketch 1 on XY · <b>Sketch</b> · image locked under sketch (50%)'),
    *common('Sketch', on_left='Line', on_right='', cube=TOP, proj_lbl='Ortho', show_str=False, active_tab='Sketch 1', extra_tabs=('Sketch 1',)),
    pi_note(102, 535, 1, 'Image draws at 50% opacity beneath sketch lines. Never exports (SVG, STL, G-code) and never joins profiles or snapping (PI7).', 295),
    pi_note(420, 565, 2, 'Locked in the Outliner (orange padlock): pointer clicks pass straight through to the sketch so you never pick or move the image while tracing (PI7).', 330),
)
write(HERE, 'pi-04-image-under-sketch', f4)


# ======================================================================================================================
# pi-05: Remove confirm & import-rejected toast (too large, unsupported type, too many pixels / images)
# ======================================================================================================================
img5 = svg_wrap(projected_ref_image_3d(-5, -4, 110, 74, s=4.0, c=(540, 410), op=0.50, border_col='#8b939b'))
confirm5 = (
    '<div class="panel" style="left:450px;top:220px;width:380px">'
    '<div class="ph">Remove image?<span>bracket-ref.png</span></div>'
    '<div style="color:var(--dim);line-height:1.5;font-size:12.5px">Removes <b style="color:var(--txt)">bracket-ref.png</b> and its placement. Undo brings it back until you close the project.</div>'
    '<div class="dbtns"><div class="no">Cancel</div><div class="ok" style="background:#e5534b;border-color:#e5534b;color:#fff">Remove</div></div>'
    '</div>'
)
toast5 = (
    '<div style="position:absolute;left:370px;bottom:56px;width:540px;background:#2a1717eb;border:1px solid #e5534b;border-radius:12px;padding:10px 14px;font-size:12px;color:#f3c4c1;box-shadow:0 8px 24px #000a">'
    '<div><b>Import rejected</b> · <span style="color:#fff">huge-scan.png</span> is larger than 25 MiB. Your project is unchanged.</div>'
    '<div style="margin-top:5px;font-size:11px;color:#e5a9a4;line-height:1.45">'
    'Same toast rejects: <b>unsupported type</b> (only PNG / JPEG / WebP; SVG uses Import SVG…), <b>&gt; 50 MP decoded</b>, <b>&gt; 24 images</b> per project, or <b>&gt; 150 MiB</b> archive.'
    '</div></div>'
)
f5 = pg(
    part_svg('lit', s=4.0, c=(540, 410), solids=BRACKET),
    img5,
    '<div style="position:absolute;inset:0;background:#0007"></div>',
    confirm5,
    toast5,
    pill('Bracket · <b>Part</b> · Select'),
    *common('Part', on_right='Select'),
    pi_note(102, 220, 1, 'Remove deletes the node and placement; image bytes stay in memory until the project closes so Ctrl+Z restores it cleanly (PI1).', 295),
    pi_note(865, 220, 2, 'Validation (PI2, PI3): magic-byte sniff, EXIF/metadata stripped on import, 25 MiB/image, 50 MP decoded, 24 images max, 150 MiB .3da archive.', 295),
)
write(HERE, 'pi-05-remove-and-limits', f5)
