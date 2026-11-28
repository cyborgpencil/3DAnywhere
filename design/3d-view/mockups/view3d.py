# 3DAnywhere — 3D view, mode menu, Outliner, constraints, sketch planes. M1 Thumb Rails, inner screen
# (2256x2504, held upright like a book, fold top to bottom at x=376 dp). DESIGN ONLY.
# Reuses ../../sketch/mockups/sketch.py and the shared ../../mockup-kit helpers (chrome.py: top rail, view cube, left rail).
import os, sys, math
V3=os.path.dirname(os.path.abspath(__file__)); SKP=os.path.join(V3,'..','..','sketch','mockups','sketch.py')
sys.path.insert(0,os.path.join(V3,'..','..','mockup-kit'))
__file__=SKP; exec(open(SKP).read()); __file__=os.path.join(V3,'view3d.py'); os.chdir(V3)
import common
common.P['isolate']='M12 3v3M12 18v3M3 12h3M18 12h3M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8'
common.P['filter']='M4 5h16l-6 8v6l-4-2v-4z'
F=[]; add=lambda slug,html: F.append((slug,html))
css+=f"""
.dd{{position:absolute;z-index:30;background:{t['popbg']};border:1px solid {t['popline']};border-radius:12px;box-shadow:0 16px 40px #000c;padding:6px;width:212px}}
.dd .it{{display:flex;align-items:center;gap:9px;height:44px;padding:0 9px;border-radius:9px;color:{t['text']};font:700 12.5px Inter}}
.dd .it small{{display:block;font:500 10px Inter;color:{t['mute']}}} .dd .it.cur{{background:{ACC}1f;color:{ACC};outline:1.5px solid {ACC}}}
.dd .it .ck{{margin-left:auto;color:{ACC}}}
.ol{{position:absolute;z-index:22;background:{t['popbg']};border:1px solid {t['popline']};box-shadow:0 16px 40px #000b;font-size:11.5px;color:{t['text']};overflow:hidden}}
.ol .hd{{display:flex;align-items:center;gap:7px;height:38px;padding:0 10px;font:800 13px Inter;border-bottom:1px solid {t['line']}}} .ol .hd .tl{{margin-left:auto;display:flex;gap:6px}}
.ol .hb{{width:26px;height:26px;border-radius:7px;border:1px solid {t['line']};display:flex;align-items:center;justify-content:center;color:{t['mute']}}} .ol .hb.on{{border-color:{ACC};color:{ACC};background:{ACC}1a}}
.ol .sr{{display:flex;gap:6px;padding:7px 10px}} .ol .sr .in{{flex:1;height:28px;border-radius:7px;background:{t['inp']};border:1px solid {t['line']};display:flex;align-items:center;gap:6px;padding:0 8px;color:{t['mute']}}}
.ol .sr .fl{{height:28px;border-radius:7px;border:1px solid {t['line']};display:flex;align-items:center;gap:4px;padding:0 8px;color:{t['text']};font-weight:600}}
.ol .row{{display:flex;align-items:center;gap:5px;height:26px;padding-right:8px;position:relative}}
.ol .row .gr{{color:{t['mute']};font-size:10px;letter-spacing:-2px;width:14px;text-align:center;opacity:.7}}
.ol .row .cr{{width:10px;color:{t['mute']};font-size:9px}} .ol .row .nm{{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}} .ol .row .nm em{{font-style:normal;color:{t['mute']};font-size:10px;margin-left:4px}}
.ol .row .ri{{margin-left:auto;display:flex;gap:7px;color:{t['mute']}}} .ol .row .ri .off{{opacity:.3}} .ol .row .ri .lk{{color:{OR}}}
.ol .row.sel{{background:{ACC}1f;box-shadow:inset 3px 0 0 {ACC}}} .ol .row.edit .nm{{color:{ACC};font-weight:700}}
.ol .row.cons .nm{{color:#c9d2da;font-size:10.5px}}
.ol .ft{{position:absolute;left:0;right:0;bottom:0;padding:7px 10px;font-size:10px;color:{t['mute']};border-top:1px solid {t['line']};background:{t['popbg']}}}
.rm{{position:absolute;z-index:26;background:#1c2026;border:1px solid {t['popline']};border-radius:10px;box-shadow:0 12px 30px #000c;padding:4px;width:132px}}
.rm div{{display:flex;align-items:center;gap:8px;height:30px;padding:0 8px;border-radius:7px;font:600 11.5px Inter;color:{t['text']}}} .rm div.del{{color:#ff6b6b}}
.dz{{position:absolute;z-index:21;border:2px dashed {ACC};border-radius:14px;background:{ACC}14;display:flex;align-items:center;justify-content:center;color:{ACC};font:800 13px Inter}}
.ci{{position:absolute;transform:translate(-50%,-50%);min-width:20px;height:20px;padding:0 4px;border-radius:6px;background:#1a1d21;border:1px solid #6a737d;color:#e9eef2;font:800 11px Inter;display:flex;align-items:center;justify-content:center;z-index:8}}
.ci.tp{{border-color:{ACC};color:{ACC};box-shadow:0 0 0 3px {ACC}55}}
.cb2{{position:absolute;z-index:24;background:#1c2026;border:1px solid {t['popline']};border-radius:10px;box-shadow:0 12px 30px #000c;padding:6px;display:flex;align-items:center;gap:8px;font:600 11px Inter;color:{t['text']}}}
.cb2 .dl{{height:28px;border-radius:7px;background:{RED};color:#fff;display:flex;align-items:center;gap:5px;padding:0 10px;font:700 11.5px Inter}}
.cg{{display:grid;grid-template-columns:repeat(3,1fr);gap:4px;margin-top:4px}}
.cg b{{height:38px;border-radius:7px;background:{t['inp']};border:1px solid {t['line']};display:flex;flex-direction:column;align-items:center;justify-content:center;font:600 9px Inter;color:{t['text']};gap:1px}}
.cg b i{{font-style:normal;font:800 13px Inter;color:{ACC}}} .cg b.sel{{background:{ACC}26;border-color:{ACC};box-shadow:0 0 0 2px {ACC}66}} .cg b.na{{opacity:.32}}
.pbtn{{height:34px;border-radius:8px;display:flex;align-items:center;gap:7px;padding:0 9px;font:700 11.5px Inter;margin-top:5px;border:1px solid {t['line']};color:{t['text']};background:{t['inp']}}}
.pbtn.pri{{background:{ACC}26;border-color:{ACC};color:{ACC}}} .pbtn small{{margin-left:auto;font:600 9.5px Inter;color:{t['mute']}}}
.chips{{display:flex;gap:4px;margin-top:4px}} .chips b{{flex:1;height:26px;border-radius:6px;background:{t['inp']};border:1px solid {t['line']};font:600 9.5px Inter;display:flex;align-items:center;justify-content:center;color:{t['text']}}}
.plab{{position:absolute;transform:translate(-50%,-50%);z-index:8;font:700 10.5px Inter;padding:3px 9px;border-radius:11px;white-space:nowrap}}
"""
# ---------- 3D scene: Sketch 1 on the Top plane, seen from a 3/4 view ----------
LOOPmm=[(-55,105),(-15,105),(-15,75),(-70,75)]
def Q(X,Y,Z,c): return iso(X,-Y,Z,c[0],c[1],c[2])
def poly(pts,c,**k):
    a=' '.join(f'{x:.1f},{y:.1f}' for x,y in (Q(*p,c) for p in pts))
    return f'<polygon points="{a}" '+' '.join(f'{kk.replace("_","-")}="{v}"' for kk,v in k.items())+'/>'
