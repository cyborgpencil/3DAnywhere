# Shared building blocks for 3DAnywhere v3 mockups (design-only).
import math
P = {
 'menu':'M4 6h16M4 12h16M4 18h16','undo':'M9 14L4 9l5-5M4 9h11a5 5 0 010 10h-3','redo':'M15 14l5-5-5-5M20 9H9a5 5 0 000 10h3',
 'search':'M11 5a6 6 0 1 0 0 12a6 6 0 1 0 0-12zM16 16l5 5','line':'M5 19L19 5M5 19h0M19 5h0','rect':'M4 6h16v12H4z',
 'circle':'M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16z','arc':'M4 18A9 9 0 0 1 20 18','spline':'M3 17C7 3 11 21 21 7',
 'dim':'M4 8v8M20 8v8M4 12h16M7 9l-3 3 3 3M17 9l3 3-3 3','constraint':'M5 5h5v5H5zM14 14h5v5h-5zM10 10l4 4',
 'sketch':'M4 20l4-1 11-11-3-3L5 16zM14 6l3 3','model':'M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12v9M12 12L4 7.5',
 'construct':'M3 9l9-5 9 5-9 5zM3 15l9 5 9-5','export':'M12 15V3M7 8l5-5 5 5M5 15v4h14v-4','import':'M12 3v12M7 10l5 5 5-5M5 15v4h14v-4',
 'extrude':'M4 18h11l5-4H9zM12 12V3M9 6l3-3 3 3','revolve':'M6 12a6 4 0 1 0 12 0a6 4 0 1 0-12 0M12 3v18',
 'fillet':'M4 20V11a7 7 0 0 1 7-7h9','shell':'M4 6h16v12H4zM7 9h10v6H7z','plus':'M12 5v14M5 12h14','check':'M5 12l5 5 9-10',
 'x':'M6 6l12 12M18 6L6 18','history':'M4 12a8 8 0 1 0 2.3-5.7M4 4v4h4M12 8v4l3 2','home':'M4 11l8-7 8 7v9h-5v-6H9v6H4z',
 'folder':'M3 7h6l2 2h10v10H3z','move':'M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3',
 'grid':'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z','measure':'M3 17L17 3l4 4L7 21zM7 13l2 2M10 10l2 2M13 7l2 2',
 'gear':'M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2',
 'share':'M4 12v8h16v-8M12 3v12M8 7l4-4 4 4','chev':'M9 6l6 6-6 6','chevd':'M6 9l6 6 6-6','layers':'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5',
 'trim':'M8 7l12 10M8 17L20 7M6 4a2 2 0 1 0 0 4a2 2 0 1 0 0-4zM6 16a2 2 0 1 0 0 4a2 2 0 1 0 0-4z','offset':'M5 19V9a4 4 0 0 1 4-4h10M9 19v-7a3 3 0 0 1 3-3h7',
 'mirror':'M12 3v18M9 6L4 18h5zM15 6l5 12h-5z','hole':'M4 6h16v12H4zM12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6z','pattern':'M4 4h4v4H4zM10 4h4v4h-4zM16 4h4v4h-4zM4 10h4v4H4zM4 16h4v4H4z',
 'project':'M4 16l8 4 8-4M12 4v12M8 12l4 4 4-4','point':'M12 10a2 2 0 1 0 0 4a2 2 0 1 0 0-4zM12 3v4M12 17v4M3 12h4M17 12h4',
 'cube':'M12 3l8 4.5v9L12 21l-8-4.5v-9z','eye':'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6z',
 'body':'M5 8l7-4 7 4v8l-7 4-7-4z','play':'M7 5l12 7-12 7z','first':'M6 5v14M19 5l-10 7 10 7z','last':'M18 5v14M5 5l10 7-10 7z',
 'cmd':'M9 6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3z','hand':'M8 13V5a1.5 1.5 0 0 1 3 0v6M11 11V4a1.5 1.5 0 0 1 3 0v7M14 11V5a1.5 1.5 0 0 1 3 0v8c0 4-2 7-6 7s-6-3-7-6l-1-3a1.5 1.5 0 0 1 3-1l1 2',
 'print':'M6 9V3h12v6M6 18H4v-7h16v7h-2M7 14h10v7H7z','sparkle':'M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z','orbit':'M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8zM3 12a9 4 0 1 0 18 0a9 4 0 1 0-18 0',
 'pan':'M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3','zoom':'M11 5a6 6 0 1 0 0 12a6 6 0 1 0 0-12zM16 16l5 5M8 11h6M11 8v6',
 'dots':'M5 12h.01M12 12h.01M19 12h.01','file':'M6 3h8l4 4v14H6zM14 3v4h4',
}
def ic(n, s=20, c='currentColor', w=1.8):
    return f'<svg width="{s}" height="{s}" viewBox="0 0 24 24" fill="none" stroke="{c}" stroke-width="{w}" stroke-linecap="round" stroke-linejoin="round">'+''.join(f'<path d="{d}"/>' for d in [P[n]])+'</svg>'

