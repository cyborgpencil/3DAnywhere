import { resampleDepthMap, type DepthMapBuffer } from './depthMap';
import { createPolygonMesh } from './polygonMesh';
import type { PolygonMesh } from './types';

export type ReliefBorderStyle = 'none' | 'flat' | 'raised';

export type ReliefMeshOptions = {
  readonly widthMm: number;
  readonly heightMm: number;
  readonly reliefDepthMm: number;
  readonly baseThicknessMm: number;
  readonly gridCols: number;
  readonly gridRows: number;
  readonly smoothPasses: number;
  readonly borderStyle: ReliefBorderStyle;
  readonly borderWidthMm: number;
};

export const DEFAULT_RELIEF_MESH_OPTIONS: ReliefMeshOptions = {
  widthMm: 150,
  heightMm: 100,
  reliefDepthMm: 6,
  baseThicknessMm: 10,
  gridCols: 160,
  gridRows: 108,
  smoothPasses: 1,
  borderStyle: 'flat',
  borderWidthMm: 4,
};

const MAX_RELIEF_TRIS = 480_000;

export function resolveReliefGridDimensions(
  requestedCols: number,
  requestedRows: number,
): { readonly cols: number; readonly rows: number } {
  let cols = Math.max(8, Math.min(480, Math.round(requestedCols)));
  let rows = Math.max(8, Math.min(480, Math.round(requestedRows)));
  const estTris = 2 * (cols - 1) * (rows - 1) + 6 * (cols + rows - 2);
  if (estTris > MAX_RELIEF_TRIS) {
    const scale = Math.sqrt(MAX_RELIEF_TRIS / estTris);
    cols = Math.max(8, Math.floor(cols * scale));
    rows = Math.max(8, Math.floor(rows * scale));
  }
  return { cols, rows };
}

function smoothHeightsInPlace(
  heights: Float32Array,
  cols: number,
  rows: number,
  passes: number,
): void {
  const count = Math.max(0, Math.min(5, Math.round(passes)));
  if (count === 0) return;
  const tmp = new Float32Array(heights.length);
  for (let pass = 0; pass < count; pass += 1) {
    tmp.set(heights);
    for (let r = 1; r < rows - 1; r += 1) {
      const row = r * cols;
      for (let c = 1; c < cols - 1; c += 1) {
        const idx = row + c;
        const avg =
          ((tmp[idx - 1] ?? 0) +
            (tmp[idx + 1] ?? 0) +
            (tmp[idx - cols] ?? 0) +
            (tmp[idx + cols] ?? 0)) *
          0.25;
        heights[idx] = (tmp[idx] ?? 0) * 0.55 + avg * 0.45;
      }
    }
  }
}

function applyBorderToHeights(
  heights: Float32Array,
  cols: number,
  rows: number,
  opts: ReliefMeshOptions,
  baseMm: number,
  reliefMm: number,
): void {
  if (opts.borderStyle === 'none' || opts.borderWidthMm <= 0) return;
  const bx = Math.min(opts.widthMm * 0.35, opts.borderWidthMm);
  const by = Math.min(opts.heightMm * 0.35, opts.borderWidthMm);
  const borderZ = opts.borderStyle === 'raised' ? baseMm + reliefMm : baseMm;
  for (let r = 0; r < rows; r += 1) {
    const distY = Math.min(r, rows - 1 - r) * (opts.heightMm / (rows - 1));
    for (let c = 0; c < cols; c += 1) {
      const distX = Math.min(c, cols - 1 - c) * (opts.widthMm / (cols - 1));
      if (distX <= bx || distY <= by) {
        heights[r * cols + c] = borderZ;
      }
    }
  }
}

function collectCcwPerimeterIndices(cols: number, rows: number): number[] {
  const ring: number[] = [];
  for (let r = 0; r < rows - 1; r += 1) ring.push(r * cols);
  for (let c = 0; c < cols - 1; c += 1) ring.push((rows - 1) * cols + c);
  for (let r = rows - 1; r > 0; r -= 1) ring.push(r * cols + (cols - 1));
  for (let c = cols - 1; c > 0; c -= 1) ring.push(c);
  return ring;
}

