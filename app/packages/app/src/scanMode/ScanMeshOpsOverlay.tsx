import type { ReactElement } from 'react';
import type { ScanMeshOpsOverlayState } from '../../../features/scan-mode/src/scanMeshOpsTypes';
import { ViewportOverlayPortal, useViewportProjector } from '../camera/ViewportOverlayLayer';

const fmt = (n: number) => n.toFixed(1);

/**
 * Viewport-synced boundary corner anchor pins for Scan Mode Phase 6 De-feature (F1.6).
 * Always calls `useViewportProjector()` (fail-fast outside `<ImperativeCameraProvider>`).
 */
export function ScanMeshOpsOverlay(props: {
  readonly state: ScanMeshOpsOverlayState;
  readonly onRemoveAnchor: (vertexIndex: number) => void;
}): ReactElement {
  const projector = useViewportProjector();
  return (
    <ViewportOverlayPortal>
      <div
        className="scan-overlay-layer"
        data-testid="scan-meshops-overlay"
        style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
      >
        {props.state.anchors.map((pin) => {
          const p = projector.projectWorldToScreen(pin.positionMm);
          if (!p?.visible) return null;
          const active = props.state.activeAnchorIndex === pin.vertexIndex;
          return (
            <button
              key={pin.vertexIndex}
              type="button"
              className="scan-gizmo-handle"
              data-gizmo-handle="true"
              data-testid={`scan-mo-anchor-${String(pin.vertexIndex)}`}
              data-screen-x={fmt(p.x)}
              data-screen-y={fmt(p.y)}
              title={`Boundary corner anchor ${pin.label} (tap to unpin)`}
              onClick={() => {
                props.onRemoveAnchor(pin.vertexIndex);
              }}
              style={{
                position: 'absolute',
                left: `${fmt(p.x)}px`,
                top: `${fmt(p.y)}px`,
                transform: 'translate(-50%, -120%)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                minWidth: '28px',
                minHeight: '24px',
                padding: '4px 7px',
                borderRadius: '10px',
                background: active ? '#2ec4c6' : 'rgba(18, 22, 27, 0.94)',
                border: '1px solid #2ec4c6',
                color: active ? '#11161c' : '#edf2f7',
                fontSize: '11px',
                fontWeight: 700,
                pointerEvents: 'auto',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              {pin.label}
            </button>
          );
        })}
      </div>
    </ViewportOverlayPortal>
  );
}
