# 3DAnywhere — Desktop sketch view (2560x1600 CSS at 100% scaling). DESIGN ONLY.
# Shared helpers live in ../../mockup-kit (base.py, common.py, chrome.py, render.py).
# One app: same tools and commands as the inner-screen frames; only placement changes (DESIGN.md §4).
import math, os, sys
KIT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..','mockup-kit'); sys.path.insert(0,KIT)
ACC='#1fd1c1'; OR='#ff9145'; GEO='#dde5ec'
_src=open(os.path.join(KIT,'base.py')).read().replace('#ffb020',ACC).replace('#5cc8ff',ACC).replace("onacc='#1d1400'","onacc='#00231f'")
exec(_src)
exec(open(os.path.join(KIT,'chrome.py')).read())
d=dict(W=2560,H=1600,desk=True,railw=0,uy=0,ly=0,popx=0,popy=0,popw=320,ppm=5,
       rect=((0,0),(0,0)),circ=((0,0),0),arc=((0,0),(0,0)),iso=(0,0,0),name='desktop')
css+=f"""
.desk .top{{height:40px;padding:0 16px;gap:8px;background:{t['panel']}f2;border-bottom:1px solid {t['line']};z-index:12;white-space:nowrap}}
.desk .top .crumb{{font-size:13.5px;max-width:720px}}
.desk .tr{{height:28px;padding:0 10px;font:600 12px Inter}}
.desk .tr.ic{{width:28px;padding:0}}
.desk .tr.mode{{font:800 12px Inter}}
.tbar{{position:absolute;left:0;right:0;top:40px;height:52px;display:flex;align-items:center;gap:4px;padding:0 12px;
      background:{t['panel']}f2;border-bottom:1px solid {t['line']};z-index:12;white-space:nowrap}}
.tbar .grp{{display:flex;align-items:center;gap:3px}}
.tbar .div{{width:1px;height:28px;background:{t['line']};margin:0 8px}}
.tb{{height:40px;border-radius:9px;display:flex;align-items:center;gap:7px;padding:0 10px;font:600 12.5px Inter;color:{t['mute']};position:relative}}
.tb:hover{{background:#2a2e34}}
.tb kbd{{margin-left:2px;font:600 10px Inter;padding:1px 5px;border-radius:4px;border:1px solid currentColor;opacity:.7}}
.tb.big{{height:42px;padding:0 14px;background:{ACC};color:#00231f;font-weight:800;font-size:13px;
        box-shadow:0 0 0 3px {ACC}44,0 0 22px {ACC}66}}
.tb.big kbd{{border-color:#00231f;opacity:.8}}
.tb .dot{{position:absolute;top:5px;right:6px;width:7px;height:7px;border-radius:50%;background:#5cf07c;box-shadow:0 0 6px #5cf07c}}
.desk .hint,.desk .toast{{top:102px;max-width:640px;white-space:normal;text-align:center;line-height:1.35}}
.desk .hint b{{color:{OR}}}
.vb{{position:absolute;width:26px;height:26px;border-radius:7px;background:{t['panel']}ee;border:1px solid {t['line']};
    display:flex;align-items:center;justify-content:center;color:{t['text']};font:700 12px Inter;z-index:9}}
.vb.on{{border-color:{ACC};color:{ACC};background:{ACC}1f}}
.vcube{{position:absolute;z-index:9}}
"""
SNAP='#5cf07c'; mute=t['mute']
OX,OY=920,1080
def P(X,Y): return (OX+X*d['ppm'], OY-Y*d['ppm'])
NODE=P(25,85); LQ=[P(-55,105),P(-15,105),P(-15,75),P(-70,75)]; PTS4=' '.join(f'{x},{y}' for x,y in LQ)
R0,R1=P(0,0),P(60,40)
CR=15*d['ppm']; AS,AE=P(65,75),P(107,75)
AR=42/(2*math.sin(math.radians(60)))*d['ppm']
ASAG=AR*(1-math.cos(math.radians(60))); AM=((AS[0]+AE[0])/2, AS[1]-ASAG)
def txt(x,y,s,col=None,anchor='middle',size=13,w=600):
    return f'<text x="{x}" y="{y}" text-anchor="{anchor}" font-size="{size}" font-weight="{w}" fill="{col or mute}" font-family="Inter">{s}</text>'
