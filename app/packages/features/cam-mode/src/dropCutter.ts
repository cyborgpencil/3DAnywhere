import type { CamStockBox, CamTool, CamToolpathSegment, Vec3Mm } from '@3da/core';
import type { IndexedMeshData } from './camDefaults';
import { buildBvhDropCutter, queryBvhDropCutterZ } from './bvhDropCutter';
import type { CamToolpathIR } from './toolpathIr';

export type DropTriangle = {
  readonly ax: number;
  readonly ay: number;
  readonly az: number;
  readonly bx: number;
  readonly by: number;
  readonly bz: number;
  readonly cx: number;
  readonly cy: number;
  readonly cz: number;
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  readonly maxZ: number;
};

export type FinishingToolpathInput = {
  readonly kind:
    | 'parallel-finishing'
    | 'waterline-finishing'
    | 'scallop-finishing'
    | 'pencil-finishing'
    | 'steep-shallow-finishing'
    | 'flowline-finishing';
  readonly meshes: readonly IndexedMeshData[];
  readonly stock: CamStockBox;
  readonly tool: CamTool;
  readonly stepoverMm: number;
  readonly stepdownMm: number;
  readonly stockToLeaveMm: number;
  readonly angleDeg: number;
  readonly safeZMm: number;
  readonly steepShallowDeg?: number | undefined;
  readonly scallopCuspMm?: number | undefined;
  readonly flowlineGuideA?: readonly Vec3Mm[] | undefined;
  readonly flowlineGuideB?: readonly Vec3Mm[] | undefined;
  readonly flowlineFaceIds?: readonly number[] | undefined;
  readonly flowlineDirection?: 'along' | 'across' | undefined;
  readonly climb?: boolean | undefined;
  readonly meshesWithFaces?:
    | readonly {
        readonly positions: Float32Array;
        readonly indices: Uint32Array;
        readonly faceGroups?:
          | readonly {
              readonly start: number;
              readonly count: number;
              readonly faceId: number;
              readonly role?: string | undefined;
            }[]
          | undefined;
      }[]
    | undefined;
};

export type CamToolpathResult = {
  readonly segments: readonly CamToolpathSegment[];
  readonly cutLengthMm: number;
  readonly rapidLengthMm: number;
  readonly estMinutes: number;
  readonly passCount: number;
  readonly ir?: CamToolpathIR | undefined;
};

/** Extracts indexed triangle records with precomputed XY AABBs for fast drop-cutter queries. */
export function buildDropTriangles(meshes: readonly IndexedMeshData[]): DropTriangle[] {
  const out: DropTriangle[] = [];
  for (const mesh of meshes) {
    const p = mesh.positions;
    const idx = mesh.indices;
    for (let i = 0; i + 2 < idx.length; i += 3) {
      const ia = (idx[i] ?? 0) * 3;
      const ib = (idx[i + 1] ?? 0) * 3;
      const ic = (idx[i + 2] ?? 0) * 3;
      const ax = p[ia] ?? 0;
      const ay = p[ia + 1] ?? 0;
      const az = p[ia + 2] ?? 0;
      const bx = p[ib] ?? 0;
      const by = p[ib + 1] ?? 0;
      const bz = p[ib + 2] ?? 0;
      const cx = p[ic] ?? 0;
      const cy = p[ic + 1] ?? 0;
      const cz = p[ic + 2] ?? 0;
      out.push({
        ax,
        ay,
        az,
        bx,
        by,
        bz,
        cx,
        cy,
        cz,
        minX: Math.min(ax, bx, cx),
        maxX: Math.max(ax, bx, cx),
        minY: Math.min(ay, by, cy),
        maxY: Math.max(ay, by, cy),
        maxZ: Math.max(az, bz, cz),
      });
    }
  }
  return out;
}

