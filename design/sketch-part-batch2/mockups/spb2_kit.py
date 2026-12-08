# Shared helpers for the CH-SKETCH-PART-BATCH frames (spb2-*). Copied from sketch_part_batch_v2.py helpers; no frames are written here.
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'mockup-kit'))
from desktop_kit import (  # noqa: E402
    BRACKET,
    CURSOR,
    H,
    I,
    LIT_BG,
    OBLIQUE,
    SLIDERS,
    TOP,
    TRIAD,
    W,
    chip,
    cube_block,
    gizmo_svg,
    grid_svg,
    left_rail_live,
    page,
    part_svg,
    pill,
    proj,
    right_rail_live,
    right_slider,
    tabs,
    write,
)
from sketch_tools_kit import EXTRA_CSS, note  # noqa: E402

SPB_CSS = EXTRA_CSS + '''
.mlabel{font-size:9.5px;letter-spacing:.6px;text-transform:uppercase;color:var(--dim);font-weight:700;margin:2px 0 2px 4px;align-self:flex-start}
.mdd{width:62px;height:30px;border-radius:9px;background:var(--bg);border:1px solid var(--line);display:flex;align-items:center;justify-content:space-between;padding:0 6px 0 8px;box-sizing:border-box;font-size:11.5px;font-weight:700;color:var(--txt);margin-bottom:4px}
.mdd i{border:4px solid transparent;border-top-color:var(--dim);margin-top:4px}
.panel{position:absolute;background:#262a2ef0;border:1px solid var(--line);border-radius:16px;padding:12px 14px;box-shadow:0 8px 24px #000a;color:var(--txt);font-size:12px}
.selbar{position:absolute;left:368px;top:54px;padding:6px 10px;background:#262a2ed9;border:1px solid var(--line);border-radius:14px;display:flex;gap:8px;align-items:center;box-shadow:0 8px 24px #0008}
.selbar .seg{display:flex;background:var(--bg);border-radius:8px;padding:2px;gap:2px}
.selbar .seg div{padding:4px 8px;border-radius:6px;font-size:11px;color:var(--dim)}
.selbar .seg .sel{background:var(--panel2);color:var(--txt);font-weight:600}
.outl{position:absolute;right:84px;top:60px;bottom:56px;width:236px;background:#262a2ef2;border:1px solid var(--line);border-radius:16px;padding:10px;display:flex;flex-direction:column;gap:6px}
.oh{display:flex;align-items:center;justify-content:space-between;font-size:12px;font-weight:700;color:var(--txt);padding:2px 4px 6px;border-bottom:1px solid var(--line)}
.orow{display:flex;align-items:center;gap:6px;padding:5px 7px;border-radius:8px;font-size:12px;color:var(--txt)}
.orow.sel{background:#2ec4c622;border:1px solid #2ec4c688}
.orow.dim{color:var(--dim)}
.orow .tag{margin-left:auto;font-size:10px;padding:1px 6px;border-radius:999px;background:#1b1e21;border:1px solid var(--line);color:var(--dim)}
.orow .tag.hid{border-color:#ff8a3d88;color:#ff8a3d}
.eye{width:16px;height:16px;flex:none;display:inline-flex;align-items:center;justify-content:center;color:var(--txt)}
.eye.off{color:#6d767e}
.btn.newsk{border:1px solid var(--tq);background:#2ec4c622;color:var(--tq)}
.toggle-row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:6px 8px;border-radius:8px}
.sw{width:34px;height:18px;border-radius:999px;background:#1b1e21;border:1px solid var(--line);position:relative;flex:none}
.sw i{position:absolute;top:2px;left:2px;width:12px;height:12px;border-radius:6px;background:var(--dim)}
.sw.on{background:#2ec4c633;border-color:var(--tq)}
.sw.on i{left:18px;background:var(--tq)}
.field.focus{border:2px solid var(--tq);box-shadow:0 0 0 2px #2ec4c633}
.sfx{color:var(--dim);font-size:11.5px;margin-left:6px;flex:none}
.chipbar{display:flex;flex-wrap:wrap;gap:5px;margin-top:2px}
.pchip{font-size:11px;padding:3px 8px;border-radius:999px;background:#1b1e21;border:1px solid var(--tq);color:var(--txt)}
.ubtn{display:flex;align-items:center;justify-content:center;gap:6px;padding:6px 10px;border-radius:9px;border:1px solid #ff8a3d;background:#ff8a3d22;color:#ffd166;font-weight:700;font-size:11.5px}
.ubtn.off{border-color:var(--line);background:var(--bg);color:var(--dim);font-weight:600}
'''

