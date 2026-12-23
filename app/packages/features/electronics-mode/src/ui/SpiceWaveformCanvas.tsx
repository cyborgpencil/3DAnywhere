import { useRef, useState, type ReactElement } from 'react';
import type { SpiceSimulationResult, SpiceTraceSeries } from '../model/spiceSolverEngine';
import { useNonPassiveWheelPreventDefault } from './schematicViewport';

function buildPolyline(
  trace: SpiceTraceSeries,
  xVals: readonly number[],
  logX: boolean,
  rect: { readonly x: number; readonly y: number; readonly w: number; readonly h: number },
): string {
  const vals = trace.values;
  if (vals.length === 0 || xVals.length === 0) return '';
  const xMinRaw = xVals[0] ?? 0;
  const xMaxRaw = xVals[xVals.length - 1] ?? 1;
  const xMin = logX ? Math.log10(Math.max(1e-3, xMinRaw)) : xMinRaw;
  const xMax = logX ? Math.log10(Math.max(1e-2, xMaxRaw)) : xMaxRaw;
  const xSpan = Math.max(1e-6, xMax - xMin);
  const yMin = Math.min(...vals);
  const yMax = Math.max(...vals);
  const ySpan = Math.max(1e-3, yMax - yMin);
  const pts: string[] = [];
  for (let i = 0; i < vals.length; i += 1) {
    const xv = logX ? Math.log10(Math.max(1e-3, xVals[i] ?? xMinRaw)) : (xVals[i] ?? xMinRaw);
    const yv = vals[i] ?? 0;
    const px = rect.x + ((xv - xMin) / xSpan) * rect.w;
    const py = rect.y + rect.h - ((yv - yMin) / ySpan) * rect.h;
    pts.push(`${px.toFixed(1)},${py.toFixed(1)}`);
  }
  return pts.join(' ');
}

function renderGrid(rect: {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}): ReactElement {
  const hLines = [0.25, 0.5, 0.75];
  const vLines = [0.2, 0.4, 0.6, 0.8];
  return (
    <g stroke="#262f38" strokeWidth={0.4} strokeDasharray="1.8 1.8">
      {hLines.map((f) => (
        <line
          key={`h-${String(f)}`}
          x1={rect.x}
          y1={rect.y + rect.h * f}
          x2={rect.x + rect.w}
          y2={rect.y + rect.h * f}
        />
      ))}
      {vLines.map((f) => (
        <line
          key={`v-${String(f)}`}
          x1={rect.x + rect.w * f}
          y1={rect.y}
          x2={rect.x + rect.w * f}
          y2={rect.y + rect.h}
        />
      ))}
    </g>
  );
}

function renderOpTable(result: SpiceSimulationResult): ReactElement {
  const entries = Object.entries(result.nodeVoltages).filter(([n]) => n !== '0');
  return (
    <g data-testid="sim-wave-trace-0">
      <rect
        x={14}
        y={14}
        width={172}
        height={86}
        rx={3}
        fill="rgba(255,255,255,0.03)"
        stroke="#333c46"
        strokeWidth={0.6}
      />
      <text x={22} y={28} fontSize={6.2} fill="#2ec4c6" fontWeight={700}>
        DC Operating Point ({result.title})
      </text>
      {entries.slice(0, 6).map(([node, v], idx) => (
        <text key={node} x={22} y={42 + idx * 9.5} fontSize={5.4} fill="#e5e9ed">
          V({node}) = {v.toFixed(4)} V
        </text>
      ))}
    </g>
  );
}

function renderCurves(result: SpiceSimulationResult): ReactElement {
  const isBode = result.analysis === 'ac' && result.traces.length >= 2;
  return (
    <g>
      {result.traces.map((tr, idx) => {
        const rect = isBode
          ? idx === 0
            ? { x: 14, y: 12, w: 172, h: 42 }
            : { x: 14, y: 62, w: 172, h: 42 }
          : { x: 14, y: 14, w: 172, h: 86 };
        const pts = buildPolyline(tr, result.xValues, result.logX, rect);
        const minV = Math.min(...tr.values);
        const maxV = Math.max(...tr.values);
        return (
          <g key={tr.label} data-testid={`sim-wave-trace-${String(idx)}`}>
            {(idx === 0 || isBode) && (
              <>
                <rect
                  x={rect.x}
                  y={rect.y}
                  width={rect.w}
                  height={rect.h}
                  fill="rgba(255,255,255,0.02)"
                  stroke="#333c46"
                  strokeWidth={0.5}
                />
                {renderGrid(rect)}
              </>
            )}
            <polyline fill="none" stroke={tr.colorHex} strokeWidth={1.15} points={pts} />
            <text
              x={rect.x + 3.5}
              y={rect.y + 7}
              fontSize={4.8}
              fill={tr.colorHex}
              fontWeight={700}
            >
              {tr.label}: {minV.toFixed(1)}..{maxV.toFixed(1)} {tr.unit}
            </text>
          </g>
        );
      })}
      <text x={100} y={111} fontSize={4.6} fill="#9aa5b1" textAnchor="middle">
        X: {result.xLabel}
        {result.cutoffHz !== undefined ? ` · fc (-3 dB) ≈ ${result.cutoffHz.toFixed(1)} Hz` : ''}
      </text>
    </g>
  );
}

