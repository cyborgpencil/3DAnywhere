import type { Vec2Mm, Vec3, Vec3Mm } from '@3da/core';
import { evaluateSurfaceGridPoint, projectWorldPointToSurfaceUv } from './scanSurfaceFit';
import type {
  ScanFittedSurfaceResult,
  ScanSurfaceControlGrid,
  ScanSurfaceTrimOptions,
  ScanSurfaceTrimResult,
} from './scanSurfaceTypes';
import type { ScanMeshData } from './scanTypes';

type ClipVert = {
  readonly p: Vec3Mm;
  readonly uv: Vec2Mm;
};

function cross2(ax: number, ay: number, bx: number, by: number): number {
  return ax * by - ay * bx;
}

function segmentsProperlyIntersect(a: Vec2Mm, b: Vec2Mm, c: Vec2Mm, d: Vec2Mm): boolean {
  const d1 = cross2(d.x - c.x, d.y - c.y, a.x - c.x, a.y - c.y);
  const d2 = cross2(d.x - c.x, d.y - c.y, b.x - c.x, b.y - c.y);
  const d3 = cross2(b.x - a.x, b.y - a.y, c.x - a.x, c.y - a.y);
  const d4 = cross2(b.x - a.x, b.y - a.y, d.x - a.x, d.y - a.y);
  const eps = 1e-9;
  return (
    ((d1 > eps && d2 < -eps) || (d1 < -eps && d2 > eps)) &&
    ((d3 > eps && d4 < -eps) || (d3 < -eps && d4 > eps))
  );
}

/** True when any two non-adjacent edges of a closed 2D polygon intersect. */
export function checkPolygonSelfIntersection2D(loop: readonly Vec2Mm[]): boolean {
  const n = loop.length;
  if (n < 4) return false;
  for (let i = 0; i < n; i += 1) {
    const a = loop[i] as Vec2Mm;
    const b = loop[(i + 1) % n] as Vec2Mm;
    for (let j = i + 2; j < n; j += 1) {
      if (i === 0 && j === n - 1) continue;
      const c = loop[j] as Vec2Mm;
      const d = loop[(j + 1) % n] as Vec2Mm;
      if (segmentsProperlyIntersect(a, b, c, d)) return true;
    }
  }
  return false;
}

function pointInPolygon2D(px: number, py: number, poly: readonly Vec2Mm[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const pi = poly[i];
    const pj = poly[j];
    if (!pi || !pj) continue;
    const hit =
      pi.y > py !== pj.y > py && px < ((pj.x - pi.x) * (py - pi.y)) / (pj.y - pi.y + 1e-12) + pi.x;
    if (hit) inside = !inside;
  }
  return inside;
}

function edgeSegmentParam(a: Vec2Mm, b: Vec2Mm, c: Vec2Mm, d: Vec2Mm): number | null {
  const rx = b.x - a.x;
  const ry = b.y - a.y;
  const sx = d.x - c.x;
  const sy = d.y - c.y;
  const denom = cross2(rx, ry, sx, sy);
  if (Math.abs(denom) < 1e-10) return null;
  const t = cross2(c.x - a.x, c.y - a.y, sx, sy) / denom;
  const u = cross2(c.x - a.x, c.y - a.y, rx, ry) / denom;
  if (t > 1e-5 && t < 1 - 1e-5 && u >= -1e-5 && u <= 1 + 1e-5) return t;
  return null;
}

function computeLoopAreaSigned(loop: readonly Vec2Mm[]): number {
  let area = 0;
  for (let i = 0; i < loop.length; i += 1) {
    const a = loop[i] as Vec2Mm;
    const b = loop[(i + 1) % loop.length] as Vec2Mm;
    area += a.x * b.y - b.x * a.y;
  }
  return area * 0.5;
}

function lerpVert(a: ClipVert, b: ClipVert, t: number): ClipVert {
  return {
    p: {
      x: a.p.x + (b.p.x - a.p.x) * t,
      y: a.p.y + (b.p.y - a.p.y) * t,
      z: a.p.z + (b.p.z - a.p.z) * t,
    },
    uv: { x: a.uv.x + (b.uv.x - a.uv.x) * t, y: a.uv.y + (b.uv.y - a.uv.y) * t },
  };
}

