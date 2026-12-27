import {
  addFeatureCommand,
  collectComponentAnd2DSketchIds,
  is3DSketch,
  upsertScanReFeatureCommand,
  type Command,
  type IdGenerator,
  type NodeId,
  type ProjectDocument,
  type SketchNode,
  type SolidOpCombineMode,
  type SweepFeature,
  type Vec3,
  type Vec3Mm,
} from '@3da/core';
import { detectSketchProfiles } from '@3da/sketch';
import { appendHollowPipeWall, appendSolidPipeCaps, pushRingVertices } from './scanSweepPipeCaps';
import type { ScanMeshData } from './scanTypes';

export type ScanPathChoice = {
  readonly id: NodeId;
  readonly name: string;
  readonly is3D: boolean;
  readonly pointCount: number;
  readonly pointsMm: readonly Vec3Mm[];
};

export type RmfFrame = {
  readonly origin: Vec3Mm;
  readonly tangent: Vec3;
  readonly normal: Vec3;
  readonly binormal: Vec3;
};

export type ScanPipeResult = {
  readonly mesh: ScanMeshData;
  readonly hollow: boolean;
  readonly watertight: boolean;
  readonly boundaryEdgeCount: number;
  readonly nonManifoldEdgeCount: number;
  readonly volumeMm3: number;
  readonly minBendRadiusMm: number | null;
  readonly tightBendWarning: string | null;
};

const add3 = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const sub3 = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const scale3 = (a: Vec3, s: number): Vec3 => ({ x: a.x * s, y: a.y * s, z: a.z * s });
const dot3 = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
const cross3 = (a: Vec3, b: Vec3): Vec3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
const len3 = (v: Vec3): number => Math.hypot(v.x, v.y, v.z);
const norm3 = (v: Vec3): Vec3 => {
  const l = len3(v);
  return l > 1e-12 ? scale3(v, 1 / l) : { x: 0, y: 0, z: 1 };
};

function nextName(doc: ProjectDocument, prefix: string): string {
  const comp = doc.nodes[doc.activeComponentId];
  const n =
    comp?.kind === 'component'
      ? comp.features.filter((f) => f.name.startsWith(prefix)).length + 1
      : 1;
  return `${prefix} ${String(n)}`;
}

function dedupePolyline(pts: readonly Vec3Mm[]): Vec3Mm[] {
  const out: Vec3Mm[] = [];
  for (const p of pts) {
    const prev = out[out.length - 1];
    if (!prev || len3(sub3(p, prev)) > 1e-4) out.push(p);
  }
  return out;
}

function extract3DSketchPolyline(node: SketchNode): Vec3Mm[] {
  const entities = Object.values(node.entities);
  const ptsById = new Map<string, Vec3Mm>();
  for (const e of entities) {
    if (e.kind === 'point') {
      ptsById.set(e.id, { x: e.xMm, y: e.yMm, z: e.zMm ?? 0 });
    }
  }
  for (const e of entities) {
    if (e.kind === 'spline' && e.controlPointIds.length >= 2) {
      const chain = e.controlPointIds
        .map((id) => ptsById.get(id))
        .filter((p): p is Vec3Mm => Boolean(p));
      if (chain.length >= 2) return dedupePolyline(chain);
    }
  }
  return dedupePolyline(Array.from(ptsById.values()));
}

function extract2DSketchPolyline(node: SketchNode): Vec3Mm[] {
  const entities = Object.values(node.entities);
  const ptsById = new Map<string, Vec3Mm>();
  for (const e of entities) {
    if (e.kind === 'point') ptsById.set(e.id, { x: e.xMm, y: e.yMm, z: 0 });
  }
  const ordered: Vec3Mm[] = [];
  for (const e of entities) {
    if (e.kind === 'line') {
      const p0 = ptsById.get(e.startPointId);
      const p1 = ptsById.get(e.endPointId);
      if (p0 && p1) ordered.push(p0, p1);
    } else if (e.kind === 'spline' && e.controlPointIds.length >= 2) {
      for (const id of e.controlPointIds) {
        const p = ptsById.get(id);
        if (p) ordered.push(p);
      }
    }
  }
  if (ordered.length >= 2) return dedupePolyline(ordered);
  return dedupePolyline(Array.from(ptsById.values()));
}

