# Desktop 1280 x 720 mockups (2026-12-08) for Batch 3B Part solid tools:
# solid-13-draft-panel, solid-14-sweep-panel, solid-15-loft-panel, solid-16-circular-pattern, solid-17-mirror-body.
from pathlib import Path

HERE = Path(__file__).resolve().parent

SHELL_CSS = '''
*{box-sizing:border-box;margin:0;padding:0}
body{width:1280px;height:720px;overflow:hidden;background:#181b1e;color:#e8edf2;font-family:Inter,system-ui,sans-serif;font-size:12px}
.rail-l{position:absolute;left:10px;top:10px;bottom:52px;width:58px;background:#212529;border:1px solid #30363d;border-radius:14px;display:flex;flex-direction:column;align-items:center;padding:8px 4px;gap:6px}
.pill{position:absolute;left:50%;top:12px;transform:translateX(-50%);background:#212529e6;border:1px solid #30363d;border-radius:999px;padding:6px 14px;font-size:12px}
.card{position:absolute;left:78px;top:96px;width:276px;background:#212529f2;border:1px solid #2ec4c6;border-radius:12px;padding:12px;box-shadow:0 12px 32px #000a}
.card h2{font-size:13px;font-weight:600;margin-bottom:8px;color:#e8edf2}
.row{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px}
.lbl{color:#9ca6b0;font-size:11.5px}
.val{background:#15181b;border:1px solid #343b42;border-radius:7px;padding:5px 8px;color:#e8edf2;min-width:132px}
.seg{display:flex;background:#15181b;border:1px solid #343b42;border-radius:8px;padding:2px;gap:2px}
.seg span{padding:4px 8px;border-radius:6px;font-size:11px;color:#9ca6b0}
.seg span.on{background:#2ec4c628;color:#2ec4c6;font-weight:600}
.acts{display:flex;gap:8px;margin-top:10px}.acts span{flex:1;text-align:center;padding:6px;border-radius:8px;border:1px solid #343b42}
.acts .ok{background:#2ec4c6;color:#0b1718;font-weight:600;border-color:#2ec4c6}
svg.stage{position:absolute;inset:0;width:1280px;height:720px;pointer-events:none}
'''

FRAMES = [
    ('solid-13-draft-panel.html', 'Part · Draft 1', 'Draft', [
        ('Faces', '2 side faces'), ('Neutral', 'XY Plane'), ('Angle', '5.00°')
    ]),
    ('solid-14-sweep-panel.html', 'Part · Sweep 1', 'Sweep', [
        ('Profile', 'Sketch 1'), ('Path', 'Sketch 2'), ('Operation', 'New body')
    ]),
    ('solid-15-loft-panel.html', 'Part · Loft 1', 'Loft', [
        ('Profiles', 'Sketch 1 → Sketch 2'), ('Mode', 'Smooth | Ruled'), ('Operation', 'New body')
    ]),
    ('solid-16-circular-pattern.html', 'Part · Circular 1', 'Circular pattern', [
        ('Objects', 'Extrude 1'), ('Axis', 'Z axis'), ('Count / Angle', '6 · 360°')
    ]),
    ('solid-17-mirror-body.html', 'Part · Mirror 1', 'Mirror body', [
        ('Objects', 'Extrude 1'), ('Mirror plane', 'YZ Plane'), ('Result', 'New body | Join')
    ]),
]

for fname, pill_txt, title, rows in FRAMES:
    rows_html = ''.join(f'<div class="row"><span class="lbl">{k}</span><span class="val">{v}</span></div>' for k, v in rows)
    html = f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>{title}</title><style>{SHELL_CSS}</style></head>
<body>
<div class="rail-l"><span style="color:#2ec4c6;font-weight:700">Part</span><span class="lbl">Shell</span><span class="lbl">More ▸</span></div>
<div class="pill">Bracket · Component 1 · {pill_txt}</div>
<div class="card"><h2>{title}</h2>{rows_html}<div class="acts"><span>✗ Cancel</span><span class="ok">✓ OK</span></div></div>
<svg class="stage" viewBox="0 0 1280 720">
  <polygon points="560,260 720,210 830,270 670,320" fill="#2ec4c644" stroke="#2ec4c6" stroke-width="2"/>
  <polygon points="560,260 670,320 670,460 560,400" fill="#4f606c66" stroke="#9ca6b0" stroke-width="1.5"/>
  <polygon points="670,320 830,270 830,410 670,460" fill="#2ec4c633" stroke="#2ec4c6" stroke-width="1.5"/>
</svg>
</body></html>'''
    (HERE / fname).write_text(html, encoding='utf-8')
