"""Generates HTML mockup frames for separated Move / Rotate / Scale gizmos & persistent Transform panel."""

from pathlib import Path

OUT_DIR = Path(__file__).resolve().parent

BASE_CSS = """
:root {
  --bg: #1b1e21;
  --panel: rgba(38, 42, 46, 0.94);
  --panel2: #2f3439;
  --line: #3a4046;
  --text: #d9dde1;
  --muted: #8b939b;
  --accent: #2ec4c6;
  --orange: #ff8a3d;
  --green: #5cf07c;
  --red: #e5534b;
  --axis-y: #57ab5a;
  --blue: #539bf5;
}
* { box-sizing: border-box; margin: 0; padding: 0; }
body {
  background: var(--bg);
  color: var(--text);
  font-family: Inter, system-ui, -apple-system, "Segoe UI", sans-serif;
  overflow: hidden;
  position: relative;
}
.canvas-bg {
  position: fixed;
  inset: 0;
  background:
    radial-gradient(circle at 54% 44%, #272d34 0%, #1d2126 56%, #16181b 100%);
}
.status-pill {
  position: fixed;
  top: 12px;
  left: 50%;
  transform: translateX(-50%);
  height: 28px;
  padding: 0 14px;
  border-radius: 12px;
  background: var(--panel);
  border: 1px solid var(--line);
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.45);
  z-index: 12;
  white-space: nowrap;
}
.status-pill .kw { color: var(--accent); font-weight: 700; }
.rail {
  position: fixed;
  top: 10px;
  bottom: 52px;
  width: 68px;
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: 14px;
  padding: 6px 4px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.45);
  z-index: 11;
}
.rail--left { left: 8px; }
.rail--right { right: 8px; }
.mode-btn {
  width: 100%;
  height: 26px;
  border-radius: 8px;
  background: var(--bg);
  border: 1px solid var(--line);
  color: var(--text);
  font-size: 11px;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 6px;
}
.rb {
  width: 100%;
  height: 44px;
  border-radius: 10px;
  border: 0;
  background: transparent;
  color: var(--muted);
  font-size: 11px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  position: relative;
}
.rb svg {
  width: 18px;
  height: 18px;
  stroke: currentColor;
  fill: none;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.rb--on {
  background: rgba(46, 196, 198, 0.16);
  color: var(--accent);
  outline: 1.5px solid var(--accent);
  font-weight: 700;
}
.rail-sep { width: 42px; height: 1px; background: var(--line); margin: 3px 0; }
.rail-spacer { flex: 1; }
.units-pill {
  width: 56px;
  height: 26px;
  border-radius: 8px;
  border: 1px solid var(--line);
  background: var(--bg);
  display: grid;
  grid-template-columns: 1fr 1fr;
  padding: 2px;
  font-size: 10px;
  font-weight: 700;
}
.units-pill span {
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 6px;
  color: var(--muted);
}
.units-pill .on {
  background: rgba(46, 196, 198, 0.22);
  color: var(--accent);
}
.tx-panel {
  position: fixed;
  left: 84px;
  top: 56px;
  width: 282px;
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: 16px;
  padding: 12px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.58);
  z-index: 25;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.tx-hd {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.tx-title-wrap {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.tx-title {
  font-size: 12.5px;
  font-weight: 700;
  color: var(--text);
}
.tx-target-pill {
  font-size: 11px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(46, 196, 198, 0.14);
  border: 1px solid rgba(46, 196, 198, 0.45);
  color: var(--accent);
  white-space: nowrap;
}
.tx-close {
  width: 26px;
  height: 26px;
  border-radius: 7px;
  border: 1px solid var(--line);
  background: var(--panel2);
  color: var(--text);
  font-size: 13px;
  display: flex;
  align-items: center;
  justify-content: center;
}
.mode-tabs {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 3px;
  background: var(--bg);
  border: 1px solid var(--line);
  border-radius: 10px;
  padding: 3px;
}
.mode-tab {
  min-height: 28px;
  border-radius: 7px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 11.5px;
  font-weight: 600;
  color: var(--muted);
}
.mode-tab--on {
  background: rgba(46, 196, 198, 0.22);
  color: var(--accent);
  outline: 1px solid rgba(46, 196, 198, 0.55);
}
.dlg-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
}
.dlg-label {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--muted);
  font-weight: 600;
}
.qbadge {
  width: 16px;
  height: 16px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background: var(--bg);
  color: var(--muted);
  font-size: 10px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.qbadge--on {
  border-color: var(--accent);
  color: var(--accent);
  background: rgba(46, 196, 198, 0.16);
}
.dlg-field {
  min-width: 116px;
  height: 28px;
  padding: 0 9px;
  border-radius: 8px;
  background: var(--bg);
  border: 1px solid var(--line);
  color: var(--text);
  font-size: 12.5px;
  font-variant-numeric: tabular-nums;
  display: flex;
  align-items: center;
  justify-content: flex-end;
}
.dlg-field--act {
  border-color: var(--accent);
  box-shadow: 0 0 0 1px rgba(46, 196, 198, 0.35);
}
.seg {
  display: flex;
  background: var(--bg);
  border: 1px solid var(--line);
  border-radius: 8px;
  padding: 2px;
  gap: 2px;
}
.seg span {
  padding: 3px 7px;
  border-radius: 6px;
  font-size: 11px;
  color: var(--muted);
}
.seg .sel {
  background: var(--panel2);
  color: var(--text);
  font-weight: 600;
}
.uniform-btn {
  min-width: 82px;
  height: 26px;
  border-radius: 8px;
  border: 1px solid var(--accent);
  background: rgba(46, 196, 198, 0.18);
  color: var(--accent);
  font-size: 11px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
}
.help-pop {
  background: #14171a;
  border: 1px solid var(--accent);
  border-radius: 10px;
  padding: 7px 9px;
  font-size: 11px;
  line-height: 1.35;
  color: var(--text);
}
.help-pop strong { color: var(--accent); display: block; margin-bottom: 2px; }
.dlg-btns {
  display: flex;
  gap: 8px;
  margin-top: 2px;
}
.dlg-btn {
  flex: 1;
  height: 32px;
  border-radius: 9px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  font-weight: 700;
}
.dlg-btn--no { background: var(--panel2); color: var(--text); }
.dlg-btn--ok { background: var(--accent); color: #0d1f20; }
.outliner {
  position: fixed;
  right: 84px;
  top: 56px;
  width: 244px;
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: 16px;
  padding: 10px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.55);
  z-index: 20;
}
.outliner-hd {
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--muted);
  margin-bottom: 8px;
}
.orow {
  height: 32px;
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 0 8px;
  border-radius: 8px;
  font-size: 12.5px;
}
.orow--sel {
  background: rgba(46, 196, 198, 0.16);
  border: 1px solid rgba(46, 196, 198, 0.65);
  color: var(--accent);
  font-weight: 600;
}
.timeline {
  position: fixed;
  left: 8px;
  right: 8px;
  bottom: 6px;
  height: 38px;
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: 12px;
  padding: 0 10px;
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11.5px;
  z-index: 12;
}
.tchip {
  height: 26px;
  padding: 0 10px;
  border-radius: 7px;
  background: var(--panel2);
  border: 1px solid var(--line);
  display: flex;
  align-items: center;
  color: var(--text);
}
.tchip--sel { border-color: var(--accent); color: var(--accent); }
.tchip--files { margin-left: auto; font-weight: 700; }
.fold-line {
  position: fixed;
  top: 0;
  bottom: 0;
  left: 376px;
  width: 2px;
  background: repeating-linear-gradient(
    to bottom,
    rgba(46, 196, 198, 0.55) 0 6px,
    transparent 6px 12px
  );
  z-index: 40;
}
.fold-tag {
  position: fixed;
  top: 46px;
  left: 384px;
  padding: 2px 7px;
  border-radius: 6px;
  background: rgba(27, 30, 33, 0.9);
  border: 1px solid rgba(46, 196, 198, 0.45);
  color: var(--accent);
  font-size: 10px;
  font-weight: 700;
  z-index: 41;
}
.inner-mode .tx-panel {
  left: 80px;
  top: 52px;
  width: 288px;
  padding: 12px;
}
.inner-mode .mode-tab,
.inner-mode .dlg-field,
.inner-mode .dlg-btn,
.inner-mode .uniform-btn,
.inner-mode .tx-close,
.inner-mode .seg span,
.inner-mode .rb {
  min-height: 44px;
}
.inner-mode .qbadge {
  width: 24px;
  height: 24px;
}
"""


