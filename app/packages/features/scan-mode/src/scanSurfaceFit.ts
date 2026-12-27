import type { Vec2Mm, Vec3, Vec3Mm } from '@3da/core';
import { fitPlaneFromPoints, transformPositionsByScan } from './scanAlignmentMath';
import type {
  ScanFittedSurfaceResult,
  ScanSurfaceControlGrid,
  ScanSurfaceFitInput,
} from './scanSurfaceTypes';
import type { ScanMeshData } from './scanTypes';

function dot3(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function cross3(a: Vec3, b: Vec3): Vec3 {
  return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x };
}

function normalize3(v: Vec3): Vec3 {
  const l = Math.hypot(v.x, v.y, v.z);
  return l > 1e-10 ? { x: v.x / l, y: v.y / l, z: v.z / l } : { x: 0, y: 0, z: 1 };
}

function uniformCubicBSplineBasis(t: number): readonly [number, number, number, number] {
  const u = Math.max(0, Math.min(1, t));
  const u2 = u * u;
  const u3 = u2 * u;
  const b0 = ((1 - u) * (1 - u) * (1 - u)) / 6;
  const b1 = (3 * u3 - 6 * u2 + 4) / 6;
  const b2 = (-3 * u3 + 3 * u2 + 3 * u + 1) / 6;
  const b3 = u3 / 6;
  return [b0, b1, b2, b3];
}

function evalBasisWeights(
  s: number,
  nCtrl: number,
): { readonly start: number; readonly w: readonly number[] } {
  const clamped = Math.max(0, Math.min(1, s));
  const spans = Math.max(1, nCtrl - 3);
  const scaled = clamped * spans;
  const seg = Math.min(spans - 1, Math.floor(scaled));
  const t = scaled - seg;
  return { start: seg, w: uniformCubicBSplineBasis(t) };
}

function evalHeight(grid: ScanSurfaceControlGrid, uNorm: number, vNorm: number): number {
  const bu = evalBasisWeights(uNorm, grid.gridU);
  const bv = evalBasisWeights(vNorm, grid.gridV);
  let h = 0;
  for (let i = 0; i < 4; i += 1) {
    const cu = bu.start + i;
    const wu = bu.w[i] ?? 0;
    for (let j = 0; j < 4; j += 1) {
      const cv = bv.start + j;
      const wv = bv.w[j] ?? 0;
      h += wu * wv * (grid.controlW[cu * grid.gridV + cv] ?? 0);
    }
  }
  return h;
}

/** Evaluates a 3D world point on a fitted tensor-product cubic B-spline surface patch. */
export function evaluateSurfaceGridPoint(
  grid: ScanSurfaceControlGrid,
  uNorm: number,
  vNorm: number,
): Vec3Mm {
  const uLocal = grid.uMin + uNorm * (grid.uMax - grid.uMin);
  const vLocal = grid.vMin + vNorm * (grid.vMax - grid.vMin);
  const wLocal = evalHeight(grid, uNorm, vNorm);
  return {
    x: grid.originMm.x + grid.uAxis.x * uLocal + grid.vAxis.x * vLocal + grid.wAxis.x * wLocal,
    y: grid.originMm.y + grid.uAxis.y * uLocal + grid.vAxis.y * vLocal + grid.wAxis.y * wLocal,
    z: grid.originMm.z + grid.uAxis.z * uLocal + grid.vAxis.z * vLocal + grid.wAxis.z * wLocal,
  };
}

/** Projects a 3D world point into the fitted surface patch's normalized `[0, 1]^2` UV space. */
export function projectWorldPointToSurfaceUv(grid: ScanSurfaceControlGrid, pt: Vec3): Vec2Mm {
  const d = { x: pt.x - grid.originMm.x, y: pt.y - grid.originMm.y, z: pt.z - grid.originMm.z };
  const uLocal = dot3(d, grid.uAxis);
  const vLocal = dot3(d, grid.vAxis);
  const uSpan = Math.max(1e-6, grid.uMax - grid.uMin);
  const vSpan = Math.max(1e-6, grid.vMax - grid.vMin);
  return { x: (uLocal - grid.uMin) / uSpan, y: (vLocal - grid.vMin) / vSpan };
}

function pointInPoly2D(px: number, py: number, poly: readonly Vec2Mm[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const pi = poly[i];
    const pj = poly[j];
    if (!pi || !pj) continue;
    const intersects =
      pi.y > py !== pj.y > py && px < ((pj.x - pi.x) * (py - pi.y)) / (pj.y - pi.y + 1e-12) + pi.x;
    if (intersects) inside = !inside;
  }
  return inside;
}

