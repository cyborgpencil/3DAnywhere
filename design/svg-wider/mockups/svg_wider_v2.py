# Wider SVG import and export (desktop 1280 x 720, design only, nothing built): more shapes and curves, an import report, richer export.
# Today's behaviour is in ARCHITECTURE.md §18 item 19 and the frames in ../../svg/mockups (kept as they are).
# Usage: python svg_wider_v2.py, then python ../../mockup-kit/render_v2.py --size 1280x720 --scale 1 svg-wider-0*.html
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'mockup-kit'))
from sketch_tools_kit import *  # noqa: F401,F403

TQ, OR = '#2ec4c6', '#ff8a3d'
LOGO = ('<path d="M10 70 L40 10 L70 70 Z"/><circle cx="105" cy="40" r="28"/><rect x="145" y="14" width="56" height="56" rx="10"/>'
        '<path d="M215 70 C225 10, 265 10, 275 70"/><ellipse cx="320" cy="42" rx="26" ry="14"/><polygon points="360,70 372,20 400,10 410,50 390,72"/>')
svgw = lambda inner, w, h, vb, extra='': f'<svg width="{w}" height="{h}" viewBox="{vb}" {extra}>{inner}</svg>'
frame_box = lambda inner: ('<div style="height:130px;background:var(--bg);border:1px solid var(--line);border-radius:10px;display:flex;align-items:center;justify-content:center">'
                           + inner + '</div>')


def panel(left, top, width, head, sub, *rows):
    return (f'<div class="panel" style="left:{left}px;top:{top}px;width:{width}px"><div class="ph">{head}<span>{sub}</span></div>' + ''.join(rows)
            + '<div class="dbtns"><div class="no">✗ Cancel</div><div class="ok">✓ OK</div></div></div>').replace('✓ OK', '✓ Import', 1) if 'Import' in head else \
           (f'<div class="panel" style="left:{left}px;top:{top}px;width:{width}px"><div class="ph">{head}<span>{sub}</span></div>' + ''.join(rows)
            + '<div class="dbtns"><div class="no">✗ Cancel</div><div class="ok">✓ Export</div></div></div>')


shell = lambda txt, *p, on='Settings': page2(GRID, *p, pill(txt), rail_sketch(), right_rail('sketch', on=on), SLIDERS, cube_block(TOP, 'Ortho'), tabs(active='Sketch 1', extra=('Sketch 1',)))
found = ('<div class="row" style="align-items:flex-start">Found<div style="color:var(--txt);text-align:right;line-height:1.5">6 paths · 1 ellipse · 1 polygon<br>'
         '3 <code>&lt;use&gt;</code> copies <span style="color:var(--tq)">(expanded)</span> · 1 text <span style="color:#ff8a3d">(skipped)</span></div></div>')

# 01 import dialog with the wider options
d1 = panel(380, 66, 520, 'Import SVG', 'logo.svg · 11 shapes · 1 text skipped',
           frame_box(svgw(LOGO, 420, 100, '0 0 420 80', f'fill="{TQ}18" stroke="{TQ}" stroke-width="2"')),
           found, srow('Units in file', ['px (96 dpi)', 'mm', 'in', 'pt'], 'px (96 dpi)'), row('Scale', '100 %', True), row('Size', '106.40 × 21.17 mm'),
           srow('Place on', ['Sketch 1', 'New sketch on XY'], 'Sketch 1'), srow('Curves', ['Arcs + lines', 'Splines', 'Auto'], 'Auto'),
           srow('Ellipses', ['Ellipse', 'Spline'], 'Ellipse'), srow('<code>&lt;use&gt;</code> copies', ['Expand', 'Skip'], 'Expand'), row('Join ends closer than', '0.01 mm'))
f1 = shell('Bracket · Sketch 1 · <b>Import SVG</b> · Enter imports · Esc cancels', d1,
           note(910, 90, 1, 'Auto keeps today\'s rule (a 3-point arc when the curve is a circle, else lines) and uses a spline for the rest; Splines always uses splines.', 270),
           note(910, 250, 2, 'Ellipses and elliptical arcs: a whole ellipse becomes an Ellipse; an elliptical arc becomes a spline (guess: no elliptical arc entity).', 270),
           note(910, 400, 3, '<code>&lt;use&gt;</code> and <code>&lt;symbol&gt;</code> are expanded (today they are not); polygons and polylines become lines.', 270))
