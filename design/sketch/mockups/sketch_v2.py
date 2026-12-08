import re
import os
HERE=os.path.dirname(os.path.abspath(__file__))
V2=os.path.join(HERE,'..','..','main-ui','mockups','main-ui-inner-v2.html')
v2=open(V2).read()
css=re.search(r'<style>(.*?)</style>',v2,re.S).group(1)
css+='''
.mode .sel{background:var(--tq);color:#0d1f20}
.pill{position:absolute;top:16px;left:50%;transform:translateX(-50%);font-size:12px;color:var(--txt);background:#262a2ef0;border:1px solid var(--line);padding:6px 14px;border-radius:12px;white-space:nowrap}
.pill b{color:var(--tq)}
.pill.press{border-color:var(--tq)}
.pop{position:absolute;background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:6px;display:flex;gap:6px;box-shadow:0 8px 22px #000a}
.pop div{height:44px;min-width:44px;border-radius:10px;display:flex;align-items:center;justify-content:center;gap:6px;font-size:12.5px;font-weight:600;padding:0 10px;background:var(--panel2)}
.pop .del{background:#e5534b22;color:#ff7b72}
'''
def ic(path): return f'<svg viewBox="0 0 24 24">{path}</svg>'
I={
'line':'<path d="M5 19L19 5"/><circle cx="5" cy="19" r="1.8"/><circle cx="19" cy="5" r="1.8"/>',
'arc':'<path d="M4 18A10 10 0 0 1 20 10"/>',
'circle':'<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="1"/>',
'rect':'<rect x="4" y="6" width="16" height="12" rx="1"/>',
'constrain':'<path d="M6 18L18 6M8 6h-2v2M16 18h2v-2"/><path d="M4 12h3M17 12h3"/>',
'dim':'<path d="M4 8v8M20 8v8M4 12h16M7 9l-3 3 3 3M17 9l3 3-3 3"/>',
'cons':'<path d="M5 19L19 5" stroke-dasharray="3 3"/>',
'glyph':'<path d="M4 7h7M4 7l3-3M13 17h7M20 17l-3 3"/><circle cx="12" cy="12" r="2"/>',
'ext':'<path d="M4 16l8 4 8-4M4 16V9l8-4 8 4v7M12 13v7M4 9l8 4 8-4"/>',
'rev':'<path d="M12 3v18M7 6a5 6 0 0 0 0 12M17 6a5 6 0 0 1 0 12"/>',
'fil':'<path d="M4 20V10a6 6 0 0 1 6-6h10"/>','cha':'<path d="M4 20V9l5-5h11"/>',
'hole':'<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.5"/>',
'shell':'<rect x="4" y="4" width="16" height="16" rx="2"/><rect x="8" y="8" width="8" height="8" rx="1"/>',
'bool':'<circle cx="9" cy="12" r="5"/><circle cx="15" cy="12" r="5"/>',
'pat':'<rect x="3" y="3" width="6" height="6"/><rect x="15" y="3" width="6" height="6"/><rect x="3" y="15" width="6" height="6"/><rect x="15" y="15" width="6" height="6"/>',
'feat':'<path d="M4 6h16M4 12h16M4 18h10"/>',
}
def btn(k,label,on=False): return f'<div class="btn{" on" if on else ""}">{ic(I[k])}{label}</div>'
def left(mode,active):
    if mode=='sketch':
        tools=[('line','Line'),('arc','Arc'),('circle','Circle'),('rect','Rectangle'),('dim','Dimension'),('constrain','Constrain'),('cons','Construct'),('glyph','Show cons.')]
    else:
        tools=[('ext','Extrude'),('rev','Revolve'),('fil','Fillet'),('cha','Chamfer'),('hole','Hole'),('shell','Shell'),('bool','Boolean'),('pat','Pattern')]
    m='<div class="mode"><div class="%s">Sketch</div><div class="%s">Part</div></div>'%(('sel','') if mode=='sketch' else ('','sel'))
    b=''.join(btn(k,l,(l==active) or (k=='glyph' and active!='none' and mode=='sketch' and False)) for k,l in tools)
    return f'<div class="rail l">{m}{b}<div class="spacer"></div><div class="sep"></div>{btn("feat","Features")}</div>'
