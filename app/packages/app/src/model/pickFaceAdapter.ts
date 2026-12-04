import type { CameraState } from '@3da/core';
import type { ModelSelectionRef, WorldSolidMesh } from '@3da/render';
import type { SelectionFilterState } from '@3da/ui';
import type { WorldViewModule } from '../world/worldViewLoader';

export type PickSolidElementArgs = {
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly point: { readonly x: number; readonly y: number };
  readonly solids: readonly WorldSolidMesh[];
  readonly filters: SelectionFilterState;
};

/**
 * Adapter around solid element picking. `pickWorldSolid` (world-view chunk) runs the
 * BVH `pickSolidElement` from `@3da/render` and returns a model selection ref, so the
 * face pick stays out of the initial load and tool / context-menu callers stay unchanged.
 */
export function pickSolidElementAt(
  worldView: Pick<WorldViewModule, 'pickWorldSolid'>,
  args: PickSolidElementArgs,
): ModelSelectionRef | null {
  return worldView.pickWorldSolid({
    camera: args.camera,
    viewport: args.viewport,
    pointerPx: args.point,
    solids: args.solids,
    filters: args.filters,
  });
}
