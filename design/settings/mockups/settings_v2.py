# Settings on the desktop (1280 x 720):
# Settings menu as built + planned Storage & diagnostics, Storage/last-export/log panel, and About + PWA Update available prompt.
# Design only (DF3). Reuses design/mockup-kit (desktop_kit.py + sketch_tools_kit.py).
# Usage: python settings_v2.py, then python ../../mockup-kit/render_v2.py --size 1280x720 --scale 1 set-0*.html
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'mockup-kit'))
from desktop_kit import *  # noqa: F401,F403
from sketch_tools_kit import EXTRA_CSS, note  # noqa: E402

TQ = '#2ec4c6'
OR = '#ff8a3d'
OFF_PART = ('Shell', 'Pattern')

CSS_SET = EXTRA_CSS + '''
.mlabel{font-size:9.5px;letter-spacing:.6px;text-transform:uppercase;color:var(--dim);font-weight:700;margin:2px 0 2px 4px;align-self:flex-start}
.mdd{width:62px;height:30px;border-radius:9px;background:var(--bg);border:1px solid var(--line);display:flex;align-items:center;justify-content:space-between;padding:0 6px 0 8px;box-sizing:border-box;font-size:11.5px;font-weight:700;color:var(--txt);margin-bottom:4px}
.mdd i{border:4px solid transparent;border-top-color:var(--dim);margin-top:4px}
.smenu{position:absolute;right:84px;bottom:54px;width:278px;background:#262a2ef2;backdrop-filter:blur(8px);border:1px solid var(--line);border-radius:14px;padding:6px;box-shadow:0 8px 24px #000a;color:var(--txt);font-size:11.5px;z-index:20}
.smenu .hd-row{display:flex;align-items:center;justify-content:space-between;padding:2px 8px 2px}
.smenu .hd{font-size:10px;font-weight:700;letter-spacing:.06em;color:var(--dim);padding:4px 8px 2px}
.smenu .xbtn{width:20px;height:20px;border-radius:6px;border:1px solid var(--line);background:var(--bg);color:var(--dim);display:inline-flex;align-items:center;justify-content:center;font-size:12px;line-height:1}
.smenu .mi{display:flex;align-items:center;justify-content:space-between;padding:2.5px 8px;border-radius:6px;line-height:1.25}
.smenu .mi.hov{background:var(--panel2);box-shadow:inset 3px 0 0 var(--tq)}
.smenu .tag{font-size:10px;color:var(--dim);border:1px solid var(--line);border-radius:5px;padding:0 5px;background:var(--bg)}
.smenu hr{border:none;border-top:1px solid var(--line);margin:3px 2px}
.appbox{margin:3px 6px 4px;padding:5px 8px;border-radius:9px;background:#1b1e2199;border:1px solid var(--line)}
.appbox .top{display:flex;justify-content:space-between;align-items:center;font-size:11.5px;margin-bottom:5px}
.appbox .rst{font-size:10.5px;color:var(--tq)}
.sbar{height:6px;border-radius:3px;background:#141619;border:1px solid var(--line);position:relative;margin-top:5px}
.sbar .fill{position:absolute;left:0;top:0;bottom:0;border-radius:3px;background:var(--tq)}
.sbar .knob{position:absolute;top:-5px;width:13px;height:13px;border-radius:7px;background:var(--tq);border:2px solid #0d1f20;transform:translateX(-6px)}
.kvbox{background:#141619;border:1px solid var(--line);border-radius:10px;padding:9px 11px;margin-top:8px;font-size:12px}
.kvrow{display:flex;justify-content:space-between;align-items:center;padding:3px 0}
.kvrow span:first-child{color:var(--dim)}
.kvrow b{color:var(--txt);font-weight:600}
.abtn{padding:6px 12px;border-radius:8px;font-size:12px;font-weight:600;border:1px solid var(--line);background:var(--panel2);color:var(--txt);white-space:nowrap}
.abtn.pri{background:var(--tq);border-color:var(--tq);color:#0d1f20}
.actrow{display:flex;gap:8px;justify-content:flex-end;margin-top:12px;flex-wrap:wrap}
.upcard{position:absolute;left:50%;bottom:54px;transform:translateX(-50%);width:510px;background:#1a2b2ceb;backdrop-filter:blur(8px);border:1px solid var(--tq);border-radius:12px;padding:10px 14px;box-shadow:0 8px 24px #000a;display:flex;align-items:center;justify-content:space-between;gap:12px;color:var(--txt);font-size:12px}
'''


