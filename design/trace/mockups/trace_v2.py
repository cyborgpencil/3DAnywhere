# Image Trace tool (desktop 1280 x 720, SVG Mode Alt+4): trace an image placed in the project's Images folder, inside a boundary.
# Frames: trace-1 boundary, trace-2 Logo preset, trace-3 Line art (centerline), trace-4 Part photo (edge), trace-5 Drawing (lines, arcs, exclude area).
# Project images (Images folder, scale, opacity, lock) are drawn in design/project-images; here the image is already in the project.
# Usage: python trace_v2.py, then python ../../mockup-kit/render_v2.py --size 1280x720 --scale 1 trace-*.html
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'mockup-kit'))
from sketch_tools_kit import *  # noqa: F401,F403
from sketch_tools_kit import page2, rail_sketch, flyout, note, row, srow, seg, I  # noqa: F401

TQ, OR, RD, VI, YE, DIM = '#2ec4c6', '#ff8a3d', '#e5534b', '#a371f7', '#e3b341', '#8b939b'
I.update(trace='<rect x="3.5" y="3.5" width="17" height="17" rx="2" stroke-dasharray="3 2.5"/><path d="M7 16c2-7 4-7 5-3s3 3 5-4"/>',
         hatch='<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 12l8-8M4 20l16-16M12 20l8-8"/>',
         outline='<path d="M4 18c4-10 12-10 16 0" stroke-width="5" opacity=".35"/><path d="M4 18c4-10 12-10 16 0"/>',
         combine='<circle cx="9" cy="12" r="6"/><circle cx="15" cy="12" r="6"/>')

CSS_T = '''
.tp{padding:10px 14px 12px}
.tp .row{margin:4px 0}
.tp .two{display:grid;grid-template-columns:1fr 1fr;gap:0 18px}
.seg div{white-space:nowrap}
.tp .two .field{min-width:0;padding:5px 9px}
.tp .sec{font-size:10px;letter-spacing:.6px;text-transform:uppercase;color:var(--dim);font-weight:700;margin:8px 0 0}
.tp .dim{opacity:.38}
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
.tp .ok.offb{background:var(--panel2);color:#6b737a}
'''


def cell(label, pct, text, dim=False):
    return (f'<div class="cell{" dim" if dim else ""}"><div class="ct">{label}<b>{text}</b></div>'
            f'<div class="tr"><i style="width:{pct}%"></i><u style="left:{pct}%"></u></div></div>')


def chips(items, sel):
    return '<div class="chips">' + ''.join(f'<div class="{"sel" if i == sel else ""}">{i}</div>' for i in items) + '</div>'


def check(label, on):
    return f'<span class="chk{" on" if on else ""}"><i>{"✓" if on else ""}</i>{label}</span>'


PRESETS = ['Logo', 'Line art', 'Part photo', 'Drawing', 'Custom']


def tpanel(sub, preset, mode, thr, blur, specks, smooth, corner, simp, fit, invert, straight, skiptext, put, boundary, excl, ready=True, image='logo.png'):
    d = '' if ready else ' dim'
    f = lambda t, a=False: f'<div class="field{" act" if a else ""}">{t}</div>'
    return (f'<div class="panel tp" style="left:690px;top:62px;width:470px;z-index:6"><div class="ph">Trace image<span>{sub}</span></div>'
            f'<div class="two"><div class="row">Image{f(image + " ▾")}</div><div class="row">Put on{f(put + " ▾")}</div></div>'
            f'<div class="two"><div class="row">{boundary}{seg(["Draw", "Pick"], "Draw")}</div><div class="row">Exclude areas{f(excl)}</div></div>'
            f'<div class="{d.strip()}"><div class="sec">Preset</div>{chips(PRESETS, preset)}'
            f'{srow("Mode", ["Outline", "Centerline", "Edge"], mode)}'
            f'<div class="g2">{cell("Threshold", thr, f"{thr} %")}{cell("Blur", blur[0], blur[1], dim=mode != "Edge")}'
            f'{cell("Ignore specks", specks[0], specks[1])}{cell("Smoothing", smooth, f"{smooth} %")}'
            f'{cell("Corner angle", corner[0], corner[1])}{cell("Simplify", simp[0], simp[1])}</div>'
            f'{srow("Fit to", ["Free curves", "Lines + arcs"], fit)}'
            f'<div class="tgl">{check("Invert", invert)}{check("Auto straighten", straight)}{check("Skip text", skiptext)}</div></div>'
            f'<div class="dbtns"><div class="no">✗ Cancel</div><div class="ok{"" if ready else " offb"}">✓ Trace</div></div></div>')