def iso(x,y,z,cx,cy,s): return (cx+(x-y)*0.866*s, cy+(x+y)*0.5*s - z*s)
def pts(L): return ' '.join(f'{a:.1f},{b:.1f}' for a,b in L)

def box(x0,y0,z0,x1,y1,z1,cx,cy,s,top,right,left,edge,op=1,ew=1.4):
    f=lambda x,y,z: iso(x,y,z,cx,cy,s)
    T=[f(x0,y0,z1),f(x1,y0,z1),f(x1,y1,z1),f(x0,y1,z1)]
    R=[f(x1,y0,z0),f(x1,y1,z0),f(x1,y1,z1),f(x1,y0,z1)]
    L=[f(x0,y1,z0),f(x1,y1,z0),f(x1,y1,z1),f(x0,y1,z1)]
    o=''
    for poly,col in ((R,right),(L,left),(T,top)):
        o+=f'<polygon points="{pts(poly)}" fill="{col}" fill-opacity="{op}" stroke="{edge}" stroke-width="{ew}" stroke-linejoin="round"/>'
    return o

def grid_iso(cx,cy,s,t,R=100):
    o='<g>'
    for v in range(-R,R+1,10):
        maj = v%50==0
        c = t['gmaj'] if maj else t['gmin']; w=1.1 if maj else .7
        a=iso(v,-R,0,cx,cy,s); b=iso(v,R,0,cx,cy,s); o+=f'<line x1="{a[0]:.1f}" y1="{a[1]:.1f}" x2="{b[0]:.1f}" y2="{b[1]:.1f}" stroke="{c}" stroke-width="{w}"/>'
        a=iso(-R,v,0,cx,cy,s); b=iso(R,v,0,cx,cy,s); o+=f'<line x1="{a[0]:.1f}" y1="{a[1]:.1f}" x2="{b[0]:.1f}" y2="{b[1]:.1f}" stroke="{c}" stroke-width="{w}"/>'
    O=iso(0,0,0,cx,cy,s)
    for (x,y,z,col) in ((R,0,0,'#ff4d5e'),(0,R,0,'#4be37a'),(0,0,45,'#4da3ff')):
        e=iso(x,y,z,cx,cy,s); o+=f'<line x1="{O[0]:.1f}" y1="{O[1]:.1f}" x2="{e[0]:.1f}" y2="{e[1]:.1f}" stroke="{col}" stroke-width="1.6" opacity=".85"/>'
    return o+'</g>'

def grid_top(cx,cy,s,t,R=100):
    o='<g>'
    for v in range(-R,R+1,5):
        maj=v%50==0; mid=v%10==0
        c=t['gmaj'] if maj else t['gmin']; w=1.1 if maj else (.7 if mid else .35)
        o+=f'<line x1="{cx+v*s}" y1="{cy-R*s}" x2="{cx+v*s}" y2="{cy+R*s}" stroke="{c}" stroke-width="{w}"/>'
        o+=f'<line x1="{cx-R*s}" y1="{cy+v*s}" x2="{cx+R*s}" y2="{cy+v*s}" stroke="{c}" stroke-width="{w}"/>'
    o+=f'<line x1="{cx}" y1="{cy}" x2="{cx+R*s}" y2="{cy}" stroke="#ff4d5e" stroke-width="1.6" opacity=".8"/>'
    o+=f'<line x1="{cx}" y1="{cy}" x2="{cx}" y2="{cy-R*s}" stroke="#4be37a" stroke-width="1.6" opacity=".8"/>'
    return o+'</g>'

