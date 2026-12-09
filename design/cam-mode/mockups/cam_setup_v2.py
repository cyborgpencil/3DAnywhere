# Desktop 1280 x 720 mockups (2026-12-09) for CAM v1 Setup, 10-point WCS, Fixtures, Flip, & Setup Sheet:
# cam-mode-06-setup-wcs-v1.html, cam-mode-07-setup-sheet.html
import os
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, os.path.join(str(HERE), '..', '..', 'mockup-kit'))

from cam_mode_v2 import (  # noqa: E402
    ASSUMED_NOTE,
    C,
    ENDMILL_DIA,
    PARALLEL_TOP_Z,
    PLATE_TOP_Z,
    S,
    SHELL_CSS,
    STOCK_D,
    STOCK_TOP_Z,
    STOCK_W,
    VISE_TOP_Z,
    cam_scene_svg,
)
from desktop_kit import (  # noqa: E402
    LIT_BG,
    OBLIQUE,
    TRIAD,
    W,
    H,
    cube_block,
    proj,
    right_rail_live,
    right_slider,
    tabs,
)

SETUP_V1_CSS = SHELL_CSS + '''
.card-v1{position:absolute;left:78px;top:52px;width:306px;background:#212529f5;border:1px solid #2ec4c6;border-radius:12px;padding:12px;box-shadow:0 12px 32px #000a}
.cam-sec-hdr{display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;font-size:12px;font-weight:600;color:#e8edf2}
.cam-tag{font-size:10px;padding:2px 6px;border-radius:999px;background:#163033;color:#2ec4c6;border:1px solid #2ec4c666}
.wcs-grid{display:grid;grid-template-columns:repeat(5,1fr);gap:4px;margin:4px 0 8px}
.wcs-pt{text-align:center;font-size:10px;padding:4px 2px;border-radius:6px;background:#15181b;border:1px solid #343b42;color:#9ca6b0}
.wcs-pt.on{background:#163033;border-color:#2ec4c6;color:#2ec4c6;font-weight:600}
.seg{display:flex;gap:4px}.seg span{padding:4px 7px;border-radius:6px;background:#15181b;border:1px solid #343b42;color:#9ca6b0;font-size:10.5px}
.seg span.on{background:#163033;border-color:#2ec4c6;color:#2ec4c6;font-weight:600}
.sheet-modal{position:absolute;left:410px;top:76px;width:540px;background:#1c2024fa;border:1px solid #2ec4c6;border-radius:14px;padding:14px 16px;box-shadow:0 18px 48px #000c;color:#dce3ea}
.sheet-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:8px 0}
.sheet-box{background:#15181b;border:1px solid #2e343b;border-radius:8px;padding:8px;font-size:11px;line-height:1.45}
.sheet-box h4{margin:0 0 4px;font-size:11px;color:#2ec4c6;text-transform:uppercase;letter-spacing:.04em}
.sheet-tbl{width:100%;border-collapse:collapse;font-size:11px;margin-top:6px}
.sheet-tbl th,.sheet-tbl td{border-bottom:1px solid #2a3037;padding:4px 6px;text-align:left}
.sheet-tbl th{color:#9ca6b0;font-weight:500}
.warn-bar{margin-top:8px;background:#332312;border:1px solid #ff8a3d88;border-radius:8px;padding:6px 8px;color:#ffb47d;font-size:11px}
'''


def _keepout_overlay_svg() -> str:
    # Highlight SMW Hobby Mod Vise jaw keep-out + 10-point WCS anchor markers on stock top/bottom
    hw, hd = STOCK_W * 0.5, STOCK_D * 0.5
    jaw_front = [
        (-47.75, -hd - 26, PLATE_TOP_Z + 12.65),
        (47.75, -hd - 26, PLATE_TOP_Z + 12.65),
        (47.75, -hd, VISE_TOP_Z),
        (-47.75, -hd, VISE_TOP_Z),
    ]
    jaw_back = [
        (-47.75, hd, VISE_TOP_Z),
        (47.75, hd, VISE_TOP_Z),
        (47.75, hd + 26, PLATE_TOP_Z + 12.65),
        (-47.75, hd + 26, PLATE_TOP_Z + 12.65),
    ]
    polys = ''
    for rect in (jaw_front, jaw_back):
        pts = [proj(p, OBLIQUE, S, C) for p in rect]
        pstr = ' '.join(f'{x:.1f},{y:.1f}' for x, y, _ in pts)
        polys += (
            f'<polygon points="{pstr}" fill="#ff8a3d" fill-opacity="0.16" '
            f'stroke="#ff8a3d" stroke-width="1.3" stroke-dasharray="4 3"/>'
        )
    # 10 control points on stock top (5) and bottom (5)
    pts3 = [
        (0, 0, STOCK_TOP_Z),
        (-hw, -hd, STOCK_TOP_Z),
        (hw, -hd, STOCK_TOP_Z),
        (hw, hd, STOCK_TOP_Z),
        (-hw, hd, STOCK_TOP_Z),
        (0, 0, PARALLEL_TOP_Z),
        (-hw, -hd, PARALLEL_TOP_Z),
        (hw, -hd, PARALLEL_TOP_Z),
        (hw, hd, PARALLEL_TOP_Z),
        (-hw, hd, PARALLEL_TOP_Z),
    ]
    dots = ''
    for idx, p in enumerate(pts3):
        sx, sy, _ = proj(p, OBLIQUE, S, C)
        is_sel = idx == 1  # top-front-left selected
        r = '4.4' if is_sel else '2.6'
        fill = '#2ec4c6' if is_sel else '#9ca6b0'
        stroke = '#ffffff' if is_sel else '#1b1e21'
        dots += f'<circle cx="{sx:.1f}" cy="{sy:.1f}" r="{r}" fill="{fill}" stroke="{stroke}" stroke-width="1.1"/>'
    return f'<svg class="stage" viewBox="0 0 {W} {H}">{polys}{dots}</svg>'