# ---------- the example images (generic, drawn here; the real thing would be a PNG, JPG or WebP in the project) ----------
IX, IY = 135, 82   # image top-left on the canvas
IW, IH = 520, 430


def img(inner, w=IW, h=IH, bg='#ece8df', opacity=.9, defs=''):
    return (f'<svg style="position:absolute;left:{IX}px;top:{IY}px" width="{w}" height="{h}" viewBox="0 0 {w} {h}"><defs>{defs}'
            f'<clipPath id="ic"><rect width="{w}" height="{h}" rx="2"/></clipPath></defs><g clip-path="url(#ic)" opacity="{opacity}"><rect width="{w}" height="{h}" fill="{bg}"/>{inner}</g>'
            f'<rect x="-1" y="-1" width="{w+2}" height="{h+2}" rx="3" fill="none" stroke="{DIM}" stroke-width="1" stroke-dasharray="1 0"/></svg>')


def over(inner, w=IW, h=IH):
    """Turquoise geometry drawn on top of the image, same coordinates."""
    return f'<svg style="position:absolute;left:{IX}px;top:{IY}px" width="{w}" height="{h}" viewBox="0 0 {w} {h}" fill="none" stroke-linejoin="round" stroke-linecap="round">{inner}</svg>'


def node(x, y, c=TQ):
    return f'<rect x="{x-3}" y="{y-3}" width="6" height="6" fill="#111" stroke="{c}" stroke-width="1.3"/>'


def badge(x, y, t):
    return (f'<rect x="{x-8}" y="{y-8}" width="16" height="16" rx="4" fill="#111" stroke="{TQ}" stroke-width="1.2"/>'
            f'<text x="{x}" y="{y+4}" fill="{TQ}" font-size="10" font-weight="700" text-anchor="middle" font-family="Inter,sans-serif">{t}</text>')


# logo: ring, mountain, sun, wordmark; stray scan edge and a stain outside the boundary, specks inside it
RING = 'M230 80a115 115 0 1 0 0.01 0z'
LOGO_INK = '#23272b'
LOGO_SHAPES = (f'<circle cx="260" cy="190" r="110" fill="none" stroke="{LOGO_INK}" stroke-width="26"/>'
               f'<path d="M170 262L238 150L272 204L304 166L352 262Z" fill="{LOGO_INK}"/><circle cx="318" cy="122" r="17" fill="{LOGO_INK}"/>'
               f'<text x="260" y="372" text-anchor="middle" font-family="Inter,Arial,sans-serif" font-weight="800" font-size="40" letter-spacing="5" fill="{LOGO_INK}">NORTHPEAK</text>')
SPECKS = [(150, 330), (372, 340), (196, 116), (330, 304), (130, 216), (392, 236)]
LOGO_IMG = img(f'<rect x="0" y="0" width="14" height="{IH}" fill="#b9b4a8"/><circle cx="458" cy="70" r="34" fill="none" stroke="#c9a96e" stroke-width="9" opacity=".7"/>'
               + LOGO_SHAPES + ''.join(f'<circle cx="{x}" cy="{y}" r="2.6" fill="{LOGO_INK}"/>' for x, y in SPECKS))
LOGO_BOUND = 'M96 44H424V396H96Z'


