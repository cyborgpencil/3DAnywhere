# Desktop 1280 x 720 mockups (2026-12-08) for STEP 4 CAM Mode (C17-C21):
# cam-mode-01-setup-wcs, cam-mode-02-tool-library, cam-mode-03-finishing,
# cam-mode-04-roughing, cam-mode-05-simulation-post.
import os, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, os.path.join(str(HERE), '..', '..', 'mockup-kit'))
from desktop_kit import CSS, H, LIT_BG, OBLIQUE, TRIAD, W, cube_block, grid_svg, part_svg, right_slider, tabs  # noqa: E402

SHELL_CSS = CSS + '''
.rail-l{position:absolute;left:10px;top:10px;bottom:52px;width:58px;background:#212529;border:1px solid #30363d;border-radius:14px;display:flex;flex-direction:column;align-items:center;padding:8px 4px;gap:6px}
.card{position:absolute;left:78px;top:92px;width:288px;background:#212529f2;border:1px solid #2ec4c6;border-radius:12px;padding:12px;box-shadow:0 12px 32px #000a}
.card h2{font-size:13px;font-weight:600;margin-bottom:8px;color:#e8edf2}
.row{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px}
.lbl{color:#9ca6b0;font-size:11.5px}
.val{background:#15181b;border:1px solid #343b42;border-radius:7px;padding:5px 8px;color:#e8edf2;min-width:136px}
.acts{display:flex;gap:8px;margin-top:10px}.acts span{flex:1;text-align:center;padding:6px;border-radius:8px;border:1px solid #343b42}
.acts .ok{background:#2ec4c6;color:#0b1718;font-weight:600;border-color:#2ec4c6}
svg.stage{position:absolute;inset:0;width:1280px;height:720px;pointer-events:none}
'''

FRAMES = [
    ('cam-mode-01-setup-wcs.html', 'CAM · Setup & WCS', 'CAM Setup', 'SNAP', 42, [
        ('Machine', 'Carvera Air (G54)'), ('Stock margin', '+2.0 mm XY / +1.0 Z'), ('WCS Origin', 'Stock top center')
    ]),
    ('cam-mode-02-tool-library.html', 'CAM · Tool Library', 'Tool Library', 'SNAP', 42, [
        ('T1', '6.0 mm Flat Endmill (3F)'), ('T2', '3.0 mm Ball Nose (2F)'), ('T3', '0.5 mm V-Bit 60 deg')
    ]),
    ('cam-mode-03-finishing.html', 'CAM · 3D Finishing', '3D Finishing', 'STEP', 24, [
        ('Strategy', 'Parallel | Waterline'), ('Tool', 'T2 3.0 mm Ball Nose'), ('Stepover / Feed', '0.8 mm · 800 mm/min')
    ]),
    ('cam-mode-04-roughing.html', 'CAM · 3D Roughing', '3D Pocket Roughing', 'STEP', 40, [
        ('Strategy', 'Step-down Z levels'), ('Stepdown / Stepover', '1.5 mm / 2.4 mm'), ('Cut / Lead-in', 'Climb · Helical ramp')
    ]),
    ('cam-mode-05-simulation-post.html', 'CAM · Simulate & Export', '3D Stock Simulation', 'PROG', 65, [
        ('Progress', '65% (312 / 480 segs)'), ('Gouges / Collisions', '0 gouges · 0 rapids'), ('Post-processor', 'Carvera Air (.nc)')
    ]),
]

for fname, pill_txt, title, sl_lab, sl_pct, rows in FRAMES:
    rows_html = ''.join(f'<div class="row"><span class="lbl">{k}</span><span class="val">{v}</span></div>' for k, v in rows)
    part = part_svg('lit', OBLIQUE, 4.2, (700, 420), grid=True)
    html = f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>{title}</title><style>{SHELL_CSS}\n.canvas{{background:{LIT_BG}}}</style></head>
<body><div class="canvas">
{part}
<svg class="stage" viewBox="0 0 {W} {H}">
  <polygon points="560,250 760,210 860,280 660,320" fill="#2ec4c622" stroke="#2ec4c6" stroke-dasharray="5,4" stroke-width="1.5"/>
  <path d="M580,260 L740,230 L750,245 L590,275 L600,290 L760,260" fill="none" stroke="#22d3ee" stroke-width="2"/>
  <path d="M580,210 L580,260" fill="none" stroke="#fb923c" stroke-dasharray="3,3" stroke-width="1.5"/>
</svg>
<div class="rail-l"><span style="color:#2ec4c6;font-weight:700">CAM</span><span class="lbl">Setup</span><span class="lbl">Tools</span><span class="lbl">Finish</span><span class="lbl">Rough</span><span class="lbl">Drill</span><span class="lbl">Sim</span><span class="lbl">Post</span></div>
<div class="pill">Bracket · Component 1 · <b>{pill_txt}</b></div>
<div class="card"><h2>{title}</h2>{rows_html}<div class="acts"><span>Close</span><span class="ok">Generate / Apply</span></div></div>
{right_slider(sl_lab, sl_pct, 'var(--tq)')}
{cube_block(OBLIQUE, 'Persp')}
{TRIAD}
{tabs()}
</div></body></html>'''
    (HERE / fname).write_text(html, encoding='utf-8')
    print(fname)