function closestPointOnTri2D(
  px: number,
  py: number,
  t: DropTriangle,
): { readonly x: number; readonly y: number; readonly z: number; readonly distSq: number } {
  const abx = t.bx - t.ax;
  const aby = t.by - t.ay;
  const acx = t.cx - t.ax;
  const acy = t.cy - t.ay;
  const apx = px - t.ax;
  const apy = py - t.ay;
  const d1 = abx * apx + aby * apy;
  const d2 = acx * apx + acy * apy;
  if (d1 <= 0 && d2 <= 0) {
    return { x: t.ax, y: t.ay, z: t.az, distSq: apx * apx + apy * apy };
  }
  const bpx = px - t.bx;
  const bpy = py - t.by;
  const d3 = abx * bpx + aby * bpy;
  const d4 = acx * bpx + acy * bpy;
  if (d3 >= 0 && d4 <= d3) {
    return { x: t.bx, y: t.by, z: t.bz, distSq: bpx * bpx + bpy * bpy };
  }
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    const x = t.ax + v * abx;
    const y = t.ay + v * aby;
    return { x, y, z: t.az + v * (t.bz - t.az), distSq: (px - x) ** 2 + (py - y) ** 2 };
  }
  const cpx = px - t.cx;
  const cpy = py - t.cy;
  const d5 = abx * cpx + aby * cpy;
  const d6 = acx * cpx + acy * cpy;
  if (d6 >= 0 && d5 <= d6) {
    return { x: t.cx, y: t.cy, z: t.cz, distSq: cpx * cpx + cpy * cpy };
  }
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    const x = t.ax + w * acx;
    const y = t.ay + w * acy;
    return { x, y, z: t.az + w * (t.cz - t.az), distSq: (px - x) ** 2 + (py - y) ** 2 };
  }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    const x = t.bx + w * (t.cx - t.bx);
    const y = t.by + w * (t.cy - t.by);
    return { x, y, z: t.bz + w * (t.cz - t.bz), distSq: (px - x) ** 2 + (py - y) ** 2 };
  }
  const denom = 1 / (va + vb + vc);
  const v = vb * denom;
  const w = vc * denom;
  const z = t.az + v * (t.bz - t.az) + w * (t.cz - t.az);
  return { x: px, y: py, z, distSq: 0 };
}

function highestFlatTriZInDisk(px: number, py: number, r: number, t: DropTriangle): number | null {
  const c = closestPointOnTri2D(px, py, t);
  if (c.distSq > r * r) return null;
  const nx = (t.by - t.ay) * (t.cz - t.az) - (t.bz - t.az) * (t.cy - t.ay);
  const ny = (t.bz - t.az) * (t.cx - t.ax) - (t.bx - t.ax) * (t.cz - t.az);
  const nz = (t.bx - t.ax) * (t.cy - t.ay) - (t.by - t.ay) * (t.cx - t.ax);
  if (Math.abs(nz) < 1e-6) return c.z;
  const lenXY = Math.hypot(nx, ny);
  if (lenXY < 1e-6) return c.z;
  // Plane z = (d - nx*x - ny*y)/nz => steepest ascent direction of Z is (-nx/nz, -ny/nz).
  const gx = -nx / nz;
  const gy = -ny / nz;
  const gLen = Math.hypot(gx, gy) || 1;
  const sx = px + (r * gx) / gLen;
  const sy = py + (r * gy) / gLen;
  const edge = closestPointOnTri2D(sx, sy, t);
  if (edge.distSq < 1e-6) return edge.z;
  // Otherwise intersect the disk with the triangle edges / vertices as well.
  let best = c.z;
  if ((t.ax - px) ** 2 + (t.ay - py) ** 2 <= r * r && t.az > best) best = t.az;
  if ((t.bx - px) ** 2 + (t.by - py) ** 2 <= r * r && t.bz > best) best = t.bz;
  if ((t.cx - px) ** 2 + (t.cy - py) ** 2 <= r * r && t.cz > best) best = t.cz;
  // Also sampleclosest points along 8 radial disk directions clamped into the triangle.
  for (let k = 0; k < 8; k += 1) {
    const a = (k * Math.PI) / 4;
    const sample = closestPointOnTri2D(px + r * Math.cos(a), py + r * Math.sin(a), t);
    if ((sample.x - px) ** 2 + (sample.y - py) ** 2 <= r * r + 1e-4 && sample.z > best) {
      best = sample.z;
    }
  }
  return best;
}

