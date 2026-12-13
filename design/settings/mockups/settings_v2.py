# Settings on the desktop (1280 x 720) and inner screen (752 x 835):
# Settings menu with Save & Save As (no Snapshots), Save As + Overwrite confirm + Files Snapshots, Storage & diagnostics, and About + Update.
# Reuses design/mockup-kit (desktop_kit.py + sketch_tools_kit.py).
# Usage:
#   python design/settings/mockups/settings_v2.py
#   python design/mockup-kit/render_v2.py --size 1280x720 --scale 1 design/settings/mockups/set-01-menu.html design/settings/mockups/set-02-storage-and-diagnostics.html design/settings/mockups/set-03-about-and-update.html design/settings/mockups/set-05-save-as-desktop.html
#   python design/mockup-kit/render_v2.py --size 752x835 --scale 3 design/settings/mockups/set-04-inner-screen.html design/settings/mockups/set-06-save-as-inner.html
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
.abtn.danger{background:#d33a3a;border-color:#d33a3a;color:#ffffff}
.actrow{display:flex;gap:8px;justify-content:flex-end;margin-top:12px;flex-wrap:wrap}
.upcard{position:absolute;left:50%;bottom:54px;transform:translateX(-50%);width:510px;background:#1a2b2ceb;backdrop-filter:blur(8px);border:1px solid var(--tq);border-radius:12px;padding:10px 14px;box-shadow:0 8px 24px #000a;display:flex;align-items:center;justify-content:space-between;gap:12px;color:var(--txt);font-size:12px}
.cdlg{position:absolute;background:#262a2ef7;backdrop-filter:blur(8px);border:1px solid var(--line);border-radius:14px;padding:12px;box-shadow:0 14px 40px #000b;display:flex;flex-direction:column;gap:9px;color:var(--txt);z-index:22}
.cdlg h3{font-size:13.5px;font-weight:700;margin:0}
.cdlg p{font-size:11.5px;line-height:1.4;color:var(--dim);margin:0}
.sainp{border:1.5px solid var(--tq);background:var(--bg);border-radius:8px;padding:7px 10px;font-size:12.5px;color:var(--txt);display:flex;align-items:center}
.sainp .caret{display:inline-block;width:1.5px;height:15px;background:var(--tq);margin-left:1px}
.sahd{font-size:9.5px;font-weight:700;letter-spacing:.06em;color:var(--dim);text-transform:uppercase}
.salist{display:flex;flex-direction:column;gap:4px}
.sarow{display:flex;align-items:center;justify-content:space-between;gap:6px;padding:6px 8px;border-radius:8px;border:1px solid var(--line);background:var(--bg);font-size:11.5px;color:var(--txt)}
.sarow.hov{border-color:var(--tq);background:var(--panel2)}
.sabadge{font-size:9.5px;font-weight:700;color:var(--tq);background:#2ec4c61f;border:1px solid #2ec4c666;border-radius:6px;padding:1px 6px}
.satag{font-size:10px;color:var(--dim)}
.dacts{display:flex;gap:8px}
.dacts>span{flex:1;min-height:36px;border-radius:8px;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:600;border:1px solid var(--line);background:#2f3439;color:var(--txt)}
.dacts>span.pri{background:#0f7a7c;border-color:#0f7a7c;color:#ffffff}
.dacts>span.danger{background:#c63737;border-color:#c63737;color:#ffffff}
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
# set-01: Settings menu (Save + Save As under PROJECT, no Snapshots section; STR hidden)
# ======================================================================================================================
mi = lambda lbl, tag='', cls='': f'<div class="mi{" " + cls if cls else ""}"><span>{lbl}</span>{f"<span class={chr(34)}tag{chr(34)}>{tag}</span>" if tag else ""}</div>'
menu1 = (
    '<div class="smenu">'
    '<div class="hd-row"><span style="font-size:10px;font-weight:700;letter-spacing:.06em;color:var(--dim)">SETTINGS</span><span class="xbtn">&times;</span></div>'
    '<div class="hd">PROJECT</div>'
    + mi('Projects…')
    + mi('New project')
    + mi('Open / Import…')
    + mi('Save', '', 'hov')
    + mi('Save As…', '', 'hov')
    + mi('Rename…') + mi('Duplicate') + mi('Delete…')
    + mi('Export .3da') + mi('Share .3da')
    + mi('Export STL') + mi('Export 3MF')
    + '<div class="hd">RECENT</div>'
    + mi('Bracket') + mi('Alpha Plate')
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
    + mi('Storage &amp; diagnostics…', '14.2 MB')
    + mi('Command search', 'Ctrl+K')
    + mi('About', 'v0.1.0')
    + '</div>'
)
f1 = pg(
    part_svg('lit', OBLIQUE, 4.0, (540, 405), solids=BRACKET),
    pill('Bracket · <b>Part</b> · Settings'),
    *common(on_right='Settings', show_str=False),
    menu1,
    snote(112, 108, 1, '<b>Save</b> saves directly over the open project (or prompts for a name if untitled). <b>Save As…</b> saves a new project or overwrites an existing one.', 300),
    snote(510, 505, 2, '<b>Snapshots</b> are removed from Settings completely and stay on <b>Files</b> (project files) at the bottom right.', 305),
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


# ======================================================================================================================
# set-05: Save As dialog + Overwrite confirmation + Files menu preserving Snapshots (desktop 1280 x 720)
# ======================================================================================================================
save_as_dlg = (
    '<div class="cdlg" style="left:86px;bottom:54px;width:292px">'
    '<h3>Save As</h3>'
    '<div class="sainp">Alpha Plate<span class="caret"></span></div>'
    '<div class="sahd">Existing projects — click to overwrite</div>'
    '<div class="salist">'
    '<div class="sarow"><span>Bracket</span><span class="sabadge">Open now</span><span class="satag">Overwrite</span></div>'
    '<div class="sarow hov"><span>Alpha Plate</span><span class="satag">Overwrite</span></div>'
    '<div class="sarow"><span>Hinge Test</span><span class="satag">Overwrite</span></div>'
    '</div>'
    '<div class="dacts"><span class="pri">Save</span><span>Cancel</span></div>'
    '</div>'
)
overwrite_dlg = (
    '<div class="cdlg" style="left:396px;bottom:54px;width:276px">'
    '<h3>Overwrite &ldquo;Alpha Plate&rdquo;?</h3>'
    '<p>Replace the saved project &ldquo;Alpha Plate&rdquo; in browser storage with your current work? This cannot be undone.</p>'
    '<div class="dacts"><span class="danger">Overwrite</span><span>Cancel</span></div>'
    '</div>'
)
files_menu = (
    '<div class="smenu" style="right:84px;bottom:54px;width:248px">'
    '<div class="hd-row"><span style="font-size:11px;font-weight:700;color:var(--txt)">Bracket</span><span class="xbtn">&times;</span></div>'
    '<div class="hd">FILES</div>'
    + mi('Projects…')
    + mi('New project')
    + mi('Open / Import…')
    + mi('Rename…') + mi('Duplicate') + mi('Delete…')
    + mi('Export .3da')
    + '<div class="hd">RECENT</div>'
    + mi('Bracket') + mi('Alpha Plate')
    + '<div class="hd">SNAPSHOTS</div>'
    + mi('Snapshot 2 · 14:20', '', 'hov')
    + mi('Snapshot 1 · 13:55')
    + '</div>'
)
f5 = pg(
    part_svg('lit', OBLIQUE, 4.0, (580, 320), solids=BRACKET),
    pill('Bracket · <b>Part</b> · Save As'),
    *common(on_right='Select', show_str=False),
    save_as_dlg,
    overwrite_dlg,
    files_menu,
    snote(88, 125, 1, '<b>Save As</b> defaults the name input to the open project and lists existing saved projects below for one-click overwrite.', 290),
    snote(400, 390, 2, 'Picking an existing project (or typing a matching name) opens <b>Overwrite &ldquo;&lt;name&gt;&rdquo;?</b> confirmation before replacing it.', 276),
    snote(685, 220, 3, '<b>Snapshots</b> stay intact and accessible in the bottom-right <b>Files</b> menu (project files) and Storage &amp; diagnostics.', 245),
)
write(HERE, 'set-05-save-as-desktop', f5)


# ======================================================================================================================
# set-04 & set-06: Inner-screen (752 x 835) Settings (with Save / Save As, no Snapshots) and Save As + Overwrite
# ======================================================================================================================
SPB2_MOCKUPS = os.path.abspath(os.path.join(HERE, '..', '..', 'sketch-part-batch2', 'mockups'))
sys.path.insert(0, SPB2_MOCKUPS)
from spb2_kit import INNER_CSS, inner_pg  # noqa: E402

INNER_SET_CSS = INNER_CSS + '''
.card{position:absolute;background:#262a2ef2;border:1px solid var(--line);border-radius:16px;padding:10px;box-shadow:0 8px 24px #000a;display:flex;flex-direction:column;gap:6px;font-size:12px}
.tbtn{min-height:44px;padding:0 12px;border-radius:10px;border:1px solid var(--line);background:var(--bg);display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px;color:var(--txt)}
.tbtn.pri{border-color:var(--tq);background:#2ec4c622;color:var(--tq);font-weight:700}
.tbtn.hov{border-color:var(--tq);background:var(--panel2)}
.sainp{min-height:44px;border:1.5px solid var(--tq);background:var(--bg);border-radius:10px;padding:0 12px;display:flex;align-items:center;font-size:13px;color:var(--txt)}
.sainp .caret{display:inline-block;width:1.5px;height:16px;background:var(--tq);margin-left:1px}
.sahd{font-size:9.5px;font-weight:700;letter-spacing:.06em;color:var(--dim);text-transform:uppercase;margin-top:2px}
.sarow{min-height:44px;padding:0 10px;border-radius:10px;border:1px solid var(--line);background:var(--bg);display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:12px}
.sarow.hov{border-color:var(--tq);background:var(--panel2)}
.sabadge{font-size:9.5px;font-weight:700;color:var(--tq);background:#2ec4c61f;border:1px solid #2ec4c666;border-radius:6px;padding:2px 6px}
.dacts{display:flex;gap:8px;margin-top:2px}
.dacts>span{flex:1;min-height:44px;border-radius:10px;display:flex;align-items:center;justify-content:center;font-size:12.5px;font-weight:600;border:1px solid var(--line);background:#2f3439;color:var(--txt)}
.dacts>span.pri{background:#0f7a7c;border-color:#0f7a7c;color:#ffffff}
.dacts>span.danger{background:#c63737;border-color:#c63737;color:#ffffff}
'''

def irail_l():
    items = [('extrude', 'Extrude'), ('revolve', 'Revolve'), ('fillet', 'Fillet'), ('hole', 'Hole'), ('boolean', 'Boolean'), ('split', 'Split')]
    btns = ''.join(f'<div class="btn"><svg viewBox="0 0 24 24">{I[k]}</svg>{lbl}</div>' for k, lbl in items)
    return f'<div class="rail l"><div class="mdd">Part <i></i></div>{btns}<div style="flex:1"></div><div class="btn"><svg viewBox="0 0 24 24">{I["feat"]}</svg>Features</div></div>'

def irail_r(on='Settings'):
    items = [('sel', 'Select'), ('move', 'Move'), ('meas', 'Measure'), ('snap', 'Snap'), ('undo', 'Undo'), ('redo', 'Redo'), ('gear', 'Settings')]
    btns = ''.join(f'<div class="btn{" on" if lbl == on else ""}"><svg viewBox="0 0 24 24">{I[k]}</svg>{lbl}</div>' for k, lbl in items)
    return f'<div class="rail r">{btns}</div>'

def itabs():
    return '<div class="tabs"><div class="tab sel">Part 1</div><div class="tab">Sketch 1</div><div class="tab">+</div><div style="flex:1"></div><div class="tab" style="color:var(--dim)">Files · Bracket</div></div>'

set4_card = (
    '<div class="card" style="left:390px;right:88px;top:64px">'
    '<div style="display:flex;justify-content:space-between;align-items:center"><b>SETTINGS</b><span style="color:var(--dim);font-size:11px">Units: mm</span></div>'
    '<div class="tbtn"><span>Projects…</span><span style="color:var(--dim)">List</span></div>'
    '<div class="tbtn hov"><span>Save</span><b style="color:var(--tq)">Now</b></div>'
    '<div class="tbtn hov"><span>Save As…</span><b style="color:var(--tq)">Overwrite</b></div>'
    '<div class="tbtn"><span>Rename…</span><span style="color:var(--dim)">Project</span></div>'
    '<div class="tbtn"><span>Show grid</span><b style="color:var(--tq)">ON</b></div>'
    '<div class="tbtn"><span>Menu transparency</span><b>20%</b></div>'
    '<div class="tbtn"><span>Navigation…</span><b>Blender</b></div>'
    '<div class="tbtn"><span>Storage &amp; diagnostics…</span><b>14 MB</b></div>'
    '<div class="tbtn"><span>About 3DAnywhere</span><b>v0.1.0</b></div>'
    '</div>'
)
f4 = inner_pg(
    '<style>' + INNER_SET_CSS + '</style>'
    + part_svg('lit', OBLIQUE, 3.2, (220, 400))
    + '<div class="pill">Bracket · <b>Part</b> · Settings</div>'
    + irail_l() + irail_r('Settings') + set4_card + itabs()
    + snote(88, 560, 1, 'Inner-screen Settings docks right of the x = 376 fold with &gt;= 44 px rows, <b>Save</b> / <b>Save As…</b>, and zero Snapshots rows.', 276)
)
write(HERE, 'set-04-inner-screen', f4)

save_as_inner = (
    '<div class="card" style="left:86px;width:280px;bottom:64px">'
    '<div style="display:flex;justify-content:space-between;align-items:center"><b>Save As</b><span style="color:var(--dim);font-size:11px">x &lt; 376</span></div>'
    '<div class="sainp">Alpha Plate<span class="caret"></span></div>'
    '<div class="sahd">Existing projects — tap to overwrite</div>'
    '<div class="sarow"><span>Bracket</span><span class="sabadge">Open now</span></div>'
    '<div class="sarow hov"><span>Alpha Plate</span><span style="color:var(--dim);font-size:11px">Overwrite</span></div>'
    '<div class="dacts"><span class="pri">Save</span><span>Cancel</span></div>'
    '</div>'
)
overwrite_inner = (
    '<div class="card" style="left:86px;width:280px;top:64px">'
    '<b>Overwrite &ldquo;Alpha Plate&rdquo;?</b>'
    '<div style="font-size:11.5px;color:var(--dim);line-height:1.4">Replace the saved project &ldquo;Alpha Plate&rdquo; in browser storage with your current work?</div>'
    '<div class="dacts"><span class="danger">Overwrite</span><span>Cancel</span></div>'
    '</div>'
)
files_hint_inner = (
    '<div class="card" style="left:390px;right:88px;bottom:64px">'
    '<div style="display:flex;justify-content:space-between"><b>Files · Bracket</b><span style="color:var(--tq);font-size:11px">Snapshots</span></div>'
    '<div class="tbtn hov"><span>Snapshot 2 · 14:20</span><span style="color:var(--dim)">Restore</span></div>'
    '<div class="tbtn"><span>Snapshot 1 · 13:55</span><span style="color:var(--dim)">Restore</span></div>'
    '</div>'
)
f6 = inner_pg(
    '<style>' + INNER_SET_CSS + '</style>'
    + part_svg('lit', OBLIQUE, 3.2, (520, 310))
    + '<div class="pill">Bracket · <b>Save As</b></div>'
    + irail_l() + irail_r('Select') + overwrite_inner + save_as_inner + files_hint_inner + itabs()
    + snote(392, 430, 1, 'Save As and Overwrite dialogs stay wholly left of x = 376 px with &gt;= 44 px tap targets; Snapshots remain in bottom-right <b>Files</b>.', 260)
)
write(HERE, 'set-06-save-as-inner', f6)
