# DE-21 SVG import / export (desktop 1280 x 720): import dialog with preview and units, drag-and-drop, export.
# Usage: python svg_v2.py, then python ../../mockup-kit/render_v2.py --size 1280x720 --scale 1 svg-0*.html
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'mockup-kit'))
from desktop_kit import *  # noqa: F401,F403

GRID = (f'<svg style="position:absolute;inset:0" width="{W}" height="{H}"><defs><pattern id="g" width="20" height="20" patternUnits="userSpaceOnUse">'
        '<path d="M20 0H0V20" fill="none" stroke="#2c3136"/></pattern><pattern id="G" width="100" height="100" patternUnits="userSpaceOnUse">'
        f'<path d="M100 0H0V100" fill="none" stroke="#353b41"/></pattern></defs><rect width="{W}" height="{H}" fill="url(#g)"/>'
        f'<rect width="{W}" height="{H}" fill="url(#G)"/><path d="M0 460H{W}" stroke="#e5534b55" stroke-width="1.5"/>'
        f'<path d="M440 0V{H}" stroke="#57ab5a55" stroke-width="1.5"/></svg>')
LOGO = ('<path d="M10 70 L40 10 L70 70 Z" /><circle cx="105" cy="40" r="28"/><rect x="145" y="14" width="56" height="56" rx="10"/>'
        '<path d="M215 70 C225 10, 265 10, 275 70"/>')
shell = lambda txt, on=None: [pill(txt), left_rail('sketch'), right_rail('sketch', on=on or 'Select'), SLIDERS, cube_block(TOP, 'Ortho'),
                              tabs(active='Sketch 1', extra=('Sketch 1',))]
def seg(items, sel):
    return '<div class="seg">' + ''.join(('<div class="sel">' if i == sel else '<div>') + i + '</div>' for i in items) + '</div>'
dlg = ('<div class="panel" style="left:400px;top:120px;width:480px">'
       '<div class="ph">Import SVG<span>logo.svg · 4 shapes · 1 text skipped</span></div>'
       f'<div style="height:150px;background:var(--bg);border:1px solid var(--line);border-radius:10px;display:flex;align-items:center;justify-content:center">'
       f'<svg width="300" height="100" viewBox="0 0 290 80" fill="#2ec4c618" stroke="#2ec4c6" stroke-width="2">{LOGO}</svg></div>'
       '<div class="row">Units in file' + seg(['px (96 dpi)', 'mm', 'in', 'pt'], 'px (96 dpi)') + '</div>'
       '<div class="row">Scale<div class="field act">100 %</div></div>'
       '<div class="row">Size<div style="color:var(--txt)">76.73 × 21.17 mm</div></div>'
       '<div class="row">Place on' + seg(['Sketch 1', 'New sketch on XY'], 'Sketch 1') + '</div>'
       '<div class="row">Curves' + seg(['Arcs + lines', 'Splines'], 'Arcs + lines') + '</div>'
       '<div class="row">Join ends closer than<div class="field">0.01 mm</div></div>'
       '<div class="dbtns"><div class="no">✗ Cancel</div><div class="ok">✓ Import</div></div></div>')
write(HERE, 'svg-01-import-dialog', page(GRID, *shell('Bracket · Sketch 1 · <b>Import SVG</b> · Enter imports · Esc cancels'), dlg,
      '<div class="note" style="left:900px;top:130px"><b>1</b>Paths, rect, circle, ellipse, line, polyline, polygon and group transforms; text and images are skipped and counted.</div>',
      '<div class="note" style="left:900px;top:240px"><b>2</b>Units come from the file (width/height + viewBox); px are read at 96 dpi. Closed shapes become profiles you can extrude.</div>'))
drop = ('<div style="position:absolute;left:84px;right:84px;top:52px;bottom:58px;border:2.5px dashed #2ec4c6;border-radius:18px;background:#2ec4c60f"></div>'
        '<div class="panel" style="left:470px;top:300px;width:340px;text-align:center;font-size:14px">'
        '<svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="#2ec4c6" stroke-width="2"><path d="M12 3v12M7 10l5 5 5-5M4 19h16"/></svg>'
        '<div style="margin-top:6px">Drop <b>logo.svg</b> to import into <b style="color:var(--tq)">Sketch 1</b></div>'
        '<div style="color:var(--dim);font-size:11.5px;margin-top:4px">Opens the import options first</div></div>'
        '<div style="position:absolute;left:700px;top:420px;background:var(--panel2);border:1px solid var(--line);border-radius:8px;padding:6px 10px;font-size:12px;box-shadow:0 6px 16px #000b">▤ logo.svg</div>')
write(HERE, 'svg-02-drag-drop', page(GRID, *shell('Bracket · Sketch 1 · drop an SVG file'), drop,
      '<div class="note" style="left:860px;top:440px"><b>3</b>Drag an .svg file from the desktop onto the canvas; in Part mode it goes into a new sketch on XY.</div>'))
hd = lambda t: f'<div style="height:22px;font-size:10px;color:var(--dim);font-weight:700;letter-spacing:.6px">{t}</div>'
NEW = ' <span style="color:#ffd166;font-size:10px">new</span>'
menu = ('<div class="cmenu" style="right:84px;bottom:58px;width:262px">' + hd('PROJECT') + '<div>New project</div><div>Open / Import…</div>'
        '<div>Rename…</div><div>Duplicate</div><div>Delete…</div><div>Export .3da<span>Ctrl+S</span></div><div>Share .3da</div>'
        '<div>Export STL</div><div>Export 3MF</div><div>Export STEP</div>'
        f'<div>Import SVG…{NEW}<span>Ctrl+I</span></div><div class="hov">Export sketch as SVG…{NEW}<span>Ctrl+Shift+E</span></div>'
        '<hr>' + hd('APP') + f'<div>Command search<span>Ctrl+K</span></div><div>Keyboard shortcuts{NEW}<span>?</span></div><div>About</div></div>')
exp = ('<div class="panel" style="left:330px;top:150px;width:380px"><div class="ph">Export Sketch 1 as SVG<span>12 entities</span></div>'
       '<div class="row">File name<div class="field act" style="min-width:180px;text-align:left">bracket-sketch-1.svg</div></div>'
       '<div class="row">Units' + seg(['mm', 'in', 'px'], 'mm') + '</div>'
       '<div class="row">Construction lines' + seg(['Omit', 'Dashed'], 'Omit') + '</div>'
       '<div class="row">View box<div style="color:var(--txt)">fit to geometry + 2 mm</div></div>'
       '<div class="dbtns"><div class="no">✗ Cancel</div><div class="ok">✓ Export</div></div></div>')
sk = ('<svg style="position:absolute;inset:0" width="1280" height="720" fill="none" stroke="#e9ecef" stroke-width="2">'
      '<rect x="440" y="300" width="300" height="160"/><circle cx="520" cy="380" r="30"/><path d="M640 330h60v100h-60" stroke-dasharray="6 5" stroke="#8b939b"/></svg>')
write(HERE, 'svg-03-export-menu', page(GRID, sk, *shell('Bracket · Sketch 1 · <b>Export SVG</b>', on='Settings'), menu, exp,
      '<div class="note" style="left:84px;top:420px;margin-left:0"><b>4</b>Settings menu gets Import SVG… and Export sketch as SVG… (Ctrl+I, Ctrl+Shift+E). The browser file dialog opens (save dialog where supported).</div>'))
