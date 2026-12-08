# Desktop 1280 x 720 mockups (2026-12-08) for Batch 3B Part solid tools:
# solid-13-draft-panel, solid-14-sweep-panel, solid-15-loft-panel, solid-16-circular-pattern, solid-17-mirror-body.
import os, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, os.path.join(str(HERE), '..', '..', 'mockup-kit'))
from desktop_kit import CSS, H, LIT_BG, OBLIQUE, TRIAD, W, cube_block, part_svg, right_rail_live, right_slider, tabs  # noqa: E402

SHELL_CSS = CSS + '''
.rail-l{position:absolute;left:10px;top:10px;bottom:52px;width:58px;background:#212529;border:1px solid #30363d;border-radius:14px;display:flex;flex-direction:column;align-items:center;padding:8px 4px;gap:6px}
.card{position:absolute;left:78px;top:96px;width:276px;background:#212529f2;border:1px solid #2ec4c6;border-radius:12px;padding:12px;box-shadow:0 12px 32px #000a}
.card h2{font-size:13px;font-weight:600;margin-bottom:8px;color:#e8edf2}
.row{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px}
.lbl{color:#9ca6b0;font-size:11.5px}
.val{background:#15181b;border:1px solid #343b42;border-radius:7px;padding:5px 8px;color:#e8edf2;min-width:132px}
.acts{display:flex;gap:8px;margin-top:10px}.acts span{flex:1;text-align:center;padding:6px;border-radius:8px;border:1px solid #343b42}
.acts .ok{background:#2ec4c6;color:#0b1718;font-weight:600;border-color:#2ec4c6}
svg.stage{position:absolute;inset:0;width:1280px;height:720px;pointer-events:none}
'''

FRAMES = [
    ('solid-13-draft-panel.html', 'Part · Draft 1', 'Draft', 'ANGLE', 18, [
        ('Faces', '2 side faces'), ('Neutral', 'XY Plane'), ('Angle', '5.00°')
    ]),
    ('solid-14-sweep-panel.html', 'Part · Sweep 1', 'Sweep', 'SNAP', 42, [
        ('Profile', 'Sketch 1'), ('Path', 'Sketch 2'), ('Operation', 'New body')
    ]),
    ('solid-15-loft-panel.html', 'Part · Loft 1', 'Loft', 'SNAP', 42, [
        ('Profiles', 'Sketch 1 → Sketch 2'), ('Mode', 'Smooth | Ruled'), ('Operation', 'New body')
    ]),
    ('solid-16-circular-pattern.html', 'Part · Circular 1', 'Circular pattern', 'COUNT', 22, [
        ('Objects', 'Extrude 1'), ('Axis', 'Z axis'), ('Count / Angle', '6 · 360°')
    ]),
    ('solid-17-mirror-body.html', 'Part · Mirror 1', 'Mirror body', 'SNAP', 42, [
        ('Objects', 'Extrude 1'), ('Mirror plane', 'YZ Plane'), ('Result', 'New body | Join')
    ]),
]

for fname, pill_txt, title, sl_lab, sl_pct, rows in FRAMES:
    rows_html = ''.join(f'<div class="row"><span class="lbl">{k}</span><span class="val">{v}</span></div>' for k, v in rows)
    part = part_svg('lit', OBLIQUE, 4.2, (700, 410), grid=True, sel=True)
    html = f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>{title}</title><style>{SHELL_CSS}\n.canvas{{background:{LIT_BG}}}</style></head>
<body><div class="canvas">
{part}
<div class="rail-l"><span style="color:#2ec4c6;font-weight:700">Part</span><span class="lbl">Shell</span><span class="lbl">More ▸</span></div>
{right_rail_live('part', on='')}
{right_slider(sl_lab, sl_pct, 'var(--tq)' if sl_lab != 'SNAP' else 'var(--or)')}
<div class="pill">Bracket · Component 1 · <b>{pill_txt}</b></div>
<div class="card"><h2>{title}</h2>{rows_html}<div class="acts"><span>✗ Cancel</span><span class="ok">✓ OK</span></div></div>
{cube_block(OBLIQUE, 'Persp')}
{TRIAD}
{tabs()}
</div></body></html>'''
    (HERE / fname).write_text(html, encoding='utf-8')
    print(fname)
