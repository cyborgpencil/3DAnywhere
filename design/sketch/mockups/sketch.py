# 3DAnywhere — Sketch drawing flow, M1 Thumb Rails, inner screen only. DESIGN ONLY.
# Shared helpers live in ../../mockup-kit (base.py, common.py, render.py).
# Inner screen (unfolded, held upright like a book): authored at 752x835 CSS px, rendered at 3x, trimmed to the native 2256x2504. Fold runs top to bottom at x=376 dp.
import math, os, sys
KIT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..','mockup-kit'); sys.path.insert(0,KIT)
ACC='#1fd1c1'; OR='#ff9145'; GEO='#dde5ec'
_src=open(os.path.join(KIT,'base.py')).read().replace('#ffb020',ACC).replace('#5cc8ff',ACC).replace("onacc='#1d1400'","onacc='#00231f'")
exec(_src)
d=dict(MOB); d['ppm']=3
css+=f"""
.hint,.toast{{max-width:440px;white-space:normal;text-align:center;justify-content:center;line-height:1.35}} .inrow{{top:124px}}
.pad{{grid-template-columns:repeat(4,44px);gap:5px;padding:6px;border-radius:12px}}
.pad b{{height:36px;font-size:15px}} .pad b.nx{{font-size:11px}}
.pad .cap{{font-size:10.5px;color:{t['mute']}}}
.snap{{position:absolute;transform:translate(-50%,-50%);font:700 11px Inter;color:#062b10;background:#5cf07c;padding:3px 9px;border-radius:12px;z-index:9;white-space:nowrap;box-shadow:0 0 12px #5cf07c66}}
.dimf.lock{{border-color:{OR};color:{OR}}} .hint b{{color:{OR}}} .dimf.on{{border-color:{ACC};box-shadow:0 0 0 3px {ACC}44}}
.pop-act .ok.glow{{box-shadow:0 0 0 3px {ACC},0 0 18px {ACC}aa}}
.rb .dot{{position:absolute;top:6px;right:9px;width:8px;height:8px;border-radius:50%;background:#5cf07c;box-shadow:0 0 6px #5cf07c}}
.rb.open{{background:{ACC}26;color:{ACC};outline:1.5px solid {ACC}}}
.snapm{{position:absolute;left:84px;top:410px;width:262px;background:{t['popbg']};border:1px solid {t['popline']};border-radius:12px;padding:9px 11px;z-index:20;box-shadow:0 14px 40px #000a;font-size:12px}}
.snapm .hd{{display:flex;align-items:center;gap:8px;font:700 13px Inter;margin-bottom:6px}}
.tg{{margin-left:auto;width:40px;height:22px;border-radius:11px;background:#5cf07c;position:relative}} .tg:after{{content:"";position:absolute;right:3px;top:3px;width:16px;height:16px;border-radius:50%;background:#fff}}
.tg.off{{background:#3a3f46}} .tg.off:after{{left:3px;right:auto}}
.snapm .row{{display:flex;align-items:center;gap:9px;height:29px;border-top:1px solid {t['line']}66;color:{t['text']}}}
.cb{{width:18px;height:18px;border-radius:5px;border:1.5px solid {t['mute']};display:flex;align-items:center;justify-content:center}}
.cb.on{{background:{ACC};border-color:{ACC}}}
.snapm .row.offr{{color:{t['mute']}}}
.snapm .gs{{margin-left:auto;width:70px;height:22px;border-radius:5px;background:{t['inp']};border:1px solid {t['line']};display:flex;align-items:center;padding:0 6px;font:600 12px Inter}} .snapm .gs span{{margin-left:auto;font-size:10px;color:{t['mute']}}}
.snapm .ft{{font-size:10.5px;color:{t['mute']};margin-top:6px;line-height:1.35}}
.chainbtn{{margin-top:7px;height:30px;border-radius:7px;border:1.5px solid {ACC};color:{ACC};display:flex;align-items:center;justify-content:center;gap:6px;font:700 12px Inter}}
"""
SNAP='#5cf07c'; sk=t['sk']; a=t['acc']; mute=t['mute']
OX,OY=330,580
def P(X,Y): return (OX+X*3, OY-Y*3)
NODE=P(25,85); LQ=[P(-55,105),P(-15,105),P(-15,75),P(-70,75)]; PTS4=' '.join(f'{x},{y}' for x,y in LQ); LS=P(65,75); LE=P(65+50*math.cos(math.radians(30)),75+25)
R0,R1=P(0,0),P(60,40)          # rect start node (bottom-left) / end node (top-right)
CR=15*3; AS,AE=P(65,75),P(107,75); AR=42/(2*math.sin(math.radians(60)))*3; ASAG=AR*(1-math.cos(math.radians(60))); AM=((AS[0]+AE[0])/2,AS[1]-ASAG)
def numpad2(x,y,field):
    k=['7','8','9','⌫','4','5','6','Next ⇥','1','2','3','−','.','0','=','mm']
    return f'<div class="pad" style="left:{x}px;top:{y}px"><div class="cap">Editing {field}</div>'+''.join(f'<b class="{"nx" if "Next" in c else ""}">{c}</b>' for c in k)+'</div>'
