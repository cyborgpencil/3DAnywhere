# Mockup generator for CH-SKETCH-PART-BATCH round 2, designer A (Items 6 to 10).
# Frames: spb2-01 six base planes, spb2-02 Node in the Sketch rail, spb2-03 context menu Delete, spb2-04 double-click select connected,
# spb2-05 OK deactivates the Sketch tool, spb2-inner-01 long-press menu with Delete (inner screen, 752 x 835 CSS px at 3x).
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from spb2_kit import (  # noqa: E402
    CURSOR, H, I, INNER_CSS, OBLIQUE, SLIDERS, TRIAD, W,
    cube_block, inner_pg, left_rail_live, part_svg, pg, pill, proj, quad_svg, right_rail_live, sketch_rail_with_new, tabs, write,
)
from sketch_tools_kit import GRID, OX, OY, PPM, X, Y, dialog, note, row  # noqa: E402
from desktop_kit import TOP  # noqa: E402

TQ = '#2ec4c6'
GEO = '#e9ecef'
MID = '&middot;'

# ---------- extra CSS used only by these frames ----------
A_CSS = '''
.cmenu .del{color:#ff7a70}
.cmenu .del span{color:#ff7a70aa}
.cmenu .del.hov{background:#e5534b2a;color:#ff7a70}
.cap{position:absolute;font-size:11px;padding:3px 9px;background:#262a2ef0;border:1px solid var(--line);border-radius:8px;color:var(--txt);white-space:nowrap}
.cap b{color:var(--tq)}
.gnote{position:absolute;font-size:11px;color:var(--txt);background:#2f3439;border:1px dashed #6d767e;border-radius:10px;padding:6px 10px;box-shadow:0 3px 10px #0008;line-height:1.35}
.gnote b{display:block;color:var(--dim);font-size:10.5px;letter-spacing:.4px;text-transform:uppercase;margin-bottom:2px}
.pgrid{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.pcol{font-size:10px;color:var(--dim);letter-spacing:.5px;text-transform:uppercase;font-weight:700;padding-left:2px}
.pbtn{min-height:30px;padding:0 8px;border-radius:9px;border:1px solid var(--line);background:var(--bg);display:flex;align-items:center;gap:6px;font-size:11.5px;color:var(--txt);white-space:nowrap}
.pbtn i{width:8px;height:8px;border-radius:2px;flex:none}
.pbtn.hov{border:2px solid var(--tq);background:#2ec4c622;color:var(--tq);font-weight:700;padding:0 7px}
.otab{border-collapse:collapse;font-size:11px;color:var(--txt);width:100%}
.otab th{font-size:10px;letter-spacing:.4px;text-transform:uppercase;color:var(--dim);font-weight:700;text-align:left;padding:2px 6px 4px;border-bottom:1px solid var(--line)}
.otab td{padding:3px 6px;border-bottom:1px solid #3a404655}
.otab tr.hot td{background:#2ec4c622;color:var(--tq);font-weight:700}
.otab td.n{font-weight:700}
.chip2{display:flex;align-items:center;gap:8px;padding:6px 9px;border-radius:9px;background:var(--bg);border:1px solid var(--line);font-size:11px;color:var(--txt)}
.chip2 b{display:inline-flex;width:17px;height:17px;border-radius:9px;background:#3a4046;color:var(--txt);align-items:center;justify-content:center;font-size:10px;flex:none}
.chip2.hl{border-color:var(--tq);background:#2ec4c622;color:var(--tq)}
.chip2.hl b{background:var(--tq);color:#0d1f20}
.nbadge{position:absolute;width:17px;height:17px;border-radius:9px;background:#ffd166;color:#0d1f20;font-size:10px;font-weight:700;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 6px #000a}
'''


def apg(*parts, bg=None):
    html = pg(*parts) if bg is None else pg(*parts, bg=bg)
    return html.replace('</style>', A_CSS + '</style>', 1)


def svg_full(inner):
    inner = inner.replace('font-family="Inter"', 'font-family="Inter, Segoe UI, sans-serif"').replace('<text ', '<text paint-order="stroke" stroke="#1b1e21" stroke-width="3" ')
    return f'<svg style="position:absolute;inset:0" width="{W}" height="{H}">{inner}</svg>'


def badge(x, y, n):
    return f'<div class="nbadge" style="left:{x}px;top:{y}px">{n}</div>'


