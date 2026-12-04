import { useSyncExternalStore, type ReactElement } from 'react';
import type { CameraState, UnitSettings } from '@3da/core';
import { MeasureOverlay } from '@3da/ui';
import type { AppRuntime } from '../runtime';
import type { PlaneFrame } from '../../../features/view-cube/src/index';
import { projectSketchToCanvas } from '../sketchProjection';
import { buildMeasureOverlay, type MeasureView } from './measureGeometry';

export type MeasureLayerProps = {
  readonly runtime: AppRuntime;
  readonly view: MeasureView;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly frame: PlaneFrame;
  readonly units?: UnitSettings | undefined;
};

/** Measure nodes, line, labels and live readout; only this layer re-renders on hover. */
export function MeasureLayer(props: MeasureLayerProps): ReactElement | null {
  const counts = useSyncExternalStore(
    props.runtime.subscribeCounts,
    props.runtime.getHarnessCounts,
  );
  const model = buildMeasureOverlay(
    props.view,
    counts.lastHoverMm,
    (p) => projectSketchToCanvas(p, props.viewport, props.camera, props.frame),
    props.units,
  );
  if (!model) return null;
  return <MeasureOverlay model={model} />;
}
