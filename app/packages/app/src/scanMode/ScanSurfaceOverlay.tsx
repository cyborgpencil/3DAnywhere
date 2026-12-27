import { useEffect, useRef, useSyncExternalStore, type ReactElement } from 'react';
import type { Vec3 } from '@3da/core';
import { ViewportOverlayPortal, useViewportProjector } from '../camera/ViewportOverlayLayer';
import { screenPointToWorldRay } from '../sketch3d/ray3d';
import {
  getScanSurfaceOverlayState,
  subscribeScanSurfaceOverlay,
  type ScanSurfaceOverlayState,
} from './scanSurfaceOverlayStore';

type ProjFn = (pt: Vec3) => { x: number; y: number; visible: boolean } | null;

function fmtCoord(v: number): string {
  return v.toFixed(1);
}

function polylinePointsAttr(pts: readonly Vec3[], closed: boolean, proj: ProjFn): string | null {
  if (pts.length < 2) return null;
  const seq = closed ? [...pts, pts[0] as Vec3] : pts;
  const coords: string[] = [];
  for (const pt of seq) {
    const p = proj(pt);
    if (!p?.visible) continue;
    coords.push(`${fmtCoord(p.x)},${fmtCoord(p.y)}`);
  }
  return coords.length >= 2 ? coords.join(' ') : null;
}

function SurfaceOverlaySvg(props: {
  readonly state: ScanSurfaceOverlayState;
  readonly proj: ProjFn;
  readonly width: number;
  readonly height: number;
}): ReactElement {
  const curveAttr = polylinePointsAttr(
    props.state.curvePoints3D,
    props.state.curveClosed,
    props.proj,
  );
  return (
    <svg
      width={props.width}
      height={props.height}
      style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'visible' }}
    >
      {curveAttr ? (
        <polyline
          data-testid="scan-sketch3d-curve"
          points={curveAttr}
          fill="none"
          stroke="#2ec4c6"
          strokeWidth={2.5}
          strokeLinejoin="round"
        />
      ) : null}
      {props.state.boundaryLoops3D.map((loop, idx) => {
        const attr = polylinePointsAttr(loop, true, props.proj);
        return attr ? (
          <polyline
            key={`bnd-${String(idx)}`}
            data-testid={`scan-surface-boundary-${String(idx)}`}
            points={attr}
            fill="none"
            stroke="#ff9f1c"
            strokeWidth={2}
            strokeDasharray="6 4"
          />
        ) : null;
      })}
      {(props.state.quadEdges ?? []).map((edge, idx) => {
        const pa = props.proj(edge.a);
        const pb = props.proj(edge.b);
        if (!pa?.visible || !pb?.visible) return null;
        return (
          <line
            key={`qedge-${String(idx)}`}
            data-testid={
              edge.crease ? `scan-quad-crease-${String(idx)}` : `scan-quad-edge-${String(idx)}`
            }
            data-screen-x={fmtCoord(pa.x)}
            data-screen-y={fmtCoord(pa.y)}
            x1={pa.x}
            y1={pa.y}
            x2={pb.x}
            y2={pb.y}
            stroke={edge.crease ? '#ff9f1c' : '#2ec4c6'}
            strokeWidth={edge.crease ? 3 : 2}
          />
        );
      })}
    </svg>
  );
}

