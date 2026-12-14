# Sketch New sketch, Send sketch popup & Outliner Add here mockups: desktop 1280 x 720 + inner screen 752 x 835.
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
DESIGN = os.path.abspath(os.path.join(HERE, '..', '..'))
sys.path.insert(0, os.path.join(DESIGN, 'mockup-kit'))
sys.path.insert(0, os.path.join(DESIGN, 'sketch-part-batch2', 'mockups'))

from desktop_kit import *  # noqa: F401,F403
from sketch_tools_kit import EXTRA_CSS  # noqa: E402
from spb2_kit import INNER_CSS, inner_pg  # noqa: E402

CSS_SMO = EXTRA_CSS + '''
.smo-flyout{position:absolute;left:76px;top:248px;width:236px;background:#262a2ef5;border:1px solid var(--line);border-radius:14px;padding:6px;box-shadow:0 12px 32px #000b;z-index:24;display:flex;flex-direction:column;gap:2px}
.smo-fitem{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 10px;border-radius:9px;color:var(--txt);font-size:12px;font-weight:500}
.smo-fitem--hi{background:#2ec4c622;color:#7ef2f3;border:1px solid #2ec4c666}
.smo-fitem--sep{border-top:1px solid #353b42;margin-top:3px;padding-top:9px}
.smo-fshort{font-size:10.5px;color:var(--dim)}
.smo-modal{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:316px;background:#25292ef7;border:1px solid #3c434c;border-radius:14px;padding:12px;box-shadow:0 16px 40px #000c;z-index:26;display:flex;flex-direction:column;gap:8px}
.smo-mhead{display:flex;justify-content:space-between;align-items:center;font-size:13px;font-weight:700;color:#fff}
.smo-sub{font-size:11px;color:var(--dim);margin:0}
.smo-list{display:flex;flex-direction:column;gap:4px;max-height:220px;overflow:hidden}
.smo-target{display:flex;align-items:center;justify-content:space-between;min-height:36px;padding:6px 10px;border-radius:9px;border:1px solid #383f47;background:#1a1e22;color:var(--txt);font-size:12px}
.smo-target--primary{border-color:#2ec4c6;background:#163033;color:#7ef2f3;font-weight:600}
.smo-badge{font-size:10px;color:var(--dim);background:#121519;padding:2px 6px;border-radius:6px;border:1px solid #2f353d}
.smo-outliner{position:absolute;left:82px;top:64px;width:274px;background:#25292ef5;border:1px solid var(--line);border-radius:14px;padding:10px;box-shadow:0 12px 32px #000b;z-index:22;display:flex;flex-direction:column;gap:6px;font-size:12px;color:var(--txt)}
.smo-ohead{display:flex;justify-content:space-between;align-items:center;font-size:13px;font-weight:700;color:#fff}
.smo-orow{display:flex;align-items:center;justify-content:space-between;min-height:34px;padding:4px 8px;border-radius:8px;border:1px solid transparent}
.smo-orow--sel{background:#2ec4c622;border-color:#2ec4c688;color:#fff}
.smo-orow--held{background:#343b44;border-color:#687482;color:#fff}
.smo-rmenu{position:absolute;left:364px;top:156px;width:186px;background:#262b31f7;border:1px solid #444c56;border-radius:12px;padding:5px;box-shadow:0 14px 32px #000c;z-index:28;display:flex;flex-direction:column;gap:2px}
.smo-ritem{display:flex;align-items:center;min-height:32px;padding:0 10px;border-radius:8px;font-size:12px;color:var(--txt)}
.smo-ritem--accent{background:#2ec4c626;border:1px solid #2ec4c677;color:#7ef2f3;font-weight:700}
.crease{position:absolute;left:376px;top:0;bottom:0;width:0;border-left:1.5px dashed #ffd166aa;z-index:15}
.crease-tag{position:absolute;left:294px;bottom:62px;font-size:10px;color:#ffd166;background:#1b1e21cc;padding:2px 6px;border-radius:6px;border:1px solid #ffd16655;z-index:16}
'''


