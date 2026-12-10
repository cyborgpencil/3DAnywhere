import { useEffect, useRef, type ReactElement } from 'react';
import type { LaserSimulationResult } from './camLaserSim';
import './camMode.css';

function LaserBurnPreviewCanvas(props: {
  readonly simResult: LaserSimulationResult | null;
}): ReactElement {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    const sim = props.simResult;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.fillStyle = '#cfa97a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (!sim || sim.width <= 0 || sim.height <= 0) return;
    const cellW = canvas.width / sim.width;
    const cellH = canvas.height / sim.height;
    for (let y = 0; y < sim.height; y += 1) {
      for (let x = 0; x < sim.width; x += 1) {
        const burn = sim.burnGrid[y * sim.width + x] ?? 0;
        if (burn <= 0) continue;
        const shade = Math.max(16, Math.round(205 - (burn / 255) * 185));
        ctx.fillStyle = `rgb(${String(shade)}, ${String(Math.round(shade * 0.68))}, ${String(Math.round(shade * 0.4))})`;
        ctx.fillRect(x * cellW, (sim.height - 1 - y) * cellH, Math.ceil(cellW), Math.ceil(cellH));
      }
    }
  }, [props.simResult]);
  return (
    <canvas
      ref={canvasRef}
      width={256}
      height={120}
      className="cam-laser-burn-canvas"
      data-testid="cam-laser-burn-canvas"
    />
  );
}

/** Laser burn simulation canvas, progress scrub, metrics, and `tmp.gcode` download action. */
export function LaserSimulateTab(props: {
  readonly busy: boolean;
  readonly hasResult: boolean;
  readonly simResult: LaserSimulationResult | null;
  readonly simProgress: number;
  readonly onChangeProgress: (p: number) => void;
  readonly onSimulate: (p?: number) => void;
  readonly onDownloadTmp: () => void;
}): ReactElement {
  return (
    <div data-testid="cam-laser-simulate-tab">
      <LaserBurnPreviewCanvas simResult={props.simResult} />
      <div className="dlg-row" style={{ marginTop: 6 }}>
        <span className="dlg-row__label">Progress {Math.round(props.simProgress * 100)}%</span>
        <input
          type="range"
          min={0.1}
          max={1}
          step={0.1}
          data-testid="cam-laser-sim-scrub"
          value={props.simProgress}
          onChange={(e) => {
            const p = Number(e.target.value);
            props.onChangeProgress(p);
            props.onSimulate(p);
          }}
        />
      </div>
      <div className="cam-summary" data-testid="cam-laser-sim-stats">
        {props.simResult ? (
          <>
            Burn {props.simResult.burnAreaMm2.toFixed(1)} mm² · Peak {props.simResult.maxPowerPct}%
            · Cut {props.simResult.cutLengthMm.toFixed(1)} mm · ~
            {props.simResult.estMinutes.toFixed(2)} min
          </>
        ) : (
          'Generate laser G-code then click Simulate .gcode'
        )}
      </div>
      {props.simResult && props.simResult.warnings.length > 0 ? (
        <div className="cam-warn-bar" data-testid="cam-laser-sim-warnings">
          {props.simResult.warnings[0]?.message}
        </div>
      ) : null}
      <div className="dlg-btns">
        <button
          type="button"
          className="dlg-btn cam-btn--sec"
          data-testid="cam-laser-sim-btn"
          disabled={!props.hasResult || props.busy}
          onClick={() => {
            props.onSimulate(props.simProgress);
          }}
        >
          Simulate .gcode
        </button>
        <button
          type="button"
          className="dlg-btn dlg-btn--ok"
          data-testid="cam-laser-sim-download-btn"
          disabled={!props.hasResult}
          onClick={props.onDownloadTmp}
        >
          Save tmp.gcode
        </button>
      </div>
    </div>
  );
}
