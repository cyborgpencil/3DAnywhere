# Mode drop-down on the desktop (1280 x 720): data-driven from MODE_REGISTRY; only built modes appear live (no Coming soon).
# Updated 2026-12-07 for Chunk 0 shared mode framework; guesses in ../README.md and design/DESIGN.md section 15.
# Usage: python mode_dropdown_v2.py, then python ../../mockup-kit/render_v2.py --size 1280x720 --scale 1 mode-dropdown-0*.html
import os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'mockup-kit'))
from desktop_kit import left_rail, right_rail, SLIDERS, tabs, pill, page, part_svg, LIT_BG, CURSOR, write  # noqa: E402
from view_cube_kit import OBLIQUE, TOP, cube_block  # noqa: E402
import sketch_tools_kit as sk  # noqa: E402
from sketch_tools_kit import note, EXTRA_CSS  # noqa: E402

CSS_DD = EXTRA_CSS + '''
.mlabel{font-size:9.5px;letter-spacing:.6px;text-transform:uppercase;color:var(--dim);font-weight:700;margin:2px 0 2px 4px;align-self:flex-start}
.mdd{width:62px;height:30px;border-radius:9px;background:var(--bg);border:1px solid var(--line);display:flex;align-items:center;justify-content:space-between;padding:0 6px 0 8px;box-sizing:border-box;font-size:11.5px;font-weight:700;color:var(--txt);margin-bottom:4px}
.mdd i{border:4px solid transparent;border-top-color:var(--dim);margin-top:4px}
.mdd.open{border-color:var(--tq)}
.mdd.focus{box-shadow:0 0 0 2px var(--tq)}
.mmenu{position:absolute;left:8px;top:60px;width:214px;background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:6px;box-shadow:0 8px 24px #0009;z-index:5}
.mi{display:flex;align-items:center;gap:8px;padding:7px 8px;border-radius:8px;font-size:12.5px;color:var(--txt)}
.mi .ck{width:14px;color:var(--tq);font-weight:700}
.mi span.n{flex:1}
.mi.on{background:var(--panel2);box-shadow:inset 3px 0 0 var(--tq)}
.mi.hov{background:var(--panel2)}
.mi.dis{color:#6b737a}
.mi .soon{white-space:nowrap;font-size:10px;border:1px solid var(--line);border-radius:6px;padding:1px 5px;color:var(--dim)}
.tipx{position:absolute;background:#0d0f11;color:var(--txt);border:1px solid var(--line);border-radius:8px;padding:5px 8px;font-size:11px;white-space:nowrap}
'''

MODES_LIVE = (('Sketch', 'Alt+1'), ('Part', 'Alt+2'))
MODES_ALL = (
    ('Sketch', 'Alt+1'),
    ('Part', 'Alt+2'),
    ('Mesh', 'Alt+3'),
    ('SVG', 'Alt+4'),
    ('Scan', 'Alt+5'),
    ('CAM', 'Alt+6'),
    ('Motion', 'Alt+7'),
)


def head(mode, open_=False, focus=False):
    cls = 'mdd' + (' open' if open_ else '') + (' focus' if focus else '')
    return f'<div class="mlabel">Mode</div><div class="{cls}">{mode}<i></i></div>'


def rail_h(mode, open_=False, focus=False):
    r = left_rail('part' if mode == 'Part' else 'sketch')
    start = r.index('<div class="mode">')
    end = r.index('</div></div>', start) + len('</div></div>')
    return r[:start] + head(mode, open_, focus) + r[end:]


def menu(current, hover=None, modes=MODES_LIVE):
    rows = ''
    for name, key in modes:
        cls = 'mi' + (' on' if name == current else '') + (' hov' if name == hover and name != current else '')
        ck = '✓' if name == current else ''
        rows += f'<div class="{cls}"><span class="ck">{ck}</span><span class="n">{name}</span><span class="kbd">{key}</span></div>'
    return f'<div class="mmenu">{rows}</div>'


def pg(*parts, bg=LIT_BG):
    return page(*parts, bg=bg).replace('</style>', CSS_DD + '</style>', 1)


def part_shell(text, left, *extra):
    return (part_svg('lit'), pill(text), left, right_rail('part'), SLIDERS, cube_block(OBLIQUE, 'Persp'), tabs(active='Part 1'), *extra)


FRAMES = {}

FRAMES['mode-dropdown-01-closed-part'] = pg(*part_shell(
    'Bracket · Part · <b>Select</b>', rail_h('Part'),
    note(90, 70, 1, 'A small "Mode" label sits above one drop-down button that shows the current mode. It takes the slot of the old Sketch / Part toggle, so the rail is about 20 px shorter.', 260),
    note(90, 250, 2, 'Click, Enter, Space or Alt+Down opens it. Alt+1 and Alt+2 (and Alt+3..Alt+7 as new modes ship) switch mode directly, without opening it.', 250)))

FRAMES['mode-dropdown-02-open-built-modes'] = pg(*part_shell(
    'Bracket · Part · <b>Select</b>', rail_h('Part', open_=True), menu('Part'),
    CURSOR.format(142, 74),
    note(220, 128, 1, 'Built modes only from MODE_REGISTRY: Sketch (Alt+1) and Part (Alt+2), with a tick on the current mode.', 250),
    note(220, 214, 2, 'No "Coming soon" mode entries live: Mesh, SVG, Scan, CAM and Motion appear once their lazy mode module is enabled.', 255),
    note(220, 316, 3, 'Picking a mode loads its lazy module if needed, saves per-mode state cleanly, and switches rails/panels.', 250)))

sketch = sk.sketch_page2('Sketch 1 · <b>Select</b>', on='').replace('</style>', CSS_DD + '</style>', 1)
sketch = sketch.replace('<div class="mlabel">Mode</div><div class="mdd">Sketch<i></i></div>', head('Sketch', True, True), 1)
FRAMES['mode-dropdown-03-sketch-keyboard'] = sketch.replace('</div></body>', menu('Sketch', hover='Part') + note(
    220, 148, 1, 'Keyboard: Up / Down cycle enabled modes from the registry, Enter or Space picks, Esc closes and returns focus to the button. Focus ring is 2 px turquoise.', 270)
    + note(220, 272, 2, 'In Sketch mode the button reads "Sketch"; the rail tools below come from sketchMode.ts.', 230) + '</div></body>', 1)

FRAMES['mode-dropdown-04-all-modes'] = pg(*part_shell(
    'Bracket · Part · <b>Select</b>', rail_h('Part', open_=True), menu('Part', hover='Mesh', modes=MODES_ALL),
    note(236, 100, 1, 'Target state once every thin-slice mode registers itself into MODE_REGISTRY: Sketch (Alt+1) through Motion (Alt+7).', 270),
    note(236, 210, 2, 'Each entry points to a lazy Vite chunk (sketchMode, partMode, meshMode, svgMode, scanMode, camMode, motionMode).', 270)))

if __name__ == '__main__':
    for name, html in FRAMES.items():
        write(HERE, name, html)
