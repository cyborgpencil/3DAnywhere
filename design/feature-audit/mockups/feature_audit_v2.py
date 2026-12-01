# DE-21 turned-off features now on (desktop 1280 x 720). Drawn from the controls the app shows as "coming later"
# (Construct, Spline, Move, Rotate, Scale, Measure, Command search, Use selected face, Add plane); re-check against the
# DE-21 feature audit when it lands. Usage: python feature_audit_v2.py, then render with --size 1280x720 --scale 1.
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'mockup-kit'))
from desktop_kit import *  # noqa: F401,F403

GRID = (f'<svg style="position:absolute;inset:0" width="{W}" height="{H}"><defs><pattern id="g" width="20" height="20" patternUnits="userSpaceOnUse">'
        '<path d="M20 0H0V20" fill="none" stroke="#2c3136"/></pattern><pattern id="G" width="100" height="100" patternUnits="userSpaceOnUse">'
        f'<path d="M100 0H0V100" fill="none" stroke="#353b41"/></pattern></defs><rect width="{W}" height="{H}" fill="url(#g)"/>'
        f'<rect width="{W}" height="{H}" fill="url(#G)"/><path d="M0 460H{W}" stroke="#e5534b55" stroke-width="1.5"/>'
        f'<path d="M440 0V{H}" stroke="#57ab5a55" stroke-width="1.5"/></svg>')
geo = ('<svg style="position:absolute;inset:0" width="1280" height="720">'
       '<rect x="440" y="300" width="300" height="160" fill="none" stroke="#e9ecef" stroke-width="2"/>'
       '<path d="M440 460L740 300" stroke="#8b939b" stroke-width="1.6" stroke-dasharray="7 5"/>'
       '<g fill="#1b1e21" stroke="#e9ecef" stroke-width="2"><circle cx="440" cy="300" r="4"/><circle cx="740" cy="300" r="4"/><circle cx="740" cy="460" r="4"/></g>'
       '<path d="M440 460L740 300" stroke="#ffd166" stroke-width="0"/>'
       '<g stroke="#2ec4c6" stroke-width="2"><path d="M440 460L620 300"/></g>'
       '<g fill="#2ec4c6"><circle cx="440" cy="460" r="6"/><circle cx="620" cy="300" r="6"/></g>'
       '<path d="M440 470H620M620 466v8M440 466v8" stroke="#ff8a3d" stroke-width="1.2"/><path d="M630 300V460M626 300h8M626 460h8" stroke="#ff8a3d" stroke-width="1.2"/>'
       '</svg>')
f1 = page(GRID, geo, chip(540, 360, '<b style="color:var(--tq)">60.21 mm</b> · ΔX 45.00 · ΔY 40.00'),
          pill('Bracket · Sketch 1 · <b>Measure</b> · click two points · Esc ends'),
          left_rail('sketch'), right_rail('sketch', on='Measure'), SLIDERS, cube_block(TOP, 'Ortho'), tabs(active='Sketch 1', extra=('Sketch 1',)),
          '<div class="note" style="left:84px;top:62px;margin-left:0;max-width:300px"><b>1</b>Now on (were "coming later"): Construct, Spline, Move, Rotate, Scale, Measure, Command search, Use selected face, Add plane. Revolve, Fillet, Chamfer, Hole, Shell, Boolean and Pattern stay greyed until the kernel work lands (guess).</div>',
          '<div class="note" style="left:770px;top:150px"><b>2</b>Measure: click two points or nodes; the distance and ΔX / ΔY show by the cursor. Nothing is added to the sketch.</div>',
          '<div class="note" style="left:770px;top:480px"><b>3</b>Construct: select a line and click Construct (or press K, guess): it turns dashed and is ignored by profiles.</div>')
write(HERE, 'feature-audit-01-measure-construct', f1)
pal = ('<div class="panel" style="left:400px;top:70px;width:480px;padding:10px">'
       '<div class="field act" style="text-align:left;font-size:14px;padding:9px 12px">ex<span style="color:var(--tq)">|</span></div>'
       '<div class="cmenu" style="position:static;width:auto;box-shadow:none;border:none;padding:6px 0 0">'
       '<div class="hov">Extrude<span class="kbd">E</span></div><div>Export STL</div><div>Export STEP</div><div>Export sketch as SVG…<span>Ctrl+Shift+E</span></div>'
       '<div>Export .3da<span>Ctrl+S</span></div><hr><div style="color:var(--dim);font-size:11px">↑ ↓ to choose · Enter runs · Esc closes</div></div></div>')
f2 = page(part_svg('lit'), pal, pill('Bracket · Part 1 · <b>Command search</b>'),
          left_rail('part', off=('Revolve', 'Fillet', 'Chamfer', 'Hole', 'Shell', 'Boolean', 'Pattern')), right_rail('part'), SLIDERS,
          cube_block(OBLIQUE, 'Persp'), TRIAD, tabs(),
          '<div class="note" style="left:900px;top:90px"><b>4</b>Command search: Ctrl+K or / opens it (and Settings → Command search). Every command with its shortcut; type to filter.</div>',
          bg=LIT_BG)
write(HERE, 'feature-audit-02-command-search', f2)