def tag(x,y,s,col):
    wdt=len(s)*7.2+20
    return f'<rect x="{x-wdt/2}" y="{y-13}" width="{wdt}" height="26" rx="13" fill="{t["panel"]}" stroke="{col}"/>'+txt(x,y+5,s,col,size=12,w=700)
def node(x,y,kind='',label=None,lx=10,ly=-16):
    g=f'<circle cx="{x}" cy="{y}" r="11" fill="{ACC}" fill-opacity=".18"/><circle cx="{x}" cy="{y}" r="6.5" fill="{ACC}" stroke="#0b0d0f" stroke-width="2"/>'
    if label:
        w=len(label)*7.2+16; bx=x+lx if lx>=0 else x+lx-w
        g+=f'<rect x="{bx}" y="{y+ly-11}" width="{w}" height="22" rx="11" fill="#0d0e10" stroke="{ACC}" stroke-width="1"/><text x="{bx+w/2}" y="{y+ly+5}" text-anchor="middle" font-size="12" font-weight="700" fill="{ACC}" font-family="Inter">{label}</text>'
    return g
def existing(items,closed=False):
    o=''
    if 'rect' in items:
        (x0,y0),(x1,y1)=R0,R1
        o+=f'<rect x="{x0}" y="{y1}" width="{x1-x0}" height="{y0-y1}" fill="{ACC}" fill-opacity="{.20 if closed else .06}" stroke="{GEO}" stroke-width="2.6"/>'
        for p in (R0,R1,(x1,y0),(x0,y1)): o+=node(*p,'corner')
        o+=txt((x0+x1)/2,y0+22,'60',OR,size=13)+txt(x1+16,(y0+y1)/2+4,'40',OR,anchor='start',size=13)
        if closed: o+=tag((x0+x1)/2,(y0+y1)/2,'Profile 1 · closed',ACC)
    if 'circle' in items:
        cx,cy=NODE
        o+=f'<circle cx="{cx}" cy="{cy}" r="{CR}" fill="{ACC}" fill-opacity="{.20 if closed else .06}" stroke="{GEO}" stroke-width="2.6"/>'
        o+=txt(cx,cy+CR+20,'Ø 30',OR,size=13)
        if closed: o+=tag(cx,cy-CR-20,'Profile 2 · closed',ACC)
    if 'node' in items:
        o+=node(*NODE,'start')+txt(NODE[0],NODE[1]+26,'Node 1',ACC,'middle',12,700)
    if 'line' in items:
        o+=f'<polygon points="{PTS4}" fill="{ACC}" fill-opacity="{.20 if closed else .06}" stroke="{GEO}" stroke-width="2.6"/>'
        for p in LQ: o+=node(*p)
        A_,B_,C_,D_=LQ
        o+=txt((A_[0]+B_[0])/2,A_[1]-16,'40',mute,size=13)+txt(B_[0]+14,(B_[1]+C_[1])/2+4,'30',OR,'start',size=13)
        o+=txt((C_[0]+D_[0])/2,D_[1]+24,'55',mute,size=13)+txt((A_[0]+D_[0])/2-12,(A_[1]+D_[1])/2+4,'33.54',OR,'end',size=13)
        if closed: o+=tag((A_[0]+C_[0])/2,(A_[1]+C_[1])/2,'Profile 3',ACC)
    if 'arc' in items:
        o+=f'<path d="M{AS[0]} {AS[1]} A{AR} {AR} 0 0 1 {AE[0]} {AE[1]}" fill="none" stroke="{GEO}" stroke-width="2.6"/>'+node(*AS,'corner')+node(*AE,'corner')
        o+=txt(AM[0],AM[1]-14,'R 24.25',OR,size=13)
        if closed: o+=txt(AM[0],AS[1]+44,'Arc 1 · open path',mute,'middle',12,500)
    return o
