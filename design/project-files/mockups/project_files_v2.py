# Project files on the desktop (1280 x 720): the Files menu, and a snapshot restore confirm with an import-rejected toast.
# Usage: python project_files_v2.py, then python ../../mockup-kit/render_v2.py --size 1280x720 --scale 1 project-files-0*.html
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'mockup-kit'))
from desktop_kit import *  # noqa: F401,F403

S, C = 4.2, (700, 380)
item = lambda t, k='': f'<div>{t}' + (f'<span class="kbd" style="float:right">{k}</span>' if k else '') + '</div>'
sep = '<div style="border-top:1px solid var(--line);margin:4px 2px"></div>'
menu = ('<div class="cmenu" style="left:940px;bottom:48px;width:242px">'
        '<div style="height:26px;font-weight:700;color:var(--txt);border-bottom:1px solid var(--line);margin-bottom:4px">Bracket.3da</div>'
        '<div style="height:20px;font-size:10px;color:var(--dim);font-weight:700;letter-spacing:.08em">FILES</div>'
        + item('Projects…') + item('New project') + item('Open / Import…', 'Ctrl+O') + item('Import image…')
        + item('Rename…') + item('Duplicate') + item('Delete…')
        + item('Export .3da', 'Ctrl+S') + item('Share .3da') + item('Export STL') + item('Export 3MF') + item('Export STEP')
        + item('Import SVG…', 'Ctrl+I') + item('Export sketch as SVG…', 'Ctrl+Shift+E') + item('Export for machine…')
        + sep + '<div style="height:20px;font-size:10px;color:var(--dim);font-weight:700;letter-spacing:.08em">RECENT &amp; SNAPSHOTS</div>'
        + item('Recent ›') + item('Snapshots ›') + '</div>')
f1 = page(part_svg('lit', s=S, c=C), pill('Bracket · Part 1 · saved'),
          left_rail_live('part'), right_rail_live('part', on='Select'),
          SLIDERS.replace('<div class="slider r">', '<div class="slider r" style="display:none">'),
          cube_block(OBLIQUE, 'Persp'), TRIAD, tabs(),
          '<div class="note" style="left:560px;top:220px"><b>1</b>Files (bottom right) holds every project, image, SVG, and machine export command. Autosave is always on; Export .3da writes a file you keep.</div>',
          '<div class="note" style="left:560px;top:330px"><b>2</b>Ctrl+O and Ctrl+S are guesses (listed in the design questions). Delete always asks first.</div>',
          menu, bg=LIT_BG)
write(HERE, 'project-files-01-files-menu', f1)
confirm = ('<div class="panel" style="left:470px;top:250px;width:340px"><div class="ph">Restore snapshot?</div>'
           '<div style="color:var(--dim);line-height:1.5">Replaces the open project with the snapshot from 9:41 PM. The current state is saved as a snapshot first.</div>'
           '<div class="dbtns"><div class="no">Cancel</div><div class="ok">Restore</div></div></div>')
toast = ('<div style="position:absolute;left:470px;bottom:54px;width:340px;background:#2a1717;border:1px solid #e5534b;border-radius:10px;padding:9px 12px;font-size:12px;color:#f3c4c1">'
         '<b>Import rejected</b> · bracket.stl is larger than 50 MB. Your project is unchanged.</div>')
f2 = page(part_svg('lit', s=S, c=C), '<div style="position:absolute;inset:0;background:#0007"></div>', confirm, toast, pill('Bracket · Part 1'),
          left_rail_live('part'), right_rail_live('part', on='Select'), SLIDERS, cube_block(OBLIQUE, 'Persp'), TRIAD, tabs(),
          '<div class="note" style="left:840px;top:250px"><b>3</b>Restore always confirms and snapshots the current state first, so it can be undone from Snapshots.</div>',
          '<div class="note" style="left:185px;top:550px"><b>4</b>Unsafe or oversize imports are rejected with a toast; the open document is never changed.</div>',
          bg=LIT_BG)
write(HERE, 'project-files-02-restore-and-import-rejected', f2)
