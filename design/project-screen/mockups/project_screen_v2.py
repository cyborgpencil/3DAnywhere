# Project Screen frames: inner screen (752 x 835) and desktop (1280 x 720).
# Usage (from the repo root):
#   python design/project-screen/mockups/project_screen_v2.py
#   python design/mockup-kit/render_v2.py --size 752x835 --scale 3 design/project-screen/mockups/proj-01-list-inner.html design/project-screen/mockups/proj-02-new-inner.html design/project-screen/mockups/proj-06-delete-inner.html
#   python design/mockup-kit/render_v2.py --size 1280x720 --scale 1 design/project-screen/mockups/proj-03-list-desktop.html design/project-screen/mockups/proj-04-new-desktop.html design/project-screen/mockups/proj-05-delete-desktop.html
# Inner frames are drawn at 752 x 835 CSS px and rendered at 3x by `render_v2.py` (see the inner-screen README).
# The sample project names, thumbnails, dates and locations are invented for the frames.
import os

HERE = os.path.dirname(os.path.abspath(__file__))

CSS = """
:root{--bg:#1b1e21;--panel:#262a2e;--panel2:#2f3439;--line:#3a4046;--txt:#d9dde1;--dim:#8b939b;--tq:#2ec4c6;--or:#ff8a3d}
*{box-sizing:border-box;margin:0;padding:0}
body{overflow:hidden;position:relative;background:radial-gradient(ellipse at 50% 30%, #2a3036 0%, #17191c 100%);font-family:Inter,Roboto,"Segoe UI",sans-serif;color:var(--txt);user-select:none}
svg{display:block}
.ico{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;flex:none}
.crease{position:absolute;left:376px;top:0;bottom:0;border-left:1px dashed #3a404688;pointer-events:none}
.hd{position:absolute;left:0;right:0;top:0;display:flex;align-items:center;gap:12px}
.back{display:flex;align-items:center;gap:6px;border:1px solid var(--line);background:var(--panel);border-radius:10px;color:var(--txt);font-size:12px}
.back small{color:var(--dim);font-size:11px}
.title{font-weight:700}
.sp{flex:1}
.pri{display:flex;align-items:center;justify-content:center;gap:7px;border:1.5px solid var(--tq);background:var(--tq);color:#0d1f20;font-weight:700;border-radius:10px;font-size:13px}
.sec{display:flex;align-items:center;justify-content:center;border:1px solid var(--line);background:var(--bg);color:var(--txt);font-weight:600;border-radius:10px;font-size:13px}
.danger{display:flex;align-items:center;justify-content:center;border:1.5px solid #d33a3a;background:#d33a3a;color:#ffffff;font-weight:700;border-radius:10px;font-size:13px}
.grid{position:absolute;display:grid}
.card{position:relative;background:var(--panel);border:1px solid var(--line);border-radius:14px;overflow:hidden;display:flex;flex-direction:column}
.card.cur{border-color:var(--tq);box-shadow:0 0 0 1px var(--tq) inset}
.thumb{position:relative;background:#17191c;border-bottom:1px solid var(--line)}
.thumb svg{width:100%;height:100%}
.badge{position:absolute;left:8px;top:8px;background:#0d1f20e6;border:1px solid var(--tq);color:var(--tq);font-size:10.5px;font-weight:700;border-radius:8px;padding:3px 8px}
.del{position:absolute;right:8px;top:8px;display:flex;align-items:center;justify-content:center;border-radius:8px;border:1px solid var(--line);background:#17191cd6;color:#c4ccd4}
.del .ico{width:15px;height:15px}
.info{padding:9px 12px 10px;display:flex;flex-direction:column;gap:3px;min-width:0}
.name{font-size:13.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.loc{display:flex;align-items:center;gap:5px;color:var(--dim);font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.loc .ico{width:13px;height:13px}
.when{color:var(--dim);font-size:11px}
.newtile{border:1.5px dashed var(--line);background:#262a2e66;align-items:center;justify-content:center;gap:8px;color:var(--tq);font-weight:700;font-size:13px}
.newtile .plus{width:44px;height:44px;border-radius:22px;border:1.5px solid var(--tq);display:flex;align-items:center;justify-content:center}
.foot{position:absolute;left:0;right:0;color:var(--dim);font-size:11px;display:flex;align-items:center;gap:6px}
.dim{position:absolute;inset:0;background:#0c0e1085}
.dlg{position:absolute;background:#262a2ef7;border:1px solid var(--line);border-radius:16px;box-shadow:0 20px 52px #000a;display:flex;flex-direction:column;gap:10px;padding:16px}
.dlg h2{font-size:15px;font-weight:700}
.dlg .body{font-size:13px;line-height:1.45;color:var(--txt)}
.field{display:flex;flex-direction:column;gap:5px}
.field label{font-size:11px;color:var(--dim)}
.input{border:1.5px solid var(--tq);background:var(--bg);border-radius:10px;padding:0 12px;display:flex;align-items:center;font-size:13.5px;color:var(--txt)}
.input .caret{display:inline-block;width:1.5px;height:18px;background:var(--tq);margin-left:1px}
.hint{font-size:11px;color:var(--dim);line-height:1.4}
.acts{display:flex;gap:8px;margin-top:2px}
.acts>*{flex:1}
.note{position:absolute;font-size:10.5px;color:#0d1f20;background:#ffd166;border-radius:10px;padding:5px 8px;box-shadow:0 3px 10px #0008;max-width:200px;line-height:1.3}
.note b{display:inline-flex;width:16px;height:16px;border-radius:8px;background:#0d1f20;color:#ffd166;align-items:center;justify-content:center;font-size:9.5px;margin-right:4px}
"""

