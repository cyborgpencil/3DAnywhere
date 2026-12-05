# Mode transitions on the desktop (1280 x 720): other-mode objects auto-hide through the Outliner eyes (default for now),
# an object turned back on is drawn ghosted (about 30%, no shading, edges kept, not pickable with plain Select), and
# cross-mode picking like Fusion: Project (P) in Sketch (linked reference or copy) and sketch profiles picked in Part.
# Frames mt-01, mt-02, mt-03 and mt-14 are BUILT and drawn with the built Outliner (flat rows: grip, eye, lock, name, tag,
# menu); mt-04 to mt-13 are next-up designs and still use the earlier tree-style Outliner sketch until each is built.
# Usage: python mode_transitions_v2.py, then python ../../mockup-kit/render_v2.py --size 1280x720 --scale 1 mt-0*.html
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'mockup-kit'))
from desktop_kit import *  # noqa: F401,F403
from desktop_kit import _rot  # noqa: E402
from sketch_tools_kit import note, seg, row, srow, EXTRA_CSS  # noqa: E402

S, C = 4.2, (560, 410)
LINK = '#b18cff'   # linked reference geometry (violet), distinct from sketch lines and the grey face-outline references
GEO = '#e9ecef'
OFF = ('Shell', 'Pattern')
P = lambda p: proj(p, s=S, c=C)

CSS_X = EXTRA_CSS + '''
.mlabel{font-size:9.5px;letter-spacing:.6px;text-transform:uppercase;color:var(--dim);font-weight:700;margin:2px 0 2px 4px;align-self:flex-start}
.mdd{width:62px;height:30px;border-radius:9px;background:var(--bg);border:1px solid var(--line);display:flex;align-items:center;justify-content:space-between;padding:0 6px 0 8px;box-sizing:border-box;font-size:11.5px;font-weight:700;color:var(--txt);margin-bottom:4px}
.mdd i{border:4px solid transparent;border-top-color:var(--dim);margin-top:4px}
.outl{display:block;right:84px;top:62px;width:262px}
.orow{height:34px}
.orow .tag{font-size:9.5px;color:var(--dim);border:1px solid var(--line);border-radius:6px;padding:0 5px;margin-right:2px;white-space:nowrap}
.orow .tag.g{color:#cfd5da;border-color:#5d656c}
.orow.act .onm{color:var(--tq);font-weight:700}
.ic.offe{stroke:#5d656c}
.oi i.sk{background:none;border:1.5px solid #8b939b;border-radius:3px;width:11px;height:10px}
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
.chipx{position:absolute;font-size:11px;padding:4px 8px;border-radius:8px;background:#0d0f11e6;border:1px solid var(--line);color:var(--txt);white-space:nowrap}
'''

EYE = '<svg class="ic" viewBox="0 0 24 24"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12"/><circle cx="12" cy="12" r="2.5"/></svg>'
EYE_OFF = ('<svg class="ic offe" viewBox="0 0 24 24"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12"/>'
           '<circle cx="12" cy="12" r="2.5"/><path d="M4 4l16 16"/></svg>')
LOCK = '<svg class="ic" viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.5-2"/></svg>'


def orow(name, depth, kind, eye=True, car='', tag='', cls=''):
    t = f'<span class="tag{" g" if tag.startswith("ghost") else ""}">{tag}</span>' if tag else ''
    hid = '' if eye else ' hid'
    return (f'<div class="orow{hid} {cls}" style="padding-left:{8 + 16 * depth}px"><span class="car">{car}</span>'
            f'<span class="oi"><i class="{kind}"></i></span><span class="onm">{name}</span>{t}{LOCK}{EYE if eye else EYE_OFF}</div>')


def outliner(rows):
    return f'<div class="outl"><div class="oh">Outliner<span style="font-size:10px;text-transform:none">Part 1</span></div>{"".join(rows)}</div>'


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


def rail(mode, on='', project=True):
    r = left_rail('part' if mode == 'Part' else 'sketch', on=on, off=OFF if mode == 'Part' else ())
    if mode == 'Sketch' and project:  # the new Project tool (P) sits under Construct on the Sketch rail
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


