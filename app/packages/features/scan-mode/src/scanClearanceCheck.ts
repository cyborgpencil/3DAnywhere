import { DoubleSide, Ray } from 'three';
import type { Vec3, Vec3Mm } from '@3da/core';
import { transformPositionsByScan } from './scanAlignmentMath';
import type {
  ScanClearanceOptions,
  ScanClearanceResult,
  ScanWallThicknessOptions,
  ScanWallThicknessResult,
} from './scanAnalysisTypes';
import {
  isPointInsideClosedBvh,
  prepareWeldedAnalysisMesh,
  signedDistanceToWeldedTarget,
  type WeldedAnalysisMesh,
} from './scanDeviation';
import {
  buildClearanceLegendStops,
  buildThicknessLegendStops,
  getUnselectedRgb,
  mapClearanceColor,
  mapWallThicknessColor,
} from './scanHeatmapColor';
import type { ScanMeshData } from './scanTypes';

function buildActiveMask(
  vCount: number,
  indices: Uint32Array,
  filter?: ReadonlySet<number>,
): Uint8Array | null {
  if (!filter || filter.size === 0) return null;
  const mask = new Uint8Array(vCount);
  const triCount = Math.floor(indices.length / 3);
  for (const t of filter) {
    if (t < 0 || t >= triCount) continue;
    mask[indices[t * 3] ?? 0] = 1;
    mask[indices[t * 3 + 1] ?? 0] = 1;
    mask[indices[t * 3 + 2] ?? 0] = 1;
  }
  return mask;
}

function estimateIntersectionVolume(
  source: WeldedAnalysisMesh,
  target: WeldedAnalysisMesh,
  maxSamples: number,
): number {
  if (!source.topology.closed || !target.topology.closed) return 0;
  const minX = Math.max(source.minMm.x, target.minMm.x);
  const minY = Math.max(source.minMm.y, target.minMm.y);
  const minZ = Math.max(source.minMm.z, target.minMm.z);
  const maxX = Math.min(source.maxMm.x, target.maxMm.x);
  const maxY = Math.min(source.maxMm.y, target.maxMm.y);
  const maxZ = Math.min(source.maxMm.z, target.maxMm.z);
  if (minX >= maxX || minY >= maxY || minZ >= maxZ) return 0;
  const n = Math.max(6, Math.min(18, Math.round(Math.cbrt(maxSamples))));
  const dx = (maxX - minX) / n;
  const dy = (maxY - minY) / n;
  const dz = (maxZ - minZ) / n;
  let insideCount = 0;
  for (let ix = 0; ix < n; ix += 1) {
    const x = minX + (ix + 0.5) * dx;
    for (let iy = 0; iy < n; iy += 1) {
      const y = minY + (iy + 0.5) * dy;
      for (let iz = 0; iz < n; iz += 1) {
        const z = minZ + (iz + 0.5) * dz;
        const p: Vec3 = { x, y, z };
        if (isPointInsideClosedBvh(p, source.handle) && isPointInsideClosedBvh(p, target.handle)) {
          insideCount += 1;
        }
      }
    }
  }
  const boxVol = (maxX - minX) * (maxY - minY) * (maxZ - minZ);
  return (insideCount / (n * n * n)) * boxVol;
}

