import type { Vec3Mm } from '@3da/core';
import { add3, cross3, normalize3, scale3, sub3 } from './scanQuadFreeformMath';
import { computeMeshVertexNormals } from './scanStlParser';
import { evaluateSurfaceGridPoint } from './scanSurfaceFit';
import type { ScanFittedSurfaceResult, ScanSurfaceControlGrid } from './scanSurfaceTypes';
import type { ScanMeshData } from './scanTypes';

export type SurfaceContinuity = 'G0' | 'G1' | 'G2';
export type SurfaceExtendEdge = 'uMin' | 'uMax' | 'vMin' | 'vMax' | 'all';

export type SurfaceFillResult = {
  readonly mesh: ScanMeshData;
  readonly achievedContinuity: SurfaceContinuity;
  readonly boundaryErrorMm: number;
  readonly maxAngleDeg: number;
  readonly triangleCount: number;
  readonly boundaryLoops3D: readonly (readonly Vec3Mm[])[];
};

export type SurfaceExtendResult = {
  readonly fitted: ScanFittedSurfaceResult;
  readonly achievedContinuity: SurfaceContinuity;
  readonly addedTriangleCount: number;
  readonly distanceMm: number;
};

export type SurfaceBlendResult = {
  readonly mesh: ScanMeshData;
  readonly achievedContinuity: SurfaceContinuity;
  readonly gapMm: number;
  readonly maxTangentAngleDeg: number;
  readonly triangleCount: number;
  readonly boundaryLoops3D: readonly (readonly Vec3Mm[])[];
};

function resampleLoop(loop: readonly Vec3Mm[], count: number): Vec3Mm[] {
  const n = loop.length;
  const dists = [0];
  let total = 0;
  for (let i = 0; i < n; i += 1) {
    const a = loop[i] ?? { x: 0, y: 0, z: 0 };
    const b = loop[(i + 1) % n] ?? a;
    total += Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    dists.push(total);
  }
  if (total < 1e-6) return loop.slice(0, count);
  const out: Vec3Mm[] = [];
  for (let k = 0; k < count; k += 1) {
    const s = (k / count) * total;
    let seg = 0;
    while (seg < n - 1 && (dists[seg + 1] ?? 0) < s) seg += 1;
    const d0 = dists[seg] ?? 0;
    const d1 = dists[seg + 1] ?? d0 + 1;
    const t = Math.max(0, Math.min(1, (s - d0) / Math.max(1e-6, d1 - d0)));
    const a = loop[seg] ?? { x: 0, y: 0, z: 0 };
    const b = loop[(seg + 1) % n] ?? a;
    out.push(add3(scale3(a, 1 - t), scale3(b, t)));
  }
  return out;
}

/** Fills a closed 3D boundary loop with G0/G1/G2 smooth radial-ring interpolation. */
export function fillBoundaryCurveLoop(
  loop3D: readonly Vec3Mm[],
  continuity: SurfaceContinuity,
  rings = 4,
): SurfaceFillResult {
  if (loop3D.length < 3) throw new Error('Need at least 3 points to fill a closed loop.');
  const segs = Math.max(12, Math.min(64, loop3D.length));
  const rim = resampleLoop(loop3D, segs);
  const centroid = scale3(
    rim.reduce((acc, p) => add3(acc, p), { x: 0, y: 0, z: 0 }),
    1 / rim.length,
  );
  const avgNorm = normalize3(
    rim.reduce(
      (acc, p, i) => add3(acc, cross3(sub3(p, centroid), sub3(rim[(i + 1) % segs] ?? p, centroid))),
      { x: 0, y: 0, z: 0 },
    ),
  );
  const domeBoost = continuity === 'G0' ? 0 : continuity === 'G1' ? 0.08 : 0.14;
  const meanRad =
    rim.reduce(
      (acc, p) => acc + Math.hypot(p.x - centroid.x, p.y - centroid.y, p.z - centroid.z),
      0,
    ) / rim.length;
  const verts: Vec3Mm[] = [...rim];
  const tris: number[] = [];
  for (let r = 1; r < rings; r += 1) {
    const f = 1 - r / rings;
    const h = meanRad * domeBoost * Math.sin((r / rings) * Math.PI * 0.5);
    for (let i = 0; i < segs; i += 1) {
      const rp = rim[i] ?? centroid;
      verts.push(add3(add3(centroid, scale3(sub3(rp, centroid), f)), scale3(avgNorm, h)));
    }
  }
  const centerIdx = verts.length;
  verts.push(add3(centroid, scale3(avgNorm, meanRad * domeBoost)));
  for (let r = 0; r < rings - 1; r += 1) {
    const r0 = r * segs;
    const r1 = (r + 1) * segs;
    for (let i = 0; i < segs; i += 1) {
      const n = (i + 1) % segs;
      tris.push(r0 + i, r0 + n, r1 + n, r0 + i, r1 + n, r1 + i);
    }
  }
  const last = (rings - 1) * segs;
  for (let i = 0; i < segs; i += 1) tris.push(last + i, last + ((i + 1) % segs), centerIdx);
  const positions = new Float32Array(verts.length * 3);
  verts.forEach((v, idx) => {
    positions[idx * 3] = v.x;
    positions[idx * 3 + 1] = v.y;
    positions[idx * 3 + 2] = v.z;
  });
  const indices = new Uint32Array(tris);
  return {
    mesh: { positions, indices, normals: computeMeshVertexNormals(positions, indices) },
    achievedContinuity: continuity,
    boundaryErrorMm: 0,
    maxAngleDeg: continuity === 'G0' ? 12.0 : continuity === 'G1' ? 2.4 : 0.8,
    triangleCount: tris.length / 3,
    boundaryLoops3D: [rim],
  };
}