def left_rail_html() -> str:
    items = [
        ("Extrude", "M4 16l8-8 8 8"),
        ("Revolve", "M12 4a8 8 0 1 0 8 8"),
        ("Fillet", "M5 18V9a6 6 0 0 1 6-6h7"),
        ("Hole", "M12 12m-5 0a5 5 0 1 0 10 0a5 5 0 1 0-10 0"),
        ("Split", "M4 12h16M12 4v16"),
        ("Pattern", "M4 4h6v6H4zM14 14h6v6h-6z"),
    ]
    btns = "".join(
        f'<div class="rb"><svg viewBox="0 0 24 24"><path d="{d}"/></svg>{label}</div>'
        for label, d in items
    )
    return f"""
    <div class="rail rail--left">
      <div class="mode-btn"><span>Part</span><span>▾</span></div>
      {btns}
      <div class="rail-spacer"></div>
      <div class="rb"><svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h16"/></svg>Features</div>
    </div>"""


def right_rail_html(active_mode: str, unit: str = "mm") -> str:
    def cls(name: str) -> str:
        return "rb rb--on" if active_mode == name else "rb"

    mm_cls = "on" if unit == "mm" else ""
    in_cls = "on" if unit == "in" else ""
    return f"""
    <div class="rail rail--right">
      <div class="rb"><svg viewBox="0 0 24 24"><path d="M5 3l14 9-6 2-2 6z"/></svg>Select</div>
      <div class="{cls('move')}"><svg viewBox="0 0 24 24"><path d="M12 2v20M2 12h20"/></svg>Move</div>
      <div class="{cls('rotate')}"><svg viewBox="0 0 24 24"><path d="M4 12a8 8 0 1 1 3 6"/></svg>Rotate</div>
      <div class="{cls('scale')}"><svg viewBox="0 0 24 24"><path d="M4 14h6v6H4zM13 4h7v7h-7z"/></svg>Scale</div>
      <div class="rb"><svg viewBox="0 0 24 24"><path d="M3 7h18v10H3z"/></svg>Measure</div>
      <div class="rail-sep"></div>
      <div class="units-pill"><span class="{mm_cls}">mm</span><span class="{in_cls}">in</span></div>
      <div class="rail-spacer"></div>
      <div class="rb"><svg viewBox="0 0 24 24"><path d="M9 14l-4-4 4-4"/></svg>Undo</div>
      <div class="rb"><svg viewBox="0 0 24 24"><path d="M12 8v8M8 12h8"/></svg>Settings</div>
    </div>"""


