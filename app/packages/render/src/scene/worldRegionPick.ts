import { Vector3, type Camera } from 'three';
import type { CameraState } from '@3da/core';
import { createMatchedThreeCamera, syncThreeCamera } from '../camera/syncThreeCamera';
import type { WorldPickFilters } from './worldPick';
import type { ModelSelectionRef, WorldSolidMesh } from './worldSolids';

type Pt2 = { readonly x: number; readonly y: number };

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
): Pt2 | null {
  const v = new Vector3(x, y, z).project(camera);
  if (Math.abs(v.z) > 1.2) return null;
  return { x: ((v.x + 1) / 2) * viewport.width, y: ((-v.y + 1) / 2) * viewport.height };
}

function pointInPolygon(pt: Pt2, polygon: readonly Pt2[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const a = polygon[i];
    const b = polygon[j];
    if (!a || !b) continue;
    const hit =
      a.y > pt.y !== b.y > pt.y && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x;
    if (hit) inside = !inside;
  }
  return inside;
}

function solidMatchesScreenPredicate(
  camera: Camera,
  viewport: { width: number; height: number },
  solid: WorldSolidMesh,
  crossing: boolean,
  predicate: (pt: Pt2) => boolean,
): boolean {
  const pos = solid.mesh.positionsMm;
  let any = false;
  let all = true;
  const step = 9;
  for (let i = 0; i + 2 < pos.length; i += step) {
    const pt = projectToPixel(camera, viewport, pos[i] ?? 0, pos[i + 1] ?? 0, pos[i + 2] ?? 0);
    if (!pt) {
      all = false;
      continue;
    }
    const inside = predicate(pt);
    any = any || inside;
    all = all && inside;
    if (crossing && any) return true;
  }
  return crossing ? any : all;
}

function collectMatchingSolids(args: {
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly solids: readonly WorldSolidMesh[];
  readonly filters: WorldPickFilters;
  readonly crossing: boolean;
  readonly predicate: (pt: Pt2) => boolean;
}): ModelSelectionRef[] {
  if (!args.filters.body && !args.filters.face && !args.filters.edge) return [];
  const camera = cameraFor(args.camera, args.viewport);
  const hits: ModelSelectionRef[] = [];
  for (const solid of args.solids) {
    if (!solidMatchesScreenPredicate(camera, args.viewport, solid, args.crossing, args.predicate)) {
      continue;
    }
    if (args.filters.body) {
      hits.push({ kind: 'body', handleId: solid.handleId });
    }
  }
  return hits;
}

/** Circle-selects solids whose projected mesh vertices fall inside the screen circle. */
export function circleSelectWorldSolids(args: {
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly circle: {
    readonly centerX: number;
    readonly centerY: number;
    readonly radiusPx: number;
  };
  readonly solids: readonly WorldSolidMesh[];
  readonly filters: WorldPickFilters;
  readonly crossing?: boolean | undefined;
}): ModelSelectionRef[] {
  const rSq = Math.max(0, args.circle.radiusPx) ** 2;
  return collectMatchingSolids({
    ...args,
    crossing: args.crossing ?? true,
    predicate: (pt) => (pt.x - args.circle.centerX) ** 2 + (pt.y - args.circle.centerY) ** 2 <= rSq,
  });
}

/** Lasso-selects solids inside a closed screen polygon. */
export function lassoSelectWorldSolids(args: {
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly polygon: readonly Pt2[];
  readonly solids: readonly WorldSolidMesh[];
  readonly filters: WorldPickFilters;
  readonly crossing?: boolean | undefined;
}): ModelSelectionRef[] {
  if (args.polygon.length < 3) return [];
  return collectMatchingSolids({
    ...args,
    crossing: args.crossing ?? true,
    predicate: (pt) => pointInPolygon(pt, args.polygon),
  });
}

/** Paint-selects solids swept by a paint brush stroke. */
export function paintSelectWorldSolids(args: {
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly strokePoints: readonly Pt2[];
  readonly radiusPx: number;
  readonly solids: readonly WorldSolidMesh[];
  readonly filters: WorldPickFilters;
}): ModelSelectionRef[] {
  if (args.strokePoints.length === 0) return [];
  const rSq = Math.max(2, args.radiusPx) ** 2;
  return collectMatchingSolids({
    ...args,
    crossing: true,
    predicate: (pt) => args.strokePoints.some((c) => (pt.x - c.x) ** 2 + (pt.y - c.y) ** 2 <= rSq),
  });
}
