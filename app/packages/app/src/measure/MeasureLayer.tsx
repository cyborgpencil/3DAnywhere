import { useSyncExternalStore, type ReactElement } from 'react';
import type { CameraState, UnitSettings } from '@3da/core';
import type { WorldSolidMesh } from '@3da/render';
import { MeasureOverlay } from '@3da/ui';
import { useViewportProjector } from '../camera/ViewportOverlayLayer';
import type { AppRuntime } from '../runtime';
import type { PlaneFrame } from '../../../features/view-cube/src/index';
import { buildPartMeasureOverlayModel } from './measureElements';
import { buildSketchMeasureOverlay, type MeasureView } from './measureGeometry';
import type { PartMeasureSnapshot, PartMeasureStore } from './useMeasureElements';

export type MeasureLayerProps = {
  readonly runtime: AppRuntime;
  readonly view: MeasureView | null;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly frame: PlaneFrame;
  readonly units?: UnitSettings | undefined;
  readonly partStore?: PartMeasureStore | undefined;
  readonly solids?: readonly WorldSolidMesh[] | undefined;
};

const EMPTY_PART_SNAPSHOT: PartMeasureSnapshot = { hovered: null, measured: null };

function subscribeNever(): () => void {
  return () => undefined;
}

function getEmptyPartSnapshot(): PartMeasureSnapshot {
  return EMPTY_PART_SNAPSHOT;
}

/** Measure nodes, edge/face highlight, labels and readout; only this layer re-renders on hover. */
export function MeasureLayer(props: MeasureLayerProps): ReactElement | null {
  const counts = useSyncExternalStore(
    props.runtime.subscribeCounts,
    props.runtime.getHarnessCounts,
  );
  const partSnap = useSyncExternalStore(
    props.partStore ? props.partStore.subscribe : subscribeNever,
    props.partStore ? props.partStore.getSnapshot : getEmptyPartSnapshot,
  );
  const projector = useViewportProjector(
    props.camera,
    props.viewport,
    Boolean(props.view) || Boolean(partSnap.hovered || partSnap.measured),
  );

  if (props.view) {
    const model = buildSketchMeasureOverlay(
      props.view,
      counts.lastHoverMm,
      (p) => projector.projectSketchToScreen(p, props.frame),
      props.units,
    );
    return model ? <MeasureOverlay model={model} /> : null;
  }

  if (props.partStore && props.solids && projector.worldView) {
    const elementModel = buildPartMeasureOverlayModel({
      solids: props.solids,
      hovered: partSnap.hovered,
      measured: partSnap.measured,
      project: (p) => projector.projectWorldToScreen(p) ?? { x: 0, y: 0, visible: false },
      units: props.units,
    });
    return elementModel ? <MeasureOverlay model={elementModel} /> : null;
  }

  return null;
}
