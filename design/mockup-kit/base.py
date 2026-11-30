# 3DAnywhere v4 — 2D tool flows (Rectangle, Circle/Arc) in M1 Thumb Rails. DESIGN ONLY.
import math, sys
from common import *
P['dock']='M4 5h16v14H4zM14 5v14'; P['collapse']='M6 15l6-6 6 6'; P['lock']='M7 11V8a5 5 0 0 1 10 0v3M5 11h14v9H5z'
P['kbd']='M3 7h18v10H3zM6 10h.01M9 10h.01M12 10h.01M15 10h.01M18 10h.01M7 14h10'
P['pen']='M4 20l3-1 12-12-2-2L5 17zM15 5l2 2'
t=dict(bg='#141619',canvas='radial-gradient(ellipse at 55% 45%,#262a30 0%,#16181b 75%)',panel='#1f2226',line='#353a41',text='#ecedef',mute='#8d939b',
     acc='#ffb020',onacc='#1d1400',sk='#5cc8ff',gmin='#272b30',gmaj='#3b4148',pl='#8a94a2',b1='#d6dae0',b2='#9aa2ad',b3='#737b86',bedge='#262a30',
     popbg='rgba(31,34,38,.97)',popline='#41474f',dim='#9aa3ad',vc1='#3a3f46',vc2='#2c3036',vc3='#24282d',rad=12,inp='#14161a')
GREEN='#1fa34a'; RED='#d33a3a'
MOB=dict(name='mobile',W=752,H=835,desk=False,railw=64,uy=262,ly=428,popx=84,popy=410,popw=212,ppm=4,
         rect=((400,420),(640,260)), circ=((420,290),80), arc=((560,330),(720,330)), iso=(500,450,3.3))
DSK=dict(name='desktop',W=1280,H=800,desk=True,railw=168,uy=208,ly=412,popx=190,popy=412,popw=290,ppm=5,
         rect=((560,560),(860,360)), circ=((640,400),100), arc=((820,450),(1020,450)), iso=(700,470,4.3))