def scene(c,body=False,facesel=False,sketch=True,plabel=True,label='Top plane · Sketch 1 · open, editable'):
    o=''
    # plane with grid
    X0,X1,Y0,Y1=-85,75,-10,120
    o+=poly([(X0,Y0,0),(X1,Y0,0),(X1,Y1,0),(X0,Y1,0)],c,fill=ACC,fill_opacity='.05',stroke=ACC,stroke_opacity='.55',stroke_width='1.2',stroke_dasharray='6 4')
    for X in range(X0+5,X1,10):
        a,b=Q(X,Y0,0,c),Q(X,Y1,0,c); o+=f'<line x1="{a[0]:.1f}" y1="{a[1]:.1f}" x2="{b[0]:.1f}" y2="{b[1]:.1f}" stroke="#ffffff" stroke-opacity=".05"/>'
    for Y in range(Y0+10,Y1,10):
        a,b=Q(X0,Y,0,c),Q(X1,Y,0,c); o+=f'<line x1="{a[0]:.1f}" y1="{a[1]:.1f}" x2="{b[0]:.1f}" y2="{b[1]:.1f}" stroke="#ffffff" stroke-opacity=".05"/>'
    # axes
    O=Q(0,0,0,c)
    for p,col in (((40,0,0),'#e5484d'),((0,40,0),'#46a758'),((0,0,40),'#3e8ef7')):
        e=Q(*p,c); o+=f'<line x1="{O[0]:.1f}" y1="{O[1]:.1f}" x2="{e[0]:.1f}" y2="{e[1]:.1f}" stroke="{col}" stroke-width="1.6"/>'
    if body:
        o+=box(0,-40,0,60,0,20,c[0],c[1],c[2],'#3b424b','#2b3037','#23282e','#6b747e',ew=1.3)
        if facesel:
            o+=poly([(0,0,20),(60,0,20),(60,40,20),(0,40,20)],c,fill=ACC,fill_opacity='.35',stroke=ACC,stroke_width='2.4')
    if sketch:
        o+=poly([p+(0,) for p in LOOPmm],c,fill=ACC,fill_opacity='.16',stroke=GEO,stroke_width='2')
        if not body: o+=poly([(0,0,0),(60,0,0),(60,40,0),(0,40,0)],c,fill=ACC,fill_opacity='.16',stroke=GEO,stroke_width='2')
        pts=' '.join('%.1f,%.1f'%Q(25+15*math.cos(a/24*2*math.pi),85+15*math.sin(a/24*2*math.pi),0,c) for a in range(24))
        o+=f'<polygon points="{pts}" fill="{ACC}" fill-opacity=".16" stroke="{GEO}" stroke-width="2"/>'
        for p in LOOPmm+([] if body else [(0,0),(60,0),(60,40),(0,40)])+[(25,85)]: o+=node(*Q(p[0],p[1],0,c))
    return o