function subdivideAndFilterByLoop(
  tri: readonly [ClipVert, ClipVert, ClipVert],
  loopUV: readonly Vec2Mm[],
  keepInside: boolean,
): ClipVert[][] {
  const poly: ClipVert[] = [];
  for (let e = 0; e < 3; e += 1) {
    const a = tri[e] as ClipVert;
    const b = tri[(e + 1) % 3] as ClipVert;
    const ts: number[] = [];
    for (let j = 0; j < loopUV.length; j += 1) {
      const c = loopUV[j] as Vec2Mm;
      const d = loopUV[(j + 1) % loopUV.length] as Vec2Mm;
      const t = edgeSegmentParam(a.uv, b.uv, c, d);
      if (t !== null) ts.push(t);
    }
    ts.sort((x, y) => x - y);
    poly.push(a);
    let lastT = -1;
    for (const t of ts) {
      if (t - lastT > 1e-4) {
        poly.push(lerpVert(a, b, t));
        lastT = t;
      }
    }
  }
  const hasCrossing = poly.length > 3;
  if (!hasCrossing) {
    const cu = (tri[0].uv.x + tri[1].uv.x + tri[2].uv.x) / 3;
    const cv = (tri[0].uv.y + tri[1].uv.y + tri[2].uv.y) / 3;
    const ins = pointInPolygon2D(cu, cv, loopUV);
    return ins === keepInside ? [[tri[0], tri[1], tri[2]]] : [];
  }
  const out: ClipVert[][] = [];
  // Fan-subdivide crossed edge polygon around centroid and keep sub-triangles on the desired side.
  const cx = poly.reduce((s, v) => s + v.p.x, 0) / poly.length;
  const cy = poly.reduce((s, v) => s + v.p.y, 0) / poly.length;
  const cz = poly.reduce((s, v) => s + v.p.z, 0) / poly.length;
  const cu = poly.reduce((s, v) => s + v.uv.x, 0) / poly.length;
  const cv = poly.reduce((s, v) => s + v.uv.y, 0) / poly.length;
  const center: ClipVert = { p: { x: cx, y: cy, z: cz }, uv: { x: cu, y: cv } };
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i] as ClipVert;
    const b = poly[(i + 1) % poly.length] as ClipVert;
    const mu = (a.uv.x + b.uv.x + center.uv.x) / 3;
    const mv = (a.uv.y + b.uv.y + center.uv.y) / 3;
    if (pointInPolygon2D(mu, mv, loopUV) === keepInside) out.push([a, b, center]);
  }
  return out;
}

function buildIndexedMeshFromTris(tris: readonly (readonly ClipVert[])[]): {
  readonly mesh: ScanMeshData;
  readonly uvs: Float32Array;
} {
  const map = new Map<string, number>();
  const posArr: number[] = [];
  const uvArr: number[] = [];
  const idxArr: number[] = [];
  const addVert = (v: ClipVert): number => {
    const key = `${v.p.x.toFixed(4)},${v.p.y.toFixed(4)},${v.p.z.toFixed(4)}`;
    const hit = map.get(key);
    if (hit !== undefined) return hit;
    const id = posArr.length / 3;
    posArr.push(v.p.x, v.p.y, v.p.z);
    uvArr.push(v.uv.x, v.uv.y);
    map.set(key, id);
    return id;
  };
  for (const t of tris) {
    const v0 = t[0];
    const v1 = t[1];
    const v2 = t[2];
    if (!v0 || !v1 || !v2) continue;
    const i0 = addVert(v0);
    const i1 = addVert(v1);
    const i2 = addVert(v2);
    if (i0 !== i1 && i1 !== i2 && i0 !== i2) idxArr.push(i0, i1, i2);
  }
  const positions = new Float32Array(posArr);
  const indices = new Uint32Array(idxArr);
  return {
    mesh: { positions, indices, normals: computeAreaNormals(positions, indices) },
    uvs: new Float32Array(uvArr),
  };
}

