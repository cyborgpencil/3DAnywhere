# 3DAnywhere — Dimensions, M1 Thumb Rails, inner screen. DESIGN ONLY. Reuses ../../sketch/mockups/sketch.py and the shared ../../mockup-kit helpers.
import os, math, sys
HERE=os.path.dirname(os.path.abspath(__file__)); SK=os.path.join(HERE,'..','..','sketch','mockups'); sys.path.insert(0,os.path.join(HERE,'..','..','mockup-kit'))
_sk=os.path.join(SK,'sketch.py'); __file__=_sk; exec(open(_sk).read()); __file__=os.path.join(HERE,'dims.py'); os.chdir(HERE)
import common
common.P['unlock']='M8 11V8a4 4 0 0 1 7.7-1.5M5 11h14v10H5z'
F=[]; add=lambda slug,html: F.append((slug,html))
css+=f"""
.dl{{position:absolute;transform:translate(-50%,-50%);height:26px;display:flex;align-items:center;border-radius:6px;background:{t['panel']};border:1.5px solid {OR};color:{OR};font:700 12.5px Inter;z-index:8;white-space:nowrap;overflow:hidden}}
.dl .v{{padding:0 7px}} .dl .lk{{width:25px;height:100%;display:flex;align-items:center;justify-content:center;background:{OR}26;border-left:1px solid {OR}66}}
.dl.free{{border:1.5px dashed {t['mute']};color:{t['text']}}} .dl.free .lk{{background:#ffffff0f;border-left-color:#ffffff26}}
.dl.ref{{border-color:#4a5058;color:{t['mute']};font-weight:600;font-style:italic}}
.dl.live{{border:1.5px dashed {ACC};color:{ACC}}} .dl.live .lk{{display:none}}
.dl.sel{{box-shadow:0 0 0 3px {ACC}88}} .dl.on{{border-color:{ACC};color:{t['text']};box-shadow:0 0 0 3px {ACC}44}} .dl.on .lk{{background:{ACC}22;border-left-color:{ACC}66}}
.dl.bad{{border-color:{OR};color:{OR};border-style:dashed;box-shadow:0 0 0 3px {OR}55}}
.warn{{background:{OR}1c;border:1px solid {OR};border-radius:8px;padding:7px 8px;color:#ffd6b8;font-size:11px;line-height:1.35;margin-top:4px}} .warn b{{color:{OR}}}
.refbtn{{margin-top:6px;height:30px;border-radius:7px;background:{OR};color:#2a1200;font:700 12px Inter;display:flex;align-items:center;justify-content:center}}
.pop-act .ok.dis{{opacity:.35;filter:grayscale(.6)}}
"""
MC={'lock':OR,'free':t['mute'],'ref':'#6a7078','live':ACC,'sel':OR,'on':ACC,'bad':OR}
DEFS='<defs>'+''.join(f'<marker id="ar{k}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 1L10 5L0 9z" fill="{c}"/></marker>' for k,c in MC.items())+'</defs>'
def lab(x,y,val,st='lock',pre=''):
    v=f'({pre}{val})' if st=='ref' else f'{pre}{val}'
    lk={'lock':ic('lock',12,OR,2.2),'free':ic('unlock',12,t['mute'],2.2),'on':ic('lock',12,ACC,2.2),'sel':ic('lock',12,OR,2.2),'bad':''}.get(st,'')
    return f'<div class="dl {st}" style="left:{x}px;top:{y}px"><span class="v">{v}</span>'+(f'<i class="lk">{lk}</i>' if lk else '')+'</div>'
def dim(p,q,ov,val,st='lock',pre='',lp=None):
    c=MC[st]; dash=' stroke-dasharray="5 4"' if st in ('free','live','ref','bad') else ''
    L=math.hypot(*ov) or 1; ux,uy=ov[0]/L,ov[1]/L
    p2=(p[0]+ov[0],p[1]+ov[1]); q2=(q[0]+ov[0],q[1]+ov[1])
    s=''.join(f'<line x1="{a[0]+ux*4}" y1="{a[1]+uy*4}" x2="{b[0]+ux*5}" y2="{b[1]+uy*5}" stroke="{c}" stroke-width="1" opacity=".8"/>' for a,b in ((p,p2),(q,q2)))
    s+=f'<line x1="{p2[0]}" y1="{p2[1]}" x2="{q2[0]}" y2="{q2[1]}" stroke="{c}" stroke-width="1.3"{dash} marker-start="url(#ar{st})" marker-end="url(#ar{st})"/>'
    m=lp or ((p2[0]+q2[0])/2,(p2[1]+q2[1])/2)
    return s,lab(m[0],m[1],val,st,pre)
