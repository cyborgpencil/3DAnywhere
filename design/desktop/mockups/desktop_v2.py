# Main UI v2 desktop frame: the same app at 1280 x 720 CSS px (DESIGN.md section 4 desktop rules).
# Reuses the shared v2 shell CSS from main-ui/mockups/main-ui-inner-v2.html so every frame stays the same.
# Usage: python desktop_v2.py, then python ../../mockup-kit/render_v2.py --size 1280x720 --scale 1 desk-01-sketch-main.html
import os, re
HERE = os.path.dirname(os.path.abspath(__file__))
V2 = os.path.join(HERE, '..', '..', 'main-ui', 'mockups', 'main-ui-inner-v2.html')
v2 = open(V2).read()
css = re.search(r'<style>(.*?)</style>', v2, re.S).group(1)
W, H = 1280, 720
css = css.replace('width:868px;height:964px', f'width:{W}px;height:{H}px')
css += f'''
/* desktop density: same rails, smaller buttons; labels stay at least 11 px */
.rail{{top:10px;bottom:52px;width:66px;padding:6px 0;gap:2px;border-radius:14px}}
.rail.l{{left:8px}}.rail.r{{right:8px}}
.btn{{width:62px;height:46px;font-size:11px;gap:2px;border-radius:10px;white-space:nowrap;letter-spacing:-.1px;position:relative}}
.btn svg{{width:18px;height:18px}}
.mdd{{width:58px;height:24px;font-size:11px;border-radius:8px;margin-bottom:2px}}
.tabs{{left:8px;right:8px;bottom:6px;height:38px}}
.slider{{top:330px;height:190px}}.slider.l{{left:80px}}.slider.r{{right:80px}}
.pill{{position:absolute;top:12px;left:50%;transform:translateX(-50%);font-size:12px;color:var(--txt);background:#262a2ef0;border:1px solid var(--line);padding:6px 14px;border-radius:12px;white-space:nowrap}}
.pill b{{color:var(--tq)}}
.dialog{{left:84px;top:62px;width:236px}}
.tip{{position:absolute;background:#0f1113;border:1px solid var(--line);color:var(--txt);font-size:12px;padding:5px 9px;border-radius:7px;box-shadow:0 4px 12px #000a;white-space:nowrap}}
.tip kbd{{font-family:inherit;color:var(--dim);margin-left:6px}}
.cmenu{{position:absolute;width:206px;background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:4px;box-shadow:0 8px 22px #000b;font-size:12.5px}}
.cmenu div{{height:30px;display:flex;align-items:center;justify-content:space-between;padding:0 10px;border-radius:6px}}
.cmenu div span{{color:var(--dim);font-size:11.5px}}
.cmenu .hov{{background:#2ec4c622;color:var(--tq)}}
.cmenu hr{{border:none;height:1px;background:var(--line);margin:3px 6px}}
.cubewrap{{right:132px;bottom:56px;transform:scale(.86);transform-origin:100% 100%}}
'''
def btn(svg, label, cls=''):
    return f'<div class="btn {cls}"><svg viewBox="0 0 24 24">{svg}</svg>{label}</div>'
