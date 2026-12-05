# SVG outputs: one sketch, many outputs (desktop 1280 x 720). Layers with an intent, Export for machine (laser, pen, drag knife, CNC router for the Carvera Air),
# artwork tools (hatch, outline, combine), stroke to outline (07), combine regions (08), drag knife (09), DXF export (10), offset (11), SVG to extrude, CNC toolpaths and the 2.5D simulation. Guesses SV1-SV22 are in ../README.md.
# Usage: python svg_outputs_v2.py, then python ../../mockup-kit/render_v2.py --size 1280x720 --scale 1 svg-out-0*.html
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'mockup-kit'))
from sketch_tools_kit import *  # noqa: F401,F403
from desktop_kit import part_svg, box, OBLIQUE, proj

TQ, OR, RD, VI, YE = '#2ec4c6', '#ff8a3d', '#e5534b', '#a371f7', '#e3b341'
LAYERS = [('Cut', RD, 'cut'), ('Engrave', OR, 'engrave'), ('Score', YE, 'score'), ('Draw', VI, 'draw')]


def panel(left, top, width, head, sub, *rows, ok='✓ OK', no='✗ Cancel', mid=''):
    return (f'<div class="panel" style="left:{left}px;top:{top}px;width:{width}px"><div class="ph">{head}<span>{sub}</span></div>' + ''.join(rows)
            + f'<div class="dbtns"><div class="no">{no}</div>{mid}<div class="ok">{ok}</div></div></div>')


def chipc(c):
    return f'<span style="display:inline-block;width:10px;height:10px;border-radius:3px;background:{c};margin-right:6px"></span>'


def lrow(name, c, intent, extra):
    return (f'<div class="row"><span style="color:var(--txt)">{chipc(c)}{name}</span><span style="display:flex;gap:10px;align-items:center">'
            f'<span style="color:var(--dim)">{extra}</span><span class="field">{intent} ▾</span></span></div>')


# The drawing used by most frames: a 60 x 36 mm plate (cut), a hole and a slot (cut), a logo (engrave), a fold line (score), a signature (draw).
def plate(sx=0, sy=0, hatch=False, order=False, travel=False):
    x0, y0 = X(sx), Y(sy + 36)
    s = [f'<svg style="position:absolute;inset:0" width="{W}" height="{H}" fill="none" stroke-width="2">',
         f'<rect x="{x0}" y="{y0}" width="{60*PPM}" height="{36*PPM}" rx="10" stroke="{RD}"/>',
         f'<circle cx="{X(sx+10)}" cy="{Y(sy+26)}" r="14" stroke="{RD}"/>',
         f'<rect x="{X(sx+40)}" y="{Y(sy+12)}" width="{14*PPM}" height="{6*PPM}" rx="12" stroke="{RD}"/>',
         f'<path d="M{X(sx+20)} {Y(sy+16)} l20 -36 l20 36 z M{X(sx+30)} {Y(sy+16)}" stroke="{OR}"/>',
         f'<path d="M{X(sx+30)} {Y(sy+36)}V{Y(sy)}" stroke="{YE}" stroke-dasharray="7 5"/>',
         f'<path d="M{X(sx+36)} {Y(sy+28)} c10 -14 18 8 28 -4 s14 6 22 -2" stroke="{VI}"/>']
    if hatch:
        for i in range(-6, 14):
            xa = X(sx + 20) + i * 6
            s.append(f'<path d="M{xa} {Y(sy+16)} l30 -30" stroke="{OR}" stroke-width="1" opacity=".55" clip-path="url(#tri)"/>')
        s.insert(1, f'<defs><clipPath id="tri"><path d="M{X(sx+20)} {Y(sy+16)} l20 -36 l20 36 z"/></clipPath></defs>')
    if travel:
        s.append(f'<path d="M{X(sx-12)} {Y(sy-8)}L{X(sx+10)} {Y(sy+22.5)}M{X(sx+13.5)} {Y(sy+26)}L{X(sx+40)} {Y(sy+9)}M{X(sx+54)} {Y(sy+9)}L{X(sx+2.5)} {Y(sy+36)}" '
                 f'stroke="#8b939b" stroke-width="1.2" stroke-dasharray="3 4"/>')
    if order:
        for n, (mx, my) in enumerate([(10, 26), (47, 9), (30, 40)], 1):
            s.append(f'<circle cx="{X(sx+mx)}" cy="{Y(sy+my)}" r="9" fill="#111" stroke="{TQ}" stroke-width="1.5"/>'
                     f'<text x="{X(sx+mx)}" y="{Y(sy+my)+4}" fill="{TQ}" font-size="11" font-weight="700" text-anchor="middle" font-family="Inter,sans-serif">{n}</text>')
    return ''.join(s) + '</svg>'


