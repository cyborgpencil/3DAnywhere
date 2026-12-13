import type { CameraState, Feature, NodeId, Vec3Mm } from '@3da/core';
import type { FeatureRebuildReport } from '@3da/kernel';
import type { ModelSelectionRef, WorldSolidMesh } from '@3da/render';
import type { SelectionFilterState } from '@3da/ui';
import type { WorldViewModule } from '../world/worldViewLoader';

export type PickSolidElementArgs = {
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly point: { readonly x: number; readonly y: number };
  readonly solids: readonly WorldSolidMesh[];
  readonly filters: SelectionFilterState;
  readonly tolerancePx?: number | undefined;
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
    filters: { ...args.filters, tolerancePx: args.tolerancePx },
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

function isEditableFeature(features: readonly Feature[] | undefined, id: NodeId): boolean {
  if (!features) return true;
  const feature = features.find((item) => item.id === id);
  return feature !== undefined && feature.kind !== 'move';
}

function activeFeatureIds(
  features: readonly Feature[],
  featureReports?: readonly FeatureRebuildReport[],
): Set<NodeId> {
  if (!featureReports) {
    return new Set(features.filter((f) => !f.suppressed).map((f) => f.id));
  }
  const active = new Set<NodeId>();
  for (const report of featureReports) {
    if (!report.skipped && report.status !== 'failed') {
      active.add(report.featureId);
    }
  }
  return active;
}

/** Resolves the most recent editable feature that produced `solid` (handles Fillet, Chamfer, Hole, Split and Boolean on an Extrude body). */
export function resolveBodyEditFeatureId(
  solid: Pick<WorldSolidMesh, 'handleId' | 'featureId'>,
  features?: readonly Feature[],
  featureReports?: readonly FeatureRebuildReport[],
): NodeId | null {
  if (solid.featureId === null) {
    return null;
  }
  if (featureReports) {
    for (let i = featureReports.length - 1; i >= 0; i -= 1) {
      const report = featureReports[i];
      if (
        report &&
        !report.skipped &&
        report.status !== 'failed' &&
        report.handleId === solid.handleId &&
        isEditableFeature(features, report.featureId)
      ) {
        return report.featureId;
      }
    }
  }
  if (features) {
    const active = activeFeatureIds(features, featureReports);
    for (let i = features.length - 1; i >= 0; i -= 1) {
      const feature = features[i];
      if (
        feature &&
        active.has(feature.id) &&
        ((feature.kind === 'split' &&
          (solid.featureId === `${feature.id}.A` || solid.featureId === `${feature.id}.B`)) ||
          (feature.kind === 'fillet' &&
            feature.edges.some((edge) => edge.featureId === solid.featureId)) ||
          (feature.kind === 'hole' &&
            (feature.targetBodyId ?? feature.face.featureId) === solid.featureId) ||
          (feature.kind === 'boolean' && feature.targetBodyId === solid.featureId))
      ) {
        return feature.id;
      }
    }
  }
  return solid.featureId;
}

/** Picks the solid body under `point` and returns its originating featureId (or null). */
export function pickBodyFeatureIdAt(
  worldView: Pick<WorldViewModule, 'pickWorldSolid'>,
  args: Omit<PickSolidElementArgs, 'filters'> & {
    readonly features?: readonly Feature[] | undefined;
    readonly featureReports?: readonly FeatureRebuildReport[] | undefined;
  },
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
  const solid = args.solids.find((item) => item.handleId === hit.handleId);
  if (!solid) {
    return null;
  }
  return resolveBodyEditFeatureId(solid, args.features, args.featureReports);
}

/** Picks an edge or face (Auto priority: edge beats face) for Part-mode Measure. */
export function pickMeasureElementAt(
  worldView: Pick<WorldViewModule, 'pickWorldSolid'>,
  args: Omit<PickSolidElementArgs, 'filters'> & { readonly xray?: boolean | undefined },
): ModelSelectionRef | null {
  return pickSolidElementAt(worldView, {
    camera: args.camera,
    viewport: args.viewport,
    point: args.point,
    solids: args.solids,
    filters: { body: false, edge: true, face: true, xray: args.xray },
  });
}

/** Picks a solid vertex, edge, face, or body under the pointer for the Alignment tool. */
export function pickAlignElementAt(
  worldView: Pick<WorldViewModule, 'pickWorldSolid'>,
  args: Omit<PickSolidElementArgs, 'filters'> & { readonly xray?: boolean | undefined },
): ModelSelectionRef | null {
  return worldView.pickWorldSolid({
    camera: args.camera,
    viewport: args.viewport,
    pointerPx: args.point,
    solids: args.solids,
    filters: {
      body: true,
      face: true,
      edge: true,
      vertex: true,
      xray: args.xray,
      tolerancePx: args.tolerancePx,
    },
  });
}