def dtop(crumb,view='Top · Ortho'):
    o=(f'<div class="top"><div class="crumb">{crumb}</div><div style="margin-left:auto;display:flex;gap:6px;align-items:center">'
       f'<div class="tr ic">{ic("layers",14)}</div>'
       f'<div class="tr ic on">{ic("constraint",14)}</div>'
       f'<div class="tr">{ic("eye",13)} {view}</div>'
       f'<div class="tr mode">SKETCH<span class="cv">▾</span></div>'
       f'<div class="tr">{ic("move",13)} MMB orbit · Wheel zoom · Shift+MMB pan</div>'
       f'</div></div>')
    return o
def cubecluster():
    x,y,s=2408,108,64
    o=f'<div class="vcube" style="left:{x}px;top:{y}px">{viewcube(s,t,"TOP")}</div>'
    r1=[('↺',''),(ic('home',14),''),('↻',''),('⤢',''),('+','')]
    r2=[('−',''),(ic('pan',14),''),(ic('cube',14),'on'),(ic('eye',14),''),('','x')]
    for row,yy in ((r1,y),(r2,y+30)):
        for i,(g,c) in enumerate(row):
            if c=='x': continue
            o+=f'<div class="vb {c}" style="left:{x-150+i*29}px;top:{yy}px">{g}</div>'
    return o
def tb(icn,lab,key='',cls='',dot=False):
    k=f'<kbd>{key}</kbd>' if key else ''
    dhtml=f'<i class="dot"></i>' if dot else ''
    return f'<div class="tb {cls}">{ic(icn,20)}<span>{lab}</span>{k}{dhtml}</div>'
def toolbar(extrude=False):
    o='<div class="tbar">'
    o+='<div class="grp">'+tb('line','Line','L')+tb('rect','Rect','R')+tb('circle','Circle','C')+tb('point','Node','N')+tb('arc','Arc','A')+tb('spline','Spline')+tb('dim','Dimension','D')+tb('constraint','Constrain')+'</div>'
    o+='<div class="div"></div>'
    o+='<div class="grp">'+tb('construct','Construct')+'</div>'
    o+='<div class="div"></div>'
    o+='<div class="grp">'+tb('check','Finish sketch','','')+tb('grid','Snap','',dot=True)+tb('undo','Undo','Ctrl+Z')+tb('redo','Redo','Ctrl+Y')+tb('menu','More')+'</div>'
    if extrude:
        o+='<div class="div"></div><div class="grp">'+tb('extrude','Extrude','E','big')+'</div>'
    o+='</div>'
    return o
ORIG=f'<circle cx="{OX}" cy="{OY}" r="6" fill="none" stroke="{mute}" stroke-width="1.6"/>'+txt(OX+10,OY+22,'Origin',mute,'start',12,500)
h=svg(d,existing(['rect','circle','node','line','arc'],closed=True)+ORIG,o=(OX,OY))
h+=dtop('<b>bracket.3da</b> › <b>Sketch 1</b>')+toolbar(extrude=True)+cubecluster()
h+=f'<div class="hint">Sketch 1 ready · 3 closed profiles · click <b>Extrude</b> or press E</div>'
html=frame(d,h)
out=os.path.dirname(os.path.abspath(__file__))
body=f'<div class="frame" id="f1" data-slug="desk-01-sketch-main" style="width:2560px;height:1600px">{html}</div>'
open(os.path.join(out,'desktop.html'),'w').write(f'<!doctype html><html><head><meta charset="utf-8"><style>{base_css(t)}{css}</style></head><body>{body}</body></html>')
print('wrote', os.path.join(out,'desktop.html'))