function computeAreaNormals(positions: Float32Array, indices: Uint32Array): Float32Array {
  const normals = new Float32Array(positions.length);
  for (let i = 0; i + 2 < indices.length; i += 3) {
    const i0 = indices[i] ?? 0;
    const i1 = indices[i + 1] ?? 0;
    const i2 = indices[i + 2] ?? 0;
    const ax = (positions[i1 * 3] ?? 0) - (positions[i0 * 3] ?? 0);
    const ay = (positions[i1 * 3 + 1] ?? 0) - (positions[i0 * 3 + 1] ?? 0);
    const az = (positions[i1 * 3 + 2] ?? 0) - (positions[i0 * 3 + 2] ?? 0);
    const bx = (positions[i2 * 3] ?? 0) - (positions[i0 * 3] ?? 0);
    const by = (positions[i2 * 3 + 1] ?? 0) - (positions[i0 * 3 + 1] ?? 0);
    const bz = (positions[i2 * 3 + 2] ?? 0) - (positions[i0 * 3 + 2] ?? 0);
    const nx = ay * bz - az * by;
    const ny = az * bx - ax * bz;
    const nz = ax * by - ay * bx;
    for (const vi of [i0, i1, i2]) {
      normals[vi * 3] = (normals[vi * 3] ?? 0) + nx;
      normals[vi * 3 + 1] = (normals[vi * 3 + 1] ?? 0) + ny;
      normals[vi * 3 + 2] = (normals[vi * 3 + 2] ?? 0) + nz;
    }
  }
  for (let i = 0; i + 2 < normals.length; i += 3) {
    const l = Math.hypot(normals[i] ?? 0, normals[i + 1] ?? 0, normals[i + 2] ?? 0);
    if (l > 1e-10) {
      normals[i] = (normals[i] ?? 0) / l;
      normals[i + 1] = (normals[i + 1] ?? 0) / l;
      normals[i + 2] = (normals[i + 2] ?? 0) / l;
    } else normals[i + 2] = 1;
  }
  return normals;
}

/** Extracts ordered open boundary loops from a triangle mesh. */
export function extractBoundaryLoops3D(mesh: ScanMeshData): Vec3Mm[][] {
  const counts = new Map<string, { a: number; b: number; count: number }>();
  const addEdge = (u: number, v: number) => {
    const key = u < v ? `${String(u)}:${String(v)}` : `${String(v)}:${String(u)}`;
    const prev = counts.get(key);
    if (prev) prev.count += 1;
    else counts.set(key, { a: u, b: v, count: 1 });
  };
  for (let i = 0; i + 2 < mesh.indices.length; i += 3) {
    const i0 = mesh.indices[i] ?? 0;
    const i1 = mesh.indices[i + 1] ?? 0;
    const i2 = mesh.indices[i + 2] ?? 0;
    addEdge(i0, i1);
    addEdge(i1, i2);
    addEdge(i2, i0);
  }
  const adj = new Map<number, number[]>();
  for (const e of counts.values()) {
    if (e.count !== 1) continue;
    const listA = adj.get(e.a) ?? [];
    listA.push(e.b);
    adj.set(e.a, listA);
  }
  const visited = new Set<string>();
  const loops: Vec3Mm[][] = [];
  for (const [start, nexts] of adj.entries()) {
    for (const firstNext of nexts) {
      const ek = `${String(start)}>${String(firstNext)}`;
      if (visited.has(ek)) continue;
      const chain: Vec3Mm[] = [];
      let cur = start;
      let nxt: number | undefined = firstNext;
      while (nxt !== undefined && !visited.has(`${String(cur)}>${String(nxt)}`)) {
        visited.add(`${String(cur)}>${String(nxt)}`);
        chain.push({
          x: mesh.positions[cur * 3] ?? 0,
          y: mesh.positions[cur * 3 + 1] ?? 0,
          z: mesh.positions[cur * 3 + 2] ?? 0,
        });
        cur = nxt;
        const outs = adj.get(cur) ?? [];
        nxt = outs.find((cand) => !visited.has(`${String(cur)}>${String(cand)}`));
        if (cur === start) break;
      }
      if (chain.length >= 3) loops.push(chain);
    }
  }
  return loops;
}

