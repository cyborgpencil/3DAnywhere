# Main UI v2 desktop frames: the same app at 1280 x 720 CSS px (DESIGN.md section 4 desktop rules).
# Usage: python desktop_v2.py, then python ../../mockup-kit/render_v2.py --size 1280x720 --scale 1 desk-*.html
import os, re, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'mockup-kit'))
from desktop_kit import *  # noqa: F401,F403

V2 = os.path.join(HERE, '..', '..', 'main-ui', 'mockups', 'main-ui-inner-v2.html')
v2 = open(V2, encoding='utf-8').read()

EXTRA = '''
.tip{position:absolute;background:#0f1113;border:1px solid var(--line);color:var(--txt);font-size:12px;padding:5px 9px;border-radius:7px;box-shadow:0 4px 12px #000a;white-space:nowrap}
.tip kbd{font-family:inherit;color:var(--dim);margin-left:6px}
.cmenu{position:absolute;width:206px;background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:4px;box-shadow:0 8px 22px #000b;font-size:12.5px}
.cmenu div{height:30px;display:flex;align-items:center;justify-content:space-between;padding:0 10px;border-radius:6px}
.cmenu div span{color:var(--dim);font-size:11.5px}
.cmenu .hov{background:#2ec4c622;color:var(--tq)}
.cmenu hr{border:none;height:1px;background:var(--line);margin:3px 6px}
.snapm{position:absolute;right:84px;top:62px;width:262px;background:#262a2ed9;backdrop-filter:blur(8px);border:1px solid var(--line);border-radius:14px;padding:10px 12px;box-shadow:0 12px 32px #000a;font-size:12px;color:var(--txt)}
.snapm .hd{display:flex;align-items:center;gap:8px;font-size:13px;font-weight:700;margin-bottom:6px}
.snapm .st{font-size:11px;font-weight:600;color:#5cf07c}
.snapm .sw{margin-left:auto;width:38px;height:22px;border-radius:11px;background:#5cf07c;position:relative}
.snapm .sw::after{content:'';position:absolute;right:3px;top:3px;width:16px;height:16px;border-radius:50%;background:#fff}
.snapm .srow{display:flex;align-items:center;gap:9px;min-height:28px;border-top:1px solid #353a4173;padding:3px 0}
.snapm .cb{width:17px;height:17px;border-radius:5px;border:1.5px solid var(--dim);display:inline-flex;align-items:center;justify-content:center;font-size:11px;font-weight:800;color:#0d1f20;flex:none}
.snapm .cb.on{background:var(--tq);border-color:var(--tq)}
.snapm .gs{margin-left:auto;width:68px;height:24px;border-radius:6px;background:var(--bg);border:1px solid var(--line);display:flex;align-items:center;justify-content:space-between;padding:0 6px;font-size:12px;font-weight:600}
.snapm .gs span{font-size:10px;color:var(--dim);font-weight:500}
.snapm .ft{font-size:10.5px;color:var(--dim);margin-top:6px;line-height:1.35}
.cg{display:grid;grid-template-columns:repeat(3,1fr);gap:4px;margin-top:8px}
.cgb{height:38px;border-radius:7px;background:var(--bg);border:1px solid var(--line);display:flex;flex-direction:column;align-items:center;justify-content:center;font-size:9px;font-weight:600;color:var(--txt);gap:1px}
.cgb i{font-style:normal;font-size:12.5px;font-weight:800;color:var(--tq);line-height:1}
.cgb.sel{background:#2ec4c624;border-color:var(--tq);box-shadow:0 0 0 1.5px #2ec4c666}
.cgb.na{opacity:.32}
'''

GRID = f'''<svg style="position:absolute;inset:0" width="{W}" height="{H}"><defs><pattern id="g" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20 0H0V20" fill="none" stroke="#2c3136"/></pattern><pattern id="G" width="100" height="100" patternUnits="userSpaceOnUse"><path d="M100 0H0V100" fill="none" stroke="#353b41"/></pattern></defs><rect width="{W}" height="{H}" fill="url(#g)"/><rect width="{W}" height="{H}" fill="url(#G)"/><path d="M0 460H{W}" stroke="#e5534b55" stroke-width="1.5"/><path d="M440 0V{H}" stroke="#57ab5a55" stroke-width="1.5"/></svg>'''

def sk_tabs():
    return tabs(active='Sketch 1', extra=('Sketch 1',))

