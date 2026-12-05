# Panel behaviour v2 on the desktop (1280 x 720), owner decision 2026-12-05 (replaces the 2026-12-04 stay-open rule):
# one click opens the tool's slide-out panel; every field change or handle drag updates a live translucent preview of the
# tool body (turquoise for Add / New, red for Cut) while the original stays in its normal look; Enter / OK applies one undo
# step, closes the panel and Select is active; Esc / Cancel discards; double-click the feature to edit it again.
# Usage: python panel_behaviour_v2.py, then python ../../mockup-kit/render_v2.py --size 1280x720 --scale 1 pb-0*.html
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'mockup-kit'))
from desktop_kit import *  # noqa: F401,F403
from desktop_kit import _rot  # noqa: E402

S, C = 4.2, (700, 400)
OFF = ('Shell', 'Pattern')
seg = lambda *a, sel=0: '<div class="seg">' + ''.join(f'<div{" class=sel" if i == sel else ""}>{t}</div>' for i, t in enumerate(a)) + '</div>'
P = lambda p: proj(p, s=S, c=C)
TQ, RED = '#2ec4c6', '#e5534b'


def tint(solids, col, op):
    """Translucent unlit tool-body preview: constant fill, bright edges, back faces fainter."""
    faces = []
    for b in solids:
        for ps, n in b:
            q = [P(p) for p in ps]
            faces.append((sum(t[2] for t in q) / len(q), q, _rot(n, OBLIQUE)[1] >= -0.02))
    faces.sort(key=lambda f: -f[0])
    out = ''.join(f'<polygon points="{" ".join(f"{x:.1f},{y:.1f}" for x, y, _ in q)}" fill="{col}" fill-opacity="{op * (.45 if back else 1):.2f}" '
                  f'stroke="{col}" stroke-opacity="{.35 if back else .9}" stroke-width="1.4" stroke-linejoin="round"/>' for _, q, back in faces)
    return f'<svg style="position:absolute;left:0;top:0" width="{W}" height="{H}">{out}</svg>'


def handle(depth, active=False):
    base, tip = P((0, 0, 12)), P((0, 0, 12 + depth))
    col = '#ffd166' if active else TQ
    r = 9 if active else 7
    return (f'<svg style="position:absolute;left:0;top:0" width="{W}" height="{H}">'
            f'<line x1="{base[0]:.1f}" y1="{base[1]:.1f}" x2="{tip[0]:.1f}" y2="{tip[1]:.1f}" stroke="{col}" stroke-width="2.5" stroke-dasharray="{"" if active else "5 3"}"/>'
            f'<circle cx="{tip[0]:.1f}" cy="{tip[1]:.1f}" r="{r}" fill="{col}" stroke="#0d1f20" stroke-width="2"/>'
            f'<path d="M{tip[0]-4:.1f} {tip[1]+1:.1f}l4 -5 4 5" fill="none" stroke="#0d1f20" stroke-width="2"/></svg>'), tip


def dialog(depth, result=0, act=True):
    return (f'<div class="dialog" style="top:62px"><div class="ph">Extrude <span>Sketch 2 · 1 profile</span></div>'
            f'<div class="row">Depth<div class="field{" act" if act else ""}">{depth}</div></div>'
            f'<div class="row">Direction<div class="dirc">{seg("One side", "Both")}<div class="flip">⇅</div></div></div>'
            f'<div class="row">Result{seg("Add", "Cut", "New", sel=result)}</div>'
            f'<div class="dbtns"><div class="no">✗ Cancel</div><div class="ok">✓ OK</div></div></div>')


def note(x, y, n, text, w=260):
    return f'<div class="note" style="left:{x}px;top:{y}px;max-width:{w}px"><b>{n}</b>{text}</div>'


