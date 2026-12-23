import { useRef, useState, type ReactElement } from 'react';
import type { ElectronicsLibraryPart } from '../library';
import { useNonPassiveWheelPreventDefault } from './schematicViewport';

export type LibPreviewMode = 'symbol' | 'footprint' | '3d';

function renderSymbolPreview(part: ElectronicsLibraryPart): ReactElement {
  return (
    <g>
      {part.graphics.map((g, i) => {
        if (g.kind === 'rect') {
          return (
            <rect
              key={i}
              x={g.xMm}
              y={g.yMm}
              width={g.wMm}
              height={g.hMm}
              fill="none"
              stroke="#e5e9ed"
              strokeWidth={0.28}
            />
          );
        }
        if (g.kind === 'line') {
          return (
            <line
              key={i}
              x1={g.x1Mm}
              y1={g.y1Mm}
              x2={g.x2Mm}
              y2={g.y2Mm}
              stroke="#e5e9ed"
              strokeWidth={0.28}
            />
          );
        }
        if (g.kind === 'circle') {
          return (
            <circle
              key={i}
              cx={g.cxMm}
              cy={g.cyMm}
              r={g.rMm}
              fill="none"
              stroke="#e5e9ed"
              strokeWidth={0.28}
            />
          );
        }
        return null;
      })}
      {part.pins.map((pin) => (
        <g key={pin.number} data-testid={`lib-preview-pin-${pin.number}`}>
          <circle cx={pin.xMm} cy={pin.yMm} r={0.42} fill="#2ec4c6" />
          <text x={pin.xMm} y={pin.yMm - 0.8} fontSize={1.2} fill="#a9b4bf" textAnchor="middle">
            {pin.number}
          </text>
        </g>
      ))}
    </g>
  );
}

function renderFootprintPreview(part: ElectronicsLibraryPart): ReactElement {
  const bw = part.primitive3d.wMm;
  const bd = part.primitive3d.dMm;
  const padXs = part.footprintPads.flatMap((p) => [p.xMm - p.wMm / 2, p.xMm + p.wMm / 2]);
  const padYs = part.footprintPads.flatMap((p) => [p.yMm - p.hMm / 2, p.yMm + p.hMm / 2]);
  const minX = Math.min(-bw / 2, ...padXs) - 0.5;
  const maxX = Math.max(bw / 2, ...padXs) + 0.5;
  const minY = Math.min(-bd / 2, ...padYs) - 0.5;
  const maxY = Math.max(bd / 2, ...padYs) + 0.5;
  return (
    <g>
      <rect
        x={minX}
        y={minY}
        width={maxX - minX}
        height={maxY - minY}
        fill="none"
        stroke="#2ec4c6"
        strokeWidth={0.12}
        strokeDasharray="0.5 0.35"
      />
      <rect
        x={-bw / 2}
        y={-bd / 2}
        width={bw}
        height={bd}
        fill="rgba(255,255,255,0.04)"
        stroke="#d9e0e6"
        strokeWidth={0.15}
      />
      {part.footprintPads.map((pad) => {
        const fill = pad.kind === 'npth' ? '#49525c' : pad.kind === 'tht' ? '#d9b36c' : '#d98a55';
        return (
          <g key={pad.number} data-testid={`lib-preview-pad-${pad.number}`}>
            {pad.shape === 'round' ? (
              <circle cx={pad.xMm} cy={pad.yMm} r={pad.wMm / 2} fill={fill} opacity={0.9} />
            ) : (
              <rect
                x={pad.xMm - pad.wMm / 2}
                y={pad.yMm - pad.hMm / 2}
                width={pad.wMm}
                height={pad.hMm}
                rx={0.08}
                fill={fill}
                opacity={0.9}
              />
            )}
            {pad.drillMm && pad.drillMm > 0 ? (
              <circle cx={pad.xMm} cy={pad.yMm} r={pad.drillMm / 2} fill="#14181d" />
            ) : null}
            <text
              x={pad.xMm}
              y={pad.yMm + 0.18}
              fontSize={Math.max(0.32, Math.min(0.65, Math.min(pad.wMm, pad.hMm) * 0.6))}
              fill="#0b1314"
              textAnchor="middle"
              fontWeight={700}
            >
              {pad.number}
            </text>
          </g>
        );
      })}
    </g>
  );
}

