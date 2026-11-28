# Shared app chrome for every 3DAnywhere mockup (inner screen, M1 Thumb Rails). Exec'd by sketch.py after its own helpers,
# so sketch, dimensions, close-gap, view-cube and 3d-view frames all get the same top rail, view cube cluster and left rail.
#   top rail (whole strip tappable): breadcrumb · Outliner · constraint-icons toggle · view status · MODE ▾ · input chip
#   view cube cluster: right side, just below the top zone (y >= 209 dp), right of the fold, left of the right rail
#   left rail: no Sketch/Model/Construct mode group (guess, open in DESIGN.md §10); Construct is a tool
from common import viewcube
CHROME=dict(mode='Sketch',view='Top · Ortho',outliner=False,cicons=True,toolon=True,cube='TOP',cubeclass='')
css+=f"""
.top{{height:40px;padding:0 10px;gap:6px;background:{t['panel']}f2;border-bottom:1px solid {t['line']};z-index:12;white-space:nowrap}}
.top .crumb{{font-size:12.5px;overflow:hidden;text-overflow:ellipsis;max-width:250px}}
.tr{{display:flex;align-items:center;gap:4px;height:26px;padding:0 8px;border-radius:13px;border:1px solid {t['line']};color:{t['text']};font:600 11px Inter;background:#0d0e10aa}}
.tr.ic{{width:26px;padding:0;justify-content:center}} .tr.on{{border-color:{ACC};color:{ACC};background:{ACC}1a}}
.tr.mode{{border:1.5px solid {ACC};color:{ACC};background:{ACC}1a;font:800 11px Inter;letter-spacing:.06em}} .tr.mode.open{{box-shadow:0 0 0 3px {ACC}55}}
.tr .cv{{font-size:9px;margin-left:2px}}
.hint,.toast{{top:48px}}
.vb{{position:absolute;width:24px;height:24px;border-radius:7px;background:{t['panel']}ee;border:1px solid {t['line']};display:flex;align-items:center;justify-content:center;color:{t['text']};font:700 12px Inter;z-index:9}}
.vb.on{{border-color:{ACC};color:{ACC};background:{ACC}1f}}
.vcube{{position:absolute;z-index:9}}
"""
VC=dict(x=618,y=212,s=52)   # cube box; buttons sit in two rows to its left
def cubecluster(label='TOP',ortho=True):
    x,y,s=VC['x'],VC['y'],VC['s']
    o=f'<div class="vcube" style="left:{x}px;top:{y}px">{viewcube(s,t,label)}</div>'
    r1=[('↺',''),(ic('home',13),''),('↻',''),('⤢',''),('+','')]
    r2=[('−',''),(ic('pan',13),''),(ic('cube',13),'on' if ortho else ''),(ic('eye',13),''),('','x')]
    for row,yy in ((r1,y),(r2,y+27)):
        for i,(g,c) in enumerate(row):
            if c=='x': continue
            o+=f'<div class="vb {c}" style="left:{x-140+i*27}px;top:{yy}px">{g}</div>'
    return o
def top(d,crumb,mode='SKETCH',view=None,extra=''):
    m=CHROME['mode']
    v=view if view not in (None,'Top plane') else CHROME['view']
    o=(f'<div class="top"><div class="crumb">{crumb}</div><div style="margin-left:auto;display:flex;gap:5px;align-items:center">{extra}'
       f'<div class="tr ic{" on" if CHROME["outliner"] else ""}">{ic("layers",13)}</div>'
       f'<div class="tr ic{" on" if CHROME["cicons"] else ""}">{ic("constraint",13)}</div>'
       f'<div class="tr">{ic("eye",12)} {v}</div>'
       f'<div class="tr mode{" open" if CHROME.get("modeopen") else ""}">{m.upper()}<span class="cv">▾</span></div>'
       f'<div style="width:112px"></div></div></div>')
    return o+cubecluster(CHROME['cube'],'Ortho' in v)
def inputs(d,toolon=True):
    w='draws' if toolon else 'orbits'
    return (f'<div class="tr" style="position:absolute;right:10px;top:7px;z-index:13">{ic("hand",12)} {w}</div>'
            f'<div class="tr ic" style="position:absolute;right:{10+ (64 if toolon else 70)}px;top:7px;z-index:13">{ic("pen",12)}</div>')
def lrail(d,mode='Sketch',snapopen=False,construct=''):
    up=[('construct','Construct','',construct)]
    lo=[('check','Finish sketch','','fin'),('grid','Snap','','open' if snapopen else ''),('undo','Undo','',''),('redo','Redo','',''),('menu','More','','')]
    if mode!='Sketch': lo=lo[1:]
    return rail(d,'L',up,lo).replace('<span>Snap</span>','<span>Snap</span><i class="dot"></i>')
