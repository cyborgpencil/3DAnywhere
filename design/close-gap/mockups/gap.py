# 3DAnywhere — Closing an open shape, M1 Thumb Rails, inner screen (held like a book). DESIGN ONLY.
# Reuses the sketch helpers (../../sketch/mockups, ../../mockup-kit) and the dimension label styles (../../dimensions/mockups/dims.py, setup part only).
import os, sys, math
GH=os.path.dirname(os.path.abspath(__file__)); DM=os.path.join(GH,'..','..','dimensions','mockups')
src=open(os.path.join(DM,'dims.py')).read(); src=src[:src.index('# 01 auto-locked')]
__file__=os.path.join(DM,'dims.py'); exec(src); os.chdir(GH)
F=[]; add=lambda slug,html: F.append((slug,html))
css+=f"""
.toast.warnt{{background:{OR};color:#2a1200}}
"""
A_,B_,C_,D_,E_=P(-38,93),P(72,93),P(102,53),P(-8,53),P(-41,66)
mm=lambda p,q: math.hypot(q[0]-p[0],q[1]-p[1])/3
GAP=f'{mm(E_,A_):.2f}'; DE=f'{mm(D_,E_):.2f}'; DA=f'{mm(D_,A_):.2f}'
ANG=f'{math.degrees(math.atan2(-(A_[1]-E_[1]),A_[0]-E_[0])):.1f}'
def chain(e,col=GEO,w=2.4,dash_last=False):
    pts=[A_,B_,C_,D_]
    s=''.join(f'<line x1="{p[0]}" y1="{p[1]}" x2="{q[0]}" y2="{q[1]}" stroke="{col}" stroke-width="{w}"/>' for p,q in zip(pts,pts[1:]))
    s+=f'<line x1="{D_[0]}" y1="{D_[1]}" x2="{e[0]}" y2="{e[1]}" stroke="{ACC if dash_last else col}" stroke-width="{w}"'+(' stroke-dasharray="8 5"' if dash_last else '')+'/>'
    return s
def fill(e,op=.20): return f'<polygon points="{A_[0]},{A_[1]} {B_[0]},{B_[1]} {C_[0]},{C_[1]} {D_[0]},{D_[1]} {e[0]},{e[1]}" fill="{ACC}" fill-opacity="{op}"/>'
def openring(p): return f'<circle cx="{p[0]}" cy="{p[1]}" r="14" fill="none" stroke="{OR}" stroke-width="2" stroke-dasharray="4 3"/>'
def touch(p): return f'<circle cx="{p[0]}" cy="{p[1]}" r="17" fill="{ACC}" fill-opacity=".22" stroke="{ACC}" stroke-width="2.4"/>'
def nodes(*ps): return ''.join(node(*p) for p in ps)
def locks(de_state='free',de_val=None,e=None):
    e=e or E_; o=[dim(A_,B_,(0,-22),'110.00','lock'),dim(B_,C_,(0.8*22,-0.6*22),'50.00','lock'),dim(C_,D_,(0,24),'110.00','lock')]
    if de_state:
        L=math.hypot(e[0]-D_[0],e[1]-D_[1]) or 1; nx,ny=-(e[1]-D_[1])/L,(e[0]-D_[0])/L
        if ny>0: nx,ny=-nx,-ny
        o.append(dim(D_,e,(nx*22,ny*22),de_val or f'{mm(D_,e):.2f}',de_state))
    return ''.join(a for a,b in o),''.join(b for a,b in o)
def loupe(fx,fy,body,lx,ly,r=36,z=2.2):
    return (f'<defs><clipPath id="lp"><circle cx="{lx}" cy="{ly}" r="{r}"/></clipPath></defs><g clip-path="url(#lp)"><rect x="{lx-r}" y="{ly-r}" width="{2*r}" height="{2*r}" fill="#1b1e22"/>'
            f'<g transform="translate({lx} {ly}) scale({z}) translate({-fx} {-fy})">{body}</g></g><circle cx="{lx}" cy="{ly}" r="{r}" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="2"/>'
            f'<circle cx="{lx}" cy="{ly}" r="2" fill="#fff"/>')
