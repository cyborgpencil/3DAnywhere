# Errors, empty states and diagnostics on the desktop (1280 x 720):
# rebuild failed, kernel crash/timeout, storage full, corrupt file & import rejected, and local diagnostics share.
# Design only (DF2). Reuses design/mockup-kit (desktop_kit.py + sketch_tools_kit.py).
# Usage: python errors_v2.py, then python ../../mockup-kit/render_v2.py --size 1280x720 --scale 1 err-0*.html
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'mockup-kit'))
from desktop_kit import *  # noqa: F401,F403
from sketch_tools_kit import EXTRA_CSS, note  # noqa: E402

TQ = '#2ec4c6'
OR = '#ff8a3d'
WARN = '#e3b341'
RED = '#e5534b'
OKG = '#5cf07c'
OFF_PART = ('Shell', 'Pattern')

CSS_ERR = EXTRA_CSS + '''
.mlabel{font-size:9.5px;letter-spacing:.6px;text-transform:uppercase;color:var(--dim);font-weight:700;margin:2px 0 2px 4px;align-self:flex-start}
.mdd{width:62px;height:30px;border-radius:9px;background:var(--bg);border:1px solid var(--line);display:flex;align-items:center;justify-content:space-between;padding:0 6px 0 8px;box-sizing:border-box;font-size:11.5px;font-weight:700;color:var(--txt);margin-bottom:4px}
.mdd i{border:4px solid transparent;border-top-color:var(--dim);margin-top:4px}
.pill.warn{border-color:#ff8a3d88;color:#ffd8bd}
.pill.warn b{color:#ff8a3d}
.banner{position:absolute;left:348px;top:56px;display:flex;align-items:center;gap:8px;background:#2b2119eb;backdrop-filter:blur(8px);border:1px solid #ff8a3d;border-radius:12px;padding:7px 10px;box-shadow:0 8px 24px #0009;color:var(--txt);font-size:11.5px;white-space:nowrap}
.banner .btxt{display:flex;flex-direction:column;gap:2px}
.banner .bsub{font-size:11px;color:#d9c2b2}
.abtn{padding:6px 11px;border-radius:8px;font-size:11.5px;font-weight:600;border:1px solid var(--line);background:var(--panel2);color:var(--txt);white-space:nowrap}
.abtn.pri{background:var(--tq);border-color:var(--tq);color:#0d1f20}
.abtn.org{background:#ff8a3d;border-color:#ff8a3d;color:#1b1e21}
.fpanel{position:absolute;left:84px;top:62px;width:254px;background:#262a2ed9;backdrop-filter:blur(8px);border:1px solid var(--line);border-radius:16px;padding:10px;box-shadow:0 8px 24px #0009;color:var(--txt);font-size:12px}
.frow{display:flex;flex-direction:column;gap:2px;padding:7px 9px;border-radius:9px;margin-top:4px;border:1px solid transparent}
.frow .ft{display:flex;align-items:center;justify-content:space-between;gap:6px;font-weight:600}
.frow .fc{font-size:10.5px;color:var(--dim)}
.frow.fail{background:#2d2018;border-color:#ff8a3d80}
.frow.fail .ft{color:#ff9e5e}
.frow.fail .fc{color:#e6c4aa}
.frow.blk{opacity:.6;background:#1b1e2166;border-style:dashed;border-color:var(--line)}
.ebadge{font-size:9.5px;padding:1px 6px;border-radius:6px;font-weight:700}
.ebadge.fail{background:#ff8a3d24;color:#ff8a3d;border:1px solid #ff8a3d66}
.ebadge.blk{background:#3a404666;color:var(--dim);border:1px solid var(--line)}
.box{border-radius:10px;padding:9px 11px;font-size:12px;line-height:1.45;margin-top:8px}
.box.err{background:#2a1717;border:1px solid #e5534b66;color:#f4c7c4}
.box.warn{background:#2b2119;border:1px solid #ff8a3d66;color:#f5d5bd}
.box.safe{background:#162727;border:1px solid #2ec4c666;color:#c8efef}
.actrow{display:flex;gap:8px;justify-content:flex-end;margin-top:12px;flex-wrap:wrap}
.logbox{background:#141619;border:1px solid var(--line);border-radius:10px;padding:8px 10px;font-family:ui-monospace,Consolas,monospace;font-size:11px;line-height:1.5;color:#cfd5da;margin-top:8px}
.logbox .ts{color:var(--dim)}
.logbox .w{color:#ff8a3d}
.shotbox{display:flex;gap:12px;align-items:center;background:#141619;border:1px solid var(--line);border-radius:10px;padding:8px 10px;margin-top:8px}
.shotthumb{width:136px;height:76px;border-radius:6px;border:1px solid var(--line);background:#1b1e21;overflow:hidden;flex:none}
.toast{position:absolute;left:50%;bottom:54px;transform:translateX(-50%);width:540px;background:#2a1717eb;border:1px solid #e5534b;border-radius:12px;padding:10px 14px;font-size:12px;color:#f3c4c1;box-shadow:0 8px 24px #000a;display:flex;align-items:center;justify-content:space-between;gap:10px}
'''


