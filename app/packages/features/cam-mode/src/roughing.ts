import type { CamStockBox, CamTool, CamToolpathSegment, Vec3Mm } from '@3da/core';
import { buildBvhDropCutter, queryBvhDropCutterZ } from './bvhDropCutter';
import type { IndexedMeshData } from './camDefaults';
import { buildDropTriangles, summarizeCamSegments, type CamToolpathResult } from './dropCutter';

export type RoughingToolpathInput = {
  readonly meshes: readonly IndexedMeshData[];
  readonly stock: CamStockBox;
  readonly tool: CamTool;
  readonly stepoverMm: number;
  readonly stepdownMm: number;
  readonly stockToLeaveMm: number;
  readonly climb: boolean;
  readonly rampLeadIn: boolean;
  readonly safeZMm: number;
};

type ProgressHooks = {
  readonly isCancelled?: () => boolean;
  readonly onProgress?: (done: number, total: number) => void;
};

function appendCutRun(
  segments: CamToolpathSegment[],
  pts: readonly Vec3Mm[],
  safeZ: number,
  stockMaxZ: number,
  rampLeadIn: boolean,
  cursor: { pos: Vec3Mm | null },
): void {
  const first = pts[0];
  if (!first) return;
  const topStart: Vec3Mm = { x: first.x, y: first.y, z: safeZ };
  if (cursor.pos) {
    if (cursor.pos.z < safeZ) {
      segments.push({ start: cursor.pos, end: { ...cursor.pos, z: safeZ }, kind: 'rapid' });
    }
    segments.push({ start: { ...cursor.pos, z: safeZ }, end: topStart, kind: 'rapid' });
  } else {
    segments.push({ start: { x: 0, y: 0, z: safeZ }, end: topStart, kind: 'rapid' });
  }
  if (rampLeadIn && pts.length >= 2) {
    const second = pts[1] as Vec3Mm;
    const rampTop: Vec3Mm = {
      x: first.x,
      y: first.y,
      z: Math.min(safeZ, Math.max(stockMaxZ + 0.5, first.z + 2)),
    };
    segments.push({ start: topStart, end: rampTop, kind: 'rapid' });
    segments.push({ start: rampTop, end: second, kind: 'plunge' });
    for (let i = 2; i < pts.length; i += 1) {
      segments.push({ start: pts[i - 1] as Vec3Mm, end: pts[i] as Vec3Mm, kind: 'feed' });
    }
  } else {
    segments.push({ start: topStart, end: first, kind: 'plunge' });
    for (let i = 1; i < pts.length; i += 1) {
      segments.push({ start: pts[i - 1] as Vec3Mm, end: pts[i] as Vec3Mm, kind: 'feed' });
    }
  }
  cursor.pos = pts[pts.length - 1] ?? first;
}

/** Generates 3D Z-level step-down Pocket Roughing passes skipping air above part envelope. */
export function generatePocketRoughing(
  input: RoughingToolpathInput,
  hooks?: ProgressHooks,
): CamToolpathResult {
  const bvh = buildBvhDropCutter(buildDropTriangles(input.meshes));
  const { min, max } = input.stock;
  const r = input.tool.diameterMm / 2;
  const stepX = Math.max(0.5, Math.min(2.5, input.stepoverMm));
  const stepY = Math.max(0.4, input.stepoverMm);
  const stepZ = Math.max(0.3, input.stepdownMm);
  const safeZ = max.z + input.safeZMm;
  const leave = Math.max(0.05, input.stockToLeaveMm);
  const zMin = min.z + leave;
  const levels = Math.max(1, Math.ceil((max.z - zMin) / stepZ));
  const cols = Math.max(1, Math.floor((max.x - min.x - 2 * r) / stepX));
  const rows = Math.max(1, Math.floor((max.y - min.y - 2 * r) / stepY));
  const targetZ = Array.from({ length: rows + 1 }, (_, ri) => {
    const y = min.y + r + ri * stepY;
    return Array.from({ length: cols + 1 }, (__, ci) =>
      queryBvhDropCutterZ(bvh, min.x + r + ci * stepX, y, input.tool, min.z, leave),
    );
  });
  const segments: CamToolpathSegment[] = [];
  const cursor: { pos: Vec3Mm | null } = { pos: null };
  for (let lv = 1; lv <= levels; lv += 1) {
    if (hooks?.isCancelled?.()) break;
    const prevZ = max.z - (lv - 1) * stepZ;
    const sliceZ = Math.max(zMin, max.z - lv * stepZ);
    for (let ri = 0; ri <= rows; ri += 1) {
      const y = min.y + r + ri * stepY;
      const forward = input.climb ? true : ri % 2 === 0;
      const rowData = targetZ[ri] ?? [];
      let run: Vec3Mm[] = [];
      for (let step = 0; step <= cols; step += 1) {
        const ci = forward ? step : cols - step;
        const partZ = rowData[ci] ?? min.z;
        const x = min.x + r + ci * stepX;
        if (prevZ > partZ + 0.02) {
          run.push({ x, y, z: Math.max(sliceZ, partZ) });
        } else if (run.length >= 2) {
          appendCutRun(segments, run, safeZ, max.z, input.rampLeadIn, cursor);
          run = [];
        } else {
          run = [];
        }
      }
      if (run.length >= 2) appendCutRun(segments, run, safeZ, max.z, input.rampLeadIn, cursor);
    }
    hooks?.onProgress?.(lv, levels);
  }
  if (cursor.pos) {
    segments.push({ start: cursor.pos, end: { ...cursor.pos, z: safeZ }, kind: 'rapid' });
  }
  return summarizeCamSegments(segments, input.tool.feedMmMin, levels);
}

/** Generates a 3D stepped perimeter contour pass around stock/part XY bounds. */
export function generateContour3d(
  input: RoughingToolpathInput,
  hooks?: ProgressHooks,
): CamToolpathResult {
  const bvh = buildBvhDropCutter(buildDropTriangles(input.meshes));
  const { min, max } = input.stock;
  const r = input.tool.diameterMm / 2 + input.stockToLeaveMm;
  const safeZ = max.z + input.safeZMm;
  const stepZ = Math.max(0.3, input.stepdownMm);
  const levels = Math.max(1, Math.ceil((max.z - min.z) / stepZ));
  const corners: Array<[number, number]> = [
    [min.x + r * 0.25, min.y + r * 0.25],
    [max.x - r * 0.25, min.y + r * 0.25],
    [max.x - r * 0.25, max.y - r * 0.25],
    [min.x + r * 0.25, max.y - r * 0.25],
    [min.x + r * 0.25, min.y + r * 0.25],
  ];
  const segments: CamToolpathSegment[] = [];
  const cursor: { pos: Vec3Mm | null } = { pos: null };
  for (let lv = 1; lv <= levels; lv += 1) {
    if (hooks?.isCancelled?.()) break;
    const zSlice = Math.max(min.z, max.z - lv * stepZ);
    const loopPts = corners.map(([x, y]) => {
      const partZ = queryBvhDropCutterZ(bvh, x, y, input.tool, min.z, input.stockToLeaveMm);
      return { x, y, z: Math.max(zSlice, partZ) };
    });
    appendCutRun(segments, loopPts, safeZ, max.z, input.rampLeadIn, cursor);
    hooks?.onProgress?.(lv, levels);
  }
  if (cursor.pos) {
    segments.push({ start: cursor.pos, end: { ...cursor.pos, z: safeZ }, kind: 'rapid' });
  }
  return summarizeCamSegments(segments, input.tool.feedMmMin, levels);
}