def poly(pts, closed=True, stroke=GEO, w=2, fill='none', nodes=True, node_r=3.6, node_fill=None, dash=''):
    ps = ' '.join(f'{x},{y}' for x, y in pts)
    tag = 'polygon' if closed else 'polyline'
    da = f' stroke-dasharray="{dash}"' if dash else ''
    s = f'<{tag} points="{ps}" fill="{fill}" stroke="{stroke}" stroke-width="{w}" stroke-linejoin="round"{da}/>'
    if nodes:
        nf = node_fill or stroke
        s += ''.join(f'<circle cx="{x}" cy="{y}" r="{node_r}" fill="{nf}" stroke="#1b1e21" stroke-width="1.2"/>' for x, y in pts)
    return s


def dbl_ring(x, y, col=TQ):
    return (f'<circle cx="{x}" cy="{y}" r="9" fill="none" stroke="{col}" stroke-width="1.6" opacity=".95"/>'
            f'<circle cx="{x}" cy="{y}" r="16" fill="none" stroke="{col}" stroke-width="1.2" opacity=".6"/>'
            f'<circle cx="{x}" cy="{y}" r="23" fill="none" stroke="{col}" stroke-width="1" opacity=".3"/>')


def sketch_page(text, *parts, on='', right='Select', new_active=False, cube=True, after=''):
    return apg(
        GRID, *parts, pill(text), sketch_rail_with_new(on=on, new_active=new_active), right_rail_live('sketch', on=right), SLIDERS,
        cube_block(TOP, 'Ortho') if cube else '', tabs(active='Sketch 1', extra=('Sketch 1',)), after,
    )


