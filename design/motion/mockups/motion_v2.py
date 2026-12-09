# Planned motion basics (desktop 1280 x 720, design only, nothing built): playback timeline, joints (Fixed, Revolute, Slider), pose and keys.
# The 3D view keeps today's flat look. Joint and motion data are not in the document yet (guess, see DESIGN.md §15).
# Usage: python motion_v2.py, then python ../../mockup-kit/render_v2.py --size 1280x720 --scale 1 motion-0*.html
import math, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'mockup-kit'))
from sketch_tools_kit import *  # noqa: F401,F403
from desktop_kit import part_svg, proj, box, OBLIQUE, TRIAD, LIT_BG, left_rail_live, right_rail_live, right_slider  # noqa: F401

TQ, OR, TXT = '#2ec4c6', '#ff8a3d', '#e9ecef'
OFF = ('Revolve', 'Fillet', 'Chamfer', 'Hole', 'Shell', 'Boolean', 'Pattern')
S, C = 3.0, (640, 270)
PIV = (0, 20, 12)  # hinge pin: along X through the back top edge of the base


def rot_x(solid, th, piv):
    c, s = math.cos(math.radians(th)), math.sin(math.radians(th))
    r = lambda p: (p[0], piv[1] + (p[1] - piv[1]) * c - (p[2] - piv[2]) * s, piv[2] + (p[1] - piv[1]) * s + (p[2] - piv[2]) * c)
    rn = lambda n: (n[0], n[1] * c - n[2] * s, n[1] * s + n[2] * c)
    return [([r(p) for p in ps], rn(n)) for ps, n in solid]


def shift(solid, d):
    return [([(p[0] + d[0], p[1] + d[1], p[2] + d[2]) for p in ps], n) for ps, n in solid]


BASE = box(-40, -25, 0, 40, 25, 12)
ARM = box(-30, 14, 12, 30, 26, 62)   # rotates about PIV; 0 deg = standing up


def scene(arm_deg, travel, ghosts=(), sel=None):
    out = [part_svg('flat', cam=OBLIQUE, s=S, c=C, solids=[BASE, shift(box(-8, -16, 12, 8, 2, 22), (travel, 0, 0)), rot_x(ARM, arm_deg, PIV)])]
    for g in ghosts:
        out.append(part_svg('flat', cam=OBLIQUE, s=S, c=C, solids=[rot_x(ARM, g, PIV)], ghost=True, grid=False))
    return ''.join(out)


def p2(p):
    x, y, _ = proj(p, OBLIQUE, S, C)
    return x, y


def line3(a, b, st):
    (x0, y0), (x1, y1) = p2(a), p2(b)
    return f'<path d="M{x0:.1f} {y0:.1f}L{x1:.1f} {y1:.1f}" {st}/>'


svg = lambda *p: f'<svg style="position:absolute;left:0;top:0" width="{W}" height="{H}" fill="none" stroke-linecap="round" stroke-linejoin="round">{"".join(p)}</svg>'
hinge_axis = svg(line3((-52, PIV[1], PIV[2]), (52, PIV[1], PIV[2]), f'stroke="{OR}" stroke-width="2.4" stroke-dasharray="9 5"'),
                 f'<circle cx="{p2(PIV)[0]:.1f}" cy="{p2(PIV)[1]:.1f}" r="6" fill="#1b1e21" stroke="{OR}" stroke-width="2.4"/>')


def arc_pts(t0, t1, rad=44):
    return [(0, PIV[1] - rad * math.sin(math.radians(t0 + (t1 - t0) * k / 20)), PIV[2] + rad * math.cos(math.radians(t0 + (t1 - t0) * k / 20))) for k in range(21)]


def rail_part(on=''):
    r = left_rail('part', on=on, off=OFF)
    return r


def with_btn(rail, html, before):
    return rail.replace(before, html + before, 1)


def trk_x(t):  # seconds -> px inside the track area (5 s = 500 px)
    return 150 + 100 * t


def diamond(x, y, on=True, c=TQ):
    return (f'<div style="position:absolute;left:{x - 6}px;top:{y - 6}px;width:12px;height:12px;transform:rotate(45deg);'
            f'background:{c if on else "var(--bg)"};border:2px solid {c};border-radius:2px"></div>')