def pg(*parts, bg=LIT_BG):
    return page(*parts, bg=bg).replace('</style>', CSS_ERR + '</style>', 1)


def enote(x, y, n, text, w=None):
    return note(x, y, n, text.replace('<b>', '<strong style="font-weight:700">').replace('</b>', '</strong>'), w)


def common(on_left='', on_right='Select'):
    return (
        left_rail_live('part', on=on_left),
        right_rail_live('part', on=on_right),
        right_slider('SNAP', 42, 'var(--or)'),
        cube_block(OBLIQUE, 'Persp'),
        TRIAD,
        tabs(),
    )


# ======================================================================================================================
# err-01: Rebuild failed (orange timeline row, blocked dependent, last-good solid kept, banner with Retry)
# ======================================================================================================================
S1, C1 = 4.0, (700, 420)
features1 = (
    '<div class="fpanel">'
    '<div class="ph">Features<span>Part 1 · 1 failed</span></div>'
    '<div class="frow"><div class="ft"><span>▤ Sketch 1</span><span style="color:var(--dim);font-size:11px">ok</span></div></div>'
    '<div class="frow"><div class="ft"><span>▣ Extrude 1</span><span style="color:var(--dim);font-size:11px">ok</span></div></div>'
    '<div class="frow fail"><div class="ft"><span>⌒ Fillet 1</span><span class="ebadge fail">⚠ Failed</span></div>'
    '<div class="fc">Edge reference lost after Sketch 1 edit</div></div>'
    '<div class="frow blk"><div class="ft"><span>◉ Hole 1</span><span class="ebadge blk">Blocked</span></div>'
    '<div class="fc">Skipped · depends on Fillet 1</div></div>'
    '</div>'
)
banner1 = (
    '<div class="banner">'
    '<span style="color:#ff8a3d;font-size:16px;font-weight:700">⚠</span>'
    '<div class="btxt"><div><b>Rebuild failed on Fillet 1</b> · Edge reference no longer exists</div>'
    '<div class="bsub">Last good geometry from Extrude 1 is kept · Hole 1 blocked</div></div>'
    '<span class="abtn org">Retry</span>'
    '<span class="abtn">Edit Fillet 1</span>'
    '<span class="abtn">Diagnostics…</span>'
    '<span class="abtn">Dismiss</span>'
    '</div>'
)
f1 = pg(
    part_svg('lit', OBLIQUE, S1, C1, solids=BRACKET),
    features1,
    banner1,
    '<div class="pill warn">Bracket · <b>Fillet 1 failed</b> · last good geometry kept</div>',
    *common(on_left='Features'),
    enote(102, 345, 1, 'Failed feature turns orange with its cause; downstream features that depend on it are marked <b>Blocked</b> and skipped.', 270),
    enote(410, 560, 2, 'The last good solid stays on screen so work is never lost. <b>Retry</b> re-runs the rebuild; <b>Edit</b> reopens the feature to re-pick.', 320),
)
write(HERE, 'err-01-rebuild-failed', f1)


