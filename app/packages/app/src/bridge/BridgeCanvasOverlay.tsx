import type { CSSProperties, ReactElement } from 'react';
import { formatLength, type CameraState, type DisplayUnit } from '@3da/core';
import type { BridgeDraft } from '../../../features/bridge-tool/src/index';
import { getLoadedWorldView } from '../world/worldViewLoader';
import type { ResolvedBridgeNode } from './bridgePick';

export type BridgeCanvasOverlayProps = {
  readonly bridge: {
    readonly draft: BridgeDraft | null;
    readonly visibleNodes: readonly ResolvedBridgeNode[];
    readonly hoverNode: ResolvedBridgeNode | null;
    readonly resolvedA: ResolvedBridgeNode | null;
    readonly resolvedB: ResolvedBridgeNode | null;
    readonly distanceMm: number | null;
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

/** Draws pickable sketch nodes, dashed connector line, and read-only length chip (`bridge-02`, `bridge-03`). */
export function BridgeCanvasOverlay(props: BridgeCanvasOverlayProps): ReactElement | null {
  const { bridge } = props;
  const worldView = getLoadedWorldView();
  if (!bridge.draft || !worldView || props.viewport.width <= 0 || props.viewport.height <= 0) {
    return null;
  }
  const project = (pt: ResolvedBridgeNode | null) =>
    pt ? worldView.projectWorldToScreen(pt.worldMm, props.camera, props.viewport) : null;
  const targetB = bridge.resolvedB ?? (bridge.resolvedA ? bridge.hoverNode : null);
  const scrA = project(bridge.resolvedA);
  const scrB = project(targetB);
  const displayDistMm = resolveDisplayDistMm(bridge, targetB);
  const lengthLabel =
    displayDistMm !== null
      ? formatLength(displayDistMm, props.displayUnit, {
          precision: props.displayPrecision,
        })
      : null;

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: 'none',
        zIndex: 12,
      }}
      data-testid="bridge-canvas-overlay"
    >
      <svg width={props.viewport.width} height={props.viewport.height} style={{ display: 'block' }}>
        {bridge.visibleNodes.map((n) => {
          const p = worldView.projectWorldToScreen(n.worldMm, props.camera, props.viewport);
          if (!p.visible) return null;
          const isA =
            bridge.resolvedA?.sketchId === n.sketchId && bridge.resolvedA.pointId === n.pointId;
          const isB =
            bridge.resolvedB?.sketchId === n.sketchId && bridge.resolvedB.pointId === n.pointId;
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
          <line
            x1={scrA.x}
            y1={scrA.y}
            x2={scrB.x}
            y2={scrB.y}
            stroke="#2ec4c6"
            strokeWidth={2}
            strokeDasharray="6 4"
          />
        ) : null}
      </svg>
      {scrA?.visible && scrB?.visible && lengthLabel ? (
        <div
          data-testid="bridge-length-chip"
          style={{
            ...CHIP_BASE_STYLE,
            left: `${String((scrA.x + scrB.x) * 0.5)}px`,
            top: `${String((scrA.y + scrB.y) * 0.5 - 24)}px`,
          }}
        >
          {lengthLabel}
        </div>
      ) : null}
    </div>
  );
}
