import { useRef, type ReactElement } from 'react';
import type { CameraState, DisplayUnit } from '@3da/core';
import type { ExtrudeDraft } from '../../../features/extrude/src/index';
import { useLiveOverlayCamera } from '../camera/useCameraSelectors';
import { LazyExtrudeDepthHandle } from '../panels/LazyPanels';
import { getLoadedWorldView } from '../world/worldViewLoader';
import {
  depthFromReach,
  formatHandleValue,
  handleReachMm,
  handleTipMm,
  type ExtrudeHandleAxis,
} from './extrudeHandle';

/** What the model view needs to draw the Extrude depth handle while the panel is open. */
export type ExtrudeHandleBinding = {
  readonly axis: ExtrudeHandleAxis;
  readonly distanceMm: number;
  readonly direction: ExtrudeDraft['direction'];
  readonly displayUnit: DisplayUnit;
  readonly onDepth: (distanceMm: number) => void;
};

/** Projects the handle axis to the screen and turns grip drags into live depth updates. */
export function ExtrudeHandleChrome(props: {
  readonly binding: ExtrudeHandleBinding;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
}): ReactElement | null {
  const offsetRef = useRef(0);
  const camera = useLiveOverlayCamera(props.camera);
  const mod = getLoadedWorldView();
  if (!mod) return null;
  const { axis, distanceMm, direction } = props.binding;
  const base = mod.projectWorldToScreen(axis.baseMm, camera, props.viewport);
  const tip = mod.projectWorldToScreen(
    handleTipMm(axis, distanceMm, direction),
    camera,
    props.viewport,
  );
  if (!base.visible || !tip.visible) return null;
  const reachAt = (point: { x: number; y: number }): number | null =>
    mod.projectRayOntoAxis(mod.screenRayAt(point, camera, props.viewport), axis.baseMm, axis.dir);
  return (
    <LazyExtrudeDepthHandle
      base={base}
      tip={tip}
      viewport={props.viewport}
      valueText={formatHandleValue(distanceMm, props.binding.displayUnit)}
      onDragStart={(point) => {
        const reach = reachAt(point);
        offsetRef.current = reach === null ? 0 : handleReachMm(distanceMm, direction) - reach;
      }}
      onDragMove={(point) => {
        const reach = reachAt(point);
        if (reach === null) return;
        props.binding.onDepth(depthFromReach(reach + offsetRef.current, direction));
      }}
      onDragEnd={() => {
        offsetRef.current = 0;
      }}
    />
  );
}
