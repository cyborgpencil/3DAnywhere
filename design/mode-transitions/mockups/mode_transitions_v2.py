# Mode transitions on the desktop (1280 x 720): other-mode objects auto-hide through the Outliner eyes (default for now),
# an object turned back on is drawn ghosted (about 30%, no shading, edges kept, not pickable with plain Select), and
# cross-mode picking like Fusion: Project (Shift+P) in Sketch (linked reference or copy) and sketch profiles picked in Part.
# Every frame is drawn with the built Outliner (flat rows: grip, eye, lock, name, tag, menu) and the built names (Extrude 1,
# Sketch 2). BUILT: mt-01 to mt-17 (auto-hide, 2D/3D ghost, hover to select, Select other, Project / Copy with planar-face
# linking & curved copy notes, Break link, Extrude and Revolve taking a ghost sketch profile or axis); mt-07 to mt-09
# (tool previews) are built with the panel apply rule. Every Sketch frame shows the built Project rail button (under Show cons.).
# Usage: python mode_transitions_v2.py, then python ../../mockup-kit/render_v2.py --size 1280x720 --scale 1 mt-*.html
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'mockup-kit'))
from desktop_kit import *  # noqa: F401,F403
from desktop_kit import _rot  # noqa: E402
from sketch_tools_kit import note, seg, row, srow, GRID, X, Y, TOP, EXTRA_CSS  # noqa: E402

S, C = 4.2, (560, 410)
LINK = '#b18cff'   # linked reference geometry (violet), distinct from sketch lines and the grey face-outline references
GEO = '#e9ecef'
OFF = ('Shell', 'Pattern')
P = lambda p: proj(p, s=S, c=C)

CSS_X = EXTRA_CSS + '''
.mlabel{font-size:9.5px;letter-spacing:.6px;text-transform:uppercase;color:var(--dim);font-weight:700;margin:2px 0 2px 4px;align-self:flex-start}
.mdd{width:62px;height:30px;border-radius:9px;background:var(--bg);border:1px solid var(--line);display:flex;align-items:center;justify-content:space-between;padding:0 6px 0 8px;box-sizing:border-box;font-size:11.5px;font-weight:700;color:var(--txt);margin-bottom:4px}
.mdd i{border:4px solid transparent;border-top-color:var(--dim);margin-top:4px}
.mi{display:flex;align-items:center;gap:8px;padding:7px 8px;border-radius:8px;font-size:12.5px;color:var(--txt)}
.mi .ck{width:12px;color:var(--tq);font-weight:700}
.mi span.n{flex:1}
.mi.on{background:var(--panel2);box-shadow:inset 3px 0 0 var(--tq)}
.mi .soon{font-size:10px;border:1px solid var(--line);border-radius:6px;padding:1px 5px;color:var(--dim)}
.bpanel{position:absolute;right:84px;top:56px;width:276px;bottom:58px;display:flex;flex-direction:column;background:#262a2ecc;border:1px solid var(--line);border-radius:16px;box-shadow:0 8px 24px #0008;color:var(--txt);font-size:12px}
.bph{display:flex;align-items:center;padding:8px 10px 0;font-size:13px;font-weight:700}
.bpt{display:flex;gap:6px;padding:6px 8px 0}
.bpt span{flex:1;text-align:center;font-size:12px;line-height:14px;padding:3px 2px;color:var(--txt)}
.bps{margin:6px 8px 0;height:26px;border:1px solid var(--line);border-radius:6px;background:#141619;color:var(--dim);font-size:12px;line-height:26px;padding:0 8px}
.bpl{padding:8px 6px 10px}
.brow{display:flex;align-items:center;gap:2px;min-height:32px;border-radius:6px;padding-right:4px}
.brow .bg{width:12px;color:#5d656c;font-size:10px;letter-spacing:-2px}
.brow .bi{width:28px;height:28px;display:flex;align-items:center;justify-content:center}
.brow .bi svg{width:13px;height:13px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.brow .bn{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.brow.off .bn{opacity:.55}
.brow.sel{background:#1fd1c129}
.brow .tag{flex:none;font-size:9.5px;line-height:14px;padding:0 5px;margin-right:2px;border:1px solid #8b939b80;border-radius:6px;color:#8b939b;white-space:nowrap}
.brow .tag.g{color:#cfd5da;border-color:#5d656c}
.blk{font-size:11px;color:var(--dim);margin-top:6px}
.pk{display:inline-flex;align-items:center;gap:6px;padding:4px 8px;border-radius:8px;background:var(--bg);border:1px solid var(--line);font-size:12px;color:var(--txt);margin:3px 4px 0 0}
.pk i{width:9px;height:9px;border-radius:5px;display:inline-block}
.pk u{text-decoration:none;color:var(--dim);margin-left:3px}
.pk.add{color:var(--dim);border-style:dashed}
.axrow{display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:3px}
.fw{display:flex;margin:4px 0 8px}.fw div{flex:1;text-align:center;white-space:nowrap}
.res{margin-top:8px;font-size:11.5px;line-height:1.5;color:var(--dim);background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:7px 9px}
.res b{color:var(--txt);font-weight:600}
.chipx{position:absolute;font-size:11px;padding:4px 8px;border-radius:8px;background:#0d0f11e6;border:1px solid var(--line);color:var(--txt);white-space:nowrap}
'''

MENU = '<svg viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16"/></svg>'
UNLOCK = '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.5-2"/></svg>'
EYE_B = '<svg viewBox="0 0 24 24"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12"/><circle cx="12" cy="12" r="2.5"/></svg>'
EYE_OFF_B = ('<svg viewBox="0 0 24 24"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12"/>'
             '<circle cx="12" cy="12" r="2.5"/><path d="M4 4l16 16"/></svg>')


