import type { CamTool } from '@3da/core';

export type BvhTriangle = {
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

export type FlatBvhDropCutter = {
  readonly triangles: readonly BvhTriangle[];
  readonly triOrder: Uint32Array;
  readonly nodeBounds: Float32Array;
  readonly nodeMeta: Int32Array;
  readonly nodeCount: number;
};

const LEAF_MAX_TRIS = 6;

function toolProfileOffset(d: number, r: number, tool: CamTool): number {
  if (tool.kind === 'flat' || tool.kind === 'drill') return 0;
  if (tool.kind === 'ball') return r - Math.sqrt(Math.max(0, r * r - d * d));
  if (tool.kind === 'bull') {
    const cornerR = Math.min(
      r,
      Math.max(
        0,
        tool.cornerRadiusMm !== undefined ? tool.cornerRadiusMm : Math.min(r * 0.25, 0.8),
      ),
    );
    const flatR = Math.max(0, r - cornerR);
    if (d <= flatR) return 0;
    const dd = Math.min(cornerR, d - flatR);
    return cornerR - Math.sqrt(Math.max(0, cornerR * cornerR - dd * dd));
  }
  const halfAngle =
    tool.kind === 'tapered'
      ? ((tool.taperAngleDeg ?? 5.4) * Math.PI) / 180
      : ((tool.tipAngleDeg ?? 60) * Math.PI) / 360;
  const tanHalf = Math.max(0.05, Math.tan(halfAngle));
  const tipR =
    tool.kind === 'tapered'
      ? Math.min(
          r,
          Math.max(
            0,
            tool.tipDiameterMm !== undefined && tool.tipDiameterMm > 0
              ? tool.tipDiameterMm / 2
              : Math.min(r * 0.35, 0.25),
          ),
        )
      : tool.kind === 'vbit'
        ? Math.min(r, Math.max(0, (tool.tipDiameterMm ?? 0) / 2))
        : 0;
  if (tipR > 0 && d <= tipR) {
    return tool.kind === 'vbit' ? 0 : tipR - Math.sqrt(Math.max(0, tipR * tipR - d * d));
  }
  return (tool.kind === 'vbit' ? 0 : tipR) + (d - tipR) / tanHalf;
}

function pointInTriXY(px: number, py: number, t: BvhTriangle): number | null {
  const abx = t.bx - t.ax;
  const aby = t.by - t.ay;
  const acx = t.cx - t.ax;
  const acy = t.cy - t.ay;
  const det = abx * acy - aby * acx;
  if (Math.abs(det) < 1e-9) return null;
  const apx = px - t.ax;
  const apy = py - t.ay;
  const v = (apx * acy - apy * acx) / det;
  const w = (abx * apy - aby * apx) / det;
  const u = 1 - v - w;
  if (u < -1e-6 || v < -1e-6 || w < -1e-6) return null;
  return u * t.az + v * t.bz + w * t.cz;
}

function evalFaceTangent(
  px: number,
  py: number,
  r: number,
  t: BvhTriangle,
  tool: CamTool,
): number | null {
  let nx = (t.by - t.ay) * (t.cz - t.az) - (t.bz - t.az) * (t.cy - t.ay);
  let ny = (t.bz - t.az) * (t.cx - t.ax) - (t.bx - t.ax) * (t.cz - t.az);
  const nz = (t.bx - t.ax) * (t.cy - t.ay) - (t.by - t.ay) * (t.cx - t.ax);
  const nLen = Math.hypot(nx, ny, nz);
  if (nLen < 1e-9) return null;
  if (nz < 0) {
    nx = -nx;
    ny = -ny;
  }
  nx /= nLen;
  ny /= nLen;
  const horiz = Math.hypot(nx, ny);
  if (horiz < 1e-7) {
    const z0 = pointInTriXY(px, py, t);
    return z0 === null ? null : z0;
  }
  const ux = -nx / horiz;
  const uy = -ny / horiz;
  let d = 0;
  if (tool.kind === 'flat' || tool.kind === 'drill') d = r;
  else if (tool.kind === 'ball') d = r * horiz;
  else if (tool.kind === 'bull') {
    const cornerR = Math.min(r * 0.25, 0.8);
    d = Math.max(0, r - cornerR) + cornerR * horiz;
  } else if (tool.kind === 'tapered') {
    const tipR = Math.min(r * 0.35, 0.25);
    d = tipR * horiz;
  } else if (tool.kind === 'vbit') {
    d = Math.min(r, Math.max(0, (tool.tipDiameterMm ?? 0) / 2));
  }
  const cx = px + ux * d;
  const cy = py + uy * d;
  const zc = pointInTriXY(cx, cy, t);
  if (zc === null) return null;
  return zc - toolProfileOffset(d, r, tool);
}

function evalEdgeMax(
  px: number,
  py: number,
  r: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  tool: CamTool,
  bestSoFar: number,
): number {
  let best = bestSoFar;
  const dx = bx - ax;
  const dy = by - ay;
  const fx = ax - px;
  const fy = ay - py;
  const a = dx * dx + dy * dy;
  if (a < 1e-10) {
    const d = Math.hypot(fx, fy);
    if (d <= r + 1e-6) {
      const z = az - toolProfileOffset(Math.min(r, d), r, tool);
      if (z > best) best = z;
    }
    return best;
  }
  const b = 2 * (fx * dx + fy * dy);
  const c = fx * fx + fy * fy - r * r;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return best;
  const sq = Math.sqrt(disc);
  const u0 = Math.max(0, (-b - sq) / (2 * a));
  const u1 = Math.min(1, (-b + sq) / (2 * a));
  if (u1 < u0) return best;

  const evalAt = (u: number): number => {
    const ex = ax + u * dx;
    const ey = ay + u * dy;
    const ez = az + u * (bz - az);
    const dist = Math.hypot(ex - px, ey - py);
    return ez - toolProfileOffset(Math.min(r, dist), r, tool);
  };

  let lo = u0;
  let hi = u1;
  const phi = 0.6180339887498949;
  for (let iter = 0; iter < 14; iter += 1) {
    const m1 = hi - phi * (hi - lo);
    const m2 = lo + phi * (hi - lo);
    if (evalAt(m1) < evalAt(m2)) lo = m1;
    else hi = m2;
  }
  const candidates = [u0, u1, (lo + hi) * 0.5];
  for (const u of candidates) {
    const z = evalAt(u);
    if (z > best) best = z;
  }
  return best;
}

function evalTriCutterContact(
  px: number,
  py: number,
  r: number,
  t: BvhTriangle,
  tool: CamTool,
  bestSoFar: number,
): number {
  let best = bestSoFar;
  const centerZ = pointInTriXY(px, py, t);
  if (centerZ !== null && centerZ > best) best = centerZ;
  const tanZ = evalFaceTangent(px, py, r, t, tool);
  if (tanZ !== null && tanZ > best) best = tanZ;
  best = evalEdgeMax(px, py, r, t.ax, t.ay, t.az, t.bx, t.by, t.bz, tool, best);
  best = evalEdgeMax(px, py, r, t.bx, t.by, t.bz, t.cx, t.cy, t.cz, tool, best);
  best = evalEdgeMax(px, py, r, t.cx, t.cy, t.cz, t.ax, t.ay, t.az, tool, best);
  return best;
}

type BvhBuildCtx = {
  readonly triangles: readonly BvhTriangle[];
  readonly triOrder: Uint32Array;
  readonly cx: Float32Array;
  readonly cy: Float32Array;
  readonly nodeBounds: Float32Array;
  readonly nodeMeta: Int32Array;
  nodeCount: number;
};

function buildBvhNode(ctx: BvhBuildCtx, start: number, end: number): number {
  const { triangles, triOrder, cx, cy, nodeBounds, nodeMeta } = ctx;
  const nodeIdx = ctx.nodeCount;
  ctx.nodeCount += 1;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  let cMinX = Infinity;
  let cMaxX = -Infinity;
  let cMinY = Infinity;
  let cMaxY = -Infinity;
  for (let i = start; i < end; i += 1) {
    const ti = triOrder[i] as number;
    const t = triangles[ti] as BvhTriangle;
    if (t.minX < minX) minX = t.minX;
    if (t.maxX > maxX) maxX = t.maxX;
    if (t.minY < minY) minY = t.minY;
    if (t.maxY > maxY) maxY = t.maxY;
    if (t.maxZ > maxZ) maxZ = t.maxZ;
    const triCx = cx[ti] as number;
    const triCy = cy[ti] as number;
    if (triCx < cMinX) cMinX = triCx;
    if (triCx > cMaxX) cMaxX = triCx;
    if (triCy < cMinY) cMinY = triCy;
    if (triCy > cMaxY) cMaxY = triCy;
  }
  const base = nodeIdx * 6;
  nodeBounds[base] = minX;
  nodeBounds[base + 1] = minY;
  nodeBounds[base + 2] = 0;
  nodeBounds[base + 3] = maxX;
  nodeBounds[base + 4] = maxY;
  nodeBounds[base + 5] = maxZ;

  const count = end - start;
  if (count <= LEAF_MAX_TRIS) {
    nodeMeta[nodeIdx * 2] = ~start;
    nodeMeta[nodeIdx * 2 + 1] = count;
    return nodeIdx;
  }
  const useX = cMaxX - cMinX >= cMaxY - cMinY;
  const midCoord = useX ? (cMinX + cMaxX) * 0.5 : (cMinY + cMaxY) * 0.5;
  let mid = start;
  for (let i = start; i < end; i += 1) {
    const ti = triOrder[i] as number;
    const c = useX ? (cx[ti] as number) : (cy[ti] as number);
    if (c <= midCoord) {
      const tmp = triOrder[mid] as number;
      triOrder[mid] = ti;
      triOrder[i] = tmp;
      mid += 1;
    }
  }
  if (mid === start || mid === end) mid = (start + end) >> 1;
  nodeMeta[nodeIdx * 2] = buildBvhNode(ctx, start, mid);
  nodeMeta[nodeIdx * 2 + 1] = buildBvhNode(ctx, mid, end);
  return nodeIdx;
}

/** Builds a flat typed-array AABB BVH for pure-TS worker drop-cutter queries. */
export function buildBvhDropCutter(triangles: readonly BvhTriangle[]): FlatBvhDropCutter {
  const n = triangles.length;
  const triOrder = new Uint32Array(n);
  const cx = new Float32Array(n);
  const cy = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    triOrder[i] = i;
    const t = triangles[i] as BvhTriangle;
    cx[i] = (t.minX + t.maxX) * 0.5;
    cy[i] = (t.minY + t.maxY) * 0.5;
  }
  const maxNodes = Math.max(1, 2 * n);
  const ctx: BvhBuildCtx = {
    triangles,
    triOrder,
    cx,
    cy,
    nodeBounds: new Float32Array(maxNodes * 6),
    nodeMeta: new Int32Array(maxNodes * 2),
    nodeCount: 0,
  };
  if (n > 0) buildBvhNode(ctx, 0, n);
  return {
    triangles,
    triOrder,
    nodeBounds: ctx.nodeBounds,
    nodeMeta: ctx.nodeMeta,
    nodeCount: ctx.nodeCount,
  };
}

