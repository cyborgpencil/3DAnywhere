# Motion Tool Upgrade (hinge/latch presets, rear-hinge/front-pivot anchors, swing keys, reset/step transport)
# & Rugged Storage Box Animate Preview mockups.
# Run: python design/motion/mockups/box_animate_v2.py
import math
import os

HERE = os.path.dirname(os.path.abspath(__file__))
PARAM_MOCKUPS = os.path.normpath(os.path.join(HERE, '..', '..', 'param-addon', 'mockups'))


def iso_proj(x: float, y: float, z: float, cx: float, cy: float, s: float) -> tuple[float, float]:
    # View from front-right-top: +X right-back, -Y front-right (front latches clearly visible), +Z up
    px = cx + (x * 0.86 - y * 0.48) * s
    py = cy - (z * 0.94 - x * 0.22 + y * 0.44) * s
    return round(px, 1), round(py, 1)


def rot_x_pt(p: tuple[float, float, float], piv: tuple[float, float, float], deg: float) -> tuple[float, float, float]:
    rad = math.radians(deg)
    c, s = math.cos(rad), math.sin(rad)
    dy = p[1] - piv[1]
    dz = p[2] - piv[2]
    return (p[0], piv[1] + dy * c - dz * s, piv[2] + dy * s + dz * c)


