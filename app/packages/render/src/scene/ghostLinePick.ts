import { Vector3 } from 'three';
import type { CameraState, Vec3 } from '@3da/core';
import { createMatchedThreeCamera, syncThreeCamera } from '../camera/syncThreeCamera';
import { ELEMENT_PICK_TOLERANCE_PX } from './solidElementPick';
import type { WorldLineSeg, WorldPolyline } from './WorldViewCanvas';

export type GhostLineHit = {
  /** Sketch the nearest ghost line belongs to. */
  readonly sketchId: string;
  /** Screen distance from the pointer to that line (px). */
  readonly distancePx: number;
};

type Px = { readonly x: number; readonly y: number };

function distanceToSegment(a: Px, b: Px, p: Px): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 > 0 ? Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2)) : 0;
  return Math.hypot(a.x + t * dx - p.x, a.y + t * dy - p.y);
}

/**
 * Ghost sketches (an other-mode sketch whose eye is on) under the pointer, nearest first, one
 * entry per sketch. A sketch is hit by its lines within `tolerancePx`, not by its interior, so
 * the bodies under a ghost stay pickable. Lines behind the camera are skipped.
 */
export function pickGhostLines(args: {
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly pointerPx: Px;
  readonly lines: readonly WorldLineSeg[];
  readonly polylines: readonly WorldPolyline[];
  readonly tolerancePx?: number | undefined;
}): GhostLineHit[] {
  const { viewport, pointerPx } = args;
  const tolerance = args.tolerancePx ?? ELEMENT_PICK_TOLERANCE_PX;
  const camera = createMatchedThreeCamera(args.camera);
  syncThreeCamera(camera, args.camera, viewport);
  camera.updateMatrixWorld(true);
  const v = new Vector3();
  const project = (p: Vec3): Px | null => {
    v.set(p.x, p.y, p.z).project(camera);
    if (Math.abs(v.z) > 1) return null;
    return { x: ((v.x + 1) / 2) * viewport.width, y: ((-v.y + 1) / 2) * viewport.height };
  };
  const best = new Map<string, number>();
  const offer = (sketchId: string | undefined, a: Vec3, b: Vec3): void => {
    if (sketchId === undefined) return;
    const pa = project(a);
    const pb = project(b);
    if (!pa || !pb) return;
    const d = distanceToSegment(pa, pb, pointerPx);
    if (d <= tolerance && d < (best.get(sketchId) ?? Number.POSITIVE_INFINITY)) {
      best.set(sketchId, d);
    }
  };
  for (const line of args.lines) {
    if (line.ghost) offer(line.sketchId, line.start, line.end);
  }
  for (const poly of args.polylines) {
    if (!poly.ghost) continue;
    const pts = poly.points;
    for (let i = 0; i + 1 < pts.length; i += 1) {
      const a = pts[i];
      const b = pts[i + 1];
      if (a && b) offer(poly.sketchId, a, b);
    }
    const first = pts[0];
    const last = pts[pts.length - 1];
    if (poly.closed && first && last) offer(poly.sketchId, last, first);
  }
  return [...best.entries()]
    .map(([sketchId, distancePx]) => ({ sketchId, distancePx }))
    .sort((a, b) => a.distancePx - b.distancePx);
}