def logo_trace(show_nodes=True):
    t = (f'<circle cx="260" cy="190" r="123" stroke="{TQ}" stroke-width="2.2"/><circle cx="260" cy="190" r="97" stroke="{TQ}" stroke-width="2.2"/>'
         f'<path d="M170 262L238 150L272 204L304 166L352 262Z" stroke="{TQ}" stroke-width="2.2" fill="{TQ}" fill-opacity=".18"/>'
         f'<circle cx="318" cy="122" r="17" stroke="{TQ}" stroke-width="2.2" fill="{TQ}" fill-opacity=".18"/>'
         f'<text x="260" y="372" text-anchor="middle" font-family="Inter,Arial,sans-serif" font-weight="800" font-size="40" letter-spacing="5" fill="{TQ}" fill-opacity=".18" stroke="{TQ}" stroke-width="1.4">NORTHPEAK</text>')
    if show_nodes:
        t += ''.join(node(x, y) for x, y in [(170, 262), (238, 150), (272, 204), (304, 166), (352, 262)])
    return t


def skipped(pts):
    return ''.join(f'<circle cx="{x}" cy="{y}" r="7" stroke="{DIM}" stroke-width="1.2" stroke-dasharray="2 2"/>' for x, y in pts)


BOUND_STYLE = f'stroke="{TQ}" stroke-width="1.8" stroke-dasharray="7 5" fill="{TQ}" fill-opacity=".05"'
TIPSHELL = lambda txt, *p, on='Modify': page2(GRID, *p, pill(txt), rail_sketch(on, shapes=False), right_rail('sketch', on='Select'), SLIDERS,
                                              cube_block(TOP, 'Ortho'), tabs(active='Sketch 1', extra=('Sketch 1',))).replace('</style>', CSS_T + '</style>', 1)
MODIFY = [('offset', 'Offset', ''), ('hatch', 'Hatch fill', ''), ('outline', 'Stroke to outline', ''), ('combine', 'Combine regions', ''), ('trace', 'Trace image', '')]
FLY_TOP = 470


def fly(top, items, active):
    """Modify flyout as built (no shortcut chips: none of these tools has one)."""
    rows = ''.join(f'<div class="fo2{" on" if n == active else ""}"><svg viewBox="0 0 24 24">{I[k]}</svg><span>{n}</span></div>' for k, n, _ in items)
    return f'<div class="cmenu flym" style="left:82px;top:{top}px;min-width:150px">{rows}</div>'


def cursor_at(x, y):
    return CURSOR.format(x, y)


# 1 boundary: Trace tool picked, boundary being drawn on the image
poly = 'M96 44H424L424 250'
f1 = TIPSHELL('Untitled · Sketch 1 · <b>Trace image</b> · draw a boundary or click a closed shape · Enter finishes it', LOGO_IMG,
              over(f'<path d="{poly}" stroke="{TQ}" stroke-width="1.8" stroke-dasharray="7 5"/><path d="M424 250L{424-96} {250+80}" stroke="{TQ}" stroke-width="1" stroke-dasharray="2 4" opacity=".7"/>'
                   + ''.join(node(x, y) for x, y in [(96, 44), (424, 44), (424, 250)]) + node(96, 44, '#ff8a3d')),
              cursor_at(IX + 330, IY + 330),
              fly(FLY_TOP, MODIFY, 'Trace image'),
              tpanel('boundary: 3 points so far', 'Logo', 'Outline', 55, (0, '0 px'), (12, '6 px'), 70, (60, '60°'), (25, '0.05 mm'), 'Free curves', False, False, False, 'Engrave',
                     'Boundary', '0 areas', ready=False),
              note(300, 548, 1, 'Trace sits in Modify. It uses an image from the project\'s Images folder (the one you last placed is picked; change it in the Image row). Draw the boundary with the sketch tools, or click an existing closed shape. Only pixels inside it are read.', 320),
              note(640, 548, 2, 'The first node turns orange when the shape can close. Parameters wake up once a boundary is closed (frame 2). The Trace button stays off until then.', 280))
write(HERE, 'trace-1-boundary-v1', f1)