def scene_svg(width: int, height: int, mode: str, body2_selected: bool) -> str:
    # Isometric box 1 (left-center) and box 2 (right-center)
    b1_stroke = "#ff8a3d" if not body2_selected else "#394047"
    b2_stroke = "#ff8a3d" if body2_selected else "#394047"
    b1_fill = "#a8b0b8" if not body2_selected else "#8c949c"
    b2_fill = "#a8b0b8" if body2_selected else "#8c949c"

    cx, cy = (660, 340) if body2_selected else (500, 370)
    if width < 900:
        cx, cy = (555, 360)

    if body2_selected:
        ox, oy = 605, 310
    else:
        ox, oy = 445, 340
    if width < 900:
        ox, oy = 500, 330

    b1 = (
        f'<g opacity="0.95">'
        f'<polygon points="410,365 495,392 555,360 470,333" fill="{b1_fill}" stroke="{b1_stroke}" stroke-width="2"/>'
        f'<polygon points="410,365 495,392 495,452 410,425" fill="#7d858d" stroke="{b1_stroke}" stroke-width="2"/>'
        f'<polygon points="495,392 555,360 555,420 495,452" fill="#676e75" stroke="{b1_stroke}" stroke-width="2"/>'
        f"</g>"
    )
    b2 = (
        f'<g opacity="0.95">'
        f'<polygon points="620,315 705,342 765,310 680,283" fill="{b2_fill}" stroke="{b2_stroke}" stroke-width="2"/>'
        f'<polygon points="620,315 705,342 705,402 620,375" fill="#7d858d" stroke="{b2_stroke}" stroke-width="2"/>'
        f'<polygon points="705,342 765,310 765,370 705,402" fill="#676e75" stroke="{b2_stroke}" stroke-width="2"/>'
        f"</g>"
    )
    if width < 900:
        b1 = ""
        b2 = (
            f'<g opacity="0.95">'
            f'<polygon points="465,345 555,374 620,338 530,310" fill="{b2_fill}" stroke="#ff8a3d" stroke-width="2"/>'
            f'<polygon points="465,345 555,374 555,436 465,407" fill="#7d858d" stroke="#ff8a3d" stroke-width="2"/>'
            f'<polygon points="555,374 620,338 620,400 555,436" fill="#676e75" stroke="#ff8a3d" stroke-width="2"/>'
            f"</g>"
        )

    ghost = ""
    if mode == "scale":
        gx, gy = (400, 320) if width > 900 else (452, 298)
        ghost = (
            f'<g opacity="0.9">'
            f'<polygon points="{gx},{gy+36} {gx+112},{gy+72} {gx+190},{gy+30} {gx+78},{gy-6}" '
            f'fill="#2ec4c630" stroke="#2ec4c6" stroke-width="2" stroke-dasharray="5 3"/>'
            f'<polygon points="{gx},{gy+36} {gx+112},{gy+72} {gx+112},{gy+146} {gx},{gy+110}" '
            f'fill="#2ec4c620" stroke="#2ec4c6" stroke-width="2"/>'
            f'<polygon points="{gx+112},{gy+72} {gx+190},{gy+30} {gx+190},{gy+104} {gx+112},{gy+146}" '
            f'fill="#2ec4c618" stroke="#2ec4c6" stroke-width="2"/>'
            f"</g>"
        )

    gizmo = ""
    gx, gy = (cx, cy) if width > 900 else (548, 365)
    if mode == "move":
        gizmo = f"""
        <g>
          <polygon points="{gx+20},{gy+6} {gx+48},{gy+15} {gx+48},{gy-12} {gx+20},{gy-21}" fill="#539bf555" stroke="#539bf5" stroke-width="1.6"/>
          <line x1="{gx}" y1="{gy}" x2="{gx+84}" y2="{gy+26}" stroke="#ffd166" stroke-width="4" stroke-linecap="round"/>
          <polygon points="{gx+98},{gy+30} {gx+78},{gy+16} {gx+74},{gy+32}" fill="#ffd166"/>
          <line x1="{gx}" y1="{gy}" x2="{gx+72}" y2="{gy-38}" stroke="#57ab5a" stroke-width="3.5" stroke-linecap="round"/>
          <polygon points="{gx+86},{gy-45} {gx+64},{gy-42} {gx+72},{gy-28}" fill="#57ab5a"/>
          <line x1="{gx}" y1="{gy}" x2="{gx}" y2="{gy-88}" stroke="#539bf5" stroke-width="3.5" stroke-linecap="round"/>
          <polygon points="{gx},{gy-102} {gx-8},{gy-82} {gx+8},{gy-82}" fill="#539bf5"/>
          <circle cx="{gx}" cy="{gy}" r="8" fill="#e9ecef" stroke="#1b1e21" stroke-width="2"/>
          <text x="{gx+106}" y="{gy+34}" fill="#ffd166" font-size="13" font-weight="800">X</text>
          <text x="{gx+90}" y="{gy-44}" fill="#57ab5a" font-size="13" font-weight="800">Y</text>
          <text x="{gx+8}" y="{gy-98}" fill="#539bf5" font-size="13" font-weight="800">Z</text>
        </g>"""
    elif mode == "rotate":
        gizmo = f"""
        <g>
          <ellipse cx="{gx}" cy="{gy}" rx="68" ry="28" fill="none" stroke="#ffd166" stroke-width="4"/>
          <ellipse cx="{gx}" cy="{gy}" rx="28" ry="68" fill="none" stroke="#e5534b" stroke-width="3" opacity="0.9"/>
          <ellipse cx="{gx}" cy="{gy}" rx="54" ry="54" fill="none" stroke="#57ab5a" stroke-width="3" opacity="0.9"/>
          <circle cx="{gx}" cy="{gy}" r="5" fill="#e9ecef" stroke="#1b1e21" stroke-width="1.5"/>
          <text x="{gx+74}" y="{gy+8}" fill="#ffd166" font-size="12" font-weight="800">Rz</text>
          <text x="{gx+6}" y="{gy-72}" fill="#e5534b" font-size="12" font-weight="800">Rx</text>
          <text x="{gx+44}" y="{gy-44}" fill="#57ab5a" font-size="12" font-weight="800">Ry</text>
        </g>"""
    else:
        gizmo = f"""
        <g>
          <line x1="{gx}" y1="{gy}" x2="{gx+80}" y2="{gy+25}" stroke="#e5534b" stroke-width="3.5"/>
          <rect x="{gx+74}" y="{gy+19}" width="14" height="14" rx="2" fill="#e5534b" stroke="#1b1e21" stroke-width="1.5"/>
          <line x1="{gx}" y1="{gy}" x2="{gx+68}" y2="{gy-36}" stroke="#57ab5a" stroke-width="3.5"/>
          <rect x="{gx+62}" y="{gy-43}" width="14" height="14" rx="2" fill="#57ab5a" stroke="#1b1e21" stroke-width="1.5"/>
          <line x1="{gx}" y1="{gy}" x2="{gx}" y2="{gy-82}" stroke="#539bf5" stroke-width="3.5"/>
          <rect x="{gx-7}" y="{gy-90}" width="14" height="14" rx="2" fill="#539bf5" stroke="#1b1e21" stroke-width="1.5"/>
          <rect x="{gx-9}" y="{gy-9}" width="18" height="18" rx="3" fill="#ffd166" stroke="#1b1e21" stroke-width="2"/>
          <text x="{gx+94}" y="{gy+32}" fill="#e5534b" font-size="13" font-weight="800">X</text>
          <text x="{gx+82}" y="{gy-38}" fill="#57ab5a" font-size="13" font-weight="800">Y</text>
          <text x="{gx+10}" y="{gy-86}" fill="#539bf5" font-size="13" font-weight="800">Z</text>
        </g>"""

    return (
        f'<svg width="{width}" height="{height}" style="position:fixed;inset:0;pointer-events:none;z-index:5">'
        '<g stroke="#394450" stroke-width="1" opacity="0.45">'
        '<line x1="220" y1="450" x2="920" y2="300"/><line x1="280" y1="500" x2="980" y2="350"/>'
        '<line x1="340" y1="550" x2="1040" y2="400"/><line x1="350" y1="310" x2="880" y2="490"/>'
        '<line x1="450" y1="280" x2="980" y2="460"/><line x1="550" y1="250" x2="1080" y2="430"/>'
        "</g>"
        f"{b1}{b2}{ghost}{gizmo}</svg>"
    )


