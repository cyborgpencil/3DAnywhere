import { DoubleSide, Ray, Vector3 } from 'three';
import type { ScanTransform, Vec3, Vec3Mm } from '@3da/core';
import type { ScanLegendStop } from './scanAnalysisTypes';
import { prepareWeldedAnalysisMesh } from './scanDeviation';
import type { ScanMeshData } from './scanTypes';

export { computeCurvatureHeatmap } from './scanQualityCurvature';

export type ScanCurvatureMode = 'mean' | 'gaussian';

export type ScanZebraResult = {
  readonly creaseEdgeCount: number;
  readonly totalEdgeCount: number;
  readonly maxDihedralDeg: number;
  readonly stripeCount: number;
  readonly angleDeg: number;
  readonly creaseThresholdDeg: number;
  readonly legendStops: readonly ScanLegendStop[];
};

export type ScanCurvatureResult = {
  readonly mode: ScanCurvatureMode;
  readonly minCurvature: number;
  readonly maxCurvature: number;
  readonly meanAbsCurvature: number;
  readonly minRadiusMm: number | null;
  readonly worstPt: Vec3Mm | null;
  readonly vertexColors: Float32Array;
  readonly legendStops: readonly ScanLegendStop[];
};

export type ScanDraftResult = {
  readonly positivePct: number;
  readonly marginalPct: number;
  readonly negativePct: number;
  readonly minDraftDeg: number;
  readonly maxDraftDeg: number;
  readonly draftThresholdDeg: number;
  readonly worstPt: Vec3Mm | null;
  readonly vertexColors: Float32Array;
  readonly legendStops: readonly ScanLegendStop[];
};

export type ScanUndercutResult = {
  readonly undercutTriCount: number;
  readonly undercutAreaPct: number;
  readonly negativeDraftTriCount: number;
  readonly worstPt: Vec3Mm | null;
  readonly vertexColors: Float32Array;
  readonly legendStops: readonly ScanLegendStop[];
};

export type ScanOverhangResult = {
  readonly overhangTriCount: number;
  readonly overhangAreaPct: number;
  readonly bedContactTriCount: number;
  readonly maxOverhangDeg: number;
  readonly overhangThresholdDeg: number;
  readonly worstPt: Vec3Mm | null;
  readonly vertexColors: Float32Array;
  readonly legendStops: readonly ScanLegendStop[];
};

const norm3 = (v: Vec3): Vec3 => {
  const l = Math.hypot(v.x, v.y, v.z);
  return l > 1e-12 ? { x: v.x / l, y: v.y / l, z: v.z / l } : { x: 0, y: 0, z: 1 };
};

const RAD_TO_DEG = 180 / Math.PI;
const COLOR_TEAL = [0x2b / 255, 0x83 / 255, 0xba / 255] as const;
const COLOR_GREEN = [0x10 / 255, 0xb9 / 255, 0x81 / 255] as const;
const COLOR_AMBER = [0xfd / 255, 0xae / 255, 0x61 / 255] as const;
const COLOR_RED = [0xb2 / 255, 0x18 / 255, 0x2b / 255] as const;
const COLOR_MUTED = [0.58, 0.62, 0.66] as const;

function triangleNormalAndArea(
  pos: Float32Array,
  i0: number,
  i1: number,
  i2: number,
  normalSign: 1 | -1,
) {
  const ax = pos[i0 * 3] ?? 0;
  const ay = pos[i0 * 3 + 1] ?? 0;
  const az = pos[i0 * 3 + 2] ?? 0;
  const bx = pos[i1 * 3] ?? 0;
  const by = pos[i1 * 3 + 1] ?? 0;
  const bz = pos[i1 * 3 + 2] ?? 0;
  const cx = pos[i2 * 3] ?? 0;
  const cy = pos[i2 * 3 + 1] ?? 0;
  const cz = pos[i2 * 3 + 2] ?? 0;
  const ux = bx - ax;
  const uy = by - ay;
  const uz = bz - az;
  const vx = cx - ax;
  const vy = cy - ay;
  const vz = cz - az;
  const rawX = (uy * vz - uz * vy) * normalSign;
  const rawY = (uz * vx - ux * vz) * normalSign;
  const rawZ = (ux * vy - uy * vx) * normalSign;
  const l = Math.hypot(rawX, rawY, rawZ);
  return {
    nx: l > 1e-12 ? rawX / l : 0,
    ny: l > 1e-12 ? rawY / l : 0,
    nz: l > 1e-12 ? rawZ / l : 1,
    area: 0.5 * l,
    cx: (ax + bx + cx) / 3,
    cy: (ay + by + cy) / 3,
    cz: (az + bz + cz) / 3,
  };
}