def plab(p,s,col=ACC,bg=None):
    return f'<div class="plab" style="left:{p[0]:.0f}px;top:{p[1]:.0f}px;color:{col};background:{bg or t["panel"]};border:1px solid {col}">{s}</div>'
def fing(x,y): return f'<svg class="vp" width="752" height="835" style="z-index:40">{finger(x,y,"#fff")}</svg>'
def orbitarc(x,y):
    return (f'<svg class="vp" width="752" height="835" style="z-index:9"><path d="M{x-70} {y+10} A90 50 0 0 0 {x+60} {y+18}" fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="2" stroke-dasharray="6 5" marker-end="url(#oa)"/>'
            f'<defs><marker id="oa" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill="#fff"/></marker></defs></svg>')
def chrome(mode,crumb,view,toolon,modeopen=False,outliner=False,cube='TOP'):
    CHROME.update(mode=mode,view=view,outliner=outliner,modeopen=modeopen,cube=cube)
    return top(d,crumb,mode)+inputs(d,toolon)
def rr3d(active='New sketch'):
    up=[('sketch','New sketch','','sk' if active=='New sketch' else ''),('construct','Plane','',''),('line','Axis','','')]
    lo=[('extrude','Extrude','',''),('measure','Measure','',''),('move','Move','','')]
    return rail(d,'R',up,lo)
