# Extrude on the desktop (1280 x 720): closed profile (Add / Cut / New) and open sketch (Thickness), panel v2 with live handle.
# Usage: python extrude_v2.py, then python ../../mockup-kit/render_v2.py --size 1280x720 --scale 1 extrude-0*.html
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'mockup-kit'))
from desktop_kit import *  # noqa: F401,F403
from desktop_kit import _rot  # noqa: E402

S, C = 4.2, (700, 400)
TQ = '#2ec4c6'
seg = lambda *a, sel=0: '<div class="seg">' + ''.join(f'<div{" class=sel" if i == sel else ""}>{t}</div>' for i, t in enumerate(a)) + '</div>'
P = lambda p: proj(p, s=S, c=C)


def tint(solids, col=TQ, op=.40):
    faces = []
    for b in solids:
        for ps, n in b:
            q = [P(p) for p in ps]
            faces.append((sum(t[2] for t in q) / len(q), q, _rot(n, OBLIQUE)[1] >= -0.02))
    faces.sort(key=lambda f: -f[0])
    out = ''.join(f'<polygon points="{" ".join(f"{x:.1f},{y:.1f}" for x, y, _ in q)}" fill="{col}" fill-opacity="{op * (.45 if back else 1):.2f}" '
                  f'stroke="{col}" stroke-opacity="{.35 if back else .9}" stroke-width="1.4" stroke-linejoin="round"/>' for _, q, back in faces)
    return f'<svg style="position:absolute;left:0;top:0" width="{W}" height="{H}">{out}</svg>'


def handle(depth):
    base, tip = P((0, 0, 12)), P((0, 0, 12 + depth))
    return (f'<svg style="position:absolute;left:0;top:0" width="{W}" height="{H}">'
            f'<line x1="{base[0]:.1f}" y1="{base[1]:.1f}" x2="{tip[0]:.1f}" y2="{tip[1]:.1f}" stroke="{TQ}" stroke-width="2.5" stroke-dasharray="5 3"/>'
            f'<circle cx="{tip[0]:.1f}" cy="{tip[1]:.1f}" r="7" fill="{TQ}" stroke="#0d1f20" stroke-width="2"/>'
            f'<path d="M{tip[0]-4:.1f} {tip[1]+1:.1f}l4 -5 4 5" fill="none" stroke="#0d1f20" stroke-width="2"/></svg>'), tip


PANEL_CSS = '<style>.dialog{background:#262a2ed9;backdrop-filter:blur(8px);width:248px}</style>'

# 01: closed profile (a rectangle sketched on the top of the base plate) previewed as a live translucent tool body + depth handle
h1, t1 = handle(20)
dlg1 = (PANEL_CSS + '<div class="dialog" style="top:62px">'
        '<div class="row">Depth<div class="field act">20.00 mm</div></div>'
        f'<div class="row">Direction<div class="dirc">{seg("One side", "Both")}<div class="flip">⇅</div></div></div>'
        f'<div class="row">Result{seg("Add", "Cut", "New")}</div>'
        '<div class="dbtns"><div class="no">✗ Cancel</div><div class="ok">✓ OK</div></div></div>')
f1 = page(part_svg('lit', s=S, c=C, solids=[BRACKET[0]]), tint([box(-20, -12, 12, 20, 12, 32)]), h1,
          chip(t1[0] + 14, t1[1] - 12, '20.00 mm'), dlg1,
          pill('Part 1 · <b>Extrude</b> · Sketch 2 · live preview'),
          left_rail_live('part', on='Extrude'), right_rail_live('part', on=''), SLIDERS, cube_block(OBLIQUE, 'Persp'), TRIAD, tabs(),
          '<div class="note" style="left:350px;top:90px"><b>1</b>Drag the on-canvas depth handle or type a depth. Enter / ✓ OK applies and closes the panel; Esc / ✗ Cancel discards.</div>',
          '<div class="note" style="left:350px;top:185px"><b>2</b>Result (Add, Cut, New) shows only when a body already exists; every closed profile in the sketch extrudes together.</div>',
          '<div class="note" style="left:480px;top:520px"><b>3</b>Opening Extrude from a sketch turns to the default iso view so the live preview is visible.</div>',
          bg=LIT_BG)
