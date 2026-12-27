import type { ReactElement } from 'react';
import type {
  ScanValidationIssue,
  ScanValidationOverlayState,
} from '../../../features/scan-mode/src/scanValidationTypes';
import { ViewportOverlayPortal, useViewportProjector } from '../camera/ViewportOverlayLayer';

const fmt = (n: number) => n.toFixed(1);

/**
 * Viewport-synced issue marker pins for Scan Mode Phase 5 validation (F6.3).
 * Always calls `useViewportProjector()` (fail-fast outside `<ImperativeCameraProvider>`).
 */
export function ScanValidationOverlay(props: {
  readonly state: ScanValidationOverlayState;
  readonly onZoomToIssue: (issue: ScanValidationIssue) => void;
}): ReactElement {
  const projector = useViewportProjector();
  const pinned = props.state.issues.filter((i) => i.focusPointMm !== null);
  return (
    <ViewportOverlayPortal>
      <div
        className="scan-overlay-layer"
        data-testid="scan-validation-overlay"
        style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
      >
        {pinned.map((issue) => {
          const p = issue.focusPointMm ? projector.projectWorldToScreen(issue.focusPointMm) : null;
          if (!p?.visible) return null;
          const active = props.state.activeIssueId === issue.id;
          return (
            <button
              key={issue.id}
              type="button"
              className="scan-gizmo-handle"
              data-gizmo-handle="true"
              data-testid={`scan-val-pin-${issue.kind}`}
              data-screen-x={fmt(p.x)}
              data-screen-y={fmt(p.y)}
              title={issue.message}
              onClick={() => {
                props.onZoomToIssue(issue);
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
                padding: '4px 8px',
                borderRadius: '10px',
                background: active ? '#ff8a3d' : 'rgba(18, 22, 27, 0.94)',
                border: `1px solid ${issue.severity === 'error' ? '#ff5a5f' : '#ff8a3d'}`,
                color: active ? '#11161c' : '#edf2f7',
                fontSize: '11px',
                fontWeight: 700,
                pointerEvents: 'auto',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              {issue.kind === 'open-boundary'
                ? 'Open'
                : issue.kind === 'non-manifold'
                  ? 'Non-M'
                  : issue.kind === 'flipped-normal'
                    ? 'Flip'
                    : 'Mesh'}
            </button>
          );
        })}
      </div>
    </ViewportOverlayPortal>
  );
}
