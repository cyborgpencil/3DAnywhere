import {
  checkTriangleBudget,
  createPolygonMesh,
  faceCorners,
  faceCountOf,
  triangleCountOf,
  vertexCountOf,
} from './polygonMesh';
import { buildEdgeRemap, uniqueValidIndices } from './meshEditUtils';
import { MeshError, type MeshEditResult, type PolygonMesh } from './types';

export type SubdivideOptions = {
  /** Selected faces to subdivide; when omitted or empty, subdivides the entire mesh. */
  readonly faceIndices?: readonly number[] | undefined;
  /** Number of cuts per edge (`1..4`, default `1`). */
  readonly cuts?: number | undefined;
  /** `0..1` smoothing factor toward Catmull-Clark smoothed base vertices (default `0`). */
  readonly smoothness?: number | undefined;
};

export type SubdivideResult = MeshEditResult & {
  readonly triangleCount: number;
  readonly warning: boolean;
};

function addVec3(positions: number[], x: number, y: number, z: number): number {
  const id = positions.length / 3;
  positions.push(x, y, z);
  return id;
}

function lerpPos(
  p: Float32Array,
  a: number,
  b: number,
  t: number,
): readonly [number, number, number] {
  const ax = p[a * 3] ?? 0;
  const ay = p[a * 3 + 1] ?? 0;
  const az = p[a * 3 + 2] ?? 0;
  return [
    ax + ((p[b * 3] ?? 0) - ax) * t,
    ay + ((p[b * 3 + 1] ?? 0) - ay) * t,
    az + ((p[b * 3 + 2] ?? 0) - az) * t,
  ];
}

function faceCentroid(p: Float32Array, corners: Uint32Array): readonly [number, number, number] {
  let sx = 0;
  let sy = 0;
  let sz = 0;
  for (const c of corners) {
    sx += p[c * 3] ?? 0;
    sy += p[c * 3 + 1] ?? 0;
    sz += p[c * 3 + 2] ?? 0;
  }
  const n = Math.max(1, corners.length);
  return [sx / n, sy / n, sz / n];
}

function estimateSubdividedTriangles(
  mesh: PolygonMesh,
  selected: ReadonlySet<number>,
  cuts: number,
): number {
  const nSub = cuts + 1;
  let tris = 0;
  for (let f = 0; f < faceCountOf(mesh); f += 1) {
    const k = faceCorners(mesh, f).length;
    if (!selected.has(f)) {
      tris += k - 2;
    } else if (k === 4) {
      tris += nSub * nSub * 2;
    } else if (k === 3) {
      tris += nSub * nSub;
    } else {
      tris += k * 2;
    }
  }
  return tris;
}

function applySmoothingPass(
  mesh: PolygonMesh,
  positions: number[],
  selectedSet: ReadonlySet<number>,
  smoothness: number,
): void {
  if (smoothness <= 0) return;
  const vCount = vertexCountOf(mesh);
  const sum = new Float64Array(vCount * 3);
  const counts = new Uint32Array(vCount);
  for (let f = 0; f < faceCountOf(mesh); f += 1) {
    if (!selectedSet.has(f)) continue;
    const corners = faceCorners(mesh, f);
    for (let i = 0; i < corners.length; i += 1) {
      const v = corners[i] ?? 0;
      const prev = corners[(i + corners.length - 1) % corners.length] ?? 0;
      const next = corners[(i + 1) % corners.length] ?? 0;
      sum[v * 3] =
        (sum[v * 3] ?? 0) + (mesh.positionsMm[prev * 3] ?? 0) + (mesh.positionsMm[next * 3] ?? 0);
      sum[v * 3 + 1] =
        (sum[v * 3 + 1] ?? 0) +
        (mesh.positionsMm[prev * 3 + 1] ?? 0) +
        (mesh.positionsMm[next * 3 + 1] ?? 0);
      sum[v * 3 + 2] =
        (sum[v * 3 + 2] ?? 0) +
        (mesh.positionsMm[prev * 3 + 2] ?? 0) +
        (mesh.positionsMm[next * 3 + 2] ?? 0);
      counts[v] = (counts[v] ?? 0) + 2;
    }
  }
  for (let v = 0; v < vCount; v += 1) {
    const n = counts[v] ?? 0;
    if (n === 0) continue;
    const px = positions[v * 3] ?? 0;
    const py = positions[v * 3 + 1] ?? 0;
    const pz = positions[v * 3 + 2] ?? 0;
    const avgX = (sum[v * 3] ?? 0) / n;
    const avgY = (sum[v * 3 + 1] ?? 0) / n;
    const avgZ = (sum[v * 3 + 2] ?? 0) / n;
    positions[v * 3] = px + (avgX - px) * smoothness;
    positions[v * 3 + 1] = py + (avgY - py) * smoothness;
    positions[v * 3 + 2] = pz + (avgZ - pz) * smoothness;
  }
}

