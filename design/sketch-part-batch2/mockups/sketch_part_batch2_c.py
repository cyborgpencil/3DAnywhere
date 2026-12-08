# Mockup generator for the sketch-part-batch2 REWRITE-SCOPE frames spb2-12..spb2-14 (designed now, not built until owner approval).
# spb2-12 sketches as Part inputs (Item 11), spb2-13 navigation presets in Settings (Item 13), spb2-14 Materials mode (Item 16).
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from spb2_kit import (  # noqa: E402
    BRACKET, CURSOR, EYE_OPEN, EYE_SLASH, H, I, LIT_BG, OBLIQUE, SLIDERS, TRIAD, W,
    chip, cube_block, left_rail_live, pg, pill, proj, right_rail_live, right_slider, sel_bar, tabs, write,
)
from spb2_kit import note  # noqa: E402
from desktop_kit import KEY, FILL_L, _norm, _rot, btn, grid_svg  # noqa: E402

EXTRA = '''
.banner{position:absolute;left:84px;bottom:50px;background:#3a4046;color:#d9dde1;border:1px solid #6b737a;border-radius:8px;padding:5px 11px;font-size:11.5px;font-weight:600;box-shadow:0 3px 10px #0008}
.note.hl{background:#ffb27a}
.tag.inp{border-color:#2ec4c688;color:var(--tq)}
.pchip.dimc{border-color:var(--line);color:var(--dim);display:inline-flex;align-items:center;gap:4px}
.hnt{font-size:11px;color:var(--dim);line-height:1.35;margin:-2px 0 2px 2px}
.btnrow{display:flex;gap:8px;margin-top:8px}
.gbtn,.pbtn{height:30px;border-radius:9px;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:600;padding:0 12px;white-space:nowrap}
.gbtn{border:1px solid var(--line);background:var(--bg);color:var(--txt)}
.pbtn{border:1px solid var(--tq);background:#2ec4c633;color:var(--tq)}
.seg3{display:flex;background:var(--bg);border-radius:9px;padding:2px;gap:2px}
.seg3 div{flex:1;text-align:center;padding:6px 0;font-size:12px;border-radius:7px;color:var(--dim)}
.seg3 .sel{background:var(--panel2);color:var(--tq);font-weight:700;box-shadow:inset 0 0 0 1px #2ec4c688}
.bt{width:100%;border-collapse:collapse;font-size:11.5px}
.bt td{padding:3px 4px;border-bottom:1px solid #343a40;vertical-align:top;line-height:1.3}
.bt td:first-child{color:var(--dim);width:104px;white-space:nowrap}
.bt td:last-child{color:var(--txt)}
.bt b{font-weight:600;color:#ffd166}
.src{font-size:10.5px;color:var(--dim);margin-top:6px}
.sw3{width:22px;height:22px;border-radius:6px;border:1px solid #0009;flex:none}
.sw3.on{box-shadow:0 0 0 2px var(--bg),0 0 0 4px var(--tq)}
.pc{font-size:11px;padding:3px 8px;border-radius:999px;background:#1b1e21;border:1px solid var(--line);color:var(--txt)}
.pc.on{border-color:var(--tq);background:#2ec4c622;color:var(--tq);font-weight:700}
.cdot{width:10px;height:10px;border-radius:5px;border:1px solid #000a;flex:none}
.sl{display:flex;align-items:center;gap:8px;margin:6px 0;font-size:12px;color:var(--dim)}
.sl .lb{width:68px}
.sl .tr{position:relative;flex:1;height:4px;border-radius:2px;background:#3a4046}
.sl .tr i{position:absolute;left:0;top:0;bottom:0;border-radius:2px;background:var(--tq)}
.sl .tr u{position:absolute;top:-6px;width:16px;height:16px;border-radius:8px;background:#e9ecef;border:2px solid var(--tq);margin-left:-8px}
.sl .vl{width:34px;text-align:right;color:var(--txt);font-size:11.5px}
.mddw{width:60px;font-size:11px;letter-spacing:-.5px;padding:0 2px 0 4px}
.note strong{font-weight:800}
.mddw i{border-width:3px}
.pickpill{position:absolute;left:368px;top:54px;padding:7px 14px;background:#262a2ed9;border:1px solid var(--tq);border-radius:14px;color:var(--tq);font-size:12px;font-weight:700;box-shadow:0 8px 24px #0008}
.pickpill span{color:var(--dim);font-weight:500;margin-left:8px}
.kbdl{display:inline-block;padding:0 4px;border:1px solid var(--line);border-bottom-width:2px;border-radius:4px;font-size:10.5px;background:var(--bg);margin:0 1px}
'''