# ======================================================================================================================
# err-02: Kernel crash or timeout (cause, what is safe, Retry / Export project / Open a snapshot / Dismiss)
# ======================================================================================================================
modal2 = (
    '<div class="panel" style="left:415px;top:175px;width:450px">'
    '<div class="ph"><span style="color:#ff8a3d">⚠ 3D engine stopped</span><span>Part 1</span></div>'
    '<div class="box err">The 3D geometry worker stopped responding while rebuilding <b>Extrude 2</b> (out of memory or timeout).</div>'
    '<div class="box safe"><b>Your work is safe:</b> the open document, sketches, and latest snapshot (saved 12 s ago) are intact on this device.</div>'
    '<div class="actrow">'
    '<span class="abtn">Dismiss</span>'
    '<span class="abtn">Diagnostics…</span>'
    '<span class="abtn">Open a snapshot</span>'
    '<span class="abtn">Export .3da</span>'
    '<span class="abtn pri">Retry</span>'
    '</div>'
    '<div style="margin-top:8px;font-size:11px;color:var(--dim)">No raw error codes or stack traces on screen (ER3)</div>'
    '</div>'
)
f2 = pg(
    part_svg('lit', OBLIQUE, 4.0, (660, 410), solids=BRACKET),
    '<div style="position:absolute;inset:0;background:#0007"></div>',
    modal2,
    '<div class="pill warn">Bracket · <b>3D engine stopped</b> · document safe</div>',
    *common(),
    enote(102, 200, 1, 'Plain-language cause with no stack traces or error codes on the card (ER3), plus clear assurance of what is safe.', 280),
    enote(895, 200, 2, 'Recovery actions: <b>Retry</b>, <b>Export .3da</b>, <b>Open a snapshot</b>, <b>Diagnostics…</b>, or <b>Dismiss</b>.', 275),
)
write(HERE, 'err-02-kernel-crash', f2)


# ======================================================================================================================
# err-03: Browser storage full (cause + export prompt)
# ======================================================================================================================
modal3 = (
    '<div class="panel" style="left:420px;top:190px;width:440px">'
    '<div class="ph"><span style="color:#e3b341">⚠ Browser storage is full</span><span>Autosave paused</span></div>'
    '<div class="box warn">This browser has no space left for new snapshots or autosave writes.</div>'
    '<div class="box safe"><b>Your open model in memory is intact.</b> Export a <b>.3da</b> file now so nothing is lost, or remove older snapshots to free space.</div>'
    '<div class="actrow">'
    '<span class="abtn">Dismiss</span>'
    '<span class="abtn">Manage snapshots…</span>'
    '<span class="abtn pri">Export .3da now</span>'
    '</div>'
    '</div>'
)
f3 = pg(
    part_svg('lit', OBLIQUE, 4.0, (660, 410), solids=BRACKET),
    '<div style="position:absolute;inset:0;background:#0007"></div>',
    modal3,
    '<div class="pill warn">Bracket · <b>Storage full</b> · export a .3da backup</div>',
    *common(),
    enote(102, 215, 1, 'Triggered by storage quota errors: never drops the in-memory document and immediately prompts to export a durable <b>.3da</b> backup (ER4).', 285),
    enote(895, 215, 2, '<b>Manage snapshots…</b> lets the user clear older projects or snapshots to resume local autosave.', 270),
)
write(HERE, 'err-03-storage-full', f3)


# ======================================================================================================================
# err-04: Corrupt file recovery card & refreshed project-files-02 import-rejected toast
# ======================================================================================================================
modal4 = (
    '<div class="panel" style="left:425px;top:170px;width:430px">'
    '<div class="ph"><span style="color:#e5534b">Couldn’t open file</span><span>damaged-part.3da</span></div>'
    '<div class="box err">This <b>.3da</b> file is damaged, missing <code>project.json</code>, or was saved by a newer app version (<code>schemaVersion</code>).</div>'
    '<div class="box safe">Your open project (<b>Bracket</b>) was left unchanged.</div>'
    '<div class="actrow">'
    '<span class="abtn">Close</span>'
    '<span class="abtn">Diagnostics…</span>'
    '<span class="abtn">Open a snapshot</span>'
    '<span class="abtn pri">Try another file…</span>'
    '</div></div>'
)
toast4 = (
    '<div class="toast">'
    '<div><b>Import rejected</b> · <span style="color:#fff">bracket-scan.stl</span> exceeds 50 MiB (or unsafe zip path / XML DOCTYPE / &gt; 2M triangles). Your project is unchanged.</div>'
    '<span class="abtn" style="padding:4px 9px;font-size:11px">Dismiss</span>'
    '</div>'
)
f4 = pg(
    part_svg('lit', OBLIQUE, 4.0, (660, 410), solids=BRACKET),
    '<div style="position:absolute;inset:0;background:#0007"></div>',
    modal4,
    toast4,
    '<div class="pill">Bracket · <b>Part 1</b> · Select</div>',
    *common(),
    enote(102, 195, 1, 'Corrupt or newer-schema <b>.3da</b> files show a recovery card and leave the current document untouched (ER4).', 290),
    enote(895, 195, 2, 'Refreshes the <b>project-files-02</b> import-rejected toast style for unsafe, oversize, or malformed imports.', 275),
)
write(HERE, 'err-04-file-corrupt-and-import-rejected', f4)