common = lambda mode, on_left, on_right='Select', project=True: (rail(mode, on_left, project), right_rail('part' if mode == 'Part' else 'sketch', on=on_right),
                                                    SLIDERS, cube_block(OBLIQUE, 'Persp'), TRIAD)

# Sketch 2 lives on XY (z = 0) under the bracket: a rectangle and a circle drawn by the user.
SK2 = poly3([(-30, -18, 0), (-8, -18, 0), (-8, 2, 0), (-30, 2, 0)]) + circle3(18, -6, 0, 8)
SK2_FAINT = circle3(18, -6, 0, 0.6)  # centre mark
ROWS_PART_SKETCHES_OFF = lambda s3=False: [
    orow('Origin', 0, 'fo', car='▸'), orow('Bodies', 0, 'fo', car='▾'), orow('Body 1', 1, 'bo'),
    orow('Sketches', 0, 'fo', car='▾', eye=s3),
    orow('Sketch 1', 1, 'sk', eye=False, tag='auto-hidden'),
    orow('Sketch 2', 1, 'sk', eye=False, tag='auto-hidden'),
    orow('Sketch 3', 1, 'sk', eye=s3, tag='ghosted' if s3 else 'auto-hidden')]
ROWS_SKETCH = lambda body_on=False: [
    orow('Origin', 0, 'fo', car='▸'), orow('Bodies', 0, 'fo', car='▾', eye=body_on),
    orow('Body 1', 1, 'bo', eye=body_on, tag='ghosted' if body_on else 'auto-hidden'),
    orow('Sketches', 0, 'fo', car='▾'), orow('Sketch 1', 1, 'sk', eye=False, tag='auto-hidden'),
    orow('Sketch 2', 1, 'sk', tag='editing', cls='act'), orow('Sketch 3', 1, 'sk', eye=False, tag='auto-hidden')]

# 01: Part mode: bodies shaded, every sketch auto-hidden (Outliner eyes off, "auto-hidden" tags)
f1 = pg(part_svg('lit', s=S, c=C, solids=BRACKET),
        bpanel(built_rows('Part')), pill('Part 1 · <b>Part</b> · 3 sketches auto-hidden'), *common('Part', '', project=False), tabs(),
        note(120, 120, 1, 'Switching to Part hides every sketch: their Outliner eyes turn off and the rows read “auto-hidden”.', 250),
        note(660, 540, 2, 'Turn an eye back on to see a sketch again, drawn ghosted over the bodies (frame 14). Nothing is saved or added to undo.', 250),
        note(300, 610, 3, 'Switching to Sketch hides the bodies the same way, and any eye you turned on goes back to auto-hidden.', 330))
write(HERE, 'mt-01-part-sketches-auto-hidden', f1)

# 02: Sketch mode: bodies auto-hidden, only the open sketch is drawn
f2 = pg(svg(grid_svg('lit', s=S, c=C)), svg(plane_outline() + SK2 + SK2_FAINT),
        bpanel(built_rows('Sketch')), pill('Sketch 2 on XY · <b>Sketch</b> · Extrude 1 auto-hidden'), *common('Sketch', '', project=False),
        tabs(active='Sketch 2', extra=('Sketch 2',)),
        note(120, 120, 1, 'Switching to Sketch hides every body: Extrude 1’s Outliner eye turns off (“auto-hidden”).', 250),
        note(660, 540, 2, 'Only the sketch being edited is drawn.', 240))
write(HERE, 'mt-02-sketch-bodies-auto-hidden', f2)

# 03: Sketch mode with the body turned back on: ghosted behind the sketch (shown once the view is orbited)
f3 = pg(svg(grid_svg('lit', s=S, c=C)), ghost_svg(BRACKET), svg(plane_outline() + SK2 + SK2_FAINT),
        bpanel(built_rows('Sketch', True)), pill('Sketch 2 on XY · <b>Sketch</b> · Extrude 1 ghosted'), *common('Sketch', '', project=False),
        tabs(active='Sketch 2', extra=('Sketch 2',)),
        note(120, 120, 1, 'Extrude 1’s eye turned back on in the Outliner: it shows ghosted, about 30%, no shading, edges kept.', 250),
        note(640, 560, 2, 'The sketch is always drawn on top. Plain Select passes through the ghost; Project (P, next) will pick it. The face-on 2D view has no solids layer, so the ghost appears once you orbit.', 260))
