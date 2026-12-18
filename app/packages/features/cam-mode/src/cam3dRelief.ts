import {
  EndType,
  FillRule,
  JoinType,
  areaD,
  differenceD,
  inflatePathsD,
  unionD,
  type PathD,
  type PathsD,
} from 'clipper2-ts';
import type { CamStockBox, CamTool, CamToolpathSegment, Vec2Mm, Vec3Mm } from '@3da/core';
import { buildBvhDropCutter, queryBvhDropCutterZ } from './bvhDropCutter';
import type { IndexedMeshData } from './camDefaults';
import type { CamEngineHooks } from './computeEngine';
import {
  buildDropTriangles,
  pushPolylineWithRapid,
  summarizeCamSegments,
  type CamToolpathResult,
} from './dropCutter';
import { generatePocketRoughing } from './roughing';

export const CAM_STL_DECIMATE_WARN_DESKTOP = 1_000_000;
export const CAM_STL_DECIMATE_WARN_MOBILE = 250_000;

export type CamMeshIntakeAnalysis = {
  readonly triangleCount: number;
  readonly zeroAreaTris: number;
  readonly nonManifoldEdges: number;
  readonly boundsMm: { readonly min: Vec3Mm; readonly max: Vec3Mm } | null;
  readonly recommendedDecimate: boolean;
  readonly warning: string | null;
};

export type Cam3dReliefInput = {
  readonly kind: '3d-relief' | 'z-level-roughing';
  readonly meshes: readonly IndexedMeshData[];
  readonly stock: CamStockBox;
  readonly tool: CamTool;
  readonly stepoverMm: number;
  readonly stepdownMm: number;
  readonly stockToLeaveMm: number;
  readonly maxDepthMm?: number | undefined;
  readonly angleDeg?: number | undefined;
  readonly safeZMm: number;
  readonly boundaryLoops2d?: readonly (readonly Vec2Mm[])[] | undefined;
};

const CLIPPER_DIGITS = 4;
const MITER_LIMIT = 2;

function edgeKey(ax: number, ay: number, az: number, bx: number, by: number, bz: number): string {
  const ka = `${ax.toFixed(3)},${ay.toFixed(3)},${az.toFixed(3)}`;
  const kb = `${bx.toFixed(3)},${by.toFixed(3)},${bz.toFixed(3)}`;
  return ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
}

/** Analyzes imported meshes for poly-count threshold (250k mobile / 1M desktop), zero-area tris, and non-manifold edges. */
export function analyzeCamMeshIntake(
  meshes: readonly IndexedMeshData[],
  isMobile = false,
): CamMeshIntakeAnalysis {
  let triangleCount = 0;
  let zeroAreaTris = 0;
  const edgeCounts = new Map<string, number>();
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;

  for (const m of meshes) {
    const p = m.positions;
    const idx = m.indices;
    for (let i = 0; i + 2 < idx.length; i += 3) {
      triangleCount += 1;
      const a = (idx[i] as number) * 3;
      const b = (idx[i + 1] as number) * 3;
      const c = (idx[i + 2] as number) * 3;
      const ax = p[a] ?? 0;
      const ay = p[a + 1] ?? 0;
      const az = p[a + 2] ?? 0;
      const bx = p[b] ?? 0;
      const by = p[b + 1] ?? 0;
      const bz = p[b + 2] ?? 0;
      const cx = p[c] ?? 0;
      const cy = p[c + 1] ?? 0;
      const cz = p[c + 2] ?? 0;
      minX = Math.min(minX, ax, bx, cx);
      minY = Math.min(minY, ay, by, cy);
      minZ = Math.min(minZ, az, bz, cz);
      maxX = Math.max(maxX, ax, bx, cx);
      maxY = Math.max(maxY, ay, by, cy);
      maxZ = Math.max(maxZ, az, bz, cz);
      const nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
      const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
      const nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      if (Math.hypot(nx, ny, nz) < 1e-8) zeroAreaTris += 1;
      const e1 = edgeKey(ax, ay, az, bx, by, bz);
      const e2 = edgeKey(bx, by, bz, cx, cy, cz);
      const e3 = edgeKey(cx, cy, cz, ax, ay, az);
      edgeCounts.set(e1, (edgeCounts.get(e1) ?? 0) + 1);
      edgeCounts.set(e2, (edgeCounts.get(e2) ?? 0) + 1);
      edgeCounts.set(e3, (edgeCounts.get(e3) ?? 0) + 1);
    }
  }
  let nonManifoldEdges = 0;
  for (const count of edgeCounts.values()) {
    if (count > 2) nonManifoldEdges += 1;
  }
  const threshold = isMobile ? CAM_STL_DECIMATE_WARN_MOBILE : CAM_STL_DECIMATE_WARN_DESKTOP;
  const recommendedDecimate = triangleCount > threshold;
  const parts: string[] = [];
  if (recommendedDecimate) {
    parts.push(
      `High-poly mesh (${String(triangleCount)} tris > ${String(threshold)}); decimation recommended`,
    );
  }
  if (nonManifoldEdges > 0) parts.push(`${String(nonManifoldEdges)} non-manifold edges`);
  if (zeroAreaTris > 0) parts.push(`${String(zeroAreaTris)} degenerate tris`);
  return {
    triangleCount,
    zeroAreaTris,
    nonManifoldEdges,
    boundsMm: Number.isFinite(minX)
      ? { min: { x: minX, y: minY, z: minZ }, max: { x: maxX, y: maxY, z: maxZ } }
      : null,
    recommendedDecimate,
    warning: parts.length > 0 ? parts.join(' · ') : null,
  };
}