write(HERE, 'extrude-01-closed-profile', f1)
# 02: open sketch, Thickness 0 = surface, thickness > 0 = solid wall
h2, t2 = handle(20)
dlg2 = (PANEL_CSS + '<div class="dialog" style="top:62px">'
        '<div class="row">Depth<div class="field">20.00 mm</div></div>'
        f'<div class="row">Direction<div class="dirc">{seg("One side", "Both")}<div class="flip">⇅</div></div></div>'
        '<div class="row">Thickness<div class="field act">2.00 mm</div></div>'
        f'<div class="row">Result{seg("Surface", "Solid", sel=1)}</div>'
        f'<div class="row">Body{seg("Add", "Cut", "New")}</div>'
        '<div class="dbtns"><div class="no">✗ Cancel</div><div class="ok">✓ OK</div></div></div>')
wall_pts = [(-25, -5, 12), (-5, 8, 12), (10, -8, 12), (30, 4, 12)]
wall_top = [(x, y, z + 20) for x, y, z in wall_pts]
wall_q = []
for i in range(len(wall_pts) - 1):
    a, b, c, d = P(wall_pts[i]), P(wall_pts[i + 1]), P(wall_top[i + 1]), P(wall_top[i])
    wall_q.append(f'<polygon points="{a[0]:.1f},{a[1]:.1f} {b[0]:.1f},{b[1]:.1f} {c[0]:.1f},{c[1]:.1f} {d[0]:.1f},{d[1]:.1f}" fill="#2ec4c644" stroke="#2ec4c6" stroke-width="1.4"/>')
wall = ''.join(wall_q) + '<polyline points="' + ' '.join(f'{x:.1f},{y:.1f}' for x, y, _ in (P(p) for p in wall_pts)) + '" fill="none" stroke="#2ec4c6" stroke-width="2.6"/>'
f2 = page(part_svg('lit', s=S, c=C, solids=[BRACKET[0]]), f'<svg style="position:absolute;left:0;top:0" width="{W}" height="{H}">{wall}</svg>', h2, dlg2,
          pill('Part 1 · <b>Extrude</b> · open sketch · thickness makes a wall'),
          left_rail_live('part', on='Extrude'), right_rail_live('part', on=''), SLIDERS, cube_block(OBLIQUE, 'Persp'), TRIAD, tabs(),
          '<div class="note" style="left:350px;top:130px"><b>4</b>Thickness 0.00 mm gives a surface (Result locked to Surface). Any value above 0 turns it into a solid wall and shows Body.</div>',
          bg=LIT_BG)
write(HERE, 'extrude-02-open-sketch-thickness', f2)

PICK_CSS = (
    PANEL_CSS
    + '<style>'
    + '.dialog.pick-dlg{left:108px;width:258px}'
    + '.dlg-sel{background:#1b1e21;border:1px solid #3a4046;border-radius:8px;color:#d9dde1;padding:4px 8px;font-size:12px;width:146px}'
    + '.chips{display:flex;flex-wrap:wrap;gap:4px;margin:2px 0 6px}'
    + '.chip-rm{display:inline-flex;align-items:center;gap:6px;background:#1b1e21;border:1px solid #2ec4c6;border-radius:999px;padding:3px 8px;font-size:11px;color:#d9dde1}'
    + '.chip-x{color:#8b939b;font-weight:700}'
    + '.pick-cnt{font-size:11px;color:#8b939b;margin:2px 0 4px}'
    + '</style>'
)

