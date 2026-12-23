import { useRef, useState, type ReactElement } from 'react';
import type { ElectronicsProjectData } from '@3da/core';
import { computeWorldPads } from '../model/ratsnest';

type MfgPreviewLayer = 'top' | 'bottom' | 'drill' | 'iso';

export type PcbMfgPreviewCanvasProps = {
  readonly data: ElectronicsProjectData;
};

function MfgTraceLines(props: {
  readonly data: ElectronicsProjectData;
  readonly layer: MfgPreviewLayer;
}): ReactElement {
  const { data, layer } = props;
  return (
    <>
      {(layer === 'top' || layer === 'iso') &&
        data.pcb2d.traces
          .filter((t) => t.layer === 'top')
          .map((t) => (
            <g key={t.id}>
              {layer === 'iso' && (
                <line
                  x1={t.x1Mm}
                  y1={t.y1Mm}
                  x2={t.x2Mm}
                  y2={t.y2Mm}
                  stroke="#ffd166"
                  strokeWidth={t.widthMm + 0.35}
                  strokeLinecap="round"
                  strokeDasharray="0.9 0.7"
                  opacity="0.7"
                />
              )}
              <line
                x1={t.x1Mm}
                y1={t.y1Mm}
                x2={t.x2Mm}
                y2={t.y2Mm}
                stroke="#e76f51"
                strokeWidth={t.widthMm}
                strokeLinecap="round"
              />
            </g>
          ))}
      {(layer === 'bottom' || layer === 'iso') &&
        data.pcb2d.traces
          .filter((t) => t.layer === 'bottom')
          .map((t) => (
            <line
              key={t.id}
              x1={t.x1Mm}
              y1={t.y1Mm}
              x2={t.x2Mm}
              y2={t.y2Mm}
              stroke="#4ea8de"
              strokeWidth={t.widthMm}
              strokeLinecap="round"
            />
          ))}
    </>
  );
}

function MfgPreviewSvgContent(props: {
  readonly data: ElectronicsProjectData;
  readonly layer: MfgPreviewLayer;
}): ReactElement {
  const { data, layer } = props;
  const pads = computeWorldPads(data);
  const dowels = data.pcb2d.flipDowels ?? [];
  const outlineStr = data.pcb2d.boardOutlineMm
    .map((p) => `${String(p.xMm)},${String(p.yMm)}`)
    .join(' ');
  return (
    <>
      <polygon points={outlineStr} fill="#182026" stroke="#2ec4c6" strokeWidth="0.6" />
      <MfgTraceLines data={data} layer={layer} />
      {pads.map((p) => (
        <rect
          key={p.id}
          x={p.xMm - p.wMm / 2}
          y={p.yMm - p.hMm / 2}
          width={p.wMm}
          height={p.hMm}
          fill={layer === 'drill' ? '#94a3b8' : '#e0a96d'}
          opacity={layer === 'drill' && p.kind === 'smd' ? 0.25 : 0.9}
        />
      ))}
      {(layer === 'drill' || layer === 'iso') &&
        data.pcb2d.vias.map((v) => (
          <circle
            key={v.id}
            cx={v.xMm}
            cy={v.yMm}
            r={Math.max(0.35, v.drillMm / 2)}
            fill="#0b1116"
            stroke="#cbd5e1"
            strokeWidth="0.2"
          />
        ))}
      {dowels.map((d) => (
        <g key={d.id} data-testid={`mfg-dowel-${d.name}`}>
          <circle
            cx={d.xMm}
            cy={d.yMm}
            r={d.drillMm / 2}
            fill="#0b1116"
            stroke="#ff9f1c"
            strokeWidth="0.35"
          />
          <text
            x={d.xMm}
            y={d.yMm + d.drillMm / 2 + 2.4}
            fontSize="2.2"
            textAnchor="middle"
            fill="#ff9f1c"
          >
            {d.name}
          </text>
        </g>
      ))}
    </>
  );
}

