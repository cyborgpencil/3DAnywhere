import { useRef, type PointerEvent as ReactPointerEvent, type ReactElement } from 'react';
import type { Vec3, Vec3Mm } from '@3da/core';
import type { ScanAnalysisOverlayState } from '../../../features/scan-mode/src/scanAnalysisTypes';
import {
  ViewportOverlayPortal,
  useViewportProjector,
  type ProjectedViewportPoint,
} from '../camera/ViewportOverlayLayer';

type ProjFn = (pt: Vec3Mm) => ProjectedViewportPoint | null;

type CutDragState = {
  readonly startX: number;
  readonly startY: number;
  readonly startOffsetMm: number;
  readonly pxPerMmX: number;
  readonly pxPerMmY: number;
};

const fmtCoord = (n: number) => n.toFixed(1);
const axisEnd = (o: Vec3Mm, n: Vec3, len = 14): Vec3Mm => ({
  x: o.x + n.x * len,
  y: o.y + n.y * len,
  z: o.z + n.z * len,
});

function pinBorderColor(kind: ScanAnalysisOverlayState['pins'][number]['kind']): string {
  if (kind === 'interference' || kind === 'thin-wall') return '#ff5a5f';
  if (kind === 'low-clr' || kind === 'worst-pos') return '#ff8a3d';
  return '#2ec4c6';
}

function CutHandle(props: {
  readonly handle: NonNullable<ScanAnalysisOverlayState['cutHandle']>;
  readonly proj: ProjFn;
  readonly onDragOffset: (nextMm: number) => void;
}): ReactElement | null {
  const dragRef = useRef<CutDragState | null>(null);
  const tip = props.proj(axisEnd(props.handle.originMm, props.handle.normal, 18));
  if (!tip?.visible) return null;
  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const p0 = props.proj(props.handle.originMm);
    const p1 = props.proj(axisEnd(props.handle.originMm, props.handle.normal, 10));
    if (!p0 || !p1) return;
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      startOffsetMm: props.handle.offsetMm,
      pxPerMmX: (p1.x - p0.x) / 10,
      pxPerMmY: (p1.y - p0.y) / 10,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d) return;
    const denom = d.pxPerMmX * d.pxPerMmX + d.pxPerMmY * d.pxPerMmY;
    if (denom < 1e-4) return;
    const deltaMm =
      ((e.clientX - d.startX) * d.pxPerMmX + (e.clientY - d.startY) * d.pxPerMmY) / denom;
    props.onDragOffset(Number((d.startOffsetMm + deltaMm).toFixed(2)));
  };
  return (
    <div
      data-gizmo-handle="true"
      className="scan-gizmo-handle"
      data-testid="scan-analysis-cut-handle"
      data-screen-x={fmtCoord(tip.x)}
      data-screen-y={fmtCoord(tip.y)}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={() => {
        dragRef.current = null;
      }}
      onPointerCancel={() => {
        dragRef.current = null;
      }}
      title="Drag along section cut normal"
      style={{
        position: 'absolute',
        left: `${fmtCoord(tip.x)}px`,
        top: `${fmtCoord(tip.y)}px`,
        transform: 'translate(-50%, -50%)',
        width: '28px',
        height: '28px',
        borderRadius: '50%',
        background: '#2ec4c6',
        border: '2px solid #0d1f20',
        color: '#0d1f20',
        fontSize: '12px',
        fontWeight: 800,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        pointerEvents: 'auto',
        cursor: 'ns-resize',
        touchAction: 'none',
      }}
    >
      ↕
    </div>
  );
}

function DirectionArrow(props: {
  readonly handle: NonNullable<ScanAnalysisOverlayState['directionHandle']>;
  readonly proj: ProjFn;
}): ReactElement | null {
  const p0 = props.proj(props.handle.originMm);
  const p1 = props.proj(axisEnd(props.handle.originMm, props.handle.dir, 26));
  if (!p0?.visible || !p1?.visible) return null;
  return (
    <>
      <svg
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          overflow: 'visible',
        }}
      >
        <line
          data-testid="scan-analysis-dir-line"
          x1={fmtCoord(p0.x)}
          y1={fmtCoord(p0.y)}
          x2={fmtCoord(p1.x)}
          y2={fmtCoord(p1.y)}
          stroke="#ff9f1c"
          strokeWidth={2.5}
        />
      </svg>
      <div
        data-testid="scan-analysis-dir-badge"
        data-screen-x={fmtCoord(p1.x)}
        data-screen-y={fmtCoord(p1.y)}
        style={{
          position: 'absolute',
          left: `${fmtCoord(p1.x)}px`,
          top: `${fmtCoord(p1.y)}px`,
          transform: 'translate(-50%, -120%)',
          padding: '2px 7px',
          borderRadius: '10px',
          background: 'rgba(18, 22, 27, 0.94)',
          border: '1px solid #ff9f1c',
          color: '#ffd166',
          fontSize: '11px',
          fontWeight: 700,
          whiteSpace: 'nowrap',
        }}
      >
        {props.handle.label}
      </div>
    </>
  );
}

/**
 * Viewport-synced overlay for Scan Mode Analysis pins (deviation/clearance/wall probes),
 * draggable section-cut handle, and pull/build direction arrow.
 */
export function ScanAnalysisOverlay(props: {
  readonly state: ScanAnalysisOverlayState;
  readonly onDragCutOffset: (nextMm: number) => void;
}): ReactElement {
  const projector = useViewportProjector();
  const proj: ProjFn = (pt) => projector.projectWorldToScreen(pt);
  return (
    <ViewportOverlayPortal>
      <div
        className="scan-overlay-layer"
        data-testid="scan-analysis-overlay"
        style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
      >
        {props.state.pins.map((pin) => {
          const p = proj(pin.positionMm);
          if (!p?.visible) return null;
          return (
            <div
              key={pin.id}
              data-testid={`scan-analysis-pin-${pin.id}`}
              data-screen-x={fmtCoord(p.x)}
              data-screen-y={fmtCoord(p.y)}
              style={{
                position: 'absolute',
                left: `${fmtCoord(p.x)}px`,
                top: `${fmtCoord(p.y)}px`,
                transform: 'translate(-50%, -125%)',
                padding: '2px 7px',
                borderRadius: '10px',
                background: 'rgba(18, 22, 27, 0.94)',
                border: `1px solid ${pinBorderColor(pin.kind)}`,
                color: '#edf2f7',
                fontSize: '11px',
                fontWeight: 600,
                whiteSpace: 'nowrap',
              }}
            >
              {pin.label}
            </div>
          );
        })}
        {props.state.cutHandle ? (
          <CutHandle
            handle={props.state.cutHandle}
            proj={proj}
            onDragOffset={props.onDragCutOffset}
          />
        ) : null}
        {props.state.directionHandle ? (
          <DirectionArrow handle={props.state.directionHandle} proj={proj} />
        ) : null}
      </div>
    </ViewportOverlayPortal>
  );
}
