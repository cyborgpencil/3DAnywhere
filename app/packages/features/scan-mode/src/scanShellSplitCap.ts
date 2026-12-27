import type { Vec3, Vec3Mm } from '@3da/core';
import type { MeshSplitHalfResult } from './scanShellSplit';

export type Pt2 = { readonly x: number; readonly y: number };
export type Seg3 = { readonly a: Vec3Mm; readonly b: Vec3Mm };
export type CapVert = { readonly pt: Pt2; readonly pt3: Vec3Mm };

const norm3 = (v: Vec3): Vec3 => {
  const l = Math.hypot(v.x, v.y, v.z);
  return l > 1e-12 ? { x: v.x / l, y: v.y / l, z: v.z / l } : { x: 0, y: 0, z: 1 };
};
const dot3 = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
const sub3 = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const cross3 = (a: Vec3, b: Vec3): Vec3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});

function buildPlaneBasis(normal: Vec3): { readonly u: Vec3; readonly v: Vec3 } {
  const n = norm3(normal);
  const up: Vec3 = Math.abs(n.z) < 0.9 ? { x: 0, y: 0, z: 1 } : { x: 1, y: 0, z: 0 };
  const u = norm3(cross3(up, n));
  return { u, v: norm3(cross3(n, u)) };
}

function projectTo2D(pt: Vec3Mm, origin: Vec3Mm, u: Vec3, v: Vec3): Pt2 {
  const d = sub3(pt, origin);
  return { x: dot3(d, u), y: dot3(d, v) };
}

function polyArea2D(poly: readonly Pt2[]): number {
  let a = 0;
  for (let i = 0; i < poly.length; i += 1) {
    const p = poly[i] ?? { x: 0, y: 0 };
    const q = poly[(i + 1) % poly.length] ?? p;
    a += p.x * q.y - q.x * p.y;
  }
  return a * 0.5;
}

function pointInTri2D(p: Pt2, a: Pt2, b: Pt2, c: Pt2): boolean {
  const cr = (u: Pt2, v: Pt2, w: Pt2) => (v.x - u.x) * (w.y - u.y) - (v.y - u.y) * (w.x - u.x);
  return cr(a, b, p) >= -1e-9 && cr(b, c, p) >= -1e-9 && cr(c, a, p) >= -1e-9;
}

function pointInPoly2D(p: Pt2, poly: readonly Pt2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
    const pi = poly[i] ?? { x: 0, y: 0 };
    const pj = poly[j] ?? pi;
    const hit =
      pi.y > p.y !== pj.y > p.y &&
      p.x < ((pj.x - pi.x) * (p.y - pi.y)) / (pj.y - pi.y + 1e-18) + pi.x;
    if (hit) inside = !inside;
  }
  return inside;
}

function samePt2(a: Pt2, b: Pt2): boolean {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy < 1e-10;
}

function isEar(verts: readonly CapVert[], i: number): boolean {
  const n = verts.length;
  const prev = verts[(i - 1 + n) % n];
  const cur = verts[i];
  const next = verts[(i + 1) % n];
  if (!prev || !cur || !next) return false;
  const cross =
    (cur.pt.x - prev.pt.x) * (next.pt.y - prev.pt.y) -
    (cur.pt.y - prev.pt.y) * (next.pt.x - prev.pt.x);
  if (cross <= 1e-9) return false;
  for (let k = 0; k < n; k += 1) {
    if (k === i || k === (i - 1 + n) % n || k === (i + 1) % n) continue;
    const vk = verts[k];
    if (!vk) continue;
    if (samePt2(vk.pt, prev.pt) || samePt2(vk.pt, cur.pt) || samePt2(vk.pt, next.pt)) continue;
    if (pointInTri2D(vk.pt, prev.pt, cur.pt, next.pt)) return false;
  }
  return true;
}

function earClip2D(ring: readonly CapVert[]): [Vec3Mm, Vec3Mm, Vec3Mm][] {
  const verts = ring.slice();
  const tris: [Vec3Mm, Vec3Mm, Vec3Mm][] = [];
  let guard = verts.length * verts.length + 10;
  while (verts.length > 3 && guard > 0) {
    guard -= 1;
    let clipped = false;
    for (let i = 0; i < verts.length; i += 1) {
      if (!isEar(verts, i)) continue;
      const prev = verts[(i - 1 + verts.length) % verts.length];
      const cur = verts[i];
      const next = verts[(i + 1) % verts.length];
      if (prev && cur && next) tris.push([prev.pt3, cur.pt3, next.pt3]);
      verts.splice(i, 1);
      clipped = true;
      break;
    }
    if (!clipped) break;
  }
  if (verts.length === 3 && verts[0] && verts[1] && verts[2]) {
    tris.push([verts[0].pt3, verts[1].pt3, verts[2].pt3]);
  }
  return tris;
}