function buildReliefPositions(
  cols: number,
  rows: number,
  widthMm: number,
  heightMm: number,
  baseMm: number,
  topHeights: Float32Array,
  perimeter: readonly number[],
): Float32Array {
  const topVertCount = cols * rows;
  const pLen = perimeter.length;
  const positionsMm = new Float32Array((topVertCount + pLen + 1) * 3);
  for (let r = 0; r < rows; r += 1) {
    const y = (0.5 - r / (rows - 1)) * heightMm;
    for (let c = 0; c < cols; c += 1) {
      const idx = r * cols + c;
      const p = idx * 3;
      positionsMm[p] = (c / (cols - 1) - 0.5) * widthMm;
      positionsMm[p + 1] = y;
      positionsMm[p + 2] = topHeights[idx] ?? baseMm;
    }
  }
  for (let i = 0; i < pLen; i += 1) {
    const topP = (perimeter[i] ?? 0) * 3;
    const dst = (topVertCount + i) * 3;
    positionsMm[dst] = positionsMm[topP] ?? 0;
    positionsMm[dst + 1] = positionsMm[topP + 1] ?? 0;
    positionsMm[dst + 2] = 0;
  }
  return positionsMm;
}

function buildReliefFaces(
  cols: number,
  rows: number,
  perimeter: readonly number[],
): { readonly faceOffsets: Uint32Array; readonly faceIndices: Uint32Array } {
  const pLen = perimeter.length;
  const topVertCount = cols * rows;
  const botCenterIdx = topVertCount + pLen;
  const topFaceCount = (cols - 1) * (rows - 1);
  const faceOffsets = new Uint32Array(topFaceCount + pLen * 2 + 1);
  const faceIndices = new Uint32Array(topFaceCount * 4 + pLen * 4 + pLen * 3);
  let f = 0;
  let k = 0;

  for (let r = 0; r < rows - 1; r += 1) {
    for (let c = 0; c < cols - 1; c += 1) {
      const tl = r * cols + c;
      const bl = (r + 1) * cols + c;
      faceOffsets[f++] = k;
      faceIndices[k++] = tl;
      faceIndices[k++] = bl;
      faceIndices[k++] = bl + 1;
      faceIndices[k++] = tl + 1;
    }
  }
  for (let i = 0; i < pLen; i += 1) {
    const next = (i + 1) % pLen;
    faceOffsets[f++] = k;
    faceIndices[k++] = perimeter[next] ?? 0;
    faceIndices[k++] = perimeter[i] ?? 0;
    faceIndices[k++] = topVertCount + i;
    faceIndices[k++] = topVertCount + next;
  }
  for (let i = 0; i < pLen; i += 1) {
    const next = (i + 1) % pLen;
    faceOffsets[f++] = k;
    faceIndices[k++] = botCenterIdx;
    faceIndices[k++] = topVertCount + next;
    faceIndices[k++] = topVertCount + i;
  }
  faceOffsets[f] = k;
  return { faceOffsets, faceIndices };
}

/**
 * Generates a watertight, consistently wound solid 3D relief `PolygonMesh` from a depth map.
 * Base sits flat at `Z = 0` centered in XY; top relief spans `baseThicknessMm .. baseThicknessMm + reliefDepthMm`.
 */
export function buildReliefPolygonMesh(
  depth: DepthMapBuffer,
  options: ReliefMeshOptions = DEFAULT_RELIEF_MESH_OPTIONS,
): PolygonMesh {
  const widthMm = Math.max(5, Math.min(2000, options.widthMm));
  const heightMm = Math.max(5, Math.min(2000, options.heightMm));
  const reliefMm = Math.max(0.2, Math.min(200, options.reliefDepthMm));
  const baseMm = Math.max(0.5, Math.min(200, options.baseThicknessMm));
  const { cols, rows } = resolveReliefGridDimensions(options.gridCols, options.gridRows);

  const sampled = resampleDepthMap(depth, cols, rows);
  const topHeights = new Float32Array(cols * rows);
  for (let i = 0; i < sampled.length; i += 1) {
    topHeights[i] = baseMm + reliefMm * (sampled[i] ?? 0);
  }
  smoothHeightsInPlace(topHeights, cols, rows, options.smoothPasses);
  applyBorderToHeights(topHeights, cols, rows, { ...options, widthMm, heightMm }, baseMm, reliefMm);

  const perimeter = collectCcwPerimeterIndices(cols, rows);
  const positionsMm = buildReliefPositions(
    cols,
    rows,
    widthMm,
    heightMm,
    baseMm,
    topHeights,
    perimeter,
  );
  const { faceOffsets, faceIndices } = buildReliefFaces(cols, rows, perimeter);
  return createPolygonMesh(positionsMm, faceOffsets, faceIndices);
}
