# Desktop 1280 x 720 mockups (2026-12-08) for STEP 4 CAM Mode (C17-C21) at Makera Carvera Air scale:
# cam-mode-01-setup-wcs, cam-mode-02-tool-library, cam-mode-03-finishing,
# cam-mode-04-roughing, cam-mode-05-simulation-post.
import math
import os
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, os.path.join(str(HERE), '..', '..', 'mockup-kit'))
from desktop_kit import (  # noqa: E402
    CSS,
    FILL_L,
    H,
    KEY,
    LIT_BG,
    OBLIQUE,
    TRIAD,
    W,
    _norm,
    _rot,
    box,
    cube_block,
    grid_svg,
    proj,
    right_rail_live,
    right_slider,
    tabs,
)

S, C = 1.24, (655, 535)

# Makera Carvera Air + SMW setup dimensions (mm); X = left-right, Y = front-back, Z = up
MACHINE_TRAVEL_MM = (300.0, 200.0, 130.0)
GANTRY_CLEARANCE_MM = 120.0

BED_W, BED_D, BED_H = 306.0, 222.0, 15.0
BED_M5_COLS_FROM_LEFT = (46.0, 91.0, 136.0, 181.0, 226.0)
BED_M5_ROWS_FROM_FRONT = (57.0, 102.0, 147.0, 192.0)

PLATE_W, PLATE_D, PLATE_H = 306.0, 222.0, 17.8
PLATE_HOLE_PITCH = 19.05  # 0.75 in centered 1/4-20 grid

VISE_BASE_W, VISE_BASE_D, VISE_BASE_H = 128.0, 49.8, 12.65
VISE_JAW_W, VISE_JAW_D, VISE_JAW_H = 95.5, 59.2, 14.4
VISE_OVERALL_H = 27.05
VISE_PARALLEL_H = 25.40
VISE_FIXED_OVERALL_D = 66.8
VISE_ADJ_OVERALL_D = 59.2
VISE_PARALLEL_LEDGE_D = 4.0

STOCK_W, STOCK_D, STOCK_H = 100.0, 60.0, 19.0

SPINDLE_HEAD_W, SPINDLE_HEAD_D, SPINDLE_HEAD_H = 120.0, 98.0, 200.0
X_CARRIAGE_W, X_CARRIAGE_D, X_CARRIAGE_H = 128.0, 82.0, 240.0
NOSE_DIA, NOSE_H = 16.0, 20.0
NOSE_STEP_DIA, NOSE_STEP_H = 33.6, 16.0  # step height above nose (approx)

ENDMILL_DIA = 3.175
ENDMILL_FLUTE_LEN = 25.0
ENDMILL_OVERALL_LEN = 40.0
ENDMILL_STICKOUT = 27.0

TOOL_SETTER_DIA, TOOL_SETTER_H = 18.0, 26.0  # approximate back-right cylinder
TOOL_SETTER_XY = (132.0, 90.0)

PLATE_TOP_Z = BED_H + PLATE_H  # 32.8 mm
PARALLEL_TOP_Z = PLATE_TOP_Z + VISE_PARALLEL_H  # 58.2 mm
VISE_TOP_Z = PLATE_TOP_Z + VISE_OVERALL_H  # 59.85 mm
STOCK_TOP_Z = PARALLEL_TOP_Z + STOCK_H  # 77.2 mm

ASSUMED_NOTE = (
    'Assumed setup: SMW plate, Hobby vise centered, 4th axis off, '
    '3.175 O-flute, ~100x60x19 stock. Approximate CAD-derived values.'
)