PADX,PADY=459,630
def txt(x,y,s,col=None,anchor='middle',size=11.5,w=600):
    return f'<text x="{x}" y="{y}" text-anchor="{anchor}" font-size="{size}" font-weight="{w}" fill="{col or mute}" font-family="Inter">{s}</text>'
def tag(x,y,s,col):
    wdt=len(s)*6.3+16
    return f'<rect x="{x-wdt/2}" y="{y-11}" width="{wdt}" height="22" rx="11" fill="{t["panel"]}" stroke="{col}"/>'+txt(x,y+4,s,col,size=11)
def existing(items,closed=False):
    o=''
    if 'rect' in items:
        (x0,y0),(x1,y1)=R0,R1
        o+=f'<rect x="{x0}" y="{y1}" width="{x1-x0}" height="{y0-y1}" fill="{ACC}" fill-opacity="{.20 if closed else .06}" stroke="{GEO}" stroke-width="2.4"/>'
        for p in (R0,R1,(x1,y0),(x0,y1)): o+=node(*p,'corner')
        o+=txt((x0+x1)/2,y0+18,'60',OR)+txt(x1+14,(y0+y1)/2+4,'40',OR,anchor='start')
        if closed: o+=tag((x0+x1)/2,(y0+y1)/2,'Profile 1 · closed',ACC)
    if 'circle' in items:
        cx,cy=NODE
        o+=f'<circle cx="{cx}" cy="{cy}" r="{CR}" fill="{ACC}" fill-opacity="{.20 if closed else .06}" stroke="{GEO}" stroke-width="2.4"/>'
        o+=txt(cx,cy+CR+16,'Ø 30',OR)
        if closed: o+=tag(cx,cy-CR-16,'Profile 2 · closed',ACC)
    if 'node' in items:
        o+=node(*NODE,'start')+txt(NODE[0],NODE[1]+22,'Node 1',ACC,'middle',11,700)
    if 'line' in items:
        o+=f'<polygon points="{PTS4}" fill="{ACC}" fill-opacity="{.20 if closed else .06}" stroke="{GEO}" stroke-width="2.4"/>'
        for p in LQ: o+=node(*p)
        A_,B_,C_,D_=LQ
        o+=txt((A_[0]+B_[0])/2,A_[1]-12,'40',mute)+txt(B_[0]+12,(B_[1]+C_[1])/2+4,'30',OR,'start')+txt((C_[0]+D_[0])/2,D_[1]+20,'55',mute)+txt((A_[0]+D_[0])/2-10,(A_[1]+D_[1])/2+4,'33.54',OR,'end')
        if closed: o+=tag(222,312,'Profile 3',ACC)
    if 'arc' in items:
        o+=f'<path d="M{AS[0]} {AS[1]} A{AR} {AR} 0 0 1 {AE[0]} {AE[1]}" fill="none" stroke="{GEO}" stroke-width="2.4"/>'+node(*AS,'corner')+node(*AE,'corner')
        o+=txt(AM[0],AM[1]-10,'R 24.25',OR)
        if closed: o+=txt(AM[0],AS[1]+38,'Arc 1 · open path',mute,'middle',10.5,500)
    return o