right=re.search(r'(<!-- RIGHT RAIL -->.*?</div>\n</div>\n)',v2,re.S).group(1)
right=right.replace('<div class="btn on"><svg viewBox="0 0 24 24"><path d="M5 3l12 8','<div class="btn"><svg viewBox="0 0 24 24"><path d="M5 3l12 8')
# Sketch mode: Node and Spline join the right rail tool group (owner decision 2026-11-30); Spline is not built yet (dimmed)
NODE='<div class="btn"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3.5"/><circle cx="12" cy="12" r="8" stroke-dasharray="2 3"/></svg>Node</div>'
SPL='<div class="btn" style="opacity:.45"><svg viewBox="0 0 24 24"><path d="M3 18c3-9 7-1 10-7s5-6 8-6"/></svg>Spline</div>'
right_sk=right.replace('Select</div>\n','Select</div>\n '+NODE+'\n '+SPL+'\n',1)
assert right_sk!=right
sliders=re.search(r'(<!-- SLIDERS.*?<div class="slider r">.*?</div></div>\n)',v2,re.S).group(1)
tabs=re.search(r'(<!-- BOTTOM TABS -->.*?</div>\n</div>\n)',v2,re.S).group(1)
cube=re.search(r'(<!-- VIEW CUBE.*?</div>\n</div>\n)',v2,re.S).group(1)
import sys
sys.path.insert(0,os.path.join(HERE,'..','..','mockup-kit'))
from view_cube_kit import cube_block,TOP
# Sketch on XY: the canvas looks straight down, so the camera-synced cube shows only TOP (Ortho)
cube_top=cube_block(TOP,'Ortho')
tabsk=tabs.replace('<span class="d"></span>Part 1','<span class="d"></span>Part 1').replace('<span class="d" style="background:#8b939b"></span>Sketch 3','<span class="d" style="background:#2ec4c6"></span>Sketch 3')
grid2d='''<svg style="position:absolute;inset:0" width="868" height="964"><defs><pattern id="g" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0H0V24" fill="none" stroke="#2c3136" stroke-width="1"/></pattern><pattern id="G" width="120" height="120" patternUnits="userSpaceOnUse"><path d="M120 0H0V120" fill="none" stroke="#353b41" stroke-width="1"/></pattern></defs><rect width="868" height="964" fill="url(#g)"/><rect width="868" height="964" fill="url(#G)"/><path d="M0 600H868" stroke="#e5534b55" stroke-width="1.5"/><path d="M300 0V964" stroke="#57ab5a55" stroke-width="1.5"/></svg>'''
def page(body_inner,mode,active,pill,tabsx,cubex,extra_css=''):
    return f'''<!doctype html><html><head><meta charset="utf-8"><style>{css}{extra_css}</style></head><body><div class="canvas">{body_inner}{pill}
{left(mode,active)}{right_sk if mode=='sketch' else right}{sliders}{cubex}{tabsx}</div></body></html>'''
G='stroke="#e9ecef" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-linejoin="round"'
def pt(x,y,c='#e9ecef',r=4.5): return f'<circle cx="{x}" cy="{y}" r="{r}" fill="#1b1e21" stroke="{c}" stroke-width="2.2"/>'
# ---------- Screen 1: drawing with snap + loupe
pts=[(240,480),(480,480),(480,330)]
s1=grid2d+f'''<svg style="position:absolute;inset:0" width="868" height="964">
<polyline points="{' '.join(f'{x},{y}' for x,y in pts)}" {G}/>
{''.join(pt(x,y) for x,y in pts)}
<path d="M480 330 L602 600" stroke="#2ec4c6" stroke-width="2.4" stroke-dasharray="7 5"/>
<text x="552" y="452" fill="#2ec4c6" font-size="13" font-weight="700" font-family="Inter">133.9 mm</text>
<!-- snap target: origin-axis intersection point on X axis -->
<circle cx="600" cy="600" r="22" fill="#2ec4c618" stroke="#2ec4c6" stroke-width="2"/>
<circle cx="600" cy="600" r="5" fill="#2ec4c6"/>
<!-- offset crosshair -->
<g stroke="#ff8a3d" stroke-width="2"><path d="M602 588V572M602 612V628M590 600H574M614 600H630"/></g>
<!-- finger -->
<ellipse cx="610" cy="700" rx="34" ry="40" fill="#ffffff14" stroke="#ffffff40" stroke-width="1.5"/>
<path d="M606 664 L603 612" stroke="#ff8a3d88" stroke-width="1.5" stroke-dasharray="3 4"/>
<!-- loupe -->
<g transform="translate(690,470)"><circle r="62" fill="#1b1e21" stroke="#2ec4c6" stroke-width="2.5"/>
<clipPath id="lc"><circle r="60"/></clipPath><g clip-path="url(#lc)">
<path d="M-70 0H70" stroke="#e5534b88" stroke-width="3"/>
<path d="M-60 -60 L-4 -2" stroke="#2ec4c6" stroke-width="4" stroke-dasharray="12 8"/>
<circle r="30" fill="#2ec4c618" stroke="#2ec4c6" stroke-width="2.5"/><circle r="8" fill="#2ec4c6"/>
<g stroke="#ff8a3d" stroke-width="3"><path d="M3 -18V-40M3 18V40M-14 0H-36M20 0H42"/></g></g>
<text y="84" fill="#8b939b" font-size="11" text-anchor="middle" font-family="Inter">2× loupe</text></g>
</svg>'''
pill1='<div class="pill"><b>Snap:</b> On X axis · lift to place</div>'
# ---------- Screen 2: auto constraints + hold pop-up
P=[(200,300),(560,300),(560,420),(380,420),(380,620),(200,620)]
def glyph(x,y,t,held=False):
    ring=f'<circle cx="{x}" cy="{y}" r="22" fill="none" stroke="#2ec4c6" stroke-width="1.4" stroke-dasharray="4 4"/>' if held else ''
    bg='#2ec4c6' if held else '#30363b'; fg='#0d1f20' if held else '#d9dde1'
    return f'{ring}<rect x="{x-12}" y="{y-11}" width="24" height="22" rx="6" fill="{bg}" stroke="#4a5158"/><text x="{x}" y="{y+5}" fill="{fg}" font-size="12.5" font-weight="700" text-anchor="middle" font-family="Inter">{t}</text>'
s2=grid2d+f'''<svg style="position:absolute;inset:0" width="868" height="964">
<polygon points="{' '.join(f'{x},{y}' for x,y in P)}" {G}/>
{''.join(pt(x,y) for x,y in P)}
{glyph(380,276,'H',True)}{glyph(584,360,'V')}{glyph(470,444,'H')}{glyph(356,520,'V')}{glyph(290,644,'H')}{glyph(176,460,'V')}
{glyph(404,642,'⊥')}{glyph(536,396,'⊥')}
<text x="380" y="262" fill="none"/>
</svg>
<div class="pop" style="left:296px;top:196px"><div class="del"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#ff7b72" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>Delete</div><div>⇄ Vertical</div></div>'''
pill2='<div class="pill press"><b>Horizontal</b> · auto · hold for options</div>'
# ---------- Screen 3: closing an open sketch
Q=[(220,330),(220,600),(520,600),(520,380)]
s3=grid2d+f'''<svg style="position:absolute;inset:0" width="868" height="964">
<polyline points="{' '.join(f'{x},{y}' for x,y in Q[:-1])} 520,380" {G}/>
<path d="M520 380 L520 330" stroke="#e9ecef" stroke-width="2.6"/>
{pt(220,600)}{pt(520,600)}
<path d="M520 330 L232 330" stroke="#2ec4c6" stroke-width="2.4" stroke-dasharray="7 5"/>
<circle cx="220" cy="330" r="26" fill="#2ec4c622" stroke="#2ec4c6" stroke-width="2.2"/>
<circle cx="220" cy="330" r="6" fill="#2ec4c6"/>
<circle cx="520" cy="330" r="9" fill="#ff8a3d" stroke="#1b1e21" stroke-width="2"/>
<text x="232" y="318" fill="#2ec4c6" font-size="12" font-weight="700" font-family="Inter">Point 1</text>
<text x="370" y="320" fill="#8b939b" font-size="11" font-family="Inter" text-anchor="middle">auto H</text>
<g stroke="#ff8a3d" stroke-width="2"><path d="M222 318V302M222 342V358M210 330H194M234 330H250"/></g>
<ellipse cx="232" cy="430" rx="34" ry="40" fill="#ffffff14" stroke="#ffffff40" stroke-width="1.5"/>
<path d="M228 394 L223 344" stroke="#ff8a3d88" stroke-width="1.5" stroke-dasharray="3 4"/>
</svg>'''
pill3='<div class="pill"><b>Snap:</b> Point 1 · lift to close the sketch</div>'
def bez(p0,p1,p2,p3,n=24):
    return [tuple((1-t)**3*a+3*(1-t)**2*t*b+3*(1-t)*t**2*c+t**3*d for a,b,c,d in zip(p0,p1,p2,p3)) for t in [i/n for i in range(n+1)]]