INNER_CSS = '''
:root{--bg:#1b1e21;--panel:#262a2e;--panel2:#2f3439;--line:#3a4046;--txt:#d9dde1;--dim:#8b939b;--tq:#2ec4c6;--or:#ff8a3d}
*{box-sizing:border-box;margin:0;padding:0}
body{width:752px;height:835px;overflow:hidden;position:relative;background:radial-gradient(ellipse at 50% 40%, #2a3036 0%, #17191c 100%);font-family:Inter,Roboto,"Segoe UI",sans-serif;color:var(--txt);user-select:none}
.crease{position:absolute;left:376px;top:0;bottom:0;border-left:1px dashed #3a404688;pointer-events:none}
.rail{position:absolute;top:10px;bottom:56px;width:68px;background:var(--panel);border:1px solid var(--line);border-radius:18px;padding:8px 0;display:flex;flex-direction:column;align-items:center;gap:4px}
.rail.l{left:10px}.rail.r{right:10px}
.btn{width:56px;min-height:46px;border-radius:12px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;font-size:9.5px;color:var(--txt);text-align:center}
.btn svg{width:19px;height:19px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.btn.on{border:1.5px solid var(--tq);background:#2ec4c622;color:var(--tq)}
.btn.newsk{border:1.5px solid var(--tq);background:#2ec4c622;color:var(--tq)}
.btn.off{opacity:.45}
.mdd{width:58px;min-height:44px;border-radius:10px;background:var(--bg);border:1px solid var(--line);display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;gap:4px}
.pill{position:absolute;left:50%;transform:translateX(-50%);top:12px;background:#262a2ef0;border:1px solid var(--line);border-radius:12px;padding:7px 14px;font-size:12px;white-space:nowrap}
.pill b{color:var(--tq)}
.slider{position:absolute;top:300px;height:210px;width:26px;border-radius:13px;background:#262a2ed9;border:1px solid var(--line);display:flex;flex-direction:column;align-items:center;justify-content:space-between;padding:8px 0;font-size:9px;font-weight:700}
.slider.l{left:84px;color:var(--tq)}.slider.r{right:84px;color:var(--or)}
.tabs{position:absolute;left:10px;right:10px;bottom:8px;height:46px;background:var(--panel);border:1px solid var(--line);border-radius:14px;display:flex;align-items:center;gap:6px;padding:0 8px}
.tab{min-height:44px;padding:0 12px;border-radius:9px;display:inline-flex;align-items:center;gap:6px;font-size:12px}
.tab.sel{background:var(--panel2);border-bottom:2px solid var(--tq)}
.card{position:absolute;background:#262a2ef2;border:1px solid var(--line);border-radius:16px;padding:10px;box-shadow:0 8px 24px #000a;display:flex;flex-direction:column;gap:8px;font-size:12px}
.tbtn{min-height:44px;padding:0 12px;border-radius:10px;border:1px solid var(--line);background:var(--bg);display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px;color:var(--txt)}
.tbtn.pri{border-color:var(--tq);background:#2ec4c622;color:var(--tq);font-weight:700}
.tbtn.warn{border-color:var(--or);background:#ff8a3d22;color:#ffd166;font-weight:700}
.mi{min-height:44px;padding:0 12px;border-radius:10px;display:flex;align-items:center;gap:8px;font-size:13px}
.mi.hov{background:var(--panel2);color:var(--tq)}
.note{position:absolute;font-size:10.5px;color:#0d1f20;background:#ffd166;border-radius:10px;padding:5px 8px;box-shadow:0 3px 10px #0008;max-width:210px;line-height:1.3}
.note b{display:inline-flex;width:16px;height:16px;border-radius:8px;background:#0d1f20;color:#ffd166;align-items:center;justify-content:center;font-size:9.5px;margin-right:4px}
'''

EYE_OPEN = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6z"/><circle cx="12" cy="12" r="2.5"/></svg>'
EYE_SLASH = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6z"/><path d="M4 4l16 16"/></svg>'


def pg(*parts, bg=LIT_BG):
    return page(*parts, bg=bg).replace('</style>', SPB_CSS + '</style>', 1)