def node(x,y,kind='',label=None,lx=10,ly=-14):
    g=f'<circle cx="{x}" cy="{y}" r="9" fill="{ACC}" fill-opacity=".18"/><circle cx="{x}" cy="{y}" r="5.5" fill="{ACC}" stroke="#0b0d0f" stroke-width="2"/>'
    if label:
        w=len(label)*6.6+14; bx=x+lx if lx>=0 else x+lx-w
        g+=f'<rect x="{bx}" y="{y+ly-10}" width="{w}" height="20" rx="10" fill="#0d0e10" stroke="{ACC}" stroke-width="1"/><text x="{bx+w/2}" y="{y+ly+4}" text-anchor="middle" font-size="11" font-weight="700" fill="{ACC}" font-family="Inter">{label}</text>'
    return g
def lrail(d,mode='Sketch',snapopen=False):
    up=[('sketch','Sketch','1','sk'),('model','Model','2',''),('construct','Construct','3','')]
    o=rail(d,'L',up,[('check','Finish sketch','','fin'),('grid','Snap','','open' if snapopen else ''),('undo','Undo','',''),('redo','Redo','',''),('menu','More','','')])
    return o.replace('<span>Snap</span>','<span>Snap</span><i class="dot"></i>')
exec(open(os.path.join(KIT,'chrome.py')).read())   # shared top rail, view cube cluster, left rail
crumb=lambda x: f'<b>bracket.3da</b> › Sketch 1 › <b>{x}</b>'
def railfinger(y): return f'<svg class="vp" width="752" height="835" style="z-index:25">{finger(752-10-32,y,"#fff")}</svg>'
def applyfinger(): return f'<svg class="vp" width="752" height="835" style="z-index:25">{finger(d["popx"]+50,d["popy"]+22,"#fff")}</svg>'
U0=d['uy']+5+23; L0=d['ly']+5+23
RY=dict(Line=U0,Rect=U0+50,Circle=U0+100,Node=L0,Arc=L0+50)
def scr(items,body,tool,hint,popup_html='',extra='',toolon=True,cr=None,toast=None,extrude=False,snapopen=False):
    h=svg(d,existing(items)+body,o=(OX,OY))
    h+=top(d,cr or crumb(tool or 'Sketch 1'),'SKETCH')+inputs(d,toolon)+lrail(d,snapopen=snapopen)+rrail(d,tool or '',extrude=extrude)
    h+=(f'<div class="toast">{ic("check",15,"#fff",2.6)} {toast}</div>' if toast else f'<div class="hint">{hint}</div>')
    return frame(d,h+popup_html+extra)
F=[]
add=lambda slug,html: F.append((slug,html))
nseg=[('Type',['Sketch node','Construction'],0)]
lseg=[('Type',['Sketch line','Construction'],0)]; rseg=[('Type',['2-point corner','Center'],0)]
cseg=[('Type',['Center + diameter','2-point','3-point'],0)]; aseg=[('Type',['3-point','Center','Tangent'],0)]
def guides(x,y,col):
    return (f'<line x1="{x}" y1="{y}" x2="{x}" y2="{OY}" stroke="{col}" stroke-width="1" stroke-dasharray="3 4"/>'
            f'<line x1="{x}" y1="{y}" x2="{OX}" y2="{y}" stroke="{col}" stroke-width="1" stroke-dasharray="3 4"/>')
# 01 empty sketch
ORIG=f'<circle cx="{OX}" cy="{OY}" r="5" fill="none" stroke="{t["mute"]}" stroke-width="1.6"/>'
def snapmenu():
    rows=[('Grid',1,True),('Node / Endpoint',1,False),('Midpoint',1,False),('Center',1,False),('Intersection',1,False),
          ('On curve (nearest)',0,False),('Perpendicular',0,False),('Tangent',0,False),('Horizontal / Vertical alignment',0,False)]
    o=f'<div class="snapm"><div class="hd">{ic("grid",16,ACC)}Snapping<span style="font:600 11px Inter;color:#5cf07c;margin-left:6px">ON</span><i class="tg"></i></div>'
    for n,on,g in rows:
        o+=f'<div class="row{"" if on else " offr"}"><i class="cb{" on" if on else ""}">{ic("check",13,"#00231f",3) if on else ""}</i>{n}'+(f'<div class="gs">5<span>mm</span></div>' if g else '')+'</div>'
    return o+'<div class="ft">Snap targets light up green while you draw. Each type toggles on its own; the switch turns all snapping off.</div></div>'