css=f"""
.top{{position:absolute;left:0;top:0;right:0;height:44px;display:flex;align-items:center;gap:10px;padding:0 14px;background:linear-gradient(#0d0e10ee,#0d0e1000);z-index:5}}
.crumb{{font-size:13px;color:{t['mute']}}} .crumb b{{color:{t['text']};font-weight:600}}
.badge{{font:700 11px Inter;letter-spacing:1.2px;padding:5px 10px;border-radius:20px;border:1px solid}}
.stat{{font-size:11px;color:{t['mute']};display:flex;align-items:center;gap:5px;padding:4px 9px;border-radius:14px;background:#0d0e10aa;border:1px solid {t['line']}}}
.stat b{{color:{t['text']};font-weight:600}}
.rail{{position:absolute;background:{t['panel']}ee;border:1px solid {t['line']};border-radius:16px;padding:5px;display:flex;flex-direction:column;gap:4px;z-index:6;box-shadow:0 8px 24px #0008}}
.rb{{height:48px;border-radius:11px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;font-size:9.5px;color:{t['mute']};position:relative}}
.rb.on{{background:{t['acc']};color:{t['onacc']};font-weight:700}} .rb.sk{{background:{t['sk']}26;color:{t['sk']};outline:1.5px solid {t['sk']}}}
.rb.fin{{color:{t['sk']}}}
.rb.big{{height:66px;background:{t['acc']};color:{t['onacc']};font-weight:800;font-size:11px;box-shadow:0 0 0 3px {t['acc']}44,0 0 22px {t['acc']}88}}
.rb.dimd{{opacity:.45}}
.mob .rb{{height:46px}} .mob .rb.big{{height:60px}}
.desk .rb{{flex-direction:row;justify-content:flex-start;gap:10px;padding:0 10px;font-size:12.5px;height:42px}}
.desk .rb.big{{height:56px;font-size:13.5px}}
.rb kbd{{margin-left:auto;font:600 10px Inter;padding:2px 6px;border-radius:4px;border:1px solid currentColor;opacity:.75}}
.sep{{height:1px;background:{t['line']};margin:4px 8px}}
.hint{{position:absolute;top:50px;left:50%;transform:translateX(-50%);background:{t['panel']};border:1px solid {t['line']};padding:7px 14px;border-radius:20px;font-size:12.5px;z-index:5;white-space:nowrap}}
.hint b{{color:{t['acc']}}}
.inrow{{position:absolute;top:92px;left:50%;transform:translateX(-50%);display:flex;gap:8px;z-index:5;white-space:nowrap}}
.crease{{position:absolute;top:0;bottom:0;left:376px;width:0;border-left:1px dashed #ff4fd855;z-index:4}}
.crease span{{position:absolute;left:84px;top:-9px;font-size:9px;color:#ff4fd8aa;background:#0008;padding:1px 5px;border-radius:4px}}
.toast{{position:absolute;top:50px;left:50%;transform:translateX(-50%);background:{GREEN};color:#fff;padding:7px 16px;border-radius:20px;font:600 13px Inter;z-index:7;display:flex;gap:6px;align-items:center;white-space:nowrap}}
.vc{{position:absolute;top:46px;z-index:5}}
.pop{{position:absolute;background:{t['popbg']};border:1px solid {t['popline']};border-radius:12px;box-shadow:0 14px 40px rgba(0,0,0,.55);padding:8px 10px 10px;font-size:12px;z-index:20}}
.pop-act{{display:flex;gap:8px}}
.pop-act button{{flex:1;display:flex;align-items:center;justify-content:center;gap:6px;height:36px;border:0;border-radius:8px;font:700 13px Inter;color:#fff}}
.pop-act .ok{{background:{GREEN}}} .pop-act .no{{background:{RED}}}
.pop-act .ok.glow{{box-shadow:0 0 0 3px #1fa34a55,0 0 16px #1fa34a}}
.pop-act kbd{{font:600 9.5px Inter;border:1px solid #fff9;border-radius:4px;padding:1px 4px;opacity:.85}}
.pop-h{{display:flex;align-items:center;gap:7px;margin:8px 0 2px;color:{t['text']};font-size:13px}}
.pop-h .grip{{color:{t['mute']};letter-spacing:-2px;font-size:11px}} .pop-h .tools{{margin-left:auto;display:flex;gap:8px;color:{t['mute']}}}
.pop-sec{{font-size:9.5px;letter-spacing:1.4px;color:{t['mute']};margin:7px 0 3px;font-weight:700}}
.fld{{display:flex;align-items:center;justify-content:space-between;margin:3px 0}}
.fld label{{color:{t['mute']};font-size:12px}}
.inp{{width:96px;height:27px;border-radius:5px;background:{t['inp']};border:1px solid {t['line']};display:flex;align-items:center;padding:0 7px;font:600 13px Inter;color:{t['text']}}}
.desk .inp{{width:128px}}
.inp span{{margin-left:auto;color:{t['mute']};font-weight:500;font-size:11px}}
.inp.on{{border-color:{t['acc']};box-shadow:0 0 0 2px {t['acc']}44}} .inp.sync{{border-color:{t['sk']}88}} .inp.empty{{color:{t['mute']};font-weight:500}}
.caret{{display:inline-block;width:1.5px;height:15px;background:{t['acc']};margin-left:2px}}
.seg{{margin-top:6px}} .seg label{{display:block;color:{t['mute']};font-size:11px;margin-bottom:3px}}
.seg div{{display:flex;background:{t['inp']};border-radius:6px;padding:2px;border:1px solid {t['line']}}}
.seg b{{flex:1;text-align:center;font-size:10.5px;font-weight:600;padding:5px 2px;border-radius:4px;color:{t['mute']};white-space:nowrap}}
.seg b.sel{{background:{t['acc']};color:{t['onacc']}}}
.pnote{{font-size:10px;color:{t['mute']};margin-top:6px;line-height:1.35}}
.pillp{{position:absolute;display:flex;align-items:center;gap:8px;background:{t['popbg']};border:1px solid {t['popline']};border-radius:24px;padding:5px 6px 5px 12px;z-index:20;box-shadow:0 10px 26px #000a;font:600 12.5px Inter;white-space:nowrap}}
.pillp i{{display:flex;width:32px;height:32px;border-radius:50%;align-items:center;justify-content:center}}
.dimf{{position:absolute;transform:translate(-50%,-50%);height:26px;min-width:70px;padding:0 7px;display:flex;align-items:center;gap:5px;border-radius:6px;background:{t['panel']};border:1px solid {t['dim']};font:600 13px Inter;color:{t['text']};z-index:8;white-space:nowrap}}
.dimf em{{font-style:normal;font-size:10px;color:{t['mute']};font-weight:700}}
.dimf.on{{background:{t['inp']};border:1.5px solid {t['acc']};box-shadow:0 0 0 3px {t['acc']}44}}
.dimf.lock{{border-color:{t['sk']};color:{t['sk']}}}
.dimf.live{{border-style:dashed}}
.pad{{position:absolute;background:{t['panel']};border:1px solid {t['line']};border-radius:14px;padding:7px;display:grid;grid-template-columns:repeat(4,54px);gap:6px;z-index:21;box-shadow:0 10px 30px #000b}}
.pad b{{height:40px;border-radius:8px;background:#2a2e34;display:flex;align-items:center;justify-content:center;font:600 16px Inter}}
.pad b.nx{{background:{t['sk']}33;color:{t['sk']};font-size:12px}}
.pad .cap{{grid-column:1/5;font-size:10.5px;color:{t['mute']};text-align:center}}
.hist{{position:absolute;bottom:12px;background:{t['panel']};border:1px solid {t['line']};border-radius:14px;padding:6px 10px;font-size:12px;display:flex;gap:8px;align-items:center;z-index:6;color:{t['mute']};white-space:nowrap}}
.hist b{{color:{t['text']};background:#2a2e34;padding:3px 8px;border-radius:8px;font-weight:600;display:flex;gap:5px;align-items:center}}
.snap{{position:absolute;transform:translate(-50%,-50%);font:700 11px Inter;color:#111;background:#7dffa8;padding:3px 9px;border-radius:12px;z-index:9;white-space:nowrap;box-shadow:0 0 12px #7dffa866}}
.ctx{{position:absolute;background:{t['popbg']};border:1px solid {t['popline']};border-radius:12px;padding:6px;z-index:20;box-shadow:0 14px 40px #000a;font-size:12.5px;min-width:200px}}
.ctx div{{display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:8px;color:{t['text']}}} .ctx div.h{{color:{t['mute']};font:700 9.5px Inter;letter-spacing:1.3px;padding:4px 10px}}
.ctx div.sel{{background:{t['sk']}22;color:{t['sk']}}} .ctx small{{margin-left:auto;color:{t['mute']};font-size:10px}}
.note{{position:absolute;font-size:11px;color:{t['mute']};z-index:7;background:#0d0e10cc;padding:4px 8px;border-radius:8px;border:1px dashed {t['line']}}}
.desk .hint{{font-size:13.5px}} .desk .crumb{{font-size:14px}} .desk .stat{{font-size:12px}}
"""
def K(d,key): return f'<kbd>{key}</kbd>' if d['desk'] and key else ''
def rb(d,icn,lab,key='',cls=''):
    return f'<div class="rb {cls}">{ic(icn,22 if not d["desk"] else 20)}<span>{lab}</span>{K(d,key)}</div>'