# ======================================================================================
# spb2-01: Item 7 - six base planes in the New sketch card
# ======================================================================================
C_XY, C_XZ, C_YZ = '#539bf5', '#57ab5a', '#e5534b'
xy_q = quad_svg([(-48, -48, 0), (48, -48, 0), (48, 48, 0), (-48, 48, 0)], fill='#539bf544', stroke=C_XY, label='XY  Top / Bottom', lpos=(884, 432))
xz_q = quad_svg([(-48, 0, -32), (48, 0, -32), (48, 0, 56), (-48, 0, 56)], fill='#57ab5a22', stroke=C_XZ, label='XZ  Back / Front', lpos=(520, 214))
yz_q = quad_svg([(0, -48, -32), (0, 48, -32), (0, 48, 56), (0, -48, 56)], fill='#e5534b22', stroke=C_YZ, label='YZ  Right / Left', lpos=(572, 336))
# hovered XY quad: thicker outline, and the +Z / -Z normals with names
o = proj((0, 0, 0), OBLIQUE, 4.2, (640, 400))
zp = proj((0, 0, 30), OBLIQUE, 4.2, (640, 400))
zm = proj((0, 0, -30), OBLIQUE, 4.2, (640, 400))
hov_xy = (
    quad_svg([(-48, -48, 0), (48, -48, 0), (48, 48, 0), (-48, 48, 0)], fill='#2ec4c633', stroke=TQ)
    .replace('stroke-width="1.6"', 'stroke-width="3"')
    + f'<path d="M{o[0]:.1f} {o[1]:.1f}L{zp[0]:.1f} {zp[1]:.1f}" stroke="{TQ}" stroke-width="2.4"/>'
    f'<path d="M{zp[0] - 5:.1f} {zp[1] + 9:.1f}L{zp[0]:.1f} {zp[1]:.1f}L{zp[0] + 5:.1f} {zp[1] + 9:.1f}" fill="none" stroke="{TQ}" stroke-width="2.4"/>'
    f'<text x="{zp[0] + 10:.1f}" y="{zp[1] + 2:.1f}" fill="{TQ}" font-size="11" font-weight="700" font-family="Inter">+Z Top</text>'
    f'<path d="M{o[0]:.1f} {o[1]:.1f}L{zm[0]:.1f} {zm[1]:.1f}" stroke="#8b939b" stroke-width="1.8" stroke-dasharray="4 3"/>'
    f'<text x="{zm[0] + 10:.1f}" y="{zm[1] + 8:.1f}" fill="#8b939b" font-size="11" font-weight="700" font-family="Inter">-Z Bottom</text>'
)
planes_card = (
    '<div class="panel" style="left:86px;top:72px;width:312px;display:flex;flex-direction:column;gap:8px">'
    '<div style="font-size:11.5px;color:var(--dim)">Click a plane in 3D (the camera side picks one of the pair) or use a button. Names follow the view-cube face the plane normal points to.</div>'
    '<div class="pgrid"><div class="pcol">Existing</div><div class="pcol">New: opposite side</div>'
    f'<div class="pbtn hov"><i style="background:{C_XY}"></i>Top - XY (+Z)</div><div class="pbtn"><i style="background:{C_XY}"></i>Bottom - XY- (-Z)</div>'
    f'<div class="pbtn"><i style="background:{C_XZ}"></i>Back - XZ (+Y)</div><div class="pbtn"><i style="background:{C_XZ}"></i>Front - XZ- (-Y)</div>'
    f'<div class="pbtn"><i style="background:{C_YZ}"></i>Right - YZ (+X)</div><div class="pbtn"><i style="background:{C_YZ}"></i>Left - YZ- (-X)</div>'
    '</div>'
    '<div class="row">Selected face<span style="color:var(--tq);font-weight:600">Extrude 1 ' + MID + ' top</span></div>'
    '<div class="ubtn" style="border-color:#ffd166;background:#ffd16622;color:#ffd166">View plane (origin)</div>'
    '<div class="dbtns" style="margin-top:2px"><div class="no">&#10007; Cancel</div></div>'
    '</div>'
)
orient_tab = (
    '<div class="panel" style="left:716px;top:64px;width:444px;padding:8px 10px">'
    '<div style="font-size:11px;font-weight:700;margin-bottom:4px">Orientation of the six base planes <span style="color:var(--dim);font-weight:500">(origin shared; x &times; y = normal)</span></div>'
    '<table class="otab"><tr><th>Name</th><th>Normal</th><th>x axis</th><th>y axis</th><th>Cube face</th></tr>'
    '<tr class="hot"><td class="n">Top - XY</td><td>+Z</td><td>+X</td><td>+Y</td><td>TOP</td></tr>'
    '<tr><td class="n">Bottom - XY-</td><td>-Z</td><td>+X</td><td>-Y</td><td>BOTTOM</td></tr>'
    '<tr><td class="n">Back - XZ</td><td>+Y</td><td>+X</td><td>-Z</td><td>BACK</td></tr>'
    '<tr><td class="n">Front - XZ-</td><td>-Y</td><td>+X</td><td>+Z</td><td>FRONT</td></tr>'
    '<tr><td class="n">Right - YZ</td><td>+X</td><td>+Y</td><td>+Z</td><td>RIGHT</td></tr>'
    '<tr><td class="n">Left - YZ-</td><td>-X</td><td>-Y</td><td>+Z</td><td>LEFT</td></tr>'
    '</table></div>'
)
cam_tag = (
    '<div class="cap" style="left:420px;top:556px;border-color:var(--tq)">Hover <b>XY</b> pair ' + MID + ' camera above ' + MID + ' picks <b>Top - XY (+Z)</b></div>'
)
write(HERE, 'spb2-01-six-base-planes', apg(
    part_svg('lit', grid=True),
    svg_full(f'{xy_q}{xz_q}{yz_q}{hov_xy}'),
    pill('Bracket ' + MID + ' <b>New sketch</b> ' + MID + ' pick one of six base planes, a face, or View plane'),
    sketch_rail_with_new(new_active=True),
    right_rail_live('sketch', on=''),
    SLIDERS,
    cube_block(OBLIQUE, 'Persp'),
    TRIAD,
    tabs(active='Part 1', extra=('Sketch 1',)),
    planes_card, orient_tab, cam_tag,
    CURSOR.format(572, 436),
    note(418, 600, 1, 'Each base plane is a coplanar PAIR of quads. A click on a quad picks the side facing the camera: camera above XY picks Top - XY (+Z), camera below picks Bottom - XY- (-Z). The hovered quad shows the pick.', 300),
    note(730, 600, 2, 'The card buttons pick any of the six regardless of the camera. Picking one creates a NEW separate sketch and switches to Sketch mode; the camera stays unchanged (no auto snap).', 232),
    note(86, 506, 3, 'Existing planes keep their names and orientation (XY, XZ, YZ); the three new ones share the origin and mirror the normal.', 236),
))