/** F6.6 — Counts G1 sharp creases and summarizes WebGL Zebra reflection stripe settings. */
export function computeZebraQualityMetrics(
  mesh: ScanMeshData,
  opts?: {
    readonly stripeCount?: number | undefined;
    readonly angleDeg?: number | undefined;
    readonly creaseThresholdDeg?: number | undefined;
    readonly sourceTransform?: ScanTransform | undefined;
  },
): ScanZebraResult {
  const prep = prepareWeldedAnalysisMesh(mesh, opts?.sourceTransform);
  const { positions, indices } = prep.handle;
  const threshold = Math.max(1, Math.min(89, opts?.creaseThresholdDeg ?? 15));
  const vertKey = (v: number) =>
    `${String(Math.round((positions[v * 3] ?? 0) * 1000))},${String(Math.round((positions[v * 3 + 1] ?? 0) * 1000))},${String(Math.round((positions[v * 3 + 2] ?? 0) * 1000))}`;
  const edgeNormals = new Map<string, Vec3[]>();
  const triCount = Math.floor(indices.length / 3);
  for (let t = 0; t < triCount; t += 1) {
    const i0 = indices[t * 3] ?? 0;
    const i1 = indices[t * 3 + 1] ?? 0;
    const i2 = indices[t * 3 + 2] ?? 0;
    const tri = triangleNormalAndArea(positions, i0, i1, i2, prep.topology.normalSign);
    const n: Vec3 = { x: tri.nx, y: tri.ny, z: tri.nz };
    const ks = [vertKey(i0), vertKey(i1), vertKey(i2)];
    for (let e = 0; e < 3; e += 1) {
      const a = ks[e] ?? '';
      const b = ks[(e + 1) % 3] ?? '';
      const ek = a < b ? `${a}|${b}` : `${b}|${a}`;
      const list = edgeNormals.get(ek);
      if (list) list.push(n);
      else edgeNormals.set(ek, [n]);
    }
  }
  let creaseEdgeCount = 0;
  let maxDihedralDeg = 0;
  for (const list of edgeNormals.values()) {
    const n0 = list[0];
    const n1 = list[1];
    if (!n0 || !n1) continue;
    const ang =
      Math.acos(Math.max(-1, Math.min(1, n0.x * n1.x + n0.y * n1.y + n0.z * n1.z))) * RAD_TO_DEG;
    if (ang > maxDihedralDeg) maxDihedralDeg = ang;
    if (ang > threshold) creaseEdgeCount += 1;
  }
  return {
    creaseEdgeCount,
    totalEdgeCount: edgeNormals.size,
    maxDihedralDeg,
    stripeCount: opts?.stripeCount ?? 14,
    angleDeg: opts?.angleDeg ?? 0,
    creaseThresholdDeg: threshold,
    legendStops: [
      { valueLabel: 'Dark Band', colorHex: '#12161b' },
      { valueLabel: 'G1 Edge', colorHex: '#8a94a0' },
      { valueLabel: 'Light Band', colorHex: '#f5f7fa' },
    ],
  };
}