/** Taubin-smooths a closed boundary polyline projected back onto the surface, pinning anchors. */
export function smoothBoundaryLoopOnSurface(
  loop3D: readonly Vec3Mm[],
  grid: ScanSurfaceControlGrid,
  iterations: number,
  anchorCornerIndices: readonly number[] = [],
): Vec3Mm[] {
  const n = loop3D.length;
  if (n < 4 || iterations <= 0) return loop3D.map((p) => ({ ...p }));
  const anchors = new Set(anchorCornerIndices);
  let cur = loop3D.map((p) => ({ ...p }));
  const step = (pts: readonly Vec3Mm[], weight: number): Vec3Mm[] =>
    pts.map((p, i) => {
      if (anchors.has(i)) return { ...p };
      const prev = pts[(i - 1 + n) % n] as Vec3Mm;
      const next = pts[(i + 1) % n] as Vec3Mm;
      const mx = (prev.x + next.x) * 0.5;
      const my = (prev.y + next.y) * 0.5;
      const mz = (prev.z + next.z) * 0.5;
      const cand = {
        x: p.x + weight * (mx - p.x),
        y: p.y + weight * (my - p.y),
        z: p.z + weight * (mz - p.z),
      };
      const uv = projectWorldPointToSurfaceUv(grid, cand);
      return evaluateSurfaceGridPoint(
        grid,
        Math.max(0, Math.min(1, uv.x)),
        Math.max(0, Math.min(1, uv.y)),
      );
    });
  for (let it = 0; it < iterations; it += 1) {
    cur = step(cur, 0.45);
    cur = step(cur, -0.35);
  }
  return cur;
}

/** Moves an editable boundary point and re-projects it onto the fitted surface grid. */
export function moveSurfaceBoundaryPoint(
  loop3D: readonly Vec3Mm[],
  index: number,
  newWorldPt: Vec3,
  grid: ScanSurfaceControlGrid,
): Vec3Mm[] {
  const uv = projectWorldPointToSurfaceUv(grid, newWorldPt);
  const snapped = evaluateSurfaceGridPoint(
    grid,
    Math.max(0, Math.min(1, uv.x)),
    Math.max(0, Math.min(1, uv.y)),
  );
  return loop3D.map((pt, i) => (i === index ? snapped : { ...pt }));
}

function readClipVert(surface: ScanFittedSurfaceResult, vi: number): ClipVert {
  return {
    p: {
      x: surface.mesh.positions[vi * 3] ?? 0,
      y: surface.mesh.positions[vi * 3 + 1] ?? 0,
      z: surface.mesh.positions[vi * 3 + 2] ?? 0,
    },
    uv: { x: surface.uvs[vi * 2] ?? 0, y: surface.uvs[vi * 2 + 1] ?? 0 },
  };
}

/** Trims a fitted surface patch by a closed 3D sketch loop projected into UV space. */
export function trimSurfaceByLoop3D(
  surface: ScanFittedSurfaceResult,
  loop3D: readonly Vec3[],
  opts: ScanSurfaceTrimOptions,
): ScanSurfaceTrimResult {
  if (loop3D.length < 3) {
    return {
      mesh: surface.mesh,
      uvs: surface.uvs,
      boundaryLoops3D: extractBoundaryLoops3D(surface.mesh),
      selfIntersecting: false,
      warning: 'Need at least 3 points for a closed trim boundary.',
      triangleCount: Math.floor(surface.mesh.indices.length / 3),
    };
  }
  const rawUv = loop3D.map((p) => projectWorldPointToSurfaceUv(surface.grid, p));
  const loopUV = computeLoopAreaSigned(rawUv) < 0 ? [...rawUv].reverse() : rawUv;
  if (checkPolygonSelfIntersection2D(loopUV)) {
    return {
      mesh: surface.mesh,
      uvs: surface.uvs,
      boundaryLoops3D: extractBoundaryLoops3D(surface.mesh),
      selfIntersecting: true,
      warning: 'Trim boundary self-intersects. Fix crossing edges and retry.',
      triangleCount: Math.floor(surface.mesh.indices.length / 3),
    };
  }
  const keepInside = opts.keepSide === 'inside';
  const keptTris: ClipVert[][] = [];
  for (let i = 0; i + 2 < surface.mesh.indices.length; i += 3) {
    const a = readClipVert(surface, surface.mesh.indices[i] ?? 0);
    const b = readClipVert(surface, surface.mesh.indices[i + 1] ?? 0);
    const c = readClipVert(surface, surface.mesh.indices[i + 2] ?? 0);
    keptTris.push(...subdivideAndFilterByLoop([a, b, c], loopUV, keepInside));
  }
  if (keptTris.length === 0) {
    return {
      mesh: surface.mesh,
      uvs: surface.uvs,
      boundaryLoops3D: extractBoundaryLoops3D(surface.mesh),
      selfIntersecting: false,
      warning: 'Trim removed the entire surface. Check keep side or boundary.',
      triangleCount: Math.floor(surface.mesh.indices.length / 3),
    };
  }
  const built = buildIndexedMeshFromTris(keptTris);
  let loops = extractBoundaryLoops3D(built.mesh);
  if ((opts.smoothBoundaryIters ?? 0) > 0) {
    loops = loops.map((lp) =>
      smoothBoundaryLoopOnSurface(
        lp,
        surface.grid,
        opts.smoothBoundaryIters ?? 0,
        opts.anchorCornerIndices,
      ),
    );
  }
  return {
    mesh: built.mesh,
    uvs: built.uvs,
    boundaryLoops3D: loops,
    selfIntersecting: false,
    warning: null,
    triangleCount: Math.floor(built.mesh.indices.length / 3),
  };
}

