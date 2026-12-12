"""Generates view-cube-02..05 HTML mockups for View Cube Snap Temp Grid."""
import math
import os

HERE = os.path.dirname(os.path.abspath(__file__))


def _norm(v):
    length = math.hypot(*v) or 1.0
    return (v[0] / length, v[1] / length, v[2] / length)


def _dot(a, b):
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def _cross(a, b):
    return (
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    )


def camera_basis(from_dir, up_hint=(0.0, 0.0, 1.0)):
    f = _norm(from_dir)
    look = (-f[0], -f[1], -f[2])
    r_raw = _cross(look, up_hint)
    if math.hypot(*r_raw) < 1e-6:
        r_raw = _cross(look, (0.0, 1.0, 0.0))
    r = _norm(r_raw)
    u = _norm(_cross(r, look))
    return r, u, f


def project_pt(p, basis, scale, cx, cy):
    r, u, _ = basis
    return cx + _dot(p, r) * scale, cy - _dot(p, u) * scale


def pts_str(ps, basis, scale, cx, cy):
    return " ".join(
        f"{x:.1f},{y:.1f}" for x, y in (project_pt(p, basis, scale, cx, cy) for p in ps)
    )


def box_faces(x0, y0, z0, x1, y1, z1):
    def v(i, j, k):
        return ((x0, x1)[i], (y0, y1)[j], (z0, z1)[k])

    return {
        "front": ([v(0, 0, 0), v(1, 0, 0), v(1, 0, 1), v(0, 0, 1)], (0, -1, 0)),
        "back": ([v(1, 1, 0), v(0, 1, 0), v(0, 1, 1), v(1, 1, 1)], (0, 1, 0)),
        "right": ([v(1, 0, 0), v(1, 1, 0), v(1, 1, 1), v(1, 0, 1)], (1, 0, 0)),
        "left": ([v(0, 1, 0), v(0, 0, 0), v(0, 0, 1), v(0, 1, 1)], (-1, 0, 0)),
        "top": ([v(0, 0, 1), v(1, 0, 1), v(1, 1, 1), v(0, 1, 1)], (0, 0, 1)),
        "bottom": ([v(0, 1, 0), v(1, 1, 0), v(1, 0, 0), v(0, 0, 0)], (0, 0, -1)),
    }


def shade_face(n):
    k = _norm((0.25, -0.45, 0.86))
    f = _norm((-0.75, -0.35, 0.2))
    lam = max(0.0, _dot(n, k)) * 0.55 + max(0.0, _dot(n, f)) * 0.22
    val = min(1.0, lam + 0.24 + 0.10 * n[2])
    rgb = tuple(int(c * (0.44 + 0.56 * val)) for c in (200, 206, 212))
    return f"#{rgb[0]:02x}{rgb[1]:02x}{rgb[2]:02x}"