def gscr(svgbody,html,hint,tool=None,popup_html='',toast=None,extrude=False,warn=False):
    h=svg(d,DEFS+ORIG+svgbody,o=(OX,OY))
    h+=top(d,crumb(tool) if tool else '<b>bracket.3da</b> › <b>Sketch 1</b>','SKETCH')+inputs(d,bool(tool))+lrail(d)+rrail(d,tool or '',extrude=extrude)
    if toast: h+=f'<div class="toast{" warnt" if warn else ""}">{ic("check",15,"#fff" if not warn else "#2a1200",2.6) if not warn else "⚠"} {toast}</div>'
    else: h+=f'<div class="hint">{hint}</div>'
    return frame(d,h+html+popup_html)
def fing(x,y): return f'<svg class="vp" width="752" height="835" style="z-index:25">{finger(x,y,"#fff")}</svg>'
openbadge=lambda p,dx,dy: f'<div class="snap" style="left:{p[0]+dx}px;top:{p[1]+dy}px;background:{OR};color:#2a1200;box-shadow:none">open end</div>'
# 01 open shape
s,h=locks()
add('open-shape', gscr(chain(E_)+openring(A_)+openring(E_)+nodes(A_,B_,C_,D_,E_)+s,h+openbadge(A_,-6,-34)+openbadge(E_,-62,18),
    'Shape is open · <b>2 open ends</b> · no fill and no Extrude until it closes'))
# 02 option A: touch an open end (no tool)
s,h=locks()
sel=lambda p: f'<div class="snap" style="left:{p[0]-6}px;top:{p[1]+30}px;background:{ACC};color:#00231f;box-shadow:none">Selected</div>'
add('tap-select-open-end', gscr(chain(E_)+openring(A_)+touch(E_)+nodes(A_,B_,C_,D_,E_)+s,h+sel(E_)+tap(d,E_[0],E_[1]),
    'Option A · no tool on · <b>tap</b> an open end to select it, then drag it · one finger elsewhere still orbits'))
# 03 dragging toward the other open end, with loupe
M=(E_[0]+(A_[0]-E_[0])*.55+10,E_[1]+(A_[1]-E_[1])*.55)
bs=chain(M,dash_last=True)+openring(A_)+nodes(A_,B_,C_,D_)+touch(M)+node(*M)
s,h=locks(e=M,de_state='live')
add('drag-toward-other-end', gscr(bs+s+loupe(M[0],M[1],chain(M,dash_last=True)+openring(A_)+nodes(A_,B_,C_,D_,M),M[0]+70,M[1]-62),h+fing(M[0]+4,M[1]+10),
    'Drag the selected end toward the other one · the loupe shows what is under your finger'))
# 04 snaps onto the other end
bs=chain(A_,dash_last=True)+nodes(A_,B_,C_,D_)+ring(A_)
s,h=locks(e=A_,de_state='live')
lbd=chain(A_,dash_last=True)+nodes(A_,B_,C_,D_)+ring(A_)
add('snap-node-merge', gscr(bs+s+loupe(A_[0],A_[1],lbd,A_[0]+78,A_[1]-50),h+snapb(A_[0]+86,A_[1]+2,'Snap · node · closes')+fing(A_[0]+4,A_[1]+12),
    'It snaps green to the open end · let go to merge the two nodes'))
# 05 merged, closed
s,h=locks(e=A_,de_state='free')
add('merged-closed', gscr(fill(A_)+chain(A_)+nodes(A_,B_,C_,D_)+s+tag(400,345,'Profile 1 · closed',ACC),h,'',
    toast='Shape closed · the nodes merged · the stretched segment is now 50.00 (still unlocked)',extrude=True))
