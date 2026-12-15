import type { Vec2Mm } from '@3da/core';
import { KernelError } from '../api/types';
import type {
  BooleanOpKind,
  BoundingBoxMm,
  ExportMeshFormat,
  ExtrudeRequest,
  KernelEdgeInfo,
  KernelFaceInfo,
  KernelFacePlane,
  KernelHandleId,
  KernelMeshData,
  KernelMeshEdgeGroup,
  KernelMeshFaceGroup,
  KernelShapeSummary,
  ProfileContourMm,
  ProfileHoleMm,
  ProfileLoopMm,
  TessellationQuality,
} from '../protocol/types';
import { matchFaceToRole, type FaceRoleCandidate } from '../rebuild/faceTagging';
import { BOX_EDGE_SPECS, boxFaceSpecs, faceSpecPlane } from './faceGeometry';

export type BoxComputation = {
  readonly boundingBoxMm: BoundingBoxMm;
  readonly volumeMm3: number;
  readonly faceCount: number;
  readonly edgeCount: number;
};

function loopPolygonAreaMm2(points: readonly Vec2Mm[]): number {
  let doubleArea = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    if (a && b) {
      doubleArea += a.x * b.y - b.x * a.y;
    }
  }
  return Math.abs(doubleArea / 2);
}

function normPosAngle(rad: number): number {
  const twoPi = Math.PI * 2;
  const mod = rad % twoPi;
  return mod < 0 ? mod + twoPi : mod;
}

function arcSegmentSignedArea(start: Vec2Mm, end: Vec2Mm, mid: Vec2Mm): number {
  const d = 2 * (start.x * (end.y - mid.y) + end.x * (mid.y - start.y) + mid.x * (start.y - end.y));
  if (Math.abs(d) <= 1e-6) {
    return 0;
  }
  const a2 = start.x * start.x + start.y * start.y;
  const b2 = end.x * end.x + end.y * end.y;
  const c2 = mid.x * mid.x + mid.y * mid.y;
  const cx = (a2 * (end.y - mid.y) + b2 * (mid.y - start.y) + c2 * (start.y - end.y)) / d;
  const cy = (a2 * (mid.x - end.x) + b2 * (start.x - mid.x) + c2 * (end.x - start.x)) / d;
  const radius = Math.hypot(start.x - cx, start.y - cy);
  if (radius <= 1e-6) {
    return 0;
  }
  const aStart = Math.atan2(start.y - cy, start.x - cx);
  const aMid = Math.atan2(mid.y - cy, mid.x - cx);
  const aEnd = Math.atan2(end.y - cy, end.x - cx);
  const ccw = normPosAngle(aMid - aStart) < normPosAngle(aEnd - aStart);
  const endRel = normPosAngle(aEnd - aStart);
  const sweepRad = ccw ? endRel : Math.PI * 2 - endRel;
  const cap = 0.5 * radius * radius * (sweepRad - Math.sin(sweepRad));
  return ccw ? cap : -cap;
}

function contourAreaMm2(contour: ProfileContourMm): number {
  const segs = contour.segmentsMm;
  if (segs && segs.length > 0) {
    const first = segs[0];
    if (segs.length === 1 && first?.kind === 'circle') {
      return first.radiusMm > 0 ? Math.PI * first.radiusMm * first.radiusMm : 0;
    }
    const start = contour.startMm ?? contour.pointsMm[0];
    if (!start) {
      return 0;
    }
    let cur = start;
    let signed = 0;
    for (const seg of segs) {
      if (seg.kind === 'circle') {
        continue;
      }
      signed += (cur.x * seg.endMm.y - seg.endMm.x * cur.y) / 2;
      if (seg.kind === 'arc') {
        signed += arcSegmentSignedArea(cur, seg.endMm, seg.midMm);
      }
      cur = seg.endMm;
    }
    if (Math.hypot(cur.x - start.x, cur.y - start.y) > 1e-9) {
      signed += (cur.x * start.y - start.x * cur.y) / 2;
    }
    return Math.abs(signed);
  }
  return loopPolygonAreaMm2(contour.pointsMm);
}

function normalizeHoleContour(hole: ProfileHoleMm): ProfileContourMm {
  return Array.isArray(hole) ? { pointsMm: hole } : (hole as ProfileContourMm);
}

