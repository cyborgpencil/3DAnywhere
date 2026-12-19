import type { CncToolSpec } from '@3da/core';
import type { GcodeMove, GcodePoint3Mm, GcodeToolNumber } from './gcodeReader';
import type { CncStockBounds } from './types';

export type CncToolSpecMap = ReadonlyMap<number, CncToolSpec>;

/** Indexes optional CNC tool specs by tool number for heightfield carving. */
export function toToolSpecMap(specs?: readonly CncToolSpec[]): CncToolSpecMap | undefined {
  if (!specs || specs.length === 0) return undefined;
  return new Map(specs.map((s) => [s.number, s] as const));
}

export const CNC_SIM_COLLISION_EPS_MM = 0.001;
export const CNC_SIM_MAX_CELLS = 300_000;
export const CNC_SIM_MIN_CELL_MM = 0.25;

const T1_RADIUS_MM = 1.5875;
const T2_RADIUS_MM = 3;
const T3_MAX_RADIUS_MM = 3.175;
const TAN_30_DEG = Math.tan(Math.PI / 6);

export type SimHeightfield = {
  readonly stock: CncStockBounds;
  readonly cellSizeMm: number;
  readonly cols: number;
  readonly rows: number;
  readonly cells: Float32Array;
  readonly toolMap?: CncToolSpecMap | undefined;
};

/** Computes simulation grid cell size in mm: max(0.25, sqrt(stockArea / 300000)). */
export function computeSimCellSizeMm(widthMm: number, heightMm: number): number {
  const area = Math.max(1, widthMm * heightMm);
  return Math.max(CNC_SIM_MIN_CELL_MM, Math.sqrt(area / CNC_SIM_MAX_CELLS));
}

function isVStyleSpec(spec: CncToolSpec): boolean {
  return (
    spec.kind === 'v-bit' ||
    spec.kind === 'vbit' ||
    spec.kind === 'engrave' ||
    spec.kind === 'chamfer'
  );
}

/** Returns nominal outer radius in mm for a tool number (using `toolMap` if provided). */
export function toolRadiusMm(tool: GcodeToolNumber, toolMap?: CncToolSpecMap): number {
  const spec = toolMap?.get(tool);
  if (spec) {
    if (isVStyleSpec(spec)) return Math.max(T3_MAX_RADIUS_MM, spec.diameterMm * 0.5);
    return Math.max(0.1, spec.diameterMm * 0.5);
  }
  if (tool === 1) return T1_RADIUS_MM;
  if (tool === 2) return T2_RADIUS_MM;
  return T3_MAX_RADIUS_MM;
}

/** Height above tip at radial distance `d` from the axis. */
export function toolProfileOffsetMm(
  tool: GcodeToolNumber,
  distMm: number,
  toolMap?: CncToolSpecMap,
): number {
  const spec = toolMap?.get(tool);
  if (spec) {
    const r = Math.max(0.05, spec.diameterMm * 0.5);
    if (
      spec.kind === 'flat-end-mill' ||
      spec.kind === 'flat' ||
      spec.kind === 'drill' ||
      spec.kind === 'thread'
    ) {
      return 0;
    }
    if (spec.kind === 'ball') return r - Math.sqrt(Math.max(0, r * r - distMm * distMm));
    if (spec.kind === 'bull') {
      const cr = Math.min(r, Math.max(0, spec.cornerRadiusMm ?? Math.min(r * 0.25, 0.8)));
      const flatR = Math.max(0, r - cr);
      if (distMm <= flatR) return 0;
      const dd = Math.min(cr, distMm - flatR);
      return cr - Math.sqrt(Math.max(0, cr * cr - dd * dd));
    }
    if (spec.kind === 'tapered') {
      const tipR = Math.min(r, Math.max(0, (spec.tipDiameterMm ?? 0.5) * 0.5));
      const tanHalf = Math.max(0.05, Math.tan(((spec.angleDeg ?? 5.4) * Math.PI) / 180));
      if (tipR > 0 && distMm <= tipR)
        return tipR - Math.sqrt(Math.max(0, tipR * tipR - distMm * distMm));
      return tipR + Math.max(0, distMm - tipR) / tanHalf;
    }
    const tipR = Math.max(0, (spec.tipDiameterMm ?? 0) * 0.5);
    const tanHalf = Math.max(0.05, Math.tan(((spec.angleDeg ?? 60) * Math.PI) / 360));
    return Math.max(0, distMm - tipR) / tanHalf;
  }
  if (tool !== 3) return 0;
  return distMm / TAN_30_DEG;
}