I = dict(
 line='<path d="M5 19L19 5"/><circle cx="5" cy="19" r="1.8"/><circle cx="19" cy="5" r="1.8"/>', arc='<path d="M4 18A10 10 0 0 1 20 10"/>',
 circle='<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="1"/>', rect='<rect x="4" y="6" width="16" height="12" rx="1"/>',
 dim='<path d="M4 8v8M20 8v8M4 12h16M7 9l-3 3 3 3M17 9l3 3-3 3"/>', constrain='<path d="M6 18L18 6M8 6h-2v2M16 18h2v-2"/><path d="M4 12h3M17 12h3"/>',
 cons='<path d="M5 19L19 5" stroke-dasharray="3 3"/>', glyph='<path d="M4 7h7M4 7l3-3M13 17h7M20 17l-3 3"/><circle cx="12" cy="12" r="2"/>',
 project='<path d="M5 17h14M8 7l4 6 4-6"/><path d="M12 3v10" stroke-dasharray="2 2"/>',
 modify='<path d="M4 20V8a4 4 0 0 1 4-4h12"/><path d="M9 20v-8a3 3 0 0 1 3-3h8"/>',
 feat='<path d="M4 6h16M4 12h16M4 18h10"/>', sel='<path d="M5 3l12 8-5 1 3 6-2 1-3-6-4 3z"/>',
 node='<circle cx="12" cy="12" r="3.5"/><circle cx="12" cy="12" r="8" stroke-dasharray="2 3"/>', spl='<path d="M3 18c3-9 7-1 10-7s5-6 8-6"/>',
 move='<path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M21 12l-3-3M21 12l-3 3"/>', rot='<path d="M20 12a8 8 0 1 1-3-6.2M20 4v5h-5"/>',
 scale='<rect x="3" y="11" width="10" height="10"/><path d="M13 11l8-8M15 3h6v6"/>', meas='<path d="M3 17L17 3l4 4L7 21z M7 13l2 2M10 10l2 2M13 7l2 2"/>',
 snap='<circle cx="12" cy="12" r="3"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/>', show='<path d="M3 12s3-6 9-6 9 6 9 6-3 6-9 6-9-6-9-6z"/><circle cx="12" cy="12" r="2.5"/>',
 undo='<path d="M9 14L4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3"/>', redo='<path d="M15 14l5-5-5-5M20 9H9a5 5 0 0 0 0 10h3"/>',
 gear='<circle cx="12" cy="12" r="3"/><path d="M12 2l1.5 3 3.3-.8.8 3.3 3 1.5-1.8 2.9 1.8 2.9-3 1.5-.8 3.3-3.3-.8L12 22l-1.5-3-3.3.8-.8-3.3-3-1.5L5.2 12 3.4 9.1l3-1.5.8-3.3 3.3.8z"/>')
left = ('<div class="rail l"><div class="mlabel">Mode</div><div class="mdd">Sketch<i></i></div>'
        + btn(I['line'], 'Line') + btn(I['arc'], 'Arc') + btn(I['circle'], 'Circle') + btn(I['rect'], 'Rectangle', 'on')
        + btn(I['dim'], 'Dimension') + btn(I['constrain'], 'Constrain') + btn(I['cons'], 'Construct') + btn(I['glyph'], 'Show cons.', 'on')
        + btn(I['project'], 'Project') + f'<div class="btn"><svg viewBox="0 0 24 24">{I["modify"]}</svg>Modify<i class="flyc"></i></div>'
        + '<div class="spacer"></div><div class="sep"></div>' + btn(I['feat'], 'Features') + '</div>')
right = ('<div class="rail r">' + btn(I['sel'], 'Select') + btn(I['node'], 'Node') + btn(I['spl'], 'Spline', 'off')
         + btn(I['move'], 'Move') + btn(I['rot'], 'Rotate', 'off') + btn(I['scale'], 'Scale', 'off') + btn(I['meas'], 'Measure') + '<div class="sep"></div>'
         + btn(I['snap'], 'Snap') + btn(I['show'], 'Show') + '<div class="spacer"></div><div class="sep"></div>'
         + btn(I['undo'], 'Undo') + btn(I['redo'], 'Redo') + '<div class="sep"></div>' + btn(I['gear'], 'Settings') + '</div>')
