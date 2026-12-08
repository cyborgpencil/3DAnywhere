# Desktop 1280 x 720 mockups (2026-12-08) for STEP 4 CAM Mode (C17-C21) + basic 3D machine shapes:
# cam-mode-01-setup-wcs, cam-mode-02-tool-library, cam-mode-03-finishing,
# cam-mode-04-roughing, cam-mode-05-simulation-post.
import os, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, os.path.join(str(HERE), '..', '..', 'mockup-kit'))
from desktop_kit import BRACKET, CSS, H, LIT_BG, OBLIQUE, TRIAD, W, box, cube_block, grid_svg, proj, right_rail_live, right_slider, tabs  # noqa: E402

S, C = 4.2, (700, 430)

SHELL_CSS = CSS + '''
.rail-l{position:absolute;left:10px;top:10px;bottom:52px;width:58px;background:#212529;border:1px solid #30363d;border-radius:14px;display:flex;flex-direction:column;align-items:center;padding:8px 4px;gap:6px}
.card{position:absolute;left:78px;top:92px;width:288px;background:#212529f2;border:1px solid #2ec4c6;border-radius:12px;padding:12px;box-shadow:0 12px 32px #000a}
.row{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px}
.lbl{color:#9ca6b0;font-size:11.5px}
.val{background:#15181b;border:1px solid #343b42;border-radius:7px;padding:5px 8px;color:#e8edf2;min-width:136px}
.acts{display:flex;gap:8px;margin-top:10px}.acts span{flex:1;text-align:center;padding:6px;border-radius:8px;border:1px solid #343b42;background:#2f3439;color:#d9dde1}
.acts .ok{background:#2ec4c6;color:#0b1718;font-weight:600;border-color:#2ec4c6}
svg.stage{position:absolute;inset:0;width:1280px;height:720px;pointer-events:none}
'''


def _poly(pts3, fill, stroke, sw=1.1, op=1.0, dash=''):
    q = [proj(p, OBLIQUE, S, C) for p in pts3]
    pstr = ' '.join(f'{x:.1f},{y:.1f}' for x, y, _ in q)
    da = f' stroke-dasharray="{dash}"' if dash else ''
    return sum(t[2] for t in q) / len(q), f'<polygon points="{pstr}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}" fill-opacity="{op}"{da} stroke-linejoin="round"/>'


def _draw_solids(boxes, fill, stroke, op=1.0):
    items = []
    for b in boxes:
        for ps, n in b:
            items.append(_poly(ps, fill, stroke, 1.0, op))
    items.sort(key=lambda t: -t[0])
    return ''.join(svg for _, svg in items)


def cam_scene_svg(tool_tip, tool_r=3.0, rough_paths=False):
    # Machine bed, vise base + jaws, translucent stock box, bracket part, spindle head + end mill
    bed = [box(-72, -55, -24, 72, 55, -14)]
    vise = [box(-52, -43, -14, 52, 43, 0), box(-49, -39, 0, 49, -27, 14), box(-49, 27, 0, 49, 39, 14)]
    stock = [box(-42, -27, 0, 42, 27, 63)]

    bed_svg = _draw_solids(bed, '#2b3138', '#1a1e22', 0.96)
    vise_svg = _draw_solids(vise, '#464f59', '#20262b', 0.96)

    # Bracket faces shaded lit
    part_faces = []
    for b in BRACKET:
        for ps, n in b:
            part_faces.append(_poly(ps, '#9aa2a9', '#22272b', 1.1, 0.95))
    part_faces.sort(key=lambda t: -t[0])
    part_html = ''.join(svg for _, svg in part_faces)

    stock_svg = _draw_solids(stock, '#2ec4c6', '#2ec4c6', 0.12)

    # Toolpaths projected cleanly onto the stepped top base plate (y in [-24, 11], z = 13)
    tp_html = ''
    if rough_paths:
        passes = [
            [(-34, -20, 14), (34, -20, 14), (34, -10, 14), (-34, -10, 14), (-34, 0, 14), (34, 0, 14), (34, 9, 14), (-34, 9, 14)],
            [(-34, -20, 26), (34, -20, 26), (34, -10, 26), (-34, -10, 26), (-34, 0, 26), (34, 0, 26), (34, 9, 26), (-34, 9, 26)],
        ]
        for path3 in passes:
            pts2 = [proj(p, OBLIQUE, S, C) for p in path3]
            d = 'M ' + ' L '.join(f'{x:.1f},{y:.1f}' for x, y, _ in pts2)
            tp_html += f'<path d="{d}" fill="none" stroke="#35d0cf" stroke-width="2" stroke-linejoin="round"/>'
        p_top = proj((-34, -20, 72), OBLIQUE, S, C)
        p_bot = proj((-34, -20, 14), OBLIQUE, S, C)
        tp_html += f'<path d="M{p_top[0]:.1f},{p_top[1]:.1f} L{p_bot[0]:.1f},{p_bot[1]:.1f}" fill="none" stroke="#ff8a3d" stroke-width="1.6" stroke-dasharray="4 3"/>'
    else:
        loop3 = [(-34, 16, 63), (34, 16, 63), (34, 22, 63), (-34, 22, 63), (-34, 16, 63)]
        pts2 = [proj(p, OBLIQUE, S, C) for p in loop3]
        d = 'M ' + ' L '.join(f'{x:.1f},{y:.1f}' for x, y, _ in pts2)
        tp_html += f'<path d="{d}" fill="none" stroke="#35d0cf" stroke-width="2"/>'

    # End mill + spindle head above tool_tip
    tx, ty, tz = tool_tip
    mill = [box(tx - tool_r, ty - tool_r, tz, tx + tool_r, ty + tool_r, tz + 24)]
    collet = [box(tx - 6, ty - 6, tz + 24, tx + 6, ty + 6, tz + 34)]
    head = [box(tx - 15, ty - 15, tz + 34, tx + 15, ty + 15, tz + 68)]
    spindle_svg = (
        _draw_solids(mill, '#cfd8e3', '#22272b', 0.98)
        + _draw_solids(collet, '#3b434c', '#1a1e22', 0.98)
        + _draw_solids(head, '#55606b', '#1a1e22', 0.98)
    )

    return (
        f'<svg class="stage" viewBox="0 0 {W} {H}">'
        + grid_svg('lit', OBLIQUE, S, C)
        + bed_svg
        + vise_svg
        + part_html
        + stock_svg
        + tp_html
        + spindle_svg
        + '</svg>'
    )


