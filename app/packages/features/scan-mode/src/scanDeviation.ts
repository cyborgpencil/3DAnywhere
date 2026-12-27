import { DoubleSide, Ray, Vector3 } from 'three';
import type { Vec3, Vec3Mm } from '@3da/core';
import { transformPositionsByScan } from './scanAlignmentMath';
import type { ScanDeviationOptions, ScanDeviationResult } from './scanAnalysisTypes';
import { buildDeviationLegendStops, getUnselectedRgb, mapDeviationColor } from './scanHeatmapColor';
import { buildScanMeshBvh, type ScanMeshBvhHandle } from './scanSketch3dSnap';
import type { ScanMeshData } from './scanTypes';

export type MeshTopologySummary = {
  readonly closed: boolean;
  readonly boundaryEdgeCount: number;
  readonly nonManifoldEdgeCount: number;
  readonly signedVolumeMm3: number;
  readonly normalSign: 1 | -1;
};

export type WeldedAnalysisMesh = {
  readonly handle: ScanMeshBvhHandle;
  readonly vertexNormals: Float32Array;
  readonly topology: MeshTopologySummary;
  readonly minMm: Vec3;
  readonly maxMm: Vec3;
};

function vertKey(x: number, y: number, z: number): string {
  return `${String(Math.round(x * 1000))},${String(Math.round(y * 1000))},${String(Math.round(z * 1000))}`;
}

function edgeKey(a: number, b: number): string {
  return a < b ? `${String(a)}:${String(b)}` : `${String(b)}:${String(a)}`;
}

function weldMeshVertices(positions: Float32Array) {
  const vCount = Math.floor(positions.length / 3);
  const keyToWeld = new Map<string, number>();
  const weldId = new Int32Array(vCount);
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let minZ = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;
  for (let v = 0; v < vCount; v += 1) {
    const x = positions[v * 3] ?? 0;
    const y = positions[v * 3 + 1] ?? 0;
    const z = positions[v * 3 + 2] ?? 0;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
    const k = vertKey(x, y, z);
    let w = keyToWeld.get(k);
    if (w === undefined) {
      w = keyToWeld.size;
      keyToWeld.set(k, w);
    }
    weldId[v] = w;
  }
  return {
    vCount,
    weldCount: keyToWeld.size,
    weldId,
    minMm: { x: minX, y: minY, z: minZ },
    maxMm: { x: maxX, y: maxY, z: maxZ },
  };
}

function accumulateFacesAndNormals(
  positions: Float32Array,
  indices: Uint32Array,
  weldId: Int32Array,
  weldCount: number,
) {
  const edgeCounts = new Map<string, number>();
  let signedVol = 0;
  const triCount = Math.floor(indices.length / 3);
  const accNormals = new Float32Array(weldCount * 3);
  for (let t = 0; t < triCount; t += 1) {
    const i0 = indices[t * 3] ?? 0;
    const i1 = indices[t * 3 + 1] ?? 0;
    const i2 = indices[t * 3 + 2] ?? 0;
    const w0 = weldId[i0] ?? 0;
    const w1 = weldId[i1] ?? 0;
    const w2 = weldId[i2] ?? 0;
    if (w0 === w1 || w1 === w2 || w2 === w0) continue;
    for (const ek of [edgeKey(w0, w1), edgeKey(w1, w2), edgeKey(w2, w0)]) {
      edgeCounts.set(ek, (edgeCounts.get(ek) ?? 0) + 1);
    }
    const ax = positions[i0 * 3] ?? 0;
    const ay = positions[i0 * 3 + 1] ?? 0;
    const az = positions[i0 * 3 + 2] ?? 0;
    const bx = positions[i1 * 3] ?? 0;
    const by = positions[i1 * 3 + 1] ?? 0;
    const bz = positions[i1 * 3 + 2] ?? 0;
    const cx = positions[i2 * 3] ?? 0;
    const cy = positions[i2 * 3 + 1] ?? 0;
    const cz = positions[i2 * 3 + 2] ?? 0;
    signedVol +=
      (ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)) / 6;
    const nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
    const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
    const nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    for (const w of [w0, w1, w2]) {
      accNormals[w * 3] = (accNormals[w * 3] ?? 0) + nx;
      accNormals[w * 3 + 1] = (accNormals[w * 3 + 1] ?? 0) + ny;
      accNormals[w * 3 + 2] = (accNormals[w * 3 + 2] ?? 0) + nz;
    }
  }
  return { edgeCounts, signedVol, triCount, accNormals };
}

