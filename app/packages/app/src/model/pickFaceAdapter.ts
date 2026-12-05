import type { CameraState, NodeId, Vec3Mm } from '@3da/core';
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

export type PickFaceHit = {
  readonly ref: ModelSelectionRef;
  readonly pointMm: Vec3Mm;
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

/** Picks a solid face under the pointer and returns both its ref and the 3D hit point in mm. */
export function pickFacePointAt(
  worldView: Pick<WorldViewModule, 'pickWorldSolid' | 'screenRayAt'>,
  args: Omit<PickSolidElementArgs, 'filters'>,
): PickFaceHit | null {
  const hit = worldView.pickWorldSolid({
    camera: args.camera,
    viewport: args.viewport,
    pointerPx: args.point,
    solids: args.solids,
    filters: { body: false, face: true, edge: false },
  });
  if (!hit || hit.kind !== 'face' || hit.faceId === undefined) {
    return null;
  }
  const ray = worldView.screenRayAt(args.point, args.camera, args.viewport);
  return {
    ref: { kind: 'face', handleId: hit.handleId, faceId: hit.faceId },
    pointMm: {
      x: ray.origin.x + ray.dir.x * hit.distance,
      y: ray.origin.y + ray.dir.y * hit.distance,
      z: ray.origin.z + ray.dir.z * hit.distance,
    },
  };
}

/** Picks the solid body under `point` and returns its originating featureId (or null). */
export function pickBodyFeatureIdAt(
  worldView: Pick<WorldViewModule, 'pickWorldSolid'>,
  args: Omit<PickSolidElementArgs, 'filters'>,
): NodeId | null {
  const hit = worldView.pickWorldSolid({
    camera: args.camera,
    viewport: args.viewport,
    pointerPx: args.point,
    solids: args.solids,
    filters: { body: true, face: false, edge: false },
  });
  if (!hit) {
    return null;
  }
  return args.solids.find((solid) => solid.handleId === hit.handleId)?.featureId ?? null;
}
