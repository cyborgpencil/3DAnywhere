import type { ScanTransform, Vec3Mm } from '@3da/core';
import { prepareWeldedAnalysisMesh } from './scanDeviation';
import type { ScanCurvatureMode, ScanCurvatureResult } from './scanQualityAnalysis';
import type { ScanMeshData } from './scanTypes';

const COLOR_BLUE = [0x21 / 255, 0x66 / 255, 0xac / 255] as const;
const COLOR_NEUTRAL = [0xe8 / 255, 0xee / 255, 0xf2 / 255] as const;
const COLOR_ORANGE = [0xd9 / 255, 0x5f / 255, 0x02 / 255] as const;

function lerpRgb(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  t: number,
): readonly [number, number, number] {
  const k = Math.max(0, Math.min(1, t));
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}

function weldTopology(positions: Float32Array) {
  const vCount = Math.floor(positions.length / 3);
  const wMap = new Map<string, number>();
  const weldOf = new Int32Array(vCount);
  const wPos: number[] = [];
  for (let v = 0; v < vCount; v += 1) {
    const x = positions[v * 3] ?? 0;
    const y = positions[v * 3 + 1] ?? 0;
    const z = positions[v * 3 + 2] ?? 0;
    const k = `${String(Math.round(x * 1000))},${String(Math.round(y * 1000))},${String(Math.round(z * 1000))}`;
    let wid = wMap.get(k);
    if (wid === undefined) {
      wid = wMap.size;
      wMap.set(k, wid);
      wPos.push(x, y, z);
    }
    weldOf[v] = wid;
  }
  return { vCount, wCount: wMap.size, weldOf, wPos };
}

function accumulateCurvatureStats(
  positions: Float32Array,
  indices: Uint32Array,
  normalSign: 1 | -1,
  wCount: number,
  weldOf: Int32Array,
  wPos: readonly number[],
) {
  const adj: Set<number>[] = Array.from({ length: wCount }, () => new Set<number>());
  const angleSum = new Float64Array(wCount);
  const areaSum = new Float64Array(wCount);
  const wNorm = new Float64Array(wCount * 3);
  const triCount = Math.floor(indices.length / 3);

  for (let t = 0; t < triCount; t += 1) {
    const i0 = indices[t * 3] ?? 0;
    const i1 = indices[t * 3 + 1] ?? 0;
    const i2 = indices[t * 3 + 2] ?? 0;
    const w0 = weldOf[i0] ?? 0;
    const w1 = weldOf[i1] ?? 0;
    const w2 = weldOf[i2] ?? 0;
    if (w0 === w1 || w1 === w2 || w2 === w0) continue;
    const ws = [w0, w1, w2] as const;
    for (const [u, v] of [
      [w0, w1],
      [w1, w2],
      [w2, w0],
    ] as const) {
      adj[u]?.add(v);
      adj[v]?.add(u);
    }
    const ux = (positions[i1 * 3] ?? 0) - (positions[i0 * 3] ?? 0);
    const uy = (positions[i1 * 3 + 1] ?? 0) - (positions[i0 * 3 + 1] ?? 0);
    const uz = (positions[i1 * 3 + 2] ?? 0) - (positions[i0 * 3 + 2] ?? 0);
    const vx = (positions[i2 * 3] ?? 0) - (positions[i0 * 3] ?? 0);
    const vy = (positions[i2 * 3 + 1] ?? 0) - (positions[i0 * 3 + 1] ?? 0);
    const vz = (positions[i2 * 3 + 2] ?? 0) - (positions[i0 * 3 + 2] ?? 0);
    const rawX = (uy * vz - uz * vy) * normalSign;
    const rawY = (uz * vx - ux * vz) * normalSign;
    const rawZ = (ux * vy - uy * vx) * normalSign;
    const l = Math.hypot(rawX, rawY, rawZ);
    const area = 0.5 * l;
    for (let k = 0; k < 3; k += 1) {
      const a = ws[k] ?? 0;
      const b = ws[(k + 1) % 3] ?? 0;
      const c = ws[(k + 2) % 3] ?? 0;
      wNorm[a * 3] = (wNorm[a * 3] ?? 0) + (l > 1e-12 ? (rawX / l) * area : 0);
      wNorm[a * 3 + 1] = (wNorm[a * 3 + 1] ?? 0) + (l > 1e-12 ? (rawY / l) * area : 0);
      wNorm[a * 3 + 2] = (wNorm[a * 3 + 2] ?? 0) + (l > 1e-12 ? (rawZ / l) * area : area);
      areaSum[a] = (areaSum[a] ?? 0) + area / 3;
      const dux = (wPos[b * 3] ?? 0) - (wPos[a * 3] ?? 0);
      const duy = (wPos[b * 3 + 1] ?? 0) - (wPos[a * 3 + 1] ?? 0);
      const duz = (wPos[b * 3 + 2] ?? 0) - (wPos[a * 3 + 2] ?? 0);
      const dvx = (wPos[c * 3] ?? 0) - (wPos[a * 3] ?? 0);
      const dvy = (wPos[c * 3 + 1] ?? 0) - (wPos[a * 3 + 1] ?? 0);
      const dvz = (wPos[c * 3 + 2] ?? 0) - (wPos[a * 3 + 2] ?? 0);
      const denom = Math.max(1e-12, Math.hypot(dux, duy, duz) * Math.hypot(dvx, dvy, dvz));
      angleSum[a] =
        (angleSum[a] ?? 0) +
        Math.acos(Math.max(-1, Math.min(1, (dux * dvx + duy * dvy + duz * dvz) / denom)));
    }
  }
  return { adj, angleSum, areaSum, wNorm };
}