cv=bez((-200,20),(-120,-60),(-60,80),(20,0))+bez((20,0),(100,-80),(140,-70),(200,-10))[1:]
H=160
fwd=' '.join(f'{x:.1f},{y:.1f}' for x,y in cv)
top=' '.join(f'{x:.1f},{y-H:.1f}' for x,y in cv)
surf='M'+' L'.join(f'{x:.1f},{y:.1f}' for x,y in cv)+' L'+' L'.join(f'{x:.1f},{y-H:.1f}' for x,y in reversed(cv))+' Z'
iso_grid_inner='''<path d="M-300 0 L0 -150 L300 0 L0 150 Z" fill="none" stroke="#454c53"/>
<g stroke="#3a4148" stroke-opacity=".55">
 <path d="M-250 25 L50 -125 M-200 50 L100 -100 M-150 75 L150 -75 M-100 100 L200 -50 M-50 125 L250 -25"/>
 <path d="M-250 -25 L50 125 M-200 -50 L100 100 M-150 -75 L150 75 M-100 -100 L200 50 M-50 -125 L250 25"/>
</g>
<path d="M-300 0 L300 0" stroke="#e5534b66" stroke-width="1.2"/><path d="M0 -150 L0 150" stroke="#57ab5a66" stroke-width="1.2"/>'''
# ---------- Screen 4: extrude on open sketch (3D iso)
s4=f'''<svg style="position:absolute;inset:0" width="868" height="964">
<g transform="translate(434,560)">{iso_grid_inner}</g>
<g transform="translate(434,560)">
<!-- open S curve on ground (iso) and surface swept up 160px -->
<path id="c" d="M-200 20 C-120 -60 -60 80 20 0 S 140 -70 200 -10" fill="none"/>
<path d="{surf}" fill="#2ec4c62e" stroke="#2ec4c6" stroke-width="1.6"/>
<polyline points="{fwd}" fill="none" stroke="#e9ecef" stroke-width="3"/>
<polyline points="{top}" fill="none" stroke="#2ec4c6" stroke-width="2" stroke-dasharray="6 5"/>
<circle cx="-200" cy="20" r="5" fill="#1b1e21" stroke="#e9ecef" stroke-width="2"/><circle cx="200" cy="-10" r="5" fill="#1b1e21" stroke="#e9ecef" stroke-width="2"/>
</g>
<g transform="translate(150,830)" stroke-width="2.2"><path d="M0 0 L36 18" stroke="#e5534b"/><path d="M0 0 L-36 18" stroke="#57ab5a"/><path d="M0 0 L0 -40" stroke="#539bf5"/></g>
</svg>
<div class="dialog">
 <div class="row">Depth<div class="field">20.00 mm</div></div>
 <div class="row">Direction<div class="dirc"><div class="seg"><div class="sel">One side</div><div>Both</div></div><div class="flip">⇅</div></div></div>
 <div class="row">Thickness<div class="field act">0.00 mm</div></div>
 <div class="row">Result<div class="seg"><div class="sel">Surface</div><div style="color:#5d656c">Solid</div></div></div>
 <div class="dbtns"><div class="no">✗ Cancel</div><div class="ok">✓ OK</div></div>
</div>'''
pill4='<div class="pill"><b>Open sketch</b> · 0 mm thickness makes a surface</div>'
out={
'sketch-1-draw-snap-loupe-v1':page(s1,'sketch','Line',pill1,tabsk,cube_top),
'sketch-2-auto-constraints-v1':page(s2,'sketch','Line',pill2,tabsk,cube_top),
'sketch-3-close-open-sketch-v1':page(s3,'sketch','Line',pill3,tabsk,cube_top),
'sketch-4-extrude-open-sketch-v2':page(s4,'part','Extrude',pill4,tabs,cube),
}