SHELL_CSS = CSS + '''
.rail-l{position:absolute;left:10px;top:10px;bottom:52px;width:58px;background:#212529;border:1px solid #30363d;border-radius:14px;display:flex;flex-direction:column;align-items:center;padding:8px 4px;gap:6px}
.card{position:absolute;left:78px;top:62px;width:288px;background:#212529f2;border:1px solid #2ec4c6;border-radius:12px;padding:12px;box-shadow:0 12px 32px #000a}
.row{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px}
.lbl{color:#9ca6b0;font-size:11.5px}
.val{background:#15181b;border:1px solid #343b42;border-radius:7px;padding:5px 8px;color:#e8edf2;min-width:136px}
.acts{display:flex;gap:8px;margin-top:10px}.acts span{flex:1;text-align:center;padding:6px;border-radius:8px;border:1px solid #343b42;background:#2f3439;color:#d9dde1}
.acts .ok{background:#2ec4c6;color:#0b1718;font-weight:600;border-color:#2ec4c6}
.setup-note{position:absolute;left:78px;top:248px;max-width:288px;background:#191d21e6;border:1px solid #30363d;border-radius:10px;padding:7px 10px;font-size:11px;line-height:1.35;color:#9ca6b0}
svg.stage{position:absolute;inset:0;width:1280px;height:720px;pointer-events:none}
'''


def _shade_rgb(n, base_rgb):
    k, f = _norm(KEY), _norm(FILL_L)
    lam = max(0.0, sum(a * b for a, b in zip(n, k))) * 0.52 + max(0.0, sum(a * b for a, b in zip(n, f))) * 0.22
    hemi = 0.28 + 0.12 * n[2]
    v = min(1.0, lam + hemi)
    return '#%02x%02x%02x' % tuple(int(c * (0.45 + 0.55 * v)) for c in base_rgb)


def _poly(pts3, fill, stroke, sw=0.9, op=1.0):
    q = [proj(p, OBLIQUE, S, C) for p in pts3]
    pstr = ' '.join(f'{x:.1f},{y:.1f}' for x, y, _ in q)
    return sum(t[2] for t in q) / len(q), f'<polygon points="{pstr}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}" fill-opacity="{op}" stroke-linejoin="round"/>'


def _draw_boxes(boxes, base_rgb, stroke, op=1.0, sw=0.9, cull=True):
    items = []
    for b in boxes:
        for ps, n in b:
            if cull and _rot(n, OBLIQUE)[1] >= -0.02:
                continue
            fill = _shade_rgb(n, base_rgb) if op >= 0.9 else ('#%02x%02x%02x' % base_rgb)
            items.append(_poly(ps, fill, stroke, sw, op))
    items.sort(key=lambda t: -t[0])
    return ''.join(svg for _, svg in items)


def _cyl_svg(cx, cy, z0, z1, radius, base_rgb, stroke, segs=18, sw=0.9):
    pts_bot = [(cx + radius * math.cos(2 * math.pi * i / segs), cy + radius * math.sin(2 * math.pi * i / segs), z0) for i in range(segs)]
    pts_top = [(x, y, z1) for x, y, _ in pts_bot]
    items = []
    for i in range(segs):
        j = (i + 1) % segs
        ang = 2 * math.pi * (i + 0.5) / segs
        n = (math.cos(ang), math.sin(ang), 0.0)
        if _rot(n, OBLIQUE)[1] >= -0.02:
            continue
        quad = [pts_bot[i], pts_bot[j], pts_top[j], pts_top[i]]
        items.append(_poly(quad, _shade_rgb(n, base_rgb), stroke, sw=0.45))
    items.sort(key=lambda t: -t[0])
    top_q = [proj(p, OBLIQUE, S, C) for p in pts_top]
    top_str = ' '.join(f'{x:.1f},{y:.1f}' for x, y, _ in top_q)
    top_svg = f'<polygon points="{top_str}" fill="{_shade_rgb((0, 0, 1), base_rgb)}" stroke="{stroke}" stroke-width="{sw}" stroke-linejoin="round"/>'
    return ''.join(svg for _, svg in items) + top_svg


def _plate_holes_svg():
    # Centered 1/4-20 grid on 19.05 mm pitch across 306 x 222 plate top (z = PLATE_TOP_Z)
    cols = range(-7, 8)
    rows = range(-5, 6)
    dots = []
    for ix in cols:
        hx = ix * PLATE_HOLE_PITCH
        for iy in rows:
            hy = iy * PLATE_HOLE_PITCH
            if abs(hx) > PLATE_W * 0.5 - 8 or abs(hy) > PLATE_D * 0.5 - 8:
                continue
            sx, sy, _ = proj((hx, hy, PLATE_TOP_Z), OBLIQUE, S, C)
            dots.append(f'<circle cx="{sx:.1f}" cy="{sy:.1f}" r="1.25" fill="#2c3239" opacity="0.72"/>')
    return ''.join(dots)