function sampleClearanceVertices(
  srcPos: Float32Array,
  target: WeldedAnalysisMesh,
  activeMask: Uint8Array | null,
  targetClr: number,
) {
  const vCount = Math.floor(srcPos.length / 3);
  const valuesMm = new Float32Array(vCount);
  let minClr = Number.POSITIVE_INFINITY;
  let maxClr = Number.NEGATIVE_INFINITY;
  let interferenceCount = 0;
  let lowClrCount = 0;
  let safeCount = 0;
  let uncertainOpenCount = 0;
  let worstIntPt: Vec3Mm | null = null;
  let worstIntMm = 0;
  let worstLowPt: Vec3Mm | null = null;
  let worstLowMm = Number.POSITIVE_INFINITY;
  for (let v = 0; v < vCount; v += 1) {
    if (activeMask && activeMask[v] === 0) continue;
    const pt: Vec3 = {
      x: srcPos[v * 3] ?? 0,
      y: srcPos[v * 3 + 1] ?? 0,
      z: srcPos[v * 3 + 2] ?? 0,
    };
    const clr = signedDistanceToWeldedTarget(pt, target, true).valueMm;
    valuesMm[v] = clr;
    if (clr < minClr) minClr = clr;
    if (clr > maxClr) maxClr = clr;
    if (!target.topology.closed && Math.abs(clr) < targetClr * 2) uncertainOpenCount += 1;
    if (clr < 0) {
      interferenceCount += 1;
      if (clr < worstIntMm) {
        worstIntMm = clr;
        worstIntPt = pt;
      }
    } else if (clr < targetClr) {
      lowClrCount += 1;
      if (clr < worstLowMm) {
        worstLowMm = clr;
        worstLowPt = pt;
      }
    } else {
      safeCount += 1;
    }
  }
  return {
    valuesMm,
    minClr: Number.isFinite(minClr) ? minClr : 0,
    maxClr: Number.isFinite(maxClr) ? maxClr : 0,
    interferenceCount,
    lowClrCount,
    safeCount,
    uncertainOpenCount,
    worstIntPt,
    worstIntMm,
    worstLowPt,
    worstLowMm: Number.isFinite(worstLowMm) ? worstLowMm : 0,
  };
}

/** Evaluates vertex-to-target clearance, interference depth, and closed-solid overlap volume. */
export function computeClearanceAndInterference(
  sourceMesh: ScanMeshData,
  targetMesh: ScanMeshData,
  opts: ScanClearanceOptions,
): ScanClearanceResult {
  const source = prepareWeldedAnalysisMesh(sourceMesh, opts.sourceTransform);
  const target = prepareWeldedAnalysisMesh(targetMesh, opts.targetTransform);
  const srcPos = source.handle.positions;
  const vCount = Math.floor(srcPos.length / 3);
  const activeMask = buildActiveMask(vCount, sourceMesh.indices, opts.sourceTriangleFilter);
  const mode = opts.mode ?? 'clearance';
  const targetClr = Math.max(0.001, opts.targetClearanceMm);
  const st = sampleClearanceVertices(srcPos, target, activeMask, targetClr);
  const vertexColors = new Float32Array(vCount * 3);
  const unsel = getUnselectedRgb();
  for (let v = 0; v < vCount; v += 1) {
    const rgb =
      activeMask && activeMask[v] === 0
        ? unsel
        : mapClearanceColor(st.valuesMm[v] ?? 0, targetClr, mode);
    vertexColors[v * 3] = rgb[0];
    vertexColors[v * 3 + 1] = rgb[1];
    vertexColors[v * 3 + 2] = rgb[2];
  }
  const bothClosed = source.topology.closed && target.topology.closed;
  const vol = bothClosed
    ? estimateIntersectionVolume(source, target, opts.volumeSamples ?? 1728)
    : 0;
  const warning = target.topology.closed
    ? null
    : `Open reference scan (${String(target.topology.boundaryEdgeCount)} boundary edge(s)) — penetration uses local normals (${String(st.uncertainOpenCount)} uncertain near-surface vertex(es)).`;
  return {
    minClearanceMm: st.minClr,
    maxClearanceMm: st.maxClr,
    interferenceVertexCount: st.interferenceCount,
    lowClearanceVertexCount: st.lowClrCount,
    safeVertexCount: st.safeCount,
    uncertainOpenCount: st.uncertainOpenCount,
    targetClosed: target.topology.closed,
    bothClosed,
    estimatedIntersectionVolumeMm3: vol,
    warning,
    vertexColors,
    valuesMm: st.valuesMm,
    worstInterferencePt: st.worstIntPt,
    worstInterferenceMm: st.worstIntMm,
    worstLowClearancePt: st.worstLowPt,
    worstLowClearanceMm: st.worstLowMm,
    legendStops: buildClearanceLegendStops(targetClr, mode),
  };
}