# ---------- Screen 5: blocked move + auto-fix
s5=grid2d+f'''<svg style="position:absolute;inset:0" width="868" height="964">
<polygon points="{' '.join(f'{x},{y}' for x,y in P)}" {G}/>
{''.join(pt(x,y) for x,y in P if (x,y)!=(560,300))}
{glyph(584,360,'V')}{glyph(470,444,'H')}{glyph(356,520,'V')}{glyph(290,644,'H')}{glyph(176,460,'V')}{glyph(404,642,'⊥')}
<!-- driving dimension on top line, highlighted as blocker -->
<path d="M200 300V250M560 300V250" stroke="#ff8a3d" stroke-width="1.5"/>
<path d="M206 262H554" stroke="#ff8a3d" stroke-width="2.4"/><path d="M206 262l9-5v10zM554 262l-9-5v10z" fill="#ff8a3d"/>
<rect x="336" y="240" width="88" height="30" rx="8" fill="#ff8a3d" opacity=".18"/>
<rect x="340" y="244" width="80" height="22" rx="6" fill="#1b1e21" stroke="#ff8a3d" stroke-width="2"/>
<text x="380" y="260" fill="#ff8a3d" font-size="13" font-weight="700" text-anchor="middle" font-family="Inter">360 mm</text>
<path d="M200 300H560" stroke="#ff8a3d" stroke-width="4" opacity=".55"/>
<!-- point held at its limit, ghost of where the finger wants it -->
<circle cx="560" cy="300" r="9" fill="#ff8a3d" stroke="#1b1e21" stroke-width="2"/>
<path d="M560 300 L660 300 M560 420 L660 420" stroke="#8b939b" stroke-width="1.6" stroke-dasharray="5 5"/>
<circle cx="660" cy="300" r="7" fill="none" stroke="#8b939b" stroke-width="1.8" stroke-dasharray="3 3"/>
<path d="M600 292l10 8-10 8" stroke="#ff8a3d" stroke-width="2.4" fill="none"/>
<path d="M618 286l16 28M634 286l-16 28" stroke="#ff7b72" stroke-width="2.4"/>
<ellipse cx="664" cy="384" rx="34" ry="40" fill="#ffffff14" stroke="#ffffff40" stroke-width="1.5"/>
</svg>
<div class="fix"><div class="fx-t"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#ff8a3d" stroke-width="2" stroke-linecap="round"><path d="M12 3l9 16H3z M12 10v4M12 17v.5"/></svg>Make <b>360 mm</b> a reference dimension?</div><div class="fx-b"><div class="no">Not now</div><div class="ok">✓ Apply fix</div></div></div>'''
pill5='<div class="pill" style="border-color:#ff8a3d"><b style="color:#ff8a3d">Blocked:</b> 360 mm on Line 1 holds this node</div>'
fixcss='''.fix{position:absolute;left:190px;bottom:60px;width:340px;background:var(--panel);border:1px solid #ff8a3d;border-radius:16px;padding:12px 14px;box-shadow:0 8px 24px #000a}
.fx-t{display:flex;align-items:center;gap:8px;font-size:13.5px;margin-bottom:10px}.fx-t b{color:#ff8a3d}
.fx-b{display:flex;gap:8px}.fx-b div{flex:1;height:40px;border-radius:10px;display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:600}'''
out['sketch-5-blocked-move-autofix-v1']=page(s5,'sketch','Select',pill5,tabsk,cube_top,fixcss)

# ======================= v2 additions (2026-11-30) =======================
OR='#ff8a3d'; TQ='#2ec4c6'
extra=r'''
.npad{position:absolute;right:122px;bottom:250px;width:286px;background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:10px;box-shadow:0 8px 24px #000a}
.npad .nh{display:flex;justify-content:space-between;font-size:11.5px;color:var(--dim);margin:0 2px 8px}
.npad .nh b{color:var(--txt);font-size:15px;font-weight:700}
.npad .g{display:grid;grid-template-columns:repeat(5,1fr);gap:6px}
.npad .k{height:42px;border-radius:10px;background:var(--panel2);display:flex;align-items:center;justify-content:center;font-size:16px;font-weight:600}
.npad .k.op{color:var(--tq);font-size:17px}.npad .k.nx{background:#2ec4c622;color:var(--tq);font-size:13px}
.npad .k.done{grid-column:span 3;background:var(--tq);color:#0d1f20;font-size:14px}
.cf{position:absolute;padding:3px 8px;border-radius:8px;background:#1b1e21;font-size:12.5px;font-weight:700;border:1.5px solid var(--tq);color:var(--txt)}
.cf.lk{border-color:var(--or);color:var(--or)}.cf.ref{border:1px solid #6f777e;color:#8b939b;font-style:italic}
.cf.un{border:1.5px dashed #6f777e;color:var(--txt)}.cf.bad{border-color:var(--or);color:var(--or);box-shadow:0 0 0 4px #ff8a3d33}
.dialog .row b{color:var(--txt)}
.dlpill{position:absolute;left:84px;top:96px;display:flex;gap:6px;background:var(--panel);border:1px solid var(--line);border-radius:22px;padding:5px;box-shadow:0 8px 24px #0009}
.dlpill div{height:36px;min-width:36px;border-radius:18px;display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:700;padding:0 12px;background:var(--panel2)}
.dlpill .ok{background:var(--tq);color:#0d1f20}
.okdis{background:#2f3439!important;color:#5d656c!important}
.warn{margin-top:8px;padding:8px 10px;border:1px solid var(--or);border-radius:10px;background:#ff8a3d14;font-size:11.5px;line-height:1.4;color:var(--txt)}
.warn b{color:var(--or)}
.gdim{opacity:.38}
'''
def sketchrail(active,showcons=True):
    r=left('sketch',active)
    if showcons: r=r.replace('<div class="btn">'+ic(I['glyph'])+'Show cons.</div>','<div class="btn on">'+ic(I['glyph'])+'Show cons.</div>')
    return r
def pg(body,active,pill,mode='sketch',cubex=None,tabsx=None,showcons=True,css2='',shift=0):
    if shift:
        g=body.startswith(grid2d); rest=body[len(grid2d):] if g else body
        dlg=''
        for cls in ('<div class="dialog">','<div class="dlpill">'):
            i=rest.find(cls)
            if i>=0:
                j=rest.find('<div class="npad">'); j=j if j>i else len(rest)
                dlg=rest[i:j]; rest=rest[:i]+rest[j:]
                break
        npi=rest.find('<div class="npad">'); npad=''
        if npi>=0: npad=rest[npi:]; rest=rest[:npi]
        body=(grid2d if g else '')+f'<div style="position:absolute;inset:0;transform:translateX({shift}px)">{rest}</div>'+dlg+npad
    l=sketchrail(active,showcons) if mode=='sketch' else left('part',active)
    return f'''<!doctype html><html><head><meta charset="utf-8"><style>{css}{extra}{css2}</style></head><body><div class="canvas">{body}{pill}
{l}{right_sk if mode=='sketch' else right}{sliders}{cubex or (cube_top if mode=='sketch' else cube)}{tabsx or (tabsk if mode=='sketch' else tabs)}</div></body></html>'''
def svg(x): return f'<svg style="position:absolute;inset:0" width="868" height="964">{x}</svg>'
def poly(pts,closed=True,extra=''):
    tag='polygon' if closed else 'polyline'
    return f'<{tag} points="{" ".join(f"{x},{y}" for x,y in pts)}" {G} {extra}/>'