fing=f'<svg class="vp" width="752" height="835" style="z-index:25">{finger(108,416+60+30*2-14,"#fff")}</svg>'
add('empty-sketch-snap-menu', scr([],ORIG+txt(OX+8,OY+18,'Origin',mute,'start',10.5,500),None,
    'Sketch 1 on the <b>Top plane</b> · camera faces the plane · snap menu open from the left rail',toolon=False,cr='<b>bracket.3da</b> › <b>Sketch 1</b>',snapopen=True,
    popup_html=snapmenu()))
# ---- NODE
add('node-pick', scr([],ORIG,'Node','Node · tap, or drag and release, to place <b>one node</b>',
    popup(d,'Node','point',[],[('X','—','mm','empty'),('Y','—','mm','empty')],nseg,note='Snapping is on (change it with <b>Snap</b> on the left rail). Typed X / Y <b>lock</b> as dimensions from the origin.'),railfinger(RY['Node'])))
nx,ny=P(25,80)
b=guides(nx,ny,SNAP)+ORIG+f'<circle cx="{nx}" cy="{ny}" r="15" fill="none" stroke="{SNAP}" stroke-width="2"/>'+node(nx,ny,'start')+finger(nx-6,ny+8,a)
add('node-drag-snap', scr([],b,'Node','Drag · the node jumps to the nearest snap · release to drop it',
    popup(d,'Node','point',[],[('X','25.00','mm','sync'),('Y','80.00','mm','sync')],nseg,note='Typed X / Y <b>lock</b> as dimensions from the origin.'),
    f'<div class="snap" style="left:{nx+72}px;top:{ny-26}px">Snap · grid 5 mm</div>'+dimf(nx,OY+28,'X','25.00','mm','live')+dimf(OX-48,ny,'Y','80.00','mm','live')))
b=guides(nx,ny,t['dim'])+ORIG+node(nx,ny,'start')
add('node-type-y', scr([],b,'Node','Dropped at 25, 80 · tap <b>Y</b> and type <b>85</b> · a typed X / Y locks from the origin',
    popup(d,'Node','point',[],[('X','25.00','mm','sync'),('Y','85','mm','on')],nseg,note='Typed X / Y <b>lock</b> as dimensions from the origin.'),
    dimf(nx,OY+28,'X','25.00','mm','')+dimf(OX-48,ny,'Y','85','mm','on')+numpad2(PADX,PADY,'Y')))
b=guides(*NODE,OR)+ORIG+node(*NODE,'start')
add('node-apply', scr([],b,'Node','Node at 25, 85 · Y typed, so Y is locked from the origin · press <b style="color:#1fa34a">✓ Apply</b>',
    popup(d,'Node','point',[],[('X','25.00','mm',''),('Y','85.00','mm','')],nseg,glow=True,note='Typed X / Y <b>lock</b> as dimensions from the origin. Node stays on after ✓.'),
    dimf(NODE[0],OY+28,'X','25.00','mm','')+dimf(OX-48,NODE[1],'Y','85.00','mm','lock')+applyfinger()))
# ---- LINE (chains node to node; only ✓ Apply finishes)
def Q(X,Y): return P(X,Y)
PA,PB,PC,PD=Q(-55,105),Q(-15,105),Q(-15,75),Q(-70,75)
DAL=f'{math.hypot(15,30):.2f}'
def seg(p,q,dash=False,col=None,w=2.6):
    return f'<line x1="{p[0]}" y1="{p[1]}" x2="{q[0]}" y2="{q[1]}" stroke="{col or sk}" stroke-width="{w}"'+(' stroke-dasharray="8 5"' if dash else '')+'/>'