write(HERE, 'svg-wider-01-import-dialog', f1)

# 02 after import: selection + report
placed = svgw(LOGO, 420, 100, '0 0 420 80', f'fill="{TQ}16" stroke="{TQ}" stroke-width="2.4"')
canvas = f'<div style="position:absolute;left:{X(-8)}px;top:{Y(30)}px">{placed}</div>'
rep = ('<div class="panel" style="left:290px;top:470px;width:420px"><div class="ph">Imported 21 entities<span>logo.svg</span></div>'
       '<div class="row">Lines · arcs · circles<div style="color:var(--txt)">9 · 2 · 1</div></div>'
       '<div class="row">Splines · ellipses<div style="color:var(--txt)">3 · 1</div></div>'
       f'<div class="row" style="color:{OR}">Skipped<div>1 text · 1 image · 1 clipPath</div></div>'
       '<div class="row">Not read<div style="color:var(--txt)">1 stylesheet transform</div></div>'
       f'<div class="dbtns"><div class="no">Copy report</div><div class="ok">Done</div></div></div>')
f2 = shell('Bracket · Sketch 1 · <b>Imported</b> · 21 entities selected · Ctrl+Z undoes the import', canvas, rep,
           note(730, 480, 1, 'One report after every import (Done or Esc closes it); skipped and unread items are listed, never silent.', 220),
           note(700, 150, 2, 'The imported entities stay selected so Move, Scale and Rotate apply to the whole drawing at once.', 260))
write(HERE, 'svg-wider-02-import-report', f2)

# 03 export dialog with the wider options
two = (f'<svg style="position:absolute;inset:0;transform:translate(150px,20px)" width="{W}" height="{H}" fill="none" stroke-width="2"><rect x="{X(0)}" y="{Y(36)}" width="240" height="144" stroke="#e9ecef"/>'
       f'<circle cx="{X(20)}" cy="{Y(18)}" r="28" stroke="#e9ecef"/><ellipse cx="{X(45)}" cy="{Y(18)}" rx="30" ry="16" stroke="#e9ecef"/>'
       f'<path d="M{X(0)} {Y(18)}H{X(60)}" stroke="#8b939b" stroke-dasharray="6 5"/>'
       f'<path d="M{X(70)} {Y(30)}C{X(78)} {Y(50)},{X(92)} {Y(50)},{X(98)} {Y(30)}" stroke="{TQ}"/></svg>')
d3 = panel(110, 66, 450, 'Export SVG', '2 sketches · 14 entities',
           srow('What', ['Active sketch', 'All visible sketches', 'Selection'], 'All visible sketches'), row('File name', 'bracket.svg', True),
           srow('Units', ['mm', 'in', 'px'], 'mm'), srow('Curves', ['Native', 'Polylines'], 'Native'), srow('Construction', ['Omit', 'Dashed', 'Own layer'], 'Dashed'),
           srow('Layers', ['One group per sketch', 'Flat'], 'One group per sketch'), row('Stroke width', '0.25 mm'),
           '<div class="row">View box<div style="color:var(--txt)">fit to geometry + 2 mm</div></div>')
f3 = shell('Bracket · Sketch 1 · <b>Export SVG</b>', two, d3,
           note(880, 70, 1, 'Native writes ellipses as <code>&lt;ellipse&gt;</code> and splines as cubic curves; Polylines is today\'s flat output.', 270),
           note(880, 190, 2, 'All visible sketches: each sketch becomes a named <code>&lt;g&gt;</code> (its sketch name), laid out in the XY plane as drawn.', 270),
           note(640, 540, 3, 'Own layer puts construction lines in a hidden group; dimensions and constraints are not exported (guess).', 270))
write(HERE, 'svg-wider-03-export-dialog', f3)
