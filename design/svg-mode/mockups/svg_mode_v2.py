# SVG Mode (Alt+4) mockups: 4 desktop (1280 x 720) + 1 inner-screen (752 x 835) frames.
# Usage: python svg_mode_v2.py, then python ../../mockup-kit/render_v2.py --size 1280x720 --scale 1 svg-mode-01*.html ...
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
MOCKUP_KIT = os.path.abspath(os.path.join(HERE, '..', '..', 'mockup-kit'))
SPB2_MOCKUPS = os.path.abspath(os.path.join(HERE, '..', '..', 'sketch-part-batch2', 'mockups'))
sys.path.insert(0, MOCKUP_KIT)
sys.path.insert(0, SPB2_MOCKUPS)

from desktop_kit import H, I, SLIDERS, TOP, W, cube_block, pill, right_rail_live, tabs, write  # noqa: E402
from sketch_tools_kit import EXTRA_CSS, GRID, OX, OY, PPM, X, Y, note, page2, rail_svg, row, seg, srow  # noqa: E402
from spb2_kit import INNER_CSS, inner_pg  # noqa: E402

TQ, OR, RD, VI, YE, DIM = '#2ec4c6', '#ff8a3d', '#e5534b', '#a371f7', '#e3b341', '#8b939b'

EXTRA_SVG_MODE_CSS = '''
.svg-panel{position:absolute;background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:12px 14px;box-shadow:0 8px 24px #0009;color:var(--txt);font-size:12px}
.svg-panel .ph{font-size:12.5px;font-weight:700;margin-bottom:6px;display:flex;justify-content:space-between;align-items:center}
.svg-panel .ph span{color:var(--dim);font-weight:500;font-size:11px}
.tp{padding:10px 14px 12px}
.tp .row{margin:4px 0}
.tp .two{display:grid;grid-template-columns:1fr 1fr;gap:0 18px}
.tp .two .field{min-width:0;padding:5px 9px}
.tp .sec{font-size:10px;letter-spacing:.6px;text-transform:uppercase;color:var(--dim);font-weight:700;margin:8px 0 0}
.chips{display:flex;background:var(--bg);border-radius:8px;padding:2px;margin:4px 0}
.chips div{flex:1;text-align:center;padding:5px 0;font-size:11px;border-radius:6px;color:var(--dim);white-space:nowrap}
.chips .sel{background:var(--panel2);color:var(--txt);box-shadow:inset 0 -2px 0 var(--tq)}
.g2{display:grid;grid-template-columns:1fr 1fr;gap:7px 22px;margin:8px 0 6px}
.cell .ct{display:flex;justify-content:space-between;font-size:12px;color:var(--dim);margin-bottom:6px}
.cell .ct b{color:var(--txt);font-weight:600;font-size:12.5px}
.cell .tr{position:relative;height:4px;border-radius:2px;background:var(--line);margin:0 7px}
.cell .tr i{position:absolute;left:0;top:0;height:4px;border-radius:2px;background:var(--tq)}
.cell .tr u{position:absolute;top:-5px;width:14px;height:14px;border-radius:7px;background:#e9ecef;margin-left:-7px}
.tgl{display:flex;gap:18px;margin:8px 0 2px;font-size:12px;color:var(--txt)}
.chk{display:inline-flex;align-items:center;gap:7px}
.chk i{width:15px;height:15px;border-radius:4px;border:1px solid var(--line);background:var(--bg);font-style:normal;font-size:11px;color:#0d1f20;display:inline-flex;align-items:center;justify-content:center}
.chk.on i{background:var(--tq);border-color:var(--tq);font-weight:800}
'''


def svg_shell(txt, *parts, on='', right='Select'):
    return page2(
        GRID,
        *parts,
        pill(txt),
        rail_svg(on=on),
        right_rail_live('sketch', on=right),
        SLIDERS,
        cube_block(TOP, 'Ortho'),
        tabs(active='Sketch 1', extra=('Sketch 1',)),
    ).replace('</style>', EXTRA_SVG_MODE_CSS + '</style>', 1)