def ring(p): return f'<circle cx="{p[0]}" cy="{p[1]}" r="15" fill="none" stroke="{SNAP}" stroke-width="2"/>'
def snapb(x,y,s): return f'<div class="snap" style="left:{x}px;top:{y}px">{s}</div>'
def S(x,y): return (x-10,y+40)
FAB=S(250,205); FBC=S(255,250); FCD=S(212,340); FDA=S(185,290)
pnote='Line keeps chaining: each new tap adds a segment from the last node. Tapping the first node closes the loop; the tool stays on. Only <b>✓ Apply</b> finishes.'
def ppop(n,L,A,sx,sy,st=('sync','sync'),glow=False,note=pnote):
    return popup(d,f'Line · segment {n}','line',[('Length',L,'mm',st[0]),('Angle',A,'°',st[1])],[('Start X',sx,'mm',''),('Start Y',sy,'mm','')],lseg,glow=glow,note=note)
# first node
b=ring(PA)+node(*PA,'start','Start node',-12,-16)+finger(PA[0]+4,PA[1]+12,a)
add('line-first-node', scr(['node'],b,'Line','Line · tap the <b>first node</b> · it snaps green',
    ppop(1,'—','—','-55.00','105.00',('empty','empty')),snapb(PA[0]+70,PA[1]-26,'Snap · grid 5 mm')+railfinger(RY['Line'])))
# second node, grid snap
b=seg(PA,PB,True)+ring(PB)+node(*PA,'start','Start node',-12,-16)+node(*PB)+finger(PB[0]+4,PB[1]+12,a)
add('line-second-node', scr(['node'],b,'Line','Line · start node placed · drag to the second node · it snaps green',
    ppop(1,'40.00','0','-55.00','105.00'),
    snapb(PB[0]+62,PB[1]-26,'Snap · grid 5 mm')+dimf(*FAB,'L','40.00','mm','live')+dimf(PA[0]+40,PA[1]+30,'∠','0','°','live')))
# 21 type length of segment 2
b=seg(PA,PB)+seg(PB,PC,True)+node(*PA)+node(*PB,'end','Node 2',12,-16)+node(*PC)
add('line-type-length', scr(['node'],b,'Line','Segment 2 starts at node 2 · tap <b>L</b> on the canvas and type <b>30</b>',
    ppop(2,'30','-90','-15.00','105.00',('on','sync')),
    dimf(*FAB,'L','40.00','mm','')+dimf(*FBC,'L','30','mm','on')+dimf(FBC[0],FBC[1]+34,'∠','-90','°','live')+numpad2(PADX,PADY,'L')))
# 22 third segment
b=seg(PA,PB)+seg(PB,PC)+seg(PC,PD,True)+node(*PA)+node(*PB)+node(*PC)+ring(PD)+node(*PD)+finger(PD[0]+6,PD[1]+14,a)
add('line-more-segments', scr(['node'],b,'Line','Segment 3 · keep tapping nodes · Line stays on until <b style="color:#1fa34a">✓ Apply</b>',
    ppop(3,'55.00','180','-15.00','75.00'),
    dimf(*FAB,'L','40.00','mm','')+dimf(*FBC,'L','30.00','mm','lock')+dimf(*S(230,292),'L','55.00','mm','live')+snapb(*S(150,352),'Snap · grid 5 mm')))
# 23 tap first node: loop closes, tool stays on
pts4=f'{PA[0]},{PA[1]} {PB[0]},{PB[1]} {PC[0]},{PC[1]} {PD[0]},{PD[1]}'
b=f'<polygon points="{pts4}" fill="{ACC}" fill-opacity=".12"/>'+seg(PA,PB)+seg(PB,PC)+seg(PC,PD)+seg(PD,PA)+ring(PA)+node(*PA)+node(*PB)+node(*PC)+node(*PD)
add('line-close-loop', scr(['node'],b,'Line','Loop closed · the closing segment <b>'+DAL+'</b> is locked · Line still on · press <b style="color:#1fa34a">✓ Apply</b>',
    ppop(4,DAL,'63.4','-70.00','75.00',('',''),glow=True,note='Loop closed (4 segments). Typed and closing lengths are locked. <b>✓ Apply</b> finishes; Line stays on.'),
    snapb(*S(140,196),'Snap · first node')+dimf(*FAB,'L','40.00','mm','')+dimf(*FBC,'L','30.00','mm','lock')+dimf(*FCD,'L','55.00','mm','')+dimf(*FDA,'L',DAL,'mm','lock')+applyfinger()))