/** Collects 3D and 2D sketches with 2+ path vertices usable for F5.7 Sweep & Pipe. */
export function collectScanPathChoices(doc: ProjectDocument): ScanPathChoice[] {
  const out: ScanPathChoice[] = [];
  const seen = new Set<NodeId>();
  for (const id of collectComponentAnd2DSketchIds(doc)) {
    if (seen.has(id)) continue;
    seen.add(id);
    const node = doc.nodes[id];
    if (node?.kind !== 'sketch') continue;
    const is3D = is3DSketch(node);
    const pointsMm = is3D ? extract3DSketchPolyline(node) : extract2DSketchPolyline(node);
    if (pointsMm.length < 2) continue;
    out.push({ id: node.id, name: node.name, is3D, pointCount: pointsMm.length, pointsMm });
  }
  out.sort((a, b) => Number(b.is3D) - Number(a.is3D));
  return out;
}

/** Extracts a closed 2D profile polygon (in mm) from a sketch if one exists. */
export function extractFirstClosedProfile2D(
  doc: ProjectDocument,
  sketchId: NodeId,
): readonly { readonly x: number; readonly y: number }[] | null {
  const node = doc.nodes[sketchId];
  if (node?.kind !== 'sketch' || is3DSketch(node)) return null;
  const detected = detectSketchProfiles(node);
  const first = detected.profiles[0];
  if (!first || first.polygonMm.length < 3) return null;
  return first.polygonMm.map((p) => ({ x: p.x, y: p.y }));
}

/** F5.7 — Emits a native Parts `SweepFeature` + Scan RE history record. */
export function buildScanSweepCommands(
  doc: ProjectDocument,
  params: {
    readonly profileSketchId: NodeId;
    readonly pathSketchId: NodeId;
    readonly operation: SolidOpCombineMode;
    readonly targetBodyId?: NodeId | null;
    readonly scanId?: NodeId | null;
  },
  nextId: IdGenerator,
): { readonly commands: readonly Command[]; readonly featureId: NodeId; readonly name: string } {
  const featureId = nextId();
  const name = nextName(doc, 'Scan Sweep');
  const feature: SweepFeature = {
    id: featureId,
    name,
    suppressed: false,
    kind: 'sweep',
    profileSketchId: params.profileSketchId,
    pathSketchId: params.pathSketchId,
    operation: params.operation,
    ...(params.targetBodyId ? { targetBodyIds: [params.targetBodyId] } : {}),
  };
  const commands: Command[] = [addFeatureCommand(doc.activeComponentId, feature)];
  if (params.scanId) {
    commands.push(
      upsertScanReFeatureCommand({
        id: nextId(),
        kind: 'scan-sweep-pipe',
        name,
        scanId: params.scanId,
        suppressed: false,
        params: {
          mode: 'native-sweep',
          featureId,
          profileSketchId: params.profileSketchId,
          pathSketchId: params.pathSketchId,
          operation: params.operation,
        },
      }),
    );
  }
  return { commands, featureId, name };
}

/** Computes double-reflection Rotation-Minimizing Frames (Bishop frames) along a 3D polyline. */
export function computeRmfFrames(points: readonly Vec3Mm[], totalTwistDeg = 0): RmfFrame[] {
  const pts = dedupePolyline(points);
  if (pts.length < 2) return [];
  const tangents: Vec3[] = pts.map((p, i) => {
    if (i === 0) return norm3(sub3(pts[1] ?? p, p));
    if (i === pts.length - 1) return norm3(sub3(p, pts[i - 1] ?? p));
    return norm3(add3(norm3(sub3(p, pts[i - 1] ?? p)), norm3(sub3(pts[i + 1] ?? p, p))));
  });

  const t0 = tangents[0] ?? { x: 0, y: 0, z: 1 };
  const ref: Vec3 = Math.abs(t0.z) < 0.9 ? { x: 0, y: 0, z: 1 } : { x: 1, y: 0, z: 0 };
  let nCur = norm3(cross3(t0, ref));
  let bCur = norm3(cross3(t0, nCur));
  const frames: RmfFrame[] = [
    { origin: pts[0] ?? { x: 0, y: 0, z: 0 }, tangent: t0, normal: nCur, binormal: bCur },
  ];

  for (let i = 0; i < pts.length - 1; i += 1) {
    const xi = pts[i] ?? { x: 0, y: 0, z: 0 };
    const xNext = pts[i + 1] ?? xi;
    const ti = tangents[i] ?? t0;
    const tNext = tangents[i + 1] ?? ti;
    const v1 = sub3(xNext, xi);
    const c1 = dot3(v1, v1);
    const rL = c1 > 1e-12 ? sub3(nCur, scale3(v1, (2 / c1) * dot3(v1, nCur))) : nCur;
    const tL = c1 > 1e-12 ? sub3(ti, scale3(v1, (2 / c1) * dot3(v1, ti))) : ti;
    const v2 = sub3(tNext, tL);
    const c2 = dot3(v2, v2);
    nCur = norm3(c2 > 1e-12 ? sub3(rL, scale3(v2, (2 / c2) * dot3(v2, rL))) : rL);
    bCur = norm3(cross3(tNext, nCur));
    frames.push({ origin: xNext, tangent: tNext, normal: nCur, binormal: bCur });
  }

  if (Math.abs(totalTwistDeg) > 1e-6 && frames.length > 1) {
    const totalRad = (totalTwistDeg * Math.PI) / 180;
    return frames.map((f, i) => {
      const a = (i / (frames.length - 1)) * totalRad;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      return {
        ...f,
        normal: norm3(add3(scale3(f.normal, ca), scale3(f.binormal, sa))),
        binormal: norm3(add3(scale3(f.normal, -sa), scale3(f.binormal, ca))),
      };
    });
  }
  return frames;
}