function mergeHoleIntoOuter(outer: readonly CapVert[], hole: readonly CapVert[]): CapVert[] {
  let hIdx = 0;
  for (let i = 1; i < hole.length; i += 1) {
    const cur = hole[i];
    const best = hole[hIdx];
    if (cur && best && cur.pt.x > best.pt.x) hIdx = i;
  }
  const hp = hole[hIdx]?.pt ?? { x: 0, y: 0 };
  let oIdx = 0;
  let bestDist = Number.POSITIVE_INFINITY;
  for (let i = 0; i < outer.length; i += 1) {
    const op = outer[i]?.pt ?? { x: 0, y: 0 };
    const dx = op.x - hp.x;
    const dy = op.y - hp.y;
    const d = dx >= -1e-4 ? Math.hypot(dx, dy) : Math.hypot(dx, dy) + 1e6;
    if (d < bestDist) {
      bestDist = d;
      oIdx = i;
    }
  }
  const out: CapVert[] = [];
  for (let i = 0; i <= oIdx; i += 1) {
    const v = outer[i];
    if (v) out.push(v);
  }
  for (let i = 0; i <= hole.length; i += 1) {
    const v = hole[(hIdx + i) % hole.length];
    if (v) out.push(v);
  }
  const anchor = outer[oIdx];
  if (anchor) out.push(anchor);
  for (let i = oIdx + 1; i < outer.length; i += 1) {
    const v = outer[i];
    if (v) out.push(v);
  }
  return out;
}

export function quantPt3(p: Vec3Mm): string {
  const q = (v: number) => {
    const r = Math.round(v * 1e3);
    return r === 0 ? 0 : r;
  };
  return `${String(q(p.x))}:${String(q(p.y))}:${String(q(p.z))}`;
}

function chainSegmentsToLoops(
  segs: readonly Seg3[],
  origin: Vec3Mm,
  u: Vec3,
  v: Vec3,
): CapVert[][] {
  const unused = segs.map((s) => ({
    a: s.a,
    b: s.b,
    ka: quantPt3(s.a),
    kb: quantPt3(s.b),
    used: false,
  }));
  const loops: CapVert[][] = [];
  for (const first of unused) {
    if (first.used || first.ka === first.kb) continue;
    first.used = true;
    const chain: Vec3Mm[] = [first.a, first.b];
    let curKey = first.kb;
    let moved = true;
    while (moved && curKey !== first.ka) {
      moved = false;
      for (const s of unused) {
        if (s.used) continue;
        if (s.ka === curKey) {
          s.used = true;
          chain.push(s.b);
          curKey = s.kb;
          moved = true;
          break;
        }
        if (s.kb === curKey) {
          s.used = true;
          chain.push(s.a);
          curKey = s.ka;
          moved = true;
          break;
        }
      }
    }
    if (chain.length >= 4 && curKey === first.ka) {
      chain.pop();
      loops.push(chain.map((pt3) => ({ pt: projectTo2D(pt3, origin, u, v), pt3 })));
    }
  }
  return loops;
}

/** Triangulates planar cut loops while preserving inner holes (for hollow collars/tubes). */
export function buildPlanarCapTriangles(
  segs: readonly Seg3[],
  origin: Vec3Mm,
  normal: Vec3,
): [Vec3Mm, Vec3Mm, Vec3Mm][] {
  const { u, v } = buildPlaneBasis(normal);
  const rawLoops = chainSegmentsToLoops(segs, origin, u, v);
  if (rawLoops.length === 0) return [];
  const entries = rawLoops
    .map((loop) => {
      const area = polyArea2D(loop.map((l) => l.pt));
      return { loop, absArea: Math.abs(area), area };
    })
    .sort((a, b) => b.absArea - a.absArea);

  const outers: { loop: CapVert[]; holes: CapVert[][] }[] = [];
  for (const e of entries) {
    const sample = e.loop[0]?.pt;
    if (!sample) continue;
    const parent = outers.find((o) =>
      pointInPoly2D(
        sample,
        o.loop.map((x) => x.pt),
      ),
    );
    if (parent) parent.holes.push(e.area > 0 ? e.loop.slice().reverse() : e.loop);
    else outers.push({ loop: e.area < 0 ? e.loop.slice().reverse() : e.loop, holes: [] });
  }

  const tris: [Vec3Mm, Vec3Mm, Vec3Mm][] = [];
  for (const o of outers) {
    let poly = o.loop.slice();
    const sortedHoles = o.holes.slice().sort((h1, h2) => {
      const m1 = Math.max(...h1.map((x) => x.pt.x));
      const m2 = Math.max(...h2.map((x) => x.pt.x));
      return m2 - m1;
    });
    for (const hole of sortedHoles) poly = mergeHoleIntoOuter(poly, hole);
    tris.push(...earClip2D(poly));
  }
  return tris;
}