def wrap(svgbody,html): return frame(d,f'<svg class="vp" width="752" height="835" viewBox="0 0 752 835" xmlns="http://www.w3.org/2000/svg">{svgbody}</svg>'+html)
BG=f'<rect width="752" height="835" fill="{t["bg"]}"/>'
CR3='<b>bracket.3da</b> › Bracket › <b>Sketch 1</b>'
# ---------- 01: rotating the open sketch switches the mode to 3D view ----------
c=(235,580,2.45)
h=chrome('3D view',CR3,'3/4 · Persp',False,modeopen=True,cube='TOP')+lrail(d)+rrail(d,'')
h+='<div class="hint">Rotated · the mode switched to <b>3D view</b> · Sketch 1 stays open and editable on its plane</div>'
p_=Q(-30,124,0,c); h+=plab((p_[0]+40,p_[1]-16),'Top plane · Sketch 1 · open, editable')
h+=orbitarc(520,700)+fing(590,718)+plab((520,770),'one finger on empty space orbits',t['mute'])
add('rotate-into-3d-view',wrap(BG+scene(c),h))
# ---------- 02: mode dropdown from the top rail ----------
h=chrome('3D view',CR3,'3/4 · Persp',False,modeopen=True)+lrail(d)+rrail(d,'')
h+='<div class="hint" style="left:30%">Tap the mode · pick where you work</div>'
items=[('sketch','Sketch','edit Sketch 1 flat on its plane',''),('cube','3D view','orbit around the open sketch','cur'),('model','Model','bodies and features',''),('layers','Assembly','components and joints','')]
dd='<div class="dd" style="left:452px;top:44px">'+''.join(f'<div class="it {c_}">{ic(i_,18)}<div>{n}<small>{s_}</small></div>'+(f'<span class="ck">{ic("check",16,ACC,2.6)}</span>' if c_ else '')+'</div>' for i_,n,s_,c_ in items)+'</div>'
add('mode-dropdown',wrap(BG+scene(c),h+dd+fing(586,30)))
# ---------- 03: Outliner docked on the left half ----------
c3=(420,600,1.6)
def row(lv,icn,name,cr='',cls='',em='',eye=True,lock=False,iso_=False):
    ri=(f'<span class="{"" if eye else "off"}">{ic("eye",13)}</span>'+f'<span class="{"lk" if lock else "off"}">{ic("lock",13)}</span>')
    return (f'<div class="row {cls}" style="padding-left:{4+lv*13}px"><span class="gr">⋮⋮</span><span class="cr">{cr}</span>{ic(icn,14,ACC if cls=="edit" else t["mute"])}'
            f'<span class="nm">{name}{f"<em>{em}</em>" if em else ""}</span><span class="ri">{ri}</span></div>')
def crow(lv,g,name): return f'<div class="row cons" style="padding-left:{4+lv*13}px"><span class="gr"></span><span class="cr"></span><span class="ci" style="position:static;transform:none;height:17px;min-width:17px;font-size:10px">{g}</span><span class="nm">{name}</span></div>'
tree=(row(0,'layers','Bracket assembly','▾',em='Assembly')+row(1,'cube','Bracket','▾',em='Component')
  +row(2,'construct','Planes & axes','▾')+row(3,'construct','XY plane')+row(3,'construct','XZ plane',eye=False)+row(3,'construct','YZ plane',eye=False)+row(3,'line','Z axis')
  +row(2,'body','Body 1','▸',cls='sel')+row(2,'sketch','Sketch 1','▾',cls='edit',em='editing')
  +row(3,'constraint','Constraints','▾',em='6')+crow(4,'∥','Parallel · Line 1, Line 3')+crow(4,'⊥','Perpendicular · Line 2, Line 3')+crow(4,'V','Vertical · Line 2')+crow(4,'⊙','Coincident × 3')
  +row(2,'cube','Hinge','▾',em='Component (nested)')+row(3,'construct','Planes & axes','▸')+row(3,'body','Body 2',lock=True)+row(3,'sketch','Sketch 2',eye=False)
  +row(1,'folder','Reference photos','▸',em='folder'))
