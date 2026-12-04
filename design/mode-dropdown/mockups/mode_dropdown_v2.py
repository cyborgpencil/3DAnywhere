# Mode drop-down on the desktop (1280 x 720): replaces the Sketch / Part toggle at the top of the left rail
# (and the three-way Sketch / Part / Mesh switch in mesh-mode-01) with one drop-down: Sketch, Part, Mesh.
# Drawn 2026-12-04 (owner lifted the design-only hold); guesses are in ../README.md and design/DESIGN.md section 15.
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

MODES = (('Sketch', 'Alt+1'), ('Part', 'Alt+2'), ('Mesh', 'Alt+3'))


def head(mode, open_=False, focus=False):
    cls = 'mdd' + (' open' if open_ else '') + (' focus' if focus else '')
    return f'<div class="mlabel">Mode</div><div class="{cls}">{mode}<i></i></div>'


def rail_h(mode, open_=False, focus=False):
    r = left_rail('part' if mode == 'Part' else 'sketch')
    start = r.index('<div class="mode">')
    end = r.index('</div></div>', start) + len('</div></div>')
    return r[:start] + head(mode, open_, focus) + r[end:]


def menu(current, hover=None):
    rows = ''
    for name, key in MODES:
        if name == 'Mesh':
            rows += (f'<div class="mi dis"><span class="ck"></span><span class="n">Mesh</span><span class="soon">Coming soon</span>'
                     f'<span class="kbd" style="opacity:.5">{key}</span></div>')
            continue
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
    note(90, 250, 2, 'Click, Enter, Space or Alt+Down opens it. Alt+1, Alt+2 and Alt+3 switch mode directly, without opening it.', 230)))

FRAMES['mode-dropdown-02-open-mesh-soon'] = pg(*part_shell(
    'Bracket · Part · <b>Select</b>', rail_h('Part', open_=True), menu('Part'),
    '<div class="tipx" style="left:214px;top:134px">Mesh mode: coming soon (needs mesh selection first)</div>',
    CURSOR.format(150, 136),
    note(220, 172, 1, 'Three items with their shortcuts. A tick marks the current mode.', 220),
    note(220, 240, 2, 'Mesh is listed but disabled with a "Coming soon" tag and a tooltip that says why, like other not-built controls. It turns on when Mesh Mode is built.', 250),
    note(220, 350, 3, 'Picking a mode closes the menu and switches exactly like the old toggle: open tools end the same way (Apply / Discard where needed).', 250)))

sketch = sk.sketch_page2('Sketch 1 · <b>Select</b>', on='').replace('</style>', CSS_DD + '</style>', 1)
start = sketch.index('<div class="mode">')
end = sketch.index('</div></div>', start) + len('</div></div>')
sketch = sketch[:start] + head('Sketch', True, True) + sketch[end:]
FRAMES['mode-dropdown-03-sketch-keyboard'] = sketch.replace('</div></body>', menu('Sketch', hover='Part') + note(
    220, 172, 1, 'Keyboard: Up / Down move the highlight and skip Mesh while it is disabled, Enter or Space picks, Esc closes and returns focus to the button. The focus ring is the 2 px turquoise ring.', 270)
    + note(220, 300, 2, 'In Sketch mode the same button reads "Sketch"; the tools below it are unchanged.', 230) + '</div></body>', 1)

if __name__ == '__main__':
    for name, html in FRAMES.items():
        write(HERE, name, html)