type EdgeSplitter = ((a: number, b: number) => number[]) & {
  readonly peek: (a: number, b: number) => number[];
};

function createEdgeSplitter(
  basePositions: Float32Array,
  positions: number[],
  cuts: number,
): EdgeSplitter {
  const cache = new Map<string, number[]>();
  const getOrCreate = (a: number, b: number): number[] => {
    const forward = a < b;
    const lo = forward ? a : b;
    const hi = forward ? b : a;
    const key = `${String(lo)}_${String(hi)}`;
    let inner = cache.get(key);
    if (!inner) {
      inner = [];
      for (let i = 1; i <= cuts; i += 1) {
        const [x, y, z] = lerpPos(basePositions, lo, hi, i / (cuts + 1));
        inner.push(addVec3(positions, x, y, z));
      }
      cache.set(key, inner);
    }
    return forward ? inner : [...inner].reverse();
  };
  const peek = (a: number, b: number): number[] => {
    const forward = a < b;
    const lo = forward ? a : b;
    const hi = forward ? b : a;
    const inner = cache.get(`${String(lo)}_${String(hi)}`);
    if (!inner) return [];
    return forward ? inner : [...inner].reverse();
  };
  return Object.assign(getOrCreate, { peek });
}

function emitSubdividedQuad(
  corners: Uint32Array,
  edgePoints: EdgeSplitter,
  positions: number[],
  cuts: number,
  outIndices: number[],
  outOffsets: number[],
): void {
  const n = cuts + 1;
  const c0 = corners[0] ?? 0;
  const c1 = corners[1] ?? 0;
  const c2 = corners[2] ?? 0;
  const c3 = corners[3] ?? 0;
  const bottom = [c0, ...edgePoints(c0, c1), c1];
  const top = [c3, ...edgePoints(c3, c2), c2];
  const left = [c0, ...edgePoints(c0, c3), c3];
  const right = [c1, ...edgePoints(c1, c2), c2];
  const grid: number[][] = [];
  for (let row = 0; row <= n; row += 1) {
    if (row === 0) {
      grid.push(bottom);
      continue;
    }
    if (row === n) {
      grid.push(top);
      continue;
    }
    const line: number[] = [left[row] ?? 0];
    const lIdx = left[row] ?? 0;
    const rIdx = right[row] ?? 0;
    const lx = positions[lIdx * 3] ?? 0;
    const ly = positions[lIdx * 3 + 1] ?? 0;
    const lz = positions[lIdx * 3 + 2] ?? 0;
    const rx = positions[rIdx * 3] ?? 0;
    const ry = positions[rIdx * 3 + 1] ?? 0;
    const rz = positions[rIdx * 3 + 2] ?? 0;
    for (let col = 1; col < n; col += 1) {
      const t = col / n;
      line.push(addVec3(positions, lx + (rx - lx) * t, ly + (ry - ly) * t, lz + (rz - lz) * t));
    }
    line.push(rIdx);
    grid.push(line);
  }
  for (let row = 0; row < n; row += 1) {
    for (let col = 0; col < n; col += 1) {
      outIndices.push(
        grid[row]?.[col] ?? 0,
        grid[row]?.[col + 1] ?? 0,
        grid[row + 1]?.[col + 1] ?? 0,
        grid[row + 1]?.[col] ?? 0,
      );
      outOffsets.push(outIndices.length);
    }
  }
}

function emitSubdividedTriangle(
  corners: Uint32Array,
  edgePoints: EdgeSplitter,
  positions: number[],
  cuts: number,
  outIndices: number[],
  outOffsets: number[],
): void {
  const n = cuts + 1;
  const c0 = corners[0] ?? 0;
  const c1 = corners[1] ?? 0;
  const c2 = corners[2] ?? 0;
  const e01 = [c0, ...edgePoints(c0, c1), c1];
  const e02 = [c0, ...edgePoints(c0, c2), c2];
  const e12 = [c1, ...edgePoints(c1, c2), c2];
  const rows: number[][] = [];
  for (let r = 0; r <= n; r += 1) {
    const count = n - r;
    if (r === 0) {
      rows.push(e01);
      continue;
    }
    if (count === 0) {
      rows.push([c2]);
      continue;
    }
    const start = e02[r] ?? 0;
    const end = e12[r] ?? 0;
    const row: number[] = [start];
    const sx = positions[start * 3] ?? 0;
    const sy = positions[start * 3 + 1] ?? 0;
    const sz = positions[start * 3 + 2] ?? 0;
    const ex = positions[end * 3] ?? 0;
    const ey = positions[end * 3 + 1] ?? 0;
    const ez = positions[end * 3 + 2] ?? 0;
    for (let k = 1; k < count; k += 1) {
      const t = k / count;
      row.push(addVec3(positions, sx + (ex - sx) * t, sy + (ey - sy) * t, sz + (ez - sz) * t));
    }
    row.push(end);
    rows.push(row);
  }
  for (let r = 0; r < n; r += 1) {
    const lo = rows[r] ?? [];
    const hi = rows[r + 1] ?? [];
    for (let k = 0; k < n - r; k += 1) {
      outIndices.push(lo[k] ?? 0, lo[k + 1] ?? 0, hi[k] ?? 0);
      outOffsets.push(outIndices.length);
      if (k + 1 < hi.length) {
        outIndices.push(lo[k + 1] ?? 0, hi[k + 1] ?? 0, hi[k] ?? 0);
        outOffsets.push(outIndices.length);
      }
    }
  }
}

