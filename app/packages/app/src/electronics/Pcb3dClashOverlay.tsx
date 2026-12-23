import type { ReactElement } from 'react';
import type { Pcb3dOverlayClash } from '@3da/core';
import { useViewportProjector } from '../camera/ViewportOverlayLayer';

/**
 * Projects 3D PCB enclosure clash/warning callout badges through the live viewport camera
 * so screen coordinates update accurately after pan, zoom, and Top-locked Ortho moves.
 */
export function Pcb3dClashOverlay(props: {
  readonly clashes: readonly Pcb3dOverlayClash[];
  readonly onFocusRefDes: (refDes: string) => void;
}): ReactElement | null {
  const { worldView, camera, viewport } = useViewportProjector(undefined, undefined, true);
  if (!worldView || viewport.width <= 0 || viewport.height <= 0 || props.clashes.length === 0) {
    return null;
  }
  return (
    <div className="pcb3d-clash-layer" aria-label="3D PCB clash badges">
      {props.clashes.map((cl, idx) => {
        const pt = worldView.projectWorldToScreen(cl.worldPointMm, camera, viewport);
        if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y)) return null;
        return (
          <button
            key={cl.id}
            type="button"
            data-testid={`pcb3d-clash-badge-${String(idx)}`}
            data-screen-x={pt.x.toFixed(1)}
            data-screen-y={pt.y.toFixed(1)}
            className={`pcb3d-clash-badge${cl.severity === 'clash' ? ' pcb3d-clash-badge--clash' : ' pcb3d-clash-badge--warn'}`}
            style={{ left: `${String(pt.x)}px`, top: `${String(pt.y)}px` }}
            onClick={() => {
              props.onFocusRefDes(cl.refDes);
            }}
          >
            {cl.severity === 'clash' ? 'CLASH' : 'WARN'}: {cl.refDes}
          </button>
        );
      })}
    </div>
  );
}