ICON = {
    'back': '<svg class="ico" viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
    'plus': '<svg class="ico" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
    'folder': '<svg class="ico" viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
    'device': '<svg class="ico" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>',
    'trash': '<svg class="ico" viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg>',
}

BG = '<defs><linearGradient id="bg{n}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a3036"/><stop offset="1" stop-color="#17191c"/></linearGradient></defs><rect width="320" height="200" fill="url(#bg{n})"/><path d="M0 150 L320 150" stroke="#2c3238" stroke-width="1"/>'


def art(kind, n):
    head = '<svg viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">' + BG.format(n=n)
    if kind == 'bracket':
        body = (
            '<polygon points="70,150 70,100 150,60 150,110" fill="#8fa0ad"/>'
            '<polygon points="150,110 150,60 250,100 250,150 200,175" fill="#6e7d89"/>'
            '<polygon points="70,100 100,85 100,135 70,150" fill="#aab8c3"/>'
            '<polygon points="70,100 150,60 250,100 170,140" fill="#c9d4dc"/>'
            '<polygon points="110,98 150,78 190,98 150,118" fill="#2a3036"/>'
            '<ellipse cx="150" cy="98" rx="14" ry="7" fill="#17191c"/>'
            '<polygon points="170,140 250,100 250,150 170,190" fill="#7f8e9a"/>'
        )
    elif kind == 'plate':
        body = (
            '<polygon points="60,120 160,70 270,110 170,165" fill="#c9d4dc"/>'
            '<polygon points="60,120 170,165 170,180 60,135" fill="#8fa0ad"/>'
            '<polygon points="170,165 270,110 270,125 170,180" fill="#6e7d89"/>'
            '<ellipse cx="110" cy="112" rx="11" ry="5" fill="#2a3036"/>'
            '<ellipse cx="160" cy="92" rx="11" ry="5" fill="#2a3036"/>'
            '<ellipse cx="170" cy="140" rx="11" ry="5" fill="#2a3036"/>'
            '<ellipse cx="222" cy="118" rx="11" ry="5" fill="#2a3036"/>'
        )
    elif kind == 'cube':
        body = (
            '<polygon points="160,50 240,90 160,130 80,90" fill="#c9d4dc"/>'
            '<polygon points="80,90 160,130 160,185 80,145" fill="#8fa0ad"/>'
            '<polygon points="160,130 240,90 240,145 160,185" fill="#6e7d89"/>'
        )
    elif kind == 'cylinder':
        body = (
            '<path d="M100 70 L100 140 A60 22 0 0 0 220 140 L220 70 Z" fill="#7f8e9a"/>'
            '<ellipse cx="160" cy="70" rx="60" ry="22" fill="#c9d4dc"/>'
            '<ellipse cx="160" cy="70" rx="22" ry="8" fill="#2a3036"/>'
            '<path d="M100 70 L100 140 A60 22 0 0 0 160 162 L160 92 A60 22 0 0 1 100 70Z" fill="#9aa9b5" opacity=".55"/>'
        )
    elif kind == 'sketch':
        body = (
            '<rect x="70" y="50" width="170" height="100" fill="none" stroke="#2ec4c6" stroke-width="2.5"/>'
            '<circle cx="155" cy="100" r="30" fill="none" stroke="#2ec4c6" stroke-width="2.5"/>'
            '<path d="M70 50 L240 50 M70 150 L240 150" stroke="#2ec4c655" stroke-width="1" stroke-dasharray="4 4"/>'
            '<circle cx="70" cy="50" r="3.5" fill="#ff8a3d"/><circle cx="240" cy="150" r="3.5" fill="#ff8a3d"/>'
        )
    elif kind == 'scan':
        dots = ''
        import math
        for i in range(260):
            a = i * 2.399
            r = 20 + (i % 50) * 1.6
            x = 160 + math.cos(a) * r * 1.5
            y = 100 + math.sin(a) * r * 0.7
            dots += '<circle cx="%.1f" cy="%.1f" r="1.5" fill="#9fd9da" opacity="%.2f"/>' % (x, y, 0.35 + (i % 7) / 12)
        body = dots
    else:  # placeholder (no thumbnail yet)
        body = (
            '<g fill="none" stroke="#4b535b" stroke-width="2" stroke-linejoin="round">'
            '<polygon points="160,62 208,86 160,110 112,86"/><polygon points="112,86 160,110 160,150 112,126"/><polygon points="160,110 208,86 208,126 160,150"/></g>'
        )
    return head + body + '</svg>'