/** F6.6 — Classifies molding draft angle relative to `pullDirection`. */
export function computeDraftAnalysis(
  mesh: ScanMeshData,
  opts: {
    readonly pullDirection: Vec3;
    readonly draftThresholdDeg?: number | undefined;
    readonly sourceTransform?: ScanTransform | undefined;
  },
): ScanDraftResult {
  const prep = prepareWeldedAnalysisMesh(mesh, opts.sourceTransform);
  const { positions, indices } = prep.handle;
  const pull = norm3(opts.pullDirection);
  const thresh = Math.max(0.1, Math.min(45, opts.draftThresholdDeg ?? 2));
  const vCount = Math.floor(positions.length / 3);
  const triCount = Math.floor(indices.length / 3);
  const vDeg = new Float32Array(vCount);
  const vHit = new Uint8Array(vCount);
  let totalArea = 0;
  let posArea = 0;
  let margArea = 0;
  let negArea = 0;
  let minDraftDeg = Number.POSITIVE_INFINITY;
  let maxDraftDeg = Number.NEGATIVE_INFINITY;
  let worstPt: Vec3Mm | null = null;
  for (let t = 0; t < triCount; t += 1) {
    const i0 = indices[t * 3] ?? 0;
    const i1 = indices[t * 3 + 1] ?? 0;
    const i2 = indices[t * 3 + 2] ?? 0;
    const tri = triangleNormalAndArea(positions, i0, i1, i2, prep.topology.normalSign);
    const deg =
      Math.asin(Math.max(-1, Math.min(1, tri.nx * pull.x + tri.ny * pull.y + tri.nz * pull.z))) *
      RAD_TO_DEG;
    totalArea += tri.area;
    if (deg >= thresh) posArea += tri.area;
    else if (deg >= 0) margArea += tri.area;
    else negArea += tri.area;
    if (deg < minDraftDeg) {
      minDraftDeg = deg;
      worstPt = { x: tri.cx, y: tri.cy, z: tri.cz };
    }
    if (deg > maxDraftDeg) maxDraftDeg = deg;
    for (const vi of [i0, i1, i2]) {
      if (vHit[vi] === 0 || deg < (vDeg[vi] ?? 0)) {
        vDeg[vi] = deg;
        vHit[vi] = 1;
      }
    }
  }
  const vertexColors = new Float32Array(vCount * 3);
  for (let v = 0; v < vCount; v += 1) {
    const deg = vDeg[v] ?? 0;
    const rgb =
      vHit[v] === 0
        ? COLOR_MUTED
        : deg >= thresh
          ? COLOR_GREEN
          : deg >= 0
            ? COLOR_AMBER
            : COLOR_RED;
    vertexColors[v * 3] = rgb[0];
    vertexColors[v * 3 + 1] = rgb[1];
    vertexColors[v * 3 + 2] = rgb[2];
  }
  const inv = 100 / Math.max(1e-9, totalArea);
  return {
    positivePct: posArea * inv,
    marginalPct: margArea * inv,
    negativePct: negArea * inv,
    minDraftDeg: Number.isFinite(minDraftDeg) ? minDraftDeg : 0,
    maxDraftDeg: Number.isFinite(maxDraftDeg) ? maxDraftDeg : 0,
    draftThresholdDeg: thresh,
    worstPt,
    vertexColors,
    legendStops: [
      { valueLabel: '< 0° Neg', colorHex: '#b2182b' },
      { valueLabel: `0–${thresh.toFixed(1)}°`, colorHex: '#fdae61' },
      { valueLabel: `>=${thresh.toFixed(1)}°`, colorHex: '#10b981' },
    ],
  };
}

/** F6.6 — Detects geometric molding undercuts using BVH directional ray casts along `+pullDirection`. */
export function computeUndercutAnalysis(
  mesh: ScanMeshData,
  opts: { readonly pullDirection: Vec3; readonly sourceTransform?: ScanTransform | undefined },
): ScanUndercutResult {
  const prep = prepareWeldedAnalysisMesh(mesh, opts.sourceTransform);
  const { positions, indices, bvh } = prep.handle;
  const pull = norm3(opts.pullDirection);
  const ray = new Ray(new Vector3(), new Vector3(pull.x, pull.y, pull.z));
  const triCount = Math.floor(indices.length / 3);
  const vCount = Math.floor(positions.length / 3);
  const vState = new Uint8Array(vCount);
  let totalArea = 0;
  let undercutArea = 0;
  let undercutTriCount = 0;
  let negativeDraftTriCount = 0;
  let worstPt: Vec3Mm | null = null;
  for (let t = 0; t < triCount; t += 1) {
    const i0 = indices[t * 3] ?? 0;
    const i1 = indices[t * 3 + 1] ?? 0;
    const i2 = indices[t * 3 + 2] ?? 0;
    const tri = triangleNormalAndArea(positions, i0, i1, i2, prep.topology.normalSign);
    totalArea += tri.area;
    ray.origin.set(
      tri.cx + tri.nx * 0.02 + pull.x * 0.02,
      tri.cy + tri.ny * 0.02 + pull.y * 0.02,
      tri.cz + tri.nz * 0.02 + pull.z * 0.02,
    );
    const hit = bvh.raycastFirst(ray, DoubleSide);
    if (hit && hit.distance > 0.05 && hit.faceIndex !== t) {
      undercutTriCount += 1;
      undercutArea += tri.area;
      if (!worstPt) worstPt = { x: tri.cx, y: tri.cy, z: tri.cz };
      for (const vi of [i0, i1, i2]) vState[vi] = 2;
    } else if (tri.nx * pull.x + tri.ny * pull.y + tri.nz * pull.z < -0.05) {
      negativeDraftTriCount += 1;
      for (const vi of [i0, i1, i2]) {
        if ((vState[vi] ?? 0) < 1) vState[vi] = 1;
      }
    }
  }
  const vertexColors = new Float32Array(vCount * 3);
  for (let v = 0; v < vCount; v += 1) {
    const rgb = vState[v] === 2 ? COLOR_RED : vState[v] === 1 ? COLOR_AMBER : COLOR_TEAL;
    vertexColors[v * 3] = rgb[0];
    vertexColors[v * 3 + 1] = rgb[1];
    vertexColors[v * 3 + 2] = rgb[2];
  }
  return {
    undercutTriCount,
    undercutAreaPct: (undercutArea * 100) / Math.max(1e-9, totalArea),
    negativeDraftTriCount,
    worstPt,
    vertexColors,
    legendStops: [
      { valueLabel: 'Undercut', colorHex: '#b2182b' },
      { valueLabel: 'Neg Draft', colorHex: '#fdae61' },
      { valueLabel: 'Pull Clear', colorHex: '#2b83ba' },
    ],
  };
}