function SimWaveformFooter(props: { readonly result: SpiceSimulationResult }): ReactElement {
  const { result } = props;
  const opEntries = Object.entries(result.nodeVoltages)
    .filter(([n]) => n !== '0')
    .slice(0, 4);
  return (
    <div className="sim-wave-footer">
      <div className="sim-wave-meta">
        <strong>{result.title}</strong>
        <span>
          {result.analysis.toUpperCase()} · {String(result.xValues.length)} pts ·{' '}
          {String(result.elapsedMs)} ms
          {result.cutoffHz !== undefined ? ` · fc ≈ ${result.cutoffHz.toFixed(1)} Hz` : ''}
        </span>
      </div>
      {opEntries.length > 0 && (
        <div className="sim-wave-nodes">
          {opEntries.map(([node, v]) => (
            <span key={node} className="sim-node-pill">
              V({node}) = {v.toFixed(2)} V
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function SimHudBar(props: {
  readonly onZoomIn: () => void;
  readonly onZoomOut: () => void;
  readonly onPanRight: () => void;
  readonly onFit: () => void;
}): ReactElement {
  return (
    <div className="elec-stage-hud">
      <button
        type="button"
        className="elec-hud-btn"
        data-testid="sim-zoom-in"
        onClick={props.onZoomIn}
      >
        +
      </button>
      <button
        type="button"
        className="elec-hud-btn"
        data-testid="sim-zoom-out"
        onClick={props.onZoomOut}
      >
        −
      </button>
      <button
        type="button"
        className="elec-hud-btn"
        data-testid="sim-pan-right"
        onClick={props.onPanRight}
      >
        →
      </button>
      <button
        type="button"
        className="elec-hud-btn"
        data-testid="sim-zoom-fit"
        onClick={props.onFit}
      >
        Fit
      </button>
    </div>
  );
}

/** Interactive pan/zoom SVG waveform viewer for DC OP, DC Sweep, AC Bode, and Transient traces. */
export function SpiceWaveformCanvas(props: {
  readonly result: SpiceSimulationResult | null;
}): ReactElement {
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const wrapRef = useRef<HTMLDivElement>(null);

  useNonPassiveWheelPreventDefault(wrapRef);

  const w = 200 / zoom;
  const h = 118 / zoom;
  const vb = `${String(100 + pan.x - w / 2)} ${String(59 + pan.y - h / 2)} ${String(w)} ${String(h)}`;

  return (
    <div
      ref={wrapRef}
      className="mfg-canvas-wrap sim-wave-wrap"
      data-testid="sim-waveform-canvas"
      onWheel={(ev) => {
        setZoom((z) => Math.max(0.5, Math.min(8, z * (ev.deltaY < 0 ? 1.15 : 0.87))));
      }}
    >
      <SimHudBar
        onZoomIn={() => {
          setZoom((z) => Math.min(8, z * 1.25));
        }}
        onZoomOut={() => {
          setZoom((z) => Math.max(0.5, z / 1.25));
        }}
        onPanRight={() => {
          setPan((p) => ({ x: p.x + 18 / zoom, y: p.y }));
        }}
        onFit={() => {
          setPan({ x: 0, y: 0 });
          setZoom(1);
        }}
      />
      <div className="sim-wave-stage">
        <svg
          className="sim-wave-svg"
          viewBox={vb}
          preserveAspectRatio="xMidYMid meet"
          role="img"
          aria-label="SPICE waveform viewer"
        >
          {props.result ? (
            props.result.analysis === 'op' ? (
              renderOpTable(props.result)
            ) : (
              renderCurves(props.result)
            )
          ) : (
            <text x={100} y={59} fontSize={5.5} fill="#9aa5b1" textAnchor="middle">
              Click Run Sim to compute offline SPICE waveforms
            </text>
          )}
        </svg>
      </div>
      {props.result && <SimWaveformFooter result={props.result} />}
    </div>
  );
}