def chipc(c):
    return f'<span style="display:inline-block;width:10px;height:10px;border-radius:3px;background:{c};margin-right:6px"></span>'


def lrow(name, c, intent, extra):
    return (
        f'<div class="row"><span style="color:var(--txt)">{chipc(c)}{name}</span>'
        f'<span style="display:flex;gap:10px;align-items:center"><span style="color:var(--dim)">{extra}</span>'
        f'<span class="field">{intent} ▾</span></span></div>'
    )


def plate(sx=0, sy=0, hatch=False, order=False, travel=False):
    x0, y0 = X(sx), Y(sy + 36)
    s = [
        f'<svg style="position:absolute;inset:0" width="{W}" height="{H}" fill="none" stroke-width="2">',
        f'<rect x="{x0}" y="{y0}" width="{60*PPM}" height="{36*PPM}" rx="10" stroke="{RD}"/>',
        f'<circle cx="{X(sx+10)}" cy="{Y(sy+26)}" r="14" stroke="{RD}"/>',
        f'<rect x="{X(sx+40)}" y="{Y(sy+12)}" width="{14*PPM}" height="{6*PPM}" rx="12" stroke="{RD}"/>',
        f'<path d="M{X(sx+20)} {Y(sy+16)} l20 -36 l20 36 z" stroke="{OR}"/>',
        f'<path d="M{X(sx+30)} {Y(sy+36)}V{Y(sy)}" stroke="{YE}" stroke-dasharray="7 5"/>',
        f'<path d="M{X(sx+36)} {Y(sy+28)} c10 -14 18 8 28 -4 s14 6 22 -2" stroke="{VI}"/>',
    ]
    if hatch:
        for i in range(-6, 14):
            xa = X(sx + 20) + i * 6
            s.append(f'<path d="M{xa} {Y(sy+16)} l30 -30" stroke="{OR}" stroke-width="1" opacity=".6" clip-path="url(#tri)"/>')
        s.insert(1, f'<defs><clipPath id="tri"><path d="M{X(sx+20)} {Y(sy+16)} l20 -36 l20 36 z"/></clipPath></defs>')
    if travel:
        s.append(
            f'<path d="M{X(sx-12)} {Y(sy-8)}L{X(sx+10)} {Y(sy+22.5)}M{X(sx+13.5)} {Y(sy+26)}L{X(sx+40)} {Y(sy+9)}M{X(sx+54)} {Y(sy+9)}L{X(sx+2.5)} {Y(sy+36)}" '
            'stroke="#8b939b" stroke-width="1.2" stroke-dasharray="3 4"/>'
        )
    if order:
        for n, (mx, my) in enumerate([(10, 26), (47, 9), (30, 40)], 1):
            s.append(
                f'<circle cx="{X(sx+mx)}" cy="{Y(sy+my)}" r="9" fill="#111" stroke="{TQ}" stroke-width="1.5"/>'
                f'<text x="{X(sx+mx)}" y="{Y(sy+my)+4}" fill="{TQ}" font-size="11" font-weight="700" text-anchor="middle" font-family="Inter,sans-serif">{n}</text>'
            )
    return ''.join(s) + '</svg>'