def rail(d,side,upper,lower):
    x=f'left:10px' if side=='L' else f'right:10px'
    w=d['railw']
    o=f'<div class="rail" style="{x};top:{d["uy"]}px;width:{w}px">'+''.join(rb(d,*b) if b!='sep' else '<div class="sep"></div>' for b in upper)+'</div>'
    o+=f'<div class="rail" style="{x};top:{d["ly"]}px;width:{w}px">'+''.join(rb(d,*b) if b!='sep' else '<div class="sep"></div>' for b in lower)+'</div>'
    return o
def lrail(d,mode='Sketch'):
    up=[('sketch','Sketch','1','sk' if mode=='Sketch' else ''),('model','Model','2','on' if mode=='Model' else ''),('construct','Construct','3','')]
    if mode=='Sketch': lo=[('check','Finish sketch','Ctrl+⏎','fin'),('undo','Undo','Ctrl+Z',''),('redo','Redo','Ctrl+Y',''),('menu','More','F10','')]
    else: lo=[('undo','Undo','Ctrl+Z',''),('redo','Redo','Ctrl+Y',''),('export','Export','Ctrl+E',''),('menu','More','F10','')]
    return rail(d,'L',up,lo)
def rrail(d,active='',extrude=False,model=False):
    if model:
        return rail(d,'R',[('extrude','Extrude','E','on'),('revolve','Revolve','V',''),('fillet','Fillet','F','')],[('shell','Shell','',''),('hole','Hole','H',''),('move','Move','M','')])
    lab=dict(Rect='Rectangle',Circle='Circle',Line='Line',Arc='Arc')
    def b(n,icn,key): return (icn,lab.get(n,n) if d['desk'] else ('Rect' if n=='Rect' else n),key,'sk' if active==n else '')
    up=[b('Line','line','L'),b('Rect','rect','R'),b('Circle','circle','C')]
    lo=[b('Node','point','N'),b('Arc','arc','A'),('spline','Spline','S',''),('dim','Dimension','D',''),('constraint','Constrain','K','')]
    if extrude: lo+=['sep',('extrude','Extrude','E','big')]
    return rail(d,'R',up,lo)
