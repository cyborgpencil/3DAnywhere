import {
  EndType,
  FillRule,
  JoinType,
  areaD,
  inflatePathsD,
  unionD,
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
  type DropTriangle,
} from './dropCutter';

export type FinishingV3Input = {
  readonly kind:
    | 'parallel-finishing'
    | 'waterline-finishing'
    | 'scallop-finishing'
    | 'pencil-finishing'
    | 'steep-shallow-finishing';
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
};

const CLIPPER_DIGITS = 4;
const MITER_LIMIT = 2;

function ptKey2d(x: number, y: number): string {
  return `${String(Math.round(x * 1000))},${String(Math.round(y * 1000))}`;
}

/** Slices a single triangle by plane `z`, returning a segment if crossed cleanly. */
export function intersectTriAtZ(t: DropTriangle, z: number): [Vec2Mm, Vec2Mm] | null {
  const pts: Vec2Mm[] = [];
  const verts: ReadonlyArray<readonly [number, number, number]> = [
    [t.ax, t.ay, t.az],
    [t.bx, t.by, t.bz],
    [t.cx, t.cy, t.cz],
  ];
  for (let i = 0; i < 3; i += 1) {
    const a = verts[i];
    const b = verts[(i + 1) % 3];
    if (!a || !b) continue;
    const da = a[2] - z;
    const db = b[2] - z;
    if ((da >= 0 && db <= 0) || (da <= 0 && db >= 0)) {
      const denom = da - db;
      if (Math.abs(denom) > 1e-6) {
        const u = da / denom;
        pts.push({ x: a[0] + u * (b[0] - a[0]), y: a[1] + u * (b[1] - a[1]) });
      }
    }
  }
  if (pts.length < 2) return null;
  const p0 = pts[0];
  const p1 = pts[1];
  if (!p0 || !p1 || Math.hypot(p1.x - p0.x, p1.y - p0.y) < 1e-4) return null;
  return [p0, p1];
}

/** Stitches planar triangle intersection segments at `z` into ordered contour loops. */
export function sliceMeshAtZLoops(tris: readonly DropTriangle[], z: number): Vec2Mm[][] {
  const segs: Array<[Vec2Mm, Vec2Mm]> = [];
  for (const tri of tris) {
    const seg = intersectTriAtZ(tri, z);
    if (seg) segs.push(seg);
  }
  if (segs.length === 0) return [];

  const used = new Uint8Array(segs.length);
  const byEndpoint = new Map<string, number[]>();
  const addIdx = (k: string, idx: number) => {
    const list = byEndpoint.get(k);
    if (list) list.push(idx);
    else byEndpoint.set(k, [idx]);
  };
  segs.forEach(([a, b], idx) => {
    addIdx(ptKey2d(a.x, a.y), idx);
    addIdx(ptKey2d(b.x, b.y), idx);
  });

  const loops: Vec2Mm[][] = [];
  for (let i = 0; i < segs.length; i += 1) {
    if (used[i]) continue;
    used[i] = 1;
    const startSeg = segs[i];
    if (!startSeg) continue;
    const chain: Vec2Mm[] = [startSeg[0], startSeg[1]];
    let tail = startSeg[1];
    for (let guard = 0; guard < segs.length; guard += 1) {
      const candidates = byEndpoint.get(ptKey2d(tail.x, tail.y));
      if (!candidates) break;
      let nextPt: Vec2Mm | null = null;
      for (const idx of candidates) {
        if (used[idx]) continue;
        const cand = segs[idx];
        if (!cand) continue;
        used[idx] = 1;
        const kTail = ptKey2d(tail.x, tail.y);
        nextPt = ptKey2d(cand[0].x, cand[0].y) === kTail ? cand[1] : cand[0];
        break;
      }
      if (!nextPt) break;
      chain.push(nextPt);
      tail = nextPt;
      const head = chain[0];
      if (head && ptKey2d(tail.x, tail.y) === ptKey2d(head.x, head.y)) break;
    }
    if (chain.length >= 3) loops.push(chain);
  }
  return loops;
}