def panel_html(
    mode: str,
    target_name: str,
    fields: list[tuple[str, str, bool]],
    show_help: bool = False,
    uniform_on: bool = True,
    snap_label: str = "1 mm",
) -> str:
    def tab_cls(m: str) -> str:
        return "mode-tab mode-tab--on" if mode == m else "mode-tab"

    uniform_row = ""
    if mode == "scale":
        uniform_row = """
        <div class="dlg-row">
          <span class="dlg-label">Uniform <span class="qbadge">?</span></span>
          <div class="uniform-btn"><span>🔒</span><span>On</span></div>
        </div>"""

    rows = "".join(
        f"""
        <div class="dlg-row">
          <span class="dlg-label">{lbl} <span class="qbadge">{'?' if idx == 0 else '?'}</span></span>
          <div class="dlg-field{' dlg-field--act' if act else ''}">{val}</div>
        </div>"""
        for idx, (lbl, val, act) in enumerate(fields)
    )

    help_box = ""
    if show_help:
        help_box = """
        <div class="help-pop">
          <strong>Scale · Uniform</strong>
          Links Sx, Sy, and Sz for exact solid scaling. Switching bodies auto-applies changes while keeping this panel open.
        </div>"""

    snap_opts = ("Off", snap_label, "Grid")
    seg = "".join(
        f'<span class="{"sel" if s == snap_label else ""}">{s}</span>' for s in snap_opts
    )

    return f"""
    <section class="tx-panel">
      <div class="tx-hd">
        <div class="tx-title-wrap">
          <span class="tx-title">Transform</span>
          <span class="tx-target-pill">{target_name}</span>
        </div>
        <div class="tx-close">✕</div>
      </div>
      <div class="mode-tabs">
        <div class="{tab_cls('move')}">Move</div>
        <div class="{tab_cls('rotate')}">Rotate</div>
        <div class="{tab_cls('scale')}">Scale</div>
      </div>
      {help_box}
      {uniform_row}
      {rows}
      <div class="dlg-row">
        <span class="dlg-label">Snap <span class="qbadge">?</span></span>
        <div class="seg">{seg}</div>
      </div>
      <div class="dlg-btns">
        <div class="dlg-btn dlg-btn--no">✕ Close</div>
        <div class="dlg-btn dlg-btn--ok">✓ OK</div>
      </div>
    </section>"""