sk_shell = lambda txt, *p, on='', right='Select': page2(GRID, *p, pill(txt), rail_sketch(on), right_rail('sketch', on=right), SLIDERS,
                                                         cube_block(TOP, 'Ortho'), tabs(active='Sketch 1', extra=('Sketch 1',)))

# 01 layers with an intent (Features panel section)
lay = ('<div class="panel" style="left:110px;top:66px;width:300px"><div class="ph">Layers<span>Sketch 1 · 4 layers</span></div>'
       + lrow('Cut', RD, 'Cut', '3 loops') + lrow('Engrave', OR, 'Engrave', '1 loop') + lrow('Score', YE, 'Score', '1 line')
       + lrow('Draw', VI, 'Draw', '1 path') + '<div class="row" style="color:var(--tq)">＋ New layer</div>'
       + '<div class="row">Selection → layer<div class="field act">Engrave ▾</div></div></div>')
f1 = sk_shell('Bracket · Sketch 1 · <b>Layers</b> · click a layer chip to move the selection to it', plate(), lay,
              note(840, 70, 1, 'A layer is a name, a colour and an intent: Cut, Engrave, Score, Draw or Extrude. Every output (SVG, G-code, HPGL, extrude) reads the same sketch and its layers; there is no second drawing system.', 300),
              note(840, 210, 2, 'New sketch geometry goes on the active layer (first layer is Cut). SVG import makes one layer per stroke colour, named by the colour; the colour is a label, never a cut width.', 300),
              note(840, 340, 3, 'Closed loops nest into regions with holes (even-odd), the same rule Extrude already uses.', 300), on='Features')
write(HERE, 'svg-out-01-layers', f1)

# 02 Export for machine: laser, with order and travel preview
mach = panel(110, 66, 470, 'Export for machine', 'Sketch 1 · 4 layers · 6 paths',
             srow('Machine', ['Laser', 'Pen plotter', 'Drag knife', 'CNC router'], 'Laser'),
             srow('Format', ['G-code', 'DXF'], 'G-code'), srow('Controller', ['GRBL', 'Smoothie', 'Marlin', 'LinuxCNC'], 'GRBL'),
             '<div class="row" style="font-size:11px">Layer<span style="display:flex;gap:26px"><span>Power</span><span>Speed</span><span>Passes</span></span></div>',
             lrow('Cut', RD, '80 % · 600 · 2', '') .replace(' ▾', ''), lrow('Engrave', OR, '30 % · 3000 · 1', '').replace(' ▾', ''),
             lrow('Score', YE, '15 % · 2400 · 1', '').replace(' ▾', ''), lrow('Draw', VI, 'Off', '').replace(' ▾', ''),
             srow('Power mode', ['M4 dynamic', 'M3 constant'], 'M4 dynamic'), row('Kerf', '0.10 mm', True),
             srow('Order', ['Inside first', 'As drawn'], 'Inside first'), row('File', 'bracket.gcode'), ok='✓ Export')
f2 = sk_shell('Bracket · Sketch 1 · <b>Export for machine</b> · Enter exports · Esc cancels', plate(sx=46, order=True, travel=True), mach,
              note(880, 70, 1, 'Files › Export for machine… or command search (no default shortcut). Files only: nothing is sent to a machine from the browser.', 300),
              note(880, 170, 2, 'Preview on the canvas: numbered cut order (holes before the outline), grey dashed travel moves. Kerf offsets each cut toward the waste.', 300),
              note(880, 260, 3, 'Pen plotter uses pen up and down (Z or servo) per layer; Drag knife writes HPGL or G-code with a blade offset (0.25 mm) and a swivel at corners sharper than 30°; CNC router (Carvera Air profile) opens the toolpath rows (frame 05). Laser and Drag knife can also write DXF (frame 10).', 300))
write(HERE, 'svg-out-02-export-machine', f2)

# 03 artwork tools: Modify flyout + hatch fill panel
I.update(hatch='<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 12l8-8M4 20l16-16M12 20l8-8"/>',
         outline='<path d="M4 18c4-10 12-10 16 0" stroke-width="5" opacity=".35"/><path d="M4 18c4-10 12-10 16 0"/>',
         combine='<circle cx="9" cy="12" r="6"/><circle cx="15" cy="12" r="6"/>')