def outliner(x,y,w,hgt,body,docked=True,extra_style=''):
    hb=(f'<div class="hb{" on" if docked else ""}" title="dock">{ic("dock",14)}</div><div class="hb">{ic("x",14)}</div>')
    return (f'<div class="ol" style="left:{x}px;top:{y}px;width:{w}px;height:{hgt}px;border-radius:{0 if docked else 14}px;{extra_style}"><div class="hd"><span style="color:{t["mute"]};letter-spacing:-2px;font-size:11px">⋮⋮</span>{ic("layers",16,ACC)}Outliner<span class="tl">{hb}</span></div>'
            f'<div class="sr"><div class="in">{ic("search",13)}Search</div><div class="fl">{ic("filter",13)}All ▾</div></div>{body}'
            f'<div class="ft">⋮⋮ drag a row to reorder or regroup · tap ⋯ / long-press for the row menu</div></div>')
h=chrome('3D view','<b>bracket.3da</b> › Bracket','3/4 · Persp',False,outliner=True)+rrail(d,'')
h+='<div class="hint" style="left:70%;max-width:330px">Outliner docked on the left half</div>'
h+=outliner(0,40,370,795,tree)
rmenu=f'<div class="rm" style="left:212px;top:{40+38+42+26*7+2}px"><div>{ic("isolate",14)}Isolate</div><div>{ic("sketch",14)}Rename</div><div>{ic("dots",14)}Duplicate</div><div class="del">{ic("x",14,"#ff6b6b")}Delete</div></div>'
h+=rmenu
add('outliner-docked',wrap(BG+scene(c3,body=True),h))
# ---------- 04: Outliner undocked, floating, being moved ----------
c4=(170,600,2.3)
small=(row(0,'layers','Bracket assembly','▾',em='Assembly')+row(1,'cube','Bracket','▾',em='Component')+row(2,'construct','Planes & axes','▸')
   +row(2,'body','Body 1','▸')+row(2,'sketch','Sketch 1','▸',cls='edit',em='editing')+row(2,'cube','Hinge','▸',em='Component')+row(1,'folder','Reference photos','▸',em='folder'))
h=chrome('3D view','<b>bracket.3da</b> › Bracket','3/4 · Persp',False,outliner=True)+lrail(d)+rrail(d,'')
h+='<div class="hint">Outliner undocked · drag its header to move it · drop on the left half to dock it</div>'
h+='<div class="dz" style="left:8px;top:110px;width:358px;height:700px">Drop here to dock on the left half</div>'
h+=outliner(392,300,270,330,small,docked=False,extra_style=f'border:1.5px solid {ACC};box-shadow:0 24px 60px #000e,0 0 0 4px {ACC}33')
h+=f'<svg class="vp" width="752" height="835" style="z-index:30"><path d="M470 318 C 400 300, 330 280, 260 300" fill="none" stroke="{ACC}" stroke-width="2" stroke-dasharray="6 5" marker-end="url(#da)"/><defs><marker id="da" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill="{ACC}"/></marker></defs></svg>'
h+=fing(470,322)
add('outliner-floating-move',wrap(BG+scene(c4,body=True),h))
# ---------- 05: Constrain tool, two lines picked, choose Parallel; icons on the sketch; tap an icon then Delete ----------
A,B,C_,D=[P(*p) for p in LOOPmm]
hl=''.join(f'<line x1="{p[0]}" y1="{p[1]}" x2="{q[0]}" y2="{q[1]}" stroke="{ACC}" stroke-width="7" stroke-opacity=".35"/><line x1="{p[0]}" y1="{p[1]}" x2="{q[0]}" y2="{q[1]}" stroke="{ACC}" stroke-width="2.8"/>' for p,q in ((A,B),(C_,D)))
x0,y0=R0; x1,y1=R1
def ci(x,y,g,cls=''): return f'<div class="ci {cls}" style="left:{x}px;top:{y}px">{g}</div>'
icons=(ci((B[0]+C_[0])/2+14,(B[1]+C_[1])/2,'V','tp')+ci(C_[0]+14,C_[1]+14,'⊥')+ci(A[0]-12,A[1]-12,'⊙')+ci(B[0]+12,B[1]-12,'⊙')+ci(D[0]-12,D[1]+12,'⊙')
   +ci((x0+x1)/2,y1-14,'H')+ci((x0+x1)/2,y0+16,'H')+ci(x0-14,(y0+y1)/2,'V')+ci(x1+16,(y0+y1)/2+26,'V')+ci(NODE[0]+18,NODE[1]+18,'◎'))