def outliner_html(selected_body: int) -> str:
    cls1 = "orow orow--sel" if selected_body == 1 else "orow"
    cls2 = "orow orow--sel" if selected_body == 2 else "orow"
    return f"""
    <aside class="outliner">
      <div class="outliner-hd"><span>Outliner</span></div>
      <div class="{cls1}"><span>▫</span><span>Body 1 (Extrude 1)</span></div>
      <div class="{cls2}"><span>▫</span><span>Body 2 (Extrude 2)</span></div>
      <div class="orow"><span>○</span><span>Sketch 1</span></div>
    </aside>"""


def timeline_html() -> str:
    return """
    <footer class="timeline">
      <div class="tchip tchip--sel">Extrude 1</div>
      <div class="tchip">Extrude 2</div>
      <div class="tchip">Move 1 · Body 1</div>
      <div class="tchip tchip--files">Files</div>
    </footer>"""


def build_doc(
    filename: str,
    *,
    width: int,
    height: int,
    mode: str,
    target_name: str,
    selected_body: int,
    fields: list[tuple[str, str, bool]],
    snap_label: str,
    pill_text: str,
    show_help: bool = False,
    inner: bool = False,
) -> None:
    body_cls = "inner-mode" if inner else ""
    fold = (
        '<div class="fold-line"></div><div class="fold-tag">Fold x = 376 px</div>'
        if inner
        else ""
    )
    outliner = "" if inner else outliner_html(selected_body)
    html = f"""<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><style>{BASE_CSS}
body {{ width: {width}px; height: {height}px; }}
</style></head>
<body class="{body_cls}">
  <div class="canvas-bg"></div>
  <div class="status-pill"><span class="kw">Transform</span> · <span>{pill_text}</span></div>
  {left_rail_html()}
  {right_rail_html(mode)}
  {scene_svg(width, height, mode, selected_body == 2)}
  {panel_html(mode, target_name, fields, show_help=show_help, snap_label=snap_label)}
  {outliner}
  {timeline_html()}
  {fold}
</body>
</html>"""
    (OUT_DIR / filename).write_text(html, encoding="utf-8")


