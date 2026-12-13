# Missed inner-screen (752 x 835) mockup frames for built desktop-only feature areas.
# Usage: python missed_inner_v2.py, then render with ../../mockup-kit/render_v2.py --size 752x835 --scale 3
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
DESIGN = os.path.abspath(os.path.join(HERE, '..', '..'))
SPB2_MOCKUPS = os.path.join(DESIGN, 'sketch-part-batch2', 'mockups')
MOCKUP_KIT = os.path.join(DESIGN, 'mockup-kit')
sys.path.insert(0, MOCKUP_KIT)
sys.path.insert(0, SPB2_MOCKUPS)

from desktop_kit import I, OBLIQUE, grid_svg, part_svg, write  # noqa: E402
from spb2_kit import INNER_CSS, inner_pg  # noqa: E402


def irail_left(mode_label, items, active=''):
    btns = []
    for k, label in items:
        cls = 'btn on' if label == active else 'btn'
        svg_path = I.get(k, I['extrude'])
        btns.append(f'<div class="{cls}"><svg viewBox="0 0 24 24">{svg_path}</svg>{label}</div>')
    return (
        f'<div class="rail l"><div class="mdd">{mode_label} <i></i></div>'
        + ''.join(btns)
        + f'<div style="flex:1"></div><div class="btn"><svg viewBox="0 0 24 24">{I["feat"]}</svg>Features</div></div>'
    )


def irail_right(active=''):
    items = [('sel', 'Select'), ('move', 'Move'), ('meas', 'Measure'), ('snap', 'Snap'), ('undo', 'Undo'), ('redo', 'Redo'), ('gear', 'Settings')]
    btns = []
    for k, label in items:
        cls = 'btn on' if label == active else 'btn'
        btns.append(f'<div class="{cls}"><svg viewBox="0 0 24 24">{I[k]}</svg>{label}</div>')
    return '<div class="rail r">' + ''.join(btns) + '</div>'


def itabs(active_tab='Part 1', sketch=False):
    part_cls = 'tab' if sketch else 'tab sel'
    sk_cls = 'tab sel' if sketch else 'tab'
    return (
        f'<div class="tabs"><div class="{part_cls}">Part 1</div>'
        f'<div class="{sk_cls}">Sketch 1</div><div class="tab">+</div>'
        '<div style="flex:1"></div><div class="tab" style="color:var(--dim)">Files · Bracket</div></div>'
    )


def note_box(x, y, idx, txt, mw=240):
    return f'<div class="note" style="left:{x}px;top:{y}px;max-width:{mw}px"><b>{idx}</b>{txt}</div>'


PART_ITEMS = [('extrude', 'Extrude'), ('revolve', 'Revolve'), ('fillet', 'Fillet'), ('hole', 'Hole'), ('boolean', 'Boolean'), ('split', 'Split')]
SKETCH_ITEMS = [('node', 'Node'), ('line', 'Line'), ('rect', 'Rect'), ('circle', 'Circle'), ('dim', 'Dim'), ('modify', 'Modify')]
CAM_ITEMS = [('extrude', 'Setup'), ('modify', 'Tools'), ('hatch', 'Finish'), ('boolean', 'Rough'), ('split', 'Simulate'), ('offset', 'Post')]
MAT_ITEMS = [('shell', 'Library'), ('extrude', 'Assign'), ('trim', 'Clear'), ('offset', '3MF')]


def write_to(rel_dir, name, html_body):
    out_dir = os.path.join(DESIGN, rel_dir, 'mockups')
    write(out_dir, name, inner_pg(html_body))


# 1. CAM Mode inner screen (panel right of x=376 fold, Carvera Air bed/stock left)
cam_svg = (
    '<svg style="position:absolute;inset:0" width="752" height="835">'
    + grid_svg('lit', OBLIQUE, 3.0, (230, 420))
    + '<rect x="118" y="300" width="210" height="140" rx="6" fill="#3a4046" stroke="#8b939b"/>'
    + '<rect x="148" y="328" width="150" height="84" rx="4" fill="#2ec4c622" stroke="#2ec4c6" stroke-width="2"/>'
    + '<circle cx="148" cy="328" r="5" fill="#ff8a3d"/>'
    + '<text x="158" y="322" fill="#ffd166" font-size="11" font-weight="700">G54 Origin</text>'
    + '</svg>'
)
cam_card = (
    '<div class="card" style="left:390px;right:88px;top:64px">'
    '<div style="display:flex;justify-content:space-between"><b>Setup & WCS</b><span style="color:var(--dim)">Carvera Air</span></div>'
    '<div class="tbtn"><span>Profile</span><b>Carvera Air ▾</b></div>'
    '<div class="tbtn"><span>Stock</span><b>100 × 60 × 19 mm</b></div>'
    '<div class="tbtn"><span>WCS</span><b>G54 · Top-Front-Left</b></div>'
    '<div class="tbtn"><span>Fixtures</span><b>SMW Plate + Vise</b></div>'
    '<div class="tbtn"><span>Clearance Z</span><b>+5.00 mm</b></div>'
    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">'
    '<div class="tbtn" style="justify-content:center">✗ Cancel</div>'
    '<div class="tbtn pri" style="justify-content:center">✓ Apply</div></div></div>'
)
write_to(
    'cam-mode',
    'cam-mode-08-inner-screen',
    '<style>' + INNER_CSS + '</style>'
    + cam_svg
    + '<div class="pill">Bracket · <b>CAM</b> · Setup & WCS</div>'
    + irail_left('CAM', CAM_ITEMS, 'Setup')
    + irail_right()
    + cam_card
    + itabs()
    + note_box(92, 560, 1, 'Setup card docks wholly right of x = 376 fold with 44 px targets; bed & G54 stay visible left.'),
)

