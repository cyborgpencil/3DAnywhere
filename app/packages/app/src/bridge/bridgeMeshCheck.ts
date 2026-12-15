import type { Vec3Mm } from '@3da/core';
import { BRIDGE_SURFACE_TOL_MM, isPointOnOrInsideMesh } from '@3da/kernel';

export type BridgePointInMeshFn = (
  point: Vec3Mm,
  mesh: {
    readonly positions: ArrayLike<number>;
    readonly indices: ArrayLike<number>;
    readonly normals?: ArrayLike<number> | undefined;
  },
  tolMm?: number,
) => boolean;

/** Exact geometric point-on-surface or point-in-solid check loaded lazily when Bridge opens. */
export const checkBridgePointOnOrInsideMesh: BridgePointInMeshFn = (
  point,
  mesh,
  tolMm = BRIDGE_SURFACE_TOL_MM,
) => isPointOnOrInsideMesh(point, mesh, tolMm);