def box_svg(cx: float, cy: float, scale: float, lid_deg: float, latch_deg: float, show_axes: bool = True) -> str:
    # Rugged Storage Box: X [-44..44], Y [-28..28] (+Y is rear hinge, -Y is front latch face), Z [0..44]
    # Because py increases downward, in iso_proj above: -Y goes down-right (front), +Y goes up-left (rear)!
    p = lambda x, y, z: iso_proj(x, y, z, cx, cy, scale)

    def poly(pts3d: list[tuple[float, float, float]], fill: str, stroke: str = '#111519', sw: float = 1.2, op: float = 1.0) -> str:
        coords = ' '.join(f'{p(*pt)[0]},{p(*pt)[1]}' for pt in pts3d)
        return f'<polygon points="{coords}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}" stroke-linejoin="round" fill-opacity="{op}"/>'

    out = []
    sx, sy = p(0, 0, -4)
    out.append(f'<ellipse cx="{sx}" cy="{sy + 10}" rx="{68 * scale}" ry="{24 * scale}" fill="#000" fill-opacity="0.34"/>')

    # Rear hinge at Y=+31, Z=26 (rotates lid upward & backward cleanly)
    hinge_piv = (0.0, 31.0, 26.0)
    def lid_pt(pt: tuple[float, float, float]) -> tuple[float, float, float]:
        return rot_x_pt(pt, hinge_piv, -lid_deg)

    def lid_poly(pts: list[tuple[float, float, float]], fill: str, stroke: str = '#22272c') -> str:
        return poly([lid_pt(pt) for pt in pts], fill, stroke)

    # Draw open lid behind bottom shell first (painter's order: rear lid -> bottom shell -> front latches)
    out.append(lid_poly([(-44, -28, 26), (44, -28, 26), (44, 28, 26), (-44, 28, 26)], '#273138', '#151c21'))
    out.append(lid_poly([(44, -28, 26), (44, 28, 26), (44, 28, 39), (44, -28, 39)], '#3a4650', '#181e23'))
    out.append(lid_poly([(-44, -28, 26), (44, -28, 26), (44, -28, 39), (-44, -28, 39)], '#4c5964', '#1d242a'))
    out.append(lid_poly([(-44, -28, 39), (44, -28, 39), (38, -22, 44), (-38, -22, 44)], '#5d6c78', '#222a30'))
    out.append(lid_poly([(44, -28, 39), (44, 28, 39), (38, 22, 44), (38, -22, 44)], '#45505a', '#1b2227'))
    out.append(lid_poly([(-38, -22, 44), (38, -22, 44), (38, 22, 44), (-38, 22, 44)], '#6c7c89', '#252e34'))
    out.append(lid_poly([(-46, -30, 26), (46, -30, 26), (46, -30, 30), (-46, -30, 30)], '#586774', '#1d252b'))

    for hx in (-24, 24):
        out.append(poly([(hx - 6, 28, 22), (hx + 6, 28, 22), (hx + 6, 33, 28), (hx - 6, 33, 28)], '#ff8a3d', '#4a230b', 1.1))

    # Bottom shell (Z 0..26) + cavity + lip + gussets
    out.append(poly([(-44, -28, 0), (44, -28, 0), (44, -28, 26), (-44, -28, 26)], '#294850', '#16252a'))
    out.append(poly([(44, -28, 0), (44, 28, 0), (44, 28, 26), (44, -28, 26)], '#1f363d', '#142024'))
    out.append(poly([(-44, -28, 26), (44, -28, 26), (44, 28, 26), (-44, 28, 26)], '#385e68', '#1c2f35'))
    out.append(poly([(-38, -22, 26), (38, -22, 26), (38, 22, 26), (-38, 22, 26)], '#19262b', '#2ec4c6'))
    out.append(poly([(-46, -30, 22), (46, -30, 22), (46, -30, 26), (-46, -30, 26)], '#346672', '#17272c'))
    for gx in (-28, -20, 20, 28):
        out.append(poly([(gx - 2, -29, 2), (gx + 2, -29, 2), (gx + 2, -29, 22), (gx - 2, -29, 22)], '#427b88', '#192a30', 0.9))

    # Front latches swinging outward (+Y outward vs -Y front pivot)
    latch_piv = (0.0, -33.0, 12.0)
    for lx in (-24, 24):
        def lpt(pt: tuple[float, float, float]) -> tuple[float, float, float]:
            return rot_x_pt(pt, latch_piv, latch_deg)

        l_front = [
            lpt((lx - 6, -34, 10)),
            lpt((lx + 6, -34, 10)),
            lpt((lx + 6, -35, 31)),
            lpt((lx - 6, -35, 31)),
        ]
        l_side = [
            lpt((lx + 6, -34, 10)),
            lpt((lx + 6, -29, 10)),
            lpt((lx + 6, -29, 31)),
            lpt((lx + 6, -35, 31)),
        ]
        out.append(poly(l_side, '#d46d2b', '#4d2207'))
        out.append(poly(l_front, '#ff8a3d', '#542609'))

    if show_axes:
        ha0, ha1 = p(-52, 31, 26), p(52, 31, 26)
        out.append(f'<line x1="{ha0[0]}" y1="{ha0[1]}" x2="{ha1[0]}" y2="{ha1[1]}" stroke="#ff8a3d" stroke-width="2.2" stroke-dasharray="6 4"/>')
        hc = p(0, 31, 26)
        out.append(f'<circle cx="{hc[0]}" cy="{hc[1]}" r="5" fill="#1b1e21" stroke="#ff8a3d" stroke-width="2.2"/>')
        la0, la1 = p(-42, -33, 12), p(42, -33, 12)
        out.append(f'<line x1="{la0[0]}" y1="{la0[1]}" x2="{la1[0]}" y2="{la1[1]}" stroke="#2ec4c6" stroke-width="2" stroke-dasharray="5 4"/>')
        lc = p(-24, -33, 12)
        out.append(f'<circle cx="{lc[0]}" cy="{lc[1]}" r="4.5" fill="#1b1e21" stroke="#2ec4c6" stroke-width="2"/>')

        lx_p, ly_p = p(-36, 36, 72)
        out.append(f'<g transform="translate({lx_p - 65},{ly_p - 26})"><rect rx="7" width="146" height="24" fill="#15181be8" stroke="#ff8a3d"/><text x="10" y="16" fill="#ff9f5a" font-size="11.5" font-weight="700">Lid · Rear Hinge {lid_deg:.0f}°</text></g>')
        fx_p, fy_p = p(0, -48, 0)
        out.append(f'<g transform="translate({fx_p - 75},{fy_p + 10})"><rect rx="7" width="152" height="24" fill="#15181be8" stroke="#2ec4c6"/><text x="10" y="16" fill="#2ec4c6" font-size="11.5" font-weight="700">Latches · Pivot -{latch_deg:.0f}°</text></g>')

    return ''.join(out)