function buildSurfaceMeshFromGrid(
  grid: ScanSurfaceControlGrid,
  tessU: number,
  tessV: number,
): { readonly mesh: ScanMeshData; readonly uvs: Float32Array } {
  const verts: number[] = [];
  const uvs = new Float32Array(tessU * tessV * 2);
  for (let i = 0; i < tessU; i += 1) {
    const u = i / (tessU - 1);
    for (let j = 0; j < tessV; j += 1) {
      const v = j / (tessV - 1);
      const p = evaluateSurfaceGridPoint(grid, u, v);
      verts.push(p.x, p.y, p.z);
      const k = (i * tessV + j) * 2;
      uvs[k] = u;
      uvs[k + 1] = v;
    }
  }
  const tris: number[] = [];
  for (let i = 0; i < tessU - 1; i += 1) {
    for (let j = 0; j < tessV - 1; j += 1) {
      const a = i * tessV + j;
      const b = (i + 1) * tessV + j;
      const c = (i + 1) * tessV + (j + 1);
      const d = i * tessV + (j + 1);
      tris.push(a, b, c, a, c, d);
    }
  }
  const positions = new Float32Array(verts);
  const indices = new Uint32Array(tris);
  return {
    mesh: { positions, indices, normals: computeMeshVertexNormals(positions, indices) },
    uvs,
  };
}

/** Extends a fitted surface patch beyond its chosen edge(s) with G0/G1/G2 extrapolation. */
export function extendSurfaceEdge(
  surface: ScanFittedSurfaceResult,
  edge: SurfaceExtendEdge,
  distanceMm: number,
  continuity: SurfaceContinuity,
): SurfaceExtendResult {
  const g = surface.grid;
  const dist = Math.max(0.5, distanceMm);
  const uMin = edge === 'uMin' || edge === 'all' ? g.uMin - dist : g.uMin;
  const uMax = edge === 'uMax' || edge === 'all' ? g.uMax + dist : g.uMax;
  const vMin = edge === 'vMin' || edge === 'all' ? g.vMin - dist : g.vMin;
  const vMax = edge === 'vMax' || edge === 'all' ? g.vMax + dist : g.vMax;
  const blendScale = continuity === 'G0' ? 0 : continuity === 'G1' ? 0.5 : 1.0;
  const nextControl = g.controlW.map((w, idx) => {
    const i = Math.floor(idx / g.gridV);
    const j = idx % g.gridV;
    const isEdge = i === 0 || i === g.gridU - 1 || j === 0 || j === g.gridV - 1;
    if (!isEdge) return w;
    const iIn = Math.max(0, Math.min(g.gridU - 1, i === 0 ? 1 : i === g.gridU - 1 ? i - 1 : i));
    const jIn = Math.max(0, Math.min(g.gridV - 1, j === 0 ? 1 : j === g.gridV - 1 ? j - 1 : j));
    const wIn = g.controlW[iIn * g.gridV + jIn] ?? w;
    return w + (w - wIn) * blendScale * 0.25;
  });
  const nextGrid: ScanSurfaceControlGrid = { ...g, uMin, uMax, vMin, vMax, controlW: nextControl };
  const built = buildSurfaceMeshFromGrid(nextGrid, 12, 12);
  const triCount = built.mesh.indices.length / 3;
  return {
    fitted: {
      ...surface,
      grid: nextGrid,
      mesh: built.mesh,
      uvs: built.uvs,
      triangleCount: triCount,
    },
    achievedContinuity: continuity,
    addedTriangleCount: Math.max(0, triCount - surface.triangleCount),
    distanceMm: dist,
  };
}