# 2. Command search inner screen
cmd_card = (
    '<div class="card" style="left:390px;right:88px;top:64px">'
    '<div class="tbtn" style="border-color:var(--tq)"><span>Search commands…</span><b>|</b></div>'
    '<div style="font-size:10px;color:var(--dim);letter-spacing:.6px">RECENT</div>'
    '<div class="mi hov"><span>Extrude</span><span style="margin-left:auto;color:var(--dim)">E</span></div>'
    '<div class="mi"><span>Export .3da</span><span style="margin-left:auto;color:var(--dim)">Ctrl+S</span></div>'
    '<div style="font-size:10px;color:var(--dim);letter-spacing:.6px">COMMANDS</div>'
    '<div class="mi" style="opacity:.5"><span>Boolean</span><span style="margin-left:auto;font-size:10.5px">Needs 2 bodies</span></div>'
    '<div class="mi"><span>Trace image (SVG)</span><span style="margin-left:auto;color:var(--dim)">Alt+4</span></div></div>'
)
write_to(
    'command-search',
    'cmd-03-inner-screen',
    '<style>' + INNER_CSS + '</style>'
    + part_svg('lit', OBLIQUE, 3.2, (220, 420))
    + '<div class="pill">Bracket · <b>Part</b> · Command search</div>'
    + irail_left('Part', PART_ITEMS)
    + irail_right()
    + cmd_card
    + itabs()
    + note_box(92, 580, 1, 'Command palette stays right of x = 376 fold with >= 44 px rows and inline disabled reasons.'),
)

# 3. Settings inner screen
set_card = (
    '<div class="card" style="left:390px;right:88px;top:64px">'
    '<div style="display:flex;justify-content:space-between"><b>SETTINGS</b><span style="color:var(--dim)">Units: mm</span></div>'
    '<div class="tbtn"><span>Projects…</span><b>List</b></div>'
    '<div class="tbtn"><span>Save</span><b style="color:var(--tq)">Now</b></div>'
    '<div class="tbtn"><span>Save As…</span><b style="color:var(--tq)">Overwrite</b></div>'
    '<div class="tbtn"><span>Show grid</span><b style="color:var(--tq)">ON</b></div>'
    '<div class="tbtn"><span>Menu transparency</span><b>20%</b></div>'
    '<div class="tbtn"><span>Navigation…</span><b>Blender</b></div>'
    '<div class="tbtn"><span>Storage & diagnostics…</span><b>14 MB</b></div>'
    '<div class="tbtn"><span>About 3DAnywhere</span><b>v0.1.0</b></div></div>'
)
write_to(
    'settings',
    'set-04-inner-screen',
    '<style>' + INNER_CSS + '</style>'
    + part_svg('lit', OBLIQUE, 3.2, (220, 420))
    + '<div class="pill">Bracket · <b>Part</b> · Settings</div>'
    + irail_left('Part', PART_ITEMS)
    + irail_right('Settings')
    + set_card
    + itabs()
    + note_box(92, 580, 1, 'Settings menu docks beside the right rail wholly right of fold (44 px row targets).'),
)

