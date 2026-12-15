import { useSyncExternalStore, type ReactElement } from 'react';
import type { CameraState, UnitSettings, Vec3 } from '@3da/core';
import { TwoPointOverlay, type TwoPointLineUi } from '@3da/ui';
import { useLiveOverlayCamera } from '../camera/useCameraSelectors';
import { getLoadedWorldView, subscribeWorldViewLoaded } from '../world/worldViewLoader';
import { formatMeasureReadout, measurementLineLabel } from './measureTwoPoint';
import type { TwoPointStore } from './measureTwoPointStore';

export type TwoPointMeasureLayerProps = {
  readonly store: TwoPointStore;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly units?: UnitSettings | undefined;
};

type Screen = { readonly x: number; readonly y: number };

/**
 * Draws the live A->B pair and the visible saved measurements in the 3D view. It re-projects only
 * when the camera, viewport or measurement state changes; the 3D scene is not touched.
 */
export function TwoPointMeasureLayer(props: TwoPointMeasureLayerProps): ReactElement | null {
  const state = useSyncExternalStore(props.store.subscribe, props.store.getState);
  const worldView = useSyncExternalStore(subscribeWorldViewLoaded, getLoadedWorldView);
  const hasVisibleSaved = state.saved.items.some((item) => item.visible);
  const camera = useLiveOverlayCamera(
    props.camera,
    hasVisibleSaved || state.pending.a !== null || state.pending.b !== null,
  );
  if (!worldView || props.viewport.width <= 0 || props.viewport.height <= 0) return null;
  const project = (p: Vec3): Screen | null => {
    const s = worldView.projectWorldToScreen(p, camera, props.viewport);
    return s.visible ? { x: s.x, y: s.y } : null;
  };
  const lines: TwoPointLineUi[] = [];
  for (const item of state.saved.items) {
    if (!item.visible) continue;
    const a = project(item.a);
    const b = project(item.b);
    if (a && b) {
      lines.push({
        id: item.id,
        a,
        b,
        label: measurementLineLabel(item, props.units),
        kind: 'saved',
      });
    }
  }
  const nodes: Screen[] = [];
  const { a: pa, b: pb } = state.pending;
  const sa = pa ? project(pa) : null;
  const sb = pb ? project(pb) : null;
  if (sa) nodes.push(sa);
  if (sb) nodes.push(sb);
  if (pa && pb && sa && sb) {
    lines.push({
      id: 'live',
      a: sa,
      b: sb,
      label: formatMeasureReadout(pa, pb, props.units).distance,
      kind: 'live',
    });
  }
  if (lines.length === 0 && nodes.length === 0) return null;
  return <TwoPointOverlay nodes={nodes} lines={lines} />;
}
