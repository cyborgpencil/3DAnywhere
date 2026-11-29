import { Raycaster, Vector2, Vector3, type Camera } from 'three';
import { createMatchedThreeCamera, syncThreeCamera } from '../camera/syncThreeCamera';
import type { CameraState } from '@3da/core';
import type { WorldSolidMesh, ModelSelectionRef } from './worldSolids';

export type WorldPickFilters = {
  readonly body: boolean;
  readonly face: boolean;
  readonly edge: boolean;
};

export type WorldPickHit = ModelSelectionRef & {
  readonly distance: number;
};

function cameraFor(view: CameraState, viewport: { width: number; height: number }): Camera {
  const camera = createMatchedThreeCamera(view);
  syncThreeCamera(camera, view, viewport);
  camera.updateMatrixWorld(true);
  return camera;
}

function ndcFromPx(x: number, y: number, viewport: { width: number; height: number }): Vector2 {
  const nx = viewport.width > 0 ? (x / viewport.width) * 2 - 1 : 0;
  const ny = viewport.height > 0 ? -(y / viewport.height) * 2 + 1 : 0;
  return new Vector2(nx, ny);
}

function faceIdForTriangle(solid: WorldSolidMesh, triangleIndex: number): number | undefined {
  const groups = solid.mesh.faceGroups;
  if (groups === undefined) {
    return undefined;
  }
  for (const group of groups) {
    if (triangleIndex >= group.start && triangleIndex < group.start + group.count) {
      return group.faceId;
    }
  }
  return undefined;
}

function closestEdge(
  solid: WorldSolidMesh,
  point: Vector3,
): { edgeId: number; distance: number } | null {
  const pos = solid.mesh.edgePositionsMm;
  const groups = solid.mesh.edgeGroups;
  if (pos === undefined || groups === undefined) {
    return null;
  }
  let best: { edgeId: number; distance: number } | null = null;
  for (const group of groups) {
    for (let i = 0; i < group.count; i += 2) {
      const i0 = (group.start + i) * 3;
      const ax = pos[i0] ?? 0;
      const ay = pos[i0 + 1] ?? 0;
      const az = pos[i0 + 2] ?? 0;
      const bx = pos[i0 + 3] ?? 0;
      const by = pos[i0 + 4] ?? 0;
      const bz = pos[i0 + 5] ?? 0;
      const mid = new Vector3((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
      const distance = mid.distanceTo(point);
      if (best === null || distance < best.distance) {
        best = { edgeId: group.edgeId, distance };
      }
    }
  }
  return best;
}

function projectToPixel(
  camera: Camera,
  viewport: { width: number; height: number },
  x: number,
  y: number,
  z: number,
): { x: number; y: number } | null {
  const v = new Vector3(x, y, z).project(camera);
  if (Math.abs(v.z) > 1.2) {
    return null;
  }
  return { x: ((v.x + 1) / 2) * viewport.width, y: ((-v.y + 1) / 2) * viewport.height };
}

function pointInBox(
  px: number,
  py: number,
  box: { x1: number; y1: number; x2: number; y2: number },
): boolean {
  const minX = Math.min(box.x1, box.x2);
  const maxX = Math.max(box.x1, box.x2);
  const minY = Math.min(box.y1, box.y2);
  const maxY = Math.max(box.y1, box.y2);
  return px >= minX && px <= maxX && py >= minY && py <= maxY;
}

/** Ray-picks a body, face, or edge under a canvas pointer, honoring the active filters. */
export function pickWorldSolid(args: {
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly pointerPx: { readonly x: number; readonly y: number };
  readonly solids: readonly WorldSolidMesh[];
  readonly filters: WorldPickFilters;
}): WorldPickHit | null {
  if (args.solids.length === 0) {
    return null;
  }
  const camera = cameraFor(args.camera, args.viewport);
  const raycaster = new Raycaster();
  raycaster.setFromCamera(ndcFromPx(args.pointerPx.x, args.pointerPx.y, args.viewport), camera);
  let best: WorldPickHit | null = null;
  for (const solid of args.solids) {
    const positions = solid.mesh.positionsMm;
    const indices = solid.mesh.indices;
    const a = new Vector3();
    const b = new Vector3();
    const c = new Vector3();
    for (let t = 0; t + 2 < indices.length; t += 3) {
      const ia = indices[t];
      const ib = indices[t + 1];
      const ic = indices[t + 2];
      if (ia === undefined || ib === undefined || ic === undefined) {
        continue;
      }
      a.set(positions[ia * 3] ?? 0, positions[ia * 3 + 1] ?? 0, positions[ia * 3 + 2] ?? 0);
      b.set(positions[ib * 3] ?? 0, positions[ib * 3 + 1] ?? 0, positions[ib * 3 + 2] ?? 0);
      c.set(positions[ic * 3] ?? 0, positions[ic * 3 + 1] ?? 0, positions[ic * 3 + 2] ?? 0);
      const hit = raycaster.ray.intersectTriangle(a, b, c, false, new Vector3());
      if (hit === null) {
        continue;
      }
      const distance = hit.distanceTo(raycaster.ray.origin);
      if (best !== null && distance >= best.distance) {
        continue;
      }
      const triangleIndex = Math.floor(t / 3);
      if (args.filters.edge) {
        const edge = closestEdge(solid, hit);
        if (edge !== null && edge.distance < 2.5) {
          best = { kind: 'edge', handleId: solid.handleId, edgeId: edge.edgeId, distance };
          continue;
        }
      }
      if (args.filters.face) {
        best = {
          kind: 'face',
          handleId: solid.handleId,
          faceId: faceIdForTriangle(solid, triangleIndex),
          distance,
        };
        continue;
      }
      if (args.filters.body) {
        best = { kind: 'body', handleId: solid.handleId, distance };
      }
    }
  }
  return best;
}

function solidInBox(
  camera: Camera,
  viewport: { width: number; height: number },
  solid: WorldSolidMesh,
  box: { x1: number; y1: number; x2: number; y2: number },
  crossing: boolean,
): boolean {
  const pos = solid.mesh.positionsMm;
  let any = false;
  let all = true;
  const step = 9;
  for (let i = 0; i + 2 < pos.length; i += step) {
    const projected = projectToPixel(
      camera,
      viewport,
      pos[i] ?? 0,
      pos[i + 1] ?? 0,
      pos[i + 2] ?? 0,
    );
    if (projected === null) {
      all = false;
      continue;
    }
    const inside = pointInBox(projected.x, projected.y, box);
    any = any || inside;
    all = all && inside;
    if (crossing && any) {
      return true;
    }
  }
  return crossing ? any : all;
}

/** Box-selects solids: left-to-right is fully inside, right-to-left is crossing. */
export function boxSelectWorldSolids(args: {
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly box: {
    readonly x1: number;
    readonly y1: number;
    readonly x2: number;
    readonly y2: number;
  };
  readonly solids: readonly WorldSolidMesh[];
  readonly filters: WorldPickFilters;
}): ModelSelectionRef[] {
  if (!args.filters.body && !args.filters.face && !args.filters.edge) {
    return [];
  }
  const camera = cameraFor(args.camera, args.viewport);
  const crossing = args.box.x2 < args.box.x1;
  const hits: ModelSelectionRef[] = [];
  for (const solid of args.solids) {
    if (!solidInBox(camera, args.viewport, solid, args.box, crossing)) {
      continue;
    }
    if (args.filters.body) {
      hits.push({ kind: 'body', handleId: solid.handleId });
    }
  }
  return hits;
}