# ======================================================================================
# spb2-02: Item 8 - Node moves from the right rail to the Sketch left rail
# ======================================================================================
nx, ny = X(60), Y(25)
rect_pts = [(X(-20), Y(5)), (X(40), Y(5)), (X(40), Y(35)), (X(-20), Y(35))]
node_card = dialog(row('X', '60.00', act=True, unit='mm'), row('Y', '25.00', unit='mm'), top=62, left=84, width=236)
node_prev = (
    f'<circle cx="{nx}" cy="{ny}" r="7" fill="none" stroke="{TQ}" stroke-width="2.2"/>'
    f'<circle cx="{nx}" cy="{ny}" r="2.4" fill="{TQ}"/>'
    f'<path d="M{nx - 16} {ny}H{nx - 10}M{nx + 10} {ny}H{nx + 16}M{nx} {ny - 16}V{ny - 10}M{nx} {ny + 10}V{ny + 16}" stroke="{TQ}" stroke-width="1.6"/>'
)
write(HERE, 'spb2-02-node-in-sketch-rail', sketch_page(
    'Bracket ' + MID + ' <b>Sketch</b> ' + MID + ' Node', svg_full(poly(rect_pts, nodes=True, stroke=GEO, w=2) + node_prev),
    node_card,
    '<div class="cap" style="left:' + str(nx + 18) + 'px;top:' + str(ny - 12) + 'px;border-color:var(--tq)">X 60.00 &nbsp; Y 25.00 mm</div>',
    CURSOR.format(nx + 6, ny + 6),
    note(340, 80, 1, 'Node moves from the right rail to the Sketch left rail, as its FIRST button above Line. Sketch mode only: N is unchanged and Node is listed in the Mode registry commands for Sketch only. Part and CAM have no Node.', 360),
    note(920, 240, 3, 'Right rail Array is new (see spb2-10 / spb2-11, other designer). The Sketch right rail is now Select, Spline, Move, Rotate, Scale, Array, Measure, Snap, Show, Undo, Redo, Settings.', 260),
    note(340, 190, 2, 'Node card (guess): label-left rows X and Y in mm; a canvas click fills them, OK places the node and then deactivates the tool (see spb2-05); Esc cancels.', 300),
    on='Node', right='',
    after=badge(60, 62, 1) + badge(1180, 248, 3),
))

