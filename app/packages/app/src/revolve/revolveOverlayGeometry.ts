import type { Vec3 } from '@3da/core';
import type { RevolveDraft } from '../../../features/revolve/src/index';
import type { BodyMeshView } from '../model/rebuildController';

export type WorldSegment = { readonly a: Vec3; readonly b: Vec3 };

const MIN_HALF_SPAN_MM = 20;
const MARGIN = 1.25;

function deg(value: number): string {
  return `${value.toFixed(2)}°`;
}

/** Angle pill text from frame `solid-10`, e.g. `360.00° · Full`. */
export function revolveAngleText(draft: RevolveDraft): string {
  if (draft.angleMode === 'full') return `${deg(360)} · Full`;
  if (draft.angleMode === 'one-side') return `${deg(draft.angleDeg)} · One side`;
  return `${deg(draft.angleDeg)} / ${deg(draft.angle2Deg)} · Two sides`;
}

/** Axis label text after the orange `Axis ·` prefix, e.g. `Y axis` or `Line`. */
export function revolveAxisText(draft: RevolveDraft): string | null {
  if (!draft.axis) return null;
  return draft.axis.kind === 'base' ? `${draft.axis.axis.toUpperCase()} axis` : 'Sketch line';
}

function pointOn(axis: 'x' | 'y' | 'z', value: number): Vec3 {
  return { x: 0, y: 0, z: 0, [axis]: value };
}

/** World segment along a base axis that spans the bodies (with margin) for the orange axis line. */
export function revolveAxisSegment(
  draft: RevolveDraft,
  meshes: readonly BodyMeshView[],
): WorldSegment | null {
  if (draft.axis?.kind !== 'base') return null;
  const key = draft.axis.axis;
  let lo = -MIN_HALF_SPAN_MM;
  let hi = MIN_HALF_SPAN_MM;
  for (const view of meshes) {
    const box = view.mesh.boundingBoxMm;
    lo = Math.min(lo, box.min[key] * MARGIN);
    hi = Math.max(hi, box.max[key] * MARGIN);
  }
  return { a: pointOn(key, lo), b: pointOn(key, hi) };
}

/** World point to hang the pills on when there is no base-axis segment (top centre of the bodies). */
export function revolveFallbackAnchor(meshes: readonly BodyMeshView[]): Vec3 {
  if (meshes.length === 0) return { x: 0, y: 0, z: 0 };
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (const view of meshes) {
    const box = view.mesh.boundingBoxMm;
    minX = Math.min(minX, box.min.x);
    maxX = Math.max(maxX, box.max.x);
    minY = Math.min(minY, box.min.y);
    maxY = Math.max(maxY, box.max.y);
    maxZ = Math.max(maxZ, box.max.z);
  }
  return { x: (minX + maxX) / 2, y: (minY + maxY) / 2, z: maxZ };
}