def _rail_left() -> str:
    return (
        '<div class="rail-l"><span style="color:#2ec4c6;font-weight:700">CAM</span>'
        '<span class="lbl" style="color:#2ec4c6">Setup</span><span class="lbl">Tools</span>'
        '<span class="lbl">2.5D</span><span class="lbl">Finish</span><span class="lbl">Rough</span>'
        '<span class="lbl">Drill</span><span class="lbl">Sim</span><span class="lbl">Post</span></div>'
    )


def _setup_v1_card() -> str:
    return '''<div class="card-v1">
  <div class="cam-sec-hdr"><span>CAM Setup &amp; Fixtures</span><span class="cam-tag">G54 · Top</span></div>
  <div class="row"><span class="lbl">Machine</span><span class="val">Carvera Air (3-axis)</span></div>
  <div class="row"><span class="lbl">Stock Mode</span><span class="seg"><span class="on">BBox + Margin</span><span>Fixed</span></span></div>
  <div class="row"><span class="lbl">WCS / Setup</span><span class="val">G54 · Setup 1 (Top)</span></div>
  <div class="lbl" style="margin-bottom:3px">10-Point WCS Origin (Top / Bottom)</div>
  <div class="wcs-grid">
    <span class="wcs-pt on">T-FL</span><span class="wcs-pt">T-FR</span><span class="wcs-pt">T-BL</span><span class="wcs-pt">T-BR</span><span class="wcs-pt">T-Ctr</span>
    <span class="wcs-pt">B-FL</span><span class="wcs-pt">B-FR</span><span class="wcs-pt">B-BL</span><span class="wcs-pt">B-BR</span><span class="wcs-pt">B-Ctr</span>
  </div>
  <div class="row"><span class="lbl">Fixtures</span><span class="val">SMW Plate + Mod Vise</span></div>
  <div class="row"><span class="lbl">Flip Setup</span><span class="seg"><span class="on">Off</span><span>Flip X</span><span>Flip Y</span></span></div>
  <div class="acts"><span>Setup Sheet</span><span>Cancel</span><span class="ok">Apply</span></div>
</div>'''


def _setup_sheet_modal() -> str:
    return '''<div class="sheet-modal">
  <div class="cam-sec-hdr"><span>Printable Setup Sheet — Bracket CAM</span><span class="cam-tag">Carvera Air</span></div>
  <div class="sheet-grid">
    <div class="sheet-box">
      <h4>Stock &amp; WCS</h4>
      <div>Stock: 100.0 × 60.0 × 19.0 mm (Hardwood)</div>
      <div>Setup 1: <b>G54</b> · Top Front-Left (0, 0, 77.2 mm)</div>
      <div>Fixtures: SMW 1/4"-20 Plate + Hobby Mod Vise</div>
    </div>
    <div class="sheet-box">
      <h4>Probing &amp; Zeroing Checklist</h4>
      <div>1. Home machine (<code>G28.2</code>), mount SMW + Mod Vise.</div>
      <div>2. Probe Z / Margin scan (<code>M495</code>) at T-FL datum.</div>
      <div>3. Calibrate TLO (<code>M491</code>) before first cut.</div>
    </div>
  </div>
  <table class="sheet-tbl">
    <thead><tr><th>#</th><th>Operation</th><th>Tool</th><th>WCS</th><th>Est. Time</th></tr></thead>
    <tbody>
      <tr><td>1</td><td>2D Face Top</td><td>T1 3.175 mm O-Flute</td><td>G54</td><td>01:42</td></tr>
      <tr><td>2</td><td>2D Contour + Tabs</td><td>T1 3.175 mm O-Flute</td><td>G54</td><td>03:18</td></tr>
    </tbody>
  </table>
  <div class="warn-bar">Safety: Dry-run with spindle off first; verify rapid Z clearance above Mod Vise jaws (27.05 mm).</div>
  <div class="acts"><span>Close</span><span class="ok">Print / Save HTML</span></div>
</div>'''


def build_pages() -> None:
    scene = cam_scene_svg((0, 0, 82), ENDMILL_DIA, rough_paths=False)
    keepout = _keepout_overlay_svg()
    pages = [
        ('cam-mode-06-setup-wcs-v1.html', 'Setup v1 & Fixtures', _setup_v1_card(), ''),
        ('cam-mode-07-setup-sheet.html', 'Setup Sheet', _setup_v1_card(), _setup_sheet_modal()),
    ]
    for fname, title, card_html, modal_html in pages:
        html = f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>{title}</title><style>{SETUP_V1_CSS}\n.canvas{{background:{LIT_BG}}}</style></head>
<body><div class="canvas">
{scene}
{keepout}
{_rail_left()}
{right_rail_live('part', on='')}
<div class="pill">Bracket · CAM · <b>{title}</b></div>
{card_html}
{modal_html}
<div class="setup-note" style="top:462px">{ASSUMED_NOTE}</div>
{right_slider('SAFE Z', 42, 'var(--or)')}
{cube_block(OBLIQUE, 'Persp')}
{TRIAD}
{tabs()}
</div></body></html>'''
        (HERE / fname).write_text(html, encoding='utf-8')
        print(fname)


if __name__ == '__main__':
    build_pages()