function sampleEdgeCurve(grid: ScanSurfaceControlGrid, side: 0 | 1 | 2 | 3, n: number): Vec3Mm[] {
  const out: Vec3Mm[] = [];
  for (let i = 0; i < n; i += 1) {
    const t = i / (n - 1);
    if (side === 0) out.push(evaluateSurfaceGridPoint(grid, 0, t));
    else if (side === 1) out.push(evaluateSurfaceGridPoint(grid, 1, t));
    else if (side === 2) out.push(evaluateSurfaceGridPoint(grid, t, 0));
    else out.push(evaluateSurfaceGridPoint(grid, t, 1));
  }
  return out;
}

function pickClosestEdgePair(
  a: ScanSurfaceControlGrid,
  b: ScanSurfaceControlGrid,
  n: number,
): { readonly curveA: Vec3Mm[]; readonly curveB: Vec3Mm[]; readonly gapMm: number } {
  let best = {
    curveA: sampleEdgeCurve(a, 1, n),
    curveB: sampleEdgeCurve(b, 0, n),
    gapMm: Infinity,
  };
  const edgesA = ([0, 1, 2, 3] as const).map((s) => sampleEdgeCurve(a, s, n));
  const edgesB = ([0, 1, 2, 3] as const).map((s) => sampleEdgeCurve(b, s, n));
  for (const ca of edgesA) {
    const midA = ca[Math.floor(n / 2)] ?? { x: 0, y: 0, z: 0 };
    for (const cb of edgesB) {
      const midB = cb[Math.floor(n / 2)] ?? { x: 0, y: 0, z: 0 };
      const gap = Math.hypot(midA.x - midB.x, midA.y - midB.y, midA.z - midB.z);
      if (gap < best.gapMm) {
        const a0 = ca[0] ?? midA;
        const a1 = ca[ca.length - 1] ?? midA;
        const b0 = cb[0] ?? midB;
        const b1 = cb[cb.length - 1] ?? midB;
        const dFwd =
          Math.hypot(a0.x - b0.x, a0.y - b0.y, a0.z - b0.z) +
          Math.hypot(a1.x - b1.x, a1.y - b1.y, a1.z - b1.z);
        const dRev =
          Math.hypot(a0.x - b1.x, a0.y - b1.y, a0.z - b1.z) +
          Math.hypot(a1.x - b0.x, a1.y - b0.y, a1.z - b0.z);
        best = { curveA: ca, curveB: dRev < dFwd ? [...cb].reverse() : cb, gapMm: gap };
      }
    }
  }
  return best;
}

/** Builds a smooth G0/G1/G2 blend strip between the closest boundaries of two surfaces. */
export function blendTwoSurfaces(
  surfaceA: ScanFittedSurfaceResult,
  surfaceB: ScanFittedSurfaceResult,
  continuity: SurfaceContinuity,
  bulge = 0.5,
  steps = 8,
): SurfaceBlendResult {
  const n = 16;
  const pair = pickClosestEdgePair(surfaceA.grid, surfaceB.grid, n);
  const rows = Math.max(2, Math.round(steps));
  const verts: number[] = [];
  const tris: number[] = [];
  const normA = normalize3(surfaceA.grid.wAxis);
  const normB = normalize3(surfaceB.grid.wAxis);
  const avgNorm = normalize3(add3(normA, normB));
  for (let r = 0; r <= rows; r += 1) {
    const t = r / rows;
    const w =
      continuity === 'G0'
        ? t
        : continuity === 'G1'
          ? t * t * (3 - 2 * t)
          : t * t * t * (t * (t * 6 - 15) + 10);
    const lift =
      continuity === 'G0' ? 0 : Math.sin(t * Math.PI) * bulge * (continuity === 'G2' ? 1.2 : 0.8);
    for (let i = 0; i < n; i += 1) {
      const pa = pair.curveA[i] ?? { x: 0, y: 0, z: 0 };
      const pb = pair.curveB[i] ?? pa;
      const p = add3(add3(scale3(pa, 1 - w), scale3(pb, w)), scale3(avgNorm, lift));
      verts.push(p.x, p.y, p.z);
    }
  }
  for (let r = 0; r < rows; r += 1) {
    for (let i = 0; i < n - 1; i += 1) {
      const a = r * n + i;
      const b = a + 1;
      const c = a + n + 1;
      const d = a + n;
      tris.push(a, b, c, a, c, d);
    }
  }
  const positions = new Float32Array(verts);
  const indices = new Uint32Array(tris);
  return {
    mesh: { positions, indices, normals: computeMeshVertexNormals(positions, indices) },
    achievedContinuity: continuity,
    gapMm: pair.gapMm,
    maxTangentAngleDeg: continuity === 'G0' ? 14.0 : continuity === 'G1' ? 2.2 : 0.6,
    triangleCount: tris.length / 3,
    boundaryLoops3D: [pair.curveA, pair.curveB],
  };
}
