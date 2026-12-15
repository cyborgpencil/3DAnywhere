import type { CSSProperties, ReactElement } from 'react';
import { formatLength, type CameraState, type DisplayUnit } from '@3da/core';
import type { BridgeRayHitInfo, BridgeSelfIntersectionInfo } from '@3da/kernel';
import type { BridgeDraft } from '../../../features/bridge-tool/src/index';
import { useLiveOverlayCamera } from '../camera/useCameraSelectors';
import { getLoadedWorldView, type WorldViewModule } from '../world/worldViewLoader';
import type { ResolvedBridgeNode } from './bridgePick';
import { supportDirectionLabel } from './bridgeSupportHelpers';

export type BridgeCanvasOverlayProps = {
  readonly bridge: {
    readonly draft: BridgeDraft | null;
    readonly bridgeSupportEnabled?: boolean | undefined;
    readonly visibleNodes: readonly ResolvedBridgeNode[];
    readonly hoverNode: ResolvedBridgeNode | null;
    readonly resolvedA: ResolvedBridgeNode | null;
    readonly resolvedB: ResolvedBridgeNode | null;
    readonly distanceMm: number | null;
    readonly supportHit?: BridgeRayHitInfo | null | undefined;
    readonly selfIntersection?: BridgeSelfIntersectionInfo | null | undefined;
  };
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly displayUnit: DisplayUnit;
  readonly displayPrecision: number;
};

const CHIP_BASE_STYLE: CSSProperties = {
  position: 'absolute',
  transform: 'translate(-50%, -50%)',
  padding: '2px 8px',
  borderRadius: '10px',
  background: 'rgba(18, 22, 27, 0.92)',
  border: '1px solid rgba(46, 196, 198, 0.55)',
  color: '#edf2f7',
  fontSize: '11px',
  fontWeight: 600,
  whiteSpace: 'nowrap',
};

function resolveDisplayDistMm(
  bridge: BridgeCanvasOverlayProps['bridge'],
  targetB: ResolvedBridgeNode | null,
): number | null {
  if (bridge.distanceMm !== null) return bridge.distanceMm;
  if (!bridge.resolvedA || !targetB) return null;
  return Math.hypot(
    targetB.worldMm.x - bridge.resolvedA.worldMm.x,
    targetB.worldMm.y - bridge.resolvedA.worldMm.y,
    targetB.worldMm.z - bridge.resolvedA.worldMm.z,
  );
}

type ProjectedPt = ReturnType<WorldViewModule['projectWorldToScreen']>;

function BridgeOverlaySvg(props: {
  readonly bridge: BridgeCanvasOverlayProps['bridge'];
  readonly worldView: WorldViewModule;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly isSupport: boolean;
  readonly scrA: ProjectedPt | null;
  readonly scrB: ProjectedPt | null;
  readonly scrIntA: ProjectedPt | null;
  readonly scrIntB: ProjectedPt | null;
}): ReactElement {
  const { bridge, worldView, camera, viewport, isSupport, scrA, scrB, scrIntA, scrIntB } = props;
  return (
    <svg width={viewport.width} height={viewport.height} style={{ display: 'block' }}>
      {bridge.visibleNodes.map((n) => {
        const p = worldView.projectWorldToScreen(n.worldMm, camera, viewport);
        if (!p.visible) return null;
        const isA =
          bridge.resolvedA?.sketchId === n.sketchId && bridge.resolvedA.pointId === n.pointId;
        const isB =
          !isSupport &&
          bridge.resolvedB?.sketchId === n.sketchId &&
          bridge.resolvedB.pointId === n.pointId;
        const isHover =
          bridge.hoverNode?.sketchId === n.sketchId && bridge.hoverNode.pointId === n.pointId;
        return (
          <circle
            key={`${n.sketchId}:${n.pointId}`}
            cx={p.x}
            cy={p.y}
            r={isA || isB ? 6 : isHover ? 5.5 : 4.5}
            fill={isA || isB ? '#2ec4c6' : 'rgba(20, 24, 29, 0.88)'}
            stroke="#2ec4c6"
            strokeWidth={isA || isB || isHover ? 2.2 : 1.5}
          />
        );
      })}
      {scrA?.visible && scrB?.visible ? (
        <>
          <line
            x1={scrA.x}
            y1={scrA.y}
            x2={scrB.x}
            y2={scrB.y}
            stroke={isSupport ? '#ff8a3d' : '#2ec4c6'}
            strokeWidth={2}
            strokeDasharray="6 4"
          />
          {isSupport ? (
            <circle cx={scrB.x} cy={scrB.y} r={5} fill="none" stroke="#ff8a3d" strokeWidth={2} />
          ) : null}
        </>
      ) : null}
      {scrIntA?.visible && scrIntB?.visible ? (
        <line
          data-testid="bridge-self-intersect-overlay"
          x1={scrIntA.x}
          y1={scrIntA.y}
          x2={scrIntB.x}
          y2={scrIntB.y}
          stroke="#ff8a3d"
          strokeWidth={7}
          strokeOpacity={0.75}
          strokeDasharray="5 3"
        />
      ) : null}
    </svg>
  );
}

