import type { CamStockBox, Vec3Mm } from '@3da/core';
import type { DropTriangle } from './dropCutter';

export type FlowlineMeshFaceGroup = {
  readonly start: number;
  readonly count: number;
  readonly faceId: number;
  readonly role?: string | undefined;
};

export type FlowlineMeshEdgeGroup = {
  readonly start: number;
  readonly count: number;
  readonly edgeId: number;
};

export type FlowlineSourceMesh = {
  readonly handleId: string;
  readonly positionsMm: Float32Array;
  readonly indices: Uint32Array;
  readonly boundingBoxMm?: { readonly min: Vec3Mm; readonly max: Vec3Mm } | undefined;
  readonly faceGroups?: readonly FlowlineMeshFaceGroup[] | undefined;
  readonly edgePositionsMm?: Float32Array | undefined;
  readonly edgeGroups?: readonly FlowlineMeshEdgeGroup[] | undefined;
};

export type FlowlineMeshWithFaces = {
  readonly positions: Float32Array;
  readonly indices: Uint32Array;
  readonly faceGroups?: readonly FlowlineMeshFaceGroup[] | undefined;
};

export type FlowlineFaceOption = {
  readonly id: string;
  readonly handleId: string;
  readonly faceId: number;
  readonly label: string;
  readonly triStart: number;
  readonly triCount: number;
};

export type FlowlineGuideOption = {
  readonly id: string;
  readonly handleId: string;
  readonly edgeId: number;
  readonly label: string;
  readonly lengthMm: number;
  readonly points: readonly Vec3Mm[];
};

export function polylineLengthMm(pts: readonly Vec3Mm[]): number {
  let len = 0;
  for (let i = 1; i < pts.length; i += 1) {
    const a = pts[i - 1];
    const b = pts[i];
    if (a && b) len += Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  }
  return len;
}

function samePoint(a: Vec3Mm, b: Vec3Mm, eps = 1e-4): boolean {
  return Math.abs(a.x - b.x) < eps && Math.abs(a.y - b.y) < eps && Math.abs(a.z - b.z) < eps;
}

function extractEdgePolyline(pos: Float32Array, group: FlowlineMeshEdgeGroup): Vec3Mm[] {
  const pts: Vec3Mm[] = [];
  for (let i = 0; i + 1 < group.count; i += 2) {
    const aBase = (group.start + i) * 3;
    const bBase = (group.start + i + 1) * 3;
    if (bBase + 2 >= pos.length) break;
    const a: Vec3Mm = {
      x: pos[aBase] ?? 0,
      y: pos[aBase + 1] ?? 0,
      z: pos[aBase + 2] ?? 0,
    };
    const b: Vec3Mm = {
      x: pos[bBase] ?? 0,
      y: pos[bBase + 1] ?? 0,
      z: pos[bBase + 2] ?? 0,
    };
    const last = pts[pts.length - 1];
    if (!last || !samePoint(last, a)) pts.push(a);
    if (!samePoint(a, b)) pts.push(b);
  }
  return pts;
}

function boundsOfPositions(positionsMm: Float32Array): { min: Vec3Mm; max: Vec3Mm } | null {
  if (positionsMm.length < 3) return null;
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i + 2 < positionsMm.length; i += 3) {
    const x = positionsMm[i] ?? 0;
    const y = positionsMm[i + 1] ?? 0;
    const z = positionsMm[i + 2] ?? 0;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  }
  return Number.isFinite(minX)
    ? { min: { x: minX, y: minY, z: minZ }, max: { x: maxX, y: maxY, z: maxZ } }
    : null;
}

function makeGuideOption(
  handleId: string,
  edgeId: number,
  label: string,
  points: readonly Vec3Mm[],
): FlowlineGuideOption {
  return {
    id: `${handleId}:edge:${String(edgeId)}`,
    handleId,
    edgeId,
    label,
    lengthMm: polylineLengthMm(points),
    points,
  };
}

function synthesizeTopBoxGuides(handleId: string, min: Vec3Mm, max: Vec3Mm): FlowlineGuideOption[] {
  const z = max.z;
  return [
    makeGuideOption(handleId, 1, 'North Edge', [
      { x: min.x, y: max.y, z },
      { x: max.x, y: max.y, z },
    ]),
    makeGuideOption(handleId, 2, 'South Edge', [
      { x: min.x, y: min.y, z },
      { x: max.x, y: min.y, z },
    ]),
    makeGuideOption(handleId, 3, 'West Edge', [
      { x: min.x, y: min.y, z },
      { x: min.x, y: max.y, z },
    ]),
    makeGuideOption(handleId, 4, 'East Edge', [
      { x: max.x, y: min.y, z },
      { x: max.x, y: max.y, z },
    ]),
  ];
}