/** Measures wall thickness at each vertex via inward normal raycasts against the mesh BVH. */
export function computeWallThicknessHeatmap(
  sourceMesh: ScanMeshData,
  opts: ScanWallThicknessOptions,
): ScanWallThicknessResult {
  const prepared = prepareWeldedAnalysisMesh(sourceMesh, opts.sourceTransform);
  const srcPos = transformPositionsByScan(sourceMesh.positions, opts.sourceTransform);
  const vCount = Math.floor(srcPos.length / 3);
  const normals = prepared.vertexNormals;
  const activeMask = buildActiveMask(vCount, sourceMesh.indices, opts.sourceTriangleFilter);
  const valuesMm = new Float32Array(vCount);
  const eps = Math.min(0.05, Math.max(1e-3, opts.minWallMm * 0.05));
  const ray = new Ray();
  let minT = Number.POSITIVE_INFINITY;
  let maxT = 0;
  let sumT = 0;
  let hitCount = 0;
  let thinCount = 0;
  let missCount = 0;
  let thinnestPt: Vec3Mm | null = null;
  for (let v = 0; v < vCount; v += 1) {
    if (activeMask && activeMask[v] === 0) continue;
    const vx = srcPos[v * 3] ?? 0;
    const vy = srcPos[v * 3 + 1] ?? 0;
    const vz = srcPos[v * 3 + 2] ?? 0;
    const nx = normals[v * 3] ?? 0;
    const ny = normals[v * 3 + 1] ?? 0;
    const nz = normals[v * 3 + 2] ?? 1;
    ray.origin.set(vx - nx * eps, vy - ny * eps, vz - nz * eps);
    ray.direction.set(-nx, -ny, -nz).normalize();
    const hit = prepared.handle.bvh.raycastFirst(ray, DoubleSide);
    if (!hit || hit.distance <= eps * 0.5) {
      missCount += 1;
      valuesMm[v] = -1;
      continue;
    }
    const thick = hit.distance + eps;
    valuesMm[v] = thick;
    hitCount += 1;
    sumT += thick;
    if (thick < minT) {
      minT = thick;
      thinnestPt = { x: vx, y: vy, z: vz };
    }
    if (thick > maxT) maxT = thick;
    if (thick < opts.minWallMm) thinCount += 1;
  }
  if (hitCount === 0) minT = 0;
  const vertexColors = new Float32Array(vCount * 3);
  const unsel = getUnselectedRgb();
  for (let v = 0; v < vCount; v += 1) {
    const val = valuesMm[v] ?? -1;
    const rgb =
      activeMask && activeMask[v] === 0 ? unsel : mapWallThicknessColor(val, opts.minWallMm);
    vertexColors[v * 3] = rgb[0];
    vertexColors[v * 3 + 1] = rgb[1];
    vertexColors[v * 3 + 2] = rgb[2];
  }
  const warning =
    missCount > 0
      ? `${String(missCount)} inward ray(s) missed opposite wall (open edges or thin rim).`
      : null;
  return {
    minThicknessMm: minT,
    maxThicknessMm: maxT,
    meanThicknessMm: hitCount > 0 ? sumT / hitCount : 0,
    thinVertexCount: thinCount,
    thinPct: hitCount > 0 ? (thinCount / hitCount) * 100 : 0,
    sampleCount: hitCount,
    openRayMissCount: missCount,
    warning,
    vertexColors,
    valuesMm,
    thinnestPt,
    legendStops: buildThicknessLegendStops(opts.minWallMm),
  };
}