sliders = re.search(r'(<!-- SLIDERS.*?</div></div>\n<div class="slider r">.*?</div></div>\n)', v2, re.S).group(1)
import sys
sys.path.insert(0, os.path.join(HERE, '..', '..', 'mockup-kit'))
from view_cube_kit import cube_block, TOP
# Rectangle on XY: the canvas looks straight down, so the camera-synced cube shows only TOP (Ortho)
cube = cube_block(TOP, 'Ortho')
tabs = re.search(r'(<!-- BOTTOM TABS -->.*?</div>\n</div>\n)', v2, re.S).group(1).replace(
    '<span class="d" style="background:#8b939b"></span>Sketch 3', '<span class="d" style="background:#2ec4c6"></span>Sketch 1').replace(
    '<div class="tab sel"><span class="d"></span>Part 1</div>', '<div class="tab"><span class="d"></span>Part 1</div>').replace(
    '<div class="tab"><span class="d" style="background:#2ec4c6"></span>Sketch 1</div>', '<div class="tab sel"><span class="d" style="background:#2ec4c6"></span>Sketch 1</div>').replace(
    '<div class="tab"><span class="d" style="background:#8b939b"></span>Part 2</div>\n', '')
grid = f'''<svg style="position:absolute;inset:0" width="{W}" height="{H}"><defs><pattern id="g" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20 0H0V20" fill="none" stroke="#2c3136"/></pattern><pattern id="G" width="100" height="100" patternUnits="userSpaceOnUse"><path d="M100 0H0V100" fill="none" stroke="#353b41"/></pattern></defs><rect width="{W}" height="{H}" fill="url(#g)"/><rect width="{W}" height="{H}" fill="url(#G)"/><path d="M0 460H{W}" stroke="#e5534b55" stroke-width="1.5"/><path d="M440 0V{H}" stroke="#57ab5a55" stroke-width="1.5"/>
<rect x="440" y="260" width="300" height="200" fill="#2ec4c612" stroke="#2ec4c6" stroke-width="2.4" stroke-dasharray="7 5"/>
<g fill="#1b1e21" stroke="#2ec4c6" stroke-width="2.2"><circle cx="440" cy="460" r="4.5"/><circle cx="740" cy="260" r="4.5"/></g>
<rect x="566" y="236" width="56" height="20" rx="6" fill="#1b1e21" stroke="#2ec4c6" stroke-width="1.5"/><text x="594" y="250" fill="#d9dde1" font-size="11.5" font-weight="700" text-anchor="middle" font-family="Inter">W 60.00</text>
<rect x="750" y="350" width="56" height="20" rx="6" fill="#1b1e21" stroke="#2ec4c6" stroke-width="1.5"/><text x="778" y="364" fill="#d9dde1" font-size="11.5" font-weight="700" text-anchor="middle" font-family="Inter">H 40.00</text>
<g stroke="#e9ecef" stroke-width="1.4"><path d="M740 248V272M728 260H752"/></g>
</svg>'''
dialog = '''<div class="dialog">
 <div class="row">Width<div class="field act">60.00 mm</div></div>
 <div class="row">Height<div class="field">40.00 mm</div></div>
 <div class="row">Start X<div class="field">0.00 mm</div></div>
 <div class="row">Start Y<div class="field">0.00 mm</div></div>
 <div class="row">Type<div class="seg"><div class="sel">2-point corner</div><div>Center</div></div></div>
 <div class="dbtns"><div class="no">✗ Cancel</div><div class="ok">✓ OK</div></div>
</div>'''
tip = '<div class="tip" style="right:80px;top:156px">Spline: coming later</div>'
cmenu = '''<div class="cmenu" style="left:836px;top:198px">
 <div>Undo<span>Ctrl+Z</span></div><div>Redo<span>Ctrl+Y</span></div><div>Paste<span>Ctrl+V</span></div><hr><div>Toggle grid<span>Shift+G</span></div><div>Toggle snap<span>Shift+S</span></div><hr><div class="hov">Fit all<span>F</span></div><hr><div>Leave tool<span>Esc</span></div></div>'''
pill = '<div class="pill">Bracket · Sketch 1 · <b>Rectangle</b></div>'
html = f'''<!doctype html><html><head><meta charset="utf-8"><style>{css}</style></head><body><div class="canvas">{grid}{pill}
{left}{right}{sliders}{dialog}{tip}{cmenu}{cube}{tabs}</div></body></html>'''
open(os.path.join(HERE, 'desk-01-sketch-main.html'), 'w').write(html)
print('desk-01-sketch-main.html')
