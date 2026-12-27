import { useSyncExternalStore, type ReactElement } from 'react';
import { ViewportOverlayPortal, useViewportProjector } from '../camera/ViewportOverlayLayer';
import { getScanPreviewOverlay, subscribeScans } from './scanRegistry';

/**
 * Projects live Scan Mode cleanup markers (detected hole loops and floating fragments)
 * using the shared `useViewportProjector()` hook so pins track pan, zoom, and Top-locked Ortho.
 */
export function ScanCleanupOverlay(): ReactElement | null {
  const overlay = useSyncExternalStore(subscribeScans, getScanPreviewOverlay);
  const markers = overlay?.markers ?? [];
  const active = markers.length > 0;
  const projector = useViewportProjector(undefined, undefined, active);

  if (!active) return null;

  return (
    <ViewportOverlayPortal>
      <div
        className="scan-cleanup-overlay"
        data-testid="scan-cleanup-overlay"
        style={{ position: 'fixed', inset: 0, pointerEvents: 'none' }}
      >
        {markers.map((marker) => {
          const projected = projector.projectWorldToScreen(marker.positionMm);
          if (!projected?.visible) return null;
          const isFrag = marker.kind === 'fragment';
          const border = isFrag ? '#ff8a3d' : '#ff9f1c';
          return (
            <div
              key={`${marker.kind ?? 'hole'}-${String(marker.id)}`}
              data-testid={`scan-marker-pin-${String(marker.id)}`}
              data-marker-kind={marker.kind ?? 'hole'}
              data-anchor-x={projected.x.toFixed(1)}
              data-anchor-y={projected.y.toFixed(1)}
              style={{
                position: 'fixed',
                left: `${String(Math.round(projected.x))}px`,
                top: `${String(Math.round(projected.y))}px`,
                transform: 'translate(-50%, -50%)',
                padding: '2px 6px',
                borderRadius: '10px',
                background: 'rgba(20, 24, 28, 0.88)',
                border: `1.5px solid ${border}`,
                color: '#f4f7f8',
                fontSize: '11px',
                fontWeight: 700,
                fontFamily: 'var(--font-sans)',
                whiteSpace: 'nowrap',
                pointerEvents: 'none',
              }}
            >
              {marker.label}
            </div>
          );
        })}
      </div>
    </ViewportOverlayPortal>
  );
}