function computeTopologyVolumeAndOrient(positions: Float32Array, indices: Uint32Array) {
  const counts = new Map<string, number>();
  let vol = 0;
  const addEdge = (u: number, v: number) => {
    const k = u < v ? `${String(u)}:${String(v)}` : `${String(v)}:${String(u)}`;
    counts.set(k, (counts.get(k) ?? 0) + 1);
  };
  for (let i = 0; i + 2 < indices.length; i += 3) {
    const a = indices[i] ?? 0;
    const b = indices[i + 1] ?? 0;
    const c = indices[i + 2] ?? 0;
    addEdge(a, b);
    addEdge(b, c);
    addEdge(c, a);
    const ax = positions[a * 3] ?? 0;
    const ay = positions[a * 3 + 1] ?? 0;
    const az = positions[a * 3 + 2] ?? 0;
    const bx = positions[b * 3] ?? 0;
    const by = positions[b * 3 + 1] ?? 0;
    const bz = positions[b * 3 + 2] ?? 0;
    const cx = positions[c * 3] ?? 0;
    const cy = positions[c * 3 + 1] ?? 0;
    const cz = positions[c * 3 + 2] ?? 0;
    vol += (ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)) / 6;
  }
  if (vol < 0) {
    for (let i = 0; i + 2 < indices.length; i += 3) {
      const tmp = indices[i + 1] ?? 0;
      indices[i + 1] = indices[i + 2] ?? 0;
      indices[i + 2] = tmp;
    }
    vol = -vol;
  }
  let boundary = 0;
  let nonManifold = 0;
  for (const c of counts.values()) {
    if (c === 1) boundary += 1;
    else if (c > 2) nonManifold += 1;
  }
  return { vol, boundary, nonManifold };
}

function computeHalfNormals(positions: Float32Array, indices: Uint32Array): Float32Array {
  const normals = new Float32Array(positions.length);
  for (let i = 0; i + 2 < indices.length; i += 3) {
    const a = indices[i] ?? 0;
    const b = indices[i + 1] ?? 0;
    const c = indices[i + 2] ?? 0;
    const ax = (positions[b * 3] ?? 0) - (positions[a * 3] ?? 0);
    const ay = (positions[b * 3 + 1] ?? 0) - (positions[a * 3 + 1] ?? 0);
    const az = (positions[b * 3 + 2] ?? 0) - (positions[a * 3 + 2] ?? 0);
    const bx = (positions[c * 3] ?? 0) - (positions[a * 3] ?? 0);
    const by = (positions[c * 3 + 1] ?? 0) - (positions[a * 3 + 1] ?? 0);
    const bz = (positions[c * 3 + 2] ?? 0) - (positions[a * 3 + 2] ?? 0);
    const nx = ay * bz - az * by;
    const ny = az * bx - ax * bz;
    const nz = ax * by - ay * bx;
    for (const vi of [a, b, c]) {
      normals[vi * 3] = (normals[vi * 3] ?? 0) + nx;
      normals[vi * 3 + 1] = (normals[vi * 3 + 1] ?? 0) + ny;
      normals[vi * 3 + 2] = (normals[vi * 3 + 2] ?? 0) + nz;
    }
  }
  for (let i = 0; i + 2 < normals.length; i += 3) {
    const l = Math.hypot(normals[i] ?? 0, normals[i + 1] ?? 0, normals[i + 2] ?? 0);
    if (l > 1e-12) {
      normals[i] = (normals[i] ?? 0) / l;
      normals[i + 1] = (normals[i + 1] ?? 0) / l;
      normals[i + 2] = (normals[i + 2] ?? 0) / l;
    } else normals[i + 2] = 1;
  }
  return normals;
}

/** Welds triangles into an indexed, outward-oriented half-mesh with topology stats. */
export function finalizeHalfMesh(
  tris: readonly [Vec3Mm, Vec3Mm, Vec3Mm][],
): MeshSplitHalfResult | null {
  if (tris.length < 4) return null;
  const map = new Map<string, number>();
  const posArr: number[] = [];
  const idxArr: number[] = [];
  const intern = (p: Vec3Mm): number => {
    const k = quantPt3(p);
    const hit = map.get(k);
    if (hit !== undefined) return hit;
    const id = posArr.length / 3;
    posArr.push(p.x, p.y, p.z);
    map.set(k, id);
    return id;
  };
  for (const [a, b, c] of tris) {
    const ia = intern(a);
    const ib = intern(b);
    const ic = intern(c);
    if (ia !== ib && ib !== ic && ia !== ic) idxArr.push(ia, ib, ic);
  }
  if (idxArr.length < 12) return null;
  const positions = new Float32Array(posArr);
  const indices = new Uint32Array(idxArr);
  const topo = computeTopologyVolumeAndOrient(positions, indices);
  return {
    mesh: { positions, indices, normals: computeHalfNormals(positions, indices) },
    watertight: topo.boundary === 0 && topo.nonManifold === 0 && topo.vol > 0,
    boundaryEdgeCount: topo.boundary,
    nonManifoldEdgeCount: topo.nonManifold,
    volumeMm3: topo.vol,
  };
}