# 01 Overview: SVG Mode (Alt+4), left rail, Features > Layers open
lay = (
    '<div class="svg-panel" style="left:92px;top:64px;width:308px">'
    '<div class="ph">Layers<span>Sketch 1 · 4 layers</span></div>'
    + lrow('Cut', RD, 'Cut', '3 loops')
    + lrow('Engrave', OR, 'Engrave', '1 loop')
    + lrow('Score', YE, 'Score', '1 line')
    + lrow('Draw', VI, 'Draw', '1 path')
    + '<div class="row" style="color:var(--tq)">＋ New layer</div>'
    + '<div class="row">Selection → layer<div class="field act">Engrave ▾</div></div></div>'
)
f1 = svg_shell(
    'Untitled · Sketch 1 · <b>SVG</b> · Alt+4 · layers, artwork, trace &amp; machine outputs',
    plate(sx=38),
    lay,
    note(830, 74, 1, 'SVG Mode (Alt+4) holds Sketch Layers, Offset, Hatch fill, Stroke to outline, Combine regions, Trace image, SVG to extrude and Export for machine, decluttering Sketch Mode.', 320),
    note(830, 198, 2, 'Shared SketchNode model (zero schema bump): geometry drawn in Sketch or imported via SVG appears on its colour-coded layer here.', 320),
    on='Layers',
)
write(HERE, 'svg-mode-01-overview', f1)

# 02 Artwork tools: Hatch fill active inside SVG Mode
hat = (
    '<div class="panel" style="left:870px;top:66px;width:300px"><div class="ph">Hatch fill<span>1 region · Engrave</span></div>'
    + row('Spacing', '1.50', True, 'mm')
    + row('Angle', '45', False, '°')
    + srow('Cross-hatch', ['Off', 'On'], 'Off')
    + srow('Outline', ['Keep', 'Remove'], 'Keep')
    + srow('Put on', ['Same layer', 'New layer'], 'Same layer')
    + '<div class="dbtns"><div class="no">✗ Cancel</div><div class="ok">✓ OK</div></div></div>'
)
f2 = svg_shell(
    'Untitled · Sketch 1 · <b>Hatch fill</b> · click a closed region · Enter applies',
    plate(hatch=True),
    hat,
    note(420, 490, 1, 'All SVG artwork tools live directly on the SVG Mode left rail: Offset, Hatch fill, Stroke to outline and Combine regions.', 320),
    on='Hatch',
)
write(HERE, 'svg-mode-02-artwork-tools', f2)

# 03 Machine & SVG to extrude: Export for machine + Simulate + Extrude handoff
mach = (
    '<div class="panel" style="left:92px;top:64px;width:468px"><div class="ph">Export for machine<span>Sketch 1 · 4 layers · 6 paths</span></div>'
    + srow('Machine', ['Laser', 'Pen plotter', 'Drag knife', 'CNC router'], 'Laser')
    + srow('Format', ['G-code', 'DXF'], 'G-code')
    + srow('Controller', ['GRBL', 'Smoothie', 'Marlin', 'LinuxCNC'], 'GRBL')
    + lrow('Cut', RD, '80 % · 600 · 2', '').replace(' ▾', '')
    + lrow('Engrave', OR, '30 % · 3000 · 1', '').replace(' ▾', '')
    + lrow('Score', YE, '15 % · 2400 · 1', '').replace(' ▾', '')
    + srow('Power mode', ['M4 dynamic', 'M3 constant'], 'M4 dynamic')
    + row('Kerf', '0.10 mm', True)
    + row('File', 'bracket.gcode')
    + '<div class="dbtns"><div class="no">✗ Cancel</div><div class="ok">✓ Export</div></div></div>'
)
f3 = svg_shell(
    'Untitled · Sketch 1 · <b>Export for machine</b> · Enter exports · Esc cancels',
    plate(sx=48, order=True, travel=True),
    mach,
    note(870, 72, 1, 'Machine exports Laser, Pen plotter, Drag knife and CNC router (Carvera Air + 2.5D Simulate). Extrude on the rail hands closed loops straight into Part Extrude.', 310),
    on='Machine',
)
write(HERE, 'svg-mode-03-machine-extrude', f3)

# 04 Trace image in SVG Mode
def cell(label, pct, text, dim=False):
    return (
        f'<div class="cell{" dim" if dim else ""}"><div class="ct">{label}<b>{text}</b></div>'
        f'<div class="tr"><i style="width:{pct}%"></i><u style="left:{pct}%"></u></div></div>'
    )


