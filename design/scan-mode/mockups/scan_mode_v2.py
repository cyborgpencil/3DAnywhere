# Scan Mode (Alt+5) mockups: 4 desktop (1280 x 720) + 1 inner-screen (752 x 835) frames.
# Usage: python scan_mode_v2.py, then python ../../mockup-kit/render_v2.py --size 1280x720 --scale 1 scan-01*.html ...
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
MOCKUP_KIT = os.path.abspath(os.path.join(HERE, '..', '..', 'mockup-kit'))
SPB2_MOCKUPS = os.path.abspath(os.path.join(HERE, '..', '..', 'sketch-part-batch2', 'mockups'))
sys.path.insert(0, MOCKUP_KIT)
sys.path.insert(0, SPB2_MOCKUPS)

from desktop_kit import H, I, TOP, W, cube_block, part_svg, pill, right_rail_live, right_slider, tabs, write  # noqa: E402
from sketch_tools_kit import EXTRA_CSS, note, page2, row, srow  # noqa: E402
from spb2_kit import INNER_CSS, inner_pg  # noqa: E402

SCAN_CSS = EXTRA_CSS + '''
.scan-panel{position:absolute;background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:12px 14px;box-shadow:0 8px 24px #0009;color:var(--txt);font-size:12px}
.scan-panel .ph{font-size:12.5px;font-weight:700;margin-bottom:6px;display:flex;justify-content:space-between;align-items:center}
.scan-panel .ph span{color:var(--dim);font-weight:500;font-size:11px}
.mdd-pop{position:absolute;left:86px;top:14px;width:168px;background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:6px;box-shadow:0 10px 28px #000b;z-index:10}
.mdd-item{display:flex;align-items:center;justify-content:space-between;padding:7px 10px;border-radius:9px;font-size:12px;color:var(--txt)}
.mdd-item.on{background:#2ec4c620;color:#7ee8ea;font-weight:700}
.mdd-item kbd{font-size:10px;color:var(--dim);font-family:inherit}
.pbar{height:8px;border-radius:4px;background:var(--bg);border:1px solid var(--line);overflow:hidden;margin:6px 0}
.pbar i{display:block;height:100%;background:linear-gradient(90deg,var(--tq),#7ee8ea)}
.scan-btn{flex:1;height:32px;border-radius:9px;background:var(--panel2);color:var(--txt);display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:600;border:1px solid var(--line)}
.scan-btn.tq{background:var(--tq);color:#0d1f20;border-color:var(--tq)}
'''

SCAN_ICONS = {
    'import': '<path d="M4 16l8 4 8-4M4 16V9l8-4 8 4v7M12 13v7M4 9l8 4 8-4"/>',
    'crop': '<rect x="4" y="6" width="16" height="12" rx="1"/>',
    'clean': '<circle cx="6" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><path d="M8 7.5L20 17M8 16.5L20 7"/>',
    'decimate': '<path d="M4 20V9l5-5h11"/>',
    'remesh': '<path d="M4 20V10a6 6 0 0 1 6-6h10"/>',
    'recon': '<rect x="4" y="4" width="16" height="16" rx="2"/><rect x="8" y="8" width="8" height="8" rx="1"/>',
    'slice': '<path d="M12 3v18M4 7h5v10H4zM15 7h5v10h-5z"/>',
    'tomesh': '<path d="M4 16l8 4 8-4M4 16V9l8-4 8 4v7M12 13v7M4 9l8 4 8-4"/>',
}

SCAN_RAIL_ITEMS = (
    ('import', 'Import'),
    ('crop', 'Crop'),
    ('clean', 'Clean'),
    ('decimate', 'Decimate'),
    ('remesh', 'Remesh'),
    ('recon', 'Reconstruct'),
    ('slice', 'Slice'),
    ('tomesh', 'To Mesh'),
)


def rail_scan(on=''):
    head = '<div class="mlabel">Mode</div><div class="mdd">Scan<i></i></div>'
    body = ''.join(
        f'<div class="btn{" on" if label == on else ""}"><svg viewBox="0 0 24 24">{SCAN_ICONS[key]}</svg>{label}</div>'
        for key, label in SCAN_RAIL_ITEMS
    )
    return (
        f'<div class="rail l">{head}{body}<div class="spacer"></div><div class="sep"></div>'
        f'<div class="btn"><svg viewBox="0 0 24 24">{I["feat"]}</svg>Features</div></div>'
    )