# ---------- 01: desk-01-sketch-main (refreshed with live Spline (S) on RightRail, Shapes + Modify flyouts, and green Snap dot) ----------
grid01 = GRID.replace('</svg>', '''
<rect x="440" y="260" width="300" height="200" fill="#2ec4c612" stroke="#2ec4c6" stroke-width="2.4" stroke-dasharray="7 5"/>
<g fill="#1b1e21" stroke="#2ec4c6" stroke-width="2.2"><circle cx="440" cy="460" r="4.5"/><circle cx="740" cy="260" r="4.5"/></g>
<rect x="566" y="236" width="56" height="20" rx="6" fill="#1b1e21" stroke="#2ec4c6" stroke-width="1.5"/><text x="594" y="250" fill="#d9dde1" font-size="11.5" font-weight="700" text-anchor="middle" font-family="Inter">W 60.00</text>
<rect x="750" y="350" width="56" height="20" rx="6" fill="#1b1e21" stroke="#2ec4c6" stroke-width="1.5"/><text x="778" y="364" fill="#d9dde1" font-size="11.5" font-weight="700" text-anchor="middle" font-family="Inter">H 40.00</text>
<g stroke="#e9ecef" stroke-width="1.4"><path d="M740 248V272M728 260H752"/></g>
</svg>''')
dialog01 = '''<div class="dialog" style="top:62px">
 <div class="row">Width<div class="field act">60.00 mm</div></div>
 <div class="row">Height<div class="field">40.00 mm</div></div>
 <div class="row">Start X<div class="field">0.00 mm</div></div>
 <div class="row">Start Y<div class="field">0.00 mm</div></div>
 <div class="row">Type<div class="seg"><div class="sel">2-point corner</div><div>Center</div></div></div>
 <div class="dbtns"><div class="no">✗ Cancel</div><div class="ok">✓ OK</div></div>
</div>'''
tip01 = '<div class="tip" style="right:80px;top:156px">Spline<kbd>S</kbd></div>'
cmenu01 = '''<div class="cmenu" style="left:836px;top:198px">
 <div>Undo<span>Ctrl+Z</span></div><div>Redo<span>Ctrl+Y</span></div><div>Paste<span>Ctrl+V</span></div><hr><div>Toggle grid<span>Shift+G</span></div><div>Toggle snap<span>Shift+S</span></div><hr><div class="hov">Fit all<span>F</span></div><hr><div>Leave tool<span>Esc</span></div></div>'''
f1 = page(grid01, pill('Bracket · Sketch 1 · <b>Rectangle</b>'),
          left_rail_live('sketch', on='Rectangle'), right_rail_live('sketch', on=''),
          SLIDERS, dialog01, tip01, cmenu01, cube_block(TOP, 'Ortho'), TRIAD, sk_tabs()).replace('</style>', EXTRA + '</style>', 1)
write(HERE, 'desk-01-sketch-main', f1)

# ---------- 02: desk-02-snap-menu (Right-rail Snap menu with master switch, Grid size, and 9 snap types) ----------
snap_rows = [
    ('Grid', True, '<div class="gs">5<span>mm</span></div>'),
    ('Node / Endpoint', True, ''),
    ('Midpoint', True, ''),
    ('Center', True, ''),
    ('Intersection', True, ''),
    ('On curve (nearest)', False, ''),
    ('Perpendicular', False, ''),
    ('Tangent', False, ''),
    ('Horizontal / Vertical alignment', False, ''),
]
srows_html = ''.join(
    f'<div class="srow"><span class="cb{" on" if on else ""}">{"✓" if on else ""}</span>'
    f'<span style="color:{"var(--txt)" if on else "var(--dim)"}">{lbl}</span>{ex}</div>'
    for lbl, on, ex in snap_rows
)
snapm = (f'<div class="snapm"><div class="hd"><span style="color:#2ec4c6">⊞</span><span>Snapping</span><span class="st">ON</span><div class="sw"></div></div>'
         f'{srows_html}<div class="ft">Snap targets light up green while you draw. Each type toggles on its own; the switch turns all snapping off.</div></div>')