# applied
b=f'<polygon points="{pts4}" fill="{ACC}" fill-opacity=".20" stroke="{GEO}" stroke-width="2.4"/>'+node(*PA)+node(*PB)+node(*PC)+node(*PD)
add('line-apply', scr(['node'],b,'Line','',toast='Applied · closed loop · Line stays on · tap Line again to leave',
    extra=dimf(*FAB,'L','40.00','mm','')+dimf(*FBC,'L','30.00','mm','lock')+dimf(*FCD,'L','55.00','mm','')+dimf(*FDA,'L',DAL,'mm','lock')))
# ---- RECTANGLE
def rdims(x1,y1):
    x0,y0=R0; dc=t['dim']; yb=y0+26; xr=x1+30
    return (f'<line x1="{x0}" y1="{yb}" x2="{x1}" y2="{yb}" stroke="{dc}" stroke-width="1.2"/><line x1="{x0}" y1="{y0+6}" x2="{x0}" y2="{yb+8}" stroke="{dc}" stroke-width=".8"/><line x1="{x1}" y1="{y0+6}" x2="{x1}" y2="{yb+8}" stroke="{dc}" stroke-width=".8"/>'
            f'<line x1="{xr}" y1="{y0}" x2="{xr}" y2="{y1}" stroke="{dc}" stroke-width="1.2"/><line x1="{x1+6}" y1="{y0}" x2="{xr+8}" y2="{y0}" stroke="{dc}" stroke-width=".8"/><line x1="{x1+6}" y1="{y1}" x2="{xr+8}" y2="{y1}" stroke="{dc}" stroke-width=".8"/>'),((x0+x1)/2,yb),(xr,(y0+y1)/2)
def rshape(x1,y1,style):
    x0,y0=R0
    st={'live':f'fill="none" stroke-dasharray="8 5"','pend':f'fill="{sk}" fill-opacity=".08"'}[style]
    return f'<rect x="{x0}" y="{y1}" width="{x1-x0}" height="{y0-y1}" {st} stroke="{sk}" stroke-width="2.4"/>'
mx,my=R0[0]+(R1[0]-R0[0])*.7,R0[1]+(R1[1]-R0[1])*.72
dl,wp,hp=rdims(mx,my)
b=rshape(mx,my,'live')+dl+node(*R0,'start','Start node',8,52)+finger(mx,my,a)
wv,hv=(mx-R0[0])/3,(R0[1]-my)/3
add('rect-start-drag', scr(['node','line'],b,'Rect','Rectangle · 2-point corner · start node at 0, 0 · drag toward the far corner',
    popup(d,'Rectangle','rect',[('Width',f'{wv:.2f}','mm','sync'),('Height',f'{hv:.2f}','mm','sync')],[('Start X','0.00','mm',''),('Start Y','0.00','mm','')],rseg),
    dimf(wp[0],wp[1],'W',f'{wv:.2f}','mm','live')+dimf(hp[0],hp[1],'H',f'{hv:.2f}','mm','live')+railfinger(RY['Rect']) if False else
    dimf(wp[0],wp[1],'W',f'{wv:.2f}','mm','live')+dimf(hp[0],hp[1],'H',f'{hv:.2f}','mm','live')))
dl,wp,hp=rdims(*R1)
b=rshape(*R1,'live')+dl+node(*R0,'start','Start node',8,52)
add('rect-type-sizes', scr(['node','line'],b,'Rect','W locked at <b>60</b> · now typing <b>H</b> on the canvas · <b>Next</b> hops fields',
    popup(d,'Rectangle','rect',[('Width','60.00','mm','sync'),('Height','40','mm','on')],[('Start X','0.00','mm',''),('Start Y','0.00','mm','')],rseg),
    dimf(wp[0],wp[1],'W','60.00','mm','lock')+dimf(hp[0],hp[1],'H','40','mm','on')+numpad2(PADX,PADY,'H')))