def top(d,crumb,mode,view='Top plane',extra=''):
    col=t['sk'] if mode=='SKETCH' else t['acc']
    vtxt=f'<div class="stat">{ic("eye",13)} View: <b>{view}</b></div>'
    vcx=d['W']-d['railw']-20-60
    return (f'<div class="top"><div class="crumb">{crumb}</div><div style="margin-left:auto;display:flex;gap:8px;align-items:center">{extra}{vtxt}'
            f'<div class="badge" style="color:{col};border-color:{col};background:{col}1a">{mode}</div></div><div style="width:{d["railw"]-40}px"></div></div>'
            f'<div class="vc" style="right:{d["railw"]+24}px">{viewcube(56,t,"TOP" if mode=="SKETCH" else "3/4")}</div>')
def inputs(d,toolon=True):
    if d['desk']:
        a=[(ic('kbd',13),'Shortcut letters on every rail button'),(ic('move',13),'Click / drag = node · MMB orbit (Blender)'),(ic('hand',13),'Touch + pen work here too')]
    else:
        a=[(ic('hand',13),'1 finger: <b>'+('draws (tool on)' if toolon else 'orbits (no tool)')+'</b>'),(ic('pen',13),'Stylus draws'),(ic('kbd',13),'Keyboard + mouse work too')]
    return '<div class="inrow">'+''.join(f'<div class="stat">{i} {s}</div>' for i,s in a)+'</div>'
def crease(d): return '<div class="crease"><span>fold x=376 · no controls here</span></div>' if not d['desk'] else ''
def pointer(d,x,y,col=None):
    col=col or t['acc']
    return finger(x,y,col) if not d['desk'] else cursor(x+2,y+2)
def tap(d,x,y):  # ripple for tap on empty space
    if d['desk']: return cursor(x,y)+f'<circle cx="{x}" cy="{y}" r="16" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="2"/>'
    return f'<circle cx="{x}" cy="{y}" r="30" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="2"/>'+finger(x,y,'#ffffff')
def svg(d,body,grid=True,o=None):
    W,H=d['W'],d['H']; ox,oy=o if o else (W/2,H/2)
    s=f'<svg class="vp" width="{W}" height="{H}" viewBox="0 0 {W} {H}"><defs><radialGradient id="fade" cx="50%" cy="50%" r="60%"><stop offset="0" stop-color="#fff"/><stop offset=".75" stop-color="#fff" stop-opacity=".7"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient><mask id="m"><rect width="{W}" height="{H}" fill="url(#fade)"/></mask></defs>'
    if grid: s+=f'<g mask="url(#m)">{grid_top(ox,oy,d["ppm"],t,R=int(W/d["ppm"]))}</g>'
    return s+body+'</svg>'
def node(x,y,kind,label=None,lx=10,ly=-14):
    a=t['acc']
    if kind=='start': g=f'<circle cx="{x}" cy="{y}" r="8" fill="{a}" stroke="#111" stroke-width="2"/>'
    elif kind=='end': g=f'<circle cx="{x}" cy="{y}" r="8" fill="{t["bg"]}" stroke="{a}" stroke-width="3"/><circle cx="{x}" cy="{y}" r="2.5" fill="{a}"/>'
    elif kind=='mid': g=f'<rect x="{x-7}" y="{y-7}" width="14" height="14" transform="rotate(45 {x} {y})" fill="{t["bg"]}" stroke="{a}" stroke-width="3"/>'
    else: g=f'<circle cx="{x}" cy="{y}" r="5" fill="{t["bg"]}" stroke="{t["sk"]}" stroke-width="2"/>'
    if label:
        w=len(label)*6.6+14
        bx=x+lx if lx>=0 else x+lx-w
        g+=f'<rect x="{bx}" y="{y+ly-10}" width="{w}" height="20" rx="10" fill="#0d0e10" stroke="{a}" stroke-width="1"/><text x="{bx+w/2}" y="{y+ly+4}" text-anchor="middle" font-size="11" font-weight="700" fill="{a}" font-family="Inter">{label}</text>'
    return g