def chips(items, sel):
    return '<div class="chips">' + ''.join(f'<div class="{"sel" if i == sel else ""}">{i}</div>' for i in items) + '</div>'


def check(label, on):
    return f'<span class="chk{" on" if on else ""}"><i>{"✓" if on else ""}</i>{label}</span>'


trace_panel = (
    '<div class="panel tp" style="left:690px;top:62px;width:470px"><div class="ph">Trace image<span>1 boundary · 5 shapes · 38 nodes</span></div>'
    '<div class="two"><div class="row">Image<div class="field">logo.png ▾</div></div><div class="row">Put on<div class="field">Engrave ▾</div></div></div>'
    '<div class="two"><div class="row">Boundary<div class="seg"><div class="sel">Draw</div><div>Pick</div></div></div><div class="row">Exclude areas<div class="field">0 areas</div></div></div>'
    '<div class="sec">Preset</div>'
    + chips(['Logo', 'Line art', 'Part photo', 'Drawing', 'Custom'], 'Logo')
    + srow('Mode', ['Outline', 'Centerline', 'Edge'], 'Outline')
    + '<div class="g2">'
    + cell('Threshold', 55, '55 %')
    + cell('Blur', 0, '0 px', dim=True)
    + cell('Ignore specks', 12, '6 px')
    + cell('Smoothing', 70, '70 %')
    + cell('Corner angle', 60, '60°')
    + cell('Simplify', 25, '0.05 mm')
    + '</div>'
    + srow('Fit to', ['Free curves', 'Lines + arcs'], 'Free curves')
    + '<div class="tgl">'
    + check('Invert', False)
    + check('Auto straighten', False)
    + check('Skip text', False)
    + '</div>'
    + '<div class="dbtns"><div class="no">✗ Cancel</div><div class="ok">✓ Trace</div></div></div>'
)
trace_canvas = (
    '<svg style="position:absolute;left:135px;top:82px" width="520" height="430" viewBox="0 0 520 430">'
    '<rect width="520" height="430" rx="2" fill="#ece8df" opacity=".9" stroke="#8b939b"/>'
    '<circle cx="260" cy="190" r="110" fill="none" stroke="#23272b" stroke-width="24"/>'
    '<path d="M170 262L238 150L272 204L304 166L352 262Z" fill="#23272b"/>'
    '<circle cx="318" cy="122" r="17" fill="#23272b"/>'
    '<rect x="96" y="44" width="328" height="352" fill="#2ec4c60d" stroke="#2ec4c6" stroke-width="1.8" stroke-dasharray="7 5"/>'
    '<circle cx="260" cy="190" r="122" fill="none" stroke="#2ec4c6" stroke-width="2.2"/>'
    '<circle cx="260" cy="190" r="98" fill="none" stroke="#2ec4c6" stroke-width="2.2"/>'
    '<path d="M170 262L238 150L272 204L304 166L352 262Z" fill="#2ec4c62e" stroke="#2ec4c6" stroke-width="2.2"/>'
    '<circle cx="318" cy="122" r="17" fill="#2ec4c62e" stroke="#2ec4c6" stroke-width="2.2"/>'
    '</svg>'
)
f4 = svg_shell(
    'Untitled · Sketch 1 · <b>Trace image</b> · Logo · Enter traces',
    trace_canvas,
    trace_panel,
    note(220, 548, 1, 'Trace runs in a @3da/compute worker inside SVG Mode (Alt+4): pure-TS marching squares, centerline & Sobel edge with live preview and single-step undo.', 350),
    on='Trace',
)
write(HERE, 'svg-mode-04-trace', f4)

