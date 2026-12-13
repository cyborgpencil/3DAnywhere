import type { Point2D, Vec2Mm } from '@3da/core';
import type { WorldSolidMesh } from '@3da/render';
import {
  projectWorldToFacePlane,
  type FacePlane,
} from '../../../features/sketch-on-face/src/index';
import type { PlaneFrame } from '../../../features/view-cube/src/index';

/** Guess (2026-12-06): cap projected 2D ghost edges per body to keep SVG rendering fast. */
export const MAX_GHOST_FLAT_SEGMENTS = 20_000;

const MIN_SEG_LEN_SQ_MM = 1e-6;
const MAX_CACHE_ENTRIES = 64;

export type GhostFlatBodyOutline = {
  readonly bodyId: string;
  readonly pathD: string;
  readonly segmentCount: number;
  readonly truncated: boolean;
};

type EdgePair = readonly [number, number];

const bufferVersions = new WeakMap<Float32Array, number>();
let nextBufferVersion = 1;

function bufferVersionId(edgePositionsMm: Float32Array): number {
  const existing = bufferVersions.get(edgePositionsMm);
  if (existing !== undefined) return existing;
  const assigned = nextBufferVersion;
  nextBufferVersion += 1;
  bufferVersions.set(edgePositionsMm, assigned);
  return assigned;
}

function toFacePlane(plane: PlaneFrame | FacePlane): FacePlane {
  return 'originMm' in plane
    ? plane
    : { originMm: plane.origin, normal: plane.normal, xAxis: plane.xAxis };
}

function fmtCoord(n: number): string {
  const rounded = Math.round(n * 1000) / 1000;
  return Object.is(rounded, -0) ? '0' : String(rounded);
}

function quantKey(pt: Vec2Mm): string {
  return `${String(Math.round(pt.x * 1000))}:${String(Math.round(pt.y * 1000))}`;
}

function edgeKey(a: number, b: number): string {
  return a < b ? `${String(a)}|${String(b)}` : `${String(b)}|${String(a)}`;
}

/** Stable memoisation key combining body id, edge buffer version, and sketch plane. */
export function ghostFlatMemoKey(
  bodyId: string,
  edgePositionsMm: Float32Array,
  plane: PlaneFrame | FacePlane,
): string {
  const fp = toFacePlane(plane);
  const o = `${fmtCoord(fp.originMm.x)},${fmtCoord(fp.originMm.y)},${fmtCoord(fp.originMm.z)}`;
  const n = `${fmtCoord(fp.normal.x)},${fmtCoord(fp.normal.y)},${fmtCoord(fp.normal.z)}`;
  const x = `${fmtCoord(fp.xAxis.x)},${fmtCoord(fp.xAxis.y)},${fmtCoord(fp.xAxis.z)}`;
  return `${bodyId}|v${String(bufferVersionId(edgePositionsMm))}|${o}|${n}|${x}`;
}

function collectUniqueProjectedEdges(
  edgePositionsMm: Float32Array,
  plane: FacePlane,
  maxSegments: number,
): { points: Vec2Mm[]; edges: EdgePair[]; truncated: boolean } {
  const points: Vec2Mm[] = [];
  const keyToIdx = new Map<string, number>();
  const seenEdges = new Set<string>();
  const edges: EdgePair[] = [];
  let truncated = false;

  const intern = (pt: Vec2Mm): number => {
    const key = quantKey(pt);
    const hit = keyToIdx.get(key);
    if (hit !== undefined) return hit;
    const idx = points.length;
    points.push(pt);
    keyToIdx.set(key, idx);
    return idx;
  };

  for (let i = 0; i + 5 < edgePositionsMm.length; i += 6) {
    const a2 = projectWorldToFacePlane(
      {
        x: edgePositionsMm[i] ?? 0,
        y: edgePositionsMm[i + 1] ?? 0,
        z: edgePositionsMm[i + 2] ?? 0,
      },
      plane,
    );
    const b2 = projectWorldToFacePlane(
      {
        x: edgePositionsMm[i + 3] ?? 0,
        y: edgePositionsMm[i + 4] ?? 0,
        z: edgePositionsMm[i + 5] ?? 0,
      },
      plane,
    );
    const dx = b2.x - a2.x;
    const dy = b2.y - a2.y;
    if (dx * dx + dy * dy < MIN_SEG_LEN_SQ_MM) continue;
    const ia = intern(a2);
    const ib = intern(b2);
    if (ia === ib) continue;
    const ek = edgeKey(ia, ib);
    if (seenEdges.has(ek)) continue;
    if (edges.length >= maxSegments) {
      truncated = true;
      break;
    }
    seenEdges.add(ek);
    edges.push([ia, ib]);
  }
  return { points, edges, truncated };
}

function formatSegment(points: readonly Vec2Mm[], a: number, b: number): string {
  const pa = points[a];
  const pb = points[b];
  if (!pa || !pb) return '';
  return `M${fmtCoord(pa.x)} ${fmtCoord(pa.y)}L${fmtCoord(pb.x)} ${fmtCoord(pb.y)}`;
}

function peelDegreeOneEdges(
  adj: readonly number[][],
  edges: readonly EdgePair[],
  points: readonly Vec2Mm[],
  used: Uint8Array,
  parts: string[],
): void {
  const deg = adj.map((list) => list.length);
  const queue: number[] = [];
  for (let v = 0; v < deg.length; v += 1) {
    if (deg[v] === 1) queue.push(v);
  }
  while (queue.length > 0) {
    const v = queue.pop();
    if (v === undefined || (deg[v] ?? 0) !== 1) continue;
    const incident = (adj[v] ?? []).find((e) => used[e] === 0);
    if (incident === undefined) continue;
    const pair = edges[incident];
    if (!pair) continue;
    used[incident] = 1;
    parts.push(formatSegment(points, pair[0], pair[1]));
    for (const end of pair) {
      const nextDeg = (deg[end] ?? 0) - 1;
      deg[end] = nextDeg;
      if (nextDeg === 1) queue.push(end);
    }
  }
}