def cam_scene_svg(tool_tip, tool_d=ENDMILL_DIA, rough_paths=False):
    # 1. Stock MDF bed (306 x 222 x 15) + Saunders SMW fixture plate (306 x 222 x 17.8)
    bed = [box(-BED_W * 0.5, -BED_D * 0.5, 0.0, BED_W * 0.5, BED_D * 0.5, BED_H)]
    plate = [box(-PLATE_W * 0.5, -PLATE_D * 0.5, BED_H, PLATE_W * 0.5, PLATE_D * 0.5, PLATE_TOP_Z)]
    bed_svg = _draw_boxes(bed, (112, 89, 68), '#1c1815')
    plate_svg = _draw_boxes(plate, (148, 158, 168), '#23282e') + _plate_holes_svg()

    # 2. Auto tool setter (back-right post, approximate cylinder)
    setter_svg = _cyl_svg(
        TOOL_SETTER_XY[0], TOOL_SETTER_XY[1], PLATE_TOP_Z, PLATE_TOP_Z + TOOL_SETTER_H,
        TOOL_SETTER_DIA * 0.5, (186, 194, 204), '#20262b',
    )
    ts_top = proj((TOOL_SETTER_XY[0], TOOL_SETTER_XY[1], PLATE_TOP_Z + TOOL_SETTER_H), OBLIQUE, S, C)
    setter_label = (
        f'<line x1="{ts_top[0]:.1f}" y1="{ts_top[1]:.1f}" x2="{ts_top[0] + 22:.1f}" y2="{ts_top[1] - 16:.1f}" '
        f'stroke="#9ca6b0" stroke-width="1"/>'
        f'<text x="{ts_top[0] + 26:.1f}" y="{ts_top[1] - 13:.1f}" fill="#cfd8e3" font-size="10.5" '
        f'font-family="Inter,sans-serif">Tool setter (approx.)</text>'
    )

    # 3. SMW Hobby Mod Vise: fixed half (back +Y) and adjustable half (front -Y) centered on plate
    stock_y0, stock_y1 = -STOCK_D * 0.5, STOCK_D * 0.5
    base_top_z = PLATE_TOP_Z + VISE_BASE_H  # 45.45 mm
    fixed_back_y = stock_y1 + VISE_FIXED_OVERALL_D  # 96.8
    fixed_half = [
        box(-VISE_BASE_W * 0.5, fixed_back_y - VISE_BASE_D, PLATE_TOP_Z, VISE_BASE_W * 0.5, fixed_back_y, base_top_z),
        box(-VISE_JAW_W * 0.5, stock_y1, base_top_z, VISE_JAW_W * 0.5, stock_y1 + VISE_JAW_D, VISE_TOP_Z),
        box(-VISE_JAW_W * 0.5, stock_y1 - VISE_PARALLEL_LEDGE_D, base_top_z, VISE_JAW_W * 0.5, stock_y1, PARALLEL_TOP_Z),
    ]
    adj_front_y = stock_y0 - VISE_ADJ_OVERALL_D  # -89.2
    adj_half = [
        box(-VISE_BASE_W * 0.5, adj_front_y, PLATE_TOP_Z, VISE_BASE_W * 0.5, adj_front_y + VISE_BASE_D, base_top_z),
        box(-VISE_JAW_W * 0.5, adj_front_y, base_top_z, VISE_JAW_W * 0.5, stock_y0, VISE_TOP_Z),
        box(-VISE_JAW_W * 0.5, stock_y0, base_top_z, VISE_JAW_W * 0.5, stock_y0 + VISE_PARALLEL_LEDGE_D, PARALLEL_TOP_Z),
    ]
    fixed_vise_svg = _draw_boxes(fixed_half, (82, 92, 102), '#1c2126')
    adj_vise_svg = _draw_boxes(adj_half, (82, 92, 102), '#1c2126')

    # 4. Stepped workpiece inside ~100 x 60 x 19 stock sitting on the 25.40 mm parallel
    part = [
        box(-42.0, -24.0, PARALLEL_TOP_Z, 42.0, 24.0, PARALLEL_TOP_Z + 8.0),
        box(-42.0, 6.0, PARALLEL_TOP_Z + 8.0, 42.0, 24.0, PARALLEL_TOP_Z + 17.0),
    ]
    part_svg = _draw_boxes(part, (166, 174, 182), '#22272b', 0.96)
    stock = [box(-STOCK_W * 0.5, -STOCK_D * 0.5, PARALLEL_TOP_Z, STOCK_W * 0.5, STOCK_D * 0.5, STOCK_TOP_Z)]
    stock_svg = _draw_boxes(stock, (46, 196, 198), '#2ec4c6', 0.14, sw=1.1, cull=False)

    # 5. Toolpaths on the 100 x 60 x 19 stock
    tp_html = ''
    if rough_paths:
        z_cut = PARALLEL_TOP_Z + 9.0
        z_step = PARALLEL_TOP_Z + 14.0
        passes = [
            [(-36, -18, z_cut), (36, -18, z_cut), (36, -8, z_cut), (-36, -8, z_cut), (-36, 2, z_cut), (36, 2, z_cut)],
            [(-36, -18, z_step), (36, -18, z_step), (36, -8, z_step), (-36, -8, z_step), (-36, 2, z_step), (36, 2, z_step)],
        ]
        for path3 in passes:
            pts2 = [proj(p, OBLIQUE, S, C) for p in path3]
            d = 'M ' + ' L '.join(f'{x:.1f},{y:.1f}' for x, y, _ in pts2)
            tp_html += f'<path d="{d}" fill="none" stroke="#35d0cf" stroke-width="1.8" stroke-linejoin="round"/>'
        p_top = proj((-36, -18, STOCK_TOP_Z + 5.0), OBLIQUE, S, C)
        p_bot = proj((-36, -18, z_cut), OBLIQUE, S, C)
        tp_html += f'<path d="M{p_top[0]:.1f},{p_top[1]:.1f} L{p_bot[0]:.1f},{p_bot[1]:.1f}" fill="none" stroke="#ff8a3d" stroke-width="1.5" stroke-dasharray="4 3"/>'
    else:
        z_fin = STOCK_TOP_Z - 1.5
        loop3 = [(-38, -20, z_fin), (38, -20, z_fin), (38, 20, z_fin), (-38, 20, z_fin), (-38, -20, z_fin)]
        pts2 = [proj(p, OBLIQUE, S, C) for p in loop3]
        d = 'M ' + ' L '.join(f'{x:.1f},{y:.1f}' for x, y, _ in pts2)
        tp_html += f'<path d="{d}" fill="none" stroke="#35d0cf" stroke-width="1.8"/>'

    # 6. End mill + Makera lever-release nose (no ER11 nut) + Z spindle head + X carriage
    tx, ty, tz = tool_tip
    z_nose0 = tz + ENDMILL_STICKOUT
    z_step0 = z_nose0 + NOSE_H
    z_head0 = z_step0 + NOSE_STEP_H
    z_head1 = z_head0 + SPINDLE_HEAD_H
    z_xcarr1 = z_head0 + X_CARRIAGE_H

    x_carriage = [
        box(
            tx - X_CARRIAGE_W * 0.5, ty + SPINDLE_HEAD_D * 0.5, z_head0,
            tx + X_CARRIAGE_W * 0.5, ty + SPINDLE_HEAD_D * 0.5 + X_CARRIAGE_D, z_xcarr1,
        )
    ]
    spindle_head = [
        box(
            tx - SPINDLE_HEAD_W * 0.5, ty - SPINDLE_HEAD_D * 0.5, z_head0,
            tx + SPINDLE_HEAD_W * 0.5, ty + SPINDLE_HEAD_D * 0.5, z_head1,
        )
    ]
    spindle_svg = (
        _draw_boxes(x_carriage, (74, 83, 93), '#1a1e22')
        + _draw_boxes(spindle_head, (95, 107, 120), '#1a1e22')
        + _cyl_svg(tx, ty, z_step0, z_head0, NOSE_STEP_DIA * 0.5, (72, 81, 90), '#1a1e22')
        + _cyl_svg(tx, ty, z_nose0, z_step0, NOSE_DIA * 0.5, (56, 63, 71), '#1a1e22')
        + _cyl_svg(tx, ty, tz, z_nose0, tool_d * 0.5, (214, 222, 232), '#22272b', segs=12)
    )

    return (
        f'<svg class="stage" viewBox="0 0 {W} {H}">'
        + grid_svg('lit', OBLIQUE, S, C, ext=260, step=20)
        + bed_svg
        + plate_svg
        + setter_svg
        + fixed_vise_svg
        + part_svg
        + stock_svg
        + tp_html
        + adj_vise_svg
        + spindle_svg
        + setter_label
        + '</svg>'
    )