def timeline(selected=False):
    row = (f'<div style="display:flex;align-items:center;gap:6px;padding:5px 8px;border-radius:8px;font-size:12px;'
           f'{"background:#2ec4c622;outline:1.5px solid var(--tq);color:var(--tq)" if selected else "color:var(--txt)"}">▣ Extrude 1</div>')
    return ('<div class="panel" style="left:84px;top:62px;width:210px;padding:8px"><div class="ph">Features <span>Part 1</span></div>'
            '<div style="padding:5px 8px;font-size:12px;color:var(--dim)">▤ Sketch 2</div>' + row + '</div>')


DD_CSS = ('<style>.mlabel{font-size:9.5px;letter-spacing:.6px;text-transform:uppercase;color:var(--dim);font-weight:700;margin:2px 0 2px 4px;align-self:flex-start}'
          '.mdd{width:62px;height:30px;border-radius:9px;background:var(--bg);border:1px solid var(--line);display:flex;align-items:center;justify-content:space-between;'
          'padding:0 6px 0 8px;box-sizing:border-box;font-size:11.5px;font-weight:700;color:var(--txt);margin-bottom:4px}'
          '.mdd i{border:4px solid transparent;border-top-color:var(--dim);margin-top:4px}</style>')


def rail(on_left):
    r = left_rail('part', on=on_left, off=OFF)
    a = r.index('<div class="mode">'); b = r.index('</div></div>', a) + len('</div></div>')
    return DD_CSS + r[:a] + '<div class="mlabel">Mode</div><div class="mdd">Part<i></i></div>' + r[b:]


common = lambda on_left, on_right: (rail(on_left), right_rail('part', on=on_right), SLIDERS,
                                    cube_block(OBLIQUE, 'Persp'), TRIAD, tabs())
BASE = part_svg('lit', s=S, c=C, solids=[BRACKET[0]])

# 01: one click on Extrude opens the slide-out panel; the tool body previews live as a translucent turquoise body
h1, t1 = handle(20)
f1 = page(BASE, tint([box(-20, -12, 12, 20, 12, 32)], TQ, .40), h1, dialog('20.00 mm'),
          pill('Part 1 · <b>Extrude</b> · drag the handle or type a depth'), *common('Extrude', ''),
          note(340, 250, 1, 'One click on a tool opens its slide-out panel. The result previews at once as a translucent turquoise body; the plate keeps its normal look.'),
          note(t1[0] + 18, t1[1] - 22, 2, 'The handle sits on the profile centre and points along the sketch normal.', 230), bg=LIT_BG)
write(HERE, 'pb-01-one-click-opens-panel', f1)

# 02: dragging the handle or editing a field updates the preview live; Cut previews the removed volume in red
h2, t2 = handle(34, active=True)
f2 = page(BASE, tint([box(-20, -12, 12, 20, 12, 46)], TQ, .40), h2, chip(t2[0] + 16, t2[1] - 10, '34.00 mm'), dialog('34.00 mm'),
          pill('Part 1 · <b>Extrude</b> · live preview · Enter applies and closes'), *common('Extrude', ''),
          note(340, 250, 3, 'Every change (handle drag, Depth, Direction, Result) updates the preview live. Nothing is saved until Enter or ✓ OK.'),
          note(480, 560, 4, 'With Result: Cut the volume to remove previews translucent red. Esc or ✗ Cancel discards the preview and closes the panel.', 280),
          bg=LIT_BG)
write(HERE, 'pb-02-drag-handle-live-preview', f2)

# 03: Enter / OK applies one undo step, closes the panel, Select is active; double-click the feature to edit it again
f3 = page(part_svg('lit', s=S, c=C, solids=[BRACKET[0], box(-20, -12, 12, 20, 12, 46)]), timeline(True),
          pill('Part 1 · <b>Select</b> · Extrude 1 applied'), *common('', 'Select'),
          note(340, 300, 5, 'Enter or ✓ OK applies (one undo step), turns the preview into the real solid and closes the panel. Select is the active tool.'),
          note(760, 110, 6, 'Double-click Extrude 1 in the Features list or its body in the view to open its panel again.', 240), bg=LIT_BG)
write(HERE, 'pb-03-applied-panel-closed-select', f3)