function evalVertexMeanCurvature(
  w: number,
  nbrs: ReadonlySet<number>,
  wPos: readonly number[],
  wNorm: Float64Array,
): number {
  let mx = 0;
  let my = 0;
  let mz = 0;
  let distSum = 0;
  const px = wPos[w * 3] ?? 0;
  const py = wPos[w * 3 + 1] ?? 0;
  const pz = wPos[w * 3 + 2] ?? 0;
  for (const n of nbrs) {
    const dx = (wPos[n * 3] ?? 0) - px;
    const dy = (wPos[n * 3 + 1] ?? 0) - py;
    const dz = (wPos[n * 3 + 2] ?? 0) - pz;
    mx += dx;
    my += dy;
    mz += dz;
    distSum += Math.hypot(dx, dy, dz);
  }
  const meanEdge2 = Math.max(1e-6, (distSum / nbrs.size) ** 2);
  const nx = wNorm[w * 3] ?? 0;
  const ny = wNorm[w * 3 + 1] ?? 0;
  const nz = wNorm[w * 3 + 2] ?? 1;
  const nl = Math.max(1e-12, Math.hypot(nx, ny, nz));
  const dotIn =
    (mx / nbrs.size) * (nx / nl) + (my / nbrs.size) * (ny / nl) + (mz / nbrs.size) * (nz / nl);
  return (-2 * dotIn) / meanEdge2;
}

/**
 * F6.6 — Computes discrete mean (`H`) or Gaussian (`K`) curvature per vertex on welded topology
 * and returns a colorblind-safe concave (blue) -> flat (neutral) -> convex (orange) map.
 */
export function computeCurvatureHeatmap(
  mesh: ScanMeshData,
  opts?: {
    readonly mode?: ScanCurvatureMode | undefined;
    readonly sourceTransform?: ScanTransform | undefined;
  },
): ScanCurvatureResult {
  const mode = opts?.mode ?? 'mean';
  const prep = prepareWeldedAnalysisMesh(mesh, opts?.sourceTransform);
  const { vCount, wCount, weldOf, wPos } = weldTopology(prep.handle.positions);
  const stats = accumulateCurvatureStats(
    prep.handle.positions,
    prep.handle.indices,
    prep.topology.normalSign,
    wCount,
    weldOf,
    wPos,
  );

  const wCurv = new Float32Array(wCount);
  let minC = Number.POSITIVE_INFINITY;
  let maxC = Number.NEGATIVE_INFINITY;
  let absSum = 0;
  let maxAbsW = 0;
  let worstPt: Vec3Mm | null = null;
  for (let w = 0; w < wCount; w += 1) {
    const nbrs = stats.adj[w];
    if (!nbrs || nbrs.size === 0) continue;
    const val =
      mode === 'gaussian'
        ? (Math.PI * 2 - (stats.angleSum[w] ?? Math.PI * 2)) /
          Math.max(1e-6, stats.areaSum[w] ?? 1e-6)
        : evalVertexMeanCurvature(w, nbrs, wPos, stats.wNorm);
    wCurv[w] = val;
    if (val < minC) minC = val;
    if (val > maxC) maxC = val;
    const av = Math.abs(val);
    absSum += av;
    if (av > maxAbsW) {
      maxAbsW = av;
      worstPt = { x: wPos[w * 3] ?? 0, y: wPos[w * 3 + 1] ?? 0, z: wPos[w * 3 + 2] ?? 0 };
    }
  }
  const span = Math.max(1e-4, Math.max(Math.abs(minC), Math.abs(maxC)));
  const vertexColors = new Float32Array(vCount * 3);
  for (let v = 0; v < vCount; v += 1) {
    const k = Math.max(-1, Math.min(1, (wCurv[weldOf[v] ?? 0] ?? 0) / span));
    const rgb =
      k >= 0 ? lerpRgb(COLOR_NEUTRAL, COLOR_ORANGE, k) : lerpRgb(COLOR_NEUTRAL, COLOR_BLUE, -k);
    vertexColors[v * 3] = rgb[0];
    vertexColors[v * 3 + 1] = rgb[1];
    vertexColors[v * 3 + 2] = rgb[2];
  }
  const minR =
    mode === 'mean' && maxAbsW > 1e-4
      ? 1 / maxAbsW
      : mode === 'gaussian' && maxC > 1e-4
        ? 1 / Math.sqrt(maxC)
        : null;
  const s = span.toFixed(2);
  return {
    mode,
    minCurvature: Number.isFinite(minC) ? minC : 0,
    maxCurvature: Number.isFinite(maxC) ? maxC : 0,
    meanAbsCurvature: absSum / Math.max(1, wCount),
    minRadiusMm: minR,
    worstPt,
    vertexColors,
    legendStops: [
      { valueLabel: `-${s}`, colorHex: '#2166ac' },
      { valueLabel: '0.00', colorHex: '#e8eef2' },
      { valueLabel: `+${s}`, colorHex: '#d95f02' },
    ],
  };
}