function buildOverhangColors(vState: Uint8Array, vCount: number): Float32Array {
  const out = new Float32Array(vCount * 3);
  for (let v = 0; v < vCount; v += 1) {
    const rgb =
      vState[v] === 3
        ? COLOR_RED
        : vState[v] === 2
          ? COLOR_AMBER
          : vState[v] === 1
            ? COLOR_GREEN
            : COLOR_TEAL;
    out[v * 3] = rgb[0];
    out[v * 3 + 1] = rgb[1];
    out[v * 3 + 2] = rgb[2];
  }
  return out;
}

/** F6.6 — Classifies 3D-print overhangs relative to `buildDirection` (`+Z` default). */
export function computePrintOverhangAnalysis(
  mesh: ScanMeshData,
  opts?: {
    readonly buildDirection?: Vec3 | undefined;
    readonly overhangThresholdDeg?: number | undefined;
    readonly sourceTransform?: ScanTransform | undefined;
  },
): ScanOverhangResult {
  const prep = prepareWeldedAnalysisMesh(mesh, opts?.sourceTransform);
  const { positions, indices } = prep.handle;
  const build = norm3(opts?.buildDirection ?? { x: 0, y: 0, z: 1 });
  const thresh = Math.max(5, Math.min(85, opts?.overhangThresholdDeg ?? 45));
  const vCount = Math.floor(positions.length / 3);
  const triCount = Math.floor(indices.length / 3);
  let minProj = Number.POSITIVE_INFINITY;
  for (let v = 0; v < vCount; v += 1) {
    const p =
      (positions[v * 3] ?? 0) * build.x +
      (positions[v * 3 + 1] ?? 0) * build.y +
      (positions[v * 3 + 2] ?? 0) * build.z;
    if (p < minProj) minProj = p;
  }
  const vState = new Uint8Array(vCount);
  let totalArea = 0;
  let overhangArea = 0;
  let overhangTriCount = 0;
  let bedContactTriCount = 0;
  let maxOverhangDeg = 0;
  let worstPt: Vec3Mm | null = null;
  for (let t = 0; t < triCount; t += 1) {
    const i0 = indices[t * 3] ?? 0;
    const i1 = indices[t * 3 + 1] ?? 0;
    const i2 = indices[t * 3 + 2] ?? 0;
    const tri = triangleNormalAndArea(positions, i0, i1, i2, prep.topology.normalSign);
    totalArea += tri.area;
    const projC = tri.cx * build.x + tri.cy * build.y + tri.cz * build.z;
    const dotB = tri.nx * build.x + tri.ny * build.y + tri.nz * build.z;
    if (projC <= minProj + 0.25 && dotB < -0.5) {
      bedContactTriCount += 1;
      for (const vi of [i0, i1, i2]) if ((vState[vi] ?? 0) < 1) vState[vi] = 1;
      continue;
    }
    if (dotB >= 0) continue;
    const deg = Math.asin(Math.max(0, Math.min(1, -dotB))) * RAD_TO_DEG;
    if (deg > maxOverhangDeg) {
      maxOverhangDeg = deg;
      worstPt = { x: tri.cx, y: tri.cy, z: tri.cz };
    }
    if (deg > thresh) {
      overhangTriCount += 1;
      overhangArea += tri.area;
      for (const vi of [i0, i1, i2]) vState[vi] = 3;
    } else if (deg > thresh - 10) {
      for (const vi of [i0, i1, i2]) if ((vState[vi] ?? 0) < 2) vState[vi] = 2;
    }
  }
  return {
    overhangTriCount,
    overhangAreaPct: (overhangArea * 100) / Math.max(1e-9, totalArea),
    bedContactTriCount,
    maxOverhangDeg,
    overhangThresholdDeg: thresh,
    worstPt,
    vertexColors: buildOverhangColors(vState, vCount),
    legendStops: [
      { valueLabel: `>${thresh.toFixed(0)}° Over`, colorHex: '#b2182b' },
      { valueLabel: 'Marginal', colorHex: '#fdae61' },
      { valueLabel: 'Bed', colorHex: '#10b981' },
      { valueLabel: 'Safe', colorHex: '#2b83ba' },
    ],
  };
}