A_,B_,C_,D_=LQ; ACX,ACY=AM[0],AS[1]+AR*math.cos(math.radians(60))
def geo(hl=None):
    o=DEFS
    o+=f'<polygon points="{PTS4}" fill="{ACC}" fill-opacity=".14" stroke="{GEO}" stroke-width="2.4"/>'
    (x0,y0),(x1,y1)=R0,R1
    o+=f'<rect x="{x0}" y="{y1}" width="{x1-x0}" height="{y0-y1}" fill="{ACC}" fill-opacity=".14" stroke="{GEO}" stroke-width="2.4"/>'
    o+=f'<circle cx="{NODE[0]}" cy="{NODE[1]}" r="{CR}" fill="{ACC}" fill-opacity=".14" stroke="{GEO}" stroke-width="2.4"/>'
    o+=f'<path d="M{AS[0]} {AS[1]} A{AR} {AR} 0 0 1 {AE[0]} {AE[1]}" fill="none" stroke="{GEO}" stroke-width="2.4"/>'
    if hl: o+=hl
    for p in LQ+[R0,R1,(x1,y0),(x0,y1),AS,AE,NODE]: o+=node(*p)
    o+=txt(NODE[0],NODE[1]+22,'Node 1',ACC,'middle',11,700)
    return o
def circ_d(st='lock'):
    a=math.radians(45); p=(NODE[0]-CR*math.cos(a),NODE[1]-CR*math.sin(a)); q=(NODE[0]+CR*math.cos(a),NODE[1]+CR*math.sin(a))
    c=MC[st]; s=f'<line x1="{p[0]}" y1="{p[1]}" x2="{q[0]}" y2="{q[1]}" stroke="{c}" stroke-width="1.3" marker-start="url(#ar{st})" marker-end="url(#ar{st})"/>'
    s+=f'<line x1="{q[0]}" y1="{q[1]}" x2="{q[0]+18}" y2="{q[1]+18}" stroke="{c}" stroke-width="1.3"/>'
    return s,lab(q[0]+60,q[1]+28,'30.00',st,'Ø ')
def arc_r(st='lock',sta='lock'):
    c=MC[st]; top=(ACX,ACY-AR)
    s=f'<line x1="{ACX}" y1="{ACY}" x2="{top[0]}" y2="{top[1]}" stroke="{c}" stroke-width="1.3" marker-end="url(#ar{st})"/><line x1="{top[0]}" y1="{top[1]}" x2="{top[0]}" y2="{top[1]-12}" stroke="{c}" stroke-width="1.3"/>'
    c2=MC[sta]; r=26
    s+=f'<line x1="{ACX}" y1="{ACY}" x2="{AE[0]}" y2="{AE[1]}" stroke="{c2}" stroke-width="1" stroke-dasharray="3 3"/><line x1="{ACX}" y1="{ACY}" x2="{AS[0]}" y2="{AS[1]}" stroke="{c2}" stroke-width="1" stroke-dasharray="3 3"/>'
    s+=f'<path d="M{ACX-r*math.sin(math.radians(60))} {ACY-r*math.cos(math.radians(60))} A{r} {r} 0 0 1 {ACX+r*math.sin(math.radians(60))} {ACY-r*math.cos(math.radians(60))}" fill="none" stroke="{c2}" stroke-width="1.3" marker-start="url(#ar{sta})" marker-end="url(#ar{sta})"/>'
    s+=f'<line x1="{ACX}" y1="{ACY}" x2="{ACX}" y2="{ACY+18}" stroke="{c2}" stroke-width="1"/>'
    return s,lab(ACX,top[1]-26,'24.25',st,'R ')+lab(ACX,ACY+32,'120.00°',sta,'∠ ')
def auto(skip=(),over={}):
    st=lambda k: over.get(k,'lock')
    items=[]
    if 'BC' not in skip: items.append(dim(B_,C_,(22,0),'30.00',st('BC'),lp=(B_[0]+22,(B_[1]+C_[1])/2+14)))
    if 'DA' not in skip: items.append(dim(D_,A_,(-0.894*22,-0.447*22),'33.54',st('DA')))
    if 'XY' not in skip: items.append(('',lab(NODE[0]-14,NODE[1]+CR+22,'25.00',st('XY'),'X ')+lab(NODE[0]+CR+44,NODE[1]-8,'85.00',st('XY'),'Y ')))
    if 'W' not in skip: items.append(dim(R0,(R1[0],R0[1]),(0,24),'60.00',st('W')))
    if 'H' not in skip: items.append(dim((R1[0],R0[1]),R1,(24,0),'40.00',st('H')))
    if 'D' not in skip: items.append(circ_d(st('D')))
    if 'ARC' not in skip: items.append(arc_r(st('ARC'),st('ANG')))
    return ''.join(a for a,b in items),''.join(b for a,b in items)