COMMON_CSS = '''
:root {
  --bg: #1b1e21;
  --panel: #25292e;
  --panel2: #2d3238;
  --line: #3a4047;
  --txt: #e5e8ec;
  --dim: #959ea7;
  --tq: #2ec4c6;
  --or: #ff8a3d;
  --good: #52d17c;
}
* { box-sizing: border-box; margin: 0; padding: 0; }
body {
  background: var(--bg);
  color: var(--txt);
  font-family: Inter, "Segoe UI", Roboto, sans-serif;
  overflow: hidden;
  position: relative;
}
.canvas {
  position: absolute;
  inset: 0;
  background: radial-gradient(ellipse at 52% 48%, #282d33 0%, #191c1f 74%);
}
.rail {
  position: absolute;
  top: 10px;
  bottom: 52px;
  width: 66px;
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: 14px;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 6px 0;
  gap: 4px;
  z-index: 4;
}
.rail.l { left: 8px; }
.rail.r { right: 8px; }
.mdd {
  width: 58px;
  height: 26px;
  border-radius: 8px;
  background: var(--bg);
  border: 1px solid var(--line);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  font-weight: 700;
}
.btn {
  width: 58px;
  height: 44px;
  border-radius: 10px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  font-size: 10.5px;
  color: var(--dim);
  gap: 2px;
}
.btn.on {
  background: #2ec4c622;
  color: var(--tq);
  outline: 1.5px solid var(--tq);
}
.pill {
  position: absolute;
  top: 12px;
  left: 50%;
  transform: translateX(-50%);
  background: #25292ef0;
  border: 1px solid var(--line);
  border-radius: 12px;
  padding: 6px 14px;
  font-size: 12px;
  white-space: nowrap;
  z-index: 5;
}
.pill b { color: var(--tq); }
.panel {
  position: absolute;
  background: rgba(36, 40, 45, 0.96);
  border: 1px solid var(--line);
  border-radius: 14px;
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.45);
  z-index: 5;
}
.tabs {
  position: absolute;
  left: 8px;
  right: 8px;
  bottom: 6px;
  height: 38px;
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: 10px;
  display: flex;
  align-items: center;
  padding: 0 12px;
  gap: 10px;
  font-size: 12px;
  z-index: 4;
}
.tab-on {
  background: var(--panel2);
  border: 1px solid var(--line);
  padding: 4px 10px;
  border-radius: 7px;
  font-weight: 600;
}
.row { display: flex; align-items: center; justify-content: space-between; gap: 6px; font-size: 11.5px; }
.seg { display: flex; gap: 3px; background: var(--bg); padding: 2px; border-radius: 8px; border: 1px solid var(--line); }
.seg span { padding: 4px 8px; border-radius: 6px; font-size: 11px; color: var(--dim); }
.seg span.on { background: #2ec4c628; color: var(--tq); font-weight: 700; }
.chipbtn {
  padding: 5px 9px;
  border-radius: 7px;
  border: 1px solid var(--line);
  background: var(--bg);
  color: var(--txt);
  font-size: 11px;
  font-weight: 600;
}
.chipbtn.tq { border-color: var(--tq); background: #2ec4c620; color: var(--tq); }
.chipbtn.or { border-color: var(--or); background: #ff8a3d20; color: var(--or); }
.diamond {
  width: 10px;
  height: 10px;
  transform: rotate(45deg);
  border: 2px solid var(--tq);
  background: var(--tq);
  border-radius: 2px;
}
.note {
  position: absolute;
  background: #ffd166;
  color: #111b1c;
  border-radius: 10px;
  padding: 6px 10px;
  font-size: 11px;
  line-height: 1.35;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.45);
  z-index: 7;
}
'''