# 2 Logo preset with the closed boundary and a live preview
f2 = TIPSHELL('Untitled · Sketch 1 · <b>Trace image</b> · Logo · Enter traces', LOGO_IMG,
              over(f'<path d="{LOGO_BOUND}" {BOUND_STYLE}/>' + logo_trace() + skipped(SPECKS)),
              tpanel('1 boundary · 5 shapes · 38 nodes · 6 specks skipped', 'Logo', 'Outline', 55, (0, '0 px'), (12, '6 px'), 70, (60, '60°'), (25, '0.05 mm'), 'Free curves', False, False, False, 'Engrave',
                     'Boundary', '0 areas'),
              note(260, 548, 1, 'Preset Logo fills the sliders: Outline of dark areas, smooth curves, small specks ignored (grey dashed rings). The scan edge and stain outside the boundary are never read.', 320),
              note(610, 548, 2, 'Turquoise is the live preview: closed loops with nodes at the sharp corners. Enter adds them to the Engrave layer as normal sketch lines and curves. Change any slider and the Preset reads Custom.', 320))
write(HERE, 'trace-2-logo-preset-v1', f2)

# 3 Line art: Centerline
VINE = [
    'M250 395C240 320 290 280 262 215C238 160 274 128 310 96',
    'M257 330C300 322 336 296 352 258C312 264 276 290 257 330',
    'M262 240C222 236 190 214 178 176C214 180 246 200 262 240',
    'M310 96C282 52 336 36 330 84C326 118 292 104 310 96',
    'M120 350c-4-44 56-48 56-6s-38 46-56 12',
]
INK2 = '#2b2f33'
LINE_IMG = img(''.join(f'<path d="{d}" fill="none" stroke="{INK2}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>' for d in VINE)
               + f'<path d="M370 330l40-40" stroke="{INK2}" stroke-width="6" stroke-linecap="round"/>' + '<rect x="0" y="0" width="14" height="430" fill="#b9b4a8"/>')
LINE_B = 'M96 50H430V410H96Z'
f3 = TIPSHELL('Untitled · Sketch 1 · <b>Trace image</b> · Line art · Enter traces', LINE_IMG,
              over(f'<path d="{LINE_B}" {BOUND_STYLE}/>' + ''.join(f'<path d="{d}" stroke="{TQ}" stroke-width="1.8"/>' for d in VINE)
                   + ''.join(node(x, y) for x, y in [(250, 395), (310, 96), (352, 258), (257, 330), (178, 176), (262, 240), (330, 84), (120, 350), (176, 344)])
                   + f'<path d="M370 330l40-40" stroke="{TQ}" stroke-width="1.8" opacity="0"/>'),
              tpanel('1 boundary · 5 paths · 41 nodes · open lines', 'Line art', 'Centerline', 50, (0, '0 px'), (8, '4 px'), 60, (90, '90°'), (25, '0.05 mm'), 'Free curves', False, False, False, 'Draw',
                     'Boundary', '0 areas', image='line-art.png'),
              note(260, 548, 1, 'Centerline makes one open line along the middle of each stroke instead of a closed outline around it, so a pen plotter, laser engraver or drag knife follows the stroke once.', 320),
              note(610, 548, 2, 'The short stroke at the lower right sits outside the boundary and is left out. Output goes to the Draw layer. Where strokes cross, the lines are joined at the crossing.', 320))
write(HERE, 'trace-3-line-art-v1', f3)

# 4 Part photo: edge mode, boundary cuts out the bench and the ruler
PH_DEFS = ('<linearGradient id="bench" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7d6650"/><stop offset="1" stop-color="#5a4838"/></linearGradient>'
           '<linearGradient id="metal" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#c9cdd1"/><stop offset=".5" stop-color="#9aa0a6"/><stop offset="1" stop-color="#bfc4c8"/></linearGradient>'
           '<filter id="blur6"><feGaussianBlur stdDeviation="7"/></filter>'
           '<filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="4"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 .22 0"/></filter>')
