# Inner-screen frames for the foldable inner screen (752 x 835 CSS px at 3x; fold crease at x = 376).
# Step 1: node design/inner-screen/mockups/capture_base.mjs <app url>   (writes the git-ignored *.base.png)
# Step 2: python design/inner-screen/mockups/inner_screen_v1.py         (writes the frame HTML)
# Step 3: python design/mockup-kit/render_v2.py --size 752x835 --scale 3 design/inner-screen/mockups/inner-0*.html
# The base is the built app; the overlay draws only what the frame decides.
import os
HERE = os.path.dirname(os.path.abspath(__file__))
W, H, CREASE = 752, 835, 376
CSS = '''
:root{--bg:#1b1e21;--panel:#262a2e;--panel2:#2f3439;--line:#3a4046;--txt:#d9dde1;--dim:#8b939b;--tq:#2ec4c6}
*{box-sizing:border-box;margin:0;padding:0}
body{width:752px;height:835px;overflow:hidden;position:relative;background:var(--bg);font-family:Inter,Roboto,"Segoe UI",sans-serif;color:var(--txt)}
.base{position:absolute;inset:0;width:752px;height:835px}
.card{position:absolute;background:var(--panel);border:1px solid var(--line);border-radius:16px;box-shadow:0 8px 24px #0009}
.selbar{right:86px;top:52px;padding:4px;display:flex;flex-direction:column;align-items:flex-end;gap:4px}
.seg{display:flex;background:var(--bg);border-radius:10px;padding:2px;gap:2px}
.seg div{min-width:44px;height:44px;padding:0 6px;border-radius:8px;display:flex;align-items:center;justify-content:center;font-size:11px;line-height:1}
.seg .sel{background:var(--panel2)}
.menu{width:196px;padding:6px}
.mi{height:44px;border-radius:10px;display:flex;align-items:center;padding:0 12px;font-size:13px}
.mi.dis{color:#5d656c}
.mi.hov{background:var(--panel2)}
.sep{height:1px;background:var(--line);margin:4px 6px}
'''
def page(name, base, overlay):
    html = f'''<!doctype html><html><head><meta charset="utf-8"><style>{CSS}</style></head><body>
<img class="base" src="{base}">
{overlay}
</body></html>'''
    with open(os.path.join(HERE, name + '.html'), 'w') as f:
        f.write(html)
    print(name + '.html')

# inner-01: Part mode, the selection filter bar sits in the right half (top 52, 8 px left of the right rail),
# never over the fold, in two right-aligned rows (filters, then X-ray and Multi); touch shows no "Select" label and no key badges; every button is 44 x 44.
seg1 = ''.join(f'<div class="{"sel" if l == "Body" else ""}">{l}</div>' for l in ['Auto', 'Body', 'Vertex', 'Edge', 'Face'])
seg2 = '<div>X-ray</div><div>Multi</div>'
page('inner-01-part-select', 'inner-01-part-select.base.png',
     f'<div class="card selbar" data-frame="selection-bar"><div class="seg">{seg1}</div><div class="seg">{seg2}</div></div>')

# inner-02: long-press (450 ms, at most 8 px travel) on the canvas with no drawing tool = right-click.
# The ring closes around the finger while it is held (from 150 ms) and clears when the menu opens; the frame
# shows the open state: the menu above the finger, centred on it and kept inside the finger's half of the fold
# (crease + 8 px to the STR slider's 44 px hit zone at W - 126 px), the finger still down. Shortcut hints are hidden on touch.
fx, fy = 508, 488
mw, mh = 196, 7 * 44 + 2 * 9 + 12
mx = max(CREASE + 8, min(W - 126 - mw, fx - mw // 2))
my = fy - 56 - mh
items = ['<div class="mi">Select other…</div>', '<div class="sep"></div>',
         '<div class="mi">Undo</div>', '<div class="mi dis">Redo</div>', '<div class="sep"></div>',
         '<div class="mi">Fit all</div>', '<div class="mi dis">Paste</div>',
         '<div class="mi">Toggle grid</div>', '<div class="mi">Toggle snap</div>']
finger = f'''<svg style="position:absolute;inset:0" width="{W}" height="{H}">
<ellipse cx="{fx + 6}" cy="{fy + 18}" rx="24" ry="30" fill="#ffffff14" stroke="#ffffff40" stroke-width="1.5"/></svg>'''
page('inner-02-long-press-menu', 'inner-02-long-press-menu.base.png',
     finger + f'<div class="card menu" style="left:{mx}px;top:{my}px">{"".join(items)}</div>')

# inner-03: tool panel and number pad as built (panel rule v2 on the inner screen): the panel floats in the
# left half beside the left rail, the number pad in the right half; OK applies and closes, Back = Cancel.
page('inner-03-panel-numpad', 'inner-03-panel-numpad.base.png', '')