def finger(x,y,col):
    return f'<circle cx="{x}" cy="{y}" r="22" fill="{col}" fill-opacity=".18" stroke="{col}" stroke-width="2"/><circle cx="{x}" cy="{y}" r="6" fill="{col}"/>'
def cursor(x,y):
    return f'<path d="M{x} {y}l0 20 5-5 4 9 3-1.5-4-8.5 7 0z" fill="#fff" stroke="#000" stroke-width="1.2"/>'

def viewport(w,h,state,t,cx=None,cy=None,s=3.0,st=4.6,pointer='finger'):
    """state: empty | planes | sketch | closed | extrude | solid"""
    cx = w/2 if cx is None else cx; cy = h/2 if cy is None else cy
    sk=t['sk']; acc=t['acc']
    o=f'<svg class="vp" width="{w}" height="{h}" viewBox="0 0 {w} {h}" xmlns="http://www.w3.org/2000/svg">'
    o+=f'<defs><radialGradient id="fade" cx="50%" cy="50%" r="55%"><stop offset="0" stop-color="#fff"/><stop offset=".75" stop-color="#fff" stop-opacity=".7"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient><mask id="m"><rect width="{w}" height="{h}" fill="url(#fade)"/></mask></defs>'
    top = state in ('sketch','closed')
    if top:
        o+=f'<g mask="url(#m)">{grid_top(cx,cy,st,t)}</g>'
        x0,y0,x1,y1=cx-30*st,cy-20*st,cx+30*st,cy+20*st
        if state=='closed':
            o+=f'<rect x="{x0}" y="{y0}" width="{x1-x0}" height="{y1-y0}" fill="{sk}" fill-opacity=".20"/>'
        o+=f'<rect x="{x0}" y="{y0}" width="{x1-x0}" height="{y1-y0}" fill="none" stroke="{sk}" stroke-width="2.4"/>'
        for (px,py) in ((x0,y0),(x1,y0),(x1,y1),(x0,y1)):
            o+=f'<rect x="{px-4}" y="{py-4}" width="8" height="8" fill="{t["bg"]}" stroke="{sk}" stroke-width="2"/>'
        # dimensions
        dc=t['dim']
        o+=f'<line x1="{x0}" y1="{y0-28}" x2="{x1}" y2="{y0-28}" stroke="{dc}" stroke-width="1.2"/><line x1="{x0}" y1="{y0-36}" x2="{x0}" y2="{y0-6}" stroke="{dc}" stroke-width=".8"/><line x1="{x1}" y1="{y0-36}" x2="{x1}" y2="{y0-6}" stroke="{dc}" stroke-width=".8"/>'
        o+=f'<line x1="{x1+28}" y1="{y0}" x2="{x1+28}" y2="{y1}" stroke="{dc}" stroke-width="1.2"/><line x1="{x1+6}" y1="{y0}" x2="{x1+36}" y2="{y0}" stroke="{dc}" stroke-width=".8"/><line x1="{x1+6}" y1="{y1}" x2="{x1+36}" y2="{y1}" stroke="{dc}" stroke-width=".8"/>'
        act = state=='sketch'
        def lab(x,y,txt,on):
            bg = acc if on else t['panel']; fg = t['onacc'] if on else t['text']
            return f'<rect x="{x-34}" y="{y-12}" width="68" height="24" rx="5" fill="{bg}" stroke="{dc}" stroke-width="{0 if on else 1}"/><text x="{x}" y="{y+5}" text-anchor="middle" font-size="13" font-weight="600" fill="{fg}" font-family="Inter">{txt}</text>'
        o+=lab((x0+x1)/2,y0-28,'60.00',act)+lab(x1+28,(y0+y1)/2,'40.00',False)
        if state=='closed':
            o+=f'<g font-family="Inter" font-size="11" fill="{sk}"><text x="{(x0+x1)/2-8}" y="{y1+16}">═</text><text x="{x0-16}" y="{(y0+y1)/2+4}">‖</text></g>'
            o+=f'<rect x="{(x0+x1)/2-52}" y="{(y0+y1)/2-13}" width="104" height="26" rx="13" fill="{t["panel"]}" stroke="{sk}"/><text x="{(x0+x1)/2}" y="{(y0+y1)/2+5}" text-anchor="middle" font-size="12" font-weight="600" fill="{sk}" font-family="Inter">Profile 1 · closed</text>'
        if act:
            o+= finger(x1,y1,acc) if pointer=='finger' else cursor(x1+2,y1+2)
            o+=f'<text x="{x0}" y="{y1+26}" font-size="12" fill="{t["mute"]}" font-family="Inter">x 0.00, y 0.00 (center)</text>'
    else:
        o+=f'<g mask="url(#m)">{grid_iso(cx,cy,s,t)}</g>'
        if state=='planes':
            f=lambda x,y,z: iso(x,y,z,cx,cy,s)
            planes=[('Front (XZ)',[f(-45,0,0),f(45,0,0),f(45,0,70),f(-45,0,70)],t['pl'],False),
                    ('Right (YZ)',[f(0,-45,0),f(0,45,0),f(0,45,70),f(0,-45,70)],t['pl'],False),
                    ('Top (XY)',[f(-45,-45,0),f(45,-45,0),f(45,45,0),f(-45,45,0)],acc,True)]
            for name,poly,col,hi in planes:
                o+=f'<polygon points="{pts(poly)}" fill="{col}" fill-opacity="{.30 if hi else .10}" stroke="{col}" stroke-width="{2.2 if hi else 1.2}"/>'
                lx,ly = poly[2] if not hi else poly[1]
                o+=f'<rect x="{lx-4}" y="{ly-24}" width="{len(name)*7.4+16}" height="22" rx="6" fill="{t["panel"]}" stroke="{col}"/><text x="{lx+4}" y="{ly-9}" font-size="12.5" font-weight="600" fill="{t["text"]}" font-family="Inter">{name}</text>'
            hx,hy=iso(15,15,0,cx,cy,s)
            o+= finger(hx,hy,acc) if pointer=='finger' else cursor(hx,hy)
        if state in ('extrude','solid'):
            f=lambda x,y,z: iso(x,y,z,cx,cy,s)
            if state=='extrude':
                o+=f'<polygon points="{pts([f(-30,-20,0),f(30,-20,0),f(30,20,0),f(-30,20,0)])}" fill="{sk}" fill-opacity=".35" stroke="{sk}" stroke-width="2"/>'
                o+=box(-30,-20,0,30,20,25,cx,cy,s,acc,acc,acc,acc,op=.16,ew=1.6)
                a=f(0,0,25); b=f(0,0,52)
                o+=f'<line x1="{a[0]}" y1="{a[1]}" x2="{b[0]}" y2="{b[1]}" stroke="{acc}" stroke-width="3"/><path d="M{b[0]-9} {b[1]+6}L{b[0]} {b[1]-12}L{b[0]+9} {b[1]+6}z" fill="{acc}"/>'
                o+=f'<circle cx="{b[0]}" cy="{b[1]+18}" r="7" fill="{t["bg"]}" stroke="{acc}" stroke-width="2.5"/>'
                o+=f'<rect x="{b[0]+18}" y="{b[1]-6}" width="66" height="24" rx="5" fill="{acc}"/><text x="{b[0]+51}" y="{b[1]+11}" text-anchor="middle" font-size="13" font-weight="700" fill="{t["onacc"]}" font-family="Inter">25.00</text>'
                o+= finger(b[0],b[1]+18,acc) if pointer=='finger' else cursor(b[0]+4,b[1]+22)
            else:
                sh=f(0,0,0)
                o+=f'<ellipse cx="{sh[0]}" cy="{sh[1]+10}" rx="{70*s*0.866}" ry="{38*s*0.5}" fill="#000" opacity=".35"/>'
                o+=box(-30,-20,0,30,20,25,cx,cy,s,t['b1'],t['b2'],t['b3'],t['bedge'],ew=1.2)
    return o+'</svg>'