fly = flyout(398, [('offset', 'Offset', ''), ('trim', 'Trim', 'T'), ('mirror', 'Mirror', 'M'), ('hatch', 'Hatch fill', ''),
                   ('outline', 'Stroke to outline', ''), ('combine', 'Combine regions', '')], 'Hatch fill')
hat = panel(870, 66, 300, 'Hatch fill', '1 region · Engrave',
            row('Spacing', '1.50', True, 'mm'), row('Angle', '45', False, '°'), srow('Cross-hatch', ['Off', 'On'], 'Off'),
            srow('Outline', ['Keep', 'Remove'], 'Keep'), srow('Put on', ['Same layer', 'New layer'], 'Same layer'))
f3 = sk_shell('Bracket · Sketch 1 · <b>Hatch fill</b> · click a closed region · Enter applies', plate(hatch=True), fly, hat,
              note(400, 470, 1, 'Artwork tools sit in the Modify group: Offset (grow or shrink regions by a distance, for example a tool radius), Hatch fill (lines clipped to a region, for pen and laser fill), Stroke to outline (a stroke becomes a closed shape of its width) and Combine regions (Union, Subtract, Intersect for 2D shapes).', 300),
              note(400, 590, 2, 'Results are plain sketch geometry on a layer, live-previewed while you change values; one undo step.', 360), on='Modify')
write(HERE, 'svg-out-03-artwork-hatch', f3)

# 07 Stroke to outline: a picked open path becomes a closed shape of its width (live turquoise preview)
sig = lambda sx, sy: f'M{X(sx+36)} {Y(sy+28)} c10 -14 18 8 28 -4 s14 6 22 -2'
rim = (f'<svg style="position:absolute;inset:0" width="{W}" height="{H}" fill="none" stroke-linejoin="round">'
       f'<defs><mask id="rim"><rect width="{W}" height="{H}" fill="#000"/><path d="{sig(0, 0)}" stroke="#fff" stroke-width="16" stroke-linecap="butt"/>'
       f'<path d="{sig(0, 0)}" stroke="#000" stroke-width="13" stroke-linecap="butt"/></mask></defs>'
       f'<path d="{sig(0, 0)}" stroke="{TQ}" stroke-width="16" stroke-linecap="butt" opacity=".22"/>'
       f'<rect width="{W}" height="{H}" fill="{TQ}" mask="url(#rim)"/>'
       f'<path d="{sig(0, 0)}" stroke="{VI}" stroke-width="2"/></svg>')
sto = panel(870, 66, 300, 'Stroke to outline', '1 path · Draw',
            row('Width', '1.00', True, 'mm'), srow('Join', ['Round', 'Miter', 'Bevel'], 'Round'),
            srow('Caps', ['Butt', 'Round', 'Square'], 'Butt'), srow('Original', ['Keep', 'Remove'], 'Keep'),
            srow('Put on', ['Same layer', 'New layer'], 'Same layer'))
f7 = sk_shell('Bracket · Sketch 1 · <b>Stroke to outline</b> · click a line or path · Enter applies', plate(), rim, flyout(398, [('offset', 'Offset', ''), ('trim', 'Trim', 'T'), ('mirror', 'Mirror', 'M'), ('hatch', 'Hatch fill', ''),
                   ('outline', 'Stroke to outline', ''), ('combine', 'Combine regions', '')], 'Stroke to outline'), sto,
              note(400, 470, 1, 'Click a line, arc or path to pick it with everything joined to it (click again to unpick; several allowed). Closed loops give an outer and an inner outline.', 300),
              note(400, 570, 2, 'The turquoise preview is the closed shape of the stroke at the Width. Join and Caps are the corner and end styles; curves become short lines (0.01 mm), capped at 20,000 segments.', 330), on='Modify')
write(HERE, 'svg-out-07-stroke-outline', f7)