function emitSubdividedNgon(
  basePositions: Float32Array,
  corners: Uint32Array,
  edgePoints: EdgeSplitter,
  positions: number[],
  outIndices: number[],
  outOffsets: number[],
): void {
  const [cx, cy, cz] = faceCentroid(basePositions, corners);
  const center = addVec3(positions, cx, cy, cz);
  const rings = Array.from(corners, (c, i) => {
    const next = corners[(i + 1) % corners.length] ?? 0;
    const mids = edgePoints(c, next);
    return { c, mid: mids[Math.floor(mids.length / 2)] ?? c };
  });
  for (let i = 0; i < corners.length; i += 1) {
    const prevMid = rings[(i + corners.length - 1) % corners.length]?.mid ?? 0;
    const cur = rings[i];
    if (!cur) continue;
    outIndices.push(prevMid, cur.c, cur.mid, center);
    outOffsets.push(outIndices.length);
  }
}

/**
 * Subdivides selected faces (or the full mesh when none are selected) with `cuts` (`1..4`)
 * and optional Catmull-Clark smoothing (`0..1`). Refuses meshes that exceed the 2M triangle cap.
 */
export function subdivideMesh(mesh: PolygonMesh, options: SubdivideOptions = {}): SubdivideResult {
  const cuts = Math.min(4, Math.max(1, Math.round(options.cuts ?? 1)));
  const smoothness = Math.min(1, Math.max(0, options.smoothness ?? 0));
  const fCount = faceCountOf(mesh);
  const picked = options.faceIndices ? uniqueValidIndices(options.faceIndices, fCount) : [];
  const selectedSet = new Set(
    picked.length > 0 ? picked : Array.from({ length: fCount }, (_, i) => i),
  );
  const projectedTris = estimateSubdividedTriangles(mesh, selectedSet, cuts);
  const budget = checkTriangleBudget(projectedTris);
  if (budget === 'refuse') {
    throw new MeshError('too-large', 'Subdivide exceeds the 2,000,000 triangle limit.');
  }
  const positions = Array.from(mesh.positionsMm);
  applySmoothingPass(mesh, positions, selectedSet, smoothness);
  const smoothedBase = Float32Array.from(positions);
  const edgePoints = createEdgeSplitter(smoothedBase, positions, cuts);
  // Pre-seed splits on every selected face edge so adjacent unselected faces insert matching vertices (no T-junctions).
  for (const f of selectedSet) {
    const corners = faceCorners(mesh, f);
    for (let i = 0; i < corners.length; i += 1) {
      edgePoints(corners[i] ?? 0, corners[(i + 1) % corners.length] ?? 0);
    }
  }
  const outOffsets: number[] = [0];
  const outIndices: number[] = [];
  const faceMap = new Int32Array(fCount).fill(-1);
  for (let f = 0; f < fCount; f += 1) {
    const corners = faceCorners(mesh, f);
    if (!selectedSet.has(f)) {
      faceMap[f] = outOffsets.length - 1;
      for (let i = 0; i < corners.length; i += 1) {
        const c = corners[i] ?? 0;
        const nextC = corners[(i + 1) % corners.length] ?? 0;
        outIndices.push(c, ...edgePoints.peek(c, nextC));
      }
      outOffsets.push(outIndices.length);
      continue;
    }
    faceMap[f] = outOffsets.length - 1;
    if (corners.length === 4) {
      emitSubdividedQuad(corners, edgePoints, positions, cuts, outIndices, outOffsets);
    } else if (corners.length === 3) {
      emitSubdividedTriangle(corners, edgePoints, positions, cuts, outIndices, outOffsets);
    } else {
      emitSubdividedNgon(smoothedBase, corners, edgePoints, positions, outIndices, outOffsets);
    }
  }
  const next = createPolygonMesh(
    Float32Array.from(positions),
    Uint32Array.from(outOffsets),
    Uint32Array.from(outIndices),
  );
  const vCount = vertexCountOf(mesh);
  const vertexMap = Int32Array.from({ length: vCount }, (_, i) => i);
  const triCount = triangleCountOf(next);
  return {
    mesh: next,
    remap: { vertexMap, edgeMap: buildEdgeRemap(mesh, next, vertexMap), faceMap },
    triangleCount: triCount,
    warning: checkTriangleBudget(triCount) === 'warn',
  };
}