/** True-contour constant-Z Waterline finishing using stitched mesh slice loops & Clipper2 cutter offset. */
export function generateTrueWaterlineFinishing(
  input: FinishingV3Input,
  hooks?: CamEngineHooks,
  trisOverride?: readonly DropTriangle[],
): CamToolpathResult {
  const tris = trisOverride ?? buildDropTriangles(input.meshes);
  const { min, max } = input.stock;
  const stepZ = Math.max(0.25, input.stepdownMm);
  const safeZ = max.z + input.safeZMm;
  const rClear = input.tool.diameterMm / 2 + Math.max(0, input.stockToLeaveMm);
  const totalSlices = Math.max(1, Math.floor((max.z - min.z) / stepZ));
  const segments: CamToolpathSegment[] = [];
  const cursor: { pos: Vec3Mm | null } = { pos: null };

  for (let s = 1; s <= totalSlices; s += 1) {
    if (hooks?.isCancelled()) break;
    const z = max.z - s * stepZ;
    const rawLoops = sliceMeshAtZLoops(tris, z);
    if (rawLoops.length === 0) {
      hooks?.onProgress(s, totalSlices);
      continue;
    }
    const closedPolys: PathsD = rawLoops
      .filter((lp) => lp.length >= 3)
      .map((lp) => lp.map((p) => ({ x: p.x, y: p.y })));
    const unioned = unionD(closedPolys, [], FillRule.NonZero, CLIPPER_DIGITS);
    const offsetLoops = inflatePathsD(
      unioned,
      rClear,
      JoinType.Round,
      EndType.Polygon,
      MITER_LIMIT,
      CLIPPER_DIGITS,
    );
    const emitSource = offsetLoops.length > 0 ? offsetLoops : closedPolys;
    for (const ring of emitSource) {
      if (ring.length < 2) continue;
      const pts: Vec3Mm[] = ring.map((pt) => ({ x: pt.x, y: pt.y, z }));
      const first = pts[0];
      if (first) pts.push(first);
      pushPolylineWithRapid(segments, pts, safeZ, cursor);
    }
    hooks?.onProgress(s, totalSlices);
  }
  if (cursor.pos) {
    segments.push({ start: cursor.pos, end: { ...cursor.pos, z: safeZ }, kind: 'rapid' });
  }
  return summarizeCamSegments(segments, input.tool.feedMmMin, totalSlices);
}

/** Computes constant-cusp stepover (`s = 2 * sqrt(2*r*h - h^2)`) clamped safely to tool diameter. */
export function computeScallopStepoverMm(toolRadiusMm: number, cuspMm: number): number {
  const r = Math.max(0.25, toolRadiusMm);
  const h = Math.max(0.002, Math.min(r * 0.5, cuspMm));
  const raw = 2 * Math.sqrt(Math.max(0, 2 * r * h - h * h));
  return Math.max(0.15, Math.min(r * 0.9, raw));
}

function buildSilhouettePaths(tris: readonly DropTriangle[], stock: CamStockBox): PathsD {
  const triPolys: PathsD = [];
  for (const t of tris) {
    const area2 = (t.bx - t.ax) * (t.cy - t.ay) - (t.by - t.ay) * (t.cx - t.ax);
    if (Math.abs(area2) < 1e-6) continue;
    triPolys.push([
      { x: t.ax, y: t.ay },
      { x: t.bx, y: t.by },
      { x: t.cx, y: t.cy },
    ]);
  }
  if (triPolys.length > 0) {
    const merged = unionD(triPolys, [], FillRule.NonZero, CLIPPER_DIGITS);
    if (merged.length > 0) return merged;
  }
  const { min, max } = stock;
  return [
    [
      { x: min.x, y: min.y },
      { x: max.x, y: min.y },
      { x: max.x, y: max.y },
      { x: min.x, y: max.y },
    ],
  ];
}