# 08 Combine regions: two picked closed regions become one (Union, Subtract, Intersect), live turquoise preview
cmb_cv = (f'<svg style="position:absolute;inset:0" width="{W}" height="{H}" fill="none" stroke-linejoin="round">'
          f'<defs><clipPath id="c1"><rect x="{X(6)}" y="{Y(30)}" width="{40*PPM}" height="{26*PPM}" rx="8"/></clipPath></defs>'
          f'<rect x="{X(6)}" y="{Y(30)}" width="{40*PPM}" height="{26*PPM}" rx="8" stroke="{RD}" fill="{TQ}" fill-opacity=".10"/>'
          f'<circle cx="{X(46)}" cy="{Y(17)}" r="{15*PPM}" stroke="{RD}" fill="{TQ}" fill-opacity=".10"/>'
          f'<path d="M{X(14)} {Y(30)}H{X(38)}A{8*PPM} {8*PPM} 0 0 1 {X(44.2)} {Y(28)}A{15*PPM} {15*PPM} 0 1 1 {X(44.2)} {Y(6)}A{8*PPM} {8*PPM} 0 0 1 {X(38)} {Y(4)}H{X(14)}A{8*PPM} {8*PPM} 0 0 1 {X(6)} {Y(12)}V{Y(22)}A{8*PPM} {8*PPM} 0 0 1 {X(14)} {Y(30)}Z" stroke="{TQ}" stroke-width="2.4"/>'
          + f'<rect x="{X(18)-6}" y="{Y(17)-24}" width="20" height="20" rx="5" fill="#16181d" stroke="#3a3f4a"/><text x="{X(18)+4}" y="{Y(17)-10}" fill="#e6e8ee" font-size="12" font-weight="700" text-anchor="middle" font-family="Inter,sans-serif">V</text>'
          + ''.join(f'<circle cx="{X(cx)}" cy="{Y(cy)}" r="10" fill="#111" stroke="{TQ}" stroke-width="1.5"/>'
                    f'<text x="{X(cx)}" y="{Y(cy)+4}" fill="{TQ}" font-size="11" font-weight="700" text-anchor="middle" font-family="Inter,sans-serif">{n}</text>'
                    for n, cx, cy in [(1, 18, 17), (2, 52, 17)])
          + '</svg>')
cmb = panel(870, 66, 300, 'Combine regions', '2 regions · Cut',
            srow('Operation', ['Union', 'Subtract', 'Intersect'], 'Union'), srow('Original', ['Keep', 'Remove'], 'Keep'),
            srow('Put on', ['Same layer', 'New layer'], 'Same layer'))
f8 = sk_shell('Bracket · Sketch 1 · <b>Combine regions</b> · click closed regions · Enter applies', cmb_cv, flyout(398, [('offset', 'Offset', ''), ('trim', 'Trim', 'T'), ('mirror', 'Mirror', 'M'), ('hatch', 'Hatch fill', ''),
                   ('outline', 'Stroke to outline', ''), ('combine', 'Combine regions', '')], 'Combine regions'), cmb,
              note(400, 470, 1, 'Click closed regions to pick them; the badge shows the pick order and sits on top of constraint glyphs (here the V glyph), so it is never covered. Subtract removes every later region from region 1. Holes follow even-odd nesting.', 320),
              note(400, 570, 2, 'The turquoise outline is the combined shape of the Operation. Enter adds it as closed loops of lines in one undo step; Original Remove deletes the picked regions.', 340), on='Modify')
write(HERE, 'svg-out-08-combine-regions', f8)

# 09 Export for machine on Drag knife: HPGL or G-code, blade offset, swivel arcs at sharp corners
def knife_canvas(sx=0, sy=0):
    x0, y0 = X(sx), Y(sy + 36)
    w, h = 60 * PPM, 36 * PPM
    parts = [f'<svg style="position:absolute;inset:0" width="{W}" height="{H}" fill="none" stroke-width="2">',
             f'<rect x="{x0}" y="{y0}" width="{w}" height="{h}" rx="10" stroke="{RD}"/>',
             f'<circle cx="{X(sx+10)}" cy="{Y(sy+26)}" r="14" stroke="{RD}"/>',
             f'<path d="M{X(sx+20)} {Y(sy+16)} l20 -36 l20 36 z" stroke="{OR}"/>']
    # swivel arcs: a small loop past each sharp corner of the triangle (blade turns around the corner)
    for (cx, cy, ax, ay) in [(X(sx+20), Y(sy+16), -9, 5), (X(sx+20)+20, Y(sy+16)-36, 0, -10), (X(sx+20)+40, Y(sy+16), 9, 5)]:
        parts.append(f'<circle cx="{cx+ax}" cy="{cy+ay}" r="7" stroke="{TQ}" stroke-width="1.6"/>')
        parts.append(f'<circle cx="{cx}" cy="{cy}" r="3" fill="{TQ}" stroke="none"/>')
    return ''.join(parts) + '</svg>'