def point_cloud_svg(cx=700, cy=335, count=180, rx=155, ry=92, outliers=False, crop_rect=False, slice_overlay=False):
    dots = []
    for i in range(count):
        ang = i * 2.39996323
        rad = math.sqrt((i + 0.5) / count)
        x = cx + math.cos(ang) * rx * rad
        y = cy + math.sin(ang) * ry * rad
        is_outlier = outliers and (x > cx + 70 or y < cy - 55) and i % 3 == 0
        col = '#ff8a3d' if is_outlier else ('#2ec4c6' if i % 7 == 0 else '#c7d0d9')
        op = '0.9' if i % 3 == 0 else '0.62'
        dots.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="2.1" fill="{col}" opacity="{op}"/>')
    if crop_rect:
        dots.append(
            f'<rect x="{cx - 148}" y="{cy - 95}" width="215" height="190" rx="4" '
            'fill="rgba(46,196,198,0.06)" stroke="#2ec4c6" stroke-width="2" stroke-dasharray="7 5"/>'
        )
    if slice_overlay:
        dots.append(
            f'<polygon points="{cx - 190},{cy} {cx + 130},{cy - 70} {cx + 190},{cy} {cx - 130},{cy + 70}" '
            'fill="rgba(255,138,61,0.14)" stroke="#ff8a3d" stroke-width="2"/>'
        )
        dots.append(
            f'<ellipse cx="{cx}" cy="{cy}" rx="96" ry="38" fill="none" stroke="#2ec4c6" stroke-width="2.6"/>'
        )
    return f'<svg style="position:absolute;left:0;top:0;pointer-events:none" width="{W}" height="{H}">{"".join(dots)}</svg>'


def scan_shell(pill_txt, *parts, on='', slider_label='SNAP', slider_pct=42, slider_color='#ff8a3d'):
    return page2(
        *parts,
        pill(pill_txt),
        rail_scan(on=on),
        right_rail_live('part', on='Select'),
        right_slider(slider_label, slider_pct, slider_color),
        cube_block(TOP, 'Persp'),
        tabs(active='Part 1'),
    ).replace('</style>', SCAN_CSS + '</style>', 1)


# 01 Overview + Import (built modes only in dropdown)
mdd_built = (
    '<div class="mdd-pop">'
    '<div class="mdd-item"><span>Sketch</span><kbd>Alt+1</kbd></div>'
    '<div class="mdd-item"><span>Part</span><kbd>Alt+2</kbd></div>'
    '<div class="mdd-item"><span>SVG</span><kbd>Alt+4</kbd></div>'
    '<div class="mdd-item on"><span>Scan</span><kbd>Alt+5</kbd></div>'
    '<div class="mdd-item"><span>CAM</span><kbd>Alt+6</kbd></div>'
    '<div class="mdd-item"><span>Materials</span><kbd>Alt+8</kbd></div>'
    '</div>'
)
import_panel = (
    '<div class="scan-panel" style="left:266px;top:64px;width:270px">'
    '<div class="ph">Import Scan <span>PLY · OBJ · XYZ</span></div>'
    + row('Format', 'Binary PLY (mm)')
    + row('Points', '142,800 pts')
    + row('Bounds', '184 × 126 × 92 mm')
    + '<div style="display:flex;gap:8px;margin-top:10px">'
    '<div class="scan-btn">Cancel</div><div class="scan-btn tq">Load Scan</div></div></div>'
)
f1 = scan_shell(
    'Scan 1 · <b>Import</b> · 142,800 pts ready',
    point_cloud_svg(cx=700, cy=335, count=180, rx=160, ry=92),
    mdd_built,
    import_panel,
    note(556, 74, 1, 'Scan Mode (Alt+5) loads as a lazy feature chunk with PLY/OBJ/XYZ import in a @3da/compute worker.', 320),
    on='Import',
    slider_label='SNAP',
    slider_pct=42,
    slider_color='#ff8a3d',
)
write(HERE, 'scan-01-overview-import', f1)

# 02 Crop & Clean
crop_panel = (
    '<div class="scan-panel" style="left:102px;top:60px;width:274px">'
    '<div class="ph">Crop &amp; Clean <span>Step 1</span></div>'
    + srow('Action', ['Crop Box', 'Outliers'], 'Crop Box')
    + row('Kept', '118,420 / 142,800 pts')
    + row('Sigma', '2.0', True)
    + '<div style="display:flex;gap:8px;margin-top:10px">'
    '<div class="scan-btn">Reset Box</div><div class="scan-btn tq">Apply &amp; To Mesh</div></div></div>'
)
f2 = scan_shell(
    'Scan 1 · <b>Crop</b> · 24,380 outlier pts trimmed',
    point_cloud_svg(cx=710, cy=330, count=180, rx=155, ry=90, outliers=True, crop_rect=True),
    crop_panel,
    note(410, 74, 1, 'Non-destructive crop box and outlier cleanup run in @3da/compute; To Mesh exports clean STL/3MF meshes.', 340),
    on='Crop',
    slider_label='BOX',
    slider_pct=62,
    slider_color='#2ec4c6',
)
write(HERE, 'scan-02-crop-clean', f2)

