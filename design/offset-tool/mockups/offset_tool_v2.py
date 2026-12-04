# Offset from the host face (desktop 1280 x 720, 2026-12-04): approach A (face outline comes into a sketch on face as locked
# reference lines) and approach C (Dimension from a sketch line to a reference edge or point, kept as a driving solver constraint).
# Usage: python offset_tool_v2.py, then python ../../mockup-kit/render_v2.py --size 1280x720 --scale 1 offset-0*.html
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'mockup-kit'))
from sketch_tools_kit import *  # noqa: F401,F403

TQ, OR, TXT, REF, WARN = '#2ec4c6', '#ff8a3d', '#e9ecef', '#e9ecef', '#e3b341'
dot = lambda x, y, c=TQ, r=4.5: f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r}" fill="#1b1e21" stroke="{c}" stroke-width="2.2"/>'
svg = lambda *p: f'<svg style="position:absolute;inset:0" width="{W}" height="{H}" fill="none" stroke-linecap="round" stroke-linejoin="round">{"".join(p)}</svg>'
chip2 = lambda x, y, t, c=TQ: (f'<div style="position:absolute;left:{x}px;top:{y}px;background:#1b1e21;border:1px solid {c};border-radius:7px;padding:3px 8px;'
                               f'font-size:11.5px;font-weight:700;color:#d9dde1;white-space:nowrap">{t}</div>')
LOCK = '🔒'


def ref_rect(x0, y0, x1, y1, hi=None):
    """Host face outline as reference lines: dashed light grey, locked. hi = index of a highlighted edge (0 top, 1 right, 2 bottom, 3 left)."""
    edges = [(x0, y0, x1, y0), (x1, y0, x1, y1), (x1, y1, x0, y1), (x0, y1, x0, y0)]
    out = []
    for i, (a, b, c, d) in enumerate(edges):
        col, wd = (OR, 3.2) if i == hi else (REF, 1.8)
        out.append(f'<path d="M{a} {b}L{c} {d}" stroke="{col}" stroke-width="{wd}" stroke-dasharray="8 5"/>')
    out += [dot(x, y, '#8b939b', 3.2) for x, y in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))]
    return ''.join(out)


def dimline(xa, xb, y, label):
    return (f'<path d="M{xa} {y}H{xb}" stroke="{OR}" stroke-width="1.6"/><path d="M{xa} {y - 6}V{y + 6}M{xb} {y - 6}V{y + 6}" stroke="{OR}" stroke-width="1.6"/>'
            , chip2((xa + xb) / 2 - 26, y - 30, label, OR))


def legend(x, y, items):
    rows = ''.join(f'<div style="display:flex;gap:8px;align-items:center;margin:3px 0"><svg width="34" height="8"><path d="M1 4H33" stroke="{c}" stroke-width="2.2"'
                   f'{" stroke-dasharray=\"6 4\"" if dash else ""}/></svg>{t}</div>' for c, dash, t in items)
    return (f'<div style="position:absolute;left:{x}px;top:{y}px;background:#16191c;border:1px solid #2f353b;border-radius:10px;padding:7px 10px;'
            f'font-size:11.5px;color:#c9ced3">{rows}</div>')


TAB = dict(on='')
x0, y0, x1, y1 = X(0), Y(40), X(60), Y(0)  # top face of Extrude 1: 60 x 40 mm

# 01 Face outline comes in as reference (A) ---------------------------------------------------------------------------
cx, cy = X(30), Y(20)
body = svg(f'<rect x="{x0}" y="{y0}" width="{x1 - x0}" height="{y1 - y0}" fill="#9aa4ad10"/>', ref_rect(x0, y0, x1, y1),
           f'<circle cx="{cx}" cy="{cy}" r="44" stroke="{TQ}" stroke-width="2.6"/>', dot(cx, cy))
f1 = sketch_page2('Extrude 1 · top face · <b>Sketch 2</b> · face outline brought in as locked reference · draw, measure or dimension against it', body,
                  chip2(x0, y0 - 34, f'{LOCK} Reference · Extrude 1 · top face · linked', '#8b939b'),
                  legend(880, 470, [(REF, True, 'Reference (locked, never exported or extruded)'), (TQ, False, 'Your sketch geometry')]),
                  note(560, 580, 1, 'Sketch on face (S) copies the picked face\'s outline into the new sketch as dashed reference lines and points. They are locked: you can pick them, measure them and dimension to them, but not move or delete them.', 300),
                  note(880, 150, 2, 'Guess G1 (RESOLVED): references never export, never extrude and never close a profile. Guess G4 (RESOLVED): on a planar face they stay linked and follow the body when it is rebuilt.', 300))