# 4. Errors & Diagnostics inner screen
err_banner = (
    '<div class="card" style="left:84px;right:388px;top:64px;border-color:var(--or)">'
    '<b style="color:#ffd166">Fillet 1 rebuild failed</b>'
    '<span style="font-size:11px;color:var(--dim)">Last-good solid kept on canvas.</span>'
    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">'
    '<div class="tbtn warn" style="justify-content:center">Edit Fillet 1</div>'
    '<div class="tbtn" style="justify-content:center">Retry</div></div></div>'
)
diag_card = (
    '<div class="card" style="left:390px;right:88px;top:64px">'
    '<div style="display:flex;justify-content:space-between"><b>Diagnostics</b><span style="color:var(--dim)">Local only</span></div>'
    '<div style="height:88px;border-radius:10px;background:#1b1e21;border:1px solid var(--line);display:flex;align-items:center;justify-content:center;color:var(--dim);font-size:11px">Canvas-only screenshot</div>'
    '<div class="tbtn"><span>Copy scrubbed log</span><b>64 KiB</b></div>'
    '<div class="tbtn"><span>Download bundle</span><b>.json</b></div>'
    '<div class="tbtn pri" style="justify-content:center">Close</div></div>'
)
write_to(
    'errors',
    'err-06-inner-screen',
    '<style>' + INNER_CSS + '</style>'
    + part_svg('lit', OBLIQUE, 3.0, (220, 460))
    + '<div class="pill">Bracket · <b>Part</b> · Recovery</div>'
    + irail_left('Part', PART_ITEMS)
    + irail_right()
    + err_banner
    + diag_card
    + itabs()
    + note_box(92, 600, 1, 'Recovery banner fits left of x = 376; Diagnostics modal stays right of fold.'),
)

# 5. Project Images inner screen
pi_svg = (
    '<svg style="position:absolute;inset:0" width="752" height="835">'
    '<rect x="108" y="210" width="236" height="190" rx="8" fill="#ece8df" opacity=".75" stroke="#2ec4c6" stroke-width="2" stroke-dasharray="5 3"/>'
    '<circle cx="152" cy="305" r="7" fill="#ff8a3d"/><circle cx="302" cy="305" r="7" fill="#ff8a3d"/>'
    '<line x1="152" y1="305" x2="302" y2="305" stroke="#ff8a3d" stroke-width="2" stroke-dasharray="4 3"/>'
    '</svg>'
)
pi_card = (
    '<div class="card" style="left:390px;right:88px;top:64px">'
    '<div style="display:flex;justify-content:space-between"><b>Place & Scale image</b><span style="color:var(--dim)">template.png</span></div>'
    '<div class="tbtn"><span>Place on</span><b>XY plane ▾</b></div>'
    '<div class="tbtn"><span>Opacity</span><b>60%</b></div>'
    '<div class="tbtn"><span>Two-point span</span><b>120.00 mm</b></div>'
    '<div class="tbtn"><span>Lock after placing</span><b style="color:var(--tq)">On</b></div>'
    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">'
    '<div class="tbtn" style="justify-content:center">✗ Cancel</div>'
    '<div class="tbtn pri" style="justify-content:center">✓ Apply</div></div></div>'
)
write_to(
    'project-images',
    'pi-06-inner-screen',
    '<style>' + INNER_CSS + '</style>'
    + pi_svg
    + '<div class="pill">Bracket · <b>Part</b> · Place image</div>'
    + irail_left('Part', PART_ITEMS)
    + irail_right()
    + pi_card
    + itabs()
    + note_box(92, 440, 1, 'Reference image + amber 2-pt scale stay clear left while card sits right of fold.'),
)

# 6. Measure inner screen
meas_card = (
    '<div class="card" style="left:84px;right:388px;top:64px">'
    '<div style="display:flex;justify-content:space-between"><b>Measure</b><span style="color:var(--dim)">2 points</span></div>'
    '<div class="tbtn pri"><span>Mode</span><b>2 points</b></div>'
    '<div class="tbtn"><span>Snaps</span><b>Vertex · Edge</b></div>'
    '<div class="tbtn"><span>M1 · Top edge</span><b style="color:#ffd166">48.00 mm</b></div>'
    '<div class="tbtn" style="justify-content:center">Clear saved</div></div>'
)
meas_svg = (
    part_svg('lit', OBLIQUE, 3.2, (535, 420))
    + '<svg style="position:absolute;inset:0;pointer-events:none" width="752" height="835">'
    + '<line x1="450" y1="360" x2="600" y2="360" stroke="#f2c94c" stroke-width="2.5"/>'
    + '<circle cx="450" cy="360" r="6" fill="#f2c94c"/><circle cx="600" cy="360" r="6" fill="#f2c94c"/>'
    + '</svg>'
)
write_to(
    'measure',
    'measure-06-inner-screen',
    '<style>' + INNER_CSS + '</style>'
    + meas_svg
    + '<div class="pill">Bracket · <b>Part</b> · Measure 48.00 mm</div>'
    + irail_left('Part', PART_ITEMS)
    + irail_right('Measure')
    + meas_card
    + itabs()
    + note_box(392, 600, 1, 'Saved list card sits left of x = 376; 3D part + amber M1 readout stay unobstructed right.'),
)