def pts(P,c='#e9ecef'): return ''.join(pt(x,y,c) for x,y in P)
def dimh(x1,x2,y,lab,cls='lk',yo=-34):
    c=OR if cls in('lk','bad') else ('#8b939b' if cls=='ref' else TQ if cls=='live' else '#8b939b')
    s=f'<path d="M{x1} {y}V{y+yo-6}M{x2} {y}V{y+yo-6}" stroke="{c}" stroke-width="1.2"/><path d="M{x1+4} {y+yo}H{x2-4}" stroke="{c}" stroke-width="1.6"/>'
    s+=f'<path d="M{x1+4} {y+yo}l8-4v8zM{x2-4} {y+yo}l-8-4v8z" fill="{c}"/>'
    return s
def lab(x,y,txt,cls='lk',lock=True):
    lk=' 🔒' if (lock and cls in('lk','bad')) else (' 🔓' if (lock and cls=='un') else '')
    return f'<div class="cf {cls}" style="left:{x}px;top:{y}px;transform:translateX(-50%)">{txt}{lk}</div>'
NP='''<div class="npad"><div class="nh"><span>Width</span><b>20+5 <span style="color:#8b939b;font-weight:400">= 25.00 mm</span></b></div><div class="g">
<div class="k">7</div><div class="k">8</div><div class="k">9</div><div class="k op">÷</div><div class="k">⌫</div>
<div class="k">4</div><div class="k">5</div><div class="k">6</div><div class="k op">×</div><div class="k op">(</div>
<div class="k">1</div><div class="k">2</div><div class="k">3</div><div class="k op">−</div><div class="k op">)</div>
<div class="k">.</div><div class="k">0</div><div class="k nx">Next ⇥</div><div class="k op">+</div><div class="k">±</div>
</div><div class="g" style="margin-top:6px;grid-template-columns:1fr 1fr 3fr"><div class="k">.</div><div class="k">0</div><div class="k done" style="grid-column:auto">Done</div></div></div>'''
# number pad: final layout = math rows on top, bottom row . 0 wide Done (Next above Done)
NP='''<div class="npad"><div class="nh"><span>Width</span><b>20+5 <span style="color:#8b939b;font-weight:400">= 25.00</span></b></div><div class="g" style="grid-template-columns:repeat(4,1fr)">
<div class="k op">+</div><div class="k op">−</div><div class="k op">×</div><div class="k op">÷</div>
<div class="k">7</div><div class="k">8</div><div class="k">9</div><div class="k">⌫</div>
<div class="k">4</div><div class="k">5</div><div class="k">6</div><div class="k">±</div>
<div class="k">1</div><div class="k">2</div><div class="k">3</div><div class="k nx">Next ⇥</div>
<div class="k">.</div><div class="k">0</div><div class="k done" style="grid-column:span 2">Done</div>
</div></div>'''
R=[(220,330),(520,330),(520,560),(220,560)]
# ---- 6: open sketch thickened into a solid
th=14
s6=f'''<svg style="position:absolute;inset:0" width="868" height="964">
<g transform="translate(434,560)">{iso_grid_inner}
<path d="{surf}" fill="#cfd4d9" stroke="#9aa3ab" stroke-width="1.2" transform="translate({th},{th/2})"/>
<path d="{surf}" fill="#eef1f3" stroke="#9aa3ab" stroke-width="1.2"/>
<polyline points="{top}" fill="none" stroke="#2ec4c6" stroke-width="2"/>
</g>
<g transform="translate(150,830)" stroke-width="2.2"><path d="M0 0 L36 18" stroke="#e5534b"/><path d="M0 0 L-36 18" stroke="#57ab5a"/><path d="M0 0 L0 -40" stroke="#539bf5"/></g></svg>
<div class="dialog">
 <div class="row">Depth<div class="field">20.00 mm</div></div>
 <div class="row">Direction<div class="dirc"><div class="seg"><div class="sel">One side</div><div>Both</div></div><div class="flip">⇅</div></div></div>
 <div class="row">Thickness<div class="field act">2.00 mm</div></div>
 <div class="row">Result<div class="seg"><div style="color:#5d656c">Surface</div><div class="sel">Solid</div></div></div>
 <div class="dbtns"><div class="no">✗ Cancel</div><div class="ok">✓ OK</div></div>
</div>'''
pill6='<div class="pill"><b>Open sketch</b> · 2 mm thickness · makes a solid</div>'
# ---- 7: rectangle with number pad and math
s7=grid2d+svg(poly([(220,330),(420,330),(420,560),(220,560)],True,'stroke-dasharray="8 6" style="stroke:#2ec4c6"')+pts([(220,560),(420,330)],TQ))+lab(320,282,'W 20+5|','live',False).replace('class="cf live"','class="cf" style="border-color:#2ec4c6;color:#2ec4c6;left:320px;top:282px;transform:translateX(-50%)"')+lab(462,436,'H 40.00','lk')+'''<div class="dialog">
 <div class="row">Width<div class="field act">20+5</div></div>
 <div class="row">Height<div class="field">40.00 mm 🔒</div></div>
 <div class="row">Start X<div class="field">0.00 mm</div></div>
 <div class="row">Start Y<div class="field">0.00 mm</div></div>
 <div class="row">Type<div class="seg"><div class="sel">2-point corner</div><div>Center</div></div></div>
 <div class="dbtns"><div class="no">✗ Cancel</div><div class="ok">✓ OK</div></div>
</div>'''+NP
pill7='<div class="pill"><b>Width</b> · math is OK (20+5) · <b>Next</b> jumps to Height</div>'
# ---- 8: Dimension stays active, last label at the default spot, glyphs dimmed
P8=[(220,330),(520,330),(520,560),(220,560)]
def gl(x,y,t,dim=False): return f'<g class="{"gdim" if dim else ""}">'+glyph(x,y,t)+'</g>'
s8=grid2d+svg(poly(P8)+pts(P8)+dimh(220,520,330,'')+gl(370,580,'H',True)+gl(196,445,'V',True)+gl(544,445,'V',True)
 +f'<path d="M520 330 L560 330 M520 560 L560 560" stroke="#8b939b" stroke-width="1.2"/><path d="M572 336V554" stroke="{TQ}" stroke-width="1.6" stroke-dasharray="6 4"/>'
 +f'<path d="M520 336 V554" stroke="{TQ}" stroke-width="5" opacity=".35"/>')+lab(370,280,'300.00')+lab(612,432,'230.00','un',False).replace('class="cf un"','class="cf" style="border:1.5px dashed #2ec4c6;color:#2ec4c6;left:612px;top:432px;transform:translateX(-50%)"')+'''<div class="dialog">
 <div class="row">Value<div class="field act">230.00 mm</div></div>
 <div class="row">Precision<div class="field">0.01</div></div>
 <div class="row">Pick 1<div class="field">Line 2</div></div>
 <div class="row">Pick 2<div class="field" style="color:#5d656c">—</div></div>
 <div class="row">Type<div class="seg"><div class="sel">Driving</div><div>Reference</div></div></div>
 <div class="dbtns"><div class="no">✗ Cancel</div><div class="ok">✓ OK</div></div>
</div>'''
pill8='<div class="pill"><b>Dimension</b> stays on · tap the next line</div>'
# ---- 9: over-constraint: conflict orange, hint explains, OK greyed until resolved
s9=grid2d+svg(poly(P8)+pts(P8)+dimh(220,520,560,'',yo=40)+dimh(220,520,330,'','bad')
 +f'<path d="M220 330H520" stroke="{OR}" stroke-width="5" opacity=".45"/><path d="M220 560H520" stroke="{OR}" stroke-width="5" opacity=".45"/>'
 +gl(196,445,'V',True)+gl(544,445,'V',True))+lab(370,280,'320.00','bad',False)+lab(370,590,'300.00','bad')+'''<div class="dialog">
 <div class="row">Value<div class="field act">320.00 mm</div></div>
 <div class="row">Precision<div class="field">0.01</div></div>
 <div class="row">Pick 1<div class="field">Line 1</div></div>
 <div class="row">Type<div class="seg"><div class="sel">Driving</div><div>Reference</div></div></div>
 <div class="warn"><b>Over-constrained.</b> The width is already set by <b>300.00</b> on Line 3 (parallel, equal length). Change or remove one, or ✗ Cancel.</div>
 <div class="dbtns"><div class="no">✗ Cancel</div><div class="ok okdis">✓ OK</div></div>
</div>'''
pill9='<div class="pill" style="border-color:#ff8a3d"><b style="color:#ff8a3d">Over-constrained:</b> Line 3 already sets this</div>'
# ---- 10: empty-canvas tap after the last point: dialog shrinks to a pill, tool stays on
s10=grid2d+svg(poly([(220,330),(460,330),(460,520),(220,520)],True,'style="stroke:#2ec4c6"')+pts([(220,520),(460,330)],TQ)
 +'<circle cx="640" cy="720" r="26" fill="#ffffff10" stroke="#ffffff40" stroke-width="1.5"/><circle cx="640" cy="720" r="40" fill="none" stroke="#ffffff22" stroke-width="1.5"/>')+lab(340,282,'W 240.00','lk')+lab(500,412,'H 190.00','lk')+'''<div class="dlpill"><div class="no">✗</div><div class="ok">✓</div><div>⤢ Rectangle</div></div>'''