# (name, location, when, kind, current)
PROJECTS = [
    ('Wall bracket', 'Browser storage / projects / p-4c1e', 'Today 6:02 PM', 'bracket', True),
    ('Drone plate', 'Browser storage / projects / p-91ab', 'Today 3:40 PM', 'plate', False),
    ('Spacer ring', 'Browser storage / projects / p-27d0', 'Yesterday', 'cylinder', False),
    ('Logo cut', 'Browser storage / projects / p-b6f2', 'Dec 7', 'sketch', False),
    ('Test cube', 'Browser storage / projects / p-0e58', 'Dec 5', 'cube', False),
    ('Bust scan', 'Browser storage / projects / p-d3a9', 'Dec 2', 'scan', False),
    ('Imported part', 'Browser storage / projects / p-5a77', 'Nov 30', 'none', False),
]


def card(i, p, w, th, inner=False):
    name, loc, when, kind, cur = p
    badge = '<div class="badge">Open now</div>' if cur else ''
    del_style = 'width:44px;height:44px;border-radius:10px' if inner else 'width:28px;height:28px'
    del_btn = '<div class="del" style="%s" title="Delete %s">%s</div>' % (del_style, name, ICON['trash'])
    return (
        '<div class="card%s" style="width:%dpx">' % (' cur' if cur else '', w)
        + '<div class="thumb" style="height:%dpx">%s%s%s</div>' % (th, art(kind, i), badge, del_btn)
        + '<div class="info"><div class="name">%s</div><div class="loc">%s<span>%s</span></div><div class="when">Edited %s</div></div></div>'
        % (name, ICON['folder'], loc, when)
    )


def newtile(w, h):
    return '<div class="card newtile" style="width:%dpx;height:%dpx"><div class="plus">%s</div>New project</div>' % (w, h, ICON['plus'])


def page(w, h, body):
    return '<!doctype html><html><head><meta charset="utf-8"><style>%s body{width:%dpx;height:%dpx}</style></head><body>%s</body></html>' % (CSS, w, h, body)


def write(name, html):
    with open(os.path.join(HERE, name + '.html'), 'w', encoding='utf-8', newline='\n') as f:
        f.write(html)
    print('wrote', name)


