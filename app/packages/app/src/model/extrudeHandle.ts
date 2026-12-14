import {
  mmToDisplay,
  type DisplayUnit,
  type ProjectDocument,
  type Vec3,
  type Vec3Mm,
} from '@3da/core';
import type { ExtrudeDraft } from '../../../features/extrude/src/index';
import { frameForSketch, getSketchKernelProfiles } from './buildKernelProfiles';

/** World axis of the on-canvas Extrude depth handle (frames `design/panel-behaviour/` pb-01, pb-02). */
export type ExtrudeHandleAxis = {
  /** Centre of the sketch's profiles, on the sketch plane. */
  readonly baseMm: Vec3Mm;
  /** Unit direction the depth grows in (the sketch normal, flipped for the negative direction). */
  readonly dir: Vec3;
};

export const EXTRUDE_HANDLE_STEP_MM = 0.1;
export const EXTRUDE_HANDLE_MIN_MM = 0.1;

/** Handle axis for a draft, or null when the sketch has no closed profile to centre on. */
export function extrudeHandleAxis(
  doc: ProjectDocument,
  draft: Pick<ExtrudeDraft, 'sketchId' | 'direction' | 'profileIds' | 'regionMode'>,
  built?: Parameters<typeof frameForSketch>[2],
): ExtrudeHandleAxis | null {
  const sketch = doc.nodes[draft.sketchId];
  if (sketch?.kind !== 'sketch') return null;
  const allProfiles = getSketchKernelProfiles(doc, draft.sketchId, built);
  const pickedSet =
    draft.regionMode === 'pick' && draft.profileIds && draft.profileIds.length > 0
      ? new Set(draft.profileIds)
      : null;
  const profiles = pickedSet
    ? Object.values(allProfiles).filter((profile) => pickedSet.has(profile.id))
    : Object.values(allProfiles);
  if (profiles.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const profile of profiles) {
    minX = Math.min(minX, profile.boundsMm.minX);
    minY = Math.min(minY, profile.boundsMm.minY);
    maxX = Math.max(maxX, profile.boundsMm.maxX);
    maxY = Math.max(maxY, profile.boundsMm.maxY);
  }
  if (!Number.isFinite(minX + minY + maxX + maxY)) return null;
  const frame = frameForSketch(doc, sketch, built);
  const u = (minX + maxX) / 2;
  const v = (minY + maxY) / 2;
  const baseMm = {
    x: frame.origin.x + frame.xAxis.x * u + frame.yAxis.x * v,
    y: frame.origin.y + frame.xAxis.y * u + frame.yAxis.y * v,
    z: frame.origin.z + frame.xAxis.z * u + frame.yAxis.z * v,
  };
  const sign = draft.direction === 'negative' ? -1 : 1;
  const dir = { x: frame.normal.x * sign, y: frame.normal.y * sign, z: frame.normal.z * sign };
  return { baseMm, dir };
}

/** Distance from the base to the grip: the full depth one side; half of it for symmetric. */
export function handleReachMm(distanceMm: number, direction: ExtrudeDraft['direction']): number {
  return direction === 'symmetric' ? distanceMm / 2 : distanceMm;
}

/** World position of the grip for a depth. */
export function handleTipMm(
  axis: ExtrudeHandleAxis,
  distanceMm: number,
  direction: ExtrudeDraft['direction'],
): Vec3Mm {
  const reach = handleReachMm(distanceMm, direction);
  return {
    x: axis.baseMm.x + axis.dir.x * reach,
    y: axis.baseMm.y + axis.dir.y * reach,
    z: axis.baseMm.z + axis.dir.z * reach,
  };
}

/** Depth for a grip position `reachMm` along the axis: snapped to 0.1 mm, never below 0.1 mm. */
export function depthFromReach(reachMm: number, direction: ExtrudeDraft['direction']): number {
  const depth = direction === 'symmetric' ? reachMm * 2 : reachMm;
  const snapped = Math.round(depth / EXTRUDE_HANDLE_STEP_MM) * EXTRUDE_HANDLE_STEP_MM;
  return Math.max(EXTRUDE_HANDLE_MIN_MM, Number(snapped.toFixed(4)));
}

/** Value chip text while dragging, e.g. `34.00 mm`. */
export function formatHandleValue(distanceMm: number, unit: DisplayUnit): string {
  return `${mmToDisplay(distanceMm, unit).toFixed(2)} ${unit}`;
}