function loopNetAreaMm2(loops: readonly ProfileLoopMm[]): number {
  let total = 0;
  for (const loop of loops) {
    const outerArea = contourAreaMm2(loop);
    const holesArea = (loop.holesMm ?? []).reduce(
      (sum, hole) => sum + contourAreaMm2(normalizeHoleContour(hole)),
      0,
    );
    total += Math.max(0, outerArea - holesArea);
  }
  return total;
}

function uniquePointCount(points: readonly Vec2Mm[]): number {
  if (points.length < 2) {
    return points.length;
  }
  const first = points[0];
  const last = points[points.length - 1];
  if (first && last && Math.hypot(first.x - last.x, first.y - last.y) < 1e-9) {
    return points.length - 1;
  }
  return points.length;
}

function estimateFaceCount(loops: readonly ProfileLoopMm[] | undefined): number {
  if (loops?.length === 1 && loops[0]?.segmentsMm && loops[0].segmentsMm.length > 0) {
    const loop = loops[0];
    const outerFaces = loop.segmentsMm?.length ?? 0;
    const holeFaces = (loop.holesMm ?? []).reduce((sum, rawHole) => {
      const hole = normalizeHoleContour(rawHole);
      return sum + (hole.segmentsMm?.length ?? uniquePointCount(hole.pointsMm));
    }, 0);
    return 2 + outerFaces + holeFaces;
  }
  return 6;
}

/** Computes a deterministic axis-aligned box summary for a 2D profile extrusion. */
export function computeExtrudeBox(request: ExtrudeRequest): BoxComputation {
  const { profile, distanceMm, direction, featureId, planeOriginMm } = request;
  if (!profile.closed) {
    throw new KernelError('invalid-input', 'Profile must be closed to extrude.', featureId);
  }
  if (!Number.isFinite(distanceMm) || distanceMm <= 0) {
    throw new KernelError('invalid-input', 'Extrude distance must be positive.', featureId);
  }
  const width = profile.boundsMm.maxX - profile.boundsMm.minX;
  const height = profile.boundsMm.maxY - profile.boundsMm.minY;
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new KernelError('invalid-input', 'Profile bounds must have positive area.', featureId);
  }
  const ox = planeOriginMm?.x ?? 0;
  const oy = planeOriginMm?.y ?? 0;
  const oz = planeOriginMm?.z ?? 0;
  const zMin =
    direction === 'positive'
      ? oz
      : direction === 'negative'
        ? oz - distanceMm
        : oz - distanceMm / 2;
  const zMax =
    direction === 'positive'
      ? oz + distanceMm
      : direction === 'negative'
        ? oz
        : oz + distanceMm / 2;
  const area =
    profile.areaMm2 ??
    (profile.loopsMm && profile.loopsMm.length > 0
      ? loopNetAreaMm2(profile.loopsMm)
      : width * height);
  if (profile.surface === true) {
    return {
      boundingBoxMm: {
        min: { x: ox + profile.boundsMm.minX, y: oy + profile.boundsMm.minY, z: zMin },
        max: { x: ox + profile.boundsMm.maxX, y: oy + profile.boundsMm.maxY, z: zMax },
      },
      volumeMm3: 0,
      faceCount: 1,
      edgeCount: 4,
    };
  }
  if (!Number.isFinite(area) || area <= 0) {
    throw new KernelError('invalid-input', 'Profile area must be positive.', featureId);
  }
  return {
    boundingBoxMm: {
      min: { x: ox + profile.boundsMm.minX, y: oy + profile.boundsMm.minY, z: zMin },
      max: { x: ox + profile.boundsMm.maxX, y: oy + profile.boundsMm.maxY, z: zMax },
    },
    volumeMm3: area * distanceMm,
    faceCount: estimateFaceCount(profile.loopsMm),
    edgeCount: 12,
  };
}

function overlapSpan(minA: number, maxA: number, minB: number, maxB: number): [number, number] {
  const lo = Math.max(minA, minB);
  const hi = Math.min(maxA, maxB);
  return hi > lo ? [lo, hi] : [0, 0];
}