def brow(name, depth, eye=True, tag=''):
    """One row of the built Outliner: grip, eye, lock, name, mode tag, menu. tag: 'auto-hidden', 'ghosted' or ''."""
    t = f'<span class="tag{" g" if tag == "ghosted" else ""}">{tag}</span>' if tag else ''
    off = ' off' if tag == 'auto-hidden' else ''
    return (f'<div class="brow{off}" style="padding-left:{4 + 14 * depth}px"><span class="bg">⋮⋮</span>'
            f'<span class="bi">{EYE_B if eye else EYE_OFF_B}</span><span class="bi">{UNLOCK}</span>'
            f'<span class="bn">{name}</span>{t}<span class="bi">{MENU}</span></div>')


def bpanel(rows):
    return ('<div class="bpanel"><div class="bph">Outliner</div><div class="bpt"><span>Add folder</span><span>Add component</span>'
            f'<span>Show all</span></div><div class="bps">Search</div><div class="bpl">{"".join(rows)}</div></div>')


def built_rows(mode, ghost=False):
    """Built Outliner rows. Part: sketches are other-mode objects; Sketch: the body is. ghost: its eye is on."""
    head = [brow('Assembly 1', 0), brow('Component 1', 1), brow('XY Plane', 2), brow('XZ Plane', 2), brow('YZ Plane', 2)]
    if mode == 'Part':
        sk = [brow('Sketch 1', 2, False, 'auto-hidden'), brow('Sketch 2', 2, False, 'auto-hidden'),
              brow('Sketch 3', 2, ghost, 'ghosted' if ghost else 'auto-hidden')]
        return head + sk + [brow('Extrude 1', 2)]
    body = brow('Extrude 1', 2, ghost, 'ghosted' if ghost else 'auto-hidden')
    return head + [brow('Sketch 1', 2), brow('Sketch 2', 2), brow('Sketch 3', 2), body]


def rail(mode, on=''):
    r = left_rail('part' if mode == 'Part' else 'sketch', on=on, off=OFF if mode == 'Part' else ())
    if mode == 'Sketch':  # the Project tool (Shift+P) sits under Show cons. on the Sketch rail
        pb = f'<div class="btn{" on" if on == "Project" else ""}"><svg viewBox="0 0 24 24"><path d="M4 18l8 3 8-3"/><path d="M12 4v11M8 11l4 4 4-4"/></svg>Project</div>'
        r = r.replace('<div class="spacer">', pb + '<div class="spacer">', 1)
    a = r.index('<div class="mode">'); b = r.index('</div></div>', a) + len('</div></div>')
    return r[:a] + f'<div class="mlabel">Mode</div><div class="mdd">{mode}<i></i></div>' + r[b:]


def svg(inner):
    return f'<svg style="position:absolute;left:0;top:0" width="{W}" height="{H}">{inner}</svg>'


def ghost_svg(solids, hl=(), picked=()):
    """Ghost look: about 30% opacity, no shading, edges kept. hl / picked: lists of 3D edges drawn turquoise / orange."""
    faces = []
    for b in solids:
        for ps, n in b:
            if _rot(n, OBLIQUE)[1] >= -0.02:
                continue
            q = [P(p) for p in ps]
            faces.append((sum(t[2] for t in q) / 4, q))
    faces.sort(key=lambda f: -f[0])
    out = ''.join(f'<polygon points="{" ".join(f"{x:.1f},{y:.1f}" for x, y, _ in q)}" fill="#9aa3ab" fill-opacity=".10" '
                  f'stroke="#c9ced3" stroke-opacity=".42" stroke-width="1.1" stroke-linejoin="round"/>' for _, q in faces)
    for col, w, es in (('#2ec4c6', 3, hl), ('#ff8a3d', 3.2, picked)):
        for a, b in es:
            pa, pb = P(a), P(b)
            out += f'<line x1="{pa[0]:.1f}" y1="{pa[1]:.1f}" x2="{pb[0]:.1f}" y2="{pb[1]:.1f}" stroke="{col}" stroke-width="{w}" stroke-linecap="round"/>'
    return svg(out)


