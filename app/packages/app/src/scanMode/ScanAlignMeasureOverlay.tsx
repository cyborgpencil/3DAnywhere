import {
  useEffect,
  useRef,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
} from 'react';
import type { Vec3, Vec3Mm } from '@3da/core';
import type { ScanViewportOverlayState } from '../../../features/scan-mode/src/useScanAlignMeasureActions';
import {
  useViewportProjector,
  ViewportOverlayPortal,
  type ProjectedViewportPoint,
} from '../camera/ViewportOverlayLayer';
import { screenPointToWorldRay } from '../sketch3d/ray3d';
import { Phase3OverlayBadges, Phase3OverlayLines } from './ScanPhase3Overlay';
import { Phase6OverlayBadges, Phase6OverlayLines } from './ScanPhase6Overlay';

export type ScanAlignMeasureOverlayProps = {
  readonly state: ScanViewportOverlayState;
  readonly onPickRay: (rayOrigin: Vec3, rayDir: Vec3) => void;
  readonly onDragSliceOffset: (nextOffsetMm: number) => void;
};

type ProjFn = (pt: Vec3Mm) => ProjectedViewportPoint | null;

type SliceDragState = {
  readonly startX: number;
  readonly startY: number;
  readonly startOffsetMm: number;
  readonly pxPerMmX: number;
  readonly pxPerMmY: number;
};

const fmtCoord = (n: number) => n.toFixed(1);
const axisEnd = (origin: Vec3Mm, axis: Vec3, len = 24): Vec3Mm => ({
  x: origin.x + axis.x * len,
  y: origin.y + axis.y * len,
  z: origin.z + axis.z * len,
});

function ProjectedLine(props: {
  readonly a: Vec3Mm;
  readonly b: Vec3Mm;
  readonly color: string;
  readonly dashed?: boolean | undefined;
  readonly proj: ProjFn;
}): ReactElement | null {
  const pa = props.proj(props.a);
  const pb = props.proj(props.b);
  if (!pa?.visible || !pb?.visible) return null;
  return (
    <line
      x1={pa.x}
      y1={pa.y}
      x2={pb.x}
      y2={pb.y}
      stroke={props.color}
      strokeWidth={2}
      strokeDasharray={props.dashed ? '5 4' : undefined}
    />
  );
}

function DatumTriadLines(props: {
  readonly state: ScanViewportOverlayState;
  readonly proj: ProjFn;
}): ReactElement | null {
  const { state, proj } = props;
  if (state.activeTool !== 'align' || !state.datumFrame || !state.datumOriginMm) return null;
  const o = state.datumOriginMm;
  return (
    <>
      <ProjectedLine a={o} b={axisEnd(o, state.datumFrame.xAxis)} color="#ff5a5f" proj={proj} />
      <ProjectedLine a={o} b={axisEnd(o, state.datumFrame.yAxis)} color="#5cf07c" proj={proj} />
      <ProjectedLine a={o} b={axisEnd(o, state.datumFrame.zAxis)} color="#2ec4c6" proj={proj} />
    </>
  );
}

function SliceContourLines(props: {
  readonly state: ScanViewportOverlayState;
  readonly proj: ProjFn;
}): ReactElement {
  const { state, proj } = props;
  const sliceOrigin = state.sliceHandle ? proj(state.sliceHandle.originMm) : null;
  const sliceTip = state.sliceHandle
    ? proj(axisEnd(state.sliceHandle.originMm, state.sliceHandle.normal, 16))
    : null;
  const toPts = (arr: readonly Vec3[]) =>
    arr
      .map((p) => proj(p))
      .filter((s): s is ProjectedViewportPoint => Boolean(s?.visible))
      .map((s) => `${fmtCoord(s.x)},${fmtCoord(s.y)}`)
      .join(' ');
  return (
    <>
      {state.sliceLoops3D.map((loop, li) => {
        const pts = toPts(loop);
        return pts ? (
          <polygon
            key={`sl-loop-${String(li)}`}
            points={pts}
            fill="none"
            stroke="#2ec4c6"
            strokeWidth={1.8}
          />
        ) : null;
      })}
      {state.sliceOpenChains3D.map((chain, ci) => {
        const pts = toPts(chain);
        return pts ? (
          <polyline
            key={`sl-open-${String(ci)}`}
            points={pts}
            fill="none"
            stroke="#ff8a3d"
            strokeWidth={1.8}
          />
        ) : null;
      })}
      {sliceOrigin?.visible && sliceTip?.visible ? (
        <line
          x1={sliceOrigin.x}
          y1={sliceOrigin.y}
          x2={sliceTip.x}
          y2={sliceTip.y}
          stroke="#2ec4c6"
          strokeWidth={2.5}
        />
      ) : null}
    </>
  );
}

function OverlayLinesSvg(props: {
  readonly state: ScanViewportOverlayState;
  readonly proj: ProjFn;
  readonly width: number;
  readonly height: number;
}): ReactElement {
  const { state, proj } = props;
  return (
    <svg
      width={props.width}
      height={props.height}
      style={{ display: 'block', pointerEvents: 'none' }}
    >
      <DatumTriadLines state={state} proj={proj} />
      {state.gapPair ? (
        <ProjectedLine a={state.gapPair.a} b={state.gapPair.b} color="#ff8a3d" dashed proj={proj} />
      ) : null}
      {state.pinnedMeasures.map((pin) =>
        pin.pointsMm.slice(1).map((pt, i) => {
          const prev = pin.pointsMm[i];
          return prev ? (
            <ProjectedLine
              key={`pin-${pin.id}-${String(i)}`}
              a={prev}
              b={pt}
              color={pin.kind === 'gap' ? '#ff8a3d' : '#2ec4c6'}
              proj={proj}
            />
          ) : null;
        }),
      )}
      {state.measurePicks.map((pt, i) => {
        const p = proj(pt);
        return p?.visible ? (
          <circle
            key={`mp-${String(i)}`}
            cx={p.x}
            cy={p.y}
            r={5}
            fill="#2ec4c6"
            stroke="#0d1f20"
            strokeWidth={1.5}
          />
        ) : null;
      })}
      <SliceContourLines state={state} proj={proj} />
      <Phase3OverlayLines state={state} proj={proj} />
      <Phase6OverlayLines state={state} proj={proj} />
    </svg>
  );
}