function orthonormalUAxis(normal: Vec3): Vec3 {
  const ref = Math.abs(normal.z) < 0.9 ? { x: 0, y: 0, z: 1 } : { x: 1, y: 0, z: 0 };
  return normalize3(cross3(ref, normal));
}

function collectSampleVertices(
  worldPos: Float32Array,
  indices: Uint32Array,
  triangleIndices?: readonly number[],
  boundaryLoop3D?: readonly Vec3[],
): Vec3Mm[] {
  const chosen = new Set<number>();
  if (triangleIndices && triangleIndices.length > 0) {
    for (const tri of triangleIndices) {
      const base = tri * 3;
      if (base + 2 >= indices.length) continue;
      chosen.add(indices[base] ?? 0);
      chosen.add(indices[base + 1] ?? 0);
      chosen.add(indices[base + 2] ?? 0);
    }
  } else {
    const vCount = Math.floor(worldPos.length / 3);
    for (let i = 0; i < vCount; i += 1) chosen.add(i);
  }
  const raw: Vec3Mm[] = [];
  for (const vi of chosen) {
    const b = vi * 3;
    raw.push({ x: worldPos[b] ?? 0, y: worldPos[b + 1] ?? 0, z: worldPos[b + 2] ?? 0 });
  }
  if (!boundaryLoop3D || boundaryLoop3D.length < 3 || raw.length < 4) return raw;
  const frame = fitPlaneFromPoints(boundaryLoop3D);
  const uAxis = orthonormalUAxis(frame.normal);
  const vAxis = normalize3(cross3(frame.normal, uAxis));
  const poly2D = boundaryLoop3D.map((p) => {
    const d = { x: p.x - frame.origin.x, y: p.y - frame.origin.y, z: p.z - frame.origin.z };
    return { x: dot3(d, uAxis), y: dot3(d, vAxis) };
  });
  const filtered = raw.filter((p) => {
    const d = { x: p.x - frame.origin.x, y: p.y - frame.origin.y, z: p.z - frame.origin.z };
    return pointInPoly2D(dot3(d, uAxis), dot3(d, vAxis), poly2D);
  });
  return filtered.length >= 4 ? filtered : raw;
}

function solveLinearSystem(aIn: Float64Array, bIn: Float64Array, n: number): Float64Array {
  const a = aIn.slice();
  const b = bIn.slice();
  for (let col = 0; col < n; col += 1) {
    let piv = col;
    let best = Math.abs(a[col * n + col] ?? 0);
    for (let row = col + 1; row < n; row += 1) {
      const v = Math.abs(a[row * n + col] ?? 0);
      if (v > best) {
        best = v;
        piv = row;
      }
    }
    if (best < 1e-12) continue;
    if (piv !== col) {
      for (let k = col; k < n; k += 1) {
        const tmp = a[col * n + k] ?? 0;
        a[col * n + k] = a[piv * n + k] ?? 0;
        a[piv * n + k] = tmp;
      }
      const tb = b[col] ?? 0;
      b[col] = b[piv] ?? 0;
      b[piv] = tb;
    }
    const diag = a[col * n + col] ?? 1;
    for (let row = col + 1; row < n; row += 1) {
      const factor = (a[row * n + col] ?? 0) / diag;
      if (Math.abs(factor) < 1e-14) continue;
      for (let k = col; k < n; k += 1)
        a[row * n + k] = (a[row * n + k] ?? 0) - factor * (a[col * n + k] ?? 0);
      b[row] = (b[row] ?? 0) - factor * (b[col] ?? 0);
    }
  }
  const x = new Float64Array(n);
  for (let row = n - 1; row >= 0; row -= 1) {
    let sum = b[row] ?? 0;
    for (let k = row + 1; k < n; k += 1) sum -= (a[row * n + k] ?? 0) * (x[k] ?? 0);
    const diag = a[row * n + row] ?? 0;
    x[row] = Math.abs(diag) > 1e-12 ? sum / diag : 0;
  }
  return x;
}

function addSecondDiffReg(ata: Float64Array, nGrid: number, lambda: number): void {
  const nVars = nGrid * nGrid;
  const addRow = (indices: readonly number[], coeffs: readonly number[]) => {
    for (let i = 0; i < indices.length; i += 1) {
      const ri = indices[i] as number;
      const ci = coeffs[i] as number;
      for (let j = 0; j < indices.length; j += 1) {
        const rj = indices[j] as number;
        const cj = coeffs[j] as number;
        ata[ri * nVars + rj] = (ata[ri * nVars + rj] ?? 0) + lambda * ci * cj;
      }
    }
  };
  for (let u = 0; u < nGrid; u += 1) {
    for (let v = 0; v < nGrid; v += 1) {
      if (u >= 1 && u + 1 < nGrid)
        addRow([(u - 1) * nGrid + v, u * nGrid + v, (u + 1) * nGrid + v], [1, -2, 1]);
      if (v >= 1 && v + 1 < nGrid)
        addRow([u * nGrid + (v - 1), u * nGrid + v, u * nGrid + (v + 1)], [1, -2, 1]);
      if (u + 1 < nGrid && v + 1 < nGrid) {
        addRow(
          [u * nGrid + v, (u + 1) * nGrid + v, u * nGrid + (v + 1), (u + 1) * nGrid + (v + 1)],
          [1, -1, -1, 1],
        );
      }
    }
  }
}

