# Panel behaviour on the desktop (1280 x 720), approved by the owner 2026-12-04:
# one click opens the tool's slide-out panel, dragging the on-canvas handle previews live, Enter / OK applies and the
# panel stays open, and after the first apply the tool switches to Select with that panel still open.
# Usage: python panel_behaviour_v2.py, then python ../../mockup-kit/render_v2.py --size 1280x720 --scale 1 pb-0*.html
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'mockup-kit'))
from desktop_kit import *  # noqa: F401,F403

S, C = 4.2, (700, 400)
OFF = ('Revolve', 'Fillet', 'Chamfer', 'Hole', 'Shell', 'Boolean', 'Pattern')
seg = lambda *a, sel=0: '<div class="seg">' + ''.join(f'<div{" class=sel" if i == sel else ""}>{t}</div>' for i, t in enumerate(a)) + '</div>'


def handle(depth, active=False):
    """Depth handle: a stem from the profile centre along the sketch normal, ending in a round grip."""
    base = proj((0, 0, 12), s=S, c=C)
    tip = proj((0, 0, 12 + depth), s=S, c=C)
    col = '#ffd166' if active else '#2ec4c6'
    r = 9 if active else 7
    return (f'<svg style="position:absolute;left:0;top:0" width="{W}" height="{H}">'
            f'<line x1="{base[0]:.1f}" y1="{base[1]:.1f}" x2="{tip[0]:.1f}" y2="{tip[1]:.1f}" stroke="{col}" stroke-width="2.5" stroke-dasharray="{"" if active else "5 3"}"/>'
            f'<circle cx="{tip[0]:.1f}" cy="{tip[1]:.1f}" r="{r}" fill="{col}" stroke="#0d1f20" stroke-width="2"/>'
            f'<path d="M{tip[0]-4:.1f} {tip[1]+1:.1f}l4 -5 4 5" fill="none" stroke="#0d1f20" stroke-width="2"/></svg>'), tip


def dialog(title, sub, depth, act=True, ok='✓ OK', note=''):
    return (f'<div class="dialog" style="top:62px"><div class="ph">{title} <span>{sub}</span></div>'
            f'<div class="row">Depth<div class="field{" act" if act else ""}">{depth}</div></div>'
            f'<div class="row">Direction<div class="dirc">{seg("One side", "Both")}<div class="flip">⇅</div></div></div>'
            f'<div class="row">Result{seg("Add", "Cut", "New")}</div>{note}'
            f'<div class="dbtns"><div class="no">✗ Close</div><div class="ok">{ok}</div></div></div>')


common = lambda on_left, on_right: (left_rail('part', on=on_left, off=OFF), right_rail('part', on=on_right), SLIDERS,
                                    cube_block(OBLIQUE, 'Persp'), TRIAD, tabs())

# 01: one click on Extrude opens the slide-out panel with a ghost preview and the depth handle
h1, t1 = handle(20)
f1 = page(part_svg('lit', s=S, c=C, solids=[BRACKET[0]]),
          part_svg('lit', s=S, c=C, solids=[box(-20, -12, 12, 20, 12, 32)], ghost=True, grid=False), h1,
          dialog('Extrude', 'Sketch 2 · 1 profile', '20.00 mm'),
          pill('Part 1 · <b>Extrude</b> · drag the handle or type a depth'), *common('Extrude', 'Select'),
          '<div class="note" style="left:340px;top:250px"><b>1</b>One click on a tool opens its slide-out panel. No second click or confirm step.</div>',
          f'<div class="note" style="left:{t1[0]+18:.0f}px;top:{t1[1]-22:.0f}px"><b>2</b>The handle sits on the profile centre and points along the sketch normal.</div>',
          bg=LIT_BG)
write(HERE, 'pb-01-one-click-opens-panel', f1)

# 02: dragging the handle shows a live preview; the Depth field follows; nothing is applied yet
h2, t2 = handle(34, active=True)
f2 = page(part_svg('lit', s=S, c=C, solids=[BRACKET[0]]),
          part_svg('lit', s=S, c=C, solids=[box(-20, -12, 12, 20, 12, 46)], ghost=True, grid=False), h2,
          chip(t2[0] + 16, t2[1] - 10, '34.00 mm'),
          dialog('Extrude', 'Sketch 2 · 1 profile', '34.00 mm'),
          pill('Part 1 · <b>Extrude</b> · live preview · Enter applies'), *common('Extrude', 'Select'),
          '<div class="note" style="left:340px;top:250px"><b>3</b>Dragging the handle previews live and fills Depth. Nothing is saved until Enter or ✓ OK.</div>',
          '<div class="note" style="left:480px;top:560px"><b>4</b>Esc or ✗ Close drops the preview and closes the panel.</div>',
          bg=LIT_BG)
write(HERE, 'pb-02-drag-handle-live-preview', f2)

# 03: after the first apply: Select is active on the right rail, the same panel stays open on the new feature
h3, t3 = handle(34)
note3 = '<div class="row" style="color:var(--dim);font-size:11px">Applied · edits update Extrude 1</div>'
f3 = page(part_svg('lit', s=S, c=C, solids=[BRACKET[0], box(-20, -12, 12, 20, 12, 46)]), h3,
          dialog('Extrude 1', 'editing · Sketch 2', '34.00 mm', act=False, ok='✓ Update', note=note3),
          pill('Part 1 · <b>Select</b> · Extrude 1 applied · panel open to edit'), *common('', 'Select'),
          '<div class="note" style="left:340px;top:280px"><b>5</b>Enter or ✓ OK applies (one undo step). The panel stays open on the new feature, so more edits update it.</div>',
          '<div class="note" style="left:760px;top:120px"><b>6</b>After the first apply the tool switches to Select. The left-rail tool is no longer lit.</div>',
          bg=LIT_BG)
write(HERE, 'pb-03-applied-select-panel-open', f3)