function ScreenBadge(props: {
  readonly testId: string;
  readonly x: number;
  readonly y: number;
  readonly label: string;
  readonly border: string;
  readonly transform?: string | undefined;
}): ReactElement {
  return (
    <div
      data-testid={props.testId}
      data-screen-x={fmtCoord(props.x)}
      data-screen-y={fmtCoord(props.y)}
      style={{
        position: 'absolute',
        left: `${fmtCoord(props.x)}px`,
        top: `${fmtCoord(props.y)}px`,
        transform: props.transform ?? 'translate(-50%, -50%)',
        padding: '2px 7px',
        borderRadius: '10px',
        background: 'rgba(18, 22, 27, 0.94)',
        border: `1px solid ${props.border}`,
        color: '#edf2f7',
        fontSize: '11px',
        fontWeight: 600,
        whiteSpace: 'nowrap',
      }}
    >
      {props.label}
    </div>
  );
}

function OverlayBadges(props: {
  readonly state: ScanViewportOverlayState;
  readonly proj: ProjFn;
}): ReactElement {
  const { state, proj } = props;
  const datumOrigin = state.datumOriginMm ? proj(state.datumOriginMm) : null;
  return (
    <>
      {state.activeTool === 'align' && datumOrigin?.visible ? (
        <ScreenBadge
          testId="scan-datum-origin-pin"
          x={datumOrigin.x}
          y={datumOrigin.y}
          label="Datum 0"
          border="#2ec4c6"
          transform="translate(-50%, -150%)"
        />
      ) : null}
      {state.activeTool === 'align'
        ? state.datumPicks.map((item) => {
            const p = proj(item.point);
            return p?.visible ? (
              <ScreenBadge
                key={item.label}
                testId={`scan-datum-pick-${item.label}`}
                x={p.x}
                y={p.y}
                label={item.label}
                border="#ff8a3d"
              />
            ) : null;
          })
        : null}
      <Phase3OverlayBadges state={state} proj={proj} />
      <Phase6OverlayBadges state={state} proj={proj} />
      {state.pinnedMeasures.map((pin) => {
        const p = proj(pin.anchorMm);
        return p?.visible ? (
          <ScreenBadge
            key={pin.id}
            testId={`scan-measure-pin-${pin.id}`}
            x={p.x}
            y={p.y}
            label={pin.label}
            border={pin.kind === 'gap' ? '#ff8a3d' : '#2ec4c6'}
            transform="translate(-50%, -120%)"
          />
        ) : null;
      })}
    </>
  );
}

function SliceNormalHandle(props: {
  readonly handle: NonNullable<ScanViewportOverlayState['sliceHandle']>;
  readonly proj: ProjFn;
  readonly onDragOffset: (nextMm: number) => void;
}): ReactElement | null {
  const dragRef = useRef<SliceDragState | null>(null);
  const tip = props.proj(axisEnd(props.handle.originMm, props.handle.normal, 16));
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
      data-testid="scan-slice-normal-handle"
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
      title="Drag along section plane normal to adjust slice offset"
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
        fontSize: '11px',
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

function useCanvasRayPick(
  active: boolean,
  projector: ReturnType<typeof useViewportProjector>,
  onPickRay: (rayOrigin: Vec3, rayDir: Vec3) => void,
): void {
  const projRef = useRef(projector);
  const pickRef = useRef(onPickRay);
  projRef.current = projector;
  pickRef.current = onPickRay;
  useEffect(() => {
    if (!active) return;
    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      const target = e.target;
      if (!(target instanceof HTMLCanvasElement)) return;
      if (target.dataset.testid !== 'world-view-canvas') return;
      const rect = target.getBoundingClientRect();
      const cur = projRef.current;
      const ray = screenPointToWorldRay(
        { x: e.clientX - rect.left, y: e.clientY - rect.top },
        cur.camera,
        cur.viewport,
      );
      pickRef.current(ray.origin, ray.dir);
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
    };
  }, [active]);
}

/**
 * Viewport-synced overlay for Scan Mode Align (3-2-1 datum triad/picks),
 * Measure (dimension lines + pinned callouts), and Section Slice (draggable normal handle + contours).
 * Always calls `useViewportProjector()` so it fails fast outside `<ImperativeCameraProvider>`.
 */
export function ScanAlignMeasureOverlay(props: ScanAlignMeasureOverlayProps): ReactElement {
  const projector = useViewportProjector();
  const { state } = props;
  const proj: ProjFn = (pt) => projector.projectWorldToScreen(pt);
  useCanvasRayPick(state.pickingActive, projector, props.onPickRay);
  return (
    <ViewportOverlayPortal>
      <div
        className="scan-overlay-layer"
        data-testid="scan-align-measure-overlay"
        style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
      >
        <OverlayLinesSvg
          state={state}
          proj={proj}
          width={projector.viewport.width}
          height={projector.viewport.height}
        />
        <OverlayBadges state={state} proj={proj} />
        {state.sliceHandle ? (
          <SliceNormalHandle
            handle={state.sliceHandle}
            proj={proj}
            onDragOffset={props.onDragSliceOffset}
          />
        ) : null}
      </div>
    </ViewportOverlayPortal>
  );
}
