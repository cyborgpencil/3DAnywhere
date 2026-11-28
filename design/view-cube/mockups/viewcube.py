# 3DAnywhere — View cube + top rail, M1 Thumb Rails, inner screen (2256x2504, held upright like a book). DESIGN ONLY.
# Reuses ../../sketch/mockups/sketch.py and the shared ../../mockup-kit helpers. One frame.
import os, sys, math
VH=os.path.dirname(os.path.abspath(__file__)); SKP=os.path.join(VH,'..','..','sketch','mockups','sketch.py')
sys.path.insert(0,os.path.join(VH,'..','..','mockup-kit'))
__file__=SKP; exec(open(SKP).read()); __file__=os.path.join(VH,'viewcube.py'); os.chdir(VH)
from common import viewcube
css+=f"""
.call{{position:absolute;left:386px;top:362px;width:286px;height:440px;border-radius:16px;background:{t['popbg']};border:1.5px solid {ACC};box-shadow:0 18px 50px #000c;z-index:16;padding:10px 12px;font-size:11px}}
.call .hd{{display:flex;align-items:center;gap:7px;font:800 12.5px Inter;color:{t['text']}}} .call .hd span{{margin-left:auto;font:700 10.5px Inter;color:{OR};border:1px solid {OR};border-radius:9px;padding:1px 7px}}
.lb{{position:absolute;font:600 10.5px Inter;color:{t['text']};white-space:nowrap;z-index:18}} .lb b{{color:{ACC}}} .lb.o b{{color:{OR}}}
.opts{{position:absolute;left:10px;right:10px;top:296px;display:grid;grid-template-columns:1fr 1fr 1fr;gap:5px}}
.nb{{position:absolute;width:18px;height:18px;border-radius:50%;color:#0b0d0f;font:800 11px Inter;display:flex;align-items:center;justify-content:center;z-index:19;box-shadow:0 0 0 2px #0b0d0f}}
.leg{{position:absolute;left:12px;right:8px;top:238px;display:grid;grid-template-columns:1fr 1fr;gap:3px 6px;font-size:10px;color:{t['text']}}} .leg div{{display:flex;align-items:center;gap:5px;white-space:nowrap}} .leg i{{width:15px;height:15px;border-radius:50%;font:800 9.5px Inter;font-style:normal;color:#0b0d0f;display:flex;align-items:center;justify-content:center;flex:none}}
.opt{{height:34px;border-radius:9px;background:{t['panel']};border:1px solid {t['line']};display:flex;align-items:center;gap:5px;padding:0 5px;font:600 10px Inter;line-height:1.2;color:{t['text']};position:relative}}
.opt i{{flex:none;width:20px;height:20px;border-radius:6px;background:#ffffff0d;display:flex;align-items:center;justify-content:center;font-style:normal;font:700 13px Inter;color:{ACC}}}
.opt.tg2 em{{position:absolute;right:5px;top:3px;font-style:normal;font:700 8px Inter;color:{OR}}}
.fn{{position:absolute;left:12px;right:12px;bottom:9px;font-size:10px;line-height:1.35;color:{t['mute']}}} .fn b{{color:{OR}}}
"""
# --- canvas: the sketch so far, seen from the top
h=svg(d,existing(['line','node']),o=(OX,OY))
# --- shared chrome (mockup-kit/chrome.py): tappable top rail, view cube cluster below the top zone, left rail
h+=top(d,'<b>bracket.3da</b> › <b>Sketch 1</b>','SKETCH')+inputs(d,False)+lrail(d)+rrail(d,'')
h+='<div class="hint">No tool · one finger orbits · tap a node to select it · the view cube does the rest</div>'
CS=64                          # reference size for the 3x callout cube
X0,Y0,X1,Y1=VC['x']-146,VC['y']-5,VC['x']+VC['s']+5,VC['y']+VC['s']+3
h+=(f'<svg class="vp" width="752" height="835" style="z-index:15"><rect x="{X0}" y="{Y0}" width="{X1-X0}" height="{Y1-Y0}" rx="10" fill="none" stroke="{ACC}" stroke-width="1.5" stroke-dasharray="5 4"/>'
    f'<line x1="{X0}" y1="{Y1}" x2="386" y2="362" stroke="{ACC}" stroke-width="1.2" stroke-dasharray="5 4"/><line x1="{X1}" y1="{Y1}" x2="672" y2="362" stroke="{ACC}" stroke-width="1.2" stroke-dasharray="5 4"/></svg>')