# ======================================================================================
# spb2-03: Item 9 - context menu with Delete as the last row
# ======================================================================================
rx0, rx1, ry0, ry1 = 420, 640, 140, 270
rect3 = [(rx0, ry0), (rx1, ry0), (rx1, ry1), (rx0, ry1)]
sel3 = poly(rect3, stroke=TQ, w=3, fill='#2ec4c614', node_r=4.2)
cm_sel = (
    f'<div class="cmenu" style="left:{rx1 + 6}px;top:{(ry0 + ry1) // 2 + 6}px;width:214px">'
    '<div>Move<span>G</span></div><div>Duplicate<span>Ctrl+D</span></div><div>Copy<span>Ctrl+C</span></div>'
    '<div>Paste<span>Ctrl+V</span></div><div>Construct<span>K</span></div><div>Hide</div><hr>'
    '<div class="del hov">Delete<span>Del</span></div></div>'
)
cm_empty = (
    '<div class="cap" style="left:872px;top:64px;border-color:#6d767e">Empty canvas ' + MID + ' unchanged</div>'
    '<div class="cmenu" style="left:872px;top:92px;width:200px">'
    '<div>Undo<span>Ctrl+Z</span></div><div>Redo<span>Ctrl+Y</span></div><div>Fit all<span>F</span></div><div>Leave tool<span>Esc</span></div>'
    '<div>Paste<span>Ctrl+V</span></div><div>Toggle grid<span>Shift+G</span></div><div>Toggle snap</div></div>'
)
write(HERE, 'spb2-03-context-menu-delete', sketch_page(
    'Bracket ' + MID + ' <b>Sketch</b> ' + MID + ' Select ' + MID + ' 4 selected', svg_full(sel3),
    cm_sel, cm_empty,
    CURSOR.format(rx1 - 2, (ry0 + ry1) // 2 - 2),
    note(100, 330, 1, 'Selection menu: Move, Duplicate, Copy, Paste, Construct, Hide, a separator, then Delete as the LAST row (red text, Del shortcut shown).', 300),
    note(100, 430, 2, 'Delete removes exactly the selection (here the 4 edges of the rectangle) as ONE undo step, closes the menu and clears the selection. One Ctrl+Z restores all 4 edges.', 300),
    note(880, 340, 3, 'The same Delete row is the last row of every Part-mode selection menu (bodies; sketches in the Outliner). The empty-canvas menu is unchanged and has no Delete when nothing is selected.', 270),
))

# ======================================================================================
# spb2-04: Item 10 - double-click selects the connected chain / loop
# ======================================================================================
A = [(140, 250), (280, 250), (280, 410), (140, 410)]
a_shape = (
    '<path d="M140 250H280A80 80 0 0 1 280 410H140Z" fill="#2ec4c614" stroke="' + TQ + '" stroke-width="3" stroke-linejoin="round"/>'
    + ''.join(f'<circle cx="{x}" cy="{y}" r="4.2" fill="{TQ}" stroke="#1b1e21" stroke-width="1.2"/>' for x, y in A)
    + dbl_ring(140, 330)
)
B = [(480, 420), (550, 300), (650, 370), (730, 250)]
b_shape = poly(B, closed=False, stroke=TQ, w=3, node_r=4.2) + dbl_ring(550, 300)
circle_c = (
    f'<circle cx="880" cy="230" r="50" fill="none" stroke="{GEO}" stroke-width="2"/>'
    f'<circle cx="880" cy="230" r="3" fill="{GEO}"/>'
)
C = [(800, 440), (960, 440), (930, 330), (830, 330)]
c_loop = poly(C, closed=True, stroke=GEO, w=2, fill='#2ec4c62e', node_r=3.4) + f'<polygon points="{" ".join(f"{x},{y}" for x, y in C)}" fill="none" stroke="{TQ}" stroke-width="1.4" stroke-dasharray="5 4" opacity=".8"/>'
write(HERE, 'spb2-04-double-click-select-connected', sketch_page(
    'Bracket ' + MID + ' <b>Sketch</b> ' + MID + ' Select ' + MID + ' 7 selected', svg_full(a_shape + b_shape + circle_c + c_loop),
    CURSOR.format(144, 334), CURSOR.format(554, 304), CURSOR.format(880, 384),
    '<div class="cap" style="left:110px;top:424px"><b>A</b> double-click an EDGE: loop of 4 edges</div>',
    '<div class="cap" style="left:470px;top:450px"><b>B</b> Shift+double-click a NODE: chain of 3 added</div>',
    '<div class="cap" style="left:760px;top:452px"><b>C</b> hover the FILL: boundary edges</div>',
    '<div class="cap" style="left:826px;top:290px;border-color:#6d767e">circle = 1 entity</div>',
    '<div class="gnote" style="left:100px;top:64px;width:360px"><b>Part follow-up: not in this build</b>In Part mode, double-click an edge selects the connected edge loop of the same face (rule only; the body is not drawn).</div>',
    note(90, 496, 1, 'Double-click (or double-tap within 380 ms and 14 px) on an edge OR a node selects the whole connected chain or loop reached through shared nodes and coincident constraints.', 262),
    note(364, 496, 2, 'Double-click on the FILL of a closed profile selects that profile&#39;s boundary edges. Closed single entities (circle, ellipse, rectangle and polygon entities) select as one.', 270),
    note(646, 496, 3, 'Shift+double-click adds, Ctrl+double-click subtracts. Construction and reference entities are skipped unless the clicked one is construction. Double-click on empty space clears the selection.', 290),
))

# ======================================================================================
# spb2-05: Item 6 - OK in a Sketch tool commits, then deactivates the tool
# ======================================================================================
r5 = [(X(-10), Y(30)), (X(40), Y(30)), (X(40), Y(0)), (X(-10), Y(0))]
r5_shape = (
    poly(r5, stroke=GEO, w=2.2, fill='#2ec4c614')
    + f'<text x="{X(15)}" y="{Y(15) + 4}" fill="#8b939b" font-size="11.5" font-weight="700" font-family="Inter" text-anchor="middle">Profile 1 ' + MID + ' closed</text>'
)
timeline = (
    '<div class="panel" style="left:104px;top:304px;width:224px;padding:9px 10px;border-style:dashed;opacity:.96">'
    '<div style="font-size:10px;letter-spacing:.5px;text-transform:uppercase;color:var(--dim);font-weight:700;margin-bottom:6px">Ghost timeline (not a frame)</div>'
    '<div class="chip2"><b>1</b>Rectangle tool open with card</div>'
    '<div style="text-align:center;color:var(--dim);font-size:13px;line-height:15px">&#8595; OK</div>'
    '<div class="chip2 hl"><b>2</b>After OK: Select active, no card</div>'
    '</div>'
)
write(HERE, 'spb2-05-sketch-ok-deactivates-tool', sketch_page(
    'Bracket ' + MID + ' <b>Sketch</b> ' + MID + ' Select', svg_full(r5_shape),
    timeline, badge(92, 308, 2),
    note(90, 70, 1, 'OK / Apply in a Sketch tool commits the shape, updates the sketch (solver + profiles), then deactivates the tool and returns to Select (supersedes &quot;sketch tools stay on after OK&quot;); Esc still cancels; a tool with several steps (Line chain) ends the chain on OK.', 300),
    note(90, 200, 3, 'Left rail: Rectangle is NOT active. Right rail: Select is active (turquoise). No tool card is open.', 236),
))

# ======================================================================================
# spb2-inner-01: long-press menu with Delete (inner screen, 752 x 835 CSS px)
# ======================================================================================
def ibtn(key, label, on=False):
    return f'<div class="btn{" on" if on else ""}"><svg viewBox="0 0 24 24">{I[key]}</svg>{label}</div>'


irect = [(130, 120), (330, 120), (330, 200), (130, 200)]
inner_svg = (
    '<svg style="position:absolute;inset:0" width="752" height="835"><defs><pattern id="ig" width="16" height="16" patternUnits="userSpaceOnUse">'
    '<path d="M16 0H0V16" fill="none" stroke="#3b434c"/></pattern><pattern id="IG" width="80" height="80" patternUnits="userSpaceOnUse">'
    '<path d="M80 0H0V80" fill="none" stroke="#525e6a"/></pattern></defs><rect width="752" height="835" fill="url(#ig)"/><rect width="752" height="835" fill="url(#IG)"/>'
    + poly(irect, stroke=TQ, w=3, fill='#2ec4c614', node_r=5)
    + '<circle cx="230" cy="200" r="24" fill="#d9dde133" stroke="#d9dde1" stroke-width="1.5"/><circle cx="230" cy="200" r="6" fill="#d9dde1"/>'
    '</svg>'
)
imenu = (
    '<div class="card" style="left:150px;top:232px;width:206px;padding:6px;gap:0">'
    '<div class="mi">Move</div><div class="mi">Duplicate</div><div class="mi">Copy</div><div class="mi">Paste</div>'
    '<div class="mi">Construct</div><div class="mi">Hide</div>'
    '<div style="height:1px;background:var(--line);margin:3px 8px"></div>'
    '<div class="mi" style="background:#e5534b2a;color:#ff7a70;font-weight:700">Delete</div>'
    '</div>'
)
inner_body = (
    inner_svg
    + '<div class="rail l"><div class="mdd">Sketch &#9662;</div>' + ibtn('node', 'Node') + ibtn('line', 'Line') + ibtn('rect', 'Rect') + ibtn('circle', 'Circle') + ibtn('dim', 'Dim') + '</div>'
    + '<div class="rail r">' + ibtn('sel', 'Select', True) + ibtn('move', 'Move') + ibtn('snap', 'Snap') + ibtn('gear', 'Settings') + '</div>'
    + '<div class="slider r"><span>SNAP</span><div style="position:relative;flex:1;width:4px;margin:6px 0;border-radius:2px;background:#3a4046"><div style="position:absolute;bottom:0;left:0;right:0;height:42%;border-radius:2px;background:var(--or)"></div><div style="position:absolute;bottom:calc(42% - 7px);left:50%;transform:translateX(-50%);width:14px;height:14px;border-radius:7px;background:#e9ecef;border:2px solid var(--or)"></div></div></div>'
    + '<div class="pill">Bracket ' + MID + ' <b>Sketch</b> ' + MID + ' 4 selected</div>'
    + imenu
    + '<div class="tabs"><div class="tab">Part 1</div><div class="tab sel">Sketch 1</div><div class="tab">+</div></div>'
    + '<div class="note" style="left:400px;top:120px;max-width:214px"><b>1</b>Press and hold on the selection opens this menu. Same rows as the desktop right-click menu; Delete is last, after a separator, a 44 px red row.</div>'
    + '<div class="note" style="left:400px;top:236px;max-width:214px"><b>2</b>Delete removes exactly the selection as ONE undo step, closes the menu and clears the selection.</div>'
    + '<div class="note" style="left:400px;top:330px;max-width:214px"><b>3</b>Menu stays left of the x = 376 crease and clear of the right slider; every row is at least 44 px.</div>'
)
write(HERE, 'spb2-inner-01-long-press-menu-delete', inner_pg(inner_body))