# 03: Fusion-style profile picking (Sketch chooser, Pick mode, Profiles/Curves/Faces/Bodies filter, nested hole + removable chips)
h3, t3 = handle(20)
dlg3 = (
    PICK_CSS + '<div class="dialog pick-dlg" style="top:62px">'
    '<div class="row">Sketch<div class="dlg-sel">Sketch 2 &#9662;</div></div>'
    f'<div class="row">Regions{seg("All closed", "Pick", sel=1)}</div>'
    f'<div class="row">Filter{seg("Profiles", "Curves", "Faces", "Bodies", sel=0)}</div>'
    '<div class="pick-cnt">2 of 3 selected</div>'
    '<div class="chips"><span class="chip-rm">Profile 1 <span class="chip-x">&#10005;</span></span>'
    '<span class="chip-rm">Profile 3 (hole) <span class="chip-x">&#10005;</span></span></div>'
    '<div class="row">Depth<div class="field act">20.00 mm</div></div>'
    f'<div class="row">Direction<div class="dirc">{seg("One side", "Both")}<div class="flip">&#8645;</div></div></div>'
    f'<div class="row">Result{seg("Add", "Cut", "New")}</div>'
    '<div class="dbtns"><div class="no">&#10007; Cancel</div><div class="ok">&#10003; OK</div></div></div>'
)
sk3 = (
    f'<svg style="position:absolute;left:0;top:0" width="{W}" height="{H}">'
    '<rect x="590" y="250" width="210" height="145" fill="rgba(46,196,198,.20)" stroke="#2ec4c6" stroke-width="2.2"/>'
    '<circle cx="655" cy="322" r="28" fill="rgba(27,30,33,.72)" stroke="#8b939b" stroke-width="1.6" stroke-dasharray="5 4"/>'
    '<circle cx="745" cy="322" r="26" fill="rgba(46,196,198,.28)" stroke="#2ec4c6" stroke-width="2.2"/>'
    '</svg>'
)
f3 = page(
    part_svg('lit', s=S, c=C, solids=[BRACKET[0]]),
    sk3,
    tint([box(-22, -12, 12, 18, 12, 32)]),
    h3,
    chip(t3[0] + 14, t3[1] - 12, '20.00 mm'),
    dlg3,
    pill('Part 1 &#183; <b>Extrude</b> &#183; pick profiles (nested holes selectable)'),
    left_rail_live('part', on='Extrude'),
    right_rail_live('part', on=''),
    SLIDERS,
    cube_block(OBLIQUE, 'Persp'),
    TRIAD,
    tabs(),
    '<div class="note" style="left:350px;top:80px"><b>5</b>Source sketch stays visible while Extrude/Revolve is open; auto-hides on OK. Pick adds/removes closed regions, including nested holes.</div>',
    '<div class="note" style="left:350px;top:175px"><b>6</b>Filter switches between Profiles, Curves, Faces, and Bodies; removable chips let you drop individual picks.</div>',
    bg=LIT_BG,
)
write(HERE, 'extrude-03-profile-pick', f3)

# 04: Open-curve pick with Curves filter active and wall thickness preview
h4, t4 = handle(20)
dlg4 = (
    PICK_CSS + '<div class="dialog pick-dlg" style="top:62px">'
    '<div class="row">Sketch<div class="dlg-sel">Sketch 2 &#9662;</div></div>'
    f'<div class="row">Filter{seg("Profiles", "Curves", "Faces", "Bodies", sel=1)}</div>'
    '<div class="pick-cnt">1 of 2 curves selected</div>'
    '<div class="chips"><span class="chip-rm">Curve 1 <span class="chip-x">&#10005;</span></span></div>'
    '<div class="row">Depth<div class="field">20.00 mm</div></div>'
    f'<div class="row">Direction<div class="dirc">{seg("One side", "Both")}<div class="flip">&#8645;</div></div></div>'
    '<div class="row">Thickness<div class="field act">2.00 mm</div></div>'
    f'<div class="row">Result{seg("Surface", "Solid", sel=1)}</div>'
    f'<div class="row">Body{seg("Add", "Cut", "New")}</div>'
    '<div class="dbtns"><div class="no">&#10007; Cancel</div><div class="ok">&#10003; OK</div></div></div>'
)
c4_svg = (
    f'<svg style="position:absolute;left:0;top:0" width="{W}" height="{H}">'
    '<polyline points="595,355 660,310 735,345" fill="none" stroke="#2ec4c6" stroke-width="3.2"/>'
    '<polyline points="620,390 745,390" fill="none" stroke="#8b939b" stroke-width="2" stroke-dasharray="5 4"/>'
    f'{wall}</svg>'
)
f4 = page(
    part_svg('lit', s=S, c=C, solids=[BRACKET[0]]),
    c4_svg,
    h4,
    dlg4,
    pill('Part 1 &#183; <b>Extrude</b> &#183; Curves filter &#183; 1 curve picked'),
    left_rail_live('part', on='Extrude'),
    right_rail_live('part', on=''),
    SLIDERS,
    cube_block(OBLIQUE, 'Persp'),
    TRIAD,
    tabs(),
    '<div class="note" style="left:350px;top:110px"><b>7</b>Filter: Curves lets the user pick specific open chains in a mixed or open sketch and thicken only those into walls or surfaces.</div>',
    bg=LIT_BG,
)
write(HERE, 'extrude-04-curve-pick', f4)