pill10='<div class="pill">Dialog shrank · <b>Rectangle</b> stays on</div>'
# ---- 11: Show constraints off: glyphs hidden
P11=[(200,300),(560,300),(560,420),(380,420),(380,620),(200,620)]
s11=grid2d+svg(poly(P11)+pts(P11))
pill11='<div class="pill press"><b>Show</b> · constraints hidden</div>'
# ---- 12: circle (Ø typed) + 3-point arc with R and sweep
s12=grid2d+svg(f'<circle cx="370" cy="470" r="90" {G}/>'+pt(370,470)
 +f'<path d="M370 470 L434 406" stroke="{OR}" stroke-width="1.5"/>'
 +f'<path d="M490 600 A120 120 0 0 1 650 600" stroke="{TQ}" stroke-width="2.6" fill="none"/>'+pts([(490,600),(650,600),(570,556)],TQ)
 +f'<path d="M570 680 L490 600 M570 680 L650 600" stroke="#8b939b" stroke-width="1.2" stroke-dasharray="4 4"/>')+lab(440,370,'Ø 180.00')+lab(570,510,'R 100.00','live',False).replace('class="cf live"','class="cf" style="border-color:#2ec4c6;color:#2ec4c6;left:570px;top:510px;transform:translateX(-50%)"')+lab(570,690,'∠ 106.26°','un',False).replace('class="cf un"','class="cf" style="border:1.5px dashed #2ec4c6;color:#2ec4c6;left:570px;top:690px;transform:translateX(-50%)"')+'''<div class="dialog">
 <div class="row">Radius<div class="field act">100.00 mm</div></div>
 <div class="row">Sweep<div class="field">106.26°</div></div>
 <div class="row">Start X<div class="field">80.00 mm</div></div>
 <div class="row">Start Y<div class="field">−90.00 mm</div></div>
 <div class="row">Type<div class="seg"><div class="sel">3-point</div><div style="color:#5d656c">Center</div><div style="color:#5d656c">Tangent</div></div></div>
 <div class="dbtns"><div class="no">✗ Cancel</div><div class="ok">✓ OK</div></div>
</div>'''
pill12='<div class="pill"><b>Arc</b> · drag the middle point to bend</div>'
# ---- 13: label styles: locked, unlocked, reference
s13=grid2d+svg(poly(P8)+pts(P8)+dimh(220,520,330,'')+dimh(220,520,560,'','ref',40)
 +f'<path d="M520 330 L580 330 M520 560 L580 560" stroke="#8b939b" stroke-width="1.2"/><path d="M572 336V554" stroke="#8b939b" stroke-width="1.6"/>')+lab(370,280,'300.00')+lab(612,432,'230.00','un')+lab(370,590,'(300.00)','ref',False)