def pg(*parts, bg=LIT_BG):
    return page(*parts, bg=bg).replace('</style>', CSS_SET + '</style>', 1)


def snote(x, y, n, text, w=None):
    return note(x, y, n, text.replace('<b>', '<strong style="font-weight:700">').replace('</b>', '</strong>'), w)


def common(on_right='Select', show_str=True):
    sl = right_slider('SNAP', 42, 'var(--or)') if show_str else ''
    return (
        left_rail_live('part', on=''),
        right_rail_live('part', on=on_right),
        sl,
        cube_block(OBLIQUE, 'Persp'),
        TRIAD,
        tabs(),
    )


# ======================================================================================================================
# set-01: Settings menu (opened from bottom of right rail; STR hidden)
# ======================================================================================================================
mi = lambda lbl, tag='', cls='': f'<div class="mi{" " + cls if cls else ""}"><span>{lbl}</span>{f"<span class={chr(34)}tag{chr(34)}>{tag}</span>" if tag else ""}</div>'
menu1 = (
    '<div class="smenu">'
    '<div class="hd-row"><span style="font-size:10px;font-weight:700;letter-spacing:.06em;color:var(--dim)">SETTINGS</span><span class="xbtn">&times;</span></div>'
    '<div class="hd">PROJECT</div>'
    + mi('Projects…')
    + mi('New project')
    + mi('Open / Import…', 'Ctrl+O')
    + mi('Rename…') + mi('Duplicate') + mi('Delete…')
    + mi('Export .3da', 'Ctrl+S') + mi('Share .3da')
    + mi('Export STL') + mi('Export 3MF') + mi('Export STEP')
    + mi('Import SVG…', 'Ctrl+I') + mi('Export sketch as SVG…', 'Ctrl+Shift+E')
    + '<hr>'
    + mi('Units: mm', 'toggle')
    + '<div class="hd">APP</div>'
    + mi('Show grid', 'ON')
    + '<div class="appbox">'
      '<div class="top"><span>Appearance</span><span class="rst">Reset to default</span></div>'
      '<div style="display:flex;justify-content:space-between;font-size:10.5px;color:var(--dim)"><span>Menu transparency</span><span style="color:var(--txt)">20%</span></div>'
      '<div class="sbar"><div class="fill" style="width:50%"></div><div class="knob" style="left:50%"></div></div>'
      '</div>'
    + mi('Navigation…', 'Blender')
    + mi('Storage &amp; diagnostics…', '14.2 MB', 'hov')
    + mi('Command search', 'Ctrl+K')
    + mi('Diagnostics…')
    + mi('Keyboard shortcuts', '?')
    + mi('About', 'v0.1.0')
    + '</div>'
)
f1 = pg(
    part_svg('lit', OBLIQUE, 4.0, (540, 405), solids=BRACKET),
    pill('Bracket · <b>Part</b> · Settings'),
    *common(on_right='Settings', show_str=False),
    menu1,
    snote(112, 108, 1, 'Settings sits at the foot of the right rail (STR hides while open). Project commands mirror Files; device preferences live under APP (ST3).', 290),
    snote(510, 520, 2, '<b>Menu transparency</b> (0–40%, default 20%) and <b>Units</b> (mm / in) live here; snap defaults stay in the Snap menu.', 310),
)
write(HERE, 'set-01-menu', f1)