def write_html(folder: str, name: str, w: int, h: int, body: str) -> None:
    path = os.path.join(folder, f'{name}.html')
    html = (
        f'<!doctype html><html><head><meta charset="utf-8"/>'
        f'<style>{COMMON_CSS}\nbody{{width:{w}px;height:{h}px}}</style></head>'
        f'<body><div class="canvas">{body}</div></body></html>'
    )
    with open(path, 'w', encoding='utf-8') as f:
        f.write(html)
    print(f'Wrote {path}')


def rail_left(mode: str, active: str, items: list[str]) -> str:
    btns = ''.join(f'<div class="btn{" on" if x == active else ""}">{x}</div>' for x in items)
    return f'<div class="rail l"><div class="mdd">{mode} ▾</div>{btns}</div>'


def rail_right(active: str = 'Select') -> str:
    items = ['Select', 'Measure', 'Export', 'Snap', 'Show', 'Undo', 'Redo', 'More']
    btns = ''.join(f'<div class="btn{" on" if x == active else ""}">{x}</div>' for x in items)
    return f'<div class="rail r">{btns}</div>'


# ---------------------------------------------------------------------------
# 1. motion-07-hinge-latch-upgrade (1280x720)
# ---------------------------------------------------------------------------
def build_motion_07() -> None:
    scene = f'<svg width="1280" height="720" style="position:absolute;inset:0">{box_svg(700, 340, 2.85, lid_deg=105, latch_deg=72, show_axes=True)}</svg>'
    left = rail_left('Motion', 'Joint', ['Joint', 'Joints', 'Play', 'Parts'])
    right = rail_right('Select')
    pill = '<div class="pill">Rugged Box · <b>Motion</b> · Preset: Hinge / Latch · Space plays · ←/→ steps</div>'

    joint_dlg = '''
    <div class="panel" style="left:82px;top:52px;width:274px;padding:12px">
      <div class="row" style="margin-bottom:8px">
        <strong style="font-size:12.5px">New Joint · Lid Rear Hinge</strong>
        <span style="font-size:10.5px;color:var(--dim)">Preset</span>
      </div>
      <div class="seg" style="margin-bottom:8px;justify-content:space-between">
        <span class="on">Hinge</span><span>Latch</span><span>Slider</span><span>Custom</span>
      </div>
      <div class="row" style="margin-bottom:6px"><span>Stay (A)</span><span class="chipbtn">Bottom Shell</span></div>
      <div class="row" style="margin-bottom:6px"><span>Move (B)</span><span class="chipbtn">Top Shell (Lid)</span></div>
      <div class="row" style="margin-bottom:6px"><span>Anchor</span>
        <div style="display:flex;gap:4px"><span class="chipbtn tq">Rear Hinge</span><span class="chipbtn">Front Pivot</span></div>
      </div>
      <div class="row" style="margin-bottom:6px"><span>Axis</span>
        <div class="seg"><span class="on">X</span><span>Y</span><span>Z</span></div>
      </div>
      <div class="row" style="margin-bottom:8px"><span>Limits</span><span class="chipbtn">-105° .. 0°</span></div>
      <div class="row" style="margin-bottom:8px">
        <label style="display:flex;align-items:center;gap:6px;color:var(--txt)"><input type="checkbox" checked/> Add open &amp; close keys</label>
      </div>
      <div style="display:flex;justify-content:flex-end;gap:6px">
        <span class="chipbtn">Cancel</span><span class="chipbtn tq">Add Joint</span>
      </div>
    </div>'''

    joints_card = '''
    <div class="panel" style="right:82px;top:52px;width:268px;padding:12px">
      <div class="row" style="margin-bottom:8px">
        <strong style="font-size:12.5px">Joints · 3 active</strong>
        <span class="chipbtn or">Auto-rig Box</span>
      </div>
      <div style="border-top:1px solid var(--line);padding:6px 0">
        <div class="row"><b>Latch 1 Pivot</b><span class="chipbtn">-72.0° · Swing</span></div>
        <div class="row" style="margin-top:4px;color:var(--dim)"><span>-75° .. 0° · X</span><span>0.0-1.0s</span></div>
      </div>
      <div style="border-top:1px solid var(--line);padding:6px 0">
        <div class="row"><b>Latch 2 Pivot</b><span class="chipbtn">-72.0° · Swing</span></div>
        <div class="row" style="margin-top:4px;color:var(--dim)"><span>-75° .. 0° · X</span><span>0.0-1.0s</span></div>
      </div>
      <div style="border-top:1px solid var(--line);padding:6px 0">
        <div class="row"><b style="color:var(--or)">Lid Rear Hinge</b><span class="chipbtn tq">-105.0° · Swing</span></div>
        <div class="row" style="margin-top:4px;color:var(--dim)"><span>-105° .. 0° · X</span><span>0.8-2.2s</span></div>
      </div>
    </div>'''

    transport = '''
    <div class="panel" style="left:82px;bottom:52px;width:780px;height:146px;padding:10px 14px">
      <div class="row" style="margin-bottom:8px">
        <div style="display:flex;align-items:center;gap:6px">
          <strong style="font-size:12.5px;margin-right:4px">Motion</strong>
          <span class="chipbtn">⏮</span>
          <span class="chipbtn">◀</span>
          <span class="chipbtn tq">⏸</span>
          <span class="chipbtn">▶</span>
          <span class="chipbtn tq">Loop</span>
        </div>
        <div style="display:flex;align-items:center;gap:10px;font-size:11.5px">
          <span><b>0:02.2</b> / 0:05.0</span>
          <div class="seg"><span>0.5×</span><span class="on">1×</span><span>2×</span></div>
        </div>
      </div>
      <div style="position:relative;height:88px;border-top:1px solid var(--line);padding-top:6px">
        <div class="row" style="height:24px"><span style="width:130px">Latch 1 Pivot</span><div style="flex:1;height:2px;background:#2ec4c666;position:relative"><div class="diamond" style="position:absolute;left:0%;top:-4px"></div><div class="diamond" style="position:absolute;left:20%;top:-4px"></div><div class="diamond" style="position:absolute;left:76%;top:-4px"></div><div class="diamond" style="position:absolute;left:96%;top:-4px"></div></div><span style="width:52px;text-align:right">-75°</span></div>
        <div class="row" style="height:24px"><span style="width:130px">Latch 2 Pivot</span><div style="flex:1;height:2px;background:#2ec4c666;position:relative"><div class="diamond" style="position:absolute;left:0%;top:-4px"></div><div class="diamond" style="position:absolute;left:20%;top:-4px"></div><div class="diamond" style="position:absolute;left:76%;top:-4px"></div><div class="diamond" style="position:absolute;left:96%;top:-4px"></div></div><span style="width:52px;text-align:right">-75°</span></div>
        <div class="row" style="height:24px"><span style="width:130px;color:var(--or)">Lid Rear Hinge</span><div style="flex:1;height:2px;background:#ff8a3d66;position:relative"><div class="diamond" style="position:absolute;left:16%;top:-4px;border-color:var(--or);background:var(--or)"></div><div class="diamond" style="position:absolute;left:44%;top:-4px;border-color:var(--or);background:var(--or)"></div><div class="diamond" style="position:absolute;left:64%;top:-4px;border-color:var(--or);background:var(--or)"></div><div class="diamond" style="position:absolute;left:84%;top:-4px;border-color:var(--or);background:var(--or)"></div></div><span style="width:52px;text-align:right;color:var(--or)">-105°</span></div>
        <div style="position:absolute;left:372px;top:0;bottom:0;border-left:2px solid var(--or)"></div>
      </div>
    </div>'''

    notes = (
        '<div class="note" style="left:82px;top:405px;width:274px"><b>1</b> New Joint presets (Hinge / Latch) + Rear Hinge / Front Pivot snap anchors from part bounds + auto-generate open/close swing keys.</div>'
        '<div class="note" style="right:82px;top:290px;width:268px"><b>2</b> Transport adds Reset (⏮) and Step (◀ / ▶) next to Play/Pause and Loop; Auto-rig Box creates all box joints at once.</div>'
    )
    tabs = '<div class="tabs"><span class="tab-on">Rugged Box</span><span>Preview pose only</span></div>'
    write_html(HERE, 'motion-07-hinge-latch-upgrade', 1280, 720, scene + left + right + pill + joint_dlg + joints_card + transport + notes + tabs)