knife = panel(110, 66, 470, 'Export for machine', 'Sketch 1 · 4 layers · 6 paths',
              srow('Machine', ['Laser', 'Pen plotter', 'Drag knife', 'CNC router'], 'Drag knife'),
              srow('Format', ['G-code', 'HPGL', 'DXF'], 'G-code'), srow('Controller', ['GRBL', 'Smoothie', 'Marlin', 'LinuxCNC'], 'GRBL'),
              '<div class="row" style="font-size:11px">Layer<span style="display:flex;gap:26px"><span>Cut</span><span>Passes</span></span></div>',
              lrow('Cut', RD, 'On · 1', '').replace(' ▾', ''), lrow('Engrave', OR, 'Off', '').replace(' ▾', ''),
              lrow('Score', YE, 'Off', '').replace(' ▾', ''), lrow('Draw', VI, 'Off', '').replace(' ▾', ''),
              row('Blade offset', '0.25', True, 'mm'), row('Swivel above', '30', False, '°'),
              row('Knife down · up', '-0.60 · 2.00', False, 'mm'), srow('Order', ['Inside first', 'As drawn'], 'Inside first'),
              row('File', 'bracket.gcode'), ok='✓ Export')
f9 = sk_shell('Bracket · Sketch 1 · <b>Export for machine</b> · Drag knife · Enter exports · Esc cancels', knife_canvas(sx=46), knife, 
              note(880, 70, 1, 'Drag knife is a Machine choice next to Laser and Pen plotter. Format G-code (GRBL, Smoothie, Marlin, LinuxCNC), HPGL or DXF (frame 10) for cutters; Cut layers only.', 300),
              note(880, 170, 2, 'The blade trails the tool by the Blade offset. Corners sharper than Swivel above get a small turquoise swivel loop around the corner so the blade turns before it cuts on.', 300),
              note(880, 280, 3, 'Laser gains a Kerf row: the path is offset by half the kerf toward the waste (outer cuts out, holes in).', 300), on='Files')
write(HERE, 'svg-out-09-drag-knife', f9)

# 10 Export for machine with Format DXF: raw cut geometry on named DXF layers for cutter software (Drag knife or Laser)
def two_shapes(sx=0, sy=0):
    return (f'<svg style="position:absolute;inset:0" width="{W}" height="{H}" fill="none" stroke-width="2">'
            f'<rect x="{X(sx)}" y="{Y(sy+36)}" width="{60*PPM}" height="{36*PPM}" stroke="{RD}" fill="{TQ}" fill-opacity=".10"/>'
            f'<circle cx="{X(sx+30)}" cy="{Y(sy+18)}" r="{8*PPM}" stroke="{RD}"/></svg>')


dxf = panel(110, 66, 470, 'Export for machine', 'Sketch 1 · 1 layer · 2 paths',
            srow('Machine', ['Laser', 'Pen plotter', 'Drag knife', 'CNC router'], 'Drag knife'),
            srow('Format', ['G-code', 'HPGL', 'DXF'], 'DXF'),
            '<div class="row" style="font-size:11px">Layer<span style="display:flex;gap:26px"><span>Export</span></span></div>',
            lrow('Cut', RD, 'On', '').replace(' ▾', ''),
            row('File', 'bracket.dxf'), ok='✓ Export')
f10 = sk_shell('Bracket · Sketch 1 · <b>Export for machine</b> · Drag knife · DXF · Enter exports · Esc cancels', two_shapes(sx=46), dxf,
               note(880, 70, 1, 'DXF is a Format next to G-code and HPGL on Drag knife and Laser: plain geometry for Cricut, Silhouette and laser software (millimetres, one DXF layer per sketch layer named like it). Arcs and circles stay arcs and circles.', 300),
               note(880, 200, 2, 'No Blade offset, Swivel or Controller rows: the cutter software adds the blade compensation. Laser DXF keeps the Kerf offset. The dialog lists only the layers the sketch has; only layers set to On are written; the file ends .dxf.', 300), on='Files')
write(HERE, 'svg-out-10-dxf-export', f10)