/** Allocates a fresh stock heightfield initialized to Z = 0 (stock top). */
export function createSimHeightfield(
  stock: CncStockBounds,
  cellSizeOverrideMm?: number,
  toolMap?: CncToolSpecMap,
): SimHeightfield {
  const cellSizeMm =
    cellSizeOverrideMm !== undefined && cellSizeOverrideMm > 0
      ? cellSizeOverrideMm
      : computeSimCellSizeMm(stock.widthMm, stock.heightMm);
  const cols = Math.max(1, Math.ceil(stock.widthMm / cellSizeMm));
  const rows = Math.max(1, Math.ceil(stock.heightMm / cellSizeMm));
  return {
    stock,
    cellSizeMm,
    cols,
    rows,
    cells: new Float32Array(cols * rows),
    ...(toolMap ? { toolMap } : {}),
  };
}

/** Resets every heightfield cell back to stock top (Z = 0). */
export function resetSimHeightfield(hf: SimHeightfield): void {
  hf.cells.fill(0);
}

function effectiveFootprintRadius(
  tool: GcodeToolNumber,
  tipZ: number,
  epsMm = 0,
  toolMap?: CncToolSpecMap,
): number {
  const spec = toolMap?.get(tool);
  if (spec) {
    if (!isVStyleSpec(spec)) return toolRadiusMm(tool, toolMap);
    const depth = -tipZ - epsMm;
    if (depth <= 0) return -1;
    const tipR = Math.max(0, (spec.tipDiameterMm ?? 0) * 0.5);
    const tanHalf = Math.max(0.05, Math.tan(((spec.angleDeg ?? 60) * Math.PI) / 360));
    return Math.min(toolRadiusMm(tool, toolMap), tipR + depth * tanHalf);
  }
  if (tool !== 3) return toolRadiusMm(tool);
  const depth = -tipZ - epsMm;
  if (depth <= 0) return -1;
  return Math.min(T3_MAX_RADIUS_MM, depth * TAN_30_DEG);
}

function clampGridBounds(
  hf: SimHeightfield,
  x: number,
  y: number,
  radiusMm: number,
): {
  readonly minCol: number;
  readonly maxCol: number;
  readonly minRow: number;
  readonly maxRow: number;
} {
  const { stock, cellSizeMm, cols, rows } = hf;
  const minCol = Math.max(0, Math.floor((x - radiusMm - stock.minX) / cellSizeMm));
  const maxCol = Math.min(cols - 1, Math.floor((x + radiusMm - stock.minX) / cellSizeMm));
  const minRow = Math.max(0, Math.floor((stock.maxY - (y + radiusMm)) / cellSizeMm));
  const maxRow = Math.min(rows - 1, Math.floor((stock.maxY - (y - radiusMm)) / cellSizeMm));
  return { minCol, maxCol, minRow, maxRow };
}

/** Stamps a single tool position onto the heightfield, lowering covered cells via min(). */
export function stampToolPoint(
  hf: SimHeightfield,
  x: number,
  y: number,
  tipZ: number,
  tool: GcodeToolNumber,
): void {
  if (tipZ >= 0) return;
  const radius = effectiveFootprintRadius(tool, tipZ, 0, hf.toolMap);
  if (radius < 0) return;
  const radiusSq = radius * radius;
  const { stock, cellSizeMm, cols, cells } = hf;
  const bounds = clampGridBounds(hf, x, y, radius);
  if (bounds.maxCol < bounds.minCol || bounds.maxRow < bounds.minRow) return;

  for (let row = bounds.minRow; row <= bounds.maxRow; row += 1) {
    const cy = stock.maxY - (row + 0.5) * cellSizeMm;
    if (cy < stock.minY) continue;
    const dy = cy - y;
    const dySq = dy * dy;
    const rowOffset = row * cols;
    for (let col = bounds.minCol; col <= bounds.maxCol; col += 1) {
      const cx = stock.minX + (col + 0.5) * cellSizeMm;
      if (cx > stock.maxX) continue;
      const dx = cx - x;
      const distSq = dx * dx + dySq;
      if (distSq > radiusSq) continue;
      const cutZ = tipZ + toolProfileOffsetMm(tool, Math.sqrt(distSq), hf.toolMap);
      const idx = rowOffset + col;
      if (cutZ < (cells[idx] ?? 0)) {
        cells[idx] = cutZ;
      }
    }
  }
}