def render_grid_plane(basis, scale, cx, cy, axis_mode, color_minor, color_major, opacity_mul=1.0):
    lines = []
    extent = 160
    step = 20
    for i in range(-extent // step, extent // step + 1):
        coord = i * step
        major = abs(coord) % 60 == 0
        if axis_mode == "xy":
            a1, b1 = (coord, -extent, 0), (coord, extent, 0)
            a2, b2 = (-extent, coord, 0), (extent, coord, 0)
        elif axis_mode == "xz":
            a1, b1 = (coord, 0, -extent), (coord, 0, extent)
            a2, b2 = (-extent, 0, coord), (extent, 0, coord)
        else:  # yz
            a1, b1 = (0, coord, -extent), (0, coord, extent)
            a2, b2 = (0, -extent, coord), (0, extent, coord)
        stroke = color_major if major else color_minor
        op = (0.62 if major else 0.34) * opacity_mul
        w = 1.2 if major else 0.8
        for p0, p1 in ((a1, b1), (a2, b2)):
            x0, y0 = project_pt(p0, basis, scale, cx, cy)
            x1, y1 = project_pt(p1, basis, scale, cx, cy)
            if abs(x1 - x0) + abs(y1 - y0) < 1.0:
                continue
            lines.append(
                f'<line x1="{x0:.1f}" y1="{y0:.1f}" x2="{x1:.1f}" y2="{y1:.1f}" '
                f'stroke="{stroke}" stroke-width="{w}" stroke-opacity="{op:.2f}"/>'
            )
    return "\n".join(lines)


def render_axes(basis, scale, cx, cy, show_z=True):
    out = []
    axes = [
        ((-170, 0, 0), (170, 0, 0), "#e5534b"),
        ((0, -170, 0), (0, 170, 0), "#57ab5a"),
    ]
    if show_z:
        axes.append(((0, 0, -120), (0, 0, 120), "#539bf5"))
    for p0, p1, col in axes:
        x0, y0 = project_pt(p0, basis, scale, cx, cy)
        x1, y1 = project_pt(p1, basis, scale, cx, cy)
        if abs(x1 - x0) + abs(y1 - y0) >= 2.0:
            out.append(
                f'<line x1="{x0:.1f}" y1="{y0:.1f}" x2="{x1:.1f}" y2="{y1:.1f}" '
                f'stroke="{col}" stroke-width="1.6" stroke-opacity="0.82"/>'
            )
    ox, oy = project_pt((0, 0, 0), basis, scale, cx, cy)
    out.append(
        f'<circle cx="{ox:.1f}" cy="{oy:.1f}" r="4.5" fill="none" stroke="#ffd166" stroke-width="1.8"/>'
    )
    return "\n".join(out)


def render_l_bracket(basis, scale, cx, cy):
    out = []
    # Base plate + upright back wall (centered around origin)
    parts = [
        ("base", (-50, -35, 0, 50, 35, 12)),
        ("wall", (-50, 23, 12, 50, 35, 82)),
    ]
    all_faces = []
    for _, bounds in parts:
        for fname, (ps, n) in box_faces(*bounds).items():
            if _dot(n, basis[2]) <= 0.02:
                continue
            depth = sum(_dot(p, basis[2]) for p in ps) / 4.0
            all_faces.append((depth, ps, n))
    all_faces.sort(key=lambda item: item[0])
    for _, ps, n in all_faces:
        out.append(
            f'<polygon points="{pts_str(ps, basis, scale, cx, cy)}" '
            f'fill="{shade_face(n)}" stroke="#22272b" stroke-opacity="0.85" stroke-width="1.3" stroke-linejoin="round"/>'
        )
    # Mounting hole rings when visible on front or top
    if _dot((0, 0, 1), basis[2]) > 0.15:
        hole = [
            (-22 + 9 * math.cos(t), -8 + 9 * math.sin(t), 12.1)
            for t in (i * math.pi / 16 for i in range(32))
        ]
        hole2 = [
            (22 + 9 * math.cos(t), -8 + 9 * math.sin(t), 12.1)
            for t in (i * math.pi / 16 for i in range(32))
        ]
        for h in (hole, hole2):
            out.append(
                f'<polygon points="{pts_str(h, basis, scale, cx, cy)}" fill="#5c6369" stroke="#22272b" stroke-width="1.1"/>'
            )
    if _dot((0, -1, 0), basis[2]) > 0.15:
        hole = [
            (10 * math.cos(t), 22.9, 52 + 10 * math.sin(t))
            for t in (i * math.pi / 16 for i in range(32))
        ]
        out.append(
            f'<polygon points="{pts_str(hole, basis, scale, cx, cy)}" fill="#5c6369" stroke="#22272b" stroke-width="1.1"/>'
        )
    return "\n".join(out)


def render_view_cube(basis, cx, cy, locked_face=None):
    edge_col = {
        "front": "#e5534b",
        "back": "#e5534b",
        "right": "#57ab5a",
        "left": "#57ab5a",
        "top": "#539bf5",
        "bottom": "#539bf5",
    }
    fill_col = {
        "top": "#3a4046",
        "front": "#30363b",
        "right": "#2a2f34",
        "back": "#2d3338",
        "left": "#262b30",
        "bottom": "#22262b",
    }
    labels = {
        "front": "FRONT",
        "back": "BACK",
        "right": "RIGHT",
        "left": "LEFT",
        "top": "TOP",
        "bottom": "BOTTOM",
    }
    scale = 36.0
    faces = []
    for fname, (ps, n) in box_faces(-1, -1, -1, 1, 1, 1).items():
        d = _dot(n, basis[2])
        if d > 0.02:
            faces.append((d, fname, ps))
    faces.sort(key=lambda it: it[0])
    out = []
    lock_pos = None
    for _, fname, ps in faces:
        locked = fname == locked_face
        fill = "#2ec4c6" if locked else fill_col[fname]
        stroke = "#e9fbfb" if locked else edge_col[fname]
        sw = 2.2 if locked else 1.5
        a, b, c, d = (project_pt(p, basis, scale, cx, cy) for p in ps)
        ux, uy = (b[0] - a[0]) / 2.0, (b[1] - a[1]) / 2.0
        vx, vy = (d[0] - a[0]) / 2.0, (d[1] - a[1]) / 2.0
        mx, my = (a[0] + c[0]) / 2.0, (a[1] + c[1]) / 2.0
        k = 1.0 / scale
        out.append(
            f'<polygon points="{pts_str(ps, basis, scale, cx, cy)}" fill="{fill}" '
            f'fill-opacity="{0.92 if locked else 1.0}" stroke="{stroke}" stroke-width="{sw}" stroke-linejoin="round"/>'
        )
        out.append(
            f'<text transform="matrix({ux*k:.4f} {uy*k:.4f} {-vx*k:.4f} {-vy*k:.4f} {mx:.1f} {my:.1f})" '
            f'font-size="13" font-weight="800" text-anchor="middle" dominant-baseline="central" '
            f'fill="{"#0d1f20" if locked else "#d9dde1"}" font-family="Inter,sans-serif">{labels[fname]}</text>'
        )
        if locked:
            lock_pos = c
    if lock_pos:
        lx, ly = lock_pos
        out.append(
            f'<g transform="translate({lx:.1f},{ly:.1f})">'
            '<circle r="9" fill="#1b1e21" stroke="#2ec4c6" stroke-width="1.8"/>'
            '<path d="M-3.5 0.5h7v4.5h-7z M-2 0.5v-2.2a2 2 0 0 1 4 0v2.2" fill="none" stroke="#2ec4c6" stroke-width="1.5"/>'
            "</g>"
        )
    return "\n".join(out)


def build_desktop_html(
    filename,
    from_dir,
    locked_face,
    pill_html,
    temp_grid_axis,
    note_badge,
    note_desc,
):
    basis = camera_basis(from_dir)
    w, h = 1280, 720
    cx, cy = 640, 385
    scale = 2.05

    # Ground XY grid always subtle; temp snap grid rendered in cyan-slate on Front/Right
    ground_svg = render_grid_plane(basis, scale, cx, cy, "xy", "#3a4046", "#4f5862", 0.55)
    temp_svg = (
        render_grid_plane(basis, scale, cx, cy, temp_grid_axis, "#2ec4c6", "#5ae0e2", 0.72)
        if temp_grid_axis
        else ""
    )
    axes_svg = render_axes(basis, scale, cx, cy, show_z=(temp_grid_axis is not None))
    part_svg = render_l_bracket(basis, scale, cx, cy)
    cube_svg = render_view_cube(basis, 1110, 560, locked_face=locked_face)

    temp_chip = (
        f'<div class="tbadge">Temp grid: <b>{note_badge}</b> · hides on orbit</div>'
        if temp_grid_axis
        else '<div class="tbadge off">Temp grid: <b>Hidden</b> (orbited off snap)</div>'
    )

    html = f"""<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
:root{{--bg:#1b1e21;--panel:#262a2e;--panel2:#2f3439;--line:#3a4046;--txt:#d9dde1;--dim:#8b939b;--tq:#2ec4c6;--or:#ff8a3d}}
*{{box-sizing:border-box;margin:0;padding:0}}
body{{width:1280px;height:720px;background:var(--bg);font-family:Inter,Roboto,"Segoe UI",sans-serif;color:var(--txt);overflow:hidden;position:relative}}
.canvas{{position:absolute;inset:0;background:radial-gradient(ellipse at 50% 44%,#272d33 0%,#1d2125 58%,#16191c 100%)}}
.rail{{position:absolute;top:10px;bottom:52px;width:66px;background:var(--panel);border:1px solid var(--line);border-radius:14px;display:flex;flex-direction:column;align-items:center;padding:6px 0;gap:2px;box-shadow:0 6px 18px #0007}}
.rail.l{{left:8px}}.rail.r{{right:8px}}
.mdd{{width:58px;height:28px;border-radius:8px;background:var(--bg);border:1px solid var(--line);display:flex;align-items:center;justify-content:space-between;padding:0 6px;font-size:11px;font-weight:700;margin-bottom:3px}}
.mdd i{{border:4px solid transparent;border-top-color:var(--dim);margin-top:4px}}
.btn{{width:60px;height:44px;border-radius:10px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;font-size:11px;color:var(--dim);position:relative}}
.btn svg{{width:18px;height:18px;stroke:var(--txt);fill:none;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}}
.btn.on{{background:#2ec4c622;color:var(--tq);outline:1.5px solid var(--tq)}}
.btn.on svg{{stroke:var(--tq)}}
.sdot{{position:absolute;top:5px;right:8px;width:6px;height:6px;border-radius:3px;background:#5cf07c}}
.sep{{width:40px;height:1px;background:var(--line);margin:4px 0}}
.spacer{{flex:1}}
.pill{{position:absolute;top:12px;left:50%;transform:translateX(-50%);font-size:12px;background:#262a2ef2;border:1px solid var(--line);padding:6px 14px;border-radius:12px;color:var(--txt);white-space:nowrap}}
.pill b{{color:var(--tq)}}
.tbadge{{position:absolute;top:48px;left:50%;transform:translateX(-50%);font-size:11.5px;background:#182a2cee;border:1px solid #2ec4c688;padding:4px 12px;border-radius:10px;color:#bceeee}}
.tbadge b{{color:#5ae0e2}}
.tbadge.off{{background:#262a2ee8;border-color:var(--line);color:var(--dim)}}
.tbadge.off b{{color:var(--txt)}}
.note{{position:absolute;left:92px;top:16px;background:#1b1e21eb;border:1px dashed #ff8a3d;border-radius:10px;padding:7px 11px;font-size:11px;color:var(--txt);max-width:300px;line-height:1.35}}
.note strong{{color:var(--or);display:block;font-size:10px;letter-spacing:.05em;margin-bottom:2px}}
.vb{{position:absolute;width:36px;height:36px;border-radius:18px;background:var(--panel);border:1px solid var(--line);display:flex;align-items:center;justify-content:center;box-shadow:0 3px 8px #0006}}
.vb svg{{width:17px;height:17px;stroke:var(--txt);fill:none;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}}
.vseg{{position:absolute;height:32px;display:flex;background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:3px;box-shadow:0 3px 8px #0006}}
.vseg div{{padding:0 10px;border-radius:13px;font-size:11px;font-weight:700;color:var(--dim);display:flex;align-items:center}}
.vseg .sel{{background:var(--tq);color:#0d1f20}}
.cap{{position:absolute;font-size:9.5px;color:var(--dim);transform:translateX(-50%);white-space:nowrap}}
.bbar{{position:absolute;left:8px;right:8px;bottom:6px;height:38px;background:var(--panel);border:1px solid var(--line);border-radius:12px;display:flex;align-items:center;padding:0 8px;gap:6px;font-size:11.5px}}
.chip{{height:26px;padding:0 10px;border-radius:8px;background:var(--panel2);display:flex;align-items:center;gap:6px;color:var(--txt)}}
.rb{{width:3px;height:20px;border-radius:2px;background:var(--or)}}
.ctx{{height:26px;padding:0 10px;border-radius:8px;background:#2ec4c61a;border:1px solid #2ec4c655;color:var(--tq);display:flex;align-items:center;font-weight:600}}
.files{{margin-left:auto;height:26px;padding:0 10px;border-radius:8px;background:var(--bg);border:1px solid var(--line);display:flex;align-items:center;color:var(--txt);font-weight:600}}
</style>
</head>
<body>
<div class="canvas">
<svg style="position:absolute;inset:0" width="{w}" height="{h}" viewBox="0 0 {w} {h}">
{ground_svg}
{temp_svg}
{axes_svg}
{part_svg}
</svg>
</div>

<div class="pill">{pill_html}</div>
{temp_chip}
<div class="note"><strong>MOCKUP · VIEW CUBE TEMP GRID</strong>{note_desc}</div>

<div class="rail l">
  <div class="mdd">Part<i></i></div>
  <div class="btn"><svg viewBox="0 0 24 24"><path d="M4 16l8 4 8-4M4 16V9l8-4 8 4v7"/></svg>Extrude</div>
  <div class="btn"><svg viewBox="0 0 24 24"><path d="M4 20V10a6 6 0 0 1 6-6h10"/></svg>Fillet</div>
  <div class="btn"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.5"/></svg>Hole</div>
  <div class="btn"><svg viewBox="0 0 24 24"><circle cx="9" cy="12" r="5"/><circle cx="15" cy="12" r="5"/></svg>Boolean</div>
  <div class="btn"><svg viewBox="0 0 24 24"><path d="M12 3v18M4 7h5v10H4zM15 7h5v10h-5z"/></svg>Split</div>
  <div class="spacer"></div><div class="sep"></div>
  <div class="btn"><svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h10"/></svg>Features</div>
</div>

<div class="rail r">
  <div class="btn on"><svg viewBox="0 0 24 24"><path d="M5 3l12 8-5 1 3 6-2 1-3-6-4 3z"/></svg>Select</div>
  <div class="btn"><svg viewBox="0 0 24 24"><path d="M12 3v18M3 12h18"/></svg>Move</div>
  <div class="btn"><svg viewBox="0 0 24 24"><path d="M3 17L17 3l4 4L7 21z"/></svg>Measure</div>
  <div class="sep"></div>
  <div class="btn"><span class="sdot"></span><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/></svg>Snap</div>
  <div class="btn"><svg viewBox="0 0 24 24"><path d="M3 12s3-6 9-6 9 6 9 6-3 6-9 6-9-6-9-6z"/><circle cx="12" cy="12" r="2.5"/></svg>Show</div>
  <div class="spacer"></div><div class="sep"></div>
  <div class="btn"><svg viewBox="0 0 24 24"><path d="M9 14L4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3"/></svg>Undo</div>
  <div class="btn"><svg viewBox="0 0 24 24"><path d="M15 14l5-5-5-5M20 9H9a5 5 0 0 0 0 10h3"/></svg>Redo</div>
  <div class="sep"></div>
  <div class="btn"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></svg>Settings</div>
</div>

<svg style="position:absolute;inset:0;pointer-events:none" width="{w}" height="{h}" viewBox="0 0 {w} {h}">
{cube_svg}
</svg>
<div class="vseg" style="left:1060px;top:430px"><div class="sel">Ortho</div><div>Persp</div></div>
<div class="vb" style="left:1014px;top:470px"><svg viewBox="0 0 24 24"><path d="M4 12a8 8 0 1 0 3-6.2M4 4v5h5"/></svg></div><div class="cap" style="left:1032px;top:508px">90° CCW</div>
<div class="vb" style="left:1158px;top:470px"><svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-3-6.2M20 4v5h-5"/></svg></div><div class="cap" style="left:1176px;top:508px">90° CW</div>
<div class="vb" style="left:988px;top:524px"><svg viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg></div><div class="cap" style="left:1006px;top:562px">Fit</div>
<div class="vb" style="left:1004px;top:582px"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/></svg></div><div class="cap" style="left:1022px;top:620px">Look at…</div>

<div class="bbar">
  <div class="chip">Sketch 1</div>
  <div class="chip">Extrude 1</div>
  <div class="chip">Hole 1</div>
  <div class="rb"></div>
  <div class="ctx">+ New Sketch</div>
  <div style="margin-left:12px;color:var(--dim)">1 body</div>
  <div class="files">Files · Bracket</div>
</div>
</body>
</html>
"""
    path = os.path.join(HERE, filename)
    with open(path, "w", encoding="utf-8") as f:
        f.write(html)
    return path


def build_inner_html(filename):
    basis = camera_basis((0.0, -1.0, 0.0))
    w, h = 752, 835
    cx, cy = 376, 405
    scale = 1.75
    temp_svg = render_grid_plane(basis, scale, cx, cy, "xz", "#2ec4c6", "#5ae0e2", 0.72)
    axes_svg = render_axes(basis, scale, cx, cy, show_z=True)
    part_svg = render_l_bracket(basis, scale, cx, cy)
    cube_svg = render_view_cube(basis, 594, 650, locked_face="front")

    html = f"""<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
:root{{--bg:#1b1e21;--panel:#262a2e;--panel2:#2f3439;--line:#3a4046;--txt:#d9dde1;--dim:#8b939b;--tq:#2ec4c6;--or:#ff8a3d}}
*{{box-sizing:border-box;margin:0;padding:0}}
body{{width:752px;height:835px;background:var(--bg);font-family:Inter,Roboto,"Segoe UI",sans-serif;color:var(--txt);overflow:hidden;position:relative}}
.canvas{{position:absolute;inset:0;background:radial-gradient(ellipse at 50% 44%,#272d33 0%,#1d2125 58%,#16191c 100%)}}
.crease{{position:absolute;left:376px;top:0;bottom:0;border-left:1px dashed #ffffff33;pointer-events:none;z-index:20}}
.rail{{position:absolute;top:12px;bottom:68px;width:68px;background:var(--panel);border:1px solid var(--line);border-radius:16px;display:flex;flex-direction:column;align-items:center;padding:8px 0;gap:4px;box-shadow:0 6px 18px #0007}}
.rail.l{{left:10px}}.rail.r{{right:10px}}
.mdd{{width:56px;height:30px;border-radius:9px;background:var(--bg);border:1px solid var(--line);display:flex;align-items:center;justify-content:space-between;padding:0 6px;font-size:11px;font-weight:700}}
.btn{{width:54px;height:52px;border-radius:12px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;font-size:10px;color:var(--dim)}}
.btn svg{{width:20px;height:20px;stroke:var(--txt);fill:none;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}}
.btn.on{{background:#2ec4c622;color:var(--tq);outline:1.5px solid var(--tq)}}
.btn.on svg{{stroke:var(--tq)}}
.spacer{{flex:1}}.sep{{width:40px;height:1px;background:var(--line);margin:3px 0}}
.pill{{position:absolute;top:14px;left:188px;transform:translateX(-50%);font-size:12px;background:#262a2ef2;border:1px solid var(--line);padding:7px 14px;border-radius:12px;white-space:nowrap}}
.pill b{{color:var(--tq)}}
.tbadge{{position:absolute;top:14px;left:564px;transform:translateX(-50%);font-size:11.5px;background:#182a2cee;border:1px solid #2ec4c688;padding:7px 12px;border-radius:12px;color:#bceeee;white-space:nowrap}}
.tbadge b{{color:#5ae0e2}}
.vb{{position:absolute;width:44px;height:44px;border-radius:22px;background:var(--panel);border:1px solid var(--line);display:flex;align-items:center;justify-content:center;box-shadow:0 3px 8px #0006}}
.vb svg{{width:19px;height:19px;stroke:var(--txt);fill:none;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}}
.vseg{{position:absolute;height:44px;display:flex;background:var(--panel);border:1px solid var(--line);border-radius:22px;padding:4px;box-shadow:0 3px 8px #0006}}
.vseg div{{padding:0 12px;border-radius:18px;font-size:11.5px;font-weight:700;color:var(--dim);display:flex;align-items:center;min-width:44px;justify-content:center}}
.vseg .sel{{background:var(--tq);color:#0d1f20}}
.bbar-l{{position:absolute;left:10px;width:358px;bottom:10px;height:48px;background:var(--panel);border:1px solid var(--line);border-radius:14px;display:flex;align-items:center;padding:0 8px;gap:6px;font-size:11.5px}}
.bbar-r{{position:absolute;left:384px;width:358px;bottom:10px;height:48px;background:var(--panel);border:1px solid var(--line);border-radius:14px;display:flex;align-items:center;padding:0 8px;gap:6px;font-size:11.5px}}
.tchip{{height:34px;padding:0 10px;border-radius:9px;background:var(--panel2);display:flex;align-items:center}}
.rb{{width:3px;height:24px;border-radius:2px;background:var(--or)}}
.ctx{{height:34px;padding:0 12px;border-radius:9px;background:#2ec4c61a;border:1px solid #2ec4c655;color:var(--tq);display:flex;align-items:center;font-weight:600}}
.files{{margin-left:auto;height:34px;padding:0 12px;border-radius:9px;background:var(--bg);border:1px solid var(--line);display:flex;align-items:center;font-weight:600}}
</style>
</head>
<body>
<div class="canvas">
<svg style="position:absolute;inset:0" width="{w}" height="{h}" viewBox="0 0 {w} {h}">
{temp_svg}
{axes_svg}
{part_svg}
</svg>
</div>
<div class="crease"></div>
<div class="pill">Bracket · Front locked · <b>Ortho</b></div>
<div class="tbadge">Temp grid: <b>Front (XZ)</b> · 44 px targets</div>

<div class="rail l">
  <div class="mdd">Part</div>
  <div class="btn"><svg viewBox="0 0 24 24"><path d="M4 16l8 4 8-4M4 16V9l8-4 8 4v7"/></svg>Extrude</div>
  <div class="btn"><svg viewBox="0 0 24 24"><path d="M4 20V10a6 6 0 0 1 6-6h10"/></svg>Fillet</div>
  <div class="btn"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7"/></svg>Hole</div>
  <div class="btn"><svg viewBox="0 0 24 24"><circle cx="9" cy="12" r="5"/><circle cx="15" cy="12" r="5"/></svg>Bool</div>
  <div class="spacer"></div><div class="sep"></div>
  <div class="btn"><svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h10"/></svg>Feat</div>
</div>

<div class="rail r">
  <div class="btn on"><svg viewBox="0 0 24 24"><path d="M5 3l12 8-5 1 3 6-2 1-3-6-4 3z"/></svg>Select</div>
  <div class="btn"><svg viewBox="0 0 24 24"><path d="M12 3v18M3 12h18"/></svg>Move</div>
  <div class="btn"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/></svg>Snap</div>
  <div class="btn"><svg viewBox="0 0 24 24"><path d="M3 12s3-6 9-6 9 6 9 6-3 6-9 6-9-6-9-6z"/></svg>Show</div>
  <div class="spacer"></div><div class="sep"></div>
  <div class="btn"><svg viewBox="0 0 24 24"><path d="M9 14L4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3"/></svg>Undo</div>
  <div class="btn"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/></svg>Set</div>
</div>

<svg style="position:absolute;inset:0;pointer-events:none" width="{w}" height="{h}" viewBox="0 0 {w} {h}">
{cube_svg}
</svg>
<div class="vseg" style="left:532px;top:510px"><div class="sel">Ortho</div><div>Persp</div></div>
<div class="vb" style="left:490px;top:562px"><svg viewBox="0 0 24 24"><path d="M4 12a8 8 0 1 0 3-6.2M4 4v5h5"/></svg></div>
<div class="vb" style="left:650px;top:562px"><svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-3-6.2M20 4v5h-5"/></svg></div>
<div class="vb" style="left:466px;top:622px"><svg viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg></div>
<div class="vb" style="left:486px;top:680px"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/></svg></div>

<div class="bbar-l">
  <div class="tchip">Sketch 1</div>
  <div class="tchip">Extrude 1</div>
  <div class="rb"></div>
</div>
<div class="bbar-r">
  <div class="ctx">+ Sketch</div>
  <div class="tchip">+</div>
  <div class="files">Files · Bracket</div>
</div>
</body>
</html>
"""
    path = os.path.join(HERE, filename)
    with open(path, "w", encoding="utf-8") as f:
        f.write(html)
    return path


def main():
    build_desktop_html(
        "view-cube-02-desktop-front-temp-grid.html",
        (0.0, -1.0, 0.0),
        "front",
        "Bracket · Front locked · <b>Ortho</b>",
        "xz",
        "Front (XZ)",
        "Snapped to FRONT: temporary XZ grid appears through origin alongside X/Z axes.",
    )
    build_desktop_html(
        "view-cube-03-desktop-right-temp-grid.html",
        (1.0, 0.0, 0.0),
        "right",
        "Bracket · Right locked · <b>Ortho</b>",
        "yz",
        "Right (YZ)",
        "Snapped to RIGHT: temporary YZ grid appears through origin alongside Y/Z axes.",
    )
    build_desktop_html(
        "view-cube-04-desktop-orbited-hidden.html",
        (1.0, -1.0, 0.85),
        None,
        "Bracket · Iso · <b>Ortho</b>",
        None,
        "Hidden",
        "Orbited off snapped view: temporary snap grid hides automatically; XY ground grid stays.",
    )
    build_inner_html("view-cube-05-inner-front-temp-grid.html")
    print("Generated view-cube-02..05 HTML frames.")


if __name__ == "__main__":
    main()