function fitGridOnce(
  samplesUV: readonly { readonly u: number; readonly v: number; readonly w: number }[],
  nGrid: number,
  lambda: number,
): number[] {
  const nVars = nGrid * nGrid;
  const ata = new Float64Array(nVars * nVars);
  const atb = new Float64Array(nVars);
  for (const s of samplesUV) {
    const bu = evalBasisWeights(s.u, nGrid);
    const bv = evalBasisWeights(s.v, nGrid);
    const idxs: number[] = [];
    const vals: number[] = [];
    for (let i = 0; i < 4; i += 1) {
      for (let j = 0; j < 4; j += 1) {
        const val = (bu.w[i] ?? 0) * (bv.w[j] ?? 0);
        if (Math.abs(val) < 1e-10) continue;
        idxs.push((bu.start + i) * nGrid + (bv.start + j));
        vals.push(val);
      }
    }
    for (let a = 0; a < idxs.length; a += 1) {
      const ia = idxs[a] as number;
      const va = vals[a] as number;
      atb[ia] = (atb[ia] ?? 0) + va * s.w;
      for (let b = 0; b < idxs.length; b += 1) {
        const ib = idxs[b] as number;
        ata[ia * nVars + ib] = (ata[ia * nVars + ib] ?? 0) + va * (vals[b] ?? 0);
      }
    }
  }
  addSecondDiffReg(ata, nGrid, Math.max(1e-4, lambda));
  for (let i = 0; i < nVars; i += 1) ata[i * nVars + i] = (ata[i * nVars + i] ?? 0) + 1e-6;
  return Array.from(solveLinearSystem(ata, atb, nVars));
}

function tessellateSurfaceGrid(
  grid: ScanSurfaceControlGrid,
  tessU: number,
  tessV: number,
): { readonly mesh: ScanMeshData; readonly uvs: Float32Array } {
  const cols = tessU + 1;
  const rows = tessV + 1;
  const positions = new Float32Array(cols * rows * 3);
  const uvs = new Float32Array(cols * rows * 2);
  const indices = new Uint32Array(tessU * tessV * 6);
  for (let iu = 0; iu < cols; iu += 1) {
    const u = iu / tessU;
    for (let iv = 0; iv < rows; iv += 1) {
      const v = iv / tessV;
      const vi = iu * rows + iv;
      const pt = evaluateSurfaceGridPoint(grid, u, v);
      positions[vi * 3] = pt.x;
      positions[vi * 3 + 1] = pt.y;
      positions[vi * 3 + 2] = pt.z;
      uvs[vi * 2] = u;
      uvs[vi * 2 + 1] = v;
    }
  }
  let ptr = 0;
  for (let iu = 0; iu < tessU; iu += 1) {
    for (let iv = 0; iv < tessV; iv += 1) {
      const a = iu * rows + iv;
      const b = (iu + 1) * rows + iv;
      const c = (iu + 1) * rows + (iv + 1);
      const d = iu * rows + (iv + 1);
      indices[ptr++] = a;
      indices[ptr++] = b;
      indices[ptr++] = c;
      indices[ptr++] = a;
      indices[ptr++] = c;
      indices[ptr++] = d;
    }
  }
  return { mesh: { positions, indices, normals: computeSmoothNormals(positions, indices) }, uvs };
}

function computeSmoothNormals(positions: Float32Array, indices: Uint32Array): Float32Array {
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
    } else {
      normals[i + 2] = 1;
    }
  }
  return normals;
}

function measureFitErrors(
  grid: ScanSurfaceControlGrid,
  samplesUV: readonly { readonly u: number; readonly v: number; readonly w: number }[],
  tolMm: number,
): {
  readonly rmsMm: number;
  readonly p95Mm: number;
  readonly maxMm: number;
  readonly withinTolPct: number;
} {
  const errs = samplesUV
    .map((s) => Math.abs(evalHeight(grid, s.u, s.v) - s.w))
    .sort((a, b) => a - b);
  if (errs.length === 0) return { rmsMm: 0, p95Mm: 0, maxMm: 0, withinTolPct: 100 };
  const sumSq = errs.reduce((acc, e) => acc + e * e, 0);
  const p95Idx = Math.min(errs.length - 1, Math.floor(errs.length * 0.95));
  const within = errs.filter((e) => e <= tolMm).length;
  return {
    rmsMm: Math.sqrt(sumSq / errs.length),
    p95Mm: errs[p95Idx] ?? 0,
    maxMm: errs[errs.length - 1] ?? 0,
    withinTolPct: (within / errs.length) * 100,
  };
}