/** Extracts selectable face-set records and boundary guide curves from part meshes. */
export function extractFlowlineOptions(meshes: readonly FlowlineSourceMesh[]): {
  readonly faces: readonly FlowlineFaceOption[];
  readonly guides: readonly FlowlineGuideOption[];
} {
  const faces: FlowlineFaceOption[] = [];
  const guides: FlowlineGuideOption[] = [];

  for (const mesh of meshes) {
    for (const fg of mesh.faceGroups ?? []) {
      const role = fg.role ? ` (${fg.role})` : '';
      faces.push({
        id: `${mesh.handleId}:face:${String(fg.faceId)}`,
        handleId: mesh.handleId,
        faceId: fg.faceId,
        label: `Face ${String(fg.faceId)}${role}`,
        triStart: fg.start,
        triCount: fg.count,
      });
    }
    const edgeCountBefore = guides.length;
    if (mesh.edgePositionsMm && mesh.edgeGroups && mesh.edgeGroups.length > 0) {
      for (const eg of mesh.edgeGroups) {
        const pts = extractEdgePolyline(mesh.edgePositionsMm, eg);
        if (pts.length < 2) continue;
        const opt = makeGuideOption(mesh.handleId, eg.edgeId, `Edge ${String(eg.edgeId)}`, pts);
        if (opt.lengthMm > 1e-3) guides.push(opt);
      }
    }
    if (guides.length === edgeCountBefore) {
      const bbox = mesh.boundingBoxMm ?? boundsOfPositions(mesh.positionsMm);
      if (bbox) guides.push(...synthesizeTopBoxGuides(mesh.handleId, bbox.min, bbox.max));
    }
  }
  return { faces, guides };
}

function guideMidpoint(pts: readonly Vec3Mm[]): Vec3Mm {
  const a = pts[0] ?? { x: 0, y: 0, z: 0 };
  const b = pts[pts.length - 1] ?? a;
  const mid = pts[Math.floor(pts.length / 2)] ?? a;
  return {
    x: (a.x + mid.x + b.x) / 3,
    y: (a.y + mid.y + b.y) / 3,
    z: (a.z + mid.z + b.z) / 3,
  };
}

/** Picks two long, well-separated guides (preferring elevated top boundaries) as defaults. */
export function pickDefaultFlowlineGuides(
  guides: readonly FlowlineGuideOption[],
): readonly [FlowlineGuideOption | null, FlowlineGuideOption | null] {
  if (guides.length === 0) return [null, null];
  const sorted = [...guides].sort((a, b) => {
    const za = guideMidpoint(a.points).z;
    const zb = guideMidpoint(b.points).z;
    if (Math.abs(zb - za) > 0.5) return zb - za;
    return b.lengthMm - a.lengthMm;
  });
  const first = sorted[0] ?? null;
  if (!first) return [null, null];
  const m1 = guideMidpoint(first.points);
  let bestSecond: FlowlineGuideOption | null = null;
  let bestScore = -Infinity;
  for (const cand of sorted.slice(1)) {
    const m2 = guideMidpoint(cand.points);
    const sep = Math.hypot(m2.x - m1.x, m2.y - m1.y);
    const zPenalty = Math.abs(m2.z - m1.z) * 2;
    const score = sep + cand.lengthMm * 0.25 - zPenalty;
    if (score > bestScore) {
      bestScore = score;
      bestSecond = cand;
    }
  }
  return [first, bestSecond ?? first];
}

/** Derives opposite top stock edge curves as fallback guides when no edge guides are supplied. */
export function deriveStockTopGuides(stock: CamStockBox): readonly [Vec3Mm[], Vec3Mm[]] {
  const { min, max } = stock;
  const z = max.z;
  return [
    [
      { x: min.x, y: max.y, z },
      { x: max.x, y: max.y, z },
    ],
    [
      { x: min.x, y: min.y, z },
      { x: max.x, y: min.y, z },
    ],
  ];
}

function makeDropTriangle(p: Float32Array, ia: number, ib: number, ic: number): DropTriangle {
  const ax = p[ia] ?? 0;
  const ay = p[ia + 1] ?? 0;
  const az = p[ia + 2] ?? 0;
  const bx = p[ib] ?? 0;
  const by = p[ib + 1] ?? 0;
  const bz = p[ib + 2] ?? 0;
  const cx = p[ic] ?? 0;
  const cy = p[ic + 1] ?? 0;
  const cz = p[ic + 2] ?? 0;
  return {
    ax,
    ay,
    az,
    bx,
    by,
    bz,
    cx,
    cy,
    cz,
    minX: Math.min(ax, bx, cx),
    maxX: Math.max(ax, bx, cx),
    minY: Math.min(ay, by, cy),
    maxY: Math.max(ay, by, cy),
    maxZ: Math.max(az, bz, cz),
  };
}

function pushMeshTriangles(
  out: DropTriangle[],
  mesh: FlowlineMeshWithFaces,
  triStart: number,
  triCount: number,
): void {
  const p = mesh.positions;
  const idx = mesh.indices;
  const end = Math.min(idx.length, (triStart + triCount) * 3);
  for (let i = triStart * 3; i + 2 < end; i += 3) {
    out.push(makeDropTriangle(p, (idx[i] ?? 0) * 3, (idx[i + 1] ?? 0) * 3, (idx[i + 2] ?? 0) * 3));
  }
}

/** Builds drop-cutter triangles restricted to `faceIds`, falling back to all triangles if empty. */
export function filterTrianglesByFaceIds(
  meshes: readonly FlowlineMeshWithFaces[],
  faceIds?: readonly number[],
): DropTriangle[] {
  const want = faceIds && faceIds.length > 0 ? new Set(faceIds) : null;
  const filtered: DropTriangle[] = [];
  if (want) {
    for (const mesh of meshes) {
      for (const fg of mesh.faceGroups ?? []) {
        if (want.has(fg.faceId)) pushMeshTriangles(filtered, mesh, fg.start, fg.count);
      }
    }
  }
  if (filtered.length > 0) return filtered;
  const all: DropTriangle[] = [];
  for (const mesh of meshes) {
    pushMeshTriangles(all, mesh, 0, Math.floor(mesh.indices.length / 3));
  }
  return all;
}