pill13='<div class="pill"><b style="color:#ff8a3d">Locked</b> drives · <b>Unlocked</b> follows</div>'
# ---- 14: close an open shape by dragging an open end (loupe, snap, merge)
Q14=[(220,560),(220,330),(500,330),(500,520)]
s14=grid2d+svg(poly(Q14,False)+pts(Q14[1:3])
 +f'<circle cx="220" cy="560" r="14" fill="none" stroke="{OR}" stroke-width="2" stroke-dasharray="4 3"/>'+pt(220,560,OR)
 +f'<path d="M500 520 L262 556" stroke="{TQ}" stroke-width="2.4" stroke-dasharray="7 5"/>'
 +f'<circle cx="220" cy="560" r="26" fill="#2ec4c622" stroke="{TQ}" stroke-width="2.2"/>'
 +f'<circle cx="236" cy="562" r="8" fill="{TQ}"/>'
 +'<ellipse cx="248" cy="660" rx="34" ry="40" fill="#ffffff14" stroke="#ffffff40" stroke-width="1.5"/>'
 +f'<g transform="translate(330,690)"><circle r="56" fill="#1b1e21" stroke="{TQ}" stroke-width="2.5"/><circle r="26" fill="#2ec4c618" stroke="{TQ}" stroke-width="2.2"/><circle r="7" fill="{TQ}"/><text y="76" fill="#8b939b" font-size="11" text-anchor="middle" font-family="Inter">2× loupe</text></g>')+lab(360,282,'280.00','un')
pill14='<div class="pill"><b>Snap:</b> node · closes the shape · lift to merge</div>'
# ---- 15: sketch open in 3D view (rotated), still editable on its plane (redrawn 2026-12-06: Mode drop-down, live rails, lit 3D look)
I['split']='<path d="M12 3v18M4 7h5v10H4zM15 7h5v10h-5z"/>'
I['project']='<path d="M12 4v10M8 10l4 4 4-4M5 19h14"/>'
I['polygon']='<path d="M12 3l8 6-3 11H7L4 9z"/>'
I['modify']='<path d="M4 20V8a4 4 0 0 1 4-4h12M9 20v-8a3 3 0 0 1 3-3h8"/>'
def left_v2(mode,active):
    if mode=='sketch':
        tools=[('line','Line',False),('arc','Arc',False),('circle','Circle',False),('rect','Rectangle',False),
               ('dim','Dimension',False),('constrain','Constrain',False),('cons','Construct',False),
               ('glyph','Show cons.',True),('project','Project',False),('polygon','Shapes',False),('modify','Modify',False)]
        m='<div class="mlabel">Mode</div><div class="mdd">Sketch<i></i></div>'
    else:
        tools=[('ext','Extrude',False),('rev','Revolve',False),('fil','Fillet',False),('cha','Chamfer',False),
               ('hole','Hole',False),('bool','Boolean',False),('split','Split',False),('shell','Shell',False),('pat','Pattern',False)]
        m='<div class="mlabel">Mode</div><div class="mdd">Part<i></i></div>'
    def _btn(k,l,def_on):
        on=(l==active) or (def_on and active!='none')
        off=(mode=='part' and l in ('Shell','Pattern'))
        fly='<i class="flyc"></i>' if l in ('Shapes','Modify') else ''
        cls=' on' if on else (' off' if off else '')
        return f'<div class="btn{cls}" style="position:relative">{ic(I[k])}{l}{fly}</div>'
    b=''.join(_btn(k,l,d) for k,l,d in tools)
    return f'<div class="rail l">{m}{b}<div class="spacer"></div><div class="sep"></div>{btn("feat","Features")}</div>'

right_v2_part=right.replace('<div class="btn"><svg viewBox="0 0 24 24"><path d="M5 3l12 8','<div class="btn on"><svg viewBox="0 0 24 24"><path d="M5 3l12 8',1)
right_v2_sk=right_sk.replace('<div class="btn"><svg viewBox="0 0 24 24"><path d="M5 3l12 8','<div class="btn on"><svg viewBox="0 0 24 24"><path d="M5 3l12 8',1)

def pg15_16(body,active,pill,mode='sketch',cubex=None,tabsx=None,select_on=True):
    l=left_v2(mode,active)
    if select_on:
        r=right_v2_sk if mode=='sketch' else right_v2_part
    else:
        r=right_sk if mode=='sketch' else right
    bg_css='.canvas{background:radial-gradient(ellipse at 50% 38%, #2a3036 0%, #1f2327 55%, #17191c 100%)!important}'
    return f'''<!doctype html><html><head><meta charset="utf-8"><style>{css}{extra}{bg_css}</style></head><body><div class="canvas">{body}{pill}
{l}{r}{sliders}{cubex or (cube_top if mode=='sketch' else cube)}{tabsx or (tabsk if mode=='sketch' else tabs)}</div></body></html>'''

grid3d_lines=[]
for i in range(-6,7):
    op=max(0.15, 0.7 - abs(i)*0.08)
    x0,y0=-300+i*25, i*12.5
    grid3d_lines.append(f'<path d="M{i*50 - 300} {i*25} L{i*50 + 300} {i*25 - 300}" stroke="#3a4148" stroke-opacity="{op:.2f}"/>')