def rr(active):
    h=rrail(d,'',extrude=True)
    if active: h=h.replace(rb(d,'dim','Dimension','D',''),rb(d,'dim','Dimension','D','sk'))
    return h
def dscr(svgx,html,hint,tool=False,popup_html='',crumbx=None):
    h=svg(d,geo()+svgx,o=(OX,OY)) if not isinstance(svgx,tuple) else svg(d,geo(svgx[0])+svgx[1],o=(OX,OY))
    h+=top(d,crumbx or (crumb('Dimension') if tool else '<b>bracket.3da</b> › <b>Sketch 1</b>'),'SKETCH')+inputs(d,tool)+lrail(d)+rr(tool)
    h+=f'<div class="hint">{hint}</div>'
    return frame(d,h+html+popup_html)
dseg=[('Type',['Driving (locked)','Reference'],0)]
def dpop(title,val,vst,p1,p2,seg=dseg,glow=False,note='',dis=False,unit='mm'):
    h=popup(d,title,'dim',[('Value',val,unit,vst),('Precision','0.01',unit,'')],[('Pick 1',p1,'',''),('Pick 2',p2,'','' if p2!='—' else 'empty')],seg,glow=glow,note=note)
    h=h.replace('>LOCATION<','>PICKS<')
    return h.replace('class="ok','class="ok dis',1) if dis else h
def fing(x,y): return f'<svg class="vp" width="752" height="835" style="z-index:25">{finger(x,y,"#fff")}</svg>'
LOCKN='Typed sizes are <b>locked</b> (driving) dimensions. Tap the <b>lock</b> on a label to unlock it.'
# 01 auto-locked after drawing
s,h=auto()
add('auto-locked-after-drawing', dscr(s,h,'Typed sizes, the closing segment and Node 1 X / Y (from the origin) are <b>locked</b> · tap 🔒 to unlock'))
# 02 unlock toggle
s,h=auto(over={'H':'free'})
hx,hy=R1[0]+24,(R1[1]+R0[1])/2
add('unlock-toggle', dscr(s,h+fing(hx+30,hy),'One tap on the lock · <b>H 40.00</b> is unlocked (dashed, open lock) · the height can change now'))
# 03 dimension tool, pick a line
hl=f'<line x1="{C_[0]}" y1="{C_[1]}" x2="{D_[0]}" y2="{D_[1]}" stroke="{ACC}" stroke-width="7" stroke-opacity=".35"/><line x1="{C_[0]}" y1="{C_[1]}" x2="{D_[0]}" y2="{D_[1]}" stroke="{ACC}" stroke-width="2.8"/>'
s,h=auto()
mid=((C_[0]+D_[0])/2,(C_[1]+D_[1])/2)
add('tool-pick-line', dscr((hl,s),h+fing(mid[0]+2,mid[1]+4),'Dimension · tap a line with no dimension yet (Line 3) · or two picks: node + node, node + line',True,
    dpop('Dimension','—','empty','Line 3','—',note='One pick: a line length, circle Ø or arc R + angle. Two picks: a distance. Then drag or tap to place the label.')))
# 04 place the length label
nv=(0,26)
ls,ll=dim(C_,D_,nv,'55.00','live',lp=(mid[0],mid[1]+nv[1]))
add('place-length', dscr((hl,s+ls),h+ll+fing(mid[0]+6,mid[1]+nv[1]+24),'Drag the label to place it · it measures <b>55.00</b> now · let go, then type a value',True,
    dpop('Dimension · Line 3','55.00','sync','Line 3','—')))
# 05 typed value
ls,ll=dim(C_,D_,nv,'50','on',lp=(mid[0],mid[1]+nv[1]))
add('type-value', dscr((hl,s+ls),h+ll.replace('<span class="v">50</span>','<span class="v">50<i class="caret"></i></span>')+numpad2(PADX,PADY,'Value'),
    'Type <b>50</b> · the line follows · <b style="color:#1fa34a">✓ Apply</b> keeps it as a locked dimension',True,
    dpop('Dimension · Line 3','50','on','Line 3','—',glow=True,note='Units mm · precision 0.01 (defaults).')))
# 06 circle diameter
hlc=f'<circle cx="{NODE[0]}" cy="{NODE[1]}" r="{CR}" fill="none" stroke="{ACC}" stroke-width="6" stroke-opacity=".35"/>'
s,h=auto(over={'D':'sel'})
add('circle-diameter', dscr((hlc,s),h+fing(NODE[0]-CR*0.7-6,NODE[1]-CR*0.7+4),'Tap the circle · its <b>Ø 30.00</b> dimension is picked · circles take a diameter only',True,
    dpop('Dimension · Circle 1','30.00','sync','Circle 1','—',seg=dseg)))
