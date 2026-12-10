import { Vector3, type Camera } from 'three';
import { createMatchedThreeCamera, syncThreeCamera } from '../camera/syncThreeCamera';
import type { CameraState } from '@3da/core';
import { pickSolidElement, pickSolidStack } from './solidElementPick';
import type { WorldSolidMesh, ModelSelectionRef } from './worldSolids';

export type WorldPickFilters = {
  readonly body: boolean;
  readonly face: boolean;
  readonly edge: boolean;
  readonly vertex?: boolean | undefined;
  /** X-ray: vertices and edges on the far side can be picked too. */
  readonly xray?: boolean | undefined;
  readonly tolerancePx?: number | undefined;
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

/**
 * Ray-picks a body, face, edge or vertex under a canvas pointer, honoring the active filters.
 * Uses the per-body BVH (`solidElementPick.ts`); an edge wins when it is within
 * `ELEMENT_PICK_TOLERANCE_PX` of the pointer on screen and not hidden.
 */
export function pickWorldSolid(args: {
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly pointerPx: { readonly x: number; readonly y: number };
  readonly solids: readonly WorldSolidMesh[];
  readonly filters: WorldPickFilters;
}): WorldPickHit | null {
  const hit = pickSolidElement({
    ...args,
    tolerancePx: args.filters.tolerancePx,
    xray: args.filters.xray === true,
  });
  if (!hit) return null;
  if (hit.kind === 'vertex') {
    return {
      kind: 'vertex',
      handleId: hit.handleId,
      vertexId: hit.vertexId,
      pointMm: hit.pointMm,
      distance: hit.distance,
    };
  }
  if (hit.kind === 'edge') {
    return { kind: 'edge', handleId: hit.handleId, edgeId: hit.edgeId, distance: hit.distance };
  }
  if (hit.kind === 'face') {
    return { kind: 'face', handleId: hit.handleId, faceId: hit.faceId, distance: hit.distance };
  }
  return { kind: 'body', handleId: hit.handleId, distance: hit.distance };
}

/** Every element under the pointer, front to back (Select other); includes ghost bodies. */
export function pickWorldSolidStack(args: {
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly pointerPx: { readonly x: number; readonly y: number };
  readonly solids: readonly WorldSolidMesh[];
  readonly xray?: boolean | undefined;
}): WorldPickHit[] {
  return pickSolidStack(args).map((hit) => {
    if (hit.kind === 'vertex') {
      return {
        kind: 'vertex',
        handleId: hit.handleId,
        vertexId: hit.vertexId,
        pointMm: hit.pointMm,
        distance: hit.distance,
      };
    }
    if (hit.kind === 'edge') {
      return { kind: 'edge', handleId: hit.handleId, edgeId: hit.edgeId, distance: hit.distance };
    }
    if (hit.kind === 'face') {
      return { kind: 'face', handleId: hit.handleId, faceId: hit.faceId, distance: hit.distance };
    }
    return { kind: 'body', handleId: hit.handleId, distance: hit.distance };
  });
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