s15=f'''<svg style="position:absolute;inset:0" width="868" height="964"><g transform="translate(434,520)">
<path d="M-320 0 L0 -160 L320 0 L0 160 Z" fill="#2ec4c608" stroke="#3a4148" stroke-opacity=".5"/>
<path d="M-260 130 L260 -130" stroke="#e5534b66" stroke-width="1.4"/><path d="M-260 -130 L260 130" stroke="#57ab5a66" stroke-width="1.4"/>
<path d="M-150 0 L0 -75 L150 0 L0 75 Z" fill="#2ec4c622" stroke="#e9ecef" stroke-width="2.6"/>
{pt(-150,0)}{pt(0,-75)}{pt(150,0)}{pt(0,75)}
<ellipse cx="0" cy="0" rx="50" ry="25" fill="none" stroke="#e9ecef" stroke-width="2.4"/>
<text x="-280" y="-8" fill="#8b939b" font-size="11" font-family="Inter">XY plane</text></g>
<g transform="translate(150,830)" stroke-width="2.2"><path d="M0 0 L36 18" stroke="#e5534b"/><path d="M0 0 L-36 18" stroke="#57ab5a"/><path d="M0 0 L0 -40" stroke="#539bf5"/></g></svg>'''
pill15='<div class="pill">Bracket · <b>Sketch 1</b> · 3D view</div>'
# ---- 16: Part mode: New sketch on a selected face or base plane (lit solid look, Add plane… queued)
s16=f'''<svg style="position:absolute;inset:0" width="868" height="964">
<defs><filter id="cs16" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="10"/></filter></defs>
<g transform="translate(434,540)" stroke-linejoin="round">
<path d="M-280 0 L0 -140 L280 0 L0 140 Z" fill="none" stroke="#3a4148" stroke-opacity=".55"/>
<path d="M-260 130 L260 -130" stroke="#e5534b55" stroke-width="1.4"/><path d="M-260 -130 L260 130" stroke="#57ab5a55" stroke-width="1.4"/>
<path d="M-152 44 L0 119 L152 44 L0 -31 Z" fill="#000" opacity=".45" filter="url(#cs16)"/>
<path d="M-150 0 L0 75 L0 115 L-150 40 Z" fill="#8c9298" stroke="#22272b" stroke-width="1.1"/>
<path d="M150 0 L0 75 L0 115 L150 40 Z" fill="#70767c" stroke="#22272b" stroke-width="1.1"/>
<path d="M-150 0 L0 -75 L150 0 L0 75 Z" fill="#b7bdc3" stroke="#22272b" stroke-width="1.1"/>
<path d="M-150 0 L0 -75 L150 0 L0 75 Z" fill="#2ec4c633" stroke="#2ec4c6" stroke-width="2.2"/>
</g>
<g transform="translate(150,830)" stroke-width="2.2"><path d="M0 0 L36 18" stroke="#e5534b"/><path d="M0 0 L-36 18" stroke="#57ab5a"/><path d="M0 0 L0 -40" stroke="#539bf5"/></g></svg>
<div class="dialog">
 <div class="row">Plane<div class="seg"><div class="sel">Selected face</div><div>Add plane…</div></div></div>
 <div class="row">Base<div class="seg"><div>XY</div><div>XZ</div><div>YZ</div></div></div>
 <div class="dbtns"><div class="no">✗ Cancel</div><div class="ok">✓ OK</div></div>
</div>'''
pill16='<div class="pill"><b>New sketch</b> · on the selected top face</div>'
out.update({
'sketch-6-extrude-open-thicken-v1':pg(s6,'Extrude',pill6,mode='part'),
'sketch-7-number-pad-math-v1':pg(s7,'Rectangle',pill7,shift=120),
'sketch-8-dimension-stays-on-v1':pg(s8,'Dimension',pill8,shift=110),
'sketch-9-over-constraint-v1':pg(s9,'Dimension',pill9,shift=110),
'sketch-10-empty-tap-pill-v1':pg(s10,'Rectangle',pill10,shift=110),
'sketch-11-show-constraints-off-v1':pg(s11,'Line',pill11,showcons=False),
'sketch-12-circle-arc-v1':pg(s12,'Arc',pill12,shift=60),
'sketch-13-dimension-label-styles-v1':pg(s13,'Dimension',pill13,shift=110),
'sketch-14-close-gap-drag-v1':pg(s14,'none',pill14),
'sketch-15-sketch-in-3d-view-v1':pg15_16(s15,'Select',pill15,cubex=cube),
'sketch-16-new-sketch-on-face-v1':pg15_16(s16,'none',pill16,mode='part',select_on=False),
})
SHOWMENU='''<div style="position:absolute;right:84px;top:470px;width:200px;background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:6px;box-shadow:0 8px 22px #000a;font-size:12.5px">
 <div style="padding:6px 10px 4px;font-size:10.5px;color:var(--dim);font-weight:600;letter-spacing:.04em">SHOW</div>
 <div style="height:40px;display:flex;align-items:center;gap:10px;padding:0 10px;border-radius:9px"><span style="width:18px;height:18px;border-radius:5px;background:var(--tq);color:#0d1f20;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700">✓</span>Sketch dimensions</div>
 <div style="height:40px;display:flex;align-items:center;gap:10px;padding:0 10px;border-radius:9px;background:var(--panel2)"><span style="width:18px;height:18px;border-radius:5px;border:1.5px solid #6f777e"></span>Constraints</div>
</div>'''
SHOWBTN='<div class="btn"><svg viewBox="0 0 24 24"><path d="M3 12s3-6 9-6 9 6 9 6-3 6-9 6-9-6-9-6z"/><circle cx="12" cy="12" r="2.5"/></svg>Show</div>'
k11='sketch-11-show-constraints-off-v1'
assert SHOWBTN in out[k11]
out[k11]=out[k11].replace(SHOWBTN,SHOWBTN.replace('class="btn"','class="btn on"')).replace('</div></body></html>','<style>.slider.r{display:none}</style>'+SHOWMENU+'</div></body></html>')
for k,v in out.items(): open(os.path.join(HERE,f'{k}.html'),'w').write(v)
print(len(out),'pages')