# ======================================================================================================================
# err-05: Local-only diagnostics popup (canvas-only screenshot + scrubbed OPFS log + Copy / Download / Share)
# ======================================================================================================================
thumb_svg = (
    '<svg width="136" height="76" viewBox="0 0 136 76">'
    '<rect width="136" height="76" fill="#1b1e21"/>'
    '<polygon points="34,48 68,36 102,48 68,60" fill="#8f98a0" stroke="#22272b" stroke-width="1"/>'
    '<polygon points="34,48 68,60 68,66 34,54" fill="#6f7880" stroke="#22272b" stroke-width="1"/>'
    '<polygon points="102,48 68,60 68,66 102,54" fill="#5e666e" stroke="#22272b" stroke-width="1"/>'
    '<polygon points="56,22 90,10 102,15 68,27" fill="#a2abb3" stroke="#22272b" stroke-width="1"/>'
    '<polygon points="56,22 68,27 68,54 56,49" fill="#848d95" stroke="#22272b" stroke-width="1"/>'
    '<polygon points="68,27 102,15 102,48 68,54" fill="#6c757d" stroke="#22272b" stroke-width="1"/>'
    '</svg>'
)
modal5 = (
    '<div class="panel" style="left:365px;top:110px;width:550px">'
    '<div class="ph"><span>Diagnostics</span><div style="display:flex;align-items:center;gap:8px"><span style="color:var(--tq)">Local log only · never uploaded</span><span class="abtn" style="padding:3px 9px;font-size:11px">Close</span></div></div>'
    '<div class="shotbox">'
    f'<div class="shotthumb">{thumb_svg}</div>'
    '<div style="flex:1;font-size:11.5px;line-height:1.45">'
    '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:3px">'
    '<span style="color:var(--txt);font-weight:600">Canvas-only screenshot <span style="color:var(--tq)">(On)</span></span>'
    '<span class="abtn" style="padding:3px 8px;font-size:10.5px">Refresh shot</span></div>'
    '<div style="color:var(--dim)">Captures only the 3D/2D canvas pixels — never rails, menus, project names, or local paths (ER1).</div>'
    '</div></div>'
    '<div class="logbox">'
    '<div style="color:var(--dim);font-size:10.5px;margin-bottom:4px">OPFS ring buffer · 18 / 200 entries · 64 KiB cap (scrubbed)</div>'
    '<div><span class="ts">[02:41:10]</span> kernel: worker ready (occt 8 · crossOriginIsolated=true)</div>'
    '<div><span class="ts">[02:41:14]</span> doc: rebuild started (4 features)</div>'
    '<div><span class="ts">[02:41:16]</span> <span class="w">rebuild: Fillet 1 edge ref missing (role=side:e3)</span></div>'
    '<div><span class="ts">[02:41:16]</span> app: kept last good solid; Hole 1 marked blocked</div>'
    '</div>'
    '<div class="actrow">'
    '<span class="abtn">Clear</span>'
    '<span class="abtn">Share…</span>'
    '<span class="abtn">Download</span>'
    '<span class="abtn pri">Copy log</span>'
    '</div></div>'
)
f5 = pg(
    part_svg('lit', OBLIQUE, 4.0, (660, 410), solids=BRACKET),
    '<div style="position:absolute;inset:0;background:#0007"></div>',
    modal5,
    '<div class="pill">Bracket · <b>Diagnostics</b> · local log only</div>',
    *common(),
    enote(100, 150, 1, 'Screenshot is strictly canvas-only (ER1) and log entries are scrubbed of file names, usernames, and paths.', 245),
    enote(940, 150, 2, 'Ring buffer capped at 200 entries / 64 KiB in OPFS across reloads (ER2). Share via Copy, Download, or system Share sheet (ER5).', 250),
)
write(HERE, 'err-05-diagnostics-share', f5)