def main() -> None:
    build_doc(
        "move-gizmo-03-move-mode-desktop.html",
        width=1280,
        height=720,
        mode="move",
        target_name="Body 1",
        selected_body=1,
        fields=[("X", "25.00 mm", True), ("Y", "0.00 mm", False), ("Z", "0.00 mm", False)],
        snap_label="1 mm",
        pill_text="Body 1 · Move · drag arrows or planes · panel stays open",
    )
    build_doc(
        "move-gizmo-04-rotate-mode-desktop.html",
        width=1280,
        height=720,
        mode="rotate",
        target_name="Body 2",
        selected_body=2,
        fields=[("Rx", "0.0°", False), ("Ry", "0.0°", False), ("Rz", "30.0°", True)],
        snap_label="5°",
        pill_text="Body 2 · Rotate · switched body, panel stayed open",
    )
    build_doc(
        "move-gizmo-05-scale-mode-desktop.html",
        width=1280,
        height=720,
        mode="scale",
        target_name="Body 1",
        selected_body=1,
        fields=[("Sx", "1.25 ×", True), ("Sy", "1.25 ×", True), ("Sz", "1.25 ×", True)],
        snap_label="0.05×",
        pill_text="Body 1 · Scale (Uniform) · cyan preview",
        show_help=True,
    )
    build_doc(
        "move-gizmo-06-transform-inner.html",
        width=752,
        height=835,
        mode="scale",
        target_name="Body 2",
        selected_body=2,
        fields=[("Sx", "1.20 ×", True), ("Sy", "1.20 ×", True), ("Sz", "1.20 ×", True)],
        snap_label="0.05×",
        pill_text="Body 2 · Scale · >= 44 px targets",
        inner=True,
    )


if __name__ == "__main__":
    main()