def dimf(x,y,lab,val,unit='mm',st=''):
    c='<i class="caret"></i>' if st=='on' else ''
    lk=ic('lock',11,t['sk'],2.2) if st=='lock' else ''
    return f'<div class="dimf {st}" style="left:{x}px;top:{y}px"><em>{lab}</em>{val}{c}<em>{unit}</em>{lk}</div>'
def popup(d,title,icn,size,loc,segs,x=None,y=None,w=None,glow=False,note=''):
    x=d['popx'] if x is None else x; y=d['popy'] if y is None else y; w=w or d['popw']
    def rows(L): return ''.join(f'<div class="fld"><label>{a}</label><div class="inp {st}">{v}{"<i class=caret></i>" if st=="on" else ""}<span>{u}</span></div></div>' for a,v,u,st in L)
    def chips(e):
        n,opts,sel=e
        return f'<div class="seg"><label>{n}</label><div>'+''.join(f'<b class="{"sel" if i==sel else ""}">{o}</b>' for i,o in enumerate(opts))+'</div></div>'
    return (f'<div class="pop" style="left:{x}px;top:{y}px;width:{w}px">'
      f'<div class="pop-act"><button class="ok{" glow" if glow else ""}">{ic("check",18,"#fff",2.6)}<span>Apply</span>{K(d,"Enter")}</button><button class="no">{ic("x",18,"#fff",2.6)}<span>Cancel</span>{K(d,"Esc")}</button></div>'
      f'<div class="pop-h"><span class="grip">⋮⋮</span>{ic(icn,16)}<b>{title}</b><span class="tools">{ic("dock",15)}{ic("chevd",15)}</span></div>'
      +(f'<div class="pop-sec">SIZE</div>{rows(size)}' if size else '')+f'<div class="pop-sec">LOCATION</div>{rows(loc)}'
      +''.join(chips(e) for e in segs)+(f'<div class="pnote">{note}</div>' if note else '')+'</div>')
def pill(d,icn,txt,x=None,y=None,glow=False):
    x=d['popx'] if x is None else x; y=(d['H']-62) if y is None else y
    g='box-shadow:0 0 0 3px #1fa34a55,0 0 14px #1fa34a;' if glow else ''
    return (f'<div class="pillp" style="left:{x}px;top:{y}px">{ic(icn,16)}<span>{txt}</span>'
            f'<i style="background:{GREEN};{g}">{ic("check",16,"#fff",2.6)}</i><i style="background:{RED}">{ic("x",16,"#fff",2.6)}</i><i style="background:#2a2e34">{ic("collapse",16)}</i></div>')
def numpad(d,x,y,field='H'):
    if d['desk']: return ''
    k=['7','8','9','⌫','4','5','6','Next ⇥','1','2','3','−','.','0','=','mm']
    return f'<div class="pad" style="left:{x}px;top:{y}px"><div class="cap">Number pad opens beside the field · editing {field}</div>'+''.join(f'<b class="{"nx" if "Next" in c else ""}">{c}</b>' for c in k)+'</div>'
def dimlines_rect(x0,y0,x1,y1,below=True):
    dc=t['dim']; yb=y0+26  # y0 = bottom edge (screen), x1 right edge
    o=f'<line x1="{x0}" y1="{yb}" x2="{x1}" y2="{yb}" stroke="{dc}" stroke-width="1.2"/><line x1="{x0}" y1="{y0+6}" x2="{x0}" y2="{yb+8}" stroke="{dc}" stroke-width=".8"/><line x1="{x1}" y1="{y0+6}" x2="{x1}" y2="{yb+8}" stroke="{dc}" stroke-width=".8"/>'
    xr=x1+30
    o+=f'<line x1="{xr}" y1="{y0}" x2="{xr}" y2="{y1}" stroke="{dc}" stroke-width="1.2"/><line x1="{x1+6}" y1="{y0}" x2="{xr+8}" y2="{y0}" stroke="{dc}" stroke-width=".8"/><line x1="{x1+6}" y1="{y1}" x2="{xr+8}" y2="{y1}" stroke="{dc}" stroke-width=".8"/>'
    return o,((x0+x1)/2,yb),(xr,(y0+y1)/2)
def frame(d,body): return f'<div class="{"desk" if d["desk"] else "mob"}" style="position:absolute;inset:0">{body}</div>'