FRAMES = [
    ('cam-mode-01-setup-wcs.html', 'CAM · Setup & WCS', 'CAM Setup', 'SNAP', 42, (0, 0, 81), False, [
        ('Machine', 'Carvera Air (G54)'), ('Stock margin', '+2.0 mm XY / +1.0 Z'), ('WCS Origin', 'Stock top center')
    ]),
    ('cam-mode-02-tool-library.html', 'CAM · Tool Library', 'Tool Library', 'SNAP', 42, (0, 0, 81), False, [
        ('T1', '6.0 mm Flat Endmill (3F)'), ('T2', '3.0 mm Ball Nose (2F)'), ('T3', '0.5 mm V-Bit 60 deg')
    ]),
    ('cam-mode-03-finishing.html', 'CAM · 3D Finishing', '3D Finishing', 'STEP', 24, (0, 0, 81), False, [
        ('Strategy', 'Parallel | Waterline'), ('Tool', 'T2 3.0 mm Ball Nose'), ('Stepover / Feed', '0.8 mm · 800 mm/min')
    ]),
    ('cam-mode-04-roughing.html', 'CAM · 3D Roughing', '3D Pocket Roughing', 'STEP', 40, (-12, -10, 14), True, [
        ('Strategy', '3D Pocket | 3D Contour'), ('Stepdown / Stepover', '1.5 mm / 2.4 mm'), ('Stock leave', '0.30 mm')
    ]),
    ('cam-mode-05-simulation-post.html', 'CAM · Simulate & Export', '3D Stock Simulation', 'PROG', 65, (14, 0, 14), True, [
        ('Progress', '65% (312 / 480 segs)'), ('Gouges / Collisions', '0 gouges · 0 rapids'), ('Post-processor', 'Carvera Air (.nc)')
    ]),
]

for fname, pill_txt, aria_title, sl_lab, sl_pct, tip, is_rough, rows in FRAMES:
    rows_html = ''.join(f'<div class="row"><span class="lbl">{k}</span><span class="val">{v}</span></div>' for k, v in rows)
    act_ok = 'Simulate' if 'Simulation' in aria_title else 'Generate'
    html = f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>{aria_title}</title><style>{SHELL_CSS}\n.canvas{{background:{LIT_BG}}}</style></head>
<body><div class="canvas">
{cam_scene_svg(tip, 3.0, rough_paths=is_rough)}
<div class="rail-l"><span style="color:#2ec4c6;font-weight:700">CAM</span><span class="lbl">Setup</span><span class="lbl">Tools</span><span class="lbl">Finish</span><span class="lbl">Rough</span><span class="lbl">Drill</span><span class="lbl">Sim</span><span class="lbl">Post</span></div>
{right_rail_live('part', on='')}
<div class="pill">Bracket · CAM · <b>{pill_txt}</b></div>
<div class="card">{rows_html}<div class="acts"><span>Close</span><span class="ok">{act_ok}</span></div></div>
{right_slider(sl_lab, sl_pct, 'var(--tq)' if sl_lab != 'SNAP' else 'var(--or)')}
{cube_block(OBLIQUE, 'Persp')}
{TRIAD}
{tabs()}
</div></body></html>'''
    (HERE / fname).write_text(html, encoding='utf-8')
    print(fname)