def pg(*parts, bg=LIT_BG):
    return page(*parts, bg=bg).replace('</style>', CSS_SMO + '</style>', 1)


def scene_svg(w, h, offset_x=90):
    cx = w // 2 + offset_x
    cy = h // 2 + 10
    body = (
        '<rect x="-78" y="-36" width="124" height="72" rx="4" fill="#6b747e" stroke="#a6b1bc" stroke-width="1.3"/>'
        '<circle cx="96" cy="-12" r="24" fill="#2ec4c630" stroke="#2ec4c6" stroke-width="2.2"/>'
        '<line x1="68" y1="24" x2="132" y2="24" stroke="#6ee7e9" stroke-width="2"/>'
    )
    return (
        f'<svg style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2" viewBox="0 0 {w} {h}">'
        f'<g transform="translate({cx},{cy})">{body}</g>'
        '</svg>'
    )


def frame_part_flyout():
    flyout = (
        '<div class="smo-flyout">'
        '<div class="smo-fitem smo-fitem--hi"><span>+ New sketch</span><span class="smo-fshort">Plane / face</span></div>'
        '<div class="smo-fitem"><span>Line</span><span class="smo-fshort">L</span></div>'
        '<div class="smo-fitem"><span>Rectangle</span><span class="smo-fshort">R</span></div>'
        '<div class="smo-fitem"><span>Circle</span><span class="smo-fshort">C</span></div>'
        '<div class="smo-fitem"><span>Arc</span><span class="smo-fshort">A</span></div>'
        '<div class="smo-fitem"><span>Node</span><span class="smo-fshort">N</span></div>'
        '<div class="smo-fitem"><span>Spline</span><span class="smo-fshort">S</span></div>'
        '<div class="smo-fitem"><span>3D Sketch</span><span class="smo-fshort">3D</span></div>'
        '<div class="smo-fitem smo-fitem--sep smo-fitem--hi"><span>Send sketch…</span><span class="smo-fshort">Move parts</span></div>'
        '</div>'
    )
    return pg(
        scene_svg(1280, 720, 80),
        left_rail_live('part', on='Sketch'),
        right_rail_live(),
        flyout,
        cube_block(OBLIQUE, 'Ortho'),
        TRIAD,
        tabs(),
        pill('<b>Part</b> · Sketch menu with New sketch &amp; Send sketch…'),
    )


def frame_send_popup():
    modal = (
        '<div class="smo-modal">'
        '<div class="smo-mhead"><span>Send sketch entities</span><span class="smo-badge">2 selected</span></div>'
        '<p class="smo-sub">Move selected geometry to a new sketch or any Outliner item.</p>'
        '<div class="smo-list">'
        '<div class="smo-target smo-target--primary"><span>+ New sketch (same plane)</span><span class="smo-badge">Move</span></div>'
        '<div class="smo-target"><span>Sketch 2</span><span class="smo-badge">Sketch · Top</span></div>'
        '<div class="smo-target"><span>Mount Hardware</span><span class="smo-badge">Folder · New sketch</span></div>'
        '<div class="smo-target"><span>YZ Plane</span><span class="smo-badge">Plane · Project</span></div>'
        '<div class="smo-target"><span>Part 1</span><span class="smo-badge">Component</span></div>'
        '</div>'
        '</div>'
    )
    return pg(
        scene_svg(1280, 720, 0),
        left_rail_live('sketch', on='Line'),
        right_rail_live(),
        modal,
        cube_block(OBLIQUE, 'Ortho'),
        TRIAD,
        tabs(),
        pill('<b>Sketch</b> · Send sketch target picker'),
    )


