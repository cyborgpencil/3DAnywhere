# Desktop 1280 x 720 mockups (2026-12-08) for Batch 3B Part solid tools + Hole reference:
# solid-13..17 + solid-18-hole-reference.
import os, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, os.path.join(str(HERE), '..', '..', 'mockup-kit'))
from desktop_kit import CSS, H, LIT_BG, OBLIQUE, TRIAD, W, cube_block, left_rail_live, part_svg, proj, right_rail_live, right_slider, tabs  # noqa: E402
from sketch_tools_kit import note  # noqa: E402

SHELL_CSS = CSS + '''
.card{position:absolute;left:84px;top:62px;width:276px;background:#262a2ef2;border:1px solid #3a4046;border-radius:16px;padding:12px;box-shadow:0 12px 32px #000a}
.row{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;font-size:12px;color:#d9dde1}
.lbl{color:#9ca6b0;font-size:11.5px}
.val{background:#15181b;border:1px solid #343b42;border-radius:7px;padding:5px 8px;color:#e8edf2;min-width:132px;font-size:12px}
.val.act{border-color:#2ec4c6}
.acts{display:flex;gap:8px;margin-top:10px}.acts span{flex:1;text-align:center;padding:7px;border-radius:10px;background:#2f3439;color:#d9dde1;font-weight:600;font-size:12.5px}
.acts .ok{background:#2ec4c6;color:#0b1718}
svg.stage{position:absolute;inset:0;width:1280px;height:720px;pointer-events:none}
'''

FRAMES = [
    ('solid-13-draft-panel.html', 'Draft', 'Part · Draft 1', 'ANGLE', 18, [
        ('Faces', '2 side faces'), ('Neutral', 'XY Plane'), ('Angle', '5.00°')
    ]),
    ('solid-14-sweep-panel.html', 'Sweep', 'Part · Sweep 1', 'SNAP', 42, [
        ('Profile', 'Sketch 1'), ('Path', 'Sketch 2'), ('Operation', 'New body')
    ]),
    ('solid-15-loft-panel.html', 'Loft', 'Part · Loft 1', 'SNAP', 42, [
        ('Profiles', 'Sketch 1 → Sketch 2'), ('Mode', 'Smooth | Ruled'), ('Operation', 'New body')
    ]),
    ('solid-16-circular-pattern.html', 'Circular', 'Part · Circular 1', 'COUNT', 22, [
        ('Objects', 'Extrude 1'), ('Axis', 'Z axis'), ('Count / Angle', '6 · 360°')
    ]),
    ('solid-17-mirror-body.html', 'Mirror', 'Part · Mirror 1', 'SNAP', 42, [
        ('Objects', 'Extrude 1'), ('Mirror plane', 'YZ Plane'), ('Result', 'New body | Join')
    ]),
]

for fname, active_tool, pill_txt, sl_lab, sl_pct, rows in FRAMES:
    rows_html = ''.join(f'<div class="row"><span class="lbl">{k}</span><span class="val">{v}</span></div>' for k, v in rows)
    part = part_svg('lit', OBLIQUE, 4.2, (700, 410), grid=True, sel=True)
    html = f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>{active_tool}</title><style>{SHELL_CSS}\n.canvas{{background:{LIT_BG}}}</style></head>
<body><div class="canvas">
{part}
{left_rail_live('part', on='More')}
{right_rail_live('part', on='')}
{right_slider(sl_lab, sl_pct, 'var(--tq)' if sl_lab != 'SNAP' else 'var(--or)')}
<div class="pill">Bracket · Component 1 · <b>{pill_txt}</b></div>
<div class="card">{rows_html}<div class="acts"><span>✗ Cancel</span><span class="ok">✓ OK</span></div></div>
{cube_block(OBLIQUE, 'Persp')}
{TRIAD}
{tabs()}
</div></body></html>'''
    (HERE / fname).write_text(html, encoding='utf-8')
    print(fname)

# solid-18-hole-reference: Part mode Hole tool with Reference pick (edge, node, body, or outliner item) + Offset input + OFFS slider
e0 = proj((-40, -25, 12), OBLIQUE, 4.2, (700, 410))
e1 = proj((40, -25, 12), OBLIQUE, 4.2, (700, 410))
h_c = proj((0, -13, 12), OBLIQUE, 4.2, (700, 410))
h_foot = proj((0, -25, 12), OBLIQUE, 4.2, (700, 410))
hole_ov = (
    f'<svg class="stage" viewBox="0 0 {W} {H}">'
    f'<line x1="{e0[0]:.1f}" y1="{e0[1]:.1f}" x2="{e1[0]:.1f}" y2="{e1[1]:.1f}" stroke="#2ec4c6" stroke-width="4" stroke-linecap="round"/>'
    f'<line x1="{h_foot[0]:.1f}" y1="{h_foot[1]:.1f}" x2="{h_c[0]:.1f}" y2="{h_c[1]:.1f}" stroke="#ff8a3d" stroke-width="2" stroke-dasharray="4 3"/>'
    f'<ellipse cx="{h_c[0]:.1f}" cy="{h_c[1]:.1f}" rx="14" ry="8" fill="#15181b88" stroke="#2ec4c6" stroke-width="2.4"/>'
    '</svg>'
    f'<div style="position:absolute;left:{(h_foot[0]+h_c[0])/2+8:.0f}px;top:{(h_foot[1]+h_c[1])/2-14:.0f}px;background:#0f1113;border:1px solid #ff8a3d;border-radius:8px;padding:3px 8px;font-size:11.5px;color:#d9dde1">12.00 mm</div>'
)
hole_rows = (
    '<div class="row"><span class="lbl">Type</span><span class="val">Simple | C\'bore | C\'sink</span></div>'
    '<div class="row"><span class="lbl">Diameter</span><span class="val">6.40 mm</span></div>'
    '<div class="row"><span class="lbl">Depth</span><span class="val">Through all | Distance</span></div>'
    '<div class="row"><span class="lbl">Points</span><span class="val" style="border-color:#2ec4c6">● Point 1 ✕</span></div>'
    '<div class="row"><span class="lbl">Reference</span><span class="val act">● Edge 1 (Extrude 1) ✕</span></div>'
    '<div class="row"><span class="lbl">Offset</span><span class="val act">12.00 mm</span></div>'
)
hole_html = f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Hole Reference</title><style>{SHELL_CSS}\n.canvas{{background:{LIT_BG}}}</style></head>
<body><div class="canvas">
{part_svg('lit', OBLIQUE, 4.2, (700, 410), grid=True)}
{hole_ov}
{left_rail_live('part', on='Hole')}
{right_rail_live('part', on='')}
{right_slider('OFFS', 41, 'var(--tq)')}
<div class="pill">Bracket · <b>Hole · Ref Edge 1 (12 mm)</b></div>
<div class="card">{hole_rows}<div class="acts"><span>✗ Cancel</span><span class="ok">✓ OK</span></div></div>
{note(395, 130, 1, 'Pick an edge, node (vertex/sketch point), body object, or Outliner item as the Reference.', 245)}
{note(760, 505, 2, 'Offset box (or OFFS right slider) places the hole perpendicularly from the edge or X/Y from a node/item, updating live.', 255)}
{cube_block(OBLIQUE, 'Persp')}
{TRIAD}
{tabs()}
</div></body></html>'''
(HERE / 'solid-18-hole-reference.html').write_text(hole_html, encoding='utf-8')
print('solid-18-hole-reference.html')