def thumb(kind,t,w=150,h=96):
    s=1.15; cx=w/2; cy=h/2+14
    o=f'<svg width="{w}" height="{h}" viewBox="0 0 {w} {h}">'
    c=(t['b1'],t['b2'],t['b3'],t['bedge'])
    if kind=='box': o+=box(-30,-20,0,30,20,25,cx,cy,s,*c)
    elif kind=='bracket': o+=box(-30,-10,0,30,10,30,cx,cy+6,s,*c)+box(-30,-10,0,30,40,6,cx,cy+6,s,*c)
    elif kind=='plate': o+=box(-40,-28,0,40,28,5,cx,cy-4,s,*c)
    elif kind=='cyl':
        o+=f'<rect x="{cx-28}" y="{cy-40}" width="56" height="40" fill="{c[1]}"/><ellipse cx="{cx}" cy="{cy}" rx="28" ry="10" fill="{c[1]}"/><ellipse cx="{cx}" cy="{cy-40}" rx="28" ry="10" fill="{c[0]}" stroke="{c[3]}"/><ellipse cx="{cx}" cy="{cy-40}" rx="12" ry="4" fill="{c[2]}"/>'
    elif kind=='lid': o+=box(-30,-20,0,30,20,18,cx,cy+8,s,*c)+box(-32,-22,24,32,22,30,cx,cy+8,s,*c)
    elif kind=='blank':
        o+=box(-34,-34,0,34,34,34,cx,cy+8,0.9,'none','none','none',t['acc'],ew=1)
        o+=f'<text x="{cx}" y="{h-6}" text-anchor="middle" font-size="9" fill="{t["mute"]}" font-family="Inter">400³ build volume</text>'
    elif kind=='svg':
        o+=f'<path d="M{cx-34} {cy-10}C{cx-20} {cy-50} {cx+10} {cy+10} {cx+34} {cy-30}" stroke="{t["sk"]}" stroke-width="2.5" fill="none"/><text x="{cx}" y="{h-8}" text-anchor="middle" font-size="10" fill="{t["mute"]}" font-family="Inter">SVG → sketch</text>'
    return o+'</svg>'