/** Generates Constant-Scallop surface offset loops projected onto BVH part geometry. */
export function generateScallopFinishing(
  input: FinishingV3Input,
  hooks?: CamEngineHooks,
  trisOverride?: readonly DropTriangle[],
): CamToolpathResult {
  const tris = trisOverride ?? buildDropTriangles(input.meshes);
  const bvh = buildBvhDropCutter(tris);
  const stepover = computeScallopStepoverMm(
    input.tool.diameterMm / 2,
    input.scallopCuspMm ?? 0.015,
  );
  const { min, max } = input.stock;
  const safeZ = max.z + input.safeZMm;
  const rClear = input.tool.diameterMm / 2 + Math.max(0, input.stockToLeaveMm);
  const base = buildSilhouettePaths(tris, input.stock);
  let rings = inflatePathsD(
    base,
    -Math.min(0.4, rClear * 0.25),
    JoinType.Round,
    EndType.Polygon,
    MITER_LIMIT,
    CLIPPER_DIGITS,
  );
  if (rings.length === 0) rings = base;

  const segments: CamToolpathSegment[] = [];
  const cursor: { pos: Vec3Mm | null } = { pos: null };
  let pass = 0;
  for (let iter = 0; iter < 64 && rings.length > 0; iter += 1) {
    if (hooks?.isCancelled()) break;
    pass += 1;
    for (const ring of rings) {
      if (Math.abs(areaD(ring)) < 0.1 || ring.length < 3) continue;
      const pts: Vec3Mm[] = ring.map((p) => ({
        x: p.x,
        y: p.y,
        z: queryBvhDropCutterZ(bvh, p.x, p.y, input.tool, min.z, input.stockToLeaveMm),
      }));
      if (pts[0]) pts.push(pts[0]);
      pushPolylineWithRapid(segments, pts, safeZ, cursor);
    }
    hooks?.onProgress(iter + 1, 64);
    rings = inflatePathsD(
      rings,
      -stepover,
      JoinType.Round,
      EndType.Polygon,
      MITER_LIMIT,
      CLIPPER_DIGITS,
    );
  }
  if (cursor.pos) {
    segments.push({ start: cursor.pos, end: { ...cursor.pos, z: safeZ }, kind: 'rapid' });
  }
  return summarizeCamSegments(segments, input.tool.feedMmMin, Math.max(1, pass));
}

function collectValleyPasses(args: {
  readonly zGrid: Float32Array;
  readonly nx: number;
  readonly ny: number;
  readonly minX: number;
  readonly minY: number;
  readonly minZ: number;
  readonly dx: number;
  readonly dy: number;
  readonly safeZ: number;
  readonly segments: CamToolpathSegment[];
  readonly cursor: { pos: Vec3Mm | null };
  readonly outerLen: number;
  readonly innerLen: number;
  readonly swapAxes: boolean;
}): number {
  let passCount = 0;
  for (let o = 1; o < args.outerLen - 1; o += 1) {
    const runPts: Vec3Mm[] = [];
    for (let i = 1; i < args.innerLen - 1; i += 1) {
      const ix = args.swapAxes ? o : i;
      const iy = args.swapAxes ? i : o;
      const zc = args.zGrid[iy * args.nx + ix] ?? args.minZ;
      const avg =
        ((args.zGrid[iy * args.nx + ix - 1] ?? zc) +
          (args.zGrid[iy * args.nx + ix + 1] ?? zc) +
          (args.zGrid[(iy - 1) * args.nx + ix] ?? zc) +
          (args.zGrid[(iy + 1) * args.nx + ix] ?? zc)) /
        4;
      if (avg - zc > 0.04) {
        runPts.push({ x: args.minX + ix * args.dx, y: args.minY + iy * args.dy, z: zc });
      } else if (runPts.length >= 2) {
        pushPolylineWithRapid(args.segments, runPts, args.safeZ, args.cursor);
        passCount += 1;
        runPts.length = 0;
      } else {
        runPts.length = 0;
      }
    }
    if (runPts.length >= 2) {
      pushPolylineWithRapid(args.segments, runPts, args.safeZ, args.cursor);
      passCount += 1;
    }
  }
  return passCount;
}