function computeOverlapBox(
  a: BoundingBoxMm,
  b: BoundingBoxMm,
): { box: BoundingBoxMm; volume: number } {
  const [x0, x1] = overlapSpan(a.min.x, a.max.x, b.min.x, b.max.x);
  const [y0, y1] = overlapSpan(a.min.y, a.max.y, b.min.y, b.max.y);
  const [z0, z1] = overlapSpan(a.min.z, a.max.z, b.min.z, b.max.z);
  const volume = (x1 - x0) * (y1 - y0) * (z1 - z0);
  return {
    box: { min: { x: x0, y: y0, z: z0 }, max: { x: x1, y: y1, z: z1 } },
    volume,
  };
}

function boxVolume(box: BoundingBoxMm): number {
  return (
    Math.max(0, box.max.x - box.min.x) *
    Math.max(0, box.max.y - box.min.y) *
    Math.max(0, box.max.z - box.min.z)
  );
}

/** Computes a deterministic boolean volume and bounding box from two box summaries. */
export function computeBooleanBox(
  op: BooleanOpKind,
  target: KernelShapeSummary,
  tool: KernelShapeSummary,
): { readonly boundingBoxMm: BoundingBoxMm; readonly volumeMm3: number } {
  const overlap = computeOverlapBox(target.boundingBoxMm, tool.boundingBoxMm);
  if (op === 'cut') {
    const toolBoxVol = boxVolume(tool.boundingBoxMm);
    const fillRatio = toolBoxVol > 0 ? Math.min(1, tool.volumeMm3 / toolBoxVol) : 1;
    return {
      boundingBoxMm: target.boundingBoxMm,
      volumeMm3: Math.max(0, target.volumeMm3 - overlap.volume * fillRatio),
    };
  }
  if (op === 'intersect') {
    return {
      boundingBoxMm: overlap.box,
      volumeMm3: overlap.volume,
    };
  }
  const unionBox: BoundingBoxMm = {
    min: {
      x: Math.min(target.boundingBoxMm.min.x, tool.boundingBoxMm.min.x),
      y: Math.min(target.boundingBoxMm.min.y, tool.boundingBoxMm.min.y),
      z: Math.min(target.boundingBoxMm.min.z, tool.boundingBoxMm.min.z),
    },
    max: {
      x: Math.max(target.boundingBoxMm.max.x, tool.boundingBoxMm.max.x),
      y: Math.max(target.boundingBoxMm.max.y, tool.boundingBoxMm.max.y),
      z: Math.max(target.boundingBoxMm.max.z, tool.boundingBoxMm.max.z),
    },
  };
  return {
    boundingBoxMm: unionBox,
    volumeMm3: Math.max(0, target.volumeMm3 + tool.volumeMm3 - overlap.volume),
  };
}

function lerpCorner(
  c00: readonly [number, number, number],
  c10: readonly [number, number, number],
  c11: readonly [number, number, number],
  c01: readonly [number, number, number],
  u: number,
  v: number,
): readonly [number, number, number] {
  const w00 = (1 - u) * (1 - v);
  const w10 = u * (1 - v);
  const w11 = u * v;
  const w01 = (1 - u) * v;
  return [
    c00[0] * w00 + c10[0] * w10 + c11[0] * w11 + c01[0] * w01,
    c00[1] * w00 + c10[1] * w10 + c11[1] * w11 + c01[1] * w01,
    c00[2] * w00 + c10[2] * w10 + c11[2] * w11 + c01[2] * w01,
  ];
}

function buildBoxEdgeData(
  bbox: BoundingBoxMm,
  edges?: readonly KernelEdgeInfo[],
): { readonly edgePositionsMm: Float32Array; readonly edgeGroups: KernelMeshEdgeGroup[] } {
  const edgePositionsMm = new Float32Array(BOX_EDGE_SPECS.length * 6);
  const edgeGroups: KernelMeshEdgeGroup[] = [];
  const byId = new Map((edges ?? []).map((e) => [e.edgeId, e]));
  for (let i = 0; i < BOX_EDGE_SPECS.length; i += 1) {
    const spec = BOX_EDGE_SPECS[i];
    if (!spec) continue;
    const p0 = spec.a(bbox);
    const p1 = spec.b(bbox);
    const base = i * 6;
    edgePositionsMm[base] = p0[0];
    edgePositionsMm[base + 1] = p0[1];
    edgePositionsMm[base + 2] = p0[2];
    edgePositionsMm[base + 3] = p1[0];
    edgePositionsMm[base + 4] = p1[1];
    edgePositionsMm[base + 5] = p1[2];
    const info = byId.get(i);
    const ref =
      info?.featureId !== undefined && info.roleA !== undefined && info.roleB !== undefined
        ? { featureId: info.featureId, roleA: info.roleA, roleB: info.roleB }
        : undefined;
    edgeGroups.push({
      start: i * 2,
      count: 2,
      edgeId: i,
      ...(ref !== undefined ? { ref } : {}),
    });
  }
  return { edgePositionsMm, edgeGroups };
}