# 05 Inner screen (752 x 835): crease-safe SVG Mode layout
inner_left = (
    '<div class="rail l">'
    '<div class="mdd">SVG ▾</div>'
    + ''.join(
        f'<div class="btn{" on" if l == "Trace" else ""}"><svg viewBox="0 0 24 24">{I[k]}</svg>{l}</div>'
        for k, l in [
            ('layers', 'Layers'),
            ('offset', 'Offset'),
            ('hatch', 'Hatch'),
            ('strokeOutline', 'Outline'),
            ('combine', 'Combine'),
            ('trace', 'Trace'),
            ('extrude', 'Extrude'),
            ('machine', 'Machine'),
        ]
    )
    + '<div style="flex:1"></div>'
    + f'<div class="btn"><svg viewBox="0 0 24 24">{I["feat"]}</svg>Features</div>'
    + '</div>'
)
inner_right = (
    '<div class="rail r">'
    + ''.join(
        f'<div class="btn"><svg viewBox="0 0 24 24">{I[k]}</svg>{l}</div>'
        for k, l in [('sel', 'Select'), ('move', 'Move'), ('meas', 'Measure'), ('snap', 'Snap'), ('undo', 'Undo'), ('redo', 'Redo'), ('gear', 'Settings')]
    )
    + '</div>'
)
inner_panel = (
    '<div class="card" style="left:390px;right:88px;top:64px;gap:8px">'
    '<div style="display:flex;justify-content:space-between;align-items:center"><b>Trace image</b><span style="color:var(--dim);font-size:11px">Logo · 38 nodes</span></div>'
    '<div class="tbtn"><span>Image</span><b>logo.png ▾</b></div>'
    '<div class="tbtn"><span>Put on</span><b>Engrave ▾</b></div>'
    '<div class="tbtn"><span>Boundary</span><b>Draw · Closed</b></div>'
    '<div class="tbtn"><span>Preset</span><b>Logo ▾</b></div>'
    '<div class="tbtn"><span>Mode</span><b>Outline</b></div>'
    '<div class="tbtn"><span>Threshold</span><b>55 %</b></div>'
    '<div class="tbtn"><span>Fit to</span><b>Free curves</b></div>'
    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:4px">'
    '<div class="tbtn" style="justify-content:center">✗ Cancel</div>'
    '<div class="tbtn pri" style="justify-content:center">✓ Trace</div>'
    '</div></div>'
)
inner_canvas = (
    '<svg style="position:absolute;inset:0" width="752" height="835">'
    '<rect x="100" y="180" width="240" height="220" rx="6" fill="#ece8df" opacity=".88" stroke="#8b939b"/>'
    '<circle cx="220" cy="290" r="66" fill="none" stroke="#23272b" stroke-width="14"/>'
    '<rect x="122" y="200" width="196" height="180" fill="#2ec4c612" stroke="#2ec4c6" stroke-width="2" stroke-dasharray="6 4"/>'
    '<circle cx="220" cy="290" r="73" fill="none" stroke="#2ec4c6" stroke-width="2"/>'
    '<circle cx="220" cy="290" r="59" fill="none" stroke="#2ec4c6" stroke-width="2"/>'
    '</svg>'
)
inner_tabs = (
    '<div class="tabs"><div class="tab">Part 1</div>'
    '<div class="tab sel"><span style="width:7px;height:7px;border-radius:4px;background:#2ec4c6;display:inline-block"></span>Sketch 1</div>'
    '<div style="flex:1"></div><div class="tab" style="color:var(--dim)">Files</div></div>'
)
f5 = inner_pg(
    inner_canvas
    + '<div class="pill">Sketch 1 · <b>SVG</b> · Trace image</div>'
    + inner_left
    + inner_right
    + inner_panel
    + inner_tabs
    + note(96, 610, 1, 'Crease-safe inner screen: panel stays entirely right of the x = 376 fold with 44 px touch targets; sketch image stays visible on the left half.', 260)
)
write(HERE, 'svg-mode-05-inner-screen', f5)