def viewcube(sz,t,label='TOP'):
    s=sz/52; cx=sz/2; cy=sz/2+sz*0.05
    o=f'<svg width="{sz}" height="{sz}" viewBox="0 0 {sz} {sz}">'
    o+=box(-14,-14,-14,14,14,14,cx,cy+8*s,s*0.95,t['vc1'],t['vc2'],t['vc3'],t['line'],ew=1)
    a=iso(0,0,14,cx,cy+8*s,s*0.95); r=iso(14,0,0,cx,cy+8*s,s*0.95); l=iso(0,14,0,cx,cy+8*s,s*0.95)
    fs=max(6,sz/9)
    o+=f'<text x="{a[0]}" y="{a[1]+3}" text-anchor="middle" font-size="{fs}" fill="{t["text"]}" font-family="Inter" font-weight="600">{label}</text>'
    o+=f'<text x="{r[0]}" y="{r[1]+3}" text-anchor="middle" font-size="{fs*0.8}" fill="{t["mute"]}" font-family="Inter">RIGHT</text><text x="{l[0]}" y="{l[1]+3}" text-anchor="middle" font-size="{fs*0.8}" fill="{t["mute"]}" font-family="Inter">FRONT</text>'
    return o+'</svg>'

def popup(kind,x,y,w=236,docked=False,compact=False):
    """Floating context popup: Apply (green check) + Cancel (red X) at TOP, then Size + Location."""
    if kind=='rect':
        title,icn='Rectangle','rect'
        size=[('Width','60.00','mm',True),('Height','40.00','mm',False)]
        loc=[('X (center)','0.00','mm',False),('Y (center)','0.00','mm',False)]
        extra=('Type',['Center','2-point','3-point'],0)
        extra2=('Construction',['Off','On'],0)
    else:
        title,icn='Extrude','extrude'
        size=[('Distance','25.00','mm',True),('Taper','0.0','°',False)]
        loc=[('Start','Profile','',False),('Offset','0.00','mm',False)]
        extra=('Direction',['One side','Symmetric','Two sides'],0)
        extra2=('Result',['New body','Join','Cut'],0)
    def rows(L):
        return ''.join(f'<div class="fld"><label>{a}</label><div class="inp{" on" if on else ""}">{v}{"<i class=caret></i>" if on else ""}<span>{u}</span></div></div>' for a,v,u,on in L)
    def chips(e):
        n,opts,sel=e
        return f'<div class="seg"><label>{n}</label><div>'+''.join(f'<b class="{"sel" if i==sel else ""}">{o}</b>' for i,o in enumerate(opts))+'</div></div>'
    return (f'<div class="pop" style="left:{x}px;top:{y}px;width:{w}px">'
      f'<div class="pop-act"><button class="ok">{ic("check",18,"#fff",2.6)}<span>Apply</span></button><button class="no">{ic("x",18,"#fff",2.6)}<span>Cancel</span></button></div>'
      f'<div class="pop-h"><span class="grip">⋮⋮</span>{ic(icn,16)}<b>{title}</b><span class="mini">{ic("chevd",14)}</span></div>'
      f'<div class="pop-sec">SIZE</div>{rows(size)}<div class="pop-sec">LOCATION</div>{rows(loc)}'
      f'{chips(extra)}{chips(extra2) if not compact else ""}</div>')