sl_no_r = SLIDERS.replace('<div class="slider r">', '<div class="slider r" style="display:none">')
geo02 = f'''<svg style="position:absolute;inset:0" width="{W}" height="{H}" fill="none">
<rect x="440" y="300" width="240" height="160" stroke="#e9ecef" stroke-width="2.2"/>
<path d="M560 300L680 220" stroke="#2ec4c6" stroke-width="2.2" stroke-dasharray="6 4"/>
<circle cx="560" cy="300" r="14" fill="#5cf07c1f" stroke="#5cf07c" stroke-width="1.8"/><circle cx="560" cy="300" r="4" fill="#5cf07c"/>
</svg>''' + chip(576, 282, '<b style="color:#5cf07c">Snap</b> · Midpoint')
f2 = page(GRID, geo02, pill('Bracket · Sketch 1 · <b>Snapping</b> · Shift+S toggles'),
          left_rail_live('sketch'), right_rail_live('sketch', on='Snap'),
          sl_no_r, snapm, cube_block(TOP, 'Ortho'), TRIAD, sk_tabs(),
          '<div class="note" style="left:112px;top:92px"><b>1</b>Right-rail Snap opens next to the right rail (STR hides while open). Green dot on the Snap button means snapping is active.</div>',
          '<div class="note" style="left:112px;top:174px"><b>2</b>Grid size (5 mm) edits inline with the keyboard or number pad; the first five snap types start on by default.</div>').replace('</style>', EXTRA + '</style>', 1)
write(HERE, 'desk-02-snap-menu', f2)

# ---------- 03: desk-03-constrain-tool (Sketch Constrain panel with 11-constraint grid and picks) ----------
c_items = [
    ('⊙', 'Coincident', False, True), ('H', 'Horizontal', False, True), ('V', 'Vertical', False, True),
    ('∥', 'Parallel', False, True), ('⊥', 'Perpendicular', True, True), ('⌒', 'Tangent', False, False),
    ('◎', 'Concentric', False, False), ('═', 'Equal', False, True), ('◆', 'Midpoint', False, False),
    ('↔', 'Symmetric', False, False), ('⊗', 'Fix', False, False),
]
cgrid = '<div class="cg">' + ''.join(
    f'<div class="cgb{" sel" if sel else ("" if app else " na")}"><i>{g}</i><span>{lbl}</span></div>'
    for g, lbl, sel, app in c_items
) + '</div>'
cdlg = ('<div class="dialog" style="top:62px;width:258px;background:#262a2ed9;backdrop-filter:blur(8px)">'
        '<div class="row">Pick 1<div class="field">Line 1</div></div>'
        '<div class="row">Pick 2<div class="field">Line 2</div></div>'
        f'{cgrid}'
        '<div class="dbtns"><div class="no">✗ Cancel</div><div class="ok">✓ OK</div></div></div>')
geo03 = f'''<svg style="position:absolute;inset:0" width="{W}" height="{H}" fill="none" stroke-linecap="round">
<path d="M460 440L720 440" stroke="#2ec4c6" stroke-width="3"/><path d="M520 440L580 250" stroke="#ff8a3d" stroke-width="3" stroke-dasharray="6 4"/>
<path d="M520 440L520 245" stroke="#2ec4c6" stroke-width="2.2"/>
<g fill="#1b1e21" stroke="#2ec4c6" stroke-width="2.2"><circle cx="460" cy="440" r="4.5"/><circle cx="720" cy="440" r="4.5"/><circle cx="520" cy="440" r="4.5"/><circle cx="520" cy="245" r="4.5"/></g>
<rect x="528" y="408" width="22" height="22" rx="6" fill="#2ec4c6" stroke="#0d1f20"/><text x="539" y="423" fill="#0d1f20" font-size="12" font-weight="800" text-anchor="middle" font-family="Inter">⊥</text>
</svg>'''
f3 = page(GRID, geo03, pill('Bracket · Sketch 1 · <b>Constrain</b> · Perpendicular · Enter ✓'),
          left_rail_live('sketch', on='Constrain'), right_rail_live('sketch', on=''),
          SLIDERS, cdlg, cube_block(TOP, 'Ortho'), TRIAD, sk_tabs(),
          '<div class="note" style="left:790px;top:120px"><b>1</b>Pick 1 and Pick 2 filter the 11-constraint grid automatically: valid constraints stay bright, inapplicable types dim.</div>',
          '<div class="note" style="left:790px;top:210px"><b>2</b>Glyphs always stay visible and clickable while Constrain is active, even when Show cons. is toggled off.</div>').replace('</style>', EXTRA + '</style>', 1)
write(HERE, 'desk-03-constrain-tool', f3)