/** Traces concave valley / corner crease ridges via Laplacian Z curvature & BVH drop-cutter. */
export function generatePencilFinishing(
  input: FinishingV3Input,
  hooks?: CamEngineHooks,
): CamToolpathResult {
  const tris = buildDropTriangles(input.meshes);
  const bvh = buildBvhDropCutter(tris);
  const { min, max } = input.stock;
  const step = Math.max(0.4, Math.min(2, input.stepoverMm));
  const nx = Math.max(6, Math.min(80, Math.ceil((max.x - min.x) / step) + 1));
  const ny = Math.max(6, Math.min(80, Math.ceil((max.y - min.y) / step) + 1));
  const dx = Math.max(1e-3, max.x - min.x) / Math.max(1, nx - 1);
  const dy = Math.max(1e-3, max.y - min.y) / Math.max(1, ny - 1);
  const zGrid = new Float32Array(nx * ny);

  for (let iy = 0; iy < ny; iy += 1) {
    for (let ix = 0; ix < nx; ix += 1) {
      zGrid[iy * nx + ix] = queryBvhDropCutterZ(
        bvh,
        min.x + ix * dx,
        min.y + iy * dy,
        input.tool,
        min.z,
        input.stockToLeaveMm,
      );
    }
    hooks?.onProgress(iy + 1, ny);
  }

  const safeZ = max.z + input.safeZMm;
  const segments: CamToolpathSegment[] = [];
  const cursor: { pos: Vec3Mm | null } = { pos: null };
  const rowPasses = collectValleyPasses({
    zGrid,
    nx,
    ny,
    minX: min.x,
    minY: min.y,
    minZ: min.z,
    dx,
    dy,
    safeZ,
    segments,
    cursor,
    outerLen: ny,
    innerLen: nx,
    swapAxes: false,
  });
  const colPasses = collectValleyPasses({
    zGrid,
    nx,
    ny,
    minX: min.x,
    minY: min.y,
    minZ: min.z,
    dx,
    dy,
    safeZ,
    segments,
    cursor,
    outerLen: nx,
    innerLen: ny,
    swapAxes: true,
  });
  if (cursor.pos) {
    segments.push({ start: cursor.pos, end: { ...cursor.pos, z: safeZ }, kind: 'rapid' });
  }
  return summarizeCamSegments(segments, input.tool.feedMmMin, Math.max(1, rowPasses + colPasses));
}

/** Computes surface slope angle from horizontal XY plane in `[0, 90]` degrees. */
export function classifyTriangleSlopeDeg(t: DropTriangle): number {
  const nx = (t.by - t.ay) * (t.cz - t.az) - (t.bz - t.az) * (t.cy - t.ay);
  const ny = (t.bz - t.az) * (t.cx - t.ax) - (t.bx - t.ax) * (t.cz - t.az);
  const nz = (t.bx - t.ax) * (t.cy - t.ay) - (t.by - t.ay) * (t.cx - t.ax);
  const mag = Math.hypot(nx, ny, nz);
  if (mag < 1e-8) return 0;
  const cosAngle = Math.min(1, Math.max(0, Math.abs(nz) / mag));
  return (Math.acos(cosAngle) * 180) / Math.PI;
}

/** Splits faces at `steepShallowDeg` (default 45°): Waterline for steep, Scallop for shallow. */
export function generateSteepShallowFinishing(
  input: FinishingV3Input,
  hooks?: CamEngineHooks,
): CamToolpathResult {
  const tris = buildDropTriangles(input.meshes);
  const threshold = input.steepShallowDeg ?? 45;
  const steep: DropTriangle[] = [];
  const shallow: DropTriangle[] = [];
  for (const t of tris) {
    if (classifyTriangleSlopeDeg(t) > threshold) steep.push(t);
    else shallow.push(t);
  }

  const steepRes =
    steep.length > 0
      ? generateTrueWaterlineFinishing(input, hooks, steep)
      : { segments: [], cutLengthMm: 0, rapidLengthMm: 0, estMinutes: 0, passCount: 0 };
  const shallowRes =
    shallow.length > 0
      ? generateScallopFinishing(input, hooks, shallow)
      : { segments: [], cutLengthMm: 0, rapidLengthMm: 0, estMinutes: 0, passCount: 0 };

  const combined = [...steepRes.segments, ...shallowRes.segments];
  return summarizeCamSegments(
    combined,
    input.tool.feedMmMin,
    Math.max(1, steepRes.passCount + shallowRes.passCount),
  );
}