# ======================================================================================================================
# set-02: Storage & diagnostics panel (used / available, last export, diagnostics log export)
# ======================================================================================================================
modal2 = (
    '<div class="panel" style="left:390px;top:150px;width:500px">'
    '<div class="ph">Storage &amp; diagnostics<span>Device local only</span></div>'
    '<div class="kvbox">'
    '<div class="kvrow"><span>Browser storage</span><b>14.2 MB used · 241.8 MB free</b></div>'
    '<div class="sbar" style="margin:6px 0 8px"><div class="fill" style="width:12%"></div></div>'
    '<div class="kvrow"><span>Stored data</span><b>3 projects · 14 snapshots</b></div>'
    '<div class="kvrow"><span>Last .3da export (Bracket)</span><b>Today, 02:28 (18 min ago)</b></div>'
    '</div>'
    '<div class="kvbox">'
    '<div class="kvrow"><span>Diagnostics log (OPFS)</span><b>18 / 200 entries · 64 KiB cap</b></div>'
    '<div style="font-size:11px;color:var(--dim);margin-top:4px">No telemetry. Logs are scrubbed of file names and local paths.</div>'
    '</div>'
    '<div class="actrow">'
    '<span class="abtn">Close</span>'
    '<span class="abtn">Manage snapshots…</span>'
    '<span class="abtn">Export log (.json)</span>'
    '<span class="abtn pri">Open Diagnostics…</span>'
    '</div></div>'
)
f2 = pg(
    part_svg('lit', OBLIQUE, 4.0, (660, 410), solids=BRACKET),
    '<div style="position:absolute;inset:0;background:#0007"></div>',
    modal2,
    pill('Bracket · <b>Storage &amp; diagnostics</b>'),
    *common(),
    snote(102, 180, 1, 'Reads browser quota via navigator.storage.estimate() and shows the last .3da export timestamp for the open project (ST1).', 270),
    snote(915, 180, 2, '<b>Export log (.json)</b> downloads the scrubbed OPFS ring buffer directly; <b>Open Diagnostics…</b> shows the canvas-only screenshot (ST2).', 265),
)
write(HERE, 'set-02-storage-and-diagnostics', f2)


# ======================================================================================================================
# set-03: About dialog (version + licence summary) & PWA Update available prompt (saves first, never reloads mid-edit)
# ======================================================================================================================
modal3 = (
    '<div class="panel" style="left:415px;top:175px;width:450px">'
    '<div class="ph">About 3DAnywhere<span>v0.1.0 (SemVer)</span></div>'
    '<div style="color:var(--dim);font-size:12px;line-height:1.55;margin-top:4px">'
    'This app is <b style="color:var(--txt)">MIT</b>. OpenCascade (<code style="color:var(--txt)">replicad-opencascadejs@1.2.1</code>) '
    'and planegcs (<code style="color:var(--txt)">@salusoft89/planegcs@1.3.0</code>) are <b style="color:var(--txt)">LGPL-2.1</b> '
    'and load as separate WASM modules that can be replaced. Licence texts are in <code style="color:var(--txt)">licenses/</code> '
    '(<code style="color:var(--txt)">NOTICE.md</code>, <code style="color:var(--txt)">LGPL-2.1.txt</code>).'
    '</div>'
    '<div class="actrow"><span class="abtn pri">Close</span></div>'
    '</div>'
)
update_prompt = (
    '<div class="upcard">'
    '<div><b style="color:#2ec4c6">Update available</b> · A new version of 3DAnywhere is ready. Updating saves your project first, then reloads.</div>'
    '<div style="display:flex;gap:8px;flex:none"><span class="abtn">Later</span><span class="abtn pri">Save &amp; update</span></div>'
    '</div>'
)
f3 = pg(
    part_svg('lit', OBLIQUE, 4.0, (660, 410), solids=BRACKET),
    '<div style="position:absolute;inset:0;background:#0007"></div>',
    modal3,
    update_prompt,
    pill('Bracket · <b>About 3DAnywhere</b> · v0.1.0'),
    *common(),
    snote(102, 200, 1, 'SemVer version and third-party licence pointers match AboutDialog.tsx (licenses/NOTICE.md &amp; LGPL-2.1.txt).', 280),
    snote(895, 200, 2, 'PWA uses registerType: &quot;prompt&quot;: never reloads mid-edit; <b>Save &amp; update</b> flushes autosave/snapshot before reloading (ST4).', 280),
)
write(HERE, 'set-03-about-and-update', f3)