# 11 Offset: a picked closed region is offset by a distance (outside or inside), live turquoise preview; tool radius for CNC paths
def off_canvas():
    return (f'<svg style="position:absolute;inset:0" width="{W}" height="{H}" fill="none" stroke-linejoin="round">'
            f'<rect x="{X(10)}" y="{Y(30)}" width="{42*PPM}" height="{24*PPM}" rx="4" stroke="{RD}" fill="{TQ}" fill-opacity=".10"/>'
            f'<circle cx="{X(31)}" cy="{Y(18)}" r="{7*PPM}" stroke="{RD}"/>'
            f'<rect x="{X(7)}" y="{Y(33)}" width="{48*PPM}" height="{30*PPM}" rx="{3*PPM}" stroke="{TQ}" stroke-width="2.4"/>'
            f'<circle cx="{X(31)}" cy="{Y(18)}" r="{4*PPM}" stroke="{TQ}" stroke-width="2.4"/></svg>')
ofs = panel(870, 66, 300, 'Offset', '1 region · Cut',
            '<div class="row">Distance<span style="display:flex;gap:6px;align-items:center"><div class="field act">3.00 mm</div><span style="border:1px solid var(--line);border-radius:8px;padding:5px 9px;color:var(--dim);font-size:12px">⠿</span></span></div>', srow('Side', ['Outside', 'Inside'], 'Outside'), srow('Corners', ['Round', 'Sharp'], 'Round'),
            srow('Original', ['Keep', 'Remove'], 'Keep'), srow('Put on', ['Same layer', 'New layer'], 'Same layer'))
f11 = sk_shell('Bracket · Sketch 1 · <b>Offset</b> · click closed regions · Enter applies', off_canvas(),
               flyout(398, [('offset', 'Offset', ''), ('trim', 'Trim', 'T'), ('mirror', 'Mirror', 'M'), ('hatch', 'Hatch fill', ''),
                            ('outline', 'Stroke to outline', ''), ('combine', 'Combine regions', '')], 'Offset'), ofs,
               note(400, 470, 1, 'Click closed regions to pick them. Outside grows the outer boundary and shrinks holes; Inside does the opposite. Use the cutter radius as the Distance for a tool-radius path; the number-pad button beside the field opens the number pad.', 320),
               note(400, 580, 2, 'The turquoise loops are the result at the Distance (round or sharp corners). Enter adds them as closed loops of lines in one undo step; a region that collapses shows Nothing left.', 340), on='Modify')
write(HERE, 'svg-out-11-offset', f11)

# 04 SVG to extrude: import report gets "Extrude regions", Extrude opens with the regions picked
ghost = [box(-30, -18, 0, 30, 18, 6)]
reg = panel(110, 66, 340, 'Extrude', 'Sketch 1 · 3 regions (2 holes) · from logo.svg',
            row('Distance', '6.00', True, 'mm'), srow('Direction', ['One side', 'Symmetric', 'Two sides'], 'One side'),
            srow('Operation', ['New body', 'Join', 'Cut'], 'New body'), srow('Regions', ['All closed', 'Pick'], 'All closed'))
f4 = page2(part_svg('lit', solids=ghost, ghost=True), pill('Bracket · Part 1 · <b>Extrude</b> · from an SVG import · Enter applies'), reg,
           left_rail('part', on='Extrude'), right_rail('part'), SLIDERS,
           tabs(active='Part 1', extra=('Sketch 1',)),
           note(860, 80, 1, 'The import report (svg-wider-02) gains an Extrude regions button: it opens Extrude on the imported sketch with every closed region picked (holes by nesting).', 320),
           note(860, 220, 2, 'Open paths and lines are left out and named in the report; Regions › Pick lets you click regions on or off. Then STL or 3MF export for a print.', 320))
write(HERE, 'svg-out-04-svg-to-extrude', f4)

# 05 CNC router (Carvera Air profile): per-layer operation, depth and tool; tool-centre paths, tabs and the stock over the sketch
def ff(txt, w=0, act=False, unit=''):
    st = f' style="min-width:{w}px;text-align:right"' if w else ''
    return f'<span class="field{" act" if act else ""}"{st}>{txt}</span>' + (f'<span style="color:var(--dim)">{unit}</span>' if unit else '')


def frow(label, *fields):
    return f'<div class="row">{label}<span style="display:flex;gap:6px;align-items:center">{"".join(fields)}</span></div>'


def clrow(name, c, op, depth, tool):
    return frow(f'<span style="color:var(--txt)">{chipc(c)}{name}</span>', ff(op + ' ▾', 0), ff(depth, 34, False), ff(tool + ' ▾', 0))