def frame_outliner_add_here():
    panel = (
        '<div class="smo-outliner">'
        '<div class="smo-ohead"><span>Outliner</span><span class="smo-badge">All</span></div>'
        '<div class="smo-orow"><span>▾ Part 1</span><span class="smo-badge">Component</span></div>'
        '<div class="smo-orow smo-orow--held"><span>&nbsp;&nbsp;▸ Bracket Group</span><span class="smo-badge">Hold / menu</span></div>'
        '<div class="smo-orow"><span>&nbsp;&nbsp;Sketch 1</span><span class="smo-badge">2D</span></div>'
        '<div class="smo-orow smo-orow--sel"><span>&nbsp;&nbsp;● Disc Body</span><span class="smo-badge">Selected</span></div>'
        '</div>'
    )
    rmenu = (
        '<div class="smo-rmenu">'
        '<div class="smo-ritem">Hide</div>'
        '<div class="smo-ritem smo-ritem--accent">Add here</div>'
        '<div class="smo-ritem">Rename…</div>'
        '<div class="smo-ritem">Delete</div>'
        '</div>'
    )
    return pg(
        scene_svg(1280, 720, 120),
        left_rail_live('part', on='Features'),
        right_rail_live(),
        panel,
        rmenu,
        cube_block(OBLIQUE, 'Ortho'),
        TRIAD,
        tabs(),
        pill('<b>Outliner</b> · Hold row keeps selection &amp; shows Add here'),
    )


def frame_inner():
    rail_l = (
        '<div class="rail l">'
        '<div class="mdd">Part ▾</div>'
        '<div class="btn">Extrude</div>'
        '<div class="btn">Revolve</div>'
        '<div class="btn">Sketch</div>'
        '<div class="btn on">Features</div>'
        '</div>'
    )
    rail_r = (
        '<div class="rail r">'
        '<div class="btn on">Select</div>'
        '<div class="btn">Move</div>'
        '<div class="btn">Undo</div>'
        '<div class="btn">Settings</div>'
        '</div>'
    )
    outliner = (
        '<div class="card" style="left:86px;top:66px;width:278px">'
        '<div class="smo-ohead"><span>Outliner</span><span class="smo-badge">Selected: Disc</span></div>'
        '<div class="tbtn" style="background:#343b44;border-color:#687482"><span>▸ Bracket Group</span><span class="smo-badge">Held</span></div>'
        '<div class="tbtn pri"><span>● Disc Body</span><span class="smo-badge">Selected</span></div>'
        '</div>'
    )
    rmenu = (
        '<div class="card" style="left:388px;top:116px;width:262px">'
        '<div class="mi">Hide</div>'
        '<div class="mi hov" style="border:1px solid #2ec4c688;background:#163033;font-weight:700">Add here</div>'
        '<div class="mi">Send sketch…</div>'
        '<div class="mi">Rename…</div>'
        '</div>'
    )
    tabs_bar = (
        '<div class="tabs"><div class="tab sel">Part 1</div><div class="tab">+ Sketch</div></div>'
    )
    pill_el = (
        '<div class="pill" style="left:392px;transform:none;top:14px">'
        '<b>Inner</b> · Hold row Add here (44 px, crease-safe)</div>'
    )
    inner_body = inner_pg(''.join((
        scene_svg(752, 835, 110),
        rail_l,
        rail_r,
        tabs_bar,
        pill_el,
        '<div class="crease-tag">fold 376 px</div>',
        outliner,
        rmenu,
    )))
    return inner_body.replace(
        '</style>',
        '.smo-ohead{display:flex;justify-content:space-between;align-items:center;font-size:13px;font-weight:700;color:#fff}'
        '.smo-badge{font-size:10px;color:var(--dim);background:#121519;padding:2px 6px;border-radius:6px;border:1px solid #2f353d}'
        '.crease-tag{position:absolute;left:294px;bottom:64px;font-size:10px;color:#ffd166;background:#1b1e21cc;padding:2px 6px;border-radius:6px;border:1px solid #ffd16655}'
        '</style>',
        1,
    )


FRAMES = {
    'sketch-menu-01-part-flyout': frame_part_flyout,
    'sketch-menu-02-send-popup': frame_send_popup,
    'sketch-menu-03-outliner-add-here': frame_outliner_add_here,
    'sketch-menu-04-inner': frame_inner,
}

if __name__ == '__main__':
    for name, fn in FRAMES.items():
        write(HERE, name, fn())
        print('WROTE', name)