# 07 arc radius + angle
hla=f'<path d="M{AS[0]} {AS[1]} A{AR} {AR} 0 0 1 {AE[0]} {AE[1]}" fill="none" stroke="{ACC}" stroke-width="7" stroke-opacity=".35"/>'
s,h=auto(over={'ARC':'sel','ANG':'sel'})
pa=popup(d,'Dimension · Arc 1','dim',[('Radius','24.25','mm','sync'),('Sweep','120.00','°','sync')],[('Pick 1','Arc 1','',''),('Pick 2','—','','empty')],
    [('Show',['Radius + angle','Radius','Angle'],0),('Type',['Driving (locked)','Reference'],0)]).replace('>LOCATION<','>PICKS<')
add('arc-radius-angle', dscr((hla,s),h+fing(AM[0]+30,AM[1]+6),'Tap the arc · <b>R 24.25</b> and <b>∠ 120.00°</b> are both placed · each has its own lock',True,pa))
# 08 node-to-line distance
hl2=f'<line x1="{B_[0]}" y1="{B_[1]}" x2="{C_[0]}" y2="{C_[1]}" stroke="{ACC}" stroke-width="7" stroke-opacity=".35"/><circle cx="{NODE[0]}" cy="{NODE[1]}" r="12" fill="none" stroke="{ACC}" stroke-width="2.4"/>'
s,h=auto(skip=('BC',))
ys=NODE[1]
ds=f'<line x1="{NODE[0]}" y1="{NODE[1]+12}" x2="{NODE[0]}" y2="{ys+5}" stroke="{ACC}" stroke-width="1"/><line x1="{C_[0]}" y1="{C_[1]+4}" x2="{C_[0]}" y2="{ys+5}" stroke="{ACC}" stroke-width="1"/>'
ds+=f'<line x1="{C_[0]}" y1="{ys}" x2="{NODE[0]}" y2="{ys}" stroke="{ACC}" stroke-width="1.3" stroke-dasharray="5 4" marker-start="url(#arlive)" marker-end="url(#arlive)"/>'
add('node-to-line-distance', dscr((hl2,s+ds),h+lab(322,ys,'40.00','live')+fing(NODE[0]+14,NODE[1]-8),
    'Two picks: <b>Node 1</b>, then <b>Line 2</b> · the distance is measured square to the line',True,
    dpop('Dimension · distance','40.00','sync','Node 1','Line 2',note='Distance from a node to a line, or between two nodes.')))
# 09 over-constrained warning
s,h=auto()
yt=R1[1]-22
os_,ol=dim((R0[0],R1[1]),R1,(0,-22),'60.00','bad')
warn=(f'<div class="warn">⚠ <b>Over-constrained.</b> The width is already locked by <b>60.00</b> (bottom edge). <b style="color:#5cf07c">✓</b> adds this one as a reference.</div>'
      f'<div class="refbtn">Use this one · unlock 60.00</div>')
add('overconstrained-warning', dscr(s+os_,h+ol,'<b>Over-constrained</b> · ✓ adds it as a reference · or use this one and unlock 60.00 · ✗ cancels',True,
    dpop('Dimension · Line 6','60.00','sync','Line 6','—',seg=[],note=warn,glow=True)))
# 10 reference dimension
rs,rl=dim((R0[0],R1[1]),R1,(0,-22),'60.00','ref')
add('reference-dimension', dscr(s+rs,h+rl,'After ✓ · <b>(60.00)</b> is a reference dimension · grey, in parentheses · it never drives the size',True,
    dpop('Dimension · Line 6','60.00','','Line 6','—',seg=[('Type',['Driving (locked)','Reference'],1)],note='Reference: read-only, follows the geometry. Switch to Driving only if the other size is unlocked.')))
# 11 edit later
s,h=auto(over={'BC':'on'})
bx,by=B_[0]+22,(B_[1]+C_[1])/2+14
h=h.replace('<span class="v">30.00</span>','<span class="v">32<i class="caret"></i></span>')
add('edit-value-later', dscr(s,h+numpad2(PADX,PADY,'Value'),'Tap any dimension value later · the popup opens on its number · type <b>32</b>',False,
    dpop('Dimension · Line 2','32','on','Line 2','—',glow=True,note='Editing a locked size moves the geometry. Unlocked or reference sizes can\'t be typed here.')))
body=''.join(f'<div class="frame" id="f{i+1}" data-slug="dim-{i+1:02d}-{s_}" style="width:752px;height:835px">{html}</div>' for i,(s_,html) in enumerate(F))
open(os.path.join(HERE,'dims.html'),'w').write(f'<!doctype html><html><head><meta charset="utf-8"><style>{base_css(t)}{css}</style></head><body>{body}</body></html>')
print(len(F))