def motion_panel(t=2.4):
    px = trk_x(t)
    ruler = ''.join(f'<div style="position:absolute;left:{trk_x(s)}px;top:6px;height:8px;border-left:1px solid #5d656c"></div>'
                    f'<div style="position:absolute;left:{trk_x(s) + 3}px;top:4px;font-size:10px;margin-top:-0px;color:var(--dim)">0:0{s}</div>' for s in range(6))
    tracks = ''
    for i, (name, val, keys) in enumerate((('Hinge 1 · angle', '50.0°', (0, 2.0, 5.0)), ('Slider 1 · travel', '14.0 mm', (0.5, 3.5)))):
        y = 44 + i * 34
        bar = f'<div style="position:absolute;left:{trk_x(keys[0])}px;width:{trk_x(keys[-1]) - trk_x(keys[0])}px;top:{y + 15}px;height:2px;background:#2ec4c655"></div>'
        tracks += (f'<div style="position:absolute;left:14px;top:{y + 8}px;font-size:12px;color:var(--txt)">{name}</div>' + bar
                   + ''.join(diamond(trk_x(k), y + 16) for k in keys)
                   + f'<div style="position:absolute;right:14px;top:{y + 8}px;font-size:12px;color:var(--txt)">{val}</div>')
    play = (f'<div style="position:absolute;left:{px}px;top:-18px;height:128px;border-left:2px solid {OR}"></div>'
            f'<div style="position:absolute;left:{px - 22}px;top:-36px;background:{OR};color:#0d1f20;font-size:10.5px;font-weight:800;border-radius:6px;padding:2px 5px">0:0{t:.1f}</div>')
    b = lambda k, on=False: (f'<div class="btn{" on" if on else ""}" style="width:34px;height:30px;display:inline-flex"><svg viewBox="0 0 24 24" style="width:18px;height:18px">{I[k]}</svg></div>')
    head = (f'<div style="position:absolute;left:14px;top:10px;display:flex;align-items:center;gap:6px"><b style="font-size:12.5px;margin-right:6px">Motion</b>'
            f'{b("step")}{b("pause", True)}{b("loop")}</div>')
    right = ('<div style="position:absolute;right:14px;top:12px;display:flex;align-items:center;gap:12px;font-size:12px;color:var(--dim)">'
             f'<span style="color:var(--txt)"><b>0:02.4</b> / 0:05.0</span>{seg(["0.5×", "1×", "2×"], "1×")}</div>')
    body = f'<div style="position:absolute;left:0;top:40px;right:0;height:110px"><div style="position:absolute;left:0;right:0;top:0">{ruler}</div>{tracks}{play}</div>'
    return f'<div class="panel" style="left:100px;top:{H - 64 - 168}px;width:760px;height:160px;padding:0">{head}{right}{body}</div>'


motion_btn = '<div class="btn on"><svg viewBox="0 0 24 24">' + I['play'] + '</svg>Motion</div>'
SEP = '<div class="spacer"></div><div class="sep"></div>'

# 01 playback timeline ----------------------------------------------------------------------------------------------
f1 = page2(scene(-50, 14, ghosts=(0, -85)), hinge_axis, chip(730, 215, f'Hinge 1 · <b style="color:{OR}">50.0°</b>'), motion_panel(),
           pill('Part 1 · <b>Motion</b> · playing 1× · Space plays or pauses'), with_btn(rail_part(), motion_btn, SEP), right_rail('part'), SLIDERS,
           cube_block(OBLIQUE, 'Persp'), tabs(),
           note(110, 70, 1, 'Motion is a bottom panel opened from the new Motion button; Space plays, Left / Right step 0.1 s, Home goes to 0:00.', 300),
           note(880, 90, 2, 'Dashed ghosts mark the first and last key poses of the hinge; the solid parts are the pose at the playhead.', 250),
           note(880, 250, 3, 'Keys (diamonds) sit on one track per joint; the line between keys is the in-between (guess: linear only at first).', 230))
write(HERE, 'motion-01-timeline-playback', f1)

# 02 joint dialog ---------------------------------------------------------------------------------------------------
joint_btn = '<div class="btn on"><svg viewBox="0 0 24 24">' + I['joint'] + '</svg>Joint</div>'
face_a = svg(line3((-40, 25, 12), (40, 25, 12), f'stroke="{TQ}" stroke-width="4"'))
face_b = svg(line3((-30, 14, 12), (30, 14, 12), f'stroke="{OR}" stroke-width="4"'))
angle = svg(f'<polyline points="{" ".join("%.1f,%.1f" % p2(p) for p in arc_pts(0, -35))}" stroke="{OR}" stroke-width="2"/>', line3(PIV, (0, PIV[1], PIV[2] + 56), 'stroke="#8b939b" stroke-width="1.2" stroke-dasharray="4 4"'))
dlg = dialog(srow('Type', ['Fixed', 'Revolute', 'Slider'], 'Revolute'), row('Part A', 'Base · edge 3', True), row('Part B', 'Arm · edge 1'),
             srow('Axis', ['Along edge', 'Pick…'], 'Along edge'), srow('Limits', ['Off', 'On'], 'On'), row('Min', '0.0', unit='°'), row('Max', '85.0', unit='°'),
             row('Pose now', '35.0', unit='°'))