function resolveBoxFaceRole(
  plane: KernelFacePlane,
  specInfo: KernelFaceInfo | undefined,
  candidates: readonly FaceRoleCandidate[],
  usedRoles: Set<string>,
): string | undefined {
  let role = specInfo?.role;
  if (role === undefined && candidates.length > 0) {
    role = matchFaceToRole(plane, candidates, usedRoles);
    if (role !== undefined) usedRoles.add(role);
  }
  return role;
}

/** Tessellates an axis-aligned box into deterministic indexed triangles with faceGroups. */
export function tessellateBox(
  handleId: KernelHandleId,
  bbox: BoundingBoxMm,
  quality: TessellationQuality,
  faces?: readonly KernelFaceInfo[],
  edges?: readonly KernelEdgeInfo[],
): KernelMeshData {
  const segs = quality === 'fine' ? 4 : quality === 'standard' ? 2 : 1;
  const faceSpecs = boxFaceSpecs(bbox);
  const trisPerFace = segs * segs * 2;
  const vertsPerFace = (segs + 1) * (segs + 1);
  const totalVerts = faceSpecs.length * vertsPerFace;
  const totalTris = faceSpecs.length * trisPerFace;
  const positionsMm = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const vertexFaceIds = new Float32Array(totalVerts);
  const indices = new Uint32Array(totalTris * 3);
  const faceGroups: KernelMeshFaceGroup[] = [];
  const candidates: FaceRoleCandidate[] = (faces ?? [])
    .filter(
      (f): f is KernelFaceInfo & { role: string; plane: KernelFacePlane } =>
        f.planar && f.role !== undefined && f.plane !== undefined,
    )
    .map((f) => ({ role: f.role, plane: f.plane }));
  const usedRoles = new Set<string>();

  let vOffset = 0;
  let iOffset = 0;
  for (let faceId = 0; faceId < faceSpecs.length; faceId += 1) {
    const face = faceSpecs[faceId];
    if (!face) continue;
    const faceBaseVertex = vOffset;
    const [c00, c10, c11, c01] = face.corners;
    for (let iy = 0; iy <= segs; iy += 1) {
      const v = iy / segs;
      for (let ix = 0; ix <= segs; ix += 1) {
        positionsMm.set(lerpCorner(c00, c10, c11, c01, ix / segs, v), vOffset * 3);
        normals.set(face.normal, vOffset * 3);
        vertexFaceIds[vOffset] = faceId;
        vOffset += 1;
      }
    }
    for (let iy = 0; iy < segs; iy += 1) {
      for (let ix = 0; ix < segs; ix += 1) {
        const a = faceBaseVertex + iy * (segs + 1) + ix;
        const b = a + 1;
        const c = a + segs + 2;
        const d = a + segs + 1;
        indices.set([a, b, c, a, c, d], iOffset);
        iOffset += 6;
      }
    }
    const specInfo = faces?.find((f) => f.faceId === faceId);
    const plane = specInfo?.plane ?? faceSpecPlane(face);
    const role = resolveBoxFaceRole(plane, specInfo, candidates, usedRoles);
    faceGroups.push({
      start: faceId * trisPerFace,
      count: trisPerFace,
      faceId,
      planar: specInfo?.planar ?? true,
      ...(role !== undefined ? { role } : {}),
      plane,
    });
  }

  const { edgePositionsMm, edgeGroups } = buildBoxEdgeData(bbox, edges);
  return {
    handleId,
    meshVersion: `${handleId}:${quality}`,
    positionsMm,
    normals,
    indices,
    triangleCount: totalTris,
    boundingBoxMm: bbox,
    faceGroups,
    vertexFaceIds,
    edgePositionsMm,
    edgeGroups,
  };
}