bub=(f'<div class="cb2" style="left:{(B[0]+C_[0])/2+30}px;top:{(B[1]+C_[1])/2-20}px">Vertical · Line 2<div class="dl">{ic("x",13,"#fff",2.6)}Delete</div></div>')
types=[('⊙','Coincident','na'),('H','Horizontal',''),('V','Vertical',''),('∥','Parallel','sel'),('⊥','Perpendicular',''),('⌒','Tangent','na'),('◎','Concentric','na'),('=','Equal',''),('◇','Midpoint','na'),('⇔','Symmetric','na'),('⊗','Fix','')]
grid='<div class="cg">'+''.join(f'<b class="{c_}"><i>{g}</i>{n}</b>' for g,n,c_ in types)+'</div>'
pop=popup(d,'Constrain · 2 lines','constraint',[],[('Pick 1','Line 1','',''),('Pick 2','Line 3','','')],[],glow=True,
          note=grid+'<div style="margin-top:5px">Greyed types don\'t fit two lines. Constraints are also added while you draw.</div>').replace('>LOCATION<','>PICKS<')
CHROME.update(mode='Sketch',view='Top · Ortho',outliner=False,modeopen=False,cube='TOP')
h=top(d,crumb('Constrain'),'SKETCH')+inputs(d,True)+lrail(d)+rrail(d,'').replace(rb(d,'constraint','Constrain','K',''),rb(d,'constraint','Constrain','K','sk'))
h+='<div class="hint">Constrain · <b>Line 1</b> and <b>Line 3</b> picked · choose <b>Parallel</b> · tap an icon on the sketch, then Delete</div>'
add('constrain-parallel-icons',frame(d,svg(d,existing(['line','rect','circle','node'])+hl,o=(OX,OY))+h+icons+bub+pop+fing(PADX+60,PADY+20) if False else svg(d,existing(['line','rect','circle','node'])+hl,o=(OX,OY))+h+icons+bub+pop))
# ---------- 06: new sketch plane in 3D view: use the selected face, or add a plane ----------
c6=(300,600,2.5)
note=('<div class="pbtn pri">'+ic('check',14,ACC,2.6)+'Use selected face<small>Body 1 · top</small></div>'
      '<div class="pop-sec" style="margin-top:9px">ADD PLANE</div><div class="chips"><b>Offset</b><b>At angle</b><b>3 nodes</b></div>'
      '<div class="pop-sec" style="margin-top:9px">BASE PLANES</div><div class="chips"><b>XY</b><b>XZ</b><b>YZ</b></div>')
pop=popup(d,'New sketch · plane','sketch',[],[('Plane','Body 1 · top face','','sync')],[],glow=True,note=note).replace('>LOCATION<','>SKETCH PLANE<')
CHROME.update(mode='3D view',view='3/4 · Persp',outliner=False,modeopen=False)
h=top(d,'<b>bracket.3da</b> › Bracket › <b>New sketch</b>','3D view')+inputs(d,True)+lrail(d,mode='3D')+rr3d('New sketch')
h+='<div class="hint">New sketch · tap a face to use it as the sketch plane · or <b>Add plane</b> in the popup</div>'
f=Q(30,20,20,c6); h+=plab((f[0],f[1]-2),'Body 1 · top face · selected',ACC)+fing(f[0]+30,f[1]+16)
add('sketch-plane-face-or-new',wrap(BG+scene(c6,body=True,facesel=True),h+pop))
body=''.join(f'<div class="frame" id="f{i+1}" data-slug="3dv-{i+1:02d}-{s_}" style="width:752px;height:835px">{html}</div>' for i,(s_,html) in enumerate(F))
open(os.path.join(V3,'3d-view.html'),'w').write(f'<!doctype html><html><head><meta charset="utf-8"><style>{base_css(t)}{css}</style></head><body>{body}</body></html>')
print(len(F))