/** Welds seam vertices on a 1 µm grid to classify closure, signed volume, and smooth normals. */
export function prepareWeldedAnalysisMesh(
  mesh: ScanMeshData,
  transform?: ScanDeviationOptions['targetTransform'],
): WeldedAnalysisMesh {
  const handle = buildScanMeshBvh(mesh, transform);
  const w = weldMeshVertices(handle.positions);
  const acc = accumulateFacesAndNormals(handle.positions, handle.indices, w.weldId, w.weldCount);
  let boundaryEdgeCount = 0;
  let nonManifoldEdgeCount = 0;
  for (const c of acc.edgeCounts.values()) {
    if (c === 1) boundaryEdgeCount += 1;
    else if (c > 2) nonManifoldEdgeCount += 1;
  }
  const closed = boundaryEdgeCount === 0 && nonManifoldEdgeCount === 0 && acc.triCount >= 4;
  const normalSign: 1 | -1 = closed && acc.signedVol < 0 ? -1 : 1;
  const vertexNormals = new Float32Array(w.vCount * 3);
  for (let v = 0; v < w.vCount; v += 1) {
    const id = w.weldId[v] ?? 0;
    const nx = (acc.accNormals[id * 3] ?? 0) * normalSign;
    const ny = (acc.accNormals[id * 3 + 1] ?? 0) * normalSign;
    const nz = (acc.accNormals[id * 3 + 2] ?? 0) * normalSign;
    const len = Math.hypot(nx, ny, nz);
    if (len > 1e-12) {
      vertexNormals[v * 3] = nx / len;
      vertexNormals[v * 3 + 1] = ny / len;
      vertexNormals[v * 3 + 2] = nz / len;
    } else {
      vertexNormals[v * 3 + 2] = 1;
    }
  }
  return {
    handle,
    vertexNormals,
    topology: {
      closed,
      boundaryEdgeCount,
      nonManifoldEdgeCount,
      signedVolumeMm3: Math.abs(acc.signedVol),
      normalSign,
    },
    minMm: w.minMm,
    maxMm: w.maxMm,
  };
}

/** Tests whether a world point lies inside a closed mesh via oblique odd-even BVH raycasts. */
export function isPointInsideClosedBvh(pt: Vec3, handle: ScanMeshBvhHandle): boolean {
  const dir = new Vector3(0.81649658, 0.40824829, 0.40824829).normalize();
  const origin = new Vector3(pt.x, pt.y, pt.z);
  const ray = new Ray(origin, dir);
  let hits = 0;
  for (let guard = 0; guard < 64; guard += 1) {
    const hit = handle.bvh.raycastFirst(ray, DoubleSide);
    if (!hit) break;
    hits += 1;
    ray.origin.copy(hit.point).addScaledVector(dir, 1e-3);
  }
  return hits % 2 === 1;
}

