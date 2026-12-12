"""Generates HTML mockups for Q-128 Right-Rail mm/in Toggle + Real-Time Panel Units."""
import os

HERE = os.path.dirname(os.path.abspath(__file__))

BASE_CSS = """
:root {
  --bg: #1b1e21;
  --panel: #262a2e;
  --panel2: #2f3439;
  --line: #3a4046;
  --text: #d9dde1;
  --muted: #8b939b;
  --accent: #2ec4c6;
  --orange: #ff8a3d;
  --green: #5cf07c;
}
* { box-sizing: border-box; margin: 0; padding: 0; }
body {
  background: var(--bg);
  color: var(--text);
  font-family: Inter, system-ui, -apple-system, sans-serif;
  overflow: hidden;
}
.canvas-bg {
  position: fixed; inset: 0;
  background:
    linear-gradient(to right, rgba(255,255,255,0.03) 1px, transparent 1px) 0 0 / 32px 32px,
    linear-gradient(to bottom, rgba(255,255,255,0.03) 1px, transparent 1px) 0 0 / 32px 32px,
    radial-gradient(circle at 54% 48%, #24292f 0%, #1b1e21 72%);
}
.status-pill {
  position: fixed; top: 12px; left: 50%; transform: translateX(-50%);
  height: 28px; padding: 0 14px; border-radius: 12px;
  background: rgba(38,42,46,0.94); border: 1px solid var(--line);
  display: flex; align-items: center; gap: 6px; font-size: 12px;
  box-shadow: 0 4px 14px rgba(0,0,0,0.4); z-index: 12; white-space: nowrap;
}
.status-pill .kw { color: var(--accent); font-weight: 700; }
.rail {
  position: fixed; top: 10px; bottom: 52px; width: 68px;
  background: var(--panel); border: 1px solid var(--line); border-radius: 14px;
  padding: 6px 4px; display: flex; flex-direction: column; align-items: center; gap: 3px;
  box-shadow: 0 6px 18px rgba(0,0,0,0.45); z-index: 11;
}
.rail--left { left: 8px; }
.rail--right { right: 8px; }
.mode-btn {
  width: 100%; height: 24px; border-radius: 8px; background: var(--bg);
  border: 1px solid var(--line); color: var(--text); font-size: 11px; font-weight: 700;
  display: flex; align-items: center; justify-content: space-between; padding: 0 6px;
}
.rb {
  width: 100%; height: 42px; border-radius: 10px; border: 0;
  background: transparent; color: var(--muted); font-size: 10.5px;
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px;
  position: relative;
}
.rb--on {
  background: rgba(46,196,198,0.14); color: var(--accent);
  outline: 1.5px solid var(--accent); font-weight: 700;
}
.rb__dot {
  position: absolute; top: 5px; right: 9px; width: 7px; height: 7px;
  border-radius: 50%; background: var(--green); box-shadow: 0 0 6px var(--green);
}
.rail-sep { width: 40px; height: 1px; background: var(--line); margin: 2px 0; flex-shrink: 0; }
.rail-spacer { flex: 1 1 auto; }
.rail-units {
  width: 100%; height: 28px; padding: 2px; border-radius: 9px;
  border: 1px solid var(--accent); background: var(--bg);
  display: grid; grid-template-columns: 1fr 1fr; gap: 2px; align-items: center;
  box-shadow: 0 0 0 1px rgba(46,196,198,0.22);
}
.rail-units__seg {
  height: 100%; border-radius: 6px; display: flex; align-items: center; justify-content: center;
  font-size: 11px; font-weight: 700; color: var(--muted);
}
.rail-units__seg--on {
  background: rgba(46,196,198,0.24); color: var(--accent);
}
.card {
  position: fixed; background: rgba(38,42,46,0.96); border: 1px solid var(--line);
  border-radius: 16px; padding: 12px; box-shadow: 0 10px 28px rgba(0,0,0,0.55); z-index: 20;
}
.paddon-card { left: 86px; top: 50px; width: 328px; max-height: 604px; display: flex; flex-direction: column; gap: 8px; }
.card-hd { display: flex; justify-content: space-between; align-items: center; font-size: 13px; font-weight: 700; }
.badge-unit {
  font-size: 11px; padding: 2px 8px; border-radius: 999px;
  background: rgba(46,196,198,0.16); color: var(--accent); border: 1px solid rgba(46,196,198,0.45);
}
.field-row {
  display: flex; justify-content: space-between; align-items: center;
  padding: 5px 8px; border-radius: 8px; background: var(--panel2); font-size: 12px;
}
.field-val {
  min-width: 82px; text-align: right; padding: 3px 8px; border-radius: 6px;
  background: var(--bg); border: 1px solid var(--line); color: var(--text); font-weight: 600; font-size: 12px;
}
.field-val--hi { border-color: var(--accent); color: var(--accent); }
.cutlist-box {
  background: var(--bg); border: 1px solid var(--line); border-radius: 10px; padding: 8px;
  font-size: 11px; display: flex; flex-direction: column; gap: 4px;
}
.cutlist-row { display: flex; justify-content: space-between; gap: 6px; color: var(--text); }
.cutlist-row span:last-child { color: var(--accent); font-variant-numeric: tabular-nums; }
.bom-bar {
  display: grid; grid-template-columns: 1fr 1fr; gap: 6px;
  background: var(--panel2); border-radius: 8px; padding: 7px 8px; font-size: 11px;
}
.bom-bar strong { color: var(--text); display: block; font-size: 12px; }
.snap-pop {
  right: 86px; top: 248px; width: 214px;
  display: flex; flex-direction: column; gap: 6px;
}
.snap-row { display: flex; justify-content: space-between; align-items: center; font-size: 12px; }
.snap-gs {
  padding: 2px 8px; border-radius: 6px; background: var(--bg); border: 1px solid var(--accent);
  color: var(--accent); font-weight: 700; font-size: 12px;
}
.measure-pop {
  right: 86px; top: 52px; width: 224px; display: flex; flex-direction: column; gap: 6px;
}
.measure-read {
  padding: 6px 8px; border-radius: 8px; background: var(--bg); border: 1px solid var(--line);
  font-size: 12px; display: flex; justify-content: space-between;
}
.measure-read strong { color: var(--accent); }
.bottom-bar {
  position: fixed; left: 8px; right: 8px; bottom: 8px; height: 38px;
  background: var(--panel); border: 1px solid var(--line); border-radius: 14px;
  padding: 0 10px; display: flex; align-items: center; justify-content: space-between;
  font-size: 11.5px; z-index: 11;
}
.chip {
  padding: 4px 10px; border-radius: 8px; background: var(--panel2); border: 1px solid var(--line);
  font-weight: 600;
}
.chip--accent { border-color: rgba(46,196,198,0.5); color: var(--accent); background: rgba(46,196,198,0.12); }
.cursor-read { color: var(--text); font-variant-numeric: tabular-nums; font-weight: 600; }
.dim-tag {
  position: fixed; left: 530px; top: 388px;
  padding: 3px 9px; border-radius: 8px; background: rgba(38,42,46,0.95);
  border: 1.5px solid var(--orange); color: var(--orange); font-size: 12px; font-weight: 700;
}
.model-box {
  position: fixed; left: 490px; top: 150px; width: 320px; height: 220px;
  pointer-events: none;
}
.callout {
  position: fixed; right: 84px; bottom: 132px;
  padding: 4px 9px; border-radius: 8px; background: rgba(46,196,198,0.16);
  border: 1px solid var(--accent); color: var(--accent); font-size: 11px; font-weight: 700;
  z-index: 25;
}
"""