def inner_pg(body_html):
    return f'<!doctype html><html><head><meta charset="utf-8"><style>{INNER_CSS}</style></head><body>{body_html}<div class="crease"></div></body></html>'


def sketch_rail_with_new(on='', new_active=False):
    r = left_rail_live('sketch', on=on)
    marker = '<div class="sep"></div>'
    new_btn = (
        '<div class="btn newsk' + (' on' if new_active else '') + '">'
        '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>New sketch</div>'
    )
    i = r.index(marker)
    return r[: i + len(marker)] + new_btn + r[i + len(marker) :]


def sel_bar(active='Body'):
    seg = ''.join(f'<div class="{"sel" if x == active else ""}">{x}</div>' for x in ('Auto', 'Body', 'Vertex', 'Edge', 'Face'))
    return f'<div class="selbar"><span style="color:var(--dim);font-size:11px">Select</span><div class="seg">{seg}</div><div class="seg"><div>X-ray</div></div></div>'


def quad_svg(pts3d, cam=OBLIQUE, s=4.2, c=(640, 400), fill='#2ec4c622', stroke='#2ec4c6', label='', lpos=None, dash=''):
    q = [proj(p, cam, s, c) for p in pts3d]
    pstr = ' '.join(f'{x:.1f},{y:.1f}' for x, y, _ in q)
    da = f' stroke-dasharray="{dash}"' if dash else ''
    lbl = ''
    if label:
        lx, ly = lpos if lpos else (sum(t[0] for t in q) / len(q), sum(t[1] for t in q) / len(q))
        lbl = f'<text x="{lx:.1f}" y="{ly:.1f}" fill="{stroke}" font-size="12" font-weight="700" text-anchor="middle" font-family="Inter">{label}</text>'
    return f'<polygon points="{pstr}" fill="{fill}" stroke="{stroke}" stroke-width="1.6"{da}/>{lbl}'


def sketch_wire_svg(pts3d, cam=OBLIQUE, s=4.2, c=(640, 400), stroke='#2ec4c6', fill='#2ec4c618', dash=''):
    q = [proj(p, cam, s, c) for p in pts3d]
    pstr = ' '.join(f'{x:.1f},{y:.1f}' for x, y, _ in q)
    da = f' stroke-dasharray="{dash}"' if dash else ''
    dots = ''.join(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="3.5" fill="{stroke}"/>' for x, y, _ in q)
    return f'<polygon points="{pstr}" fill="{fill}" stroke="{stroke}" stroke-width="2"{da}/>{dots}'


def world_origin_svg(cam=OBLIQUE, s=4.2, c=(640, 400)):
    ox, oy, _ = proj((0, 0, 0), cam, s, c)
    xx, xy, _ = proj((55, 0, 0), cam, s, c)
    yx, yy, _ = proj((0, 55, 0), cam, s, c)
    zx, zy, _ = proj((0, 0, 40), cam, s, c)
    return (
        f'<path d="M{ox:.1f} {oy:.1f}L{xx:.1f} {xy:.1f}" stroke="#e5534b" stroke-width="2.2"/>'
        f'<path d="M{ox:.1f} {oy:.1f}L{yx:.1f} {yy:.1f}" stroke="#57ab5a" stroke-width="2.2"/>'
        f'<path d="M{ox:.1f} {oy:.1f}L{zx:.1f} {zy:.1f}" stroke="#539bf5" stroke-width="1.8" stroke-dasharray="4 3"/>'
        f'<circle cx="{ox:.1f}" cy="{oy:.1f}" r="7" fill="#ffd166" stroke="#1b1e21" stroke-width="2"/>'
        f'<circle cx="{ox:.1f}" cy="{oy:.1f}" r="2.2" fill="#1b1e21"/>'
        f'<text x="{ox + 12:.1f}" y="{oy + 16:.1f}" fill="#ffd166" font-size="11" font-weight="700" font-family="Inter">Origin (fixed)</text>'
        f'<text x="{xx + 8:.1f}" y="{xy + 4:.1f}" fill="#e5534b" font-size="11" font-weight="700" font-family="Inter">+X</text>'
        f'<text x="{yx - 12:.1f}" y="{yy + 4:.1f}" fill="#57ab5a" font-size="11" font-weight="700" font-family="Inter">+Y</text>'
    )

