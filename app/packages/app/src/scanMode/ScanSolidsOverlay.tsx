import { useSyncExternalStore, type ReactElement } from 'react';
import type { Vec3 } from '@3da/core';
import { ViewportOverlayPortal, useViewportProjector } from '../camera/ViewportOverlayLayer';
import { getScanSolidsOverlayState, subscribeScanSolidsOverlay } from './scanSolidsOverlayStore';

type ProjectedPt = { readonly x: number; readonly y: number; readonly visible: boolean };

function fmtCoord(v: number): string {
  return v.toFixed(1);
}

function addVec(a: Vec3, b: Vec3, scale: number): Vec3 {
  return { x: a.x + b.x * scale, y: a.y + b.y * scale, z: a.z + b.z * scale };
}

function SolidsOverlaySvg(props: {
  readonly p1: ProjectedPt | null;
  readonly p2: ProjectedPt | null;
  readonly axis0: ProjectedPt | null;
  readonly axis1: ProjectedPt | null;
}): ReactElement | null {
  const hasBridge = Boolean(props.p1?.visible && props.p2?.visible);
  const hasAxis = Boolean(props.axis0?.visible && props.axis1?.visible);
  if (!hasBridge && !hasAxis) return null;
  return (
    <svg
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible' }}
    >
      {hasBridge && props.p1 && props.p2 ? (
        <line
          data-testid="scan-solids-bridge-line"
          x1={fmtCoord(props.p1.x)}
          y1={fmtCoord(props.p1.y)}
          x2={fmtCoord(props.p2.x)}
          y2={fmtCoord(props.p2.y)}
          stroke="#ff9f1c"
          strokeWidth={2.5}
          strokeDasharray="6 4"
        />
      ) : null}
      {hasAxis && props.axis0 && props.axis1 ? (
        <line
          data-testid="scan-solids-axis-line"
          x1={fmtCoord(props.axis0.x)}
          y1={fmtCoord(props.axis0.y)}
          x2={fmtCoord(props.axis1.x)}
          y2={fmtCoord(props.axis1.y)}
          stroke="#2ec4c6"
          strokeWidth={2.5}
        />
      ) : null}
    </svg>
  );
}

function SolidsOverlayPin(props: {
  readonly testId: string;
  readonly point: ProjectedPt | null;
  readonly label: string;
  readonly tone: 'amber' | 'cyan';
  readonly lift?: boolean;
}): ReactElement | null {
  if (!props.point?.visible) return null;
  const amber = props.tone === 'amber';
  return (
    <div
      data-testid={props.testId}
      data-screen-x={fmtCoord(props.point.x)}
      data-screen-y={fmtCoord(props.point.y)}
      style={{
        position: 'absolute',
        left: `${fmtCoord(props.point.x)}px`,
        top: `${fmtCoord(props.point.y)}px`,
        transform: props.lift ? 'translate(-50%, -140%)' : 'translate(-50%, -50%)',
        padding: '2px 7px',
        borderRadius: '10px',
        background: amber ? 'rgba(20, 24, 28, 0.92)' : 'rgba(16, 22, 24, 0.92)',
        border: `1.5px solid ${amber ? '#ff9f1c' : '#2ec4c6'}`,
        color: amber ? '#ffd166' : '#7ee8ea',
        fontSize: '11px',
        fontWeight: 700,
        whiteSpace: 'nowrap',
      }}
    >
      {props.label}
    </div>
  );
}

/**
 * Camera-synced viewport overlay for Scan Mode Phase 4 (`Solids` & `Hybrid Bool`).
 * Uses fail-fast `useViewportProjector()` (throws outside `ImperativeCameraProvider`).
 */
export function ScanSolidsOverlay(): ReactElement | null {
  const state = useSyncExternalStore(subscribeScanSolidsOverlay, getScanSolidsOverlayState);
  const projector = useViewportProjector(undefined, undefined, state.active);
  if (!state.active) return null;

  const proj = (pt: Vec3) => projector.projectWorldToScreen(pt);
  const p1 = state.bridgeStart ? proj(state.bridgeStart.positionMm) : null;
  const p2 = state.bridgeEnd ? proj(state.bridgeEnd.positionMm) : null;
  const axis0 = state.mountAxis ? proj(state.mountAxis.originMm) : null;
  const axis1 = state.mountAxis
    ? proj(addVec(state.mountAxis.originMm, state.mountAxis.normal, 18))
    : null;
  const badgePt = state.hybridBadge ? proj(state.hybridBadge.positionMm) : null;

  return (
    <ViewportOverlayPortal>
      <div
        data-testid="scan-solids-overlay"
        style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'hidden' }}
      >
        <SolidsOverlaySvg p1={p1} p2={p2} axis0={axis0} axis1={axis1} />
        {state.bridgeStart ? (
          <SolidsOverlayPin
            testId="scan-solids-bridge-p1-pin"
            point={p1}
            label={state.bridgeStart.label}
            tone="amber"
          />
        ) : null}
        {state.bridgeEnd ? (
          <SolidsOverlayPin
            testId="scan-solids-bridge-p2-pin"
            point={p2}
            label={state.bridgeEnd.label}
            tone="amber"
          />
        ) : null}
        {state.mountAxis ? (
          <SolidsOverlayPin
            testId="scan-solids-axis-pin"
            point={axis0}
            label={state.mountAxis.label}
            tone="cyan"
            lift
          />
        ) : null}
        {state.hybridBadge ? (
          <SolidsOverlayPin
            testId="scan-solids-hybrid-badge"
            point={badgePt}
            label={state.hybridBadge.label}
            tone="amber"
            lift
          />
        ) : null}
        {(state.reliefPins ?? []).map((pin) => (
          <SolidsOverlayPin
            key={pin.id}
            testId={`scan-relief-pin-${pin.id}`}
            point={proj(pin.positionMm)}
            label={pin.label}
            tone="cyan"
            lift
          />
        ))}
        {(state.patternGhosts ?? []).map((g) => (
          <SolidsOverlayPin
            key={g.id}
            testId={`scan-pattern-ghost-${g.id}`}
            point={proj(g.positionMm)}
            label={g.label}
            tone="amber"
          />
        ))}
      </div>
    </ViewportOverlayPortal>
  );
}
