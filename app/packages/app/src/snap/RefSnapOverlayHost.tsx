import type { ReactElement } from 'react';
import type { CameraState } from '@3da/core';
import { useLiveOverlayCamera } from '../camera/useCameraSelectors';
import { getLoadedWorldView } from '../world/worldViewLoader';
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
  const liveCamera = useLiveOverlayCamera(camera, match !== null);
  if (!match) return null;
  const mod = getLoadedRefSnapFeature();
  const worldView = getLoadedWorldView();
  if (!mod || !worldView) return null;
  return (
    <mod.RefSnapOverlay
      match={match}
      projectWorldToScreen={(pt) => worldView.projectWorldToScreen(pt, liveCamera, viewport)}
    />
  );
}