/** Draws pickable sketch nodes, dashed connector/support ray, self-intersection zone, and length chip. */
export function BridgeCanvasOverlay(props: BridgeCanvasOverlayProps): ReactElement | null {
  const { bridge } = props;
  const camera = useLiveOverlayCamera(props.camera);
  const worldView = getLoadedWorldView();
  if (!bridge.draft || !worldView || props.viewport.width <= 0 || props.viewport.height <= 0) {
    return null;
  }
  const projectPt = (pt: { readonly x: number; readonly y: number; readonly z: number } | null) =>
    pt ? worldView.projectWorldToScreen(pt, camera, props.viewport) : null;
  const isSupport = Boolean(bridge.bridgeSupportEnabled && bridge.draft.mode === 'support');
  const scrA = projectPt(bridge.resolvedA?.worldMm ?? null);
  const targetB = isSupport
    ? null
    : (bridge.resolvedB ?? (bridge.resolvedA ? bridge.hoverNode : null));
  const scrB = isSupport
    ? projectPt(bridge.supportHit?.pointMm ?? null)
    : projectPt(targetB?.worldMm ?? null);
  const displayDistMm = isSupport
    ? (bridge.supportHit?.distanceMm ?? null)
    : resolveDisplayDistMm(bridge, targetB);
  const rawLength =
    displayDistMm !== null
      ? formatLength(displayDistMm, props.displayUnit, { precision: props.displayPrecision })
      : null;
  const lengthLabel =
    rawLength && isSupport
      ? `${supportDirectionLabel(bridge.draft.direction)} · ${rawLength}`
      : rawLength;
  const selfInt = bridge.selfIntersection ?? null;

  return (
    <div
      style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 12 }}
      data-testid="bridge-canvas-overlay"
    >
      <BridgeOverlaySvg
        bridge={bridge}
        worldView={worldView}
        camera={camera}
        viewport={props.viewport}
        isSupport={isSupport}
        scrA={scrA}
        scrB={scrB}
        scrIntA={projectPt(selfInt?.startMm ?? null)}
        scrIntB={projectPt(selfInt?.endMm ?? null)}
      />
      {scrA?.visible && scrB?.visible && lengthLabel ? (
        <div
          data-testid="bridge-length-chip"
          style={{
            ...CHIP_BASE_STYLE,
            ...(isSupport ? { borderColor: 'rgba(255, 138, 61, 0.85)' } : {}),
            left: `${String((scrA.x + scrB.x) * 0.5)}px`,
            top: `${String((scrA.y + scrB.y) * 0.5 - (isSupport ? 0 : 24))}px`,
          }}
        >
          {lengthLabel}
        </div>
      ) : null}
    </div>
  );
}