/** Computes highest collision-free cutter tip Z at XY for flat, ball, or V-bit cutters. */
export function dropCutterZAt(
  x: number,
  y: number,
  tool: CamTool,
  triangles: readonly DropTriangle[],
  floorZ: number,
  stockToLeaveMm: number,
): number {
  const r = Math.max(0.05, tool.diameterMm / 2 + stockToLeaveMm);
  const halfAngleRad = ((tool.tipAngleDeg ?? 60) * Math.PI) / 360;
  const tanHalf = Math.max(0.1, Math.tan(halfAngleRad));
  let bestZ = floorZ;
  for (const t of triangles) {
    if (t.maxZ <= bestZ) continue;
    if (x + r < t.minX || x - r > t.maxX || y + r < t.minY || y - r > t.maxY) continue;
    if (tool.kind === 'flat') {
      const z = highestFlatTriZInDisk(x, y, r, t);
      if (z !== null && z > bestZ) bestZ = z;
      continue;
    }
    const c = closestPointOnTri2D(x, y, t);
    if (c.distSq > r * r) continue;
    if (tool.kind === 'ball') {
      const z = c.z + Math.sqrt(Math.max(0, r * r - c.distSq)) - r;
      if (z > bestZ) bestZ = z;
    } else {
      const z = c.z - Math.sqrt(c.distSq) / tanHalf;
      if (z > bestZ) bestZ = z;
    }
  }
  return bestZ + stockToLeaveMm;
}

export function summarizeCamSegments(
  segments: readonly CamToolpathSegment[],
  feedMmMin: number,
  passCount: number,
): CamToolpathResult {
  let cutLengthMm = 0;
  let rapidLengthMm = 0;
  for (const s of segments) {
    const d = Math.hypot(s.end.x - s.start.x, s.end.y - s.start.y, s.end.z - s.start.z);
    if (s.kind === 'rapid') rapidLengthMm += d;
    else cutLengthMm += d;
  }
  const estMinutes = cutLengthMm / Math.max(10, feedMmMin) + rapidLengthMm / 2500;
  return { segments, cutLengthMm, rapidLengthMm, estMinutes, passCount };
}

export function pushPolylineWithRapid(
  segments: CamToolpathSegment[],
  points: readonly Vec3Mm[],
  safeZ: number,
  cursor: { pos: Vec3Mm | null },
): void {
  const first = points[0];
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
  segments.push({ start: topStart, end: first, kind: 'plunge' });
  for (let i = 1; i < points.length; i += 1) {
    const prev = points[i - 1] as Vec3Mm;
    const next = points[i] as Vec3Mm;
    segments.push({ start: prev, end: next, kind: 'feed' });
  }
  cursor.pos = points[points.length - 1] ?? first;
}

/** Generates 3D raster Parallel Finishing drop-cutter passes over the part triangles. */
export function generateParallelFinishing(
  input: FinishingToolpathInput,
  hooks?: {
    readonly isCancelled?: () => boolean;
    readonly onProgress?: (d: number, t: number) => void;
  },
): CamToolpathResult {
  const bvh = buildBvhDropCutter(buildDropTriangles(input.meshes));
  const { min, max } = input.stock;
  const cx = (min.x + max.x) / 2;
  const cy = (min.y + max.y) / 2;
  const rad = (input.angleDeg * Math.PI) / 180;
  const ux = Math.cos(rad);
  const uy = Math.sin(rad);
  const vx = -uy;
  const vy = ux;
  const halfSpan = Math.hypot(max.x - min.x, max.y - min.y) / 2;
  const step = Math.max(0.25, input.stepoverMm);
  const alongStep = Math.max(0.35, Math.min(1.25, step));
  const safeZ = max.z + input.safeZMm;
  const rows = Math.max(1, Math.ceil((2 * halfSpan) / step));
  const segments: CamToolpathSegment[] = [];
  const cursor: { pos: Vec3Mm | null } = { pos: null };
  for (let row = 0; row <= rows; row += 1) {
    if (hooks?.isCancelled?.()) break;
    const vCoord = -halfSpan + row * step;
    const rowPts: Vec3Mm[] = [];
    const cols = Math.max(1, Math.ceil((2 * halfSpan) / alongStep));
    const rev = row % 2 === 1;
    for (let col = 0; col <= cols; col += 1) {
      const idx = rev ? cols - col : col;
      const uCoord = -halfSpan + idx * alongStep;
      const x = cx + uCoord * ux + vCoord * vx;
      const y = cy + uCoord * uy + vCoord * vy;
      if (x < min.x || x > max.x || y < min.y || y > max.y) continue;
      const z = queryBvhDropCutterZ(bvh, x, y, input.tool, min.z, input.stockToLeaveMm);
      const prev = rowPts[rowPts.length - 1];
      if (prev && Math.abs(z - prev.z) > 0.35 && Math.hypot(x - prev.x, y - prev.y) > 0.25) {
        const mx = (prev.x + x) * 0.5;
        const my = (prev.y + y) * 0.5;
        const mz = queryBvhDropCutterZ(bvh, mx, my, input.tool, min.z, input.stockToLeaveMm);
        const peakZ = Math.max(prev.z, z, mz);
        if (z > prev.z + 0.35) {
          // Climb steep walls cleanly without diagonal chord cuts through the upper shoulder.
          rowPts.push({ x: prev.x, y: prev.y, z: peakZ });
          if (peakZ > z + 0.05) rowPts.push({ x, y, z: peakZ });
        } else if (peakZ > prev.z + 0.05) {
          // Step over any intervening peak before descending into the lower valley.
          rowPts.push({ x: prev.x, y: prev.y, z: peakZ });
          rowPts.push({ x, y, z: peakZ });
        } else {
          // Clear steep upper shoulders horizontally before descending into lower valleys.
          rowPts.push({ x, y, z: prev.z });
        }
      }
      rowPts.push({ x, y, z });
    }
    if (rowPts.length >= 2) pushPolylineWithRapid(segments, rowPts, safeZ, cursor);
    hooks?.onProgress?.(row + 1, rows + 1);
  }
  if (cursor.pos) {
    segments.push({ start: cursor.pos, end: { ...cursor.pos, z: safeZ }, kind: 'rapid' });
  }
  return summarizeCamSegments(segments, input.tool.feedMmMin, rows + 1);
}

