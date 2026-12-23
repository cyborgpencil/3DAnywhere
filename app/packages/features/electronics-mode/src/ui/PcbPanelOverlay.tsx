import type { ReactElement } from 'react';
import type { ElectronicsProjectData } from '@3da/core';
import { computePanelizationLayout } from '../model/viaAndPanelOps';

/** Renders panelization array ghost outline, V-score lines, mouse-bite holes, and 3 rail fiducials. */
export function PcbPanelizationOverlay(props: {
  readonly data: ElectronicsProjectData;
}): ReactElement | null {
  const layout = computePanelizationLayout(props.data);
  if (!layout) return null;
  const pts = props.data.pcb2d.boardOutlineMm;
  const xs = pts.length > 0 ? pts.map((p) => p.xMm) : [0, 60];
  const ys = pts.length > 0 ? pts.map((p) => p.yMm) : [0, 40];
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const bw = Math.max(5, Math.max(...xs) - minX);
  const bh = Math.max(5, Math.max(...ys) - minY);
  return (
    <g data-testid="pcb-panel-overlay" pointerEvents="none">
      <rect
        x={layout.originXMm}
        y={layout.originYMm}
        width={layout.panelWidthMm}
        height={layout.panelHeightMm}
        fill="none"
        stroke="#64748b"
        strokeWidth={0.35}
        strokeDasharray="1.8,1.2"
      />
      {layout.instances.map((inst) => (
        <rect
          key={`pi-${String(inst.col)}-${String(inst.row)}`}
          x={minX + inst.offsetXMm}
          y={minY + inst.offsetYMm}
          width={bw}
          height={bh}
          fill="none"
          stroke="#475569"
          strokeWidth={0.25}
          strokeDasharray="1.2,0.9"
        />
      ))}
      {layout.vScoreLines.map((ln, idx) => (
        <line
          key={`vs-${String(idx)}`}
          x1={ln.x1Mm}
          y1={ln.y1Mm}
          x2={ln.x2Mm}
          y2={ln.y2Mm}
          stroke="#f59e0b"
          strokeWidth={0.22}
          strokeDasharray="1.4,0.8"
        />
      ))}
      {layout.mouseBites.map((pt, idx) => (
        <circle
          key={`mb-${String(idx)}`}
          cx={pt.xMm}
          cy={pt.yMm}
          r={0.55}
          fill="#0b0e11"
          stroke="#cbd5e1"
          strokeWidth={0.18}
        />
      ))}
      {layout.fiducials.map((pt, idx) => (
        <circle
          key={`fid-${String(idx)}`}
          cx={pt.xMm}
          cy={pt.yMm}
          r={0.9}
          fill="#eab308"
          opacity={0.85}
        />
      ))}
    </g>
  );
}