# ---------- inner screen: 752 x 835, crease at x = 376 ----------
def inner_list(with_dialog, delete_confirm=False):
    cw, th = 344, 215
    cells = [card(i, p, cw, th, inner=True) for i, p in enumerate(PROJECTS[:5])] + [newtile(cw, 80)]
    # left column x 16..360, right column x 392..736: every card sits wholly in one half, 16 px from the crease
    body = '<div class="crease"></div>'
    body += (
        '<div class="hd" style="padding:12px 16px">'
        '<div class="back" style="min-height:44px;padding:0 12px 0 8px">%s<span>Back<small> &middot; Wall bracket</small></span></div>'
        '<div class="title" style="font-size:17px">Projects</div><div class="sp"></div>'
        '<div class="pri" style="min-height:44px;padding:0 14px 0 10px" data-testid="project-new">%s New project</div></div>'
    ) % (ICON['back'], ICON['plus'])
    # the New project button sits wholly right of the crease; Back and the title sit wholly left of it
    body += '<div class="grid" style="left:16px;top:72px;width:720px;grid-template-columns:344px 344px;column-gap:32px;row-gap:14px">' + ''.join(cells) + '</div>'
    body += '<div class="foot" style="bottom:0;height:34px;padding:0 16px;background:linear-gradient(#17191c00,#17191cf0 60%%)">%s Stored on this device. Export .3da to keep a copy.</div>' % ICON['device']
    if with_dialog:
        body += '<div class="dim"></div>'
        body += (
            '<div class="dlg" style="left:16px;top:84px;width:344px">'
            '<h2>New project</h2>'
            '<div class="field"><label>Project name</label><div class="input" style="min-height:44px">Untitled project<span class="caret"></span></div></div>'
            '<div class="hint">Saved to Browser storage / projects. Opens as a blank Sketch project.</div>'
            '<div class="acts"><div class="sec" style="min-height:44px">Cancel</div><div class="pri" style="min-height:44px">Create</div></div></div>'
        )
        body += '<div class="note" style="left:392px;top:90px"><b>1</b>The dialog stays in the left half of the fold; the keyboard opens below it.</div>'
    elif delete_confirm:
        body += '<div class="dim"></div>'
        body += (
            '<div class="dlg" style="left:16px;top:84px;width:344px">'
            '<h2>Delete project?</h2>'
            '<div class="body">Permanently delete &ldquo;Drone plate&rdquo; from this device?</div>'
            '<div class="hint">This cannot be undone. Export .3da first to keep a copy.</div>'
            '<div class="acts"><div class="sec" style="min-height:44px">Cancel</div><div class="danger" style="min-height:44px">Delete</div></div></div>'
        )
        body += '<div class="note" style="left:392px;top:90px"><b>1</b>44 px trash icon on each card; confirmation names the project and stays left of the crease.</div>'
    return page(752, 835, body)


# ---------- desktop: 1280 x 720 ----------
def desktop_list(with_dialog, delete_confirm=False):
    cw, th = 289, 181
    cells = [card(i, p, cw, th, inner=False) for i, p in enumerate(PROJECTS)] + [newtile(cw, 262)]
    body = (
        '<div class="hd" style="padding:16px 32px">'
        '<div class="back" style="min-height:32px;padding:0 12px 0 8px">%s<span>Back<small> &middot; Wall bracket</small></span></div>'
        '<div class="title" style="font-size:18px">Projects</div><div class="sp"></div>'
        '<div class="pri" style="min-height:32px;padding:0 16px 0 12px">%s New project</div></div>'
    ) % (ICON['back'], ICON['plus'])
    body += '<div class="grid" style="left:32px;top:72px;width:1216px;grid-template-columns:repeat(4,289px);column-gap:20px;row-gap:16px">' + ''.join(cells) + '</div>'
    body += '<div class="foot" style="bottom:0;height:34px;padding:0 32px;background:linear-gradient(#17191c00,#17191cf0 60%%)">%s Stored on this device (browser storage). Export .3da to keep a copy.</div>' % ICON['device']
    if with_dialog:
        body += '<div class="dim"></div>'
        body += (
            '<div class="dlg" style="left:430px;top:200px;width:420px">'
            '<h2>New project</h2>'
            '<div class="field"><label>Project name</label><div class="input" style="min-height:32px">Untitled project<span class="caret"></span></div></div>'
            '<div class="hint">Saved to Browser storage / projects. Opens as a blank Sketch project. Enter creates, Esc cancels.</div>'
            '<div class="acts" style="justify-content:flex-end"><div class="sec" style="min-height:32px;flex:none;padding:0 16px">Cancel</div><div class="pri" style="min-height:32px;flex:none;padding:0 20px">Create</div></div></div>'
        )
    elif delete_confirm:
        body += '<div class="dim"></div>'
        body += (
            '<div class="dlg" style="left:430px;top:210px;width:420px">'
            '<h2>Delete project?</h2>'
            '<div class="body">Permanently delete &ldquo;Drone plate&rdquo; from this device?</div>'
            '<div class="hint">This cannot be undone. Export .3da first to keep a copy.</div>'
            '<div class="acts" style="justify-content:flex-end"><div class="sec" style="min-height:32px;flex:none;padding:0 16px">Cancel</div><div class="danger" style="min-height:32px;flex:none;padding:0 20px">Delete</div></div></div>'
        )
    return page(1280, 720, body)


write('proj-01-list-inner', inner_list(False))
write('proj-02-new-inner', inner_list(True))
write('proj-03-list-desktop', desktop_list(False))
write('proj-04-new-desktop', desktop_list(True))
write('proj-05-delete-desktop', desktop_list(False, delete_confirm=True))
write('proj-06-delete-inner', inner_list(False, delete_confirm=True))
