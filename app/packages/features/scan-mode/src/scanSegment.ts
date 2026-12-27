import { buildTriangleAdjacency, computeTriangleMeta } from './scanRegionSelect';
import type {
  ScanSegmentKind,
  ScanSegmentRegion,
  ScanSegmentationResult,
} from './scanMeshOpsTypes';
import type { ScanMeshData } from './scanTypes';

const PALETTE: readonly (readonly [string, readonly [number, number, number]])[] = [
  ['#2ec4c6', [0.18, 0.77, 0.78]],
  ['#ff9f1c', [1.0, 0.62, 0.11]],
  ['#6c8cff', [0.42, 0.55, 1.0]],
  ['#e86f88', [0.91, 0.44, 0.53]],
  ['#72c97a', [0.45, 0.79, 0.48]],
  ['#b786f5', [0.72, 0.53, 0.96]],
  ['#f0d056', [0.94, 0.82, 0.34]],
  ['#5cc2e8', [0.36, 0.76, 0.91]],
];

function classifyRegionKind(
  normals: Float32Array,
  centroids: Float32Array,
  tris: readonly number[],
): ScanSegmentKind {
  if (tris.length === 0) return 'freeform';
  let mx = 0;
  let my = 0;
  let mz = 0;
  for (const t of tris) {
    mx += normals[t * 3] ?? 0;
    my += normals[t * 3 + 1] ?? 0;
    mz += normals[t * 3 + 2] ?? 0;
  }
  const mLen = Math.hypot(mx, my, mz) || 1;
  const ax = mx / mLen;
  const ay = my / mLen;
  const az = mz / mLen;
  let minDot = 1;
  for (const t of tris) {
    const dot =
      (normals[t * 3] ?? 0) * ax + (normals[t * 3 + 1] ?? 0) * ay + (normals[t * 3 + 2] ?? 0) * az;
    if (dot < minDot) minDot = dot;
  }
  if (minDot > Math.cos((16 * Math.PI) / 180)) return 'flat';
  if (tris.length < 4) return 'freeform';
  // Check cylindrical signature: normals cluster perpendicular to one dominant axis.
  const candAxes: readonly (readonly [number, number, number])[] = [
    [0, 0, 1],
    [0, 1, 0],
    [1, 0, 0],
  ];
  for (const [cx, cy, cz] of candAxes) {
    let maxAbsDot = 0;
    let radSum = 0;
    let radSum2 = 0;
    for (const t of tris) {
      const ad = Math.abs(
        (normals[t * 3] ?? 0) * cx +
          (normals[t * 3 + 1] ?? 0) * cy +
          (normals[t * 3 + 2] ?? 0) * cz,
      );
      if (ad > maxAbsDot) maxAbsDot = ad;
      const px = centroids[t * 3] ?? 0;
      const py = centroids[t * 3 + 1] ?? 0;
      const pz = centroids[t * 3 + 2] ?? 0;
      const r = cx === 1 ? Math.hypot(py, pz) : cy === 1 ? Math.hypot(px, pz) : Math.hypot(px, py);
      radSum += r;
      radSum2 += r * r;
    }
    const meanR = radSum / tris.length;
    const stdR = Math.sqrt(Math.max(0, radSum2 / tris.length - meanR * meanR));
    if (maxAbsDot < 0.3 && meanR > 0.2 && stdR / meanR < 0.12) return 'cylindrical';
  }
  return 'freeform';
}

function buildVertexColorsForRegions(
  mesh: ScanMeshData,
  triangleRegionIds: Uint32Array,
  regions: readonly ScanSegmentRegion[],
): Float32Array {
  const vCount = Math.floor(mesh.positions.length / 3);
  const colors = new Float32Array(vCount * 3);
  const byId = new Map<number, readonly [number, number, number]>();
  for (const r of regions) byId.set(r.id, r.rgb);
  const triCount = Math.floor(mesh.indices.length / 3);
  for (let t = 0; t < triCount; t += 1) {
    const rgb = byId.get(triangleRegionIds[t] ?? 0) ?? [0.6, 0.65, 0.7];
    for (let k = 0; k < 3; k += 1) {
      const vi = (mesh.indices[t * 3 + k] ?? 0) * 3;
      colors[vi] = rgb[0];
      colors[vi + 1] = rgb[1];
      colors[vi + 2] = rgb[2];
    }
  }
  return colors;
}

function growRegionGroups(
  indices: Uint32Array,
  normals: Float32Array,
  angleDeg: number,
  allowedSet: ReadonlySet<number> | null,
): number[][] {
  const triCount = Math.floor(indices.length / 3);
  const adj = buildTriangleAdjacency(indices);
  const minDot = Math.cos((Math.max(2, Math.min(85, angleDeg)) * Math.PI) / 180);
  const visited = new Uint8Array(triCount);
  const groups: number[][] = [];
  for (let seed = 0; seed < triCount; seed += 1) {
    if (visited[seed] === 1 || (allowedSet && !allowedSet.has(seed))) continue;
    visited[seed] = 1;
    const queue = [seed];
    for (let h = 0; h < queue.length; h += 1) {
      const cur = queue[h] ?? 0;
      const nx = normals[cur * 3] ?? 0;
      const ny = normals[cur * 3 + 1] ?? 0;
      const nz = normals[cur * 3 + 2] ?? 0;
      for (const nb of adj[cur] ?? []) {
        if (visited[nb] === 1 || (allowedSet && !allowedSet.has(nb))) continue;
        const dot =
          nx * (normals[nb * 3] ?? 0) +
          ny * (normals[nb * 3 + 1] ?? 0) +
          nz * (normals[nb * 3 + 2] ?? 0);
        if (dot >= minDot) {
          visited[nb] = 1;
          queue.push(nb);
        }
      }
    }
    groups.push(queue);
  }
  return groups.sort((a, b) => b.length - a.length);
}