PART = 'M130 110H370a24 24 0 0 1 24 24V250a24 24 0 0 1-24 24H130a24 24 0 0 1-24-24V134a24 24 0 0 1 24-24Z'
HOLES = [(150, 150, 14), (350, 150, 14), (350, 236, 14)]
SLOT = 'M200 224H290a12 12 0 0 1 0 24H200a12 12 0 0 1 0-24Z'
PHOTO = img(
    '<rect width="520" height="430" fill="url(#bench)"/><rect width="520" height="430" filter="url(#grain)"/>'
    f'<path d="{PART}" transform="translate(12 16)" fill="#000" opacity=".55" filter="url(#blur6)"/>'
    f'<path d="{PART}" fill="url(#metal)" stroke="#6f757b" stroke-width="2"/><path d="{PART}" fill="none" stroke="#e6e9ec" stroke-width="2" transform="translate(-1 -1)" opacity=".6"/>'
    + ''.join(f'<circle cx="{x}" cy="{y}" r="{r}" fill="#4e4036" stroke="#6f757b" stroke-width="2"/>' for x, y, r in HOLES)
    + f'<path d="{SLOT}" fill="#4e4036" stroke="#6f757b" stroke-width="2"/>'
    '<rect x="60" y="352" width="400" height="34" fill="#e3b341" stroke="#9c7a1f"/>'
    + ''.join(f'<path d="M{70+i*10} 352v{12 if i%5 else 20}" stroke="#3a2f0b" stroke-width="1"/>' for i in range(38))
    + '<path d="M40 60L200 20" stroke="#d9d4c9" stroke-width="10" stroke-linecap="round"/><path d="M40 60L58 55" stroke="#e5534b" stroke-width="10" stroke-linecap="round"/>',
    bg='#5a4838', defs=PH_DEFS, opacity=.95)
PH_B = 'M86 92L300 84L416 100L428 180L424 300L396 322L110 316L82 290Z'
f4 = TIPSHELL('Untitled · Sketch 1 · <b>Trace image</b> · Part photo · Enter traces', PHOTO,
              over(f'<path d="{PH_B}" {BOUND_STYLE}/>' + f'<path d="{PART}" stroke="{TQ}" stroke-width="2.2"/>'
                   + ''.join(f'<circle cx="{x}" cy="{y}" r="{r}" stroke="{TQ}" stroke-width="2.2"/>' for x, y, r in HOLES) + f'<path d="{SLOT}" stroke="{TQ}" stroke-width="2.2"/>'
                   + ''.join(node(x, y) for x, y in [(130, 110), (370, 110), (394, 134), (394, 250), (370, 274), (130, 274), (106, 250), (106, 134)])
                   ),
              tpanel('1 boundary · 4 lines · 4 arcs · 3 circles · 1 slot', 'Part photo', 'Edge', 45, (30, '3.0 px'), (40, '20 px'), 30, (45, '45°'), (10, '0.10 mm'), 'Lines + arcs', False, True, False, 'Cut',
                     'Boundary', '0 areas', image='part-photo.jpg'),
              note(260, 548, 1, 'Edge mode follows contrast, not darkness, so a part on a bench works. Blur hides the metal grain. The boundary cuts out the bench, ruler and pencil; the part\'s shadow is smoothed away by the blur.', 320),
              note(610, 548, 2, 'Lines + arcs gives a rounded rectangle, circles and a slot you can dimension. The image scale set in the Images folder makes the result real size (mm).', 320))
write(HERE, 'trace-4-part-photo-v1', f4)

# 5 Drawing: scanned technical drawing, fit lines/arcs, auto straighten glyphs, exclude areas over the title block and a stamp
import math
TILT = 1.4
DR_PLATE = 'M120 120H380a20 20 0 0 1 20 20V270a20 20 0 0 1-20 20H120a20 20 0 0 1-20-20V140a20 20 0 0 1 20-20Z'
DR_HOLES = [(150, 160, 14), (350, 160, 14)]
DR_SLOT = 'M190 235H310a14 14 0 0 1 0 28H190a14 14 0 0 1 0-28Z'
INK3 = '#33373b'