function walkAndEmitCycles(
  adj: readonly number[][],
  edges: readonly EdgePair[],
  points: readonly Vec2Mm[],
  used: Uint8Array,
  parts: string[],
): void {
  for (let startEdge = 0; startEdge < edges.length; startEdge += 1) {
    if (used[startEdge] === 1) continue;
    const firstPair = edges[startEdge];
    if (!firstPair) continue;
    used[startEdge] = 1;
    const walkEdges: number[] = [startEdge];
    const verts: number[] = [firstPair[0], firstPair[1]];
    const posInWalk = new Map<number, number>([
      [firstPair[0], 0],
      [firstPair[1], 1],
    ]);
    let closedAt = -1;
    while (closedAt < 0) {
      const curr = verts[verts.length - 1];
      if (curr === undefined) break;
      const nextEdge = (adj[curr] ?? []).find((e) => used[e] === 0);
      if (nextEdge === undefined) break;
      const pair = edges[nextEdge];
      if (!pair) break;
      used[nextEdge] = 1;
      walkEdges.push(nextEdge);
      const nextVert = pair[0] === curr ? pair[1] : pair[0];
      const hit = posInWalk.get(nextVert);
      if (hit !== undefined) {
        closedAt = hit;
        break;
      }
      posInWalk.set(nextVert, verts.length);
      verts.push(nextVert);
    }
    if (closedAt >= 0) {
      for (let i = 0; i < closedAt; i += 1) {
        const pair = edges[walkEdges[i] ?? -1];
        if (pair) parts.push(formatSegment(points, pair[0], pair[1]));
      }
      const cycleVerts = verts.slice(closedAt);
      const cmds = cycleVerts.map((vi, idx) => {
        const pt = points[vi];
        if (!pt) return '';
        return `${idx === 0 ? 'M' : 'L'}${fmtCoord(pt.x)} ${fmtCoord(pt.y)}`;
      });
      parts.push(`${cmds.join('')}Z`);
    } else {
      for (const ei of walkEdges) {
        const pair = edges[ei];
        if (pair) parts.push(formatSegment(points, pair[0], pair[1]));
      }
    }
  }
}

/** Projects 3D mesh edges onto a sketch plane into a single welded SVG `<path>` string. */
export function projectEdgesToFlatOutline(
  edgePositionsMm: Float32Array,
  plane: PlaneFrame | FacePlane,
  maxSegments: number = MAX_GHOST_FLAT_SEGMENTS,
): Omit<GhostFlatBodyOutline, 'bodyId'> {
  const { points, edges, truncated } = collectUniqueProjectedEdges(
    edgePositionsMm,
    toFacePlane(plane),
    maxSegments,
  );
  if (edges.length === 0) {
    return { pathD: '', segmentCount: 0, truncated };
  }
  const adj: number[][] = Array.from({ length: points.length }, () => []);
  for (let i = 0; i < edges.length; i += 1) {
    const pair = edges[i];
    if (!pair) continue;
    adj[pair[0]]?.push(i);
    adj[pair[1]]?.push(i);
  }
  const used = new Uint8Array(edges.length);
  const parts: string[] = [];
  peelDegreeOneEdges(adj, edges, points, used, parts);
  walkAndEmitCycles(adj, edges, points, used, parts);
  return {
    pathD: parts.join(''),
    segmentCount: edges.length,
    truncated,
  };
}

/** Builds memoised 2D ghost outlines for eye-on ghost bodies with feature edges. */
export function buildGhostFlatOutlines(
  ghostSolids: readonly WorldSolidMesh[],
  plane: PlaneFrame | FacePlane,
  cache: Map<string, GhostFlatBodyOutline> = new Map(),
): readonly GhostFlatBodyOutline[] {
  const out: GhostFlatBodyOutline[] = [];
  for (const solid of ghostSolids) {
    if (solid.preview || !solid.ghost) continue;
    const keyId = solid.bodyId ?? solid.handleId;
    const edgePositionsMm = solid.mesh.edgePositionsMm;
    if (!edgePositionsMm || edgePositionsMm.length < 6) continue;
    const key = ghostFlatMemoKey(keyId, edgePositionsMm, plane);
    let entry = cache.get(key);
    if (!entry) {
      const projected = projectEdgesToFlatOutline(edgePositionsMm, plane);
      entry = { bodyId: keyId, ...projected };
      if (cache.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = cache.keys().next().value;
        if (oldestKey !== undefined) cache.delete(oldestKey);
      }
      cache.set(key, entry);
    }
    if (entry.pathD !== '') out.push(entry);
  }
  return out;
}

/** Computes the exact 2D affine SVG `matrix(...)` mapping sketch mm to screen CSS px. */
export function computeGhostFlatSvgTransform(toScreen: (pt: Vec2Mm) => Point2D): string {
  const o = toScreen({ x: 0, y: 0 });
  const px = toScreen({ x: 1, y: 0 });
  const py = toScreen({ x: 0, y: 1 });
  const a = px.x - o.x;
  const b = px.y - o.y;
  const c = py.x - o.x;
  const d = py.y - o.y;
  return `matrix(${fmtCoord(a)} ${fmtCoord(b)} ${fmtCoord(c)} ${fmtCoord(d)} ${fmtCoord(o.x)} ${fmtCoord(o.y)})`;
}