write(HERE, 'mt-03-sketch-body-ghosted', f3)

# 14: Part mode with a sketch turned back on: ghosted lines drawn over the bodies
f14 = pg(part_svg('lit', s=S, c=C, solids=BRACKET),
         svg(poly3([(-30, -18, 0), (-8, -18, 0), (-8, 2, 0), (-30, 2, 0)], w=1.6, nodes=False, op=.38) + circle3(18, -6, 0, 8, w=1.6, op=.38)),
         bpanel(built_rows('Part', True)), pill('Part 1 · <b>Part</b> · Sketch 3 ghosted'), *common('Part', '', project=False), tabs(),
         note(120, 120, 1, 'Sketch 3’s eye turned back on: its lines show faint (about 38%), no node dots, drawn over the bodies.', 250),
         note(660, 540, 2, 'Ghost lines are not picked yet; Part tools will pick their profiles in the hover-to-select PR (frame 06).', 250))
write(HERE, 'mt-14-part-sketch-ghosted', f14)


# 04: Project (P): pick ghosted body edges; Link on makes violet linked reference geometry
FRONT = ((-40, -25, 12), (40, -25, 12)); LEFT = ((-40, -25, 12), (-40, 13, 12)); RIGHT = ((40, -25, 12), (40, 13, 12))
WALLTOP = ((-40, 25, 62), (40, 25, 62))
proj_dialog = ('<div class="dialog" style="top:62px"><div class="ph">Project <span>Sketch 2 · P</span></div>'
               + srow('Pick', ['Edges', 'Faces', 'Points', 'Body'], 'Edges') + srow('Result', ['Link', 'Copy'], 'Link')
               + '<div class="row" style="color:var(--dim);font-size:11px">3 edges from Body 1 · onto the sketch plane</div>'
               '<div class="dbtns"><div class="no">✗ Cancel</div><div class="ok">✓ OK</div></div></div>')
prev = poly3([(-40, 13, 0), (-40, -25, 0), (40, -25, 0), (40, 13, 0)], LINK, 2.2, dash='6 4', closed=False, nodes=False)
f4 = pg(svg(grid_svg('lit', s=S, c=C)), ghost_svg(BRACKET, hl=(WALLTOP,), picked=(FRONT, LEFT, RIGHT)), svg(plane_outline() + SK2 + prev),
        proj_dialog, outliner(ROWS_SKETCH(True)), pill('Sketch 2 · <b>Project</b> · pick body edges, faces or points · Enter applies'),
        *common('Sketch', 'Project', ''), tabs(active='Sketch 2', extra=('Sketch 2',)),
        f'<div class="chipx" style="left:{P(WALLTOP[1])[0] - 40:.0f}px;top:{P(WALLTOP[1])[1] - 30:.0f}px">hover · Body 1 edge</div>',
        note(330, 250, 1, 'Project (P) picks edges, faces, points or a whole body on a ghosted object. Picked edges turn orange.', 250),
        note(480, 590, 2, 'The preview drops them flat onto the sketch plane (dashed violet). Result: Link or Copy.', 260))
write(HERE, 'mt-04-project-pick-ghosted-edge', f4)

# 05: result: linked (violet, locked, follows Body 1) next to a copy (ordinary sketch lines, editable, not linked)
linked = poly3([(-40, 13, 0), (-40, -25, 0), (40, -25, 0), (40, 13, 0)], LINK, 2.2, closed=False)
copied = poly3([(-40, 13, 0), (40, 13, 0), (40, 25, 0), (-40, 25, 0)])
lk, cp = P((-40, -25, 0)), P((40, 25, 0))
f5 = pg(svg(grid_svg('lit', s=S, c=C)), ghost_svg(BRACKET), svg(plane_outline() + SK2 + linked + copied),
        outliner(ROWS_SKETCH(True)), pill('Sketch 2 · <b>Select</b> · 3 linked edges · 4 copied lines'), *common('Sketch', ''),
        tabs(active='Sketch 2', extra=('Sketch 2',)),
        f'<div class="chipx" style="left:{lk[0] - 150:.0f}px;top:{lk[1] + 8:.0f}px;border-color:{LINK}">🔒 Linked · Body 1 · updates with it</div>',
        f'<div class="chipx" style="left:{cp[0] - 30:.0f}px;top:{cp[1] - 34:.0f}px">Copied · editable · not linked</div>',
        note(120, 120, 1, 'Link: violet, locked lines that rebuild when Body 1 changes. Usable for snaps, dimensions and profiles.', 250),
        note(700, 560, 2, 'Copy: ordinary sketch lines with nodes, free to edit. Right-click a linked line → Break link turns it into a copy.', 240))