cnc = panel(110, 66, 480, 'Export for machine', 'Sketch 1 · 2 layers · 8 paths',
            srow('Machine', ['Laser', 'Pen plotter', 'Drag knife', 'CNC router'], 'CNC router'),
            row('Profile', 'Carvera Air ▾', False),
            frow('Stock', '<span style="color:var(--dim)">Z</span>', ff('6', 34), '<span style="color:var(--dim)">Margin</span>', ff('5', 34), '<span style="color:var(--dim)">mm</span>'),
            '<div class="row" style="font-size:11px">Layer<span style="display:flex;gap:42px"><span>Operation</span><span>Depth</span><span>Tool</span></span></div>',
            clrow('Cut', RD, 'Profile outside', '6.2', 'T1 · 3.175 mm'), clrow('Engrave', OR, 'Pocket', '2', 'T1 · 3.175 mm'),
            frow('Step-down · stepover', ff('1', 40), '<span style="color:var(--dim)">mm</span>', ff('40', 40), '<span style="color:var(--dim)">%</span>'),
            srow('Direction', ['Climb', 'Conventional'], 'Climb'),
            srow('Tabs', ['Off', 'On'], 'On'),
            frow('Feed · plunge · rpm', ff('800', 46), ff('300', 46), ff('12000', 54)),
            frow('Safe Z', ff('5', 46), '<span style="color:var(--dim)">mm</span>'),
            row('File', 'untitled.nc'), ok='✓ Export', mid='<div class="no">▶ Simulate</div>')
def cnc_canvas(sx=46, sy=0):
    r = 1.6 * PPM
    t = [f'<svg style="position:absolute;inset:0" width="{W}" height="{H}" fill="none">',
         f'<rect x="{X(sx-5)}" y="{Y(sy+41)}" width="{70*PPM}" height="{46*PPM}" fill="#2a2f34" stroke="#5f666c" stroke-dasharray="4 4"/>',
         f'<rect x="{X(sx)}" y="{Y(sy+36)}" width="{60*PPM}" height="{36*PPM}" stroke="{RD}" stroke-width="2"/>',
         f'<circle cx="{X(sx+30)}" cy="{Y(sy+18)}" r="{8*PPM}" stroke="{RD}" stroke-width="2"/>',
         f'<rect x="{X(sx)-r}" y="{Y(sy+36)-r}" width="{60*PPM+2*r}" height="{36*PPM+2*r}" stroke="{TQ}" stroke-width="1.6"/>']
    for k in range(4):
        t.append(f'<circle cx="{X(sx+30)}" cy="{Y(sy+18)}" r="{max(8*PPM - r - k*1.3*PPM, 1)}" stroke="{TQ}" stroke-width="1.2" opacity=".85"/>')
    for tx, ty in [(sx+30, sy+36), (sx+30, sy), (sx, sy+18), (sx+60, sy+18)]:
        t.append(f'<rect x="{X(tx)-6}" y="{Y(ty)-6}" width="12" height="12" fill="{OR}"/>')
    t.append('</svg>')
    return ''.join(t)
f5 = sk_shell('Bracket · Sketch 1 · <b>CNC router</b> · Carvera Air · tool-centre paths · Enter exports', cnc_canvas(), cnc,
              note(880, 70, 1, 'CNC router starts with one machine profile, the Makera Carvera Air (300 × 200 × 130 mm, 3,000 to 13,000 rpm, quick tool changer, G-code in a .nc file, millimetres). Work zero: sketch origin in X and Y, stock top in Z. Simulate (frame 06) plays the file back over the stock.', 300),
              note(880, 215, 2, 'Each layer gets an Operation (Profile outside or inside, Pocket, Engrave, Off), a Depth and a Tool from the small list: T1 flat 3.175 mm, T2 flat 6 mm, T3 V-bit 60°.', 300),
              note(880, 330, 3, 'Turquoise lines are tool-centre paths (the app does the radius offset; no G41/G42). Orange squares are tabs on the outside profile. The dashed rectangle is the stock (sketch bounds plus the margin).', 300), on='Files')
write(HERE, 'svg-out-05-cnc-toolpaths', f5)

