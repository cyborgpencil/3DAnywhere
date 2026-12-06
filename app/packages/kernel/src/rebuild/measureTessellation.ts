import { KernelError } from '../api/types';
import type {
  KernelMeshData,
  MeasureElementRequest,
  MeasureElementResult,
} from '../protocol/types';

function segLengthMm(pos: Float32Array, i0: number, i1: number): number {
  const dx = (pos[i1 * 3] ?? 0) - (pos[i0 * 3] ?? 0);
  const dy = (pos[i1 * 3 + 1] ?? 0) - (pos[i0 * 3 + 1] ?? 0);
  const dz = (pos[i1 * 3 + 2] ?? 0) - (pos[i0 * 3 + 2] ?? 0);
  return Math.hypot(dx, dy, dz);
}

function triangleAreaMm2(pos: Float32Array, ia: number, ib: number, ic: number): number {
  const ax = pos[ia * 3] ?? 0;
  const ay = pos[ia * 3 + 1] ?? 0;
  const az = pos[ia * 3 + 2] ?? 0;
  const abx = (pos[ib * 3] ?? 0) - ax;
  const aby = (pos[ib * 3 + 1] ?? 0) - ay;
  const abz = (pos[ib * 3 + 2] ?? 0) - az;
  const acx = (pos[ic * 3] ?? 0) - ax;
  const acy = (pos[ic * 3 + 1] ?? 0) - ay;
  const acz = (pos[ic * 3 + 2] ?? 0) - az;
  const cx = aby * acz - abz * acy;
  const cy = abz * acx - abx * acz;
  const cz = abx * acy - aby * acx;
  return 0.5 * Math.hypot(cx, cy, cz);
}

function vertexKey(pos: Float32Array, idx: number): string {
  const x = Math.round((pos[idx * 3] ?? 0) * 1e4);
  const y = Math.round((pos[idx * 3 + 1] ?? 0) * 1e4);
  const z = Math.round((pos[idx * 3 + 2] ?? 0) * 1e4);
  return `${String(x)},${String(y)},${String(z)}`;
}

function measureEdgeTessellated(mesh: KernelMeshData, edgeId: number): number {
  const pos = mesh.edgePositionsMm;
  const groups = mesh.edgeGroups;
  if (pos === undefined || groups === undefined) {
    throw new KernelError('not-found', `Edge ${String(edgeId)} not found on mesh.`);
  }
  const matched = groups.filter((g) => g.edgeId === edgeId);
  if (matched.length === 0) {
    throw new KernelError('not-found', `Edge ${String(edgeId)} not found on shape.`);
  }
  let total = 0;
  for (const g of matched) {
    for (let i = 0; i + 1 < g.count; i += 2) {
      total += segLengthMm(pos, g.start + i, g.start + i + 1);
    }
  }
  return total;
}

function measureFaceTessellated(
  mesh: KernelMeshData,
  faceId: number,
): { readonly areaMm2: number; readonly perimeterMm: number } {
  const groups = (mesh.faceGroups ?? []).filter((g) => g.faceId === faceId);
  if (groups.length === 0) {
    throw new KernelError('not-found', `Face ${String(faceId)} not found on shape.`);
  }
  const { positionsMm: pos, indices } = mesh;
  let areaMm2 = 0;
  const edges = new Map<string, [number, number, number]>();
  for (const g of groups) {
    for (let t = g.start; t < g.start + g.count; t += 1) {
      const ia = indices[t * 3] ?? 0;
      const ib = indices[t * 3 + 1] ?? 0;
      const ic = indices[t * 3 + 2] ?? 0;
      areaMm2 += triangleAreaMm2(pos, ia, ib, ic);
      const triVerts: readonly [number, number][] = [
        [ia, ib],
        [ib, ic],
        [ic, ia],
      ];
      for (const [u, v] of triVerts) {
        const ku = vertexKey(pos, u);
        const kv = vertexKey(pos, v);
        const key = ku < kv ? `${ku}|${kv}` : `${kv}|${ku}`;
        const prev = edges.get(key);
        if (prev) prev[2] += 1;
        else edges.set(key, [u, v, 1]);
      }
    }
  }
  let perimeterMm = 0;
  for (const [u, v, uses] of edges.values()) {
    if (uses === 1) perimeterMm += segLengthMm(pos, u, v);
  }
  return { areaMm2, perimeterMm };
}

/** Computes element length or area/perimeter from tessellated mesh groups. */
export function measureElementFromTessellation(
  mesh: KernelMeshData,
  request: MeasureElementRequest,
): MeasureElementResult {
  if (request.kind === 'edge') {
    if (request.edgeId === undefined) {
      throw new KernelError('invalid-input', 'edgeId is required to measure an edge.');
    }
    return {
      kind: 'edge',
      approximate: true,
      lengthMm: measureEdgeTessellated(mesh, request.edgeId),
    };
  }
  if (request.faceId === undefined) {
    throw new KernelError('invalid-input', 'faceId is required to measure a face.');
  }
  const face = measureFaceTessellated(mesh, request.faceId);
  return {
    kind: 'face',
    approximate: true,
    areaMm2: face.areaMm2,
    perimeterMm: face.perimeterMm,
  };
}