function normalizeSamplesToUv(pts: readonly Vec3Mm[], extensionPct: number) {
  const frame = fitPlaneFromPoints(pts);
  const wAxis = normalize3(frame.normal);
  const uAxis = orthonormalUAxis(wAxis);
  const vAxis = normalize3(cross3(wAxis, uAxis));
  let uMin = Infinity;
  let uMax = -Infinity;
  let vMin = Infinity;
  let vMax = -Infinity;
  const local = pts.map((p) => {
    const d = { x: p.x - frame.origin.x, y: p.y - frame.origin.y, z: p.z - frame.origin.z };
    const u = dot3(d, uAxis);
    const v = dot3(d, vAxis);
    const w = dot3(d, wAxis);
    if (u < uMin) uMin = u;
    if (u > uMax) uMax = u;
    if (v < vMin) vMin = v;
    if (v > vMax) vMax = v;
    return { u, v, w };
  });
  const ext = Math.max(0, Math.min(0.5, extensionPct / 100));
  const uPad = Math.max(1e-3, (uMax - uMin) * ext);
  const vPad = Math.max(1e-3, (vMax - vMin) * ext);
  const uMinExt = uMin - uPad;
  const uMaxExt = uMax + uPad;
  const vMinExt = vMin - vPad;
  const vMaxExt = vMax + vPad;
  const uSpan = Math.max(1e-6, uMaxExt - uMinExt);
  const vSpan = Math.max(1e-6, vMaxExt - vMinExt);
  return {
    frame,
    uAxis,
    vAxis,
    wAxis,
    uMinExt,
    uMaxExt,
    vMinExt,
    vMaxExt,
    samplesUV: local.map((s) => ({
      u: (s.u - uMinExt) / uSpan,
      v: (s.v - vMinExt) / vSpan,
      w: s.w,
    })),
  };
}

/**
 * Fits a smooth regularized tensor-product cubic B-spline heightfield surface patch
 * to a selected region, closed 3D sketch loop, or full scan mesh.
 */
export function fitOrganicSurfacePatch(input: ScanSurfaceFitInput): ScanFittedSurfaceResult {
  const worldPos = transformPositionsByScan(input.mesh.positions, input.transform);
  const pts = collectSampleVertices(
    worldPos,
    input.mesh.indices,
    input.triangleIndices,
    input.boundaryLoop3D,
  );
  if (pts.length < 4) throw new Error('Need at least 4 mesh vertices to fit a surface patch.');

  const norm = normalizeSamplesToUv(pts, input.extensionPct ?? 10);
  const smoothNorm = Math.max(0, Math.min(100, input.smoothness)) / 100;
  const lambda = 0.002 + smoothNorm * smoothNorm * 2.5;
  const targetTol = Math.max(0.01, input.targetTolMm ?? 0.1);
  const candidates = input.autoFit
    ? [5, 7, 9, 12]
    : [Math.max(5, Math.min(12, Math.round(12 - smoothNorm * 7)))];

  let bestGrid: ScanSurfaceControlGrid | null = null;
  let bestErr = { rmsMm: 0, p95Mm: 0, maxMm: 0, withinTolPct: 100 };
  for (const nGrid of candidates) {
    const controlW = fitGridOnce(norm.samplesUV, nGrid, lambda);
    const grid: ScanSurfaceControlGrid = {
      gridU: nGrid,
      gridV: nGrid,
      originMm: norm.frame.origin,
      uAxis: norm.uAxis,
      vAxis: norm.vAxis,
      wAxis: norm.wAxis,
      uMin: norm.uMinExt,
      uMax: norm.uMaxExt,
      vMin: norm.vMinExt,
      vMax: norm.vMaxExt,
      controlW,
    };
    const err = measureFitErrors(grid, norm.samplesUV, targetTol);
    bestGrid = grid;
    bestErr = err;
    if (err.p95Mm <= targetTol) break;
  }

  const finalGrid = bestGrid as ScanSurfaceControlGrid;
  const tess = tessellateSurfaceGrid(
    finalGrid,
    Math.max(6, input.tessU ?? 24),
    Math.max(6, input.tessV ?? 24),
  );
  return {
    mesh: tess.mesh,
    uvs: tess.uvs,
    grid: finalGrid,
    ...bestErr,
    triangleCount: Math.floor(tess.mesh.indices.length / 3),
  };
}