# ---------------------------------------------------------------------------
# 2. param-addon-15-desktop-box-animate (1280x720)
# ---------------------------------------------------------------------------
def build_param_15() -> None:
    scene = f'<svg width="1280" height="720" style="position:absolute;inset:0">{box_svg(780, 345, 2.95, lid_deg=105, latch_deg=72, show_axes=True)}</svg>'
    left = rail_left('Part', 'More', ['Extrude', 'Revolve', 'Fillet', 'Shell', 'Boolean', 'More'])
    right = rail_right('Select')
    pill = '<div class="pill">Parametric Objects · <b>Rugged Storage Box</b> · Live Animation Preview (saved geometry unchanged)</div>'

    panel = '''
    <div class="panel" style="left:82px;top:52px;width:308px;padding:12px">
      <div class="row" style="margin-bottom:8px">
        <strong style="font-size:13px">Parametric Objects</strong>
        <span class="chipbtn">Close</span>
      </div>
      <div class="seg" style="margin-bottom:10px;justify-content:space-between">
        <span>Browse</span><span class="on">Configure</span><span>In Project (1)</span>
      </div>
      <div style="font-size:11.5px;color:var(--dim);margin-bottom:8px">Rugged Storage Box with Hardware · 180 × 120 × 70 mm</div>
      <div class="row" style="margin-bottom:5px"><span>Latches</span><span class="chipbtn">2 · Clip</span></div>
      <div class="row" style="margin-bottom:5px"><span>Rear Hinges</span><span class="chipbtn">Latch-aligned (2)</span></div>
      <div class="row" style="margin-bottom:5px"><span>Seam Lip &amp; Break</span><span class="chipbtn">On · 4 mm / 12 mm</span></div>
      <div class="row" style="margin-bottom:10px"><span>Hardware</span><span class="chipbtn">M3 Screws + Nuts</span></div>
      <div style="border-top:1px solid var(--line);padding-top:10px;display:flex;justify-content:space-between;gap:6px">
        <span class="chipbtn">Save def</span>
        <span class="chipbtn or">Animate</span>
        <span class="chipbtn tq">Update &amp; Regen</span>
      </div>
    </div>'''

    preview_bar = '''
    <div class="panel" style="left:415px;bottom:54px;width:620px;padding:10px 14px">
      <div class="row" style="margin-bottom:8px">
        <div style="display:flex;align-items:center;gap:6px">
          <strong>Box Animate</strong>
          <span class="chipbtn tq" style="font-size:10px;padding:2px 7px">preview only · geometry unchanged</span>
        </div>
        <div style="display:flex;gap:6px">
          <span class="chipbtn">Edit in Motion</span>
          <span class="chipbtn">Close Preview</span>
        </div>
      </div>
      <div class="row">
        <div style="display:flex;gap:4px">
          <span class="chipbtn">⏮</span><span class="chipbtn">◀</span><span class="chipbtn tq">⏸</span><span class="chipbtn">▶</span><span class="chipbtn tq">Loop</span>
        </div>
        <div style="flex:1;height:6px;background:var(--bg);border-radius:4px;margin:0 8px;position:relative">
          <div style="width:44%;height:6px;background:var(--tq);border-radius:4px"></div>
          <div style="position:absolute;left:44%;top:-4px;width:14px;height:14px;border-radius:7px;background:#fff;border:2px solid var(--tq)"></div>
        </div>
        <span style="font-size:11.5px"><b>0:02.2</b> / 0:05.0 · Latches open, lid opening 105°</span>
      </div>
    </div>'''

    notes = '<div class="note" style="left:82px;top:372px;width:308px"><b>1</b> Animate runs directly inside the Parametric Box form (and In Project cards) using the exact modeled latch pivots and rear hinge axis.</div>'
    tabs = '<div class="tabs"><span class="tab-on">Rugged Box</span><span>Sketch 1</span></div>'
    write_html(PARAM_MOCKUPS, 'param-addon-15-desktop-box-animate', 1280, 720, scene + left + right + pill + panel + preview_bar + notes + tabs)