def base_css(t):
    return f"""
*{{box-sizing:border-box;margin:0;padding:0}}
body{{background:#000;font-family:Inter,Roboto,sans-serif;color:{t['text']}}}
.frame{{position:relative;overflow:hidden;background:{t['canvas']};margin:0 0 20px 0}}
.vp{{position:absolute;left:0;top:0}}
.abs{{position:absolute}}
.pop{{position:absolute;background:{t['popbg']};border:1px solid {t['popline']};border-radius:{t['rad']}px;box-shadow:0 14px 40px rgba(0,0,0,.55),0 0 0 1px rgba(255,255,255,.03);padding:8px 10px 10px;font-size:12px;z-index:20;backdrop-filter:blur(8px)}}
.pop-act{{display:flex;gap:8px}}
.pop-act button{{flex:1;display:flex;align-items:center;justify-content:center;gap:6px;height:36px;border:0;border-radius:{max(4,t['rad']-4)}px;font:700 13px Inter;color:#fff}}
.pop-act .ok{{background:#1fa34a}} .pop-act .no{{background:#d33a3a}}
.pop-h{{display:flex;align-items:center;gap:7px;margin:8px 0 2px;color:{t['text']};font-size:13px}}
.pop-h .grip{{color:{t['mute']};letter-spacing:-2px;font-size:11px}} .pop-h .mini{{margin-left:auto;color:{t['mute']}}}
.pop-sec{{font-size:9.5px;letter-spacing:1.4px;color:{t['mute']};margin:8px 0 4px;font-weight:700}}
.fld{{display:flex;align-items:center;justify-content:space-between;margin:4px 0}}
.fld label{{color:{t['mute']};font-size:12px}}
.inp{{width:104px;height:28px;border-radius:5px;background:{t['inp']};border:1px solid {t['line']};display:flex;align-items:center;padding:0 8px;font:600 13px Inter;color:{t['text']};position:relative}}
.inp span{{margin-left:auto;color:{t['mute']};font-weight:500;font-size:11px}}
.inp.on{{border-color:{t['acc']};box-shadow:0 0 0 2px {t['acc']}44}}
.caret{{display:inline-block;width:1.5px;height:15px;background:{t['acc']};margin-left:2px}}
.seg{{margin-top:7px}} .seg label{{display:block;color:{t['mute']};font-size:11px;margin-bottom:4px}}
.seg div{{display:flex;background:{t['inp']};border-radius:6px;padding:2px;border:1px solid {t['line']}}}
.seg b{{flex:1;text-align:center;font-size:11px;font-weight:600;padding:5px 2px;border-radius:4px;color:{t['mute']}}}
.seg b.sel{{background:{t['acc']};color:{t['onacc']}}}
"""

def page(title,t,css,frames,W,H):
    body=''.join(f'<div class="frame" id="f{i+1}" data-label="{lab}" style="width:{W}px;height:{H}px">{html}</div>' for i,(lab,html) in enumerate(frames))
    return f'<!doctype html><html><head><meta charset="utf-8"><title>{title}</title><style>{base_css(t)}{css}</style></head><body>{body}</body></html>'