function sliceTriangleAtZ(t: DropTriangle, z: number): [Vec3Mm, Vec3Mm] | null {
  const pts: Vec3Mm[] = [];
  const verts: Array<[number, number, number]> = [
    [t.ax, t.ay, t.az],
    [t.bx, t.by, t.bz],
    [t.cx, t.cy, t.cz],
  ];
  for (let i = 0; i < 3; i += 1) {
    const a = verts[i] as [number, number, number];
    const b = verts[(i + 1) % 3] as [number, number, number];
    const da = a[2] - z;
    const db = b[2] - z;
    if ((da >= 0 && db <= 0) || (da <= 0 && db >= 0)) {
      if (Math.abs(da - db) > 1e-6) {
        const u = da / (da - db);
        pts.push({ x: a[0] + u * (b[0] - a[0]), y: a[1] + u * (b[1] - a[1]), z });
      }
    }
  }
  return pts.length >= 2 ? [pts[0] as Vec3Mm, pts[1] as Vec3Mm] : null;
}

/** Generates constant-Z Waterline Finishing contour segments offset by cutter radius. */
export function generateWaterlineFinishing(
  input: FinishingToolpathInput,
  hooks?: {
    readonly isCancelled?: () => boolean;
    readonly onProgress?: (d: number, t: number) => void;
  },
): CamToolpathResult {
  const tris = buildDropTriangles(input.meshes);
  const { min, max } = input.stock;
  const stepZ = Math.max(0.25, input.stepdownMm);
  const safeZ = max.z + input.safeZMm;
  const cx = (min.x + max.x) / 2;
  const cy = (min.y + max.y) / 2;
  const radOffset = input.tool.diameterMm / 2 + input.stockToLeaveMm;
  const totalSlices = Math.max(1, Math.floor((max.z - min.z) / stepZ));
  const segments: CamToolpathSegment[] = [];
  const cursor: { pos: Vec3Mm | null } = { pos: null };
  for (let s = 1; s <= totalSlices; s += 1) {
    if (hooks?.isCancelled?.()) break;
    const z = max.z - s * stepZ;
    for (const tri of tris) {
      const seg = sliceTriangleAtZ(tri, z);
      if (!seg) continue;
      const offsetPts = seg.map((pt) => {
        const dx = pt.x - cx;
        const dy = pt.y - cy;
        const d = Math.hypot(dx, dy) || 1;
        return { x: pt.x + (dx / d) * radOffset, y: pt.y + (dy / d) * radOffset, z };
      });
      pushPolylineWithRapid(segments, offsetPts, safeZ, cursor);
    }
    hooks?.onProgress?.(s, totalSlices);
  }
  if (cursor.pos) {
    segments.push({ start: cursor.pos, end: { ...cursor.pos, z: safeZ }, kind: 'rapid' });
  }
  return summarizeCamSegments(segments, input.tool.feedMmMin, totalSlices);
}