# ---------------------------------------------------------------------------
# 3. param-addon-16-inner-box-animate (752x835)
# ---------------------------------------------------------------------------
def build_param_16() -> None:
    scene = f'<svg width="752" height="835" style="position:absolute;inset:0">{box_svg(390, 420, 2.55, lid_deg=105, latch_deg=72, show_axes=True)}</svg>'
    pill = '<div class="pill" style="top:10px;font-size:11.5px">Parametric Box · <b>Animate Preview</b> · 44px touch targets</div>'

    left = '<div class="rail l" style="top:14px;bottom:56px;width:62px"><div class="mdd">Part</div><div class="btn">Ext</div><div class="btn">Fil</div><div class="btn on">Box</div></div>'
    right = '<div class="rail r" style="top:14px;bottom:56px;width:62px"><div class="btn on">Sel</div><div class="btn">Meas</div><div class="btn">Exp</div></div>'

    drawer = '''
    <div class="panel" style="left:82px;top:52px;width:246px;padding:10px">
      <div class="row" style="margin-bottom:6px"><b>Rugged Storage Box</b><span class="chipbtn or" style="min-height:34px;display:inline-flex;align-items:center">Animate</span></div>
      <div style="font-size:11px;color:var(--dim);margin-bottom:6px">Clip latches (2) · Rear hinges (2)</div>
      <div class="row"><span class="chipbtn" style="flex:1;text-align:center">Update &amp; Regen</span></div>
    </div>'''

    preview_bar = '''
    <div class="panel" style="left:82px;right:82px;bottom:62px;padding:12px">
      <div class="row" style="margin-bottom:8px">
        <div>
          <strong style="font-size:13px">Box Animate Preview</strong>
          <div style="font-size:10.5px;color:var(--tq)">preview only · saved geometry unchanged</div>
        </div>
        <div style="display:flex;gap:6px">
          <span class="chipbtn" style="min-height:44px;display:inline-flex;align-items:center">Edit in Motion</span>
          <span class="chipbtn" style="min-height:44px;display:inline-flex;align-items:center">Close</span>
        </div>
      </div>
      <div class="row" style="gap:8px">
        <span class="chipbtn" style="min-width:44px;min-height:44px;display:inline-flex;align-items:center;justify-content:center">⏮</span>
        <span class="chipbtn tq" style="min-width:44px;min-height:44px;display:inline-flex;align-items:center;justify-content:center">⏸</span>
        <div style="flex:1;height:10px;background:var(--bg);border-radius:6px;position:relative">
          <div style="width:44%;height:10px;background:var(--tq);border-radius:6px"></div>
          <div style="position:absolute;left:44%;top:-6px;width:22px;height:22px;border-radius:11px;background:#fff;border:2px solid var(--tq)"></div>
        </div>
        <span style="font-size:12px"><b>0:02.2</b> / 0:05.0</span>
      </div>
    </div>'''

    tabs = '<div class="tabs"><span class="tab-on">Rugged Box</span><span>Inner screen 752×835</span></div>'
    write_html(PARAM_MOCKUPS, 'param-addon-16-inner-box-animate', 752, 835, scene + left + right + pill + drawer + preview_bar + tabs)


if __name__ == '__main__':
    build_motion_07()
    build_param_15()
    build_param_16()