def render_desktop(unit: str, out_name: str) -> None:
    is_in = unit == "in"
    w_lbl = "Width W (in)" if is_in else "Width W (mm)"
    d_lbl = "Depth D (in)" if is_in else "Depth D (mm)"
    h_lbl = "Height H (in)" if is_in else "Height H (mm)"
    t_lbl = "Actual sheet t (in)" if is_in else "Actual sheet t (mm)"
    w_val = "27.559" if is_in else "700"
    d_val = "23.622" if is_in else "600"
    h_val = "31.496" if is_in else "800"
    t_val = "0.719" if is_in else "18.26"
    cut_hdr = "Cut List (in / mm)" if is_in else "Cut List (mm / in)"
    cut_a = '31.50" × 22.90" × 0.72"' if is_in else '800 × 581.74 × 18.26'
    cut_b = '26.84" × 22.90" × 0.72"' if is_in else '681.74 × 581.74 × 18.26'
    bom_wt = "48.9 lb (22.2 kg)" if is_in else "22.2 kg"
    bom_gl = "2.91 ft² (0.27 m²)" if is_in else "0.27 m²"
    meas_dist = "27.559 in" if is_in else "700.00 mm"
    meas_dx = "23.622 in" if is_in else "600.00 mm"
    snap_gs = "0.197 in" if is_in else "5 mm"
    cursor_txt = "X 4.102  Y 2.441 in" if is_in else "X 104.20  Y 62.00 mm"
    dim_txt = "2.000 in" if is_in else "50.80 mm"
    mm_cls = "rail-units__seg" + ("" if is_in else " rail-units__seg--on")
    in_cls = "rail-units__seg" + (" rail-units__seg--on" if is_in else "")
    title_unit = "Inches (in)" if is_in else "Millimetres (mm)"

    html = f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><style>{BASE_CSS}</style></head>