function render3dPreview(part: ElectronicsLibraryPart): ReactElement {
  const m = part.model3d;
  const w = m ? m.boundsMm.wMm * m.scale : part.primitive3d.wMm;
  const d = m ? m.boundsMm.dMm * m.scale : part.primitive3d.dMm;
  const h = m ? m.boundsMm.hMm * m.scale : part.primitive3d.hMm;
  const ox = w * 0.55;
  const oy = d * 0.35;
  const oz = h * 0.7;
  return (
    <g>
      <polygon
        points={`${String(-ox)},0 0,${String(-oy)} ${String(ox)},0 0,${String(oy)}`}
        fill="#3d5a80"
        stroke="#98c1d9"
        strokeWidth={0.14}
        transform={`translate(0 ${String(-oz)})`}
      />
      <polygon
        points={`${String(-ox)},${String(-oz)} 0,${String(oy - oz)} 0,${String(oy)} ${String(-ox)},0`}
        fill="#2c3e50"
        stroke="#98c1d9"
        strokeWidth={0.12}
      />
      <polygon
        points={`${String(ox)},${String(-oz)} 0,${String(oy - oz)} 0,${String(oy)} ${String(ox)},0`}
        fill="#1e2a36"
        stroke="#98c1d9"
        strokeWidth={0.12}
      />
      <text x={0} y={oy + 1.5} fontSize={0.7} fill="#a9b4bf" textAnchor="middle">
        {m
          ? `${m.fileName} (${String(m.triangleCount)} tris)`
          : `${w.toFixed(1)}×${d.toFixed(1)}×${h.toFixed(1)} mm`}
      </text>
    </g>
  );
}

function LibraryPreviewHud(props: {
  readonly mode: LibPreviewMode;
  readonly onMode: (m: LibPreviewMode) => void;
  readonly onZoomIn: () => void;
  readonly onZoomOut: () => void;
  readonly onPanRight: () => void;
  readonly onFit: () => void;
}): ReactElement {
  return (
    <>
      <div className="lib-preview-switch" role="tablist" aria-label="Library preview mode">
        {(['symbol', 'footprint', '3d'] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={props.mode === m}
            data-testid={`lib-preview-mode-${m}`}
            className={`elec-btn elec-btn--sm${props.mode === m ? ' elec-btn--on' : ''}`}
            onClick={() => {
              props.onMode(m);
            }}
          >
            {m === 'symbol' ? 'Symbol' : m === 'footprint' ? 'Footprint' : '3D'}
          </button>
        ))}
      </div>
      <div className="elec-stage-hud">
        <button
          type="button"
          className="elec-hud-btn"
          data-testid="lib-zoom-in"
          onClick={props.onZoomIn}
        >
          +
        </button>
        <button
          type="button"
          className="elec-hud-btn"
          data-testid="lib-zoom-out"
          onClick={props.onZoomOut}
        >
          −
        </button>
        <button
          type="button"
          className="elec-hud-btn"
          data-testid="lib-pan-right"
          onClick={props.onPanRight}
        >
          →
        </button>
        <button
          type="button"
          className="elec-hud-btn"
          data-testid="lib-zoom-fit"
          onClick={props.onFit}
        >
          Fit
        </button>
      </div>
    </>
  );
}

/** Pan/zoom preview canvas for Symbol, Footprint, and 3D Package inside the Library Editor. */
export function LibraryEditorCanvas(props: {
  readonly part: ElectronicsLibraryPart | null;
}): ReactElement {
  const [mode, setMode] = useState<LibPreviewMode>('footprint');
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const wrapRef = useRef<HTMLDivElement>(null);

  useNonPassiveWheelPreventDefault(wrapRef);

  const baseSpan = mode === 'symbol' ? 24 : 12;
  const span = baseSpan / zoom;
  const vb = `${String(pan.x - span)} ${String(pan.y - span * 0.72)} ${String(span * 2)} ${String(span * 1.44)}`;

  return (
    <div
      ref={wrapRef}
      className="mfg-canvas-wrap"
      data-testid="lib-preview-canvas"
      onWheel={(ev) => {
        setZoom((z) => Math.max(0.3, Math.min(8, z * (ev.deltaY < 0 ? 1.15 : 0.87))));
      }}
    >
      <LibraryPreviewHud
        mode={mode}
        onMode={setMode}
        onZoomIn={() => {
          setZoom((z) => Math.min(8, z * 1.25));
        }}
        onZoomOut={() => {
          setZoom((z) => Math.max(0.3, z / 1.25));
        }}
        onPanRight={() => {
          setPan((p) => ({ x: p.x + span * 0.25, y: p.y }));
        }}
        onFit={() => {
          setPan({ x: 0, y: 0 });
          setZoom(1);
        }}
      />
      <svg className="mfg-svg-canvas" viewBox={vb} role="img" aria-label="Part preview">
        <line x1={-50} y1={0} x2={50} y2={0} stroke="rgba(255,255,255,0.08)" strokeWidth={0.08} />
        <line x1={0} y1={-50} x2={0} y2={50} stroke="rgba(255,255,255,0.08)" strokeWidth={0.08} />
        {props.part
          ? mode === 'symbol'
            ? renderSymbolPreview(props.part)
            : mode === '3d'
              ? render3dPreview(props.part)
              : renderFootprintPreview(props.part)
          : null}
      </svg>
    </div>
  );
}