write(HERE, 'offset-01-face-outline', f1)

# 02 Dimension from a sketch line to a reference edge (C) -------------------------------------------------------------
lx = X(8)
d1, d2 = dimline(x0, lx, Y(28), '8.00 mm')
body = svg(f'<rect x="{x0}" y="{y0}" width="{x1 - x0}" height="{y1 - y0}" fill="#9aa4ad10"/>', ref_rect(x0, y0, x1, y1, hi=3),
           f'<path d="M{lx} {Y(36)}V{Y(4)}" stroke="{OR}" stroke-width="3"/>', dot(lx, Y(36)), dot(lx, Y(4)), d1)
f2 = sketch_page2('Extrude 1 · top face · Sketch 2 · <b>Dimension</b> · Line 1 + reference edge · type the distance · Enter ✓', body, d2,
                  CURSOR.format(x0 + 6, Y(14)),
                  dialog(row('Distance', '8.00', True, 'mm'), row('From', 'Line 1'), row('To', f'{LOCK} Ref · left edge'), srow('Kind', ['Driving', 'Reference'], 'Driving'), top=62),
                  note(560, 580, 1, 'Pick a sketch line, then a reference edge or point (or the other way round). Type the distance; the line moves to it and the dimension is kept.', 300),
                  note(880, 150, 2, 'The distance is a normal driving dimension in the solver; the reference side is fixed, so only your line moves. Guess G2 (RESOLVED): type it in the dialog, live preview; on desktop you can also drag.', 300))
write(HERE, 'offset-02-dimension-to-reference', f2)

# 03 Body changes, the line follows (C stays linked) ------------------------------------------------------------------
X1b = X(70)
d1, d2 = dimline(x0, lx, Y(28), '8.00 mm')
body = svg(f'<rect x="{x0}" y="{y0}" width="{X1b - x0}" height="{y1 - y0}" fill="#9aa4ad10"/>',
           f'<rect x="{x0}" y="{y0}" width="{x1 - x0}" height="{y1 - y0}" stroke="#8b939b55" stroke-width="1.2" stroke-dasharray="3 4"/>', ref_rect(x0, y0, X1b, y1),
           f'<path d="M{lx} {Y(36)}V{Y(4)}" stroke="{TQ}" stroke-width="2.6"/>', dot(lx, Y(36)), dot(lx, Y(4)), d1)
f3 = sketch_page2('Extrude 1 · top face · Sketch 2 · Extrude 1 rebuilt (width 60 → 70 mm) · references and dimensions followed', body, d2,
                  chip2(x0, y0 - 34, f'{LOCK} Reference · Extrude 1 · top face · linked', '#8b939b'),
                  chip2(X1b - 120, y1 + 16, '↻ updated from Extrude 1', TQ),
                  note(560, 580, 1, 'When the body changes upstream, the reference lines are rebuilt from the same named face and the solver re-solves: Line 1 stays 8.00 mm from the left edge.', 300),
                  note(880, 150, 2, 'The faint outline is where the face was before; it shows for a moment after a rebuild and then fades.', 300))
write(HERE, 'offset-03-linked-after-change', f3)

# 04 Link lost: fixed copy with a warning chip; Mesh mode note ---------------------------------------------------------
d1, d2 = dimline(x0, lx, Y(28), '8.00 mm')
body = svg(f'<rect x="{x0}" y="{y0}" width="{x1 - x0}" height="{y1 - y0}" fill="#9aa4ad10"/>', ref_rect(x0, y0, x1, y1).replace(REF, WARN),
           f'<path d="M{lx} {Y(36)}V{Y(4)}" stroke="{TQ}" stroke-width="2.6"/>', dot(lx, Y(36)), dot(lx, Y(4)), d1)
f4 = sketch_page2('Extrude 1 · top face · Sketch 2 · source face not found · references kept as a fixed copy', body, d2,
                  chip2(x0, y0 - 34, '⚠ Fixed copy · face not found · not linked', WARN),
                  note(560, 580, 1, 'Guess G4 (RESOLVED): if the source face is no longer a plane, or is deleted, suppressed or rolled back, the references stay where they were as a fixed copy with this warning chip; dimensions to them still hold.', 300),
                  note(880, 150, 2, 'Guess G5 (RESOLVED): in Mesh mode (still disabled in the Mode menu) the face outline comes from the mesh boundary and feature edges as fixed polylines, never linked.', 300))
write(HERE, 'offset-04-fixed-copy-warning', f4)
