import type { Vec3Mm } from '@3da/core';
import type { ScanLegendStop } from './scanAnalysisTypes';
import type { ScanMeshData } from './scanTypes';

export type ScanReliefZone = {
  readonly id: string;
  readonly centerMm: Vec3Mm;
  readonly radiusMm: number;
  readonly deltaMm: number;
  readonly pressure?: number | undefined;
  readonly mode: 'gap' | 'thickness';
};

export type ScanVariableOffsetDirection = 'outside' | 'inside' | 'both';

export type ScanVariableOffsetOptions = {
  readonly baseOffsetMm: number;
  readonly baseThicknessMm: number;
  readonly minThicknessMm: number;
  readonly direction: ScanVariableOffsetDirection;
  readonly laplacianIters: number;
  readonly zones: readonly ScanReliefZone[];
  readonly legendMode?: 'gap' | 'thickness' | undefined;
};

export type ScanVariableOffsetResult = {
  readonly mesh: ScanMeshData;
  readonly watertight: boolean;
  readonly boundaryEdgeCount: number;
  readonly nonManifoldEdgeCount: number;
  readonly invertedTriangleIndices: readonly number[];
  readonly volumeMm3: number;
  readonly minLocalThicknessMm: number;
  readonly maxLocalThicknessMm: number;
  readonly minLocalGapMm: number;
  readonly maxLocalGapMm: number;
  readonly vertexColors: Float32Array;
  readonly legendStops: readonly ScanLegendStop[];
  readonly gapField: Float32Array;
  readonly thicknessField: Float32Array;
  readonly warning: string | null;
};

type WeldedMesh = {
  readonly positions: Float32Array;
  readonly indices: Uint32Array;
  readonly vCount: number;
};