# --- callout: the cube at 3x with every option labelled
BS=3*CS; bx,by=386+(286-BS)/2,362+36         # big cube top-left (page coords)
c=f'<div class="call"><div class="hd">{ic("cube",15,ACC)} View cube · 3× detail<span>DETAIL</span></div>'
c+=f'<div style="position:absolute;left:{bx-386}px;top:{by-362}px">{viewcube(BS,t)}</div>'
# hotspots on the big cube (page coords → callout coords)
s=BS/52; ccx,ccy=bx+BS/2,by+BS/2+BS*0.05+8*s
def iso_(x,y,z): return (ccx+(x-y)*0.866*s*0.95, ccy+(x+y)*0.5*s*0.95-z*s*0.95)
top_c=iso_(0,0,14); edge=iso_(14,0,14); edge=((iso_(14,-14,14)[0]+iso_(14,14,14)[0])/2,(iso_(14,-14,14)[1]+iso_(14,14,14)[1])/2); corner=iso_(14,14,14)
face=[iso_(-14,-14,14),iso_(14,-14,14),iso_(14,14,14),iso_(-14,14,14)]
sv=f'<svg width="286" height="440" style="position:absolute;left:0;top:0;pointer-events:none">'
L=lambda p: (p[0]-386,p[1]-362)
sv+=f'<polygon points="{" ".join(f"{L(p)[0]},{L(p)[1]}" for p in face)}" fill="{ACC}" fill-opacity=".22" stroke="{ACC}" stroke-width="2"/>'
for p,col in ((edge,OR),(corner,OR)):
    q=L(p); sv+=f'<circle cx="{q[0]}" cy="{q[1]}" r="7" fill="{col}" fill-opacity=".35" stroke="{col}" stroke-width="2"/>'
def lead(p,lx,ly,col=ACC):
    q=L(p); return f'<line x1="{q[0]}" y1="{q[1]}" x2="{lx}" y2="{ly}" stroke="{col}" stroke-width="1"/>'
# roll arrows + home around the big cube
sv+=f'<path d="M40 112 A80 80 0 0 1 84 46" fill="none" stroke="{ACC}" stroke-width="2.4" marker-end="url(#rl)"/><path d="M246 112 A80 80 0 0 0 202 46" fill="none" stroke="{ACC}" stroke-width="2.4" marker-end="url(#rl)"/>'
sv+=f'<defs><marker id="rl" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L10 5L0 10z" fill="{ACC}"/></marker></defs>'
sv+=f'<path d="M62 226 C 30 236, 26 196, 44 186" fill="none" stroke="{t["mute"]}" stroke-width="1.6" stroke-dasharray="4 3" marker-end="url(#rl)"/>'
sv+='</svg>'
c+=sv
def nb(p,n,col):
    q=L(p); return f'<div class="nb" style="left:{q[0]-9}px;top:{q[1]-9}px;background:{col}">{n}</div>'
c+=nb(iso_(-9,-9,14),1,ACC)+nb(edge,2,OR)+nb(corner,3,OR)+'<div class="nb" style="left:44px;top:214px;background:#8a9099">4</div><div class="nb" style="left:26px;top:58px;background:'+ACC+'">5</div><div class="nb" style="left:232px;top:58px;background:'+ACC+'">5</div>'
leg=[('1','<b>Tap a face</b> → that view',ACC),('2','<b>Tap an edge</b> → 45°',OR),('3','<b>Tap a corner</b> → iso view',OR),('4','<b>Drag the cube</b> → orbit','#8a9099'),('5','<b>↺ ↻</b> Roll 90°',ACC),(ic('home',10,'#00231f'),'<b>Home</b> → home view',ACC)]
c+='<div class="leg">'+''.join(f'<div><i style="background:{col}">{n}</i>{tx}</div>' for n,tx,col in leg)+'</div>'
opts=[('⤢','Fit all',''),('±','Zoom +/−',''),(ic('pan',12,ACC),'Pan',''),(ic('cube',12,ACC),'Persp / <b style="color:'+OR+'">Ortho</b>',''),(ic('eye',12,ACC),'Look at sketch',''),(ic('home',12,ACC),'Home','')]
c+='<div class="opts">'+''.join(f'<div class="opt{" tg2" if tg else ""}"><i>{g}</i><span>{n}</span>'+(f'<em>{tg}</em>' if tg else '')+'</div>' for g,n,tg in opts)+'</div>'
c+=('<div class="fn">Look at = view normal to the sketch plane. '
    'The cube sits on the right just below the top zone (y ≥ 209 dp · 626 px), right of the fold, in thumb reach. The top rail is tappable: mode menu, Outliner, constraint icons.</div></div>')
h+=c
F=[]; F.append(('view-cube-top-rail',frame(d,h)))
body=''.join(f'<div class="frame" id="f{i+1}" data-slug="vc-{i+1:02d}-{s_}" style="width:752px;height:835px">{html}</div>' for i,(s_,html) in enumerate(F))
open(os.path.join(VH,'view-cube.html'),'w').write(f'<!doctype html><html><head><meta charset="utf-8"><style>{base_css(t)}{css}</style></head><body>{body}</body></html>')
print(len(F))
