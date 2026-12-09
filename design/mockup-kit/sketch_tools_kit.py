# Shared pieces for the planned sketch-tool, wider SVG and motion frames (desktop 1280 x 720).
# Built on desktop_kit.py so the frames keep the current look (graphite, turquoise, orange, same rails and dialogs).
# Canvas scale is the built 4 px per mm; the sketch origin sits at (440, 460) like the other desktop sketch frames.
import os, sys
HERE_KIT = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE_KIT)
from desktop_kit import *  # noqa: F401,F403
from desktop_kit import I, W, H, left_rail, right_rail, SLIDERS, cube_block, TOP, tabs, pill, page  # noqa: F401

OX, OY, PPM = 440, 460, 4
X = lambda mm: OX + PPM * mm
Y = lambda mm: OY - PPM * mm

I.update(
    polygon='<path d="M12 3l8 6-3 11H7L4 9z"/>', ellipse='<ellipse cx="12" cy="12" rx="9" ry="5.5"/>',
    offset='<path d="M4 20V8a4 4 0 0 1 4-4h12"/><path d="M9 20v-8a3 3 0 0 1 3-3h8"/>',
    trim='<circle cx="6" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><path d="M8 7.5L20 17M8 16.5L20 7"/>',
    mirror='<path d="M12 3v18" stroke-dasharray="2 2"/><path d="M9 7L4 17h5zM15 7l5 10h-5z"/>',
    layers='<path d="M12 4l8 4-8 4-8-4z"/><path d="M4 12l8 4 8-4"/><path d="M4 16l8 4 8-4"/>',
    trace='<rect x="3.5" y="3.5" width="17" height="17" rx="2" stroke-dasharray="3 2.5"/><path d="M7 16c2-7 4-7 5-3s3 3 5-4"/>',
    machine='<path d="M12 3v10M8 13h8v4H8zM4 20h16"/>',
    play='<path d="M7 4l13 8-13 8z"/>', pause='<path d="M7 4v16M17 4v16"/>', step='<path d="M6 5v14M10 5l9 7-9 7z"/>',
    joint='<circle cx="8" cy="12" r="4"/><circle cx="17" cy="12" r="3"/><path d="M12 12h2"/>', loop='<path d="M4 12a6 6 0 0 1 6-6h8l-3-3M20 12a6 6 0 0 1-6 6H6l3 3"/>')

GRID = (f'<svg style="position:absolute;inset:0" width="{W}" height="{H}"><defs><pattern id="g" width="20" height="20" patternUnits="userSpaceOnUse">'
        '<path d="M20 0H0V20" fill="none" stroke="#3b434c"/></pattern><pattern id="G" width="100" height="100" patternUnits="userSpaceOnUse">'
        f'<path d="M100 0H0V100" fill="none" stroke="#525e6a"/></pattern></defs><rect width="{W}" height="{H}" fill="url(#g)"/>'
        f'<rect width="{W}" height="{H}" fill="url(#G)"/><path d="M0 {OY}H{W}" stroke="#e5534b55" stroke-width="1.5"/>'
        f'<path d="M{OX} 0V{H}" stroke="#57ab5a55" stroke-width="1.5"/></svg>')


def seg(items, sel):
    return '<div class="seg">' + ''.join(('<div class="sel">' if i == sel else '<div>') + i + '</div>' for i in items) + '</div>'


def row(label, value, act=False, unit=''):
    return f'<div class="row">{label}<div class="field{" act" if act else ""}">{value}{(" " + unit) if unit else ""}</div></div>'


def srow(label, items, sel):
    return f'<div class="row">{label}{seg(items, sel)}</div>'


def dialog(*rows, top=62, left=None, width=None):
    st = f'top:{top}px' + (f';left:{left}px' if left is not None else '') + (f';width:{width}px' if width else '')
    return (f'<div class="dialog" style="{st}">' + ''.join(rows) + '<div class="dbtns"><div class="no">✗ Cancel</div><div class="ok">✓ OK</div></div></div>')


def rail_sketch(on='', show_cons=True, shapes=True):
    """Live Sketch left rail with Mode drop-down, Project, Shapes and Modify flyouts."""
    _ = shapes
    return left_rail_live('sketch', on=on, show_cons=show_cons)


def rail_svg(on='', off=()):
    """SVG Mode (Alt+4) left rail: Layers, Offset, Hatch, Outline, Combine, Trace, Extrude, Machine."""
    items = [
        ('layers', 'Layers'),
        ('offset', 'Offset'),
        ('hatch', 'Hatch'),
        ('strokeOutline', 'Outline'),
        ('combine', 'Combine'),
        ('trace', 'Trace'),
        ('extrude', 'Extrude'),
        ('machine', 'Machine'),
    ]
    head = '<div class="mlabel">Mode</div><div class="mdd">SVG<i></i></div>'
    body = ''.join(
        f'<div class="btn{" on" if l == on else (" off" if l in off else "")}"><svg viewBox="0 0 24 24">{I[k]}</svg>{l}</div>'
        for k, l in items
    )
    return (
        f'<div class="rail l">{head}{body}<div class="spacer"></div><div class="sep"></div>'
        f'<div class="btn{" on" if on == "Features" else ""}"><svg viewBox="0 0 24 24">{I["feat"]}</svg>Features</div></div>'
    )


def btn2(key, label, on):
    return f'<div class="btn{" on" if on else ""}"><svg viewBox="0 0 24 24">{I[key]}</svg>{label}<i class="flyc"></i></div>'


def flyout(top, items, active, left=84):
    """Small menu that opens to the right of a rail button: items = [(icon key, name, shortcut)]."""
    rows = ''.join(
        f'<div class="fo2{" on" if n == active else ""}"><svg viewBox="0 0 24 24">{I[k]}</svg><span>{n}</span>{f"<span class=\\\"kbd\\\">{s}</span>" if s else ""}</div>'
        for k, n, s in items)
    return f'<div class="cmenu flym" style="left:{left}px;top:{top}px;min-width:150px">{rows}</div>'


def note(x, y, n, text, w=None):
    return f'<div class="note" style="left:{x}px;top:{y}px{(";max-width:" + str(w) + "px") if w else ""}"><b>{n}</b>{text}</div>'


EXTRA_CSS = '''
.flyc{position:absolute;right:3px;bottom:3px;border:4px solid transparent;border-bottom-color:var(--dim);border-right-color:var(--dim);width:0;height:0}
.btn{position:relative}
.flym{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:6px;box-shadow:0 8px 24px #0009}
.fo2{display:flex;align-items:center;gap:9px;padding:7px 8px;border-radius:8px;font-size:12.5px;color:var(--txt)}
.fo2 svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.fo2 span:nth-child(2){flex:1}
.fo2.on{background:var(--panel2);box-shadow:inset 3px 0 0 var(--tq)}
.lbl{position:absolute;font-size:11.5px;font-weight:700;font-family:Inter,sans-serif}
'''


def page2(*a, **k):
    return page(*a, **k).replace('</style>', EXTRA_CSS + '</style>', 1)


def sketch_page2(text, *parts, on='', right=None, show_cons=True):
    if right is None:
        right = '' if on else 'Select'
    return page2(GRID, *parts, pill(text), rail_sketch(on, show_cons=show_cons), right_rail_live('sketch', on=right), SLIDERS, cube_block(TOP, 'Ortho'),
                 tabs(active='Sketch 1', extra=('Sketch 1',)))