# 03 Decimate & Reconstruct
recon_panel = (
    '<div class="scan-panel" style="left:102px;top:60px;width:286px">'
    '<div class="ph">Reconstruct &amp; Decimate <span>Worker</span></div>'
    + srow('Method', ['Voxel SDF', 'Decimate'], 'Voxel SDF')
    + row('Target faces', '25,000', True)
    + row('Depth', '8', True)
    + '<div style="margin-top:8px"><div style="display:flex;justify-content:space-between;font-size:11px;color:#8b939b">'
    '<span>@3da/compute worker</span><span>68%</span></div><div class="pbar"><i style="width:68%"></i></div></div>'
    '<div style="display:flex;gap:8px;margin-top:10px">'
    '<div class="scan-btn">Cancel Job</div><div class="scan-btn tq">Apply Mesh</div></div></div>'
)
f3 = scan_shell(
    'Scan 1 · <b>Reconstruct</b> · Worker running (cancellable)',
    part_svg(look='lit', c=(710, 345), s=4.1),
    recon_panel,
    note(420, 74, 1, 'Decimate, remesh & surface reconstruction run in a @3da/compute worker with live progress & Cancel Job.', 350),
    on='Reconstruct',
    slider_label='FACES',
    slider_pct=55,
    slider_color='#2ec4c6',
)
write(HERE, 'scan-03-decimate-reconstruct', f3)

# 04 Section Slice -> SketchNode
slice_panel = (
    '<div class="scan-panel" style="left:102px;top:60px;width:274px">'
    '<div class="ph">Section Slice <span>To Sketch</span></div>'
    + srow('Plane', ['XY', 'XZ', 'YZ'], 'XY')
    + row('Offset', '18.50 mm', True)
    + row('Contours', '2 closed loops')
    + '<div style="display:flex;gap:8px;margin-top:10px">'
    '<div class="scan-btn">Flip</div><div class="scan-btn tq">Send to Sketch</div></div></div>'
)
f4 = scan_shell(
    'Scan 1 · <b>Slice</b> · 2 closed contours ready for Sketch',
    point_cloud_svg(cx=710, cy=353, count=180, rx=142, ry=84, slice_overlay=True),
    slice_panel,
    note(410, 74, 1, 'Section Slice extracts closed 2D loops onto a new SketchNode for reverse-engineering in Sketch and Part modes.', 340),
    on='Slice',
    slider_label='OFFS',
    slider_pct=48,
    slider_color='#ff8a3d',
)
write(HERE, 'scan-04-section-slice', f4)

# 05 Inner screen (752 x 835 @ 3x) crease-safe Scan Decimate
inner_dots = []
for i in range(96):
    ang = i * 2.39996323
    rad = math.sqrt((i + 0.5) / 96)
    x = 535 + math.cos(ang) * 88 * rad
    y = 400 + math.sin(ang) * 70 * rad
    col = '#2ec4c6' if i % 5 == 0 else '#c7d0d9'
    inner_dots.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="2.2" fill="{col}" opacity="0.78"/>')
inner_svg = f'<svg style="position:absolute;left:0;top:0" width="752" height="835">{"".join(inner_dots)}</svg>'

inner_card = (
    '<div class="card" style="left:84px;right:388px;top:64px">'
    '<div style="display:flex;justify-content:space-between"><b>Scan · Decimate</b><span style="color:var(--dim)">Worker</span></div>'
    '<div class="tbtn pri"><span>Mode</span><b>Preserve</b></div>'
    '<div class="tbtn"><span>Target faces</span><b>25,000 tris</b></div>'
    '<div class="tbtn"><span>Status</span><b>142,800 pts</b></div>'
    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">'
    '<div class="tbtn" style="justify-content:center">✗ Cancel</div>'
    '<div class="tbtn pri" style="justify-content:center">✓ Apply</div></div></div>'
)
inner_left = (
    '<div class="rail l"><div class="mdd">Scan <i></i></div>'
    + ''.join(
        f'<div class="btn{" on" if label == "Decimate" else ""}"><svg viewBox="0 0 24 24">{SCAN_ICONS[key]}</svg>{label}</div>'
        for key, label in [('import', 'Import'), ('crop', 'Crop'), ('clean', 'Clean'), ('decimate', 'Decimate'), ('recon', 'Recon'), ('slice', 'Slice'), ('tomesh', 'To Mesh')]
    )
    + f'<div style="flex:1"></div><div class="btn"><svg viewBox="0 0 24 24">{I["feat"]}</svg>Features</div></div>'
)
inner_right = (
    '<div class="rail r">'
    + ''.join(
        f'<div class="btn{" on" if l == "Select" else ""}"><svg viewBox="0 0 24 24">{I[k]}</svg>{l}</div>'
        for k, l in [('sel', 'Select'), ('move', 'Move'), ('meas', 'Measure'), ('snap', 'Snap'), ('undo', 'Undo'), ('gear', 'Settings')]
    )
    + '</div>'
)
inner_tabs = (
    '<div class="tabs"><div class="tab sel">Scan 1</div><div class="tab">Part 1</div><div class="tab">+</div>'
    '<div style="flex:1"></div><div class="tab" style="color:var(--dim)">Files</div></div>'
)
f5 = inner_pg(
    inner_svg
    + inner_card
    + '<div class="pill" style="left:84px;transform:none">Scan 1 · <b>Decimate</b></div>'
    + inner_left
    + inner_right
    + inner_tabs
)
write(HERE, 'scan-05-inner-screen', f5)