<body>
  <div class="canvas-bg"></div>
  <div class="status-pill"><span>Untitled · Part 1 ·</span><span class="kw">Parametric Enclosure ({title_unit})</span></div>

  <svg class="model-box" viewBox="0 0 320 220">
    <polygon points="60,55 215,28 275,68 120,96" fill="#cfd6dd" fill-opacity="0.22" stroke="#2ec4c6" stroke-width="2"/>
    <polygon points="60,55 120,96 120,196 60,152" fill="#9aa4af" fill-opacity="0.28" stroke="#e9ecef" stroke-width="1.5"/>
    <polygon points="120,96 275,68 275,168 120,196" fill="#7c8792" fill-opacity="0.22" stroke="#e9ecef" stroke-width="1.5"/>
    <rect x="148" y="106" width="96" height="58" rx="4" transform="skewY(-10)" fill="#2ec4c6" fill-opacity="0.12" stroke="#2ec4c6" stroke-width="1.4"/>
  </svg>
  <div class="dim-tag">{dim_txt}</div>

  <nav class="rail rail--left">
    <div class="mode-btn"><span>Part</span><span>▾</span></div>
    <div class="rb">Extrude</div>
    <div class="rb">Revolve</div>
    <div class="rb">Fillet</div>
    <div class="rb">Hole</div>
    <div class="rb">Boolean</div>
    <div class="rb rb--on">More ▸</div>
    <div class="rail-spacer"></div>
    <div class="rb">Features</div>
  </nav>

  <section class="card paddon-card">
    <div class="card-hd">
      <span>Parametric Enclosure</span>
      <span class="badge-unit">Live: {unit}</span>
    </div>
    <div class="field-row"><span>{w_lbl}</span><span class="field-val field-val--hi">{w_val}</span></div>
    <div class="field-row"><span>{d_lbl}</span><span class="field-val">{d_val}</span></div>
    <div class="field-row"><span>{h_lbl}</span><span class="field-val">{h_val}</span></div>
    <div class="field-row"><span>{t_lbl}</span><span class="field-val field-val--hi">{t_val}</span></div>
    <div class="cutlist-box">
      <strong style="color:var(--muted)">{cut_hdr}</strong>
      <div class="cutlist-row"><span>Left/Right Side (×2)</span><span>{cut_a}</span></div>
      <div class="cutlist-row"><span>Top/Bottom (×2)</span><span>{cut_b}</span></div>
    </div>
    <div class="bom-bar">
      <div><span style="color:var(--muted)">Total weight</span><strong>{bom_wt}</strong></div>
      <div><span style="color:var(--muted)">Glazing area</span><strong>{bom_gl}</strong></div>
    </div>
  </section>

  <section class="card measure-pop">
    <div class="card-hd"><span>Measure (2-point)</span><span class="badge-unit">{unit}</span></div>
    <div class="measure-read"><span>Distance</span><strong>{meas_dist}</strong></div>
    <div class="measure-read"><span>ΔX</span><strong>{meas_dx}</strong></div>
  </section>

  <section class="card snap-pop">
    <div class="card-hd"><span>Snapping</span><span style="color:var(--green);font-size:11px">ON</span></div>
    <div class="snap-row"><span>Grid spacing</span><span class="snap-gs">{snap_gs}</span></div>
    <div class="snap-row" style="color:var(--muted)"><span>Node / Endpoint</span><span>✓</span></div>
  </section>

  <nav class="rail rail--right">
    <div class="rb">Select</div>
    <div class="rb">Move</div>
    <div class="rb">Array</div>
    <div class="rb rb--on">Measure</div>
    <div class="rail-sep"></div>
    <div class="rb"><span class="rb__dot"></span>Snap</div>
    <div class="rb">Show</div>
    <div class="rail-units" aria-label="Right rail unit toggle">
      <span class="{mm_cls}">mm</span>
      <span class="{in_cls}">in</span>
    </div>
    <div class="rail-spacer"></div>
    <div class="rail-sep"></div>
    <div class="rb">Undo</div>
    <div class="rb">Redo</div>
    <div class="rail-sep"></div>
    <div class="rb">Settings</div>
  </nav>

  <div class="callout">One-tap right-rail {unit} toggle · stays open</div>

  <footer class="bottom-bar">
    <div style="display:flex;gap:6px;align-items:center">
      <span class="chip chip--accent">Enclosure (14 ops) ▾</span>
      <span class="chip">Ex1</span>
    </div>
    <div style="display:flex;gap:14px;align-items:center">
      <span style="color:var(--muted)">9 bodies</span>
      <span class="cursor-read">{cursor_txt}</span>
      <span class="chip">Files · Untitled</span>
    </div>
  </footer>
</body></html>"""
    with open(os.path.join(HERE, out_name), "w", encoding="utf-8") as f:
        f.write(html)


def render_inner() -> None:
    css = BASE_CSS + """