function MfgPreviewToolbar(props: {
  readonly layer: MfgPreviewLayer;
  readonly onLayer: (layer: MfgPreviewLayer) => void;
  readonly onPanRight: () => void;
  readonly onZoomIn: () => void;
  readonly onReset: () => void;
}): ReactElement {
  return (
    <div className="pcb-float-bar">
      <div className="pcb-pill-group" role="tablist" aria-label="Manufacturing preview layers">
        {(['top', 'bottom', 'drill', 'iso'] as const).map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={props.layer === id}
            data-testid={`mfg-layer-${id}`}
            className={`pcb-pill-btn${props.layer === id ? ' pcb-pill-btn--on' : ''}`}
            onClick={() => {
              props.onLayer(id);
            }}
          >
            {id === 'top' ? 'Top' : id === 'bottom' ? 'Bot' : id === 'drill' ? 'Drill' : 'Iso'}
          </button>
        ))}
      </div>
      <div className="pcb-pill-group" aria-label="Preview pan and zoom">
        <button
          type="button"
          data-testid="mfg-pan-right"
          className="pcb-pill-btn"
          onClick={props.onPanRight}
        >
          Pan
        </button>
        <button
          type="button"
          data-testid="mfg-zoom-in"
          className="pcb-pill-btn"
          onClick={props.onZoomIn}
        >
          +
        </button>
        <button
          type="button"
          data-testid="mfg-zoom-reset"
          className="pcb-pill-btn"
          onClick={props.onReset}
        >
          Reset
        </button>
      </div>
    </div>
  );
}

/** Interactive pan/zoom Manufacturing preview with screen-coordinate anchor marker. */
export function PcbMfgPreviewCanvas(props: PcbMfgPreviewCanvasProps): ReactElement {
  const { data } = props;
  const [layer, setLayer] = useState<MfgPreviewLayer>('iso');
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const dragRef = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const pts = data.pcb2d.boardOutlineMm;
  const xs = pts.length > 0 ? pts.map((p) => p.xMm) : [0, 60];
  const ys = pts.length > 0 ? pts.map((p) => p.yMm) : [0, 40];
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const vw = Math.max(10, maxX - minX + 20) / zoom;
  const vh = Math.max(10, maxY - minY + 20) / zoom;
  const vx = (minX + maxX) / 2 - vw / 2 - pan.x;
  const vy = (minY + maxY) / 2 - vh / 2 - pan.y;
  const anchorScreenX = Math.round((minX - vx) * (600 / vw));
  const anchorScreenY = Math.round((minY - vy) * (360 / vh));
  return (
    <section
      className="mfg-canvas-wrap"
      aria-label="Manufacturing layer preview"
      data-testid="mfg-preview-canvas"
    >
      <svg
        className="mfg-preview-svg"
        viewBox={`${vx.toFixed(2)} ${vy.toFixed(2)} ${vw.toFixed(2)} ${vh.toFixed(2)}`}
        onPointerDown={(ev) => {
          dragRef.current = { x: ev.clientX, y: ev.clientY, px: pan.x, py: pan.y };
        }}
        onPointerMove={(ev) => {
          const d = dragRef.current;
          if (!d) return;
          setPan({
            x: d.px + (ev.clientX - d.x) * (vw / 600),
            y: d.py + (ev.clientY - d.y) * (vh / 360),
          });
        }}
        onPointerUp={() => {
          dragRef.current = null;
        }}
        onPointerCancel={() => {
          dragRef.current = null;
        }}
      >
        <MfgPreviewSvgContent data={data} layer={layer} />
      </svg>
      <div
        data-testid="mfg-board-anchor"
        className="mfg-anchor-readout"
        data-screen-x={String(anchorScreenX)}
        data-screen-y={String(anchorScreenY)}
      >
        Anchor ({String(anchorScreenX)},{String(anchorScreenY)}) · {zoom.toFixed(1)}x
      </div>
      <MfgPreviewToolbar
        layer={layer}
        onLayer={setLayer}
        onPanRight={() => {
          setPan((p) => ({ ...p, x: p.x + 8 }));
        }}
        onZoomIn={() => {
          setZoom((z) => Math.min(4, Number((z + 0.4).toFixed(2))));
        }}
        onReset={() => {
          setPan({ x: 0, y: 0 });
          setZoom(1);
        }}
      />
    </section>
  );
}