function pointInLoop(x: number, y: number, loop: readonly Vec2Mm[]): boolean {
  let inside = false;
  for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
    const xi = loop[i]?.x ?? 0;
    const yi = loop[i]?.y ?? 0;
    const xj = loop[j]?.x ?? 0;
    const yj = loop[j]?.y ?? 0;
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi || 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function insideBoundary(x: number, y: number, loops?: readonly (readonly Vec2Mm[])[]): boolean {
  if (!loops || loops.length === 0) return true;
  return loops.some((loop) => loop.length >= 3 && pointInLoop(x, y, loop));
}

/** Generates 3D Relief finishing passes using BVH drop-cutter bounded by stock/vector boundary & max depth. */
export function generate3dReliefToolpath(
  input: Cam3dReliefInput,
  hooks?: CamEngineHooks,
): CamToolpathResult {
  const bvh = buildBvhDropCutter(buildDropTriangles(input.meshes));
  const { min, max } = input.stock;
  const floorZ =
    input.maxDepthMm !== undefined
      ? Math.max(min.z, max.z - Math.max(0.1, input.maxDepthMm))
      : min.z;
  const cx = (min.x + max.x) / 2;
  const cy = (min.y + max.y) / 2;
  const rad = ((input.angleDeg ?? 0) * Math.PI) / 180;
  const ux = Math.cos(rad);
  const uy = Math.sin(rad);
  const vx = -uy;
  const vy = ux;
  const halfSpan = Math.hypot(max.x - min.x, max.y - min.y) / 2;
  const step = Math.max(0.15, input.stepoverMm);
  const along = Math.max(0.25, Math.min(1.5, step * 1.1));
  const safeZ = max.z + input.safeZMm;
  const rows = Math.max(1, Math.ceil((2 * halfSpan) / step));
  const segments: CamToolpathSegment[] = [];
  const cursor: { pos: Vec3Mm | null } = { pos: null };

  for (let row = 0; row <= rows; row += 1) {
    if (hooks?.isCancelled()) break;
    const vCoord = -halfSpan + row * step;
    const cols = Math.max(1, Math.ceil((2 * halfSpan) / along));
    const rev = row % 2 === 1;
    let run: Vec3Mm[] = [];
    for (let c = 0; c <= cols; c += 1) {
      const idx = rev ? cols - c : c;
      const uCoord = -halfSpan + idx * along;
      const x = cx + uCoord * ux + vCoord * vx;
      const y = cy + uCoord * uy + vCoord * vy;
      const inBox = x >= min.x && x <= max.x && y >= min.y && y <= max.y;
      if (inBox && insideBoundary(x, y, input.boundaryLoops2d)) {
        const zRaw = queryBvhDropCutterZ(bvh, x, y, input.tool, floorZ, input.stockToLeaveMm);
        run.push({ x, y, z: Math.min(max.z, Math.max(floorZ, zRaw)) });
      } else if (run.length >= 2) {
        pushPolylineWithRapid(segments, run, safeZ, cursor);
        run = [];
      } else {
        run = [];
      }
    }
    if (run.length >= 2) pushPolylineWithRapid(segments, run, safeZ, cursor);
    hooks?.onProgress(row + 1, rows + 1);
  }
  if (cursor.pos) {
    segments.push({ start: cursor.pos, end: { ...cursor.pos, z: safeZ }, kind: 'rapid' });
  }
  return summarizeCamSegments(segments, input.tool.feedMmMin, rows + 1);
}

function appendLoopAtZ(
  segments: CamToolpathSegment[],
  ring: PathD,
  z: number,
  safeZ: number,
  cursor: { pos: Vec3Mm | null },
): void {
  if (ring.length < 3) return;
  const pts: Vec3Mm[] = ring.map((p) => ({ x: p.x, y: p.y, z }));
  const first = pts[0];
  if (!first) return;
  pts.push(first);
  pushPolylineWithRapid(segments, pts, safeZ, cursor);
}

function computeZLevelWorkRegion(
  tris: ReturnType<typeof buildDropTriangles>,
  stockPath: PathsD,
  zSlice: number,
  rClear: number,
): PathsD {
  const triPolys: PathsD = [];
  for (const t of tris) {
    if (t.maxZ < zSlice + 0.05) continue;
    const area2 = (t.bx - t.ax) * (t.cy - t.ay) - (t.by - t.ay) * (t.cx - t.ax);
    if (Math.abs(area2) < 1e-6) continue;
    triPolys.push([
      { x: t.ax, y: t.ay },
      { x: t.bx, y: t.by },
      { x: t.cx, y: t.cy },
    ]);
  }
  if (triPolys.length === 0) return stockPath;
  const merged = unionD(triPolys, [], FillRule.NonZero, CLIPPER_DIGITS);
  const keepOut = inflatePathsD(
    merged,
    rClear,
    JoinType.Round,
    EndType.Polygon,
    MITER_LIMIT,
    CLIPPER_DIGITS,
  );
  return differenceD(stockPath, keepOut, FillRule.NonZero, CLIPPER_DIGITS);
}

/** Generates true 3D Z-level roughing clearing passes around Clipper2-derived model islands. */
export function generateZLevelRoughingWithIslands(
  input: Cam3dReliefInput,
  hooks?: CamEngineHooks,
): CamToolpathResult {
  const tris = buildDropTriangles(input.meshes);
  const { min, max } = input.stock;
  const safeZ = max.z + input.safeZMm;
  const stepZ = Math.max(0.3, input.stepdownMm);
  const stepXY = Math.max(0.4, input.stepoverMm);
  const rClear = input.tool.diameterMm / 2 + Math.max(0, input.stockToLeaveMm);
  const floorZ =
    input.maxDepthMm !== undefined
      ? Math.max(min.z, max.z - Math.max(0.1, input.maxDepthMm))
      : min.z;
  const levels = Math.max(1, Math.ceil((max.z - floorZ) / stepZ));
  const stockPath: PathsD = [
    [
      { x: min.x, y: min.y },
      { x: max.x, y: min.y },
      { x: max.x, y: max.y },
      { x: min.x, y: max.y },
    ],
  ];
  const segments: CamToolpathSegment[] = [];
  const cursor: { pos: Vec3Mm | null } = { pos: null };

  for (let lv = 1; lv <= levels; lv += 1) {
    if (hooks?.isCancelled()) break;
    const zSlice = Math.max(floorZ, max.z - lv * stepZ);
    let current = computeZLevelWorkRegion(tris, stockPath, zSlice, rClear);
    for (let pass = 0; pass < 40 && current.length > 0; pass += 1) {
      for (const ring of current) {
        if (Math.abs(areaD(ring)) < 0.2) continue;
        appendLoopAtZ(segments, ring, zSlice, safeZ, cursor);
      }
      current = inflatePathsD(
        current,
        -stepXY,
        JoinType.Round,
        EndType.Polygon,
        MITER_LIMIT,
        CLIPPER_DIGITS,
      );
    }
    hooks?.onProgress(lv, levels);
  }
  if (cursor.pos) {
    segments.push({ start: cursor.pos, end: { ...cursor.pos, z: safeZ }, kind: 'rapid' });
  }
  if (segments.length === 0) {
    return generatePocketRoughing(
      {
        meshes: input.meshes,
        stock: input.stock,
        tool: input.tool,
        stepoverMm: input.stepoverMm,
        stepdownMm: input.stepdownMm,
        stockToLeaveMm: input.stockToLeaveMm,
        climb: true,
        rampLeadIn: true,
        safeZMm: input.safeZMm,
      },
      hooks,
    );
  }
  return summarizeCamSegments(segments, input.tool.feedMmMin, levels);
}