function clipTriByPlane(
  tri: readonly [ClipVert, ClipVert, ClipVert],
  planeOrigin: Vec3,
  planeNormal: Vec3,
  keepPositive: boolean,
): ClipVert[][] {
  const dist = (v: ClipVert) => {
    const d =
      (v.p.x - planeOrigin.x) * planeNormal.x +
      (v.p.y - planeOrigin.y) * planeNormal.y +
      (v.p.z - planeOrigin.z) * planeNormal.z;
    return keepPositive ? d : -d;
  };
  const out: ClipVert[] = [];
  for (let i = 0; i < 3; i += 1) {
    const a = tri[i] as ClipVert;
    const b = tri[(i + 1) % 3] as ClipVert;
    const da = dist(a);
    const db = dist(b);
    if (da >= -1e-6) out.push(a);
    if ((da >= 0 && db < 0) || (da < 0 && db >= 0)) {
      const denom = da - db;
      const t = Math.abs(denom) > 1e-10 ? da / denom : 0.5;
      out.push(lerpVert(a, b, Math.max(0, Math.min(1, t))));
    }
  }
  if (out.length === 3) return [[out[0] as ClipVert, out[1] as ClipVert, out[2] as ClipVert]];
  if (out.length === 4) {
    return [
      [out[0] as ClipVert, out[1] as ClipVert, out[2] as ClipVert],
      [out[0] as ClipVert, out[2] as ClipVert, out[3] as ClipVert],
    ];
  }
  return [];
}

/** Exact triangle-plane half-space trim for fitted surface patches. */
export function trimSurfaceByPlane(
  surface: ScanFittedSurfaceResult,
  planeOrigin: Vec3,
  planeNormal: Vec3,
  keepPositive: boolean,
): ScanSurfaceTrimResult {
  const len = Math.hypot(planeNormal.x, planeNormal.y, planeNormal.z);
  const n =
    len > 1e-10
      ? { x: planeNormal.x / len, y: planeNormal.y / len, z: planeNormal.z / len }
      : { x: 0, y: 0, z: 1 };
  const keptTris: ClipVert[][] = [];
  for (let i = 0; i + 2 < surface.mesh.indices.length; i += 3) {
    const a = readClipVert(surface, surface.mesh.indices[i] ?? 0);
    const b = readClipVert(surface, surface.mesh.indices[i + 1] ?? 0);
    const c = readClipVert(surface, surface.mesh.indices[i + 2] ?? 0);
    keptTris.push(...clipTriByPlane([a, b, c], planeOrigin, n, keepPositive));
  }
  if (keptTris.length === 0) {
    return {
      mesh: surface.mesh,
      uvs: surface.uvs,
      boundaryLoops3D: extractBoundaryLoops3D(surface.mesh),
      selfIntersecting: false,
      warning: 'Plane trim removed the entire surface.',
      triangleCount: Math.floor(surface.mesh.indices.length / 3),
    };
  }
  const built = buildIndexedMeshFromTris(keptTris);
  return {
    mesh: built.mesh,
    uvs: built.uvs,
    boundaryLoops3D: extractBoundaryLoops3D(built.mesh),
    selfIntersecting: false,
    warning: null,
    triangleCount: Math.floor(built.mesh.indices.length / 3),
  };
}