.crease {
  position: fixed; top: 0; bottom: 0; left: 376px; width: 1px;
  border-left: 1px dashed rgba(255,138,61,0.55); z-index: 30; pointer-events: none;
}
.crease-lbl {
  position: fixed; top: 44px; left: 382px; font-size: 10px; color: var(--orange);
  font-weight: 700; z-index: 30;
}
.paddon-card { left: 82px; top: 52px; width: 282px; }
.snap-pop { right: 82px; top: 320px; width: 212px; }
.rail { width: 66px; }
.rail-units { height: 44px; min-height: 44px; border-radius: 11px; }
.rail-units__seg { font-size: 12px; }
.bottom-split {
  position: fixed; left: 8px; right: 8px; bottom: 6px; height: 48px;
  display: grid; grid-template-columns: 1fr 1fr; gap: 16px; z-index: 11;
}
.bottom-pill {
  background: var(--panel); border: 1px solid var(--line); border-radius: 14px;
  display: flex; align-items: center; justify-content: space-between; padding: 0 8px;
  font-size: 11.5px;
}
"""
    html = f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><style>{css}</style></head>
<body>
  <div class="canvas-bg"></div>
  <div class="crease"></div>
  <div class="crease-lbl">x = 376 px fold</div>
  <div class="status-pill"><span>Untitled · Part 1 ·</span><span class="kw">Parametric Enclosure (in)</span></div>

  <nav class="rail rail--left">
    <div class="mode-btn"><span>Part</span><span>▾</span></div>
    <div class="rb">Extrude</div>
    <div class="rb">Revolve</div>
    <div class="rb">Fillet</div>
    <div class="rb">Hole</div>
    <div class="rb rb--on">More ▸</div>
    <div class="rail-spacer"></div>
    <div class="rb">Features</div>
  </nav>

  <section class="card paddon-card">
    <div class="card-hd"><span>Parametric Enclosure</span><span class="badge-unit">Live: in</span></div>
    <div class="field-row"><span>Width W (in)</span><span class="field-val field-val--hi">27.559</span></div>
    <div class="field-row"><span>Depth D (in)</span><span class="field-val">23.622</span></div>
    <div class="field-row"><span>Actual sheet t (in)</span><span class="field-val field-val--hi">0.719</span></div>
    <div class="cutlist-box">
      <strong style="color:var(--muted)">Cut List (in / mm)</strong>
      <div class="cutlist-row"><span>Side (×2)</span><span>31.50" × 22.90"</span></div>
      <div class="cutlist-row"><span>Top/Bot (×2)</span><span>26.84" × 22.90"</span></div>
    </div>
    <div class="bom-bar">
      <div><span style="color:var(--muted)">Weight</span><strong>48.9 lb</strong></div>
      <div><span style="color:var(--muted)">Glazing</span><strong>2.91 ft²</strong></div>
    </div>
  </section>

  <section class="card snap-pop">
    <div class="card-hd"><span>Snapping</span><span style="color:var(--green);font-size:11px">ON</span></div>
    <div class="snap-row"><span>Grid spacing</span><span class="snap-gs">0.197 in</span></div>
  </section>

  <nav class="rail rail--right">
    <div class="rb">Select</div>
    <div class="rb">Move</div>
    <div class="rb">Array</div>
    <div class="rb">Measure</div>
    <div class="rail-sep"></div>
    <div class="rb"><span class="rb__dot"></span>Snap</div>
    <div class="rb">Show</div>
    <div class="rail-units" aria-label="Right rail unit toggle 44px target">
      <span class="rail-units__seg">mm</span>
      <span class="rail-units__seg rail-units__seg--on">in</span>
    </div>
    <div class="rail-spacer"></div>
    <div class="rail-sep"></div>
    <div class="rb">Undo</div>
    <div class="rb">Redo</div>
    <div class="rail-sep"></div>
    <div class="rb">Settings</div>
  </nav>

  <div class="callout" style="bottom:205px">44 px touch target · right half</div>

  <div class="bottom-split">
    <div class="bottom-pill">
      <span class="chip chip--accent">Enclosure (14) ▾</span>
      <span style="color:var(--muted)">◀ ▶</span>
    </div>
    <div class="bottom-pill">
      <span class="chip">+ Sketch</span>
      <span class="chip">Files · Untitled</span>
    </div>
  </div>
</body></html>"""
    with open(os.path.join(HERE, "unit-toggle-03-inner-in.html"), "w", encoding="utf-8") as f:
        f.write(html)


if __name__ == "__main__":
    render_desktop("mm", "unit-toggle-01-desktop-mm.html")
    render_desktop("in", "unit-toggle-02-desktop-in.html")
    render_inner()
    print("Generated unit-toggle-01..03 HTML frames.")