# 06 2.5D simulation (top view over the sketch): the exported .nc is read back and cut into a stock heightfield; player at the bottom
def sim_canvas(sx=46, sy=0):
    r = 1.6 * PPM
    bw = 3.175 * PPM
    sw, sh = 60 * PPM + 2 * r, 36 * PPM + 2 * r
    x0, y0 = X(sx) - r, Y(sy + 36) - r
    t = [f'<svg style="position:absolute;inset:0" width="{W}" height="{H}" fill="none">',
         f'<rect x="{X(sx-5)}" y="{Y(sy+41)}" width="{70*PPM}" height="{46*PPM}" fill="#c9b79a" stroke="#5f666c" stroke-dasharray="4 4"/>',
         # pocket (Engrave layer set to Pocket): the circle cleared by rings
         f'<circle cx="{X(sx+30)}" cy="{Y(sy+18)}" r="{8*PPM - r}" fill="#4a3c2c"/><circle cx="{X(sx+30)}" cy="{Y(sy+18)}" r="9" fill="#c9b79a"/>',
         # profile kerf, 40 % done (the cut band is the tool width on the tool-centre path)
         f'<rect x="{x0}" y="{y0}" width="{sw}" height="{sh}" stroke="#2a2118" stroke-width="{bw}" pathLength="100" stroke-dasharray="40 60"/>',
         f'<rect x="{x0}" y="{y0}" width="{sw}" height="{sh}" stroke="{TQ}" stroke-width="1" pathLength="100" stroke-dasharray="1.4 1.4" opacity=".6"/>']
    for tx, ty in [(sx+30, sy+36), (sx+30, sy), (sx, sy+18), (sx+60, sy+18)]:
        t.append(f'<rect x="{X(tx)-6}" y="{Y(ty)-6}" width="12" height="12" fill="#c9b79a"/>')
    cx, cy = X(sx + 60) + r, Y(sy + 36) - r + 75
    t.append(f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="#ffffff22" stroke="#fff" stroke-width="1.5"/><path d="M{cx-9} {cy}h18M{cx} {cy-9}v18" stroke="#fff" stroke-width="1.2"/>')
    t.append('</svg>')
    return ''.join(t)


player = ('<div class="panel" style="left:180px;top:598px;width:640px;padding:10px 14px"><div class="row" style="margin:0">'
          '<span style="color:var(--txt)">▶ Play · ⏮ ⏭ · 1× · 10× · <b style="color:' + TQ + '">60×</b> · 300×</span>'
          f'<span style="flex:1;margin:0 14px;height:6px;border-radius:3px;background:linear-gradient(90deg,{TQ} 0 60%,#353b41 60%)"></span>'
          '<span style="color:var(--txt)">01:17 / 02:08 · line 618 / 788</span></div></div>')
flagrow = lambda col, txt: f'<div class="row" style="font-size:11px;color:{col}">{txt}</div>'
warn = panel(110, 66, 400, '2.5D simulation', 'untitled.nc · Carvera Air',
             '<div class="row">Material removed<div style="color:var(--txt)">2,375 mm³</div></div>',
             '<div class="row">Cut time<div style="color:var(--txt)">2 min 8 s</div></div>',
             f'<div class="row" style="color:{YE}">Cut below stock bottom<div>⚠ note · 0.20 mm</div></div>',
             *[flagrow(YE, f'Lines {a}–{b} · through cut, 0.20 mm into the spoilboard') for a, b in [(447, 519), (735, 743), (745, 755), (757, 767), (769, 779), (781, 784)]],
             f'<div class="row" style="color:{TQ}">Rapid inside material<div>✓ none</div></div>',
             srow('Show', ['Stock', 'Paths', 'Both'], 'Both'), ok='✓ Export', no='Back')
f6 = sk_shell('Bracket · Sketch 1 · <b>2.5D simulation</b> · Space plays · Esc goes back', sim_canvas(), warn, player,
              note(880, 70, 1, 'Simulate (button in Export for machine, CNC router only) reads the .nc text back, the same text Export writes, and cuts a top-view heightfield of the stock in 0.5 mm cells. It is a preview, never saved in the document; Back returns to the dialog.', 320),
              note(880, 195, 2, 'Checks list every run of lines (up to 12) that cuts below the stock bottom (a note up to 0.5 mm, a red warning beyond) or makes a rapid move inside material (a red warning with a red cross on the canvas). Click a line run to jump there. Export still works (a warning, never a block).', 320),
              note(880, 340, 3, 'The player has Play, step back and forward by one move, speeds 1×, 10×, 60× and 300×, a scrub bar, the time and the G-code line. Show: Stock, Paths (tool-centre paths) or Both.', 320), on='Files')
write(HERE, 'svg-out-06-cnc-simulation', f6)