/** Evaluates signed (closed target) or unsigned (open target) BVH distance at one point. */
export function signedDistanceToWeldedTarget(
  pt: Vec3,
  target: WeldedAnalysisMesh,
  useSignedNormalFallback = false,
): { readonly valueMm: number; readonly closestPt: Vec3Mm; readonly nearBoundary: boolean } {
  const q = new Vector3(pt.x, pt.y, pt.z);
  const hit = target.handle.bvh.closestPointToPoint(q, {
    point: new Vector3(),
    distance: Number.POSITIVE_INFINITY,
    faceIndex: 0,
  });
  if (!hit) {
    return { valueMm: 0, closestPt: { x: pt.x, y: pt.y, z: pt.z }, nearBoundary: true };
  }
  const dist = hit.distance;
  const fi = hit.faceIndex;
  const idx = target.handle.indices;
  const i0 = idx[fi * 3] ?? 0;
  const i1 = idx[fi * 3 + 1] ?? 0;
  const i2 = idx[fi * 3 + 2] ?? 0;
  const nArr = target.vertexNormals;
  const nx = ((nArr[i0 * 3] ?? 0) + (nArr[i1 * 3] ?? 0) + (nArr[i2 * 3] ?? 0)) / 3;
  const ny = ((nArr[i0 * 3 + 1] ?? 0) + (nArr[i1 * 3 + 1] ?? 0) + (nArr[i2 * 3 + 1] ?? 0)) / 3;
  const nz = ((nArr[i0 * 3 + 2] ?? 0) + (nArr[i1 * 3 + 2] ?? 0) + (nArr[i2 * 3 + 2] ?? 0)) / 3;
  const dx = pt.x - hit.point.x;
  const dy = pt.y - hit.point.y;
  const dz = pt.z - hit.point.z;
  let signed = dist;
  if (target.topology.closed) {
    const inside = dist > 1e-4 ? isPointInsideClosedBvh(pt, target.handle) : false;
    signed = inside ? -dist : dist;
  } else if (useSignedNormalFallback) {
    const dot = dx * nx + dy * ny + dz * nz;
    signed = dot < 0 ? -dist : dist;
  }
  return {
    valueMm: signed,
    closestPt: { x: hit.point.x, y: hit.point.y, z: hit.point.z },
    nearBoundary: !target.topology.closed && dist < 1e-3,
  };
}

function buildActiveVertexMask(
  vertexCount: number,
  indices: Uint32Array,
  triangleFilter?: ReadonlySet<number>,
): Uint8Array | null {
  if (!triangleFilter || triangleFilter.size === 0) return null;
  const mask = new Uint8Array(vertexCount);
  const triCount = Math.floor(indices.length / 3);
  for (const t of triangleFilter) {
    if (t < 0 || t >= triCount) continue;
    mask[indices[t * 3] ?? 0] = 1;
    mask[indices[t * 3 + 1] ?? 0] = 1;
    mask[indices[t * 3 + 2] ?? 0] = 1;
  }
  return mask;
}

function computeDeviationStats(absVals: number[], sumSq: number, tolMm: number) {
  const n = absVals.length;
  if (n === 0) return { rmsMm: 0, p95Mm: 0, withinTolPct: 100 };
  absVals.sort((a, b) => a - b);
  const p95Idx = Math.min(n - 1, Math.floor(n * 0.95));
  let inTol = 0;
  for (const a of absVals) {
    if (a <= tolMm) inTol += 1;
  }
  return {
    rmsMm: Math.sqrt(sumSq / n),
    p95Mm: absVals[p95Idx] ?? 0,
    withinTolPct: (inTol / n) * 100,
  };
}

function sampleDeviationVertices(
  srcPos: Float32Array,
  target: WeldedAnalysisMesh,
  activeMask: Uint8Array | null,
) {
  const vCount = Math.floor(srcPos.length / 3);
  const valuesMm = new Float32Array(vCount);
  const absVals: number[] = [];
  let minMm = Number.POSITIVE_INFINITY;
  let maxMm = Number.NEGATIVE_INFINITY;
  let sumSq = 0;
  let worstPosPt: Vec3Mm | null = null;
  let worstNegPt: Vec3Mm | null = null;
  let worstPosMm = Number.NEGATIVE_INFINITY;
  let worstNegMm = Number.POSITIVE_INFINITY;
  for (let v = 0; v < vCount; v += 1) {
    if (activeMask && activeMask[v] === 0) continue;
    const pt = { x: srcPos[v * 3] ?? 0, y: srcPos[v * 3 + 1] ?? 0, z: srcPos[v * 3 + 2] ?? 0 };
    const { valueMm } = signedDistanceToWeldedTarget(pt, target, false);
    valuesMm[v] = valueMm;
    absVals.push(Math.abs(valueMm));
    sumSq += valueMm * valueMm;
    if (valueMm < minMm) minMm = valueMm;
    if (valueMm > maxMm) maxMm = valueMm;
    if (valueMm > worstPosMm) {
      worstPosMm = valueMm;
      worstPosPt = pt;
    }
    if (valueMm < worstNegMm) {
      worstNegMm = valueMm;
      worstNegPt = pt;
    }
  }
  const hasSamples = absVals.length > 0;
  return {
    valuesMm,
    absVals,
    sumSq,
    minMm: hasSamples ? minMm : 0,
    maxMm: hasSamples ? maxMm : 0,
    worstPosPt,
    worstPosMm: hasSamples ? worstPosMm : 0,
    worstNegPt,
    worstNegMm: hasSamples ? worstNegMm : 0,
  };
}

