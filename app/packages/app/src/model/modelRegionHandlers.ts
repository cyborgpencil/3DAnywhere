import type { CameraState } from '@3da/core';
import type { ModelSelectionRef, WorldSolidMesh } from '@3da/render';
import type {
  ModelSelectBox,
  ModelSelectMode,
  OverlayCirclePx,
  OverlayPointPx,
  SelectionFilterState,
} from '@3da/ui';
import { getLoadedWorldView, loadWorldView, type WorldViewModule } from '../world/worldViewLoader';

export type ModelRegionPickParams = {
  readonly camera: CameraState;
  readonly getCamera?: (() => CameraState) | undefined;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly solids: readonly WorldSolidMesh[];
  readonly filters: SelectionFilterState;
  readonly filletActive?: boolean | undefined;
  readonly measureActive?: boolean | undefined;
  readonly extrudeRegionActive?: boolean | undefined;
  readonly onSelectHits: (
    hits: readonly ModelSelectionRef[],
    mode: ModelSelectMode,
    fromBox?: boolean,
  ) => void;
};

function runWithWorldView(fn: (mod: WorldViewModule) => void): void {
  const mod = getLoadedWorldView();
  if (mod) fn(mod);
  else void loadWorldView().then(fn, () => undefined);
}

/** Builds Circle, Lasso, and Paint region callbacks for ModelSelectLayer. */
export function buildModelRegionPickHandlers(params: ModelRegionPickParams) {
  const blocked =
    Boolean(params.filletActive) ||
    Boolean(params.measureActive) ||
    Boolean(params.extrudeRegionActive);

  const dispatch = (
    mode: ModelSelectMode,
    pick: (mod: WorldViewModule) => ModelSelectionRef[],
  ): void => {
    if (blocked) return;
    runWithWorldView((mod) => {
      params.onSelectHits(pick(mod), mode, true);
    });
  };

  return {
    onBox: (box: ModelSelectBox, mode: ModelSelectMode): void => {
      dispatch(mode, (mod) =>
        mod.boxSelectWorldSolids({
          camera: params.getCamera?.() ?? params.camera,
          viewport: params.viewport,
          box,
          solids: params.solids,
          filters: params.filters,
        }),
      );
    },
    onCircle: (circle: OverlayCirclePx, mode: ModelSelectMode): void => {
      dispatch(mode, (mod) =>
        mod.circleSelectWorldSolids({
          camera: params.getCamera?.() ?? params.camera,
          viewport: params.viewport,
          circle,
          solids: params.solids,
          filters: params.filters,
        }),
      );
    },
    onLasso: (polygon: readonly OverlayPointPx[], mode: ModelSelectMode): void => {
      dispatch(mode, (mod) =>
        mod.lassoSelectWorldSolids({
          camera: params.getCamera?.() ?? params.camera,
          viewport: params.viewport,
          polygon,
          solids: params.solids,
          filters: params.filters,
        }),
      );
    },
    onPaintStroke: (
      strokePoints: readonly OverlayPointPx[],
      radiusPx: number,
      mode: ModelSelectMode,
    ): void => {
      dispatch(mode, (mod) =>
        mod.paintSelectWorldSolids({
          camera: params.getCamera?.() ?? params.camera,
          viewport: params.viewport,
          strokePoints,
          radiusPx,
          solids: params.solids,
          filters: params.filters,
        }),
      );
    },
  };
}
