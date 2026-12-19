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

export const CAM_SIM_MAX_CELLS = 16_000_000;

export type SimGridDims = {
  readonly nx: number;
  readonly ny: number;
  readonly dx: number;
  readonly dy: number;
  readonly totalCells: number;
  readonly downsampled: boolean;
  readonly cellSizeMm: number;
};

/** Computes Z-map grid dimensions capped at `CAM_SIM_MAX_CELLS` (16M cells). */
export function computeSimGridDims(
  stock: {
    readonly min: { readonly x: number; readonly y: number };
    readonly max: { readonly x: number; readonly y: number };
  },
  requestedGridSize?: number,
  requestedCellSizeMm?: number,
): SimGridDims {
  const spanX = Math.max(1, stock.max.x - stock.min.x);
  const spanY = Math.max(1, stock.max.y - stock.min.y);
  let nx = Math.max(16, requestedGridSize ?? 48);
  let ny = nx;
  if (requestedCellSizeMm && requestedCellSizeMm > 0) {
    nx = Math.max(16, Math.ceil(spanX / requestedCellSizeMm) + 1);
    ny = Math.max(16, Math.ceil(spanY / requestedCellSizeMm) + 1);
  }
  let downsampled = false;
  if (nx * ny > CAM_SIM_MAX_CELLS) {
    const scale = Math.sqrt(CAM_SIM_MAX_CELLS / (nx * ny));
    nx = Math.max(16, Math.floor(nx * scale));
    ny = Math.max(16, Math.floor(ny * scale));
    downsampled = true;
  }
  const dx = Math.max(0.05, spanX / (nx - 1));
  const dy = Math.max(0.05, spanY / (ny - 1));
  return { nx, ny, dx, dy, totalCells: nx * ny, downsampled, cellSizeMm: Math.max(dx, dy) };
}