FRAMES = [
    ('cam-mode-01-setup-wcs.html', 'CAM · Setup & WCS', 'CAM Setup', 'SNAP', 42, (0, 0, 82), False, [
        ('Machine', 'Carvera Air (G54)'), ('Stock (SMW Vise)', '100 × 60 × 19 mm'), ('WCS Origin', 'Stock top center')
    ]),
    ('cam-mode-02-tool-library.html', 'CAM · Tool Library', 'Tool Library', 'SNAP', 42, (0, 0, 82), False, [
        ('T1', '3.175 mm O-Flute (1F)'), ('T2', '3.0 mm Ball Nose (2F)'), ('T3', '0.5 mm V-Bit 60 deg')
    ]),
    ('cam-mode-03-finishing.html', 'CAM · 3D Finishing', '3D Finishing', 'STEP', 24, (0, 0, 82), False, [
        ('Strategy', 'Parallel | Waterline'), ('Tool', 'T1 3.175 mm O-Flute'), ('Stepover / Feed', '0.8 mm · 800 mm/min')
    ]),
    ('cam-mode-04-roughing.html', 'CAM · 3D Roughing', '3D Pocket Roughing', 'STEP', 40, (-14, -8, PARALLEL_TOP_Z + 9.0), True, [
        ('Strategy', '3D Pocket | 3D Contour'), ('Stepdown / Stepover', '1.5 mm / 1.4 mm'), ('Stock leave', '0.30 mm')
    ]),
    ('cam-mode-05-simulation-post.html', 'CAM · Simulate & Export', '3D Stock Simulation', 'PROG', 65, (16, 4, PARALLEL_TOP_Z + 9.0), True, [
        ('Progress', '65% (312 / 480 segs)'), ('Gouges / Collisions', '0 gouges · 0 rapids'), ('Post-processor', 'Carvera Air (.nc)')
    ]),
]