/**
 * Computes a signed (closed target) or unsigned (open target) BVH deviation heatmap from
 * `sourceMesh` vertices onto `targetMesh`, optionally restricted to `sourceTriangleFilter`.
 */
export function computeDeviationHeatmap(
  sourceMesh: ScanMeshData,
  targetMesh: ScanMeshData,
  opts: ScanDeviationOptions,
): ScanDeviationResult {
  const srcPos = transformPositionsByScan(sourceMesh.positions, opts.sourceTransform);
  const vCount = Math.floor(srcPos.length / 3);
  const target = prepareWeldedAnalysisMesh(targetMesh, opts.targetTransform);
  const signed = target.topology.closed;
  const activeMask = buildActiveVertexMask(vCount, sourceMesh.indices, opts.sourceTriangleFilter);
  const st = sampleDeviationVertices(srcPos, target, activeMask);
  const stats = computeDeviationStats(st.absVals, st.sumSq, Math.max(1e-4, opts.toleranceMm));
  const maxAbsObserved = Math.max(Math.abs(st.minMm), Math.abs(st.maxMm), opts.toleranceMm * 1.5);
  const maxRangeMm = opts.maxRangeMm ?? Math.max(0.1, Number((maxAbsObserved * 1.05).toFixed(3)));
  const palette = opts.palette ?? 'cb-diverging';
  const vertexColors = new Float32Array(vCount * 3);
  const unsel = getUnselectedRgb();
  for (let v = 0; v < vCount; v += 1) {
    const rgb =
      activeMask && activeMask[v] === 0
        ? unsel
        : mapDeviationColor(st.valuesMm[v] ?? 0, opts.toleranceMm, maxRangeMm, palette, signed);
    vertexColors[v * 3] = rgb[0];
    vertexColors[v * 3 + 1] = rgb[1];
    vertexColors[v * 3 + 2] = rgb[2];
  }
  const warning = signed
    ? null
    : `Open reference mesh (${String(target.topology.boundaryEdgeCount)} boundary edge(s)) — showing unsigned distance.`;
  return {
    minMm: st.minMm,
    maxMm: st.maxMm,
    rmsMm: stats.rmsMm,
    p95Mm: stats.p95Mm,
    withinTolPct: stats.withinTolPct,
    sampleCount: st.absVals.length,
    signedMode: signed ? 'signed' : 'unsigned-open',
    signConvention: signed ? '+ Outside / - Inside' : 'Unsigned |distance|',
    warning,
    vertexColors,
    valuesMm: st.valuesMm,
    worstPosPt: st.worstPosPt,
    worstPosMm: st.worstPosMm,
    worstNegPt: st.worstNegPt,
    worstNegMm: st.worstNegMm,
    legendStops: buildDeviationLegendStops(maxRangeMm, palette, signed),
    maxRangeMm,
  };
}

/** Single-point BVH deviation probe matching `computeDeviationHeatmap` within `< 0.01 mm`. */
export function probeDeviationAtPoint(
  worldPt: Vec3,
  targetMesh: ScanMeshData,
  opts: Pick<ScanDeviationOptions, 'targetTransform'> = {},
): {
  readonly valueMm: number;
  readonly signedMode: 'signed' | 'unsigned-open';
  readonly closestPt: Vec3Mm;
} {
  const target = prepareWeldedAnalysisMesh(targetMesh, opts.targetTransform);
  const res = signedDistanceToWeldedTarget(worldPt, target, false);
  return {
    valueMm: res.valueMm,
    signedMode: target.topology.closed ? 'signed' : 'unsigned-open',
    closestPt: res.closestPt,
  };
}