def drawing_ink():
    return (f'<g transform="rotate({TILT} 260 215)" fill="none" stroke="{INK3}" stroke-width="2.2">'
            f'<path d="{DR_PLATE}"/>' + ''.join(f'<circle cx="{x}" cy="{y}" r="{r}"/>' for x, y, r in DR_HOLES) + f'<path d="{DR_SLOT}"/>'
            f'<path d="M150 136v48M126 160h48M350 136v48M326 160h48" stroke-dasharray="8 3 2 3" stroke-width="1.2"/>'
            f'<path d="M100 310v14M400 310v14M100 318H400" stroke-width="1.2"/><path d="M100 318l9 -3v6zM400 318l-9 -3v6z" fill="{INK3}"/>'
            f'<path d="M84 120h-14M84 290h-14M76 120V290" stroke-width="1.2"/>'
            f'<path d="M350 176l30 36h30" stroke-width="1.2"/>'
            f'<text x="250" y="312" text-anchor="middle" font-family="Inter,Arial,sans-serif" font-size="14" fill="{INK3}" stroke="none">60</text>'
            f'<text x="56" y="210" text-anchor="middle" font-family="Inter,Arial,sans-serif" font-size="14" fill="{INK3}" stroke="none" transform="rotate(-90 56 210)">36</text>'
            f'<text x="414" y="206" font-family="Inter,Arial,sans-serif" font-size="14" fill="{INK3}" stroke="none">Ø8</text></g>'
            f'<g transform="rotate({TILT} 260 215)" fill="none" stroke="{INK3}" stroke-width="1.6"><rect x="330" y="350" width="170" height="64"/><path d="M330 382H500M410 350V414"/></g>'
            f'<text x="340" y="372" font-family="Inter,Arial,sans-serif" font-size="11" fill="{INK3}">PLATE-01</text><text x="340" y="404" font-family="Inter,Arial,sans-serif" font-size="11" fill="{INK3}">SCALE 1:1</text>'
            f'<circle cx="64" cy="64" r="30" fill="none" stroke="{RD}" stroke-width="3" opacity=".55"/><text x="64" y="68" text-anchor="middle" font-size="9" font-family="Arial" fill="{RD}" opacity=".6">COPY</text>')


DRAW = img(drawing_ink() + '<rect x="0" y="0" width="520" height="14" fill="#cfcabd"/>', bg='#f1efe8')
DR_B = 'M40 32H500V420H40Z'
EXC1 = 'M318 340H512V420H318Z'      # title block
EXC2 = 'M30 30H100V100H30Z'         # stamp in the corner


def straight_glyph(x, y, t):
    return badge(x, y, t)


f5 = TIPSHELL('Untitled · Sketch 1 · <b>Trace image</b> · Drawing · Enter traces', DRAW,
              over(f'<path d="{DR_B}" {BOUND_STYLE}/>'
                   + ''.join(f'<path d="{d}" stroke="{OR}" stroke-width="1.6" stroke-dasharray="5 4" fill="{OR}" fill-opacity=".10"/>' for d in (EXC1, EXC2))
                   + f'<path d="{DR_PLATE}" stroke="{TQ}" stroke-width="2.2"/>' + ''.join(f'<circle cx="{x}" cy="{y}" r="{r}" stroke="{TQ}" stroke-width="2.2"/>' for x, y, r in DR_HOLES)
                   + f'<path d="{DR_SLOT}" stroke="{TQ}" stroke-width="2.2"/>'
                   + straight_glyph(250, 120, 'H') + straight_glyph(250, 290, 'H') + straight_glyph(100, 205, 'V') + straight_glyph(400, 205, 'V') + straight_glyph(250, 235, 'H') + straight_glyph(250, 263, 'H')
                   + f'<text x="326" y="334" fill="{OR}" font-size="10.5" font-weight="700" font-family="Inter,sans-serif">Exclude 1</text><text x="38" y="112" fill="{OR}" font-size="10.5" font-weight="700" font-family="Inter,sans-serif">Exclude 2</text>'),
              tpanel('1 boundary · 6 lines · 6 arcs · 2 circles · 6 H/V constraints', 'Drawing', 'Outline', 60, (0, '0 px'), (10, '5 px'), 20, (30, '30°'), (5, '0.05 mm'), 'Lines + arcs', False, True, True, 'Cut',
                     'Boundary', '2 areas', image='plate-scan.png'),
              note(260, 548, 1, 'The scan is tilted about 1.4°. Auto straighten snaps near-horizontal and near-vertical lines square and adds H and V constraints (badges), so the plate comes out true while the image stays as scanned.', 320),
              note(610, 548, 2, 'Skip text drops letters and dimension marks. Exclude areas (orange, drawn like the boundary) skip what is left: the title block and the corner stamp. Output is lines, arcs and circles you can dimension.', 320))
write(HERE, 'trace-5-drawing-v1', f5)