b=rshape(*R1,'pend')+dl+node(*R0,'start','Start node',8,52)+node(*R1,'end','End node',12,-16)
add('rect-end-apply', scr(['node','line'],b,'Rect','End node placed · 60 × 40 · press <b style="color:#1fa34a">✓ Apply</b> to keep it',
    popup(d,'Rectangle','rect',[('Width','60.00','mm',''),('Height','40.00','mm','')],[('Start X','0.00','mm',''),('Start Y','0.00','mm','')],rseg,glow=True),
    dimf(wp[0],wp[1],'W','60.00','mm','lock')+dimf(hp[0],hp[1],'H','40.00','mm','lock')+applyfinger()))
b=rshape(*R1,'pend')+node(*R0,'start','Start node',8,52)+node(*R1,'end','End node',12,-16)+tap(d,580,720)
add('rect-empty-tap-pill', scr(['node','line'],b,'Rect','Tapped empty space · popup <b>shrinks to a pill</b> · nothing applied, nothing lost',
    pill(d,'rect','Rectangle · 60 × 40',glow=True),
    dimf(wp[0],wp[1],'W','60.00','mm','lock')+dimf(hp[0],hp[1],'H','40.00','mm','lock')))
# ---- CIRCLE (center snaps to Node 1)
cx,cy=NODE; ang=math.radians(-30); r2=CR*.85
px,py=cx+r2*math.cos(ang),cy+r2*math.sin(ang)
b=f'<circle cx="{cx}" cy="{cy}" r="{r2}" fill="none" stroke="{sk}" stroke-width="2.2" stroke-dasharray="8 5"/><line x1="{cx}" y1="{cy}" x2="{px}" y2="{py}" stroke="{t["dim"]}" stroke-width="1.2"/>'
b+=f'<circle cx="{cx}" cy="{cy}" r="13" fill="none" stroke="{SNAP}" stroke-width="2.5"/>'+node(cx,cy,'start')+finger(px+4,py-4,a)
add('circle-center-on-node', scr(['node','line','rect'],b,'Circle','Circle · center node <b>snapped to Node 1</b> · drag out the rim · live <b>Ø</b>',
    popup(d,'Circle','circle',[('Diameter',f'{2*r2/3:.2f}','mm','sync')],[('Center X','25.00','mm','sync'),('Center Y','85.00','mm','sync')],cseg),
    f'<div class="snap" style="left:{cx-70}px;top:{cy-34}px">Snap · Node 1</div>'+dimf(cx+(r2+62)*math.cos(ang)+26,cy+(r2+62)*math.sin(ang),'Ø',f'{2*r2/3:.2f}','mm','live')))
px,py=cx+CR*math.cos(ang),cy+CR*math.sin(ang)
b=f'<circle cx="{cx}" cy="{cy}" r="{CR}" fill="none" stroke="{sk}" stroke-width="2.2" stroke-dasharray="8 5"/><line x1="{cx}" y1="{cy}" x2="{px}" y2="{py}" stroke="{t["dim"]}" stroke-width="1.2"/>'+node(cx,cy,'start')
add('circle-type-diameter', scr(['node','line','rect'],b,'Circle','Tap <b>Ø</b> on the canvas and type <b>30</b> · circles take a diameter only',
    popup(d,'Circle','circle',[('Diameter','30','mm','on')],[('Center X','25.00','mm',''),('Center Y','85.00','mm','')],cseg),
    dimf(cx+(CR+40)*math.cos(ang)+16,cy+(CR+40)*math.sin(ang),'Ø','30','mm','on')+numpad2(PADX,PADY,'Ø')))
b=f'<circle cx="{cx}" cy="{cy}" r="{CR}" fill="{sk}" fill-opacity=".08" stroke="{sk}" stroke-width="2.4"/><line x1="{cx}" y1="{cy}" x2="{px}" y2="{py}" stroke="{t["dim"]}" stroke-width="1.2"/>'+node(cx,cy,'start')+node(px,py,'end')
add('circle-end-apply', scr(['node','line','rect'],b,'Circle','Rim node placed · Ø 30 · press <b style="color:#1fa34a">✓ Apply</b>',
    popup(d,'Circle','circle',[('Diameter','30.00','mm','')],[('Center X','25.00','mm',''),('Center Y','85.00','mm','')],cseg,glow=True),
    dimf(cx+(CR+40)*math.cos(ang)+16,cy+(CR+40)*math.sin(ang),'Ø','30.00','mm','lock')+applyfinger()))