write(HERE, 'mt-05-linked-vs-copied', f5)

# 06: Part mode, Extrude picking a ghosted sketch profile as its reference
SK3 = (-0, -6, 12, 9)
f6 = pg(part_svg('lit', s=S, c=C, solids=BRACKET),
        svg(circle3(-10, -6, 12, 9, '#2ec4c6', 2.4, fill='#2ec4c633') + circle3(22, -8, 12, 6, '#c9ced3', 1.3, op=.45)),
        sk_dialog := ('<div class="dialog" style="top:62px"><div class="ph">Extrude <span>pick a profile</span></div>'
                      '<div class="row">Profile<div class="field act">Sketch 3 · 1 of 2</div></div>'
                      '<div class="row">Depth<div class="field">10.00 mm</div></div>' + srow('Result', ['Add', 'Cut', 'New'], 'Cut')
                      + '<div class="dbtns"><div class="no">✗ Cancel</div><div class="ok">✓ OK</div></div></div>'),
        outliner(ROWS_PART_SKETCHES_OFF(True)), pill('Part 1 · <b>Extrude</b> · pick a profile, path or axis'), *common('Part', 'Extrude'), tabs(),
        note(330, 260, 1, 'Sketch 3’s eye is on, so it shows ghosted on the top face. Part tools can pick its profiles, curves or lines as references.', 260),
        note(600, 520, 2, 'Hovered profile fills turquoise; a click picks it (profile for Extrude, path or axis for Revolve). Hidden sketches cannot be picked.', 280))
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
        move_dialog(x='28.00', y='0.00', z='0.00', act='x', top=62, title_rows='<div class="ph">Move <span>Body 2</span></div>'),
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


def outliner_hover(rows, hover_name):
    return rows


TOPFACE = [(-40, -25, 12), (40, -25, 12), (40, 13, 12), (-40, 13, 12)]
cx, cy, _ = P((12, -4, 12))
h_rows = lambda: [
    orow('Origin', 0, 'fo', car='▸'), orow('Bodies', 0, 'fo', car='▾'),
    orow('Body 1', 1, 'bo', tag='ghosted', cls='sel'), orow('Sketches', 0, 'fo', car='▾'),
    orow('Sketch 1', 1, 'sk', eye=False, tag='auto-hidden'), orow('Sketch 2', 1, 'sk', tag='editing', cls='act'),
    orow('Sketch 3', 1, 'sk', eye=False, tag='auto-hidden')]

# 10: Sketch mode, hovering a ghosted body: its top face pre-highlights (the sketch is still drawn on top)
f10 = pg(svg(grid_svg('lit', s=S, c=C)), ghost_svg(BRACKET),
         svg(poly3(TOPFACE, HOVER, 2.2, closed=True, nodes=False, fill='#e9ecef2e') + plane_outline() + SK2),
         outliner(h_rows()), pill('Sketch 2 on XY · <b>Sketch</b> · hovering Body 1 · top face'), *common('Sketch', ''),
         tabs(active='Sketch 2', extra=('Sketch 2',)), cursor(cx, cy),
         hover_chip(cx + 22, cy + 14, 'Body 1 · top face · click to select', 'P'),
         note(120, 120, 1, 'Hovering a ghost pre-highlights what a click would pick (face, or an edge when the pointer is on one), same as Fusion. The Outliner row lights too.', 270),
         note(640, 560, 2, 'Any visible (eye-on) ghost can be hovered. Hidden objects never can. Click selects it as a reference; P projects it into the sketch.', 280))
write(HERE, 'mt-10-hover-ghost-body-in-sketch', f10)

