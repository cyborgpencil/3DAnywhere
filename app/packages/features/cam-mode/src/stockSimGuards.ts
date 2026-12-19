import type { CamTool, CamToolpathSegment } from '@3da/core';
import { queryBvhDropCutterZ, type FlatBvhDropCutter } from './bvhDropCutter';
import type { CamSimWarning } from './stockSim';

/** Returns true for straight upward retract moves that cannot clip adjacent stock cells. */
export function isVerticalUpwardRetract(seg: CamToolpathSegment): boolean {
  return (
    Math.hypot(seg.end.x - seg.start.x, seg.end.y - seg.start.y) < 1e-3 &&
    seg.end.z > seg.start.z + 1e-4
  );
}

/** Confirms a coarse-grid gouge candidate against exact BVH drop-cutter Z when available. */
export function resolveExactGougeEnvZ(
  bvh: FlatBvhDropCutter | null,
  px: number,
  py: number,
  pz: number,
  coarseEnvZ: number,
  tool: CamTool,
  floorZ: number,
): number {
  if (pz >= coarseEnvZ - 0.25 || !bvh) return coarseEnvZ;
  return queryBvhDropCutterZ(bvh, px, py, tool, floorZ, 0);
}

export function pushRapidWarning(
  warnings: CamSimWarning[],
  segIdx: number,
  px: number,
  py: number,
  pz: number,
): void {
  warnings.push({
    kind: 'rapid-collision',
    severity: 'warning',
    segmentIndex: segIdx,
    position: { x: px, y: py, z: pz },
    message: `Rapid move below uncut stock at seg ${String(segIdx)} (${px.toFixed(1)}, ${py.toFixed(1)}, ${pz.toFixed(1)})`,
  });
}