# 7. Sketch Tools inner screen (Modify flyout + Offset)
sk_svg = (
    '<svg style="position:absolute;inset:0" width="752" height="835">'
    '<rect x="118" y="240" width="190" height="130" rx="16" fill="#2ec4c618" stroke="#2ec4c6" stroke-width="2"/>'
    '<rect x="104" y="226" width="218" height="158" rx="22" fill="none" stroke="#2ec4c6" stroke-width="2" stroke-dasharray="6 4"/>'
    '</svg>'
)
sk_card = (
    '<div class="card" style="left:390px;right:88px;top:64px">'
    '<div style="display:flex;justify-content:space-between"><b>Offset</b><span style="color:var(--dim)">Sketch 1</span></div>'
    '<div class="tbtn"><span>Distance</span><b>4.00 mm</b></div>'
    '<div class="tbtn"><span>Side</span><b>Outside</b></div>'
    '<div class="tbtn"><span>Corners</span><b>Round</b></div>'
    '<div class="tbtn"><span>Keep original</span><b>Yes</b></div>'
    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">'
    '<div class="tbtn" style="justify-content:center">✗ Cancel</div>'
    '<div class="tbtn pri" style="justify-content:center">✓ OK</div></div></div>'
)
write_to(
    'sketch-tools',
    'sketch-tools-07-inner-screen',
    '<style>' + INNER_CSS + '</style>'
    + sk_svg
    + '<div class="pill">Bracket · <b>Sketch 1</b> · Offset</div>'
    + irail_left('Sketch', SKETCH_ITEMS, 'Modify')
    + irail_right()
    + sk_card
    + itabs(sketch=True)
    + note_box(92, 430, 1, 'Rounded rectangle + dashed turquoise offset loops stay left while Offset panel sits right of fold.'),
)

# 8. SVG Wider inner screen (Import/Export SVG dialog)
wider_card = (
    '<div class="card" style="left:390px;right:88px;top:64px">'
    '<div style="display:flex;justify-content:space-between"><b>Export SVG</b><span style="color:var(--dim)">bracket.svg</span></div>'
    '<div class="tbtn"><span>What</span><b>Active sketch</b></div>'
    '<div class="tbtn"><span>Units</span><b>mm</b></div>'
    '<div class="tbtn"><span>Curves</span><b>Native</b></div>'
    '<div class="tbtn"><span>Construction</span><b>Dashed</b></div>'
    '<div class="tbtn"><span>Stroke width</span><b>0.25 mm</b></div>'
    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">'
    '<div class="tbtn" style="justify-content:center">✗ Cancel</div>'
    '<div class="tbtn pri" style="justify-content:center">Export .svg</div></div></div>'
)
write_to(
    'svg-wider',
    'svg-wider-04-inner-screen',
    '<style>' + INNER_CSS + '</style>'
    + sk_svg
    + '<div class="pill">Bracket · <b>SVG</b> · Export options</div>'
    + irail_left('Sketch', SKETCH_ITEMS)
    + irail_right()
    + wider_card
    + itabs(sketch=True)
    + note_box(92, 430, 1, 'Wider SVG options card docks right of x = 376 with >= 44 px touch controls.'),
)

# 9. SPB2 Materials & Array inner screen
mat_card = (
    '<div class="card" style="left:84px;right:388px;top:64px">'
    '<div style="display:flex;justify-content:space-between"><b>Materials</b><span style="color:var(--dim)">Alt+8</span></div>'
    '<div class="tbtn pri"><span>PLA Teal</span><b>#2EC4C6</b></div>'
    '<div class="tbtn"><span>Aluminum</span><b>#C4CBD2</b></div>'
    '<div class="tbtn"><span>Brass</span><b>#D4AF37</b></div>'
    '<div class="tbtn"><span>Custom hex…</span><b>Edit</b></div>'
    '<div class="tbtn" style="justify-content:center">Reset material</div></div>'
)
teal_body = (
    part_svg('lit', OBLIQUE, 3.2, (535, 420))
    .replace('#b5bbc0', '#3bd7d9')
    .replace('#94999d', '#2ec4c6')
    .replace('#7d8184', '#1d8f91')
)
write_to(
    'sketch-part-batch2',
    'spb2-inner-02-materials-and-array',
    '<style>' + INNER_CSS + '</style>'
    + teal_body
    + '<div class="pill">Bracket · <b>Materials</b> · PLA Teal</div>'
    + irail_left('Mat.', MAT_ITEMS, 'Library')
    + irail_right()
    + mat_card
    + itabs()
    + note_box(392, 600, 1, 'Materials swatch list stays left of fold while colored 3D body renders cleanly on right half.'),
)
print('Generated 9 inner-screen HTML frames.')
