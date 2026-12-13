import type { CameraState, Vec3Mm } from '@3da/core';
import { pickWorldSolid } from '../scene/worldPick';
import type { WorldSolidMesh } from '../scene/worldSolids';
import { projectWorldToScreen, screenRayAt } from './moveGizmoMath';
import { addVec3, projectRayOntoPlane, scaleVec3 } from './moveGizmoPure';

export type TransformOriginPickResult = {
  readonly pointMm: Vec3Mm;
  readonly label: string;
};

/**
 * Resolves a custom Transform origin pick from viewport pointer coordinates:
 * B-Rep vertex -> World origin (0,0,0) -> solid edge/face/body surface point -> active Z plane fallback.
 * Callers run Universal Reference Autosnap first so circle centers, quadrants, midpoints, and
 * face/part centers snap magnetically before general surface fallback.
 */
export function pickTransformOriginPoint(args: {
  readonly pointerPx: { readonly x: number; readonly y: number };
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly solids: readonly WorldSolidMesh[];
  readonly xray?: boolean | undefined;
  readonly coarse?: boolean | undefined;
  readonly fallbackPlaneZMm?: number | undefined;
}): TransformOriginPickResult | null {
  const tolerancePx = args.coarse ? 18 : 14;
  const vertexHit = pickWorldSolid({
    camera: args.camera,
    viewport: args.viewport,
    pointerPx: args.pointerPx,
    solids: args.solids,
    filters: {
      body: false,
      face: false,
      edge: false,
      vertex: true,
      xray: args.xray,
      tolerancePx,
    },
  });
  if (vertexHit?.kind === 'vertex' && vertexHit.pointMm) {
    return { pointMm: vertexHit.pointMm, label: 'Vertex' };
  }

  const originScreen = projectWorldToScreen({ x: 0, y: 0, z: 0 }, args.camera, args.viewport);
  if (
    originScreen.visible &&
    Math.hypot(originScreen.x - args.pointerPx.x, originScreen.y - args.pointerPx.y) <= tolerancePx
  ) {
    return { pointMm: { x: 0, y: 0, z: 0 }, label: 'World origin' };
  }

  const ray = screenRayAt(args.pointerPx, args.camera, args.viewport);
  const surfaceHit = pickWorldSolid({
    camera: args.camera,
    viewport: args.viewport,
    pointerPx: args.pointerPx,
    solids: args.solids,
    filters: {
      body: true,
      face: true,
      edge: true,
      vertex: false,
      xray: args.xray,
      tolerancePx,
    },
  });
  if (surfaceHit) {
    const pointMm = addVec3(ray.origin, scaleVec3(ray.dir, surfaceHit.distance));
    const label =
      surfaceHit.kind === 'edge'
        ? 'Edge point'
        : surfaceHit.kind === 'face'
          ? 'Face point'
          : 'Body point';
    return { pointMm, label };
  }

  const planePoint = projectRayOntoPlane(
    ray,
    { x: 0, y: 0, z: args.fallbackPlaneZMm ?? 0 },
    { x: 0, y: 0, z: 1 },
    true,
  );
  return planePoint ? { pointMm: planePoint, label: 'Custom point' } : null;
}