def pgx(*parts, bg=LIT_BG):
    return pg(*parts, bg=bg).replace('</style>', EXTRA + '</style>', 1)


BANNER = '<div class="banner">Designed - not built yet (waits for owner approval)</div>'


def curve(pts3d, cam=OBLIQUE, s=3.4, c=(640, 400), stroke='#aeb6bd', sw=1.8, fill='none', dash='', dots=False, closed=True, op=1.0):
    q = [proj(p, cam, s, c) for p in pts3d]
    pstr = ' '.join(f'{x:.1f},{y:.1f}' for x, y, _ in q)
    da = f' stroke-dasharray="{dash}"' if dash else ''
    tag = 'polygon' if closed else 'polyline'
    d = ''.join(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="3.2" fill="{stroke}"/>' for x, y, _ in q) if dots else ''
    return f'<{tag} points="{pstr}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}" stroke-opacity="{op}"{da} stroke-linejoin="round"/>{d}'


def circ_wall(cx, cz, r, y=13, n=28):
    return [(cx + r * math.cos(2 * math.pi * k / n), y, cz + r * math.sin(2 * math.pi * k / n)) for k in range(n)]


def svg(*inner):
    return f'<svg style="position:absolute;inset:0" width="{W}" height="{H}">{"".join(inner)}</svg>'


# ---------------------------------------------------------------------------------------------------------
# spb2-12 (Item 11, REWRITE SCOPE): sketches as inputs of Part operations
# ---------------------------------------------------------------------------------------------------------
C12 = (655, 430)
S12 = 3.4
sk1 = [(-28, -18, 12), (28, -18, 12), (28, 8, 12), (-28, 8, 12)]
sk2_p1 = [(-26, 13, 26), (6, 13, 26), (6, 13, 52), (-26, 13, 52)]
sk2_p2 = circ_wall(24, 39, 8)
sk1_svg = curve(sk1, c=C12, stroke='#d9dde1', sw=2.6, fill='#d9dde118', dots=True) + curve(sk1, c=C12, stroke='#2ec4c6', sw=1, dash='3 4', op=.9)
sk2_svg = (
    curve(sk2_p1, c=C12, stroke='#2ec4c6', sw=2.6, fill='#2ec4c640')
    + curve(sk2_p2, c=C12, stroke='#aeb6bd', sw=1.6, fill='#aeb6bd14', op=.75, dash='5 4')
)
hx, hy, _ = proj((6, 13, 52), OBLIQUE, S12, C12)
cx0, cy0, _ = proj((-10, 13, 39), OBLIQUE, S12, C12)

ext12 = (
    '<div class="panel" style="left:86px;top:64px;width:250px;display:flex;flex-direction:column;gap:6px">'
    '<div class="row" style="margin:3px 0">Sketch<div class="field act" style="min-width:130px;display:flex;justify-content:space-between"><span>Sketch 2</span><span style="color:var(--dim)">&#9662;</span></div></div>'
    '<div class="hnt">Dropdown lists every sketch, hidden ones too.</div>'
    '<div class="row" style="margin:3px 0">Select<div class="seg"><div class="sel">Profiles</div><div>Edges</div><div>Faces</div></div></div>'
    '<div class="chipbar" style="margin:2px 0"><span style="font-size:11px;color:var(--dim);margin-right:2px">Inputs</span>'
    '<span class="pchip">Sk 2 - Profile 1</span>'
    f'<span class="pchip dimc">{EYE_SLASH.replace("15", "12")} Sk 3 - Profile 1</span></div>'
    '<div class="row" style="margin:3px 0">Depth<div class="field">12.00 <span class="sfx">mm</span></div></div>'
    '<div class="row" style="margin:3px 0">Direction<div style="display:flex;gap:6px;align-items:center"><div class="seg"><div class="sel">One side</div><div>Both</div></div><div class="field" style="min-width:0;padding:4px 8px">&#8645;</div></div></div>'
    '<div class="row" style="margin:3px 0">Operation<div class="seg"><div>New</div><div>Join</div><div class="sel">Cut</div><div>Intersect</div></div></div>'
    '<div class="dbtns" style="margin-top:6px"><div class="no">&#10007; Cancel</div><div class="ok">&#10003; OK</div></div>'
    '</div>'
)

outl12 = (
    '<div class="outl" style="bottom:auto;height:auto">'
    '<div class="oh"><span>Outliner</span><span style="color:var(--tq);font-size:11px;font-weight:600">Show all</span></div>'
    f'<div class="orow"><span class="eye">{EYE_OPEN}</span><span>Part 1</span><span class="tag">part</span></div>'
    f'<div class="orow" style="padding-left:20px"><span class="eye">{EYE_OPEN}</span><span>Bracket Body</span></div>'
    f'<div class="orow sel"><span class="eye">{EYE_OPEN}</span><span>Sketch 1</span><span class="tag">selected</span></div>'
    f'<div class="orow"><span class="eye">{EYE_OPEN}</span><span>Sketch 2</span><span class="tag inp">input</span></div>'
    f'<div class="orow dim"><span class="eye off">{EYE_SLASH}</span><span>Sketch 3</span><span class="tag hid">hidden</span></div>'
    '<div class="hnt" style="margin:2px 4px 0">Hidden Sketch 3 stays listed; click selects it, the eye shows it.</div>'
    '</div>'
)

write(HERE, 'spb2-12-sketches-as-part-inputs', pgx(
    __import__('desktop_kit').part_svg('lit', c=C12, s=S12, grid=True),
    svg(sk1_svg, sk2_svg),
    chip(int(hx) + 10, int(hy) - 40, 'Sketch 2 - Profile 1'),
    CURSOR.format(int(cx0), int(cy0)),
    sel_bar('Auto'),
    pill('Bracket &middot; <b>Part</b> &middot; Extrude &middot; sketches stay visible in Part mode'),
    left_rail_live('part', on='Extrude'),
    right_rail_live('part', on=''),
    outl12,
    ext12,
    cube_block(OBLIQUE, 'Persp'),
    TRIAD,
    tabs(active='Part 1', extra=('Sketch 1', 'Sketch 2')),
    BANNER,
    note(352, 100, 1, 'Part mode shows sketches (never auto-hidden). They hover turquoise and select in the viewport and in the Outliner.', 290),
    note(652, 100, 2, 'A selected sketch pre-fills the open operation\'s Sketch input (Extrude, Revolve, Split, later Hole points). Picking a profile or edge in the viewport while an operation is open binds it as an input; last pick wins.', 295),
    note(86, 462, 3, 'Hide (eye or context menu) only hides: the sketch stays listed and in the Sketch dropdown; hidden inputs show a dimmed chip. Consumed sketches auto-hide only on OK, never on Cancel.', 255),
    note(392, 566, 4, '<strong style="color:#7a1f00">Smaller first step</strong> keep sketches visible in Part mode and let Extrude/Cut take the selected sketch.', 275).replace('class="note"', 'class="note hl"'),
    note(682, 566, 5, '<strong style="color:#7a1f00">Why broad</strong> needs a selection model for sketch curves and profiles (hover, pick, sets) plus Part features that store sketch and profile inputs by reference.', 275).replace('class="note"', 'class="note hl"'),
))

# ---------------------------------------------------------------------------------------------------------
# spb2-13 (Item 13): navigation presets in Settings
# ---------------------------------------------------------------------------------------------------------
BIND_BLENDER = (
    ('Orbit', 'MMB drag (Alt+Left drag when emulating)'),
    ('Pan', 'Shift+MMB drag; Ctrl+Numpad 4/6/8/2'),
    ('Zoom', 'Wheel; Ctrl+MMB drag; Numpad + / -'),
    ('Zoom to cursor', 'Off (Blender default); On zooms at the pointer'),
    ('Fit all', 'Home; view selected Numpad .'),
    ('Views', 'Numpad 1/3/7 Front/Right/Top; +Ctrl opposite'),
    ('Orbit step', 'Numpad 2/4/6/8 = 15&deg;'),
    ('Persp / Ortho', 'Numpad 5'),
    ('Select', 'Left click; left drag on empty never orbits'),
)
rows13 = ''.join(f'<tr><td>{a}</td><td>{b}</td></tr>' for a, b in BIND_BLENDER)
settings13 = (
    '<div class="panel" style="right:84px;top:52px;width:440px;display:flex;flex-direction:column;gap:6px">'
    '<div class="mlabel" style="margin:2px 0 0 2px">Navigation</div>'
    '<div class="seg3"><div>Default</div><div>Mobile</div><div class="sel">Blender</div></div>'
    '<div class="btnrow" style="margin-top:2px"><div class="gbtn">Save current as Default</div><div class="gbtn">Reset</div></div>'
    f'<table class="bt" style="margin-top:4px">{rows13}</table>'
    '<div class="toggle-row" style="padding:4px 6px"><span style="font-size:11.5px">Emulate 3 button mouse</span><span class="sw"><i></i></span></div>'
    '<div class="src">Source: Blender Manual, 3D Viewport &gt; Navigate (docs.blender.org)</div>'
    '</div>'
)
preview13 = (
    '<div class="panel" style="left:468px;top:102px;width:240px;display:flex;flex-direction:column;gap:6px">'
    '<div style="display:inline-flex;align-self:flex-start;align-items:center;gap:6px;padding:5px 10px;border-radius:999px;border:1px solid var(--tq);background:#2ec4c622;color:var(--tq);font-weight:700;font-size:12px">'
    f'{EYE_OPEN} Preview in viewport</div>'
    '<div class="hnt" style="margin:0">Blender bindings are live on the canvas while Settings is open. Esc or closing Settings reverts.</div>'
    '<div class="btnrow" style="margin-top:2px"><div class="gbtn">Revert</div><div class="pbtn" style="flex:1">Use Blender</div></div>'
    '</div>'
)
write(HERE, 'spb2-13-navigation-presets-settings', pgx(
    __import__('desktop_kit').part_svg('lit', c=(545, 465), s=3.0, grid=True),
    sel_bar('Auto'),
    pill('Bracket &middot; <b>Part</b> &middot; previewing Blender navigation (not saved)'),
    left_rail_live('part', on=''),
    right_rail_live('part', on='Settings'),
    cube_block(OBLIQUE, 'Persp'),
    TRIAD,
    tabs(active='Part 1', extra=('Sketch 1',)),
    settings13,
    preview13,
    BANNER,
    note(86, 70, 1, 'Settings &gt; Navigation: presets <strong>Default | Mobile | Blender</strong>. Selecting one shows its bindings; <strong>Save current as Default</strong> overwrites the Default slot, <strong>Reset</strong> restores the highlighted preset.', 240),
    note(86, 196, 2, 'Blender (manual): Orbit MMB drag. Pan Shift+MMB. Zoom wheel or Ctrl+MMB. Numpad 1/3/7 Front/Right/Top, +Ctrl opposite. Numpad 2/4/6/8 orbit 15&deg;, Ctrl+Numpad 4/6/8/2 pan. Numpad 5 Persp/Ortho. Home fit all, Numpad . view selected.', 240),
    note(86, 346, 3, 'Default = today: middle-drag orbit, Shift+middle pan, wheel zoom at pointer, left-drag on empty never orbits. Mobile (guess): 1 finger select/tool, 2-finger drag pan, pinch zoom, 3-finger drag orbit, no roll.', 240),
    note(392, 574, 4, 'Preview in viewport: the highlighted preset is live on the canvas only while Settings is open; <strong>Use</strong> saves it.', 330),
))

# ---------------------------------------------------------------------------------------------------------
# spb2-14 (Item 16): Materials mode
# ---------------------------------------------------------------------------------------------------------
I.update(
    assign='<path d="M5 12l6-7 8 8-7 6z"/><path d="M19 15c1.6 2 1.6 3.2 0 4.2-1.6-1-1.6-2.2 0-4.2z"/><path d="M3 21h7"/>',
    presets='<circle cx="7" cy="7" r="3"/><circle cx="17" cy="7" r="3"/><circle cx="7" cy="17" r="3"/><circle cx="17" cy="17" r="3"/>',
    appearance='<circle cx="12" cy="12" r="8"/><path d="M8 9.5a5 5 0 0 1 4-3.2"/>',
    clear='<circle cx="12" cy="12" r="8"/><path d="M6.5 17.5L17.5 6.5"/>',
)
mat_rail = (
    '<div class="rail l"><div class="mlabel">Mode</div><div class="mdd mddw">Materials<i></i></div>'
    + btn('assign', 'Assign', 'on') + btn('presets', 'Presets') + btn('appearance', 'Appearance') + btn('clear', 'Clear')
    + '<div class="spacer"></div><div class="sep"></div>' + btn('feat', 'Features') + '</div>'
)
mode_menu = (
    '<div class="cmenu" style="left:80px;top:34px;width:176px">'
    '<div>Sketch<span>Alt+1</span></div><div>Part<span>Alt+2</span></div>'
    '<div class="hov">Materials<span style="color:var(--tq)">&#10003;</span></div>'
    '<div>CAM<span>Alt+6</span></div></div>'
)
ALU, BRASS = (176, 183, 191), (216, 176, 74)


def tinted_part(colors, sel_idx=(), cam=OBLIQUE, s=3.4, c=(650, 440)):
    out = [grid_svg('lit', cam, s, c)]
    out.append('<defs><filter id="cs" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="9"/></filter>'
               '<linearGradient id="spec" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".5"/><stop offset=".6" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>')
    xs = [p[0] for ps, _ in BRACKET[0] for p in ps]
    ys = [p[1] for ps, _ in BRACKET[0] for p in ps]
    fp = [(min(xs) - 3, min(ys) - 1), (max(xs) + 1, min(ys) - 1), (max(xs) + 1, max(ys) + 5), (min(xs) - 3, max(ys) + 5)]
    q = [proj((x - 2, y + 3, 0), cam, s, c) for x, y in fp]
    out.append(f'<polygon points="{" ".join(f"{x:.1f},{y:.1f}" for x, y, _ in q)}" fill="#000" opacity=".5" filter="url(#cs)"/>')
    faces = []
    for i, b in enumerate(BRACKET):
        for ps, n in b:
            if _rot(n, cam)[1] >= -0.02:
                continue
            qq = [proj(p, cam, s, c) for p in ps]
            faces.append((sum(t[2] for t in qq) / 4, qq, n, i))
    faces.sort(key=lambda f: -f[0])
    k, f = _norm(KEY), _norm(FILL_L)
    for _, qq, n, i in faces:
        lam = max(0, sum(a * b for a, b in zip(n, k))) * .55 + max(0, sum(a * b for a, b in zip(n, f))) * .22
        v = min(1, lam + .22 + .10 * n[2])
        col = '#%02x%02x%02x' % tuple(min(255, int(b * (.42 + .58 * v) * 1.08)) for b in colors[i])
        pts = ' '.join(f'{x:.1f},{y:.1f}' for x, y, _ in qq)
        sel = i in sel_idx
        out.append(f'<polygon points="{pts}" fill="{col}" stroke="{"#2ec4c6" if sel else "#22272b"}" stroke-width="{2 if sel else 1.1}" stroke-opacity="{1 if sel else .75}" stroke-linejoin="round"/>')
        out.append(f'<polygon points="{pts}" fill="url(#spec)" opacity=".25"/>')
    return f'<svg style="position:absolute;left:0;top:0" width="{W}" height="{H}">{"".join(out)}</svg>'


sw_cols = ['#B0B7BF', '#D8B04A', '#8E959C', '#C9703A', '#C8A27A', '#2F3B52', '#C0463D', '#3F8F5A']
swatches = ''.join(f'<div class="sw3{" on" if i == 0 else ""}" style="background:{c}"></div>' for i, c in enumerate(sw_cols))
presets = ''.join(f'<span class="pc{" on" if p == "Aluminum" else ""}">{p}</span>' for p in ('Steel', 'Aluminum', 'Brass', 'Wood', 'ABS', 'Acrylic', 'MDF', 'Foam'))
mat_card = (
    '<div class="panel" style="left:86px;top:176px;width:274px;display:flex;flex-direction:column;gap:4px">'
    '<div class="mlabel" style="margin:0 0 2px 2px">Color</div>'
    f'<div style="display:flex;gap:4px;flex-wrap:wrap;padding:2px 3px 4px">{swatches}</div>'
    '<div class="row" style="margin:4px 0">Custom<div class="field" style="min-width:120px;display:flex;align-items:center;gap:8px;text-align:left"><span class="sw3" style="width:14px;height:14px;background:#B0B7BF"></span>#B0B7BF</div></div>'
    '<div class="mlabel" style="margin:6px 0 2px 2px">Preset</div>'
    f'<div class="chipbar" style="gap:5px;padding:0 2px">{presets}</div>'
    '<div class="mlabel" style="margin:8px 0 0 2px">Basic appearance</div>'
    '<div class="sl"><span class="lb">Roughness</span><div class="tr"><i style="width:35%"></i><u style="left:35%"></u></div><span class="vl">0.35</span></div>'
    '<div class="sl"><span class="lb">Metalness</span><div class="tr"><i style="width:100%"></i><u style="left:100%"></u></div><span class="vl">1.00</span></div>'
    '<div class="dbtns" style="margin-top:6px"><div class="no">&#10007; Cancel</div><div class="ok">&#10003; OK</div></div>'
    '</div>'
)
outl14 = (
    '<div class="outl" style="bottom:auto;height:auto">'
    '<div class="oh"><span>Outliner</span><span style="color:var(--tq);font-size:11px;font-weight:600">Show all</span></div>'
    f'<div class="orow"><span class="eye">{EYE_OPEN}</span><span>Part 1</span></div>'
    f'<div class="orow sel" style="padding-left:20px"><span class="eye">{EYE_OPEN}</span><span class="cdot" style="background:#B0B7BF"></span><span>Base plate</span><span class="tag">Aluminum</span></div>'
    f'<div class="orow" style="padding-left:20px"><span class="eye">{EYE_OPEN}</span><span class="cdot" style="background:#D8B04A"></span><span>Back wall</span><span class="tag">Brass</span></div>'
    '</div>'
)
write(HERE, 'spb2-14-materials-mode', pgx(
    tinted_part([ALU, BRASS], sel_idx=(0,)),
    '<div class="pickpill">Pick bodies<span>1 selected</span></div>',
    pill('Bracket &middot; <b>Materials</b> &middot; Assign &middot; color and basic preset per body'),
    mat_rail,
    mat_card,
    right_rail_live('part', on='Select'),
    outl14,
    cube_block(OBLIQUE, 'Persp'),
    TRIAD,
    tabs(active='Part 1', extra=('Sketch 1',)),
    mode_menu,
    BANNER,
    note(392, 100, 1, 'Mode drop-down lists built modes plus <strong>Materials</strong>. Materials assigns only color and a basic preset (roughness, metalness) to bodies, stored as a body style; no physics.', 270),
    note(672, 100, 2, 'Assign is one undo step. The Outliner shows a color dot per body. The same style shows in Part and CAM views. Export keeps color in 3MF only (guess).', 270),
    note(392, 580, 3, '<strong style="color:#7a1f00">Why broad</strong> new mode registry entry, a per-body style in the document model (schema bump), and renderer materials per body.', 330).replace('class="note"', 'class="note hl"'),
))