/** Stamps a cut move from `from` toward `to` (scaled by `fraction` in [0, 1]) every half cell. */
export function stampCutSegment(
  hf: SimHeightfield,
  from: GcodePoint3Mm,
  to: GcodePoint3Mm,
  tool: GcodeToolNumber,
  fraction = 1,
): void {
  const f = Math.max(0, Math.min(1, fraction));
  const endX = from.x + (to.x - from.x) * f;
  const endY = from.y + (to.y - from.y) * f;
  const endZ = from.z + (to.z - from.z) * f;
  if (from.z >= 0 && endZ >= 0) return;

  const stepMm = hf.cellSizeMm * 0.5;
  const len2d = Math.hypot(endX - from.x, endY - from.y);
  const steps = Math.max(1, Math.ceil(len2d / stepMm));
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    stampToolPoint(
      hf,
      from.x + (endX - from.x) * t,
      from.y + (endY - from.y) * t,
      from.z + (endZ - from.z) * t,
      tool,
    );
  }
}

/** True when any in-stock cell inside the tool footprint stands above `tipZ + profile(d) + 0.001`. */
export function collidesToolPoint(
  hf: SimHeightfield,
  x: number,
  y: number,
  tipZ: number,
  tool: GcodeToolNumber,
): boolean {
  if (tipZ >= -CNC_SIM_COLLISION_EPS_MM) return false;
  const radius = effectiveFootprintRadius(tool, tipZ, CNC_SIM_COLLISION_EPS_MM, hf.toolMap);
  if (radius < 0) return false;
  const radiusSq = radius * radius;
  const { stock, cellSizeMm, cols, cells } = hf;
  const bounds = clampGridBounds(hf, x, y, radius);
  if (bounds.maxCol < bounds.minCol || bounds.maxRow < bounds.minRow) return false;

  for (let row = bounds.minRow; row <= bounds.maxRow; row += 1) {
    const cy = stock.maxY - (row + 0.5) * cellSizeMm;
    if (cy < stock.minY) continue;
    const dy = cy - y;
    const dySq = dy * dy;
    const rowOffset = row * cols;
    for (let col = bounds.minCol; col <= bounds.maxCol; col += 1) {
      const cx = stock.minX + (col + 0.5) * cellSizeMm;
      if (cx > stock.maxX) continue;
      const dx = cx - x;
      const distSq = dx * dx + dySq;
      if (distSq > radiusSq) continue;
      const profile = toolProfileOffsetMm(tool, Math.sqrt(distSq), hf.toolMap);
      const cellZ = cells[rowOffset + col] ?? 0;
      if (cellZ > tipZ + profile + CNC_SIM_COLLISION_EPS_MM) {
        return true;
      }
    }
  }
  return false;
}

/** Samples a rapid move every half a cell (including endpoints) and returns the first colliding point. */
export function findRapidCollision(hf: SimHeightfield, move: GcodeMove): GcodePoint3Mm | null {
  if (move.from.z >= -CNC_SIM_COLLISION_EPS_MM && move.to.z >= -CNC_SIM_COLLISION_EPS_MM) {
    return null;
  }
  const dx = move.to.x - move.from.x;
  const dy = move.to.y - move.from.y;
  const dz = move.to.z - move.from.z;
  const len3d = Math.hypot(dx, dy, dz);
  const stepMm = hf.cellSizeMm * 0.5;
  const steps = Math.max(1, Math.ceil(len3d / stepMm));
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const px = move.from.x + dx * t;
    const py = move.from.y + dy * t;
    const pz = move.from.z + dz * t;
    if (collidesToolPoint(hf, px, py, pz, move.tool)) {
      return { x: px, y: py, z: pz };
    }
  }
  return null;
}