# 06 branch: dragging an end whose segment is locked
bs=chain(M,dash_last=True)+openring(A_)+nodes(A_,B_,C_,D_)+touch(M)+node(*M)
s,h=locks(e=M,de_state='free')
i=h.rindex('class="dl free"'); h=h[:i]+'class="dl free sel"'+h[i+len('class="dl free"'):]
add('drag-locked-segment-unlocks', gscr(bs+s+loupe(M[0],M[1],chain(M,dash_last=True)+openring(A_)+nodes(A_,B_,C_,D_,M),M[0]+70,M[1]-62),h+fing(M[0]+4,M[1]+10),
    f'This segment was locked at <b>{DE}</b> · dragging its node <b>unlocks</b> it · the length follows the drag'))
# 07 option B: Line on, tap open end 1
lnote='Line keeps chaining. Tapping an open end snaps to it. Only <b>✓ Apply</b> finishes the action; Line stays on.'
lp=lambda L,Ang,st=('empty','empty'),glow=False,note=lnote: popup(d,'Line · segment 1','line',[('Length',L,'mm',st[0]),('Angle',Ang,'°',st[1])],[('Start X','-41.00','mm',''),('Start Y','66.00','mm','')],lseg,glow=glow,note=note)
s,h=locks()
add('line-tap-open-end', gscr(chain(E_)+openring(A_)+nodes(A_,B_,C_,D_,E_)+ring(E_)+s,h+snapb(E_[0]+80,E_[1]-6,'Snap · open end')+fing(E_[0]+4,E_[1]+12),
    'Option B · <b>Line</b> on · tap one open end · it snaps green','Line',lp('—','—')))
# 08 rubber band to open end 2
s,h=locks()
rbd=f'<line x1="{E_[0]}" y1="{E_[1]}" x2="{A_[0]}" y2="{A_[1]}" stroke="{ACC}" stroke-width="2.2" stroke-dasharray="8 5"/>'
fl=((A_[0]+E_[0])/2+44,(A_[1]+E_[1])/2+6)
add('line-rubberband-to-end', gscr(chain(E_)+rbd+nodes(A_,B_,C_,D_,E_)+ring(A_)+s,h+snapb(A_[0]+84,A_[1]+4,'Snap · open end · closes')+lab(*fl,GAP,'live','L ')+fing(A_[0]+4,A_[1]+12),
    'Drag to the other open end · it snaps green · the gap is <b>'+GAP+'</b>','Line',lp(GAP,ANG,('sync','sync'))))
# 09 closing segment locked, popup up
cs=f'<line x1="{E_[0]}" y1="{E_[1]}" x2="{A_[0]}" y2="{A_[1]}" stroke="{ACC}" stroke-width="2.6"/>'
add('closing-length-locked', gscr(fill(E_,.12)+chain(E_)+cs+nodes(A_,B_,C_,D_,E_)+s,h+lab(*fl,GAP,'lock','L '),
    'Shape closes · the closing length <b>'+GAP+'</b> is <b>locked</b> · press <b style="color:#1fa34a">✓ Apply</b>','Line',
    lp(GAP,ANG,('',''),glow=True,note='The closing segment is locked like a typed length. Tap its 🔒 to unlock. ✓ Apply finishes; Line stays on.')+applyfinger()))
# 10 applied: closed, filled, Line stays active
ge=f'<line x1="{E_[0]}" y1="{E_[1]}" x2="{A_[0]}" y2="{A_[1]}" stroke="{GEO}" stroke-width="2.4"/>'
add('applied-line-stays-on', gscr(fill(E_)+chain(E_)+ge+nodes(A_,B_,C_,D_,E_)+s+tag(400,345,'Profile 1 · closed',ACC),h+lab(*fl,GAP,'lock','L '),'',
    'Line',toast='Applied · shape closed · Line stays on · tap Line again to leave',extrude=True))
body=''.join(f'<div class="frame" id="f{i+1}" data-slug="gap-{i+1:02d}-{s_}" style="width:752px;height:835px">{html}</div>' for i,(s_,html) in enumerate(F))
open(os.path.join(GH,'close-gap.html'),'w').write(f'<!doctype html><html><head><meta charset="utf-8"><style>{base_css(t)}{css}</style></head><body>{body}</body></html>')
print(len(F))