for fname, pill_txt, aria_title, sl_lab, sl_pct, tip, is_rough, rows in FRAMES:
    rows_html = ''.join(f'<div class="row"><span class="lbl">{k}</span><span class="val">{v}</span></div>' for k, v in rows)
    act_ok = 'Simulate' if 'Simulation' in aria_title else 'Generate'
    html = f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>{aria_title}</title><style>{SHELL_CSS}\n.canvas{{background:{LIT_BG}}}</style></head>
<body><div class="canvas">
{cam_scene_svg(tip, ENDMILL_DIA, rough_paths=is_rough)}
<div class="rail-l"><span style="color:#2ec4c6;font-weight:700">CAM</span><span class="lbl">Setup</span><span class="lbl">Tools</span><span class="lbl">Finish</span><span class="lbl">Rough</span><span class="lbl">Drill</span><span class="lbl">Sim</span><span class="lbl">Post</span></div>
{right_rail_live('part', on='')}
<div class="pill">Bracket · CAM · <b>{pill_txt}</b></div>
<div class="card">{rows_html}<div class="acts"><span>Close</span><span class="ok">{act_ok}</span></div></div>
<div class="setup-note">{ASSUMED_NOTE}</div>
{right_slider(sl_lab, sl_pct, 'var(--tq)' if sl_lab != 'SNAP' else 'var(--or)')}
{cube_block(OBLIQUE, 'Persp')}
{TRIAD}
{tabs()}
</div></body></html>'''
    (HERE / fname).write_text(html, encoding='utf-8')
    print(fname)