f2 = page2(scene(-35, 0), face_a, face_b, hinge_axis, angle, chip(560, 240, f'<b style="color:{OR}">35.0°</b> of 85°'),
           pill('Part 1 · <b>Joint</b> · pick an edge or face on Part A, then on Part B · Enter ✓'), with_btn(rail_part(), joint_btn, SEP).replace('Features</div>', 'Features</div>'),
           right_rail('part'), SLIDERS, cube_block(OBLIQUE, 'Persp'), TRIAD, tabs(), dlg,
           note(340, 540, 1, 'Part A (teal) is the one that stays; Part B (orange) moves. The dashed orange line is the hinge pin, taken from the picked edge.', 300),
           note(790, 150, 2, 'Basics only: Fixed, Revolute (one angle), Slider (one distance). Ball, cylindrical and planar joints, gears and loops are later.', 300),
           note(790, 300, 3, 'Pose now is a live test: drag the arm in 3D or type an angle; it stops at the limits.', 260))
write(HERE, 'motion-02-joint-revolute', f2)

# 03 pose sliders + keys --------------------------------------------------------------------------------------------
def pose_row(name, kind, val, pct, key_here):
    return ('<div style="padding:8px 10px;border-top:1px solid var(--line)">'
            f'<div style="display:flex;justify-content:space-between;font-size:12.5px;color:var(--txt)"><span>{name}</span><span style="color:var(--dim);font-size:11px">{kind}</span></div>'
            '<div style="display:flex;align-items:center;gap:10px;margin-top:8px">'
            f'<div style="flex:1;height:6px;border-radius:3px;background:var(--bg);position:relative"><div style="width:{pct}%;height:6px;border-radius:3px;background:{TQ}"></div>'
            f'<div style="position:absolute;left:{pct}%;top:-5px;margin-left:-8px;width:16px;height:16px;border-radius:8px;background:#e9ecef"></div></div>'
            f'<div class="field act" style="min-width:74px">{val}</div>' + diamond(10, 0, key_here).replace('position:absolute', 'position:relative;flex:none;margin:0 6px') + '</div></div>')


joints = ('<div class="outl" style="display:block;left:84px;right:auto;top:62px;width:300px"><div class="oh">Joints · Part 1<span style="float:right;color:var(--dim);font-size:11px">pose at 0:02.4</span></div>'
          + pose_row('Hinge 1 · Revolute', 'Base ↔ Arm', '50.0°', 59, True) + pose_row('Slider 1 · Slider', 'Base ↔ Block', '14.0 mm', 47, False)
          + '<div style="padding:8px 10px;border-top:1px solid var(--line);font-size:11.5px;color:var(--dim)">+ Joint… · Reset pose</div></div>')
mini = ('<div class="panel" style="left:420px;top:600px;width:360px;padding:6px 10px;display:flex;align-items:center;gap:10px"><b style="font-size:12px">Motion</b>'
        f'<div class="btn on" style="width:30px;height:26px;display:inline-flex"><svg viewBox="0 0 24 24" style="width:16px;height:16px">{I["pause"]}</svg></div>'
        f'<div style="flex:1;height:4px;background:var(--bg);border-radius:2px;position:relative"><div style="width:48%;height:4px;background:{TQ};border-radius:2px"></div></div>'
        '<span style="font-size:11.5px"><b>0:02.4</b> / 0:05.0</span></div>')
f3 = page2(scene(-50, 14, ghosts=()), hinge_axis, chip(730, 215, f'Hinge 1 · <b style="color:{OR}">50.0°</b>'), joints, mini,
           pill('Part 1 · <b>Joints</b> · drag a slider to pose · ◆ stores a key at the playhead'), with_btn(rail_part('Features'), motion_btn.replace('btn on', 'btn'), SEP), right_rail('part'), SLIDERS,
           cube_block(OBLIQUE, 'Persp'), tabs(),
           note(400, 70, 1, 'Moving a slider only poses the model. The ◆ button stores a key at the playhead time (filled = a key exists at this time).', 300),
           note(140, 300, 2, 'With no keys the pose is just saved with the document (guess). The Motion panel collapses to this strip; Space still plays.', 240),
           note(140, 410, 3, 'The Features list is untouched: joints and keys are not rebuild steps (guess; ARCHITECTURE.md decides where they are stored).', 240))
write(HERE, 'motion-03-pose-and-keys', f3)

# 04 C04 Display-Scene & Time-Cursor foundation (Motion Mode C22-C25 stays not built) ---------------------------------
S4, C4 = 3.2, (660, 320)


def p4(p):
    x, y, _ = proj(p, OBLIQUE, S4, C4)
    return x, y