function SurfaceOverlayBadges(props: {
  readonly state: ScanSurfaceOverlayState;
  readonly proj: ProjFn;
}): ReactElement {
  const { state, proj } = props;
  const badgePt = state.statusBadge ? proj(state.statusBadge.positionMm) : null;
  return (
    <>
      {state.pins.map((pin, idx) => {
        const p = proj(pin.positionMm);
        if (!p?.visible) return null;
        const isSelfInt = pin.kind === 'self-intersection';
        const isQuadVtx = pin.kind === 'quad-vtx';
        const border = isSelfInt ? '#ff4d4f' : pin.pass === false ? '#ff8a3d' : '#2ec4c6';
        const testId = isSelfInt
          ? `scan-surface-selfint-pin-${String(idx)}`
          : isQuadVtx
            ? `scan-quad-vtx-${String(idx)}`
            : `scan-sketch3d-pin-${String(idx)}`;
        return (
          <div
            key={pin.id}
            className={isQuadVtx ? 'scan-gizmo-handle' : undefined}
            data-testid={testId}
            data-gizmo-handle={isQuadVtx ? 'true' : undefined}
            data-screen-x={fmtCoord(p.x)}
            data-screen-y={fmtCoord(p.y)}
            style={{
              position: 'absolute',
              left: `${fmtCoord(p.x)}px`,
              top: `${fmtCoord(p.y)}px`,
              transform: 'translate(-50%, -50%)',
              padding: '2px 6px',
              borderRadius: '10px',
              background: isSelfInt ? 'rgba(130, 18, 22, 0.92)' : 'rgba(20, 24, 28, 0.9)',
              border: `1.5px solid ${border}`,
              color: '#f4f7f8',
              fontSize: '11px',
              fontWeight: 700,
              whiteSpace: 'nowrap',
              pointerEvents: 'none',
            }}
          >
            {pin.label}
          </div>
        );
      })}
      {state.statusBadge && badgePt?.visible ? (
        <div
          data-testid="scan-sketch3d-dist-badge"
          data-screen-x={fmtCoord(badgePt.x)}
          data-screen-y={fmtCoord(badgePt.y)}
          style={{
            position: 'absolute',
            left: `${fmtCoord(badgePt.x)}px`,
            top: `${fmtCoord(badgePt.y)}px`,
            transform: 'translate(-50%, -140%)',
            padding: '2px 8px',
            borderRadius: '10px',
            background: 'rgba(16, 22, 24, 0.92)',
            border: `1.5px solid ${state.statusBadge.pass ? '#2ec4c6' : '#ff4d4f'}`,
            color: state.statusBadge.pass ? '#7ee8ea' : '#ff9b9d',
            fontSize: '11px',
            fontWeight: 700,
            whiteSpace: 'nowrap',
            pointerEvents: 'none',
          }}
        >
          {state.statusBadge.label}
        </div>
      ) : null}
    </>
  );
}

function useSurfaceRayPick(
  active: boolean,
  projector: ReturnType<typeof useViewportProjector>,
  onPickRay: ((origin: Vec3, dir: Vec3) => void) | undefined,
): void {
  const projRef = useRef(projector);
  const pickRef = useRef(onPickRay);
  projRef.current = projector;
  pickRef.current = onPickRay;
  useEffect(() => {
    if (!active) return;
    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 || !pickRef.current) return;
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
 * Viewport-synced overlay for Scan Mode Phase 3 3D sketching (snapped curve, control point pins,
 * live distance badge) and surface patching/trimming/thickening (boundary loops, self-intersection pins).
 * Calls `useViewportProjector()` directly so it fails fast outside `<ImperativeCameraProvider>`.
 */
export function ScanSurfaceOverlay(props?: {
  readonly stateOverride?: ScanSurfaceOverlayState;
}): ReactElement | null {
  const storeState = useSyncExternalStore(subscribeScanSurfaceOverlay, getScanSurfaceOverlayState);
  const state = props?.stateOverride ?? storeState;
  const projector = useViewportProjector(undefined, undefined, state.active);
  useSurfaceRayPick(state.active && state.pickingActive, projector, state.onPickRay);

  if (!state.active) return null;
  const proj: ProjFn = (pt) => projector.projectWorldToScreen(pt);

  return (
    <ViewportOverlayPortal>
      <div
        className="scan-surface-overlay"
        data-testid="scan-surface-overlay"
        style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
      >
        <SurfaceOverlaySvg
          state={state}
          proj={proj}
          width={projector.viewport.width}
          height={projector.viewport.height}
        />
        <SurfaceOverlayBadges state={state} proj={proj} />
      </div>
    </ViewportOverlayPortal>
  );
}