function weldMeshVertices(mesh: ScanMeshData): WeldedMesh {
  const map = new Map<string, number>();
  const posArr: number[] = [];
  const remap = new Uint32Array(Math.floor(mesh.positions.length / 3));
  for (let i = 0; i < remap.length; i += 1) {
    const x = mesh.positions[i * 3] ?? 0;
    const y = mesh.positions[i * 3 + 1] ?? 0;
    const z = mesh.positions[i * 3 + 2] ?? 0;
    const key = `${String(Math.round(x * 1e4))}:${String(Math.round(y * 1e4))}:${String(Math.round(z * 1e4))}`;
    const hit = map.get(key);
    if (hit !== undefined) {
      remap[i] = hit;
    } else {
      const id = posArr.length / 3;
      posArr.push(x, y, z);
      map.set(key, id);
      remap[i] = id;
    }
  }
  const idxArr: number[] = [];
  for (let i = 0; i + 2 < mesh.indices.length; i += 3) {
    const a = remap[mesh.indices[i] ?? 0] ?? 0;
    const b = remap[mesh.indices[i + 1] ?? 0] ?? 0;
    const c = remap[mesh.indices[i + 2] ?? 0] ?? 0;
    if (a !== b && b !== c && a !== c) idxArr.push(a, b, c);
  }
  const positions = new Float32Array(posArr);
  return { positions, indices: new Uint32Array(idxArr), vCount: Math.floor(positions.length / 3) };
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

function buildVertexAdjacency(vCount: number, indices: Uint32Array): number[][] {
  const sets: Set<number>[] = Array.from({ length: vCount }, () => new Set<number>());
  for (let i = 0; i + 2 < indices.length; i += 3) {
    const a = indices[i] ?? 0;
    const b = indices[i + 1] ?? 0;
    const c = indices[i + 2] ?? 0;
    sets[a]?.add(b);
    sets[a]?.add(c);
    sets[b]?.add(a);
    sets[b]?.add(c);
    sets[c]?.add(a);
    sets[c]?.add(b);
  }
  return sets.map((s) => Array.from(s));
}

function smoothScalarField(
  field: Float32Array,
  adj: readonly (readonly number[])[],
  iters: number,
  lambda = 0.45,
): Float32Array {
  let cur = new Float32Array(field);
  const steps = Math.max(0, Math.min(24, Math.round(iters)));
  for (let it = 0; it < steps; it += 1) {
    const next = new Float32Array(cur);
    for (let v = 0; v < cur.length; v += 1) {
      const nbrs = adj[v];
      if (!nbrs || nbrs.length === 0) continue;
      let sum = 0;
      for (const n of nbrs) sum += cur[n] ?? 0;
      const mean = sum / nbrs.length;
      const cv = cur[v] ?? 0;
      next[v] = cv + lambda * (mean - cv);
    }
    cur = next;
  }
  return cur;
}

function evaluateScalarFields(
  welded: WeldedMesh,
  opts: ScanVariableOffsetOptions,
): { readonly gapField: Float32Array; readonly thickField: Float32Array } {
  const rawGap = new Float32Array(welded.vCount);
  const rawThick = new Float32Array(welded.vCount);
  const baseThick = Math.max(0.2, opts.baseThicknessMm);
  rawGap.fill(opts.baseOffsetMm);
  rawThick.fill(baseThick);

  for (const zone of opts.zones) {
    const radius = Math.max(0.1, zone.radiusMm);
    const pressure = Math.max(0, Math.min(2, zone.pressure ?? 1));
    const amp = zone.deltaMm * pressure;
    for (let v = 0; v < welded.vCount; v += 1) {
      const dx = (welded.positions[v * 3] ?? 0) - zone.centerMm.x;
      const dy = (welded.positions[v * 3 + 1] ?? 0) - zone.centerMm.y;
      const dz = (welded.positions[v * 3 + 2] ?? 0) - zone.centerMm.z;
      const d = Math.hypot(dx, dy, dz);
      if (d >= radius) continue;
      const w = 0.5 * (1 + Math.cos((Math.PI * d) / radius));
      if (zone.mode === 'gap') rawGap[v] = (rawGap[v] ?? 0) + amp * w;
      else rawThick[v] = (rawThick[v] ?? 0) + amp * w;
    }
  }

  const adj = buildVertexAdjacency(welded.vCount, welded.indices);
  const gapField = smoothScalarField(rawGap, adj, opts.laplacianIters);
  const thickField = smoothScalarField(rawThick, adj, opts.laplacianIters);
  const minFloor = Math.max(0.2, opts.minThicknessMm);
  for (let v = 0; v < thickField.length; v += 1) {
    if ((thickField[v] ?? 0) < minFloor) thickField[v] = minFloor;
  }
  return { gapField, thickField };
}

function colorFromNormalized(t: number): readonly [number, number, number] {
  const k = Math.max(0, Math.min(1, t));
  // Colorblind-safe blue -> light gray -> orange ramp.
  if (k <= 0.5) {
    const u = k * 2;
    return [0.13 + (0.91 - 0.13) * u, 0.4 + (0.93 - 0.4) * u, 0.67 + (0.95 - 0.67) * u];
  }
  const u = (k - 0.5) * 2;
  return [0.91 + (0.85 - 0.91) * u, 0.93 + (0.37 - 0.93) * u, 0.95 + (0.01 - 0.95) * u];
}

function buildFieldColorsAndLegend(
  field: Float32Array,
  minV: number,
  maxV: number,
  labelPrefix: string,
): { readonly vertexColors: Float32Array; readonly legendStops: readonly ScanLegendStop[] } {
  const span = Math.max(1e-4, maxV - minV);
  const vertexColors = new Float32Array(field.length * 3);
  for (let i = 0; i < field.length; i += 1) {
    const t = span <= 2e-4 ? 0.5 : ((field[i] ?? minV) - minV) / span;
    const [r, g, b] = colorFromNormalized(t);
    vertexColors[i * 3] = r;
    vertexColors[i * 3 + 1] = g;
    vertexColors[i * 3 + 2] = b;
  }
  const mid = 0.5 * (minV + maxV);
  return {
    vertexColors,
    legendStops: [
      { valueLabel: `${labelPrefix}${minV.toFixed(2)}`, colorHex: '#2166ac' },
      { valueLabel: mid.toFixed(2), colorHex: '#e8eef2' },
      { valueLabel: `${maxV.toFixed(2)} mm`, colorHex: '#d95f02' },
    ],
  };
}

function collectBoundaryEdges(indices: Uint32Array): { a: number; b: number }[] {
  const counts = new Map<string, { a: number; b: number; count: number }>();
  const add = (u: number, v: number) => {
    const k = u < v ? `${String(u)}:${String(v)}` : `${String(v)}:${String(u)}`;
    const hit = counts.get(k);
    if (hit) hit.count += 1;
    else counts.set(k, { a: u, b: v, count: 1 });
  };
  for (let i = 0; i + 2 < indices.length; i += 3) {
    const i0 = indices[i] ?? 0;
    const i1 = indices[i + 1] ?? 0;
    const i2 = indices[i + 2] ?? 0;
    add(i0, i1);
    add(i1, i2);
    add(i2, i0);
  }
  const out: { a: number; b: number }[] = [];
  for (const e of counts.values()) {
    if (e.count === 1) out.push({ a: e.a, b: e.b });
  }
  return out;
}

function computeSignedVolume(positions: Float32Array, indices: Uint32Array): number {
  let vol = 0;
  for (let i = 0; i + 2 < indices.length; i += 3) {
    const a = indices[i] ?? 0;
    const b = indices[i + 1] ?? 0;
    const c = indices[i + 2] ?? 0;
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
  return vol;
}

function inspectEdges(indices: Uint32Array): { boundary: number; nonManifold: number } {
  const counts = new Map<string, number>();
  const add = (u: number, v: number) => {
    const k = u < v ? `${String(u)}:${String(v)}` : `${String(v)}:${String(u)}`;
    counts.set(k, (counts.get(k) ?? 0) + 1);
  };
  for (let i = 0; i + 2 < indices.length; i += 3) {
    const a = indices[i] ?? 0;
    const b = indices[i + 1] ?? 0;
    const c = indices[i + 2] ?? 0;
    add(a, b);
    add(b, c);
    add(c, a);
  }
  let boundary = 0;
  let nonManifold = 0;
  for (const c of counts.values()) {
    if (c === 1) boundary += 1;
    else if (c > 2) nonManifold += 1;
  }
  return { boundary, nonManifold };
}

function findInvertedTriangles(
  origPos: Float32Array,
  dispPos: Float32Array,
  indices: Uint32Array,
): number[] {
  const triCount = Math.floor(indices.length / 3);
  const out: number[] = [];
  const norm = (pos: Float32Array, t: number): readonly [number, number, number, number] => {
    const i0 = indices[t * 3] ?? 0;
    const i1 = indices[t * 3 + 1] ?? 0;
    const i2 = indices[t * 3 + 2] ?? 0;
    const ax = (pos[i1 * 3] ?? 0) - (pos[i0 * 3] ?? 0);
    const ay = (pos[i1 * 3 + 1] ?? 0) - (pos[i0 * 3 + 1] ?? 0);
    const az = (pos[i1 * 3 + 2] ?? 0) - (pos[i0 * 3 + 2] ?? 0);
    const bx = (pos[i2 * 3] ?? 0) - (pos[i0 * 3] ?? 0);
    const by = (pos[i2 * 3 + 1] ?? 0) - (pos[i0 * 3 + 1] ?? 0);
    const bz = (pos[i2 * 3 + 2] ?? 0) - (pos[i0 * 3 + 2] ?? 0);
    const nx = ay * bz - az * by;
    const ny = az * bx - ax * bz;
    const nz = ax * by - ay * bx;
    return [nx, ny, nz, Math.hypot(nx, ny, nz)];
  };
  for (let t = 0; t < triCount; t += 1) {
    const [ox, oy, oz, ol] = norm(origPos, t);
    const [dx, dy, dz, dl] = norm(dispPos, t);
    if (ol < 1e-8) continue;
    if (dl < 1e-8 || ox * dx + oy * dy + oz * dz < 0) out.push(t);
  }
  return out;
}

function fieldMinMax(arr: Float32Array): readonly [number, number] {
  let lo = Number.POSITIVE_INFINITY;
  let hi = Number.NEGATIVE_INFINITY;
  for (const v of arr) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  return Number.isFinite(lo) ? [lo, hi] : [0, 0];
}

function stitchVariableSolidIndices(
  positions: Float32Array,
  weldedIndices: Uint32Array,
  vCount: number,
): { readonly indices: Uint32Array; readonly volumeMm3: number } {
  const boundary = collectBoundaryEdges(weldedIndices);
  const idxArr: number[] = [];
  for (let i = 0; i + 2 < weldedIndices.length; i += 3) {
    idxArr.push(weldedIndices[i] ?? 0, weldedIndices[i + 1] ?? 0, weldedIndices[i + 2] ?? 0);
  }
  for (let i = 0; i + 2 < weldedIndices.length; i += 3) {
    idxArr.push(
      vCount + (weldedIndices[i] ?? 0),
      vCount + (weldedIndices[i + 2] ?? 0),
      vCount + (weldedIndices[i + 1] ?? 0),
    );
  }
  for (const e of boundary) {
    idxArr.push(e.b, e.a, vCount + e.a, e.b, vCount + e.a, vCount + e.b);
  }
  const indices = new Uint32Array(idxArr);
  let volumeMm3 = computeSignedVolume(positions, indices);
  if (volumeMm3 < 0) {
    for (let i = 0; i + 2 < indices.length; i += 3) {
      const tmp = indices[i + 1] ?? 0;
      indices[i + 1] = indices[i + 2] ?? 0;
      indices[i + 2] = tmp;
    }
    volumeMm3 = -volumeMm3;
  }
  return { indices, volumeMm3 };
}

/**
 * F5.3 — Applies painted variable gap/thickness relief zones smoothed with a graph Laplacian,
 * clamps minimum wall thickness on every vertex, and builds a watertight solid mesh + legend.
 */
export function applyVariableOffsetRelief(
  mesh: ScanMeshData,
  opts: ScanVariableOffsetOptions,
): ScanVariableOffsetResult {
  const welded = weldMeshVertices(mesh);
  const normals = computeSmoothNormals(welded.positions, welded.indices);
  const { gapField, thickField } = evaluateScalarFields(welded, opts);

  const bottomPos = new Float32Array(welded.vCount * 3);
  const topPos = new Float32Array(welded.vCount * 3);
  for (let v = 0; v < welded.vCount; v += 1) {
    const gap = gapField[v] ?? 0;
    const thick = thickField[v] ?? 0.2;
    const bDist =
      opts.direction === 'outside'
        ? gap
        : opts.direction === 'inside'
          ? gap - thick
          : gap - thick * 0.5;
    const tDist =
      opts.direction === 'outside'
        ? gap + thick
        : opts.direction === 'inside'
          ? gap
          : gap + thick * 0.5;
    for (let c = 0; c < 3; c += 1) {
      const p = welded.positions[v * 3 + c] ?? 0;
      const n = normals[v * 3 + c] ?? 0;
      bottomPos[v * 3 + c] = p + n * bDist;
      topPos[v * 3 + c] = p + n * tDist;
    }
  }

  const invertedTriangleIndices = Array.from(
    new Set([
      ...findInvertedTriangles(welded.positions, bottomPos, welded.indices),
      ...findInvertedTriangles(welded.positions, topPos, welded.indices),
    ]),
  ).sort((a, b) => a - b);

  const positions = new Float32Array(welded.vCount * 6);
  positions.set(topPos, 0);
  positions.set(bottomPos, welded.vCount * 3);
  const stitched = stitchVariableSolidIndices(positions, welded.indices, welded.vCount);
  const edges = inspectEdges(stitched.indices);
  const watertight = edges.boundary === 0 && edges.nonManifold === 0 && stitched.volumeMm3 > 0;
  const [minLocalGapMm, maxLocalGapMm] = fieldMinMax(gapField);
  const [minLocalThicknessMm, maxLocalThicknessMm] = fieldMinMax(thickField);

  const legendMode =
    opts.legendMode ?? (opts.zones.some((z) => z.mode === 'gap') ? 'gap' : 'thickness');
  const colors =
    legendMode === 'gap'
      ? buildFieldColorsAndLegend(gapField, minLocalGapMm, maxLocalGapMm, 'Gap ')
      : buildFieldColorsAndLegend(thickField, minLocalThicknessMm, maxLocalThicknessMm, 'Wall ');

  const warning =
    invertedTriangleIndices.length > 0
      ? `${String(invertedTriangleIndices.length)} triangles inverted or self-intersecting — reduce relief or raise smoothing.`
      : !watertight
        ? `Relief solid not watertight (${String(edges.boundary)} open, ${String(edges.nonManifold)} non-manifold edges).`
        : null;

  return {
    mesh: {
      positions,
      indices: stitched.indices,
      normals: computeSmoothNormals(positions, stitched.indices),
    },
    watertight,
    boundaryEdgeCount: edges.boundary,
    nonManifoldEdgeCount: edges.nonManifold,
    invertedTriangleIndices,
    volumeMm3: stitched.volumeMm3,
    minLocalThicknessMm,
    maxLocalThicknessMm,
    minLocalGapMm,
    maxLocalGapMm,
    vertexColors: colors.vertexColors,
    legendStops: colors.legendStops,
    gapField,
    thicknessField: thickField,
    warning,
  };
}