def line4(a, b, st):
    (x0, y0), (x1, y1) = p4(a), p4(b)
    return f'<path d="M{x0:.1f} {y0:.1f}L{x1:.1f} {y1:.1f}" {st}/>'


scene4 = (
    part_svg('lit', cam=OBLIQUE, s=S4, c=C4, solids=[BASE, shift(box(-8, -16, 12, 8, 2, 22), (8, 0, 0)), rot_x(ARM, -32, PIV)], grid=True)
    + part_svg('lit', cam=OBLIQUE, s=S4, c=C4, solids=[rot_x(ARM, 0, PIV)], ghost=True, grid=False)
)
arc4_pts = ' '.join(f'{p4(p)[0]:.1f},{p4(p)[1]:.1f}' for p in arc_pts(0, -32, rad=46))
ov4 = svg(
    line4((-50, PIV[1], PIV[2]), (50, PIV[1], PIV[2]), f'stroke="{OR}" stroke-width="2.2" stroke-dasharray="7 4"'),
    f'<polyline points="{arc4_pts}" stroke="{OR}" stroke-width="2.4"/>',
    f'<circle cx="{p4(PIV)[0]:.1f}" cy="{p4(PIV)[1]:.1f}" r="5.5" fill="#1b1e21" stroke="{OR}" stroke-width="2.2"/>',
)
c04_card = (
    '<div class="panel" style="left:84px;top:62px;width:274px;padding:10px 12px">'
    '<div class="ph">DisplayScene &middot; C04<span>flag: displaySceneCursor</span></div>'
    '<div style="font-size:11.5px;color:var(--dim);line-height:1.45">'
    '<div><b style="color:var(--tq)">Body 1</b> &middot; <code style="color:var(--txt)">meshRef #1</code> &middot; <code style="color:var(--txt)">visible=true</code></div>'
    '<div><b style="color:var(--tq)">Body 2</b> &middot; <code style="color:var(--txt)">Float32Array(16) mat4</code></div>'
    '<div style="margin-top:6px;padding:6px 8px;border-radius:8px;background:#14171a;border:1px solid var(--line);color:#d9dde1">'
    'Scrubbing mutates <code style="color:var(--tq)">mat4</code> in place:<br>'
    '<b>0</b> geometry rebuilds &middot; <b>0</b> React renders'
    '</div></div></div>'
)
c04_bar = (
    '<div class="panel" style="left:170px;bottom:62px;width:760px;padding:9px 14px;display:flex;align-items:center;gap:12px">'
    '<b style="font-size:12px;color:var(--txt);white-space:nowrap">TimeCursorStore</b>'
    f'<div class="btn" style="width:30px;height:26px;display:inline-flex"><svg viewBox="0 0 24 24" style="width:16px;height:16px">{I["play"]}</svg></div>'
    f'<div class="btn" style="width:30px;height:26px;display:inline-flex"><svg viewBox="0 0 24 24" style="width:16px;height:16px">{I["loop"]}</svg></div>'
    '<div style="flex:1;height:6px;border-radius:3px;background:var(--bg);position:relative;border:1px solid var(--line)">'
    f'<div style="width:32%;height:100%;background:{TQ};border-radius:3px"></div>'
    f'<div style="position:absolute;left:32%;top:-5px;margin-left:-7px;width:14px;height:14px;border-radius:7px;background:{OR};border:2px solid #14171a"></div>'
    '</div>'
    '<span style="font-size:11.5px;white-space:nowrap"><b>1.60 s</b> / 5.00 s &middot; 1&times;</span>'
    '<span style="font-size:10.5px;padding:2px 7px;border-radius:999px;background:#2ec4c61a;border:1px solid #2ec4c666;color:#7ee8ea;white-space:nowrap">0 undo &middot; 0 autosave</span>'
    '</div>'
)
f4 = page2(
    scene4,
    ov4,
    chip(740, 225, f'<b style="color:{OR}">mat4 transform</b> &middot; in-place (-32.0&deg;)'),
    c04_card,
    c04_bar,
    pill('Part 1 &middot; <b>C04 DisplayScene &amp; TimeCursor</b> &middot; scrubbing (0 rebuilds)'),
    left_rail_live('part', on=''),
    right_rail_live('part', on='Select'),
    right_slider('SNAP', 42, 'var(--or)'),
    cube_block(OBLIQUE, 'Persp'),
    TRIAD,
    tabs(),
    note(84, 244, 1, 'C04 foundation only (DisplayScene + TimeCursorStore). Motion Mode (C22&ndash;C25) stays not built.', 274),
    note(740, 340, 2, 'Dashed mesh = rest pose (t = 0.0 s). Dirty-flag loop ticks continuously only while playing.', 260),
    bg=LIT_BG,
)
write(HERE, 'motion-04-display-scene-cursor', f4)