function estimateMinBendRadius(points: readonly Vec3Mm[]): number | null {
  let minR = Number.POSITIVE_INFINITY;
  for (let i = 1; i < points.length - 1; i += 1) {
    const a = points[i - 1] ?? { x: 0, y: 0, z: 0 };
    const b = points[i] ?? a;
    const c = points[i + 1] ?? b;
    const ab = len3(sub3(b, a));
    const bc = len3(sub3(c, b));
    const ac = len3(sub3(c, a));
    const area2 = len3(cross3(sub3(b, a), sub3(c, a)));
    if (area2 < 1e-6) continue;
    const r = (ab * bc * ac) / (2 * area2);
    if (r < minR) minR = r;
  }
  return Number.isFinite(minR) ? minR : null;
}

function checkTopologyAndOrient(
  positions: Float32Array,
  indices: Uint32Array,
): { readonly volumeMm3: number; readonly boundary: number; readonly nonManifold: number } {
  let vol = 0;
  const counts = new Map<string, number>();
  const addEdge = (u: number, v: number) => {
    const k = u < v ? `${String(u)}:${String(v)}` : `${String(v)}:${String(u)}`;
    counts.set(k, (counts.get(k) ?? 0) + 1);
  };
  for (let i = 0; i + 2 < indices.length; i += 3) {
    const a = indices[i] ?? 0;
    const b = indices[i + 1] ?? 0;
    const c = indices[i + 2] ?? 0;
    addEdge(a, b);
    addEdge(b, c);
    addEdge(c, a);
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
  if (vol < 0) {
    for (let i = 0; i + 2 < indices.length; i += 3) {
      const tmp = indices[i + 1] ?? 0;
      indices[i + 1] = indices[i + 2] ?? 0;
      indices[i + 2] = tmp;
    }
    vol = -vol;
  }
  let boundary = 0;
  let nonManifold = 0;
  for (const c of counts.values()) {
    if (c === 1) boundary += 1;
    else if (c > 2) nonManifold += 1;
  }
  return { volumeMm3: vol, boundary, nonManifold };
}

function finalizeSweepMesh(
  positions: Float32Array,
  indices: Uint32Array,
  hollow: boolean,
  outerRadiusMm: number,
  points: readonly Vec3Mm[],
): ScanPipeResult {
  const topo = checkTopologyAndOrient(positions, indices);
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
  for (let v = 0; v < normals.length; v += 3) {
    const l = Math.hypot(normals[v] ?? 0, normals[v + 1] ?? 0, normals[v + 2] ?? 0);
    if (l > 1e-12) {
      normals[v] = (normals[v] ?? 0) / l;
      normals[v + 1] = (normals[v + 1] ?? 0) / l;
      normals[v + 2] = (normals[v + 2] ?? 0) / l;
    } else normals[v + 2] = 1;
  }
  const minBendRadiusMm = estimateMinBendRadius(points);
  const tightBendWarning =
    minBendRadiusMm !== null && minBendRadiusMm < outerRadiusMm
      ? `Tight bend detected (R=${minBendRadiusMm.toFixed(1)} mm < outer R=${outerRadiusMm.toFixed(1)} mm): risk of self-intersection.`
      : null;
  return {
    mesh: { positions, indices, normals },
    hollow,
    watertight: topo.boundary === 0 && topo.nonManifold === 0 && topo.volumeMm3 > 0,
    boundaryEdgeCount: topo.boundary,
    nonManifoldEdgeCount: topo.nonManifold,
    volumeMm3: topo.volumeMm3,
    minBendRadiusMm,
    tightBendWarning,
  };
}

/**
 * F5.7 — Builds a watertight RMF solid or hollow open-bore pipe mesh along a 3D polyline.
 * When `innerDiameterMm > 0`, both pipe ends remain OPEN with annular ring caps.
 */
export function buildScanPipeMesh(opts: {
  readonly pathPointsMm: readonly Vec3Mm[];
  readonly outerDiameterMm: number;
  readonly innerDiameterMm?: number | undefined;
  readonly segments?: number | undefined;
  readonly twistDeg?: number | undefined;
}): ScanPipeResult {
  const pts = dedupePolyline(opts.pathPointsMm);
  if (pts.length < 2) throw new Error('Pipe path requires at least 2 distinct points.');
  const outerR = Math.max(0.25, opts.outerDiameterMm * 0.5);
  const innerDia = opts.innerDiameterMm ?? 0;
  const innerR = innerDia > 0.05 && innerDia * 0.5 < outerR - 0.1 ? innerDia * 0.5 : 0;
  const segs = Math.max(8, Math.min(72, Math.round(opts.segments ?? 24)));
  const frames = computeRmfFrames(pts, opts.twistDeg ?? 0);
  const unitCircle = Array.from({ length: segs }, (_, j) => {
    const a = (j / segs) * Math.PI * 2;
    return { x: Math.cos(a), y: Math.sin(a) };
  });
  const outerProfile = unitCircle.map((p) => ({ x: p.x * outerR, y: p.y * outerR }));
  const posArr: number[] = [];
  for (const f of frames) pushRingVertices(posArr, f, outerProfile);
  const idxArr: number[] = [];
  for (let i = 0; i < frames.length - 1; i += 1) {
    const base0 = i * segs;
    const base1 = (i + 1) * segs;
    for (let j = 0; j < segs; j += 1) {
      const jn = (j + 1) % segs;
      idxArr.push(base0 + j, base0 + jn, base1 + jn, base0 + j, base1 + jn, base1 + j);
    }
  }
  if (innerR > 0) appendHollowPipeWall(posArr, idxArr, frames, unitCircle, innerR, segs);
  else appendSolidPipeCaps(posArr, idxArr, frames, pts[0] ?? { x: 0, y: 0, z: 0 }, segs);
  return finalizeSweepMesh(
    new Float32Array(posArr),
    new Uint32Array(idxArr),
    innerR > 0,
    outerR,
    pts,
  );
}

/** F5.7 — Sweeps a closed 2D profile polygon along a 3D polyline using RMF frames. */
export function buildScan3DSweepMesh(opts: {
  readonly profile2D: readonly { readonly x: number; readonly y: number }[];
  readonly pathPointsMm: readonly Vec3Mm[];
  readonly twistDeg?: number | undefined;
}): ScanPipeResult {
  const pts = dedupePolyline(opts.pathPointsMm);
  if (pts.length < 2) throw new Error('Sweep path requires at least 2 distinct points.');
  const profile = opts.profile2D.slice();
  if (profile.length < 3) throw new Error('Sweep profile requires at least 3 vertices.');

  let cx = 0;
  let cy = 0;
  let maxR = 0;
  for (const p of profile) {
    cx += p.x;
    cy += p.y;
    maxR = Math.max(maxR, Math.hypot(p.x, p.y));
  }
  cx /= profile.length;
  cy /= profile.length;

  const frames = computeRmfFrames(pts, opts.twistDeg ?? 0);
  const segs = profile.length;
  const posArr: number[] = [];
  for (const f of frames) pushRingVertices(posArr, f, profile);

  const idxArr: number[] = [];
  for (let i = 0; i < frames.length - 1; i += 1) {
    const b0 = i * segs;
    const b1 = (i + 1) * segs;
    for (let j = 0; j < segs; j += 1) {
      const jn = (j + 1) % segs;
      idxArr.push(b0 + j, b0 + jn, b1 + jn, b0 + j, b1 + jn, b1 + j);
    }
  }
  const f0 = frames[0] ?? {
    origin: pts[0] ?? { x: 0, y: 0, z: 0 },
    tangent: { x: 0, y: 0, z: 1 },
    normal: { x: 1, y: 0, z: 0 },
    binormal: { x: 0, y: 1, z: 0 },
  };
  const fEnd = frames[frames.length - 1] ?? f0;
  const c0 = add3(f0.origin, add3(scale3(f0.normal, cx), scale3(f0.binormal, cy)));
  const c1 = add3(fEnd.origin, add3(scale3(fEnd.normal, cx), scale3(fEnd.binormal, cy)));
  const sIdx = posArr.length / 3;
  posArr.push(c0.x, c0.y, c0.z);
  const eIdx = posArr.length / 3;
  posArr.push(c1.x, c1.y, c1.z);
  const lastRing = (frames.length - 1) * segs;
  for (let j = 0; j < segs; j += 1) {
    const jn = (j + 1) % segs;
    idxArr.push(sIdx, jn, j);
    idxArr.push(eIdx, lastRing + j, lastRing + jn);
  }
  return finalizeSweepMesh(new Float32Array(posArr), new Uint32Array(idxArr), false, maxR, pts);
}