def poly3(pts, col=GEO, w=2, dash='', closed=True, nodes=True, op=1.0, fill='none'):
    q = [P(p) for p in pts]
    d = 'M' + ' L'.join(f'{x:.1f} {y:.1f}' for x, y, _ in q) + (' Z' if closed else '')
    out = f'<path d="{d}" fill="{fill}" stroke="{col}" stroke-width="{w}" stroke-opacity="{op}" stroke-linejoin="round"{f" stroke-dasharray={chr(34)}{dash}{chr(34)}" if dash else ""}/>'
    if nodes:
        out += ''.join(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="3.2" fill="#1b1e21" stroke="{col}" stroke-width="1.6" stroke-opacity="{op}"/>' for x, y, _ in q)
    return out


def circle3(cx, cy, z, r, col=GEO, w=2, op=1.0, fill='none', n=48):
    import math as m
    return poly3([(cx + r * m.cos(2 * m.pi * i / n), cy + r * m.sin(2 * m.pi * i / n), z) for i in range(n)], col, w, nodes=False, op=op, fill=fill)


def plane_outline(z=0, e=60):
    return poly3([(-e, -e * .8, z), (e, -e * .8, z), (e, e * .8, z), (-e, e * .8, z)], '#2ec4c6', 1, dash='6 5', nodes=False, op=.35)


def pg(*parts):
    return page(*parts, bg=LIT_BG).replace('</style>', CSS_X + '</style>', 1)


common = lambda mode, on_left, on_right='Select': (rail(mode, on_left), right_rail('part' if mode == 'Part' else 'sketch', on=on_right),
                                                    SLIDERS, cube_block(OBLIQUE, 'Persp'), TRIAD)

# Sketch 2 lives on XY (z = 0) under the bracket: a rectangle and a circle drawn by the user.
SK2 = poly3([(-30, -18, 0), (-8, -18, 0), (-8, 2, 0), (-30, 2, 0)]) + circle3(18, -6, 0, 8)
SK2_FAINT = circle3(18, -6, 0, 0.6)  # centre mark
# 01: Part mode: bodies shaded, every sketch auto-hidden (Outliner eyes off, "auto-hidden" tags)
f1 = pg(part_svg('lit', s=S, c=C, solids=BRACKET),
        bpanel(built_rows('Part')), pill('Part 1 · <b>Part</b> · 3 sketches auto-hidden'), *common('Part', ''), tabs(),
        note(120, 120, 1, 'Switching to Part hides every sketch: their Outliner eyes turn off and the rows read “auto-hidden”.', 250),
        note(660, 540, 2, 'Turn an eye back on to see a sketch again, drawn ghosted over the bodies (frame 14). Nothing is saved or added to undo.', 250),
        note(300, 610, 3, 'Switching to Sketch hides the bodies the same way, and any eye you turned on goes back to auto-hidden.', 330))
write(HERE, 'mt-01-part-sketches-auto-hidden', f1)

# 02: Sketch mode: bodies auto-hidden, only the open sketch is drawn
f2 = pg(svg(grid_svg('lit', s=S, c=C)), svg(plane_outline() + SK2 + SK2_FAINT),
        bpanel(built_rows('Sketch')), pill('Sketch 2 on XY · <b>Sketch</b> · Extrude 1 auto-hidden'), *common('Sketch', ''),
        tabs(active='Sketch 2', extra=('Sketch 2',)),
        note(120, 120, 1, 'Switching to Sketch hides every body: Extrude 1’s Outliner eye turns off (“auto-hidden”).', 250),
        note(660, 540, 2, 'Only the sketch being edited is drawn.', 240))
write(HERE, 'mt-02-sketch-bodies-auto-hidden', f2)

# 03: Sketch mode with the body turned back on: ghosted behind the sketch (shown once the view is orbited)
f3 = pg(svg(grid_svg('lit', s=S, c=C)), ghost_svg(BRACKET), svg(plane_outline() + SK2 + SK2_FAINT),
        bpanel(built_rows('Sketch', True)), pill('Sketch 2 on XY · <b>Sketch</b> · Extrude 1 ghosted'), *common('Sketch', ''),
        tabs(active='Sketch 2', extra=('Sketch 2',)),
        note(120, 120, 1, 'Extrude 1’s eye turned back on in the Outliner: it shows ghosted, about 30%, no shading, edges kept.', 250),
        note(640, 560, 2, 'The sketch is always drawn on top. Hovering it lights it with a label (frame 10) and Select other… picks it (frame 13); Project (Shift+P, frame 04) uses it. The face-on 2D view draws a flat outline of the ghost (frame 16); orbiting shows the 3D ghost.', 260))
write(HERE, 'mt-03-sketch-body-ghosted', f3)

# 14: Part mode with a sketch turned back on: ghosted lines drawn over the bodies
f14 = pg(part_svg('lit', s=S, c=C, solids=BRACKET),
         svg(poly3([(-30, -18, 0), (-8, -18, 0), (-8, 2, 0), (-30, 2, 0)], w=1.6, nodes=False, op=.38) + circle3(18, -6, 0, 8, w=1.6, op=.38)),
         bpanel(built_rows('Part', True)), pill('Part 1 · <b>Part</b> · Sketch 3 ghosted'), *common('Part', ''), tabs(),
         note(120, 120, 1, 'Sketch 3’s eye turned back on: its lines show faint (about 38%), no node dots, drawn over the bodies.', 250),
         note(660, 540, 2, 'Hover lights the whole sketch and a click selects it (frames 11, 12); Extrude picks its profiles (frame 06).', 250))
write(HERE, 'mt-14-part-sketch-ghosted', f14)


# 04: Project (Shift+P): pick ghosted body edges; the preview is the picks dropped flat on the sketch plane (dashed violet)
FRONT = ((-40, -25, 12), (40, -25, 12)); LEFT = ((-40, -25, 12), (-40, 13, 12)); RIGHT = ((40, -25, 12), (40, 13, 12))
WALLTOP = ((-40, 25, 62), (40, 25, 62))
proj_dialog = ('<div class="dialog" style="top:62px"><div class="ph">Project <span>Sketch 2 · Shift+P</span></div>'
               + srow('Pick', ['Edges', 'Faces', 'Points', 'Body'], 'Edges') + srow('Result', ['Link', 'Copy'], 'Link')
               + '<div class="row" style="color:var(--dim);font-size:11px">3 edges from Extrude 1 onto Sketch 2 · 3 linked</div>'
               '<div class="dbtns"><div class="no">✗ Cancel</div><div class="ok">✓ OK</div></div></div>')
prev = poly3([(-40, 13, 0), (-40, -25, 0), (40, -25, 0), (40, 13, 0)], LINK, 1.8, dash='6 4', closed=False, nodes=False)
f4 = pg(svg(grid_svg('lit', s=S, c=C)), ghost_svg(BRACKET, hl=(FRONT, LEFT, RIGHT)), svg(plane_outline() + SK2 + prev),
        proj_dialog, bpanel(built_rows('Sketch', True)), pill('Sketch 2 · <b>Project</b> · pick body edges, faces or points · Enter applies'),
        *common('Sketch', 'Project', ''), tabs(active='Sketch 2', extra=('Sketch 2',)),
        f'<div class="chipx" style="left:{P(WALLTOP[1])[0] - 40:.0f}px;top:{P(WALLTOP[1])[1] - 30:.0f}px">Extrude 1 · edge</div>',
        note(330, 260, 1, 'Project (Shift+P, or Project under Show cons.) picks edges, planar faces, points or a whole body. Straight tagged edges and planar faces link live; picks turn turquoise.', 270),
        note(480, 590, 2, 'The preview drops flat onto the sketch plane (dashed violet) and the card shows live linked / copied counts. Edges square to the plane are skipped; curved faces/edges explain why they copy (frame 17).', 290))
write(HERE, 'mt-04-project-pick-ghosted-edge', f4)

# 05: after OK: linked lines (reference style, locked, follow Extrude 1) next to a copy (ordinary sketch lines); amber = edge gone;
# right-click / long-press selection menu on a linked line shows Break link
linked = poly3([(-40, 13, 0), (-40, -25, 0)], GEO, 1.8, dash='8 5', closed=False, nodes=False)
linked_sel = (poly3([(-40, -25, 0), (40, -25, 0)], '#2ec4c6', 6.0, closed=False, nodes=False, op=.25)
              + poly3([(-40, -25, 0), (40, -25, 0)], '#2ec4c6', 2.2, dash='8 5', closed=False, nodes=False))
stale = poly3([(40, -25, 0), (40, 13, 0)], '#e3b341', 1.8, dash='8 5', closed=False, nodes=False)
copied = poly3([(-40, 13, 0), (40, 13, 0), (40, 25, 0), (-40, 25, 0)])
cp = P((40, 25, 0))
mp = P((-6, -25, 0))
cmenu5 = (f'<div class="cmenu" style="left:{mp[0] - 224:.0f}px;top:{mp[1] - 245:.0f}px;width:210px">'
          '<div>Select other…</div><hr>'
          '<div class="hov">Break link</div>'
          '<div>Move</div><div>Duplicate<span>Ctrl+D</span></div>'
          '<div>Copy<span>Ctrl+C</span></div><div>Paste<span>Ctrl+V</span></div>'
          '<div>Construct<span>K</span></div><div>Hide</div><div>Delete<span>Del</span></div></div>')
f5 = pg(svg(grid_svg('lit', s=S, c=C)), ghost_svg(BRACKET), svg(plane_outline() + SK2 + linked + linked_sel + stale + copied),
        bpanel(built_rows('Sketch', True)), pill('Project · 3 linked, 4 copied added'),
        *common('Sketch', ''), tabs(active='Sketch 2', extra=('Sketch 2',)),
        cmenu5, CURSOR.format(round(mp[0]), round(mp[1])),
        f'<div class="chipx" style="left:{cp[0] - 30:.0f}px;top:{cp[1] - 34:.0f}px">Copied · ordinary lines</div>',
        note(115, 75, 1, 'Link: locked reference lines (white dashed) from straight edges or planar faces that follow Extrude 1; amber when the edge disappears or turns curved. Right-click or long-press for Break link.', 260),
        note(660, 560, 2, 'Break link turns a linked (or amber) line and its endpoints into ordinary editable copies in one undo step; Undo restores the link. Copy (or untagged/curved picks): ordinary lines from the start.', 290))
write(HERE, 'mt-05-linked-vs-copied', f5)

# 06: Part mode, Extrude picking a ghosted sketch profile (built 2026-12-05: Profile field, turquoise hover, pill hint)
SK3 = (-0, -6, 12, 9)
f6 = pg(part_svg('lit', s=S, c=C, solids=BRACKET),
        svg(circle3(-10, -6, 12, 9, '#2ec4c6', 2.4, fill='#2ec4c633') + circle3(22, -8, 12, 6, '#c9ced3', 1.3, op=.45)),
        sk_dialog := ('<div class="dialog" style="top:62px">'
                      '<div class="row">Profile<div class="field act">Sketch 3 · 1 of 2</div></div>'
                      '<div class="row">Depth<div class="field">10.00 mm</div></div>' + srow('Direction', ['One side', 'Both'], 'One side')
                      + srow('Result', ['Add', 'Cut', 'New'], 'Cut')
                      + '<div class="dbtns"><div class="no">✗ Cancel</div><div class="ok">✓ OK</div></div></div>'),
        bpanel(built_rows('Part', True)), pill('Part 1 · <b>Extrude</b> · pick a profile'), *common('Part', 'Extrude'), tabs(),
        note(330, 260, 1, 'Sketch 3’s eye is on, so it shows ghosted on the top face. With Extrude open its closed profiles can be picked.', 260),
        note(600, 520, 2, 'Hovered profile fills turquoise; a click makes it the Extrude profile (more of the same sketch toggle on). Hidden sketches cannot be picked.', 280))
write(HERE, 'mt-06-part-pick-sketch-profile', f6)


# ---------- tool-preview ghost (mt-07..09): a modify tool draws its proposed change translucent while it is manipulated ----------
import math as _m
PREV_ADD, PREV_CUT, PREV_MOVE = '#2ec4c6', '#e5534b', '#2ec4c6'


def prism(cx, cy, z0, z1, r, n=36):
    """Cylinder as faces (any polygon length) with outward normals; caps included."""
    ring = [(cx + r * _m.cos(2 * _m.pi * i / n), cy + r * _m.sin(2 * _m.pi * i / n)) for i in range(n)]
    f = [([(ring[i][0], ring[i][1], z0), (ring[(i + 1) % n][0], ring[(i + 1) % n][1], z0),
           (ring[(i + 1) % n][0], ring[(i + 1) % n][1], z1), (ring[i][0], ring[i][1], z1)],
          (_m.cos(2 * _m.pi * (i + .5) / n), _m.sin(2 * _m.pi * (i + .5) / n), 0)) for i in range(n)]
    f.append(([(x, y, z1) for x, y in ring], (0, 0, 1)))
    f.append(([(x, y, z0) for x, y in ring], (0, 0, -1)))
    return f


def tint_svg(solids, col, op=.42, offset=(0, 0, 0), dash='', edge_op=.95, edge_w=1.4):
    """Translucent tinted preview body: constant fill opacity, no shading, bright edges (so it reads as a preview, not a real body)."""
    faces = []
    for b in solids:
        for ps, n in b:
            ps = [(p[0] + offset[0], p[1] + offset[1], p[2] + offset[2]) for p in ps]
            q = [P(p) for p in ps]
            faces.append((sum(t[2] for t in q) / len(q), q, _rot(n, OBLIQUE)[1]))
    faces.sort(key=lambda f: -f[0])
    out = ''
    for _, q, ny in faces:
        pts = ' '.join(f'{x:.1f},{y:.1f}' for x, y, _ in q)
        back = ny >= -0.02
        out += (f'<polygon points="{pts}" fill="{col}" fill-opacity="{op * (.45 if back else 1):.2f}" stroke="{col}" '
                f'stroke-opacity="{edge_op * (.35 if back else 1):.2f}" stroke-width="{edge_w}" stroke-linejoin="round"'
                f'{f" stroke-dasharray={chr(34)}{dash}{chr(34)}" if dash else ""}/>')
    return svg(out)


def dhandle(base, tip, active=True):
    a, b = P(base), P(tip)
    return svg(f'<line x1="{a[0]:.1f}" y1="{a[1]:.1f}" x2="{b[0]:.1f}" y2="{b[1]:.1f}" stroke="#ffd166" stroke-width="2.5"/>'
               f'<circle cx="{b[0]:.1f}" cy="{b[1]:.1f}" r="9" fill="#ffd166" stroke="#0d1f20" stroke-width="2"/>'
               f'<path d="M{b[0] - 4:.1f} {b[1] + 1:.1f}l4 -5 4 5" fill="none" stroke="#0d1f20" stroke-width="2"/>'), b


def pdialog(title, sub, *rows):
    return (f'<div class="dialog" style="top:62px"><div class="ph">{title} <span>{sub}</span></div>' + ''.join(rows)
            + '<div class="dbtns"><div class="no">✗ Cancel</div><div class="ok">✓ OK</div></div></div>')


PLATE = BRACKET[0]
WALL = BRACKET[1]

# 07: Extrude (Add) mid-drag: the proposed boss is a translucent turquoise preview; the original stays in its normal style
boss = prism(-14, -6, 12, 12 + 26, 9, 28)
hd, tip = dhandle((-14, -6, 12 + 26), (-14, -6, 12 + 26))
hd, tip = dhandle((-14, -6, 12), (-14, -6, 12 + 26))
f7 = pg(part_svg('lit', s=S, c=C, solids=BRACKET), svg(circle3(-14, -6, 12, 9, '#2ec4c6', 2.2, fill='#2ec4c655')),
        tint_svg([boss], PREV_ADD, .40, edge_w=.5, edge_op=.8), hd, chip(tip[0] + 16, tip[1] - 10, '26.00 mm'),
        pdialog('Extrude', 'Sketch 3 · 1 profile', row('Depth', '26.00', act=True, unit='mm'),
                srow('Direction', ['One side', 'Both'], 'One side'), srow('Result', ['Add', 'Cut', 'New'], 'Add')),
        pill('Part 1 · <b>Extrude</b> · live preview · Enter applies and closes'), *common('Part', 'Extrude'), tabs(),
        note(120, 330, 1, 'While you drag the handle or edit a field, the proposed result draws as a translucent turquoise body (about 40% opacity, no shading, bright edges).', 270),
        note(660, 560, 2, 'The original stays in place in its normal style. Enter or ✓ OK turns the preview into the real solid, closes the panel and Select is active. Esc or ✗ Cancel removes it.', 300))
write(HERE, 'mt-07-tool-preview-ghost', f7)

# 08: Extrude / Hole in Cut mode: the volume that will be removed is translucent red; the part keeps its normal style underneath
cutv = prism(14, -6, 12 - 8, 12 + .3, 9, 28)
hd2, tip2 = dhandle((14, -6, 12), (14, -6, 12 - 8))
f8 = pg(part_svg('lit', s=S, c=C, solids=BRACKET), svg(circle3(14, -6, 12, 9, '#e5534b', 2.2, fill='#e5534b44')),
        tint_svg([cutv], PREV_CUT, .50, edge_op=.9, edge_w=.5), hd2, chip(tip2[0] + 16, tip2[1] - 10, '8.00 mm'),
        pdialog('Extrude', 'Sketch 3 · 1 profile', row('Depth', '8.00', act=True, unit='mm'),
                srow('Direction', ['One side', 'Both'], 'One side'), srow('Result', ['Add', 'Cut', 'New'], 'Cut')),
        pill('Part 1 · <b>Extrude</b> · Cut · live preview · Enter applies and closes'), *common('Part', 'Extrude'), tabs(),
        note(120, 330, 1, 'For a Cut (and Hole, Split, Boolean subtract) the volume that will be removed draws translucent red (about 50%).', 270),
        note(660, 560, 2, 'The body underneath keeps its normal style until you press Enter. Add and New use turquoise.', 280))
write(HERE, 'mt-08-cut-preview-red', f8)

# 09: Move gizmo mid-drag: the moved body follows live as a translucent tinted preview, its start position stays as a faint dashed outline
blk = [box(-10, -10, 12, 10, 10, 34)]
mv = 28
f9 = pg(part_svg('lit', s=S, c=C, solids=[PLATE]), tint_svg(blk, '#9aa3ab', 0.0, dash='5 4', edge_op=.55, edge_w=1.2),
        tint_svg(blk, PREV_MOVE, .42, offset=(mv, 0, 0)), gizmo_svg((mv, 0, 34), c=C, active='x'),
        chip(P((mv + 30, 0, 34))[0], P((mv + 30, 0, 34))[1] - 24, 'ΔX 28.00 mm'),
        move_dialog(x='28.00', y='0.00', z='0.00', act='x', top=62, title_rows='<div class="ph">Move <span>Extrude 2</span></div>'),
        pill('Part 1 · <b>Move</b> · live preview · Enter applies and closes'), *common('Part', 'Move'), tabs(),
        note(120, 400, 1, 'Move works the same way: the body follows the gizmo as a translucent turquoise preview. Its start position stays as a faint dashed outline.', 280),
        note(640, 590, 2, 'Sketch entity moves are already drawn live on the sketch, so they need no ghost; Move on a whole sketch previews the same way.', 290))
write(HERE, 'mt-09-move-preview-ghost', f9)


# ---------- hover to select through ghosts (mt-10..13): Fusion-style pre-highlight on any visible (eye-on) ghost ----------
HOVER = '#e9ecef'   # hover pre-highlight: the app's existing hover white; selected objects use the turquoise selection accent
cursor = lambda x, y: CURSOR.format(round(x), round(y))


def hover_chip(x, y, text, kbd=''):
    k = f'<span class="kbd" style="margin-left:6px">{kbd}</span>' if kbd else ''
    return f'<div class="chipx" style="left:{x:.0f}px;top:{y:.0f}px;background:#0f1113;border-color:{HOVER}">{text}{k}</div>'


TOPFACE = [(-40, -25, 12), (40, -25, 12), (40, 13, 12), (-40, 13, 12)]
cx, cy, _ = P((12, -4, 12))
# 10: Sketch mode, hovering a ghosted body (BUILT): the body lights white and a label follows the pointer; the sketch stays on top
f10 = pg(svg(grid_svg('lit', s=S, c=C)), tint_svg(BRACKET, HOVER, .16, edge_op=.9, edge_w=1.4),
         svg(plane_outline() + SK2),
         bpanel(built_rows('Sketch', True)), pill('Sketch 2 on XY · <b>Sketch</b> · Extrude 1 ghosted'), *common('Sketch', ''),
         tabs(active='Sketch 2', extra=('Sketch 2',)), cursor(cx, cy),
         hover_chip(cx + 18, cy + 16, 'Extrude 1'),
         note(120, 120, 1, 'Hovering a ghosted body (eye on) lights it white and a label with its name follows the pointer, at the Select level in use (Body here; Auto shows “Extrude 1 · top face”). The view is orbited, as in frame 03.', 280),
         note(640, 560, 2, 'A click does not pick it: in Sketch the sketch wins. To pick the ghost, right-click (or long-press) and choose Select other… (frame 13). Hidden objects are never lit.', 280))
write(HERE, 'mt-10-hover-ghost-body-in-sketch', f10)

# 11: Part mode, hovering a ghosted sketch (BUILT): every line of that sketch lights white, a label names it
SK3_LINES = lambda col, w, op=1: circle3(-10, -6, 12, 9, col, w, op=op) + circle3(22, -8, 12, 6, col, w, op=op)
hx, hy = P((-10, -6, 12))[:2]
f11 = pg(part_svg('lit', s=S, c=C, solids=BRACKET), svg(SK3_LINES(HOVER, 2.6)),
         bpanel(built_rows('Part', True)), pill('Part 1 · <b>Select</b>'),
         *common('Part', ''), tabs(), cursor(hx + 9, hy),
         hover_chip(hx + 28, hy + 14, 'Sketch 3 · sketch'),
         note(120, 330, 1, 'In Part a ghosted sketch is hit by its lines (within a few px of one), not its inside, so the body under it stays pickable. The whole sketch lights white and the label names it.', 280),
         note(640, 560, 2, 'A line wins over the body’s face under it; a body vertex or edge wins over a line. Double-clicking to edit the sketch is not built; use Edit sketch in the Outliner row menu.', 280))
write(HERE, 'mt-11-hover-ghost-sketch-in-part', f11)

# 12: the clicked ghost sketch is selected (BUILT): its lines turn turquoise, the selection colour
f12 = pg(part_svg('lit', s=S, c=C, solids=BRACKET), svg(SK3_LINES('#2ec4c6', 3, .95)),
         bpanel(built_rows('Part', True)), pill('Part 1 · <b>Select</b>'), *common('Part', ''), tabs(),
         note(120, 330, 1, 'Clicking a ghost sketch selects it: its lines turn turquoise, and the bodies are deselected. Shift (or Multi) adds another ghost, Ctrl / Cmd toggles, a plain click on empty space clears.', 280),
         note(640, 560, 2, 'Selection is session-only (not saved, not on undo) and clears when the mode changes. Extrude opens on a picked ghost sketch with every profile on (frame 06).', 280))
write(HERE, 'mt-12-ghost-selected-as-reference', f12)

# 13: Select other (BUILT): right-click or long-press, then “Select other…”: the stack under the pointer, ghosts included
sx, sy, _ = P((12, -4, 12))
menu_rows = ''.join(f'<div class="mi{" on" if i == 1 else ""}"><span class="ck">{"›" if i == 1 else ""}</span><span class="n">{t}</span>'
                    + (f'<span class="soon">{g}</span>' if g else '') + '</div>' for i, (t, g) in enumerate(
                        [('Sketch 2 · line', ''), ('Extrude 1 · top face', 'ghost'), ('Extrude 1', 'ghost')]))
select_other = (f'<div style="position:absolute;left:{sx + 26:.0f}px;top:{sy - 8:.0f}px;width:230px;background:var(--panel);border:1px solid var(--line);'
                f'border-radius:12px;padding:6px;box-shadow:0 8px 24px #0009"><div style="font-size:10px;letter-spacing:.5px;text-transform:uppercase;color:var(--dim);'
                f'padding:3px 8px 5px">Select other · ↑ ↓ cycle</div>{menu_rows}</div>')
f13 = pg(svg(grid_svg('lit', s=S, c=C)), tint_svg(BRACKET, HOVER, .16, edge_op=.9, edge_w=1.4),
         svg(plane_outline() + SK2),
         bpanel(built_rows('Sketch', True)), pill('Sketch 2 on XY · <b>Sketch</b> · Select other'), *common('Sketch', ''),
         tabs(active='Sketch 2', extra=('Sketch 2',)), cursor(sx, sy), select_other,
         note(120, 120, 1, 'Right-click (or long-press on touch) opens the canvas menu; its first item, Select other…, lists everything under the pointer: objects of the active mode first, then ghosts front to back (up to 12). Up / Down cycle and each row lights its object; Enter or a click picks it, Esc closes.', 300),
         note(640, 560, 2, 'In Part the list holds bodies, faces, edges and vertices, then ghost sketches. Hidden objects are never listed. Picking a ghost body here is how a ghost is selected from Sketch.', 280))
write(HERE, 'mt-13-select-other-stack', f13)

# 15: Part mode, Revolve taking a ghosted sketch's profile and axis (built 2026-12-05): Sketch 2 (two circles) and Sketch 3 (a
# vertical line) are ghosted; the picked circle is the Profile (`Sketch 2 · 1 of 2`), the ghost line is the Axis
# (`Sketch 3 · Line 1`, orange dashed) and the turquoise ring previews only the picked circle revolved about it.
OR = '#ff8a3d'
AX_X, TUBE_R, TUBE_X = -18, 5, 12


def torus_faces(nt=40, nu=14):
    R = TUBE_X - AX_X
    faces = []
    for i in range(nt):
        for j in range(nu):
            def pt(ti, uj):
                t, u = 2 * _m.pi * ti / nt, 2 * _m.pi * uj / nu
                rad = R + TUBE_R * _m.cos(u)
                return (AX_X + rad * _m.cos(t), TUBE_R * _m.sin(u), rad * _m.sin(t))
            tm, um = 2 * _m.pi * (i + .5) / nt, 2 * _m.pi * (j + .5) / nu
            faces.append(([pt(i, j), pt(i + 1, j), pt(i + 1, j + 1), pt(i, j + 1)],
                          (_m.cos(um) * _m.cos(tm), _m.sin(um), _m.cos(um) * _m.sin(tm))))
    return faces


rows15 = [brow('Assembly 1', 0), brow('Component 1', 1), brow('XY Plane', 2), brow('XZ Plane', 2), brow('YZ Plane', 2),
          brow('Sketch 1', 2, False, 'auto-hidden'), brow('Sketch 2', 2, True, 'ghosted'), brow('Sketch 3', 2, True, 'ghosted')]
card15 = ('<div class="dialog" style="top:62px;width:268px"><div class="ph">Revolve <span>Revolve 1</span></div>'
          '<div class="blk">Profile</div>'
          f'<span class="pk"><i style="background:#2ec4c6"></i>Sketch 2<u>1 of 2</u> <u>✕</u></span><span class="pk add">+ pick</span>'
          '<div class="blk">Axis</div>'
          f'<div class="axrow"><span class="pk" style="margin:0"><i style="background:{OR}"></i>Sketch 3 · Line 1 <u>✕</u></span>' + seg(['X', 'Y', 'Z'], '') + '</div>'
          '<div class="row">Angle<div class="field act">360.00°</div></div>'
          '<div class="seg fw"><div class="sel">Full</div><div>One side</div><div>Two sides</div></div>'
          '<div class="blk">Operation</div><div class="seg fw"><div class="sel">New body</div><div>Join</div><div>Cut</div></div>'
          '<div class="res">Body <b>New (Revolve 1)</b> · <b>360.00°</b> full revolve<br>Volume <b>14,804 mm³</b> · Sketch 2 on XY</div>'
          '<div class="dbtns"><div class="no">✗ Cancel</div><div class="ok">✓ OK</div></div></div>')
ax0, ax1 = P((AX_X, -34, 0)), P((AX_X, 34, 0))
axlbl = P((AX_X, 34, 0))
f15 = pg(svg(grid_svg('lit', s=S, c=C)),
         tint_svg([torus_faces(36, 12)], '#2ec4c6', .4, edge_op=.3, edge_w=.7),
         svg(circle3(TUBE_X, 0, 0, TUBE_R, '#2ec4c6', 2.4, fill='#2ec4c633') + circle3(48, 0, 0, 9, '#c9ced3', 1.3, op=.45)
             + poly3([(AX_X, -34, 0), (AX_X, 34, 0)], col=OR, w=2.4, dash='8 6', closed=False, nodes=False)),
         f'<div style="position:absolute;left:{ax1[0] + 10:.0f}px;top:{ax1[1] - 30:.0f}px;background:#0f1113;border:1px solid {OR};border-radius:8px;padding:5px 9px;font-size:12px;color:var(--txt);white-space:nowrap;box-shadow:0 4px 12px #000a"><span style="color:{OR};font-weight:700">Axis</span> · Sketch line</div>',
         card15, bpanel(rows15),
         pill('Part 1 · <b>Revolve</b> · pick a profile or axis'), *common('Part', 'Revolve'), tabs(),
         note(380, 70, 1, 'Sketch 2 and Sketch 3 have their eyes on, so both show ghosted. With Revolve open, a closed profile of any ghost sketch can be picked: hover fills it turquoise, a click makes it the Profile (Sketch 2 · 1 of 2).', 300),
         note(330, 590, 2, 'A ghost line in the profile’s plane is the Axis: hover lights it orange, a click takes it (Sketch 3 · Line 1). The ring previews only the picked profile about that line, the same as the applied Revolve.', 300))
write(HERE, 'mt-15-part-revolve-pick-ghost', f15)

# 16: Sketch mode face-on 2D view with a ghosted body turned back on: flat 2D outline under the sketch
g16_pts = [(-36, -24), (36, -24), (36, 24), (-8, 24), (-8, 4), (-36, 4)]
g16_d = 'M ' + ' L '.join(f'{X(x):.1f} {Y(y):.1f}' for x, y in g16_pts) + ' Z'
g16_svg = (f'<path d="{g16_d}" fill="#d9dde1" fill-opacity=".06" fill-rule="nonzero" '
           f'stroke="#d9dde1" stroke-opacity=".30" stroke-width="1.5" stroke-linejoin="round"/>')
sk16_pts = [(-50, 12), (52, 12)]
sk16_rect = [(-22, -16), (20, -16), (20, -2), (-22, -2)]
sk16_svg = (
    f'<polygon points="{" ".join(f"{X(x):.1f},{Y(y):.1f}" for x, y in sk16_rect)}" fill="none" stroke="{GEO}" stroke-width="2" stroke-linejoin="round"/>'
    + ''.join(f'<circle cx="{X(x):.1f}" cy="{Y(y):.1f}" r="3.4" fill="#1b1e21" stroke="{GEO}" stroke-width="1.6"/>' for x, y in sk16_rect)
    + f'<line x1="{X(sk16_pts[0][0]):.1f}" y1="{Y(sk16_pts[0][1]):.1f}" x2="{X(sk16_pts[1][0]):.1f}" y2="{Y(sk16_pts[1][1]):.1f}" stroke="{GEO}" stroke-width="2"/>'
    + ''.join(f'<circle cx="{X(x):.1f}" cy="{Y(y):.1f}" r="3.4" fill="#1b1e21" stroke="#ff8a3d" stroke-width="1.8"/>' for x, y in sk16_pts)
)
f16 = pg(GRID, svg(g16_svg), svg(sk16_svg),
         bpanel(built_rows('Sketch', True)), pill('Sketch 2 on XY · <b>Sketch</b> · Extrude 1 ghosted'),
         rail('Sketch', ''), right_rail('sketch', on='Select'), SLIDERS, cube_block(TOP, 'Ortho'), TRIAD,
         tabs(active='Sketch 2', extra=('Sketch 2',)),
         note(120, 115, 1, 'In the face-on 2D Sketch view, an eye-on ghost body projects onto the active plane as one light outline (#d9dde1, 30% edge, 6% faint fill, no node dots) directly under the sketch lines.', 310),
         note(560, 560, 2, 'The 2D ghost is read-only (no hover, click or snap). Orbiting away swaps back to the 3D ghost (frame 03); turning the Outliner eye off clears it.', 290))
write(HERE, 'mt-16-sketch-face-on-ghost', f16)

# 17: Project (Shift+P) on a non-planar curved face or circular edge: falls back to Copy and explains why in the card
CYL17 = [prism(8, -2, 0, 26, 20, n=36)]
rows17 = ([brow('Assembly 1', 0), brow('Component 1', 1), brow('XY Plane', 2), brow('XZ Plane', 2), brow('YZ Plane', 2),
           brow('Sketch 1', 2), brow('Sketch 2', 2), brow('Extrude 1', 2, True, 'ghosted')])
proj17 = ('<div class="dialog" style="top:62px"><div class="ph">Project <span>Sketch 2 · Shift+P</span></div>'
          + srow('Pick', ['Edges', 'Faces', 'Points', 'Body'], 'Faces') + srow('Result', ['Link', 'Copy'], 'Link')
          + '<div class="row" style="color:var(--dim);font-size:11px">1 face from Extrude 1 onto Sketch 2 · 36 copied</div>'
          '<div style="margin:6px 0 8px;padding:6px 8px;border-radius:7px;background:#e3b3411a;border:1px solid #e3b34166;color:#f2cc60;font-size:11px;line-height:1.35">'
          '1 curved face copied (non-planar faces have no stable tag).</div>'
          '<div class="dbtns"><div class="no">✗ Cancel</div><div class="ok">✓ OK</div></div></div>')
prev17 = poly3([(8 + 20 * _m.cos(2 * _m.pi * i / 36), -2 + 20 * _m.sin(2 * _m.pi * i / 36), 0) for i in range(36)],
               LINK, 1.8, dash='6 4', closed=True, nodes=False)
f17 = pg(svg(grid_svg('lit', s=S, c=C)), ghost_svg(CYL17),
         svg(plane_outline() + prev17), proj17, bpanel(rows17),
         pill('Sketch 2 · <b>Project</b> · pick body edges, faces or points · Enter applies'),
         *common('Sketch', 'Project', ''), tabs(active='Sketch 2', extra=('Sketch 2',)),
         note(330, 285, 1, 'Non-planar faces and curved kernel edges (circle/arc Extrude rims: geomType !== PLANE in solidFaceTags) have no EdgeRef yet, so Link copies them as ordinary editable chords.', 290),
         note(515, 585, 2, 'The Project card shows live linked / copied counts and states the exact copy reason. Planar faces link every tagged straight edge while still copying any untagged curved boundary chords.', 295))
write(HERE, 'mt-17-project-curved-face-copy', f17)