/** Computes removed material volume in mm³ (clamped at stock bottom) and count of cut cells. */
export function measureHeightfield(hf: SimHeightfield): {
  readonly removedVolumeMm3: number;
  readonly paintedCells: number;
} {
  const { stock, cellSizeMm, cols, rows, cells } = hf;
  const bottomZ = -stock.thicknessMm;
  let depthSum = 0;
  let paintedCells = 0;

  for (let row = 0; row < rows; row += 1) {
    const cy = stock.maxY - (row + 0.5) * cellSizeMm;
    if (cy < stock.minY) continue;
    const rowOffset = row * cols;
    for (let col = 0; col < cols; col += 1) {
      const cx = stock.minX + (col + 0.5) * cellSizeMm;
      if (cx > stock.maxX) continue;
      const z = cells[rowOffset + col] ?? 0;
      if (z < -1e-6) {
        paintedCells += 1;
        depthSum += -(z < bottomZ ? bottomZ : z);
      }
    }
  }

  return {
    removedVolumeMm3: depthSum * cellSizeMm * cellSizeMm,
    paintedCells,
  };
}

/** Renders the stock heightfield to RGBA bytes (#c9b79a top -> #4a3c2c bottom, #2a2118 cut through). */
export function renderHeightfieldToRgba(
  hf: SimHeightfield,
  out?: Uint8ClampedArray,
): Uint8ClampedArray {
  const { stock, cellSizeMm, cols, rows, cells } = hf;
  const rgba = out && out.length === cols * rows * 4 ? out : new Uint8ClampedArray(cols * rows * 4);
  const thickness = Math.max(1e-6, stock.thicknessMm);
  const bottomZ = -thickness;

  for (let row = 0; row < rows; row += 1) {
    const cy = stock.maxY - (row + 0.5) * cellSizeMm;
    const rowInStock = cy >= stock.minY;
    const rowOffset = row * cols;
    for (let col = 0; col < cols; col += 1) {
      const p = (rowOffset + col) * 4;
      const cx = stock.minX + (col + 0.5) * cellSizeMm;
      if (!rowInStock || cx > stock.maxX) {
        rgba[p] = 0;
        rgba[p + 1] = 0;
        rgba[p + 2] = 0;
        rgba[p + 3] = 0;
        continue;
      }
      const z = cells[rowOffset + col] ?? 0;
      if (z <= bottomZ + 1e-6) {
        rgba[p] = 42;
        rgba[p + 1] = 33;
        rgba[p + 2] = 24;
        rgba[p + 3] = 255;
      } else {
        const t = Math.max(0, Math.min(1, -z / thickness));
        rgba[p] = Math.round(201 + (74 - 201) * t);
        rgba[p + 1] = Math.round(183 + (60 - 183) * t);
        rgba[p + 2] = Math.round(154 + (44 - 154) * t);
        rgba[p + 3] = 255;
      }
    }
  }
  return rgba;
}

/** Binary search helper returning the timeline index covering `timeSec`. */
export function findTimelineMoveIndex(
  timeline: readonly { readonly endTimeSec: number }[],
  timeSec: number,
): number {
  let lo = 0;
  let hi = timeline.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    const item = timeline[mid];
    if (item && timeSec >= item.endTimeSec) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Formats total cut duration such as `5 min 58 s` or `42 s`. */
export function formatCutTimeLabel(totalSec: number): string {
  const rounded = Math.max(0, Math.round(totalSec));
  const mins = Math.floor(rounded / 60);
  const secs = rounded % 60;
  return mins === 0 ? `${String(secs)} s` : `${String(mins)} min ${String(secs)} s`;
}

/** Formats a clock timestamp as `MM:SS` (e.g. `01:53`). */
export function formatMmSs(seconds: number): string {
  const rounded = Math.max(0, Math.round(seconds));
  const mins = Math.floor(rounded / 60);
  const secs = rounded % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