# 11: Part mode, hovering a ghosted sketch: its profile pre-highlights
f11 = pg(part_svg('lit', s=S, c=C, solids=BRACKET),
         svg(circle3(-10, -6, 12, 9, HOVER, 2.6, fill='#e9ecef33') + circle3(22, -8, 12, 6, '#c9ced3', 1.3, op=.45)),
         outliner(ROWS_PART_SKETCHES_OFF(True)), pill('Part 1 · <b>Select</b> · hovering Sketch 3 · profile 1'),
         *common('Part', ''), tabs(), cursor(*P((-10, -6, 12))[:2]),
         hover_chip(P((-10, -6, 12))[0] + 22, P((-10, -6, 12))[1] + 14, 'Sketch 3 · profile 1 · click to select', '2×'),
         note(120, 330, 1, 'In Part mode a ghosted sketch pre-highlights its profile (or a curve) under the pointer. Bodies in the active mode win where they overlap a ghost.', 280),
         note(640, 560, 2, 'Double-click opens the sketch in Sketch mode for editing.', 250))
write(HERE, 'mt-11-hover-ghost-sketch-in-part', f11)

# 12: the clicked ghost is selected (turquoise selection colour) and ready to be used as a reference
f12 = pg(part_svg('lit', s=S, c=C, solids=BRACKET),
         svg(circle3(-10, -6, 12, 9, '#2ec4c6', 3, fill='#2ec4c655') + circle3(22, -8, 12, 6, '#c9ced3', 1.3, op=.45)),
         outliner(ROWS_PART_SKETCHES_OFF(True)).replace('class="orow  "', 'class="orow  "', 1),
         pill('Part 1 · <b>Select</b> · Sketch 3 · profile 1 selected'), *common('Part', ''), tabs(),
         hover_chip(P((-10, -6, 12))[0] + 18, P((-10, -6, 12))[1] - 40, 'Selected · Sketch 3 · profile 1'),
         note(120, 330, 1, 'The clicked ghost turns turquoise (the selection colour). Extrude, Revolve and the other Part tools can now take it as a reference.', 280),
         note(640, 560, 2, 'Double-click it, or Edit sketch in the Outliner row menu, to open Sketch 3 in Sketch mode.', 260))
write(HERE, 'mt-12-ghost-selected-as-reference', f12)

# 13: Select other (long-press or right-click): the stack under the pointer, ghosts included; Up / Down cycle, hover lights each pick
sx, sy, _ = P((12, -4, 12))
menu_rows = ''.join(f'<div class="mi{" on" if i == 1 else ""}"><span class="ck">{"›" if i == 1 else ""}</span><span class="n">{t}</span>'
                    f'<span class="soon">{g}</span></div>' for i, (t, g) in enumerate(
                        [('Sketch 2 · rectangle', 'editing'), ('Body 1 · top face', 'ghost'), ('Body 1', 'ghost')]))
select_other = (f'<div style="position:absolute;left:{sx + 26:.0f}px;top:{sy - 8:.0f}px;width:230px;background:var(--panel);border:1px solid var(--line);'
                f'border-radius:12px;padding:6px;box-shadow:0 8px 24px #0009"><div style="font-size:10px;letter-spacing:.5px;text-transform:uppercase;color:var(--dim);'
                f'padding:3px 8px 5px">Select other · ↑ ↓ cycle</div>{menu_rows}</div>').replace('class="mi', 'class="mi')
f13 = pg(svg(grid_svg('lit', s=S, c=C)), ghost_svg(BRACKET),
         svg(poly3(TOPFACE, HOVER, 2.2, closed=True, nodes=False, fill='#e9ecef2e') + plane_outline() + SK2),
         outliner(h_rows()), pill('Sketch 2 on XY · <b>Sketch</b> · Select other'), *common('Sketch', ''),
         tabs(active='Sketch 2', extra=('Sketch 2',)), cursor(sx, sy), select_other,
         note(120, 120, 1, 'Long-press or right-click opens Select other: everything under the pointer, objects in the active mode first, then ghosts front to back. Up / Down cycle; each row lights its object.', 280),
         note(640, 560, 2, 'Hidden objects are never listed. Plain hover still picks the object in the active mode first.', 260))
write(HERE, 'mt-13-select-other-stack', f13)
