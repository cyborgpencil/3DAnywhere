import type { ReactElement } from 'react';
import type { CameraState } from '@3da/core';
import { useViewportProjector } from '../camera/ViewportOverlayLayer';
import { getLoadedRefSnapFeature } from './refSnapLoader';
import { useRefSnapMatch } from './refSnapStore';

export type RefSnapOverlayHostProps = {
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
};

/** Renders the active Universal Reference Autosnap reticle overlay using lazy chunks. */
export function RefSnapOverlayHost({
  camera,
  viewport,
}: RefSnapOverlayHostProps): ReactElement | null {
  const match = useRefSnapMatch();
  const projector = useViewportProjector(camera, viewport, match !== null);
  if (!match) return null;
  const mod = getLoadedRefSnapFeature();
  if (!mod || !projector.worldView) return null;
  return (
    <mod.RefSnapOverlay
      match={match}
      projectWorldToScreen={(pt) =>
        projector.projectWorldToScreen(pt) ?? { x: 0, y: 0, visible: false }
      }
    />
  );
}