const FALLBACK_PALETTE: readonly [string, readonly [number, number, number]] = [
  '#2ec4c6',
  [0.18, 0.77, 0.78],
];

function finalizeSegmentation(
  mesh: ScanMeshData,
  normals: Float32Array,
  centroids: Float32Array,
  groups: readonly (readonly number[])[],
  angleDeg: number,
): ScanSegmentationResult {
  const sorted = [...groups].sort((a, b) => b.length - a.length);
  const triangleRegionIds = new Uint32Array(Math.floor(mesh.indices.length / 3));
  const regions: ScanSegmentRegion[] = sorted.map((tris, idx) => {
    const id = idx + 1;
    const kind = classifyRegionKind(normals, centroids, tris);
    const pal = PALETTE[idx % PALETTE.length] ?? FALLBACK_PALETTE;
    for (const t of tris) triangleRegionIds[t] = id;
    const labelKind = kind === 'flat' ? 'Flat' : kind === 'cylindrical' ? 'Cyl' : 'Free';
    return {
      id,
      label: `R${String(id)} ${labelKind}`,
      kind,
      triangleIndices: tris,
      colorHex: pal[0],
      rgb: pal[1],
    };
  });
  return {
    regions,
    triangleRegionIds,
    vertexColors: buildVertexColorsForRegions(mesh, triangleRegionIds, regions),
    angleDeg,
  };
}

function weldIndicesForAdjacency(positions: Float32Array, indices: Uint32Array): Uint32Array {
  const vCount = Math.floor(positions.length / 3);
  const remap = new Uint32Array(vCount);
  const map = new Map<string, number>();
  let nextId = 0;
  for (let i = 0; i < vCount; i += 1) {
    const x = Math.round((positions[i * 3] ?? 0) * 1e4);
    const y = Math.round((positions[i * 3 + 1] ?? 0) * 1e4);
    const z = Math.round((positions[i * 3 + 2] ?? 0) * 1e4);
    const key = `${String(x)},${String(y)},${String(z)}`;
    const hit = map.get(key);
    if (hit !== undefined) {
      remap[i] = hit;
    } else {
      map.set(key, nextId);
      remap[i] = nextId;
      nextId += 1;
    }
  }
  const out = new Uint32Array(indices.length);
  for (let i = 0; i < indices.length; i += 1) out[i] = remap[indices[i] ?? 0] ?? 0;
  return out;
}

/**
 * F1.8 Automatic mesh segmentation: dihedral-angle region growing followed by
 * flat / cylindrical / freeform classification and deterministic region colors.
 */
export function segmentMeshRegions(mesh: ScanMeshData, angleDeg = 25): ScanSegmentationResult {
  const { normals, centroids } = computeTriangleMeta(mesh.positions, mesh.indices);
  const weldedIdx = weldIndicesForAdjacency(mesh.positions, mesh.indices);
  const groups = growRegionGroups(weldedIdx, normals, angleDeg, null);
  return finalizeSegmentation(mesh, normals, centroids, groups, angleDeg);
}

/** Merges two or more segmented regions into one combined region. */
export function mergeSegmentRegions(
  mesh: ScanMeshData,
  current: ScanSegmentationResult,
  mergeIds: readonly number[],
): ScanSegmentationResult {
  const targetSet = new Set(mergeIds);
  if (targetSet.size < 2) return current;
  const kept = current.regions.filter((r) => !targetSet.has(r.id));
  const mergedTris = current.regions
    .filter((r) => targetSet.has(r.id))
    .flatMap((r) => r.triangleIndices);
  if (mergedTris.length === 0) return current;
  const { normals, centroids } = computeTriangleMeta(mesh.positions, mesh.indices);
  return finalizeSegmentation(
    mesh,
    normals,
    centroids,
    [mergedTris, ...kept.map((r) => r.triangleIndices)],
    current.angleDeg,
  );
}

/** Splits one segmented region into sub-regions using a tighter dihedral angle threshold. */
export function splitSegmentRegion(
  mesh: ScanMeshData,
  current: ScanSegmentationResult,
  regionId: number,
  tighterAngleDeg?: number,
): ScanSegmentationResult {
  const target = current.regions.find((r) => r.id === regionId);
  if (!target || target.triangleIndices.length < 2) return current;
  const { normals, centroids } = computeTriangleMeta(mesh.positions, mesh.indices);
  const nextAngle = Math.max(2, tighterAngleDeg ?? current.angleDeg * 0.5);
  const weldedIdx = weldIndicesForAdjacency(mesh.positions, mesh.indices);
  const subGroups = growRegionGroups(
    weldedIdx,
    normals,
    nextAngle,
    new Set(target.triangleIndices),
  );
  if (subGroups.length <= 1) return current;
  const others = current.regions.filter((r) => r.id !== regionId).map((r) => r.triangleIndices);
  return finalizeSegmentation(
    mesh,
    normals,
    centroids,
    [...others, ...subGroups],
    current.angleDeg,
  );
}