/** Evaluates highest collision-free cutter tip Z at XY using flat typed-array BVH traversal. */
export function queryBvhDropCutterZ(
  bvh: FlatBvhDropCutter,
  x: number,
  y: number,
  tool: CamTool,
  floorZ: number,
  stockToLeaveMm: number,
): number {
  if (bvh.nodeCount === 0) return floorZ + stockToLeaveMm;
  const r = Math.max(0.05, tool.diameterMm / 2 + stockToLeaveMm);
  const qMinX = x - r;
  const qMaxX = x + r;
  const qMinY = y - r;
  const qMaxY = y + r;
  let bestZ = floorZ;
  let stack = new Int32Array(128);
  let sp = 0;
  stack[sp] = 0;
  sp += 1;

  while (sp > 0) {
    sp -= 1;
    const nodeIdx = stack[sp] as number;
    const bBase = nodeIdx * 6;
    if ((bvh.nodeBounds[bBase + 5] as number) <= bestZ) continue;
    if (
      qMaxX < (bvh.nodeBounds[bBase] as number) ||
      qMinX > (bvh.nodeBounds[bBase + 3] as number) ||
      qMaxY < (bvh.nodeBounds[bBase + 1] as number) ||
      qMinY > (bvh.nodeBounds[bBase + 4] as number)
    ) {
      continue;
    }
    const metaA = bvh.nodeMeta[nodeIdx * 2] as number;
    const metaB = bvh.nodeMeta[nodeIdx * 2 + 1] as number;
    if (metaA < 0) {
      const start = ~metaA;
      for (let i = 0; i < metaB; i += 1) {
        const tri = bvh.triangles[bvh.triOrder[start + i] as number] as BvhTriangle;
        if (tri.maxZ <= bestZ) continue;
        if (qMaxX < tri.minX || qMinX > tri.maxX || qMaxY < tri.minY || qMinY > tri.maxY) continue;
        bestZ = evalTriCutterContact(x, y, r, tri, tool, bestZ);
      }
    } else {
      if (sp + 2 > stack.length) {
        const grown = new Int32Array(stack.length * 2);
        grown.set(stack);
        stack = grown;
      }
      stack[sp] = metaA;
      stack[sp + 1] = metaB;
      sp += 2;
    }
  }
  return bestZ + stockToLeaveMm;
}