# ---- ARC
b=f'<line x1="{AS[0]}" y1="{AS[1]}" x2="{AE[0]}" y2="{AE[1]}" stroke="{sk}" stroke-width="1.6" stroke-dasharray="4 5" opacity=".7"/>'+node(*AS,'start','Start node',-10,24)+node(*AE,'end','End node',-10,24)+finger(*AE,a)
add('arc-start-end', scr(['node','line','rect','circle'],b,'Arc','Arc · 3-point · <b>start node</b>, then <b>end node</b> · next, bend it',
    popup(d,'Arc','arc',[('Radius','—','mm','empty'),('Sweep','—','°','empty')],[('Start X','65.00','mm',''),('Start Y','75.00','mm','')],aseg),
    f'<div class="dimf live" style="left:{(AS[0]+AE[0])/2}px;top:{AS[1]-30}px"><em>Chord</em>42.00<em>mm</em></div>'))
b=f'<path d="M{AS[0]} {AS[1]} A{AR} {AR} 0 0 1 {AE[0]} {AE[1]}" fill="none" stroke="{sk}" stroke-width="2.4" stroke-dasharray="8 5"/>'+node(*AS,'start','Start node',-10,24)+node(*AE,'end','End node',-10,24)+node(*AM,'mid')+finger(*AM,a)
add('arc-bend-middle-node', scr(['node','line','rect','circle'],b,'Arc','Drag the <b>middle node</b> to bend · or type R / angle on the canvas',
    popup(d,'Arc','arc',[('Radius','24.25','mm','sync'),('Sweep','120','°','sync')],[('Start X','65.00','mm',''),('Start Y','75.00','mm','')],aseg),
    dimf(AM[0]-44,AM[1]-32,'R','24.25','mm','live')+dimf(AM[0]+44,AM[1]-32,'∠','120','°','live')))
b=f'<path d="M{AS[0]} {AS[1]} A{AR} {AR} 0 0 1 {AE[0]} {AE[1]}" fill="none" stroke="{sk}" stroke-width="2.6"/>'+node(*AS,'start','Start node',-10,24)+node(*AE,'end','End node',-10,24)+node(*AM,'mid')
add('arc-apply', scr(['node','line','rect','circle'],b,'Arc','Arc R 24.25 · 120° · press <b style="color:#1fa34a">✓ Apply</b>',
    popup(d,'Arc','arc',[('Radius','24.25','mm',''),('Sweep','120','°','')],[('Start X','65.00','mm',''),('Start Y','75.00','mm','')],aseg,glow=True),
    dimf(AM[0]-44,AM[1]-32,'R','24.25','mm','lock')+dimf(AM[0]+44,AM[1]-32,'∠','120','°','lock')+applyfinger()))
# ---- FINISHED
h=svg(d,existing(['rect','circle','node','line','arc'],closed=True),o=(OX,OY))
h+=top(d,'<b>bracket.3da</b> › <b>Sketch 1</b>','SKETCH')+inputs(d,False)+lrail(d)+rrail(d,'',extrude=True)
h+=f'<div class="toast">{ic("check",15,"#fff",2.6)} Arc tapped again · tool off · Sketch 1 ready · 3 closed profiles · Extrude is on the rail</div>'
add('finished-sketch-ready', frame(d,h+railfinger(RY['Arc'])))

body=''.join(f'<div class="frame" id="f{i+1}" data-slug="sketch-{i+1:02d}-{s}" style="width:752px;height:835px">{html}</div>' for i,(s,html) in enumerate(F))
open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'sketch.html'),'w').write(f'<!doctype html><html><head><meta charset="utf-8"><style>{base_css(t)}{css}</style></head><body>{body}</body></html>')
print(len(F))