const STEP_MARKER = '/*3DA-FAKE-STEP:';
const STEP_MARKER_END = '*/';

/** Encodes shape summaries into a deterministic stand-in ISO-10303-21 STEP payload. */
export function encodeFakeStep(shapes: readonly KernelShapeSummary[]): Uint8Array {
  const payload = JSON.stringify(shapes);
  const text = `ISO-10303-21;\nHEADER;\nENDSEC;\nDATA;\n${STEP_MARKER}${payload}${STEP_MARKER_END}\nENDSEC;\nEND-ISO-10303-21;\n`;
  return new TextEncoder().encode(text);
}

/** Decodes a stand-in STEP payload produced by `encodeFakeStep`. */
export function decodeFakeStep(bytes: Uint8Array): readonly KernelShapeSummary[] {
  if (bytes.byteLength === 0) {
    throw new KernelError('invalid-input', 'STEP input is empty.');
  }
  const text = new TextDecoder().decode(bytes);
  if (!text.includes('ISO-10303-21')) {
    throw new KernelError('invalid-input', 'Input is not a valid STEP header.');
  }
  const start = text.indexOf(STEP_MARKER);
  const end = start === -1 ? -1 : text.indexOf(STEP_MARKER_END, start + STEP_MARKER.length);
  if (start === -1 || end === -1) {
    throw new KernelError('invalid-input', 'Fake STEP payload does not contain shape metadata.');
  }
  const raw = text.slice(start + STEP_MARKER.length, end);
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      throw new KernelError('invalid-input', 'STEP payload contains no shapes.');
    }
    return parsed as readonly KernelShapeSummary[];
  } catch (err) {
    if (err instanceof KernelError) {
      throw err;
    }
    throw new KernelError('invalid-input', 'Malformed STEP shape metadata.');
  }
}

/** Encodes tessellated meshes into deterministic binary STL or stand-in 3MF bytes. */
export function encodeFakeMesh(
  meshes: readonly KernelMeshData[],
  format: ExportMeshFormat,
): { readonly bytes: Uint8Array; readonly triangleCount: number } {
  const triangleCount = meshes.reduce((sum, m) => sum + m.triangleCount, 0);
  if (format === '3mf') {
    const ids = meshes.map((m) => m.handleId).join(',');
    const content = `<model unit="millimeter" handles="${ids}" triangles="${String(triangleCount)}" />`;
    return { bytes: new TextEncoder().encode(content), triangleCount };
  }
  const buffer = new ArrayBuffer(84 + triangleCount * 50);
  const view = new DataView(buffer);
  const header = new TextEncoder().encode('3DAnywhere FakeKernel Binary STL');
  new Uint8Array(buffer, 0, Math.min(80, header.byteLength)).set(header);
  view.setUint32(80, triangleCount, true);
  let byteOffset = 84;
  for (const mesh of meshes) {
    for (let t = 0; t < mesh.triangleCount; t += 1) {
      const i0 = (mesh.indices[t * 3] ?? 0) * 3;
      const i1 = (mesh.indices[t * 3 + 1] ?? 0) * 3;
      const i2 = (mesh.indices[t * 3 + 2] ?? 0) * 3;
      view.setFloat32(byteOffset, mesh.normals[i0] ?? 0, true);
      view.setFloat32(byteOffset + 4, mesh.normals[i0 + 1] ?? 0, true);
      view.setFloat32(byteOffset + 8, mesh.normals[i0 + 2] ?? 0, true);
      const vertexIndices = [i0, i1, i2];
      for (let v = 0; v < 3; v += 1) {
        const vi = vertexIndices[v] ?? 0;
        const base = byteOffset + 12 + v * 12;
        view.setFloat32(base, mesh.positionsMm[vi] ?? 0, true);
        view.setFloat32(base + 4, mesh.positionsMm[vi + 1] ?? 0, true);
        view.setFloat32(base + 8, mesh.positionsMm[vi + 2] ?? 0, true);
      }
      byteOffset += 50;
    }
  }
  return { bytes: new Uint8Array(buffer), triangleCount };
}
