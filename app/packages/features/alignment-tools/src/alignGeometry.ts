import {
  formatLength,
  transformPointEulerDeg,
  type DisplayUnit,
  type NodeId,
  type ProjectDocument,
  type Vec3,
  type Vec3Mm,
} from '@3da/core';
import {
  add3,
  anyOrthogonalUnit,
  applyExtrinsicRotation,
  closestPointOnSegment,
  cross3,
  dot3,
  len3,
  norm3,
  rotationDegBetweenVectors,
  scale3,
  sub3,
} from './alignMath';
import type {
  AlignAxisSlot,
  AlignBoundingBoxMm,
  AlignComputeResult,
  AlignComputeSuccess,
  AlignEntityRef,
  AlignMode,
  AlignMultiBodyStep,
  AlignOptions,
  AlignRebuildResultInput,
  AlignSelectionInput,
  AlignSolidInput,
} from './types';

export const DEFAULT_ALIGN_OPTIONS: AlignOptions = {
  matchAngle: false,
  flip: false,
  offsetMm: 0,
  bodyX: 'none',
  bodyY: 'none',
  bodyZ: 'min',
};

export function computeSolidBboxAndPivot(positionsMm: Float32Array): {
  readonly bbox: AlignBoundingBoxMm;
  readonly pivotMm: Vec3Mm;
} {
  if (positionsMm.length < 3) {
    const z = { x: 0, y: 0, z: 0 };
    return { bbox: { min: z, max: z }, pivotMm: z };
  }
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
  return {
    bbox: { min: { x: minX, y: minY, z: minZ }, max: { x: maxX, y: maxY, z: maxZ } },
    pivotMm: {
      x: (minX + maxX) * 0.5,
      y: (minY + maxY) * 0.5,
      z: (minZ + maxZ) * 0.5,
    },
  };
}

function bodyDisplayName(
  doc: ProjectDocument,
  featureId: NodeId | null,
  handleId: string,
  bodyId?: NodeId,
): string {
  if (featureId !== null) {
    const comp = doc.nodes[doc.activeComponentId];
    if (comp?.kind === 'component') {
      const feat = comp.features.find((f) => f.id === featureId);
      if (feat) return feat.name;
    }
    const node = doc.nodes[featureId];
    if (node && 'name' in node) return node.name;
  }
  if (bodyId !== undefined) {
    const node = doc.nodes[bodyId];
    if (node && 'name' in node) return node.name;
  }
  const stripped =
    handleId.startsWith('mesh:') || handleId.startsWith('import:')
      ? handleId.slice(handleId.indexOf(':') + 1)
      : handleId;
  const strippedNode = doc.nodes[stripped];
  if (strippedNode && 'name' in strippedNode) return strippedNode.name;
  return handleId.length > 0 ? handleId : 'Body';
}

function friendlyPointPositionLabel(pt: Vec3Mm, bbox: AlignBoundingBoxMm, suffix: string): string {
  const spanZ = Math.max(1e-3, bbox.max.z - bbox.min.z);
  const spanX = Math.max(1e-3, bbox.max.x - bbox.min.x);
  const spanY = Math.max(1e-3, bbox.max.y - bbox.min.y);
  if (Math.abs(pt.z - bbox.min.z) <= spanZ * 0.08) return `Bottom ${suffix}`;
  if (Math.abs(pt.z - bbox.max.z) <= spanZ * 0.08) return `Top ${suffix}`;
  if (Math.abs(pt.x - bbox.min.x) <= spanX * 0.08) return `Left ${suffix}`;
  if (Math.abs(pt.x - bbox.max.x) <= spanX * 0.08) return `Right ${suffix}`;
  if (Math.abs(pt.y - bbox.min.y) <= spanY * 0.08) return `Front ${suffix}`;
  if (Math.abs(pt.y - bbox.max.y) <= spanY * 0.08) return `Back ${suffix}`;
  return suffix.charAt(0).toUpperCase() + suffix.slice(1);
}

function extractEdgeInfo(
  solid: AlignSolidInput,
  edgeId: number | undefined,
  bbox: AlignBoundingBoxMm,
  fallback: Vec3Mm,
): {
  readonly start: Vec3Mm;
  readonly end: Vec3Mm;
  readonly mid: Vec3Mm;
  readonly dir: Vec3;
  readonly label: string;
} {
  const pos = solid.mesh.edgePositionsMm;
  const groups = solid.mesh.edgeGroups;
  const group = edgeId !== undefined ? groups?.find((g) => g.edgeId === edgeId) : undefined;
  if (pos && group && group.count >= 2) {
    const i0 = group.start * 3;
    const i1 = (group.start + group.count - 1) * 3;
    if (i1 + 2 < pos.length) {
      const start = { x: pos[i0] ?? 0, y: pos[i0 + 1] ?? 0, z: pos[i0 + 2] ?? 0 };
      const end = { x: pos[i1] ?? 0, y: pos[i1 + 1] ?? 0, z: pos[i1 + 2] ?? 0 };
      const mid = scale3(add3(start, end), 0.5);
      return {
        start,
        end,
        mid,
        dir: norm3(sub3(end, start)),
        label: friendlyPointPositionLabel(mid, bbox, 'edge'),
      };
    }
  }
  return {
    start: fallback,
    end: add3(fallback, { x: 1, y: 0, z: 0 }),
    mid: fallback,
    dir: { x: 1, y: 0, z: 0 },
    label: 'Edge',
  };
}

function meshFaceCentroidAndNormal(
  solid: AlignSolidInput,
  faceId: number | undefined,
  fallbackOrigin: Vec3Mm,
): { readonly origin: Vec3Mm; readonly normal: Vec3 } {
  const fg =
    faceId !== undefined ? solid.mesh.faceGroups?.find((g) => g.faceId === faceId) : undefined;
  const pos = solid.mesh.positionsMm;
  const idx = solid.mesh.indices;
  if (!fg || fg.count <= 0) return { origin: fallbackOrigin, normal: { x: 0, y: 0, z: 1 } };
  let sumArea = 0;
  let cx = 0;
  let cy = 0;
  let cz = 0;
  let nx = 0;
  let ny = 0;
  let nz = 0;
  const endTri = Math.min(Math.floor(idx.length / 3), fg.start + fg.count);
  for (let t = Math.max(0, fg.start); t < endTri; t += 1) {
    const a = (idx[t * 3] ?? 0) * 3;
    const b = (idx[t * 3 + 1] ?? 0) * 3;
    const c = (idx[t * 3 + 2] ?? 0) * 3;
    const p0 = { x: pos[a] ?? 0, y: pos[a + 1] ?? 0, z: pos[a + 2] ?? 0 };
    const p1 = { x: pos[b] ?? 0, y: pos[b + 1] ?? 0, z: pos[b + 2] ?? 0 };
    const p2 = { x: pos[c] ?? 0, y: pos[c + 1] ?? 0, z: pos[c + 2] ?? 0 };
    const cr = cross3(sub3(p1, p0), sub3(p2, p0));
    const area2 = len3(cr);
    if (area2 < 1e-8) continue;
    sumArea += area2;
    cx += ((p0.x + p1.x + p2.x) / 3) * area2;
    cy += ((p0.y + p1.y + p2.y) / 3) * area2;
    cz += ((p0.z + p1.z + p2.z) / 3) * area2;
    nx += cr.x;
    ny += cr.y;
    nz += cr.z;
  }
  if (sumArea < 1e-8) return { origin: fallbackOrigin, normal: { x: 0, y: 0, z: 1 } };
  return {
    origin: { x: cx / sumArea, y: cy / sumArea, z: cz / sumArea },
    normal: norm3({ x: nx, y: ny, z: nz }),
  };
}

function friendlyNormalLabel(normal: Vec3, kind: string): string {
  const ax = Math.abs(normal.x);
  const ay = Math.abs(normal.y);
  const az = Math.abs(normal.z);
  if (az >= ax && az >= ay && az > 0.7) return normal.z >= 0 ? `Top ${kind}` : `Bottom ${kind}`;
  if (ax >= ay && ax >= az && ax > 0.7) return normal.x >= 0 ? `Right ${kind}` : `Left ${kind}`;
  if (ay >= ax && ay >= az && ay > 0.7) return normal.y >= 0 ? `Back ${kind}` : `Front ${kind}`;
  return kind.charAt(0).toUpperCase() + kind.slice(1);
}

/** Resolves full geometric alignment descriptors for a picked body, face, edge, or vertex. */
export function extractAlignEntityFromSolid(
  ref: AlignSelectionInput,
  solid: AlignSolidInput,
  doc: ProjectDocument,
  lastRebuild: AlignRebuildResultInput | null,
): AlignEntityRef | null {
  if (ref.kind === 'sketch') return null;
  const { bbox, pivotMm } = computeSolidBboxAndPivot(solid.mesh.positionsMm);
  const bodyLabel = bodyDisplayName(doc, solid.featureId, solid.handleId, solid.bodyId);

  if (ref.kind === 'edge') {
    const edge = extractEdgeInfo(solid, ref.edgeId, bbox, ref.pointMm ?? pivotMm);
    return {
      kind: 'edge',
      handleId: solid.handleId,
      bodyFeatureId: solid.featureId,
      bodyLabel,
      elementLabel: `${bodyLabel} · ${edge.label}`,
      bbox,
      pivotMm,
      pointMm: edge.mid,
      edgeStartMm: edge.start,
      edgeEndMm: edge.end,
      edgeDir: edge.dir,
    };
  }

  if (ref.kind === 'face') {
    const shapeFace = lastRebuild?.shapes
      .find((s) => s.handleId === solid.handleId)
      ?.faces?.find((f) => f.faceId === ref.faceId);
    const meshPlane = meshFaceCentroidAndNormal(solid, ref.faceId, ref.pointMm ?? pivotMm);
    const origin = shapeFace?.plane?.originMm ?? meshPlane.origin;
    const normal = norm3(shapeFace?.plane?.normal ?? meshPlane.normal);
    return {
      kind: 'face',
      handleId: solid.handleId,
      bodyFeatureId: solid.featureId,
      bodyLabel,
      elementLabel: `${bodyLabel} · ${friendlyNormalLabel(normal, 'face')}`,
      bbox,
      pivotMm,
      pointMm: origin,
      faceOriginMm: origin,
      faceNormal: normal,
    };
  }

  if (ref.kind === 'vertex') {
    const pt = ref.pointMm ?? pivotMm;
    return {
      kind: 'vertex',
      handleId: solid.handleId,
      bodyFeatureId: solid.featureId,
      bodyLabel,
      elementLabel: `${bodyLabel} · ${friendlyPointPositionLabel(pt, bbox, 'vertex')}`,
      bbox,
      pivotMm,
      pointMm: pt,
    };
  }

  return {
    kind: 'body',
    handleId: solid.handleId,
    bodyFeatureId: solid.featureId,
    bodyLabel,
    elementLabel: `${bodyLabel} (Body)`,
    bbox,
    pivotMm,
    pointMm: pivotMm,
  };
}

export function isSameBodyEntity(a: AlignEntityRef, b: AlignEntityRef): boolean {
  if (a.handleId === b.handleId) return true;
  return a.bodyFeatureId !== null && a.bodyFeatureId === b.bodyFeatureId;
}

export function detectAlignMode(from: AlignEntityRef, to: AlignEntityRef): AlignMode {
  if (from.kind === 'edge' && to.kind === 'edge') return 'edge-to-edge';
  if (from.kind === 'face' && to.kind === 'face') return 'face-to-face';
  if (from.kind === 'body' && to.kind === 'body') return 'body-to-body';
  return 'vertex-to-target';
}

function edgeAlignTransform(
  from: AlignEntityRef,
  to: AlignEntityRef,
  opts: AlignOptions,
): AlignComputeSuccess {
  const fromDir = norm3(from.edgeDir ?? { x: 1, y: 0, z: 0 });
  const rawToDir = norm3(to.edgeDir ?? { x: 1, y: 0, z: 0 });
  const targetDir = opts.flip ? scale3(rawToDir, -1) : rawToDir;
  const rotationDeg = opts.matchAngle ? rotationDegBetweenVectors(fromDir, targetDir) : undefined;
  const rotFromMid = rotationDeg
    ? transformPointEulerDeg(from.pointMm, from.pivotMm, rotationDeg, { x: 0, y: 0, z: 0 })
    : from.pointMm;
  const sep = sub3(from.pointMm, to.pointMm);
  const sepDir = len3(sep) > 1e-4 ? norm3(sep) : anyOrthogonalUnit(targetDir);
  const offsetDir = !opts.matchAngle && opts.flip ? scale3(sepDir, -1) : sepDir;
  const targetPoint = add3(to.pointMm, scale3(offsetDir, opts.offsetMm));
  return {
    ok: true,
    mode: 'edge-to-edge',
    deltaMm: sub3(targetPoint, rotFromMid),
    rotationDeg,
    pivotMm: from.pivotMm,
    guideFromMm: from.pointMm,
    guideToMm: targetPoint,
    summary: opts.matchAngle ? 'Edge aligned (match angle)' : 'Edge aligned (keep rotation)',
  };
}

function faceAlignTransform(
  from: AlignEntityRef,
  to: AlignEntityRef,
  opts: AlignOptions,
): AlignComputeSuccess {
  const fromNormal = norm3(from.faceNormal ?? { x: 0, y: 0, z: 1 });
  const toNormal = norm3(to.faceNormal ?? { x: 0, y: 0, z: 1 });
  const desiredNormal = opts.flip ? toNormal : scale3(toNormal, -1);
  const rotationDeg = rotationDegBetweenVectors(fromNormal, desiredNormal);
  const fromOrigin = from.faceOriginMm ?? from.pointMm;
  const toOrigin = to.faceOriginMm ?? to.pointMm;
  const rotOrigin = rotationDeg
    ? transformPointEulerDeg(fromOrigin, from.pivotMm, rotationDeg, { x: 0, y: 0, z: 0 })
    : fromOrigin;
  const signedOffset = opts.flip ? -opts.offsetMm : opts.offsetMm;
  const planePoint = add3(toOrigin, scale3(toNormal, signedOffset));
  const distToPlane = dot3(sub3(planePoint, rotOrigin), toNormal);
  const deltaMm = scale3(toNormal, distToPlane);
  return {
    ok: true,
    mode: 'face-to-face',
    deltaMm,
    rotationDeg,
    pivotMm: from.pivotMm,
    guideFromMm: fromOrigin,
    guideToMm: add3(rotOrigin, deltaMm),
    summary: opts.flip ? 'Faces flushed (same normal)' : 'Faces mated (opposing)',
  };
}

function vertexOrMixedTransform(
  from: AlignEntityRef,
  to: AlignEntityRef,
  opts: AlignOptions,
): AlignComputeSuccess {
  let baseTarget = to.pointMm;
  let offsetNormal = norm3(sub3(from.pointMm, to.pointMm));
  if (to.kind === 'edge' && to.edgeStartMm && to.edgeEndMm) {
    baseTarget = closestPointOnSegment(from.pointMm, to.edgeStartMm, to.edgeEndMm);
    const diff = sub3(from.pointMm, baseTarget);
    offsetNormal =
      len3(diff) > 1e-4 ? norm3(diff) : anyOrthogonalUnit(to.edgeDir ?? { x: 1, y: 0, z: 0 });
  } else if (to.kind === 'face' && to.faceOriginMm && to.faceNormal) {
    const n = norm3(to.faceNormal);
    const signedDist = dot3(sub3(from.pointMm, to.faceOriginMm), n);
    baseTarget = sub3(from.pointMm, scale3(n, signedDist));
    offsetNormal = opts.flip ? scale3(n, -1) : n;
  } else if (opts.flip) {
    offsetNormal = scale3(offsetNormal, -1);
  }
  const targetPoint = add3(baseTarget, scale3(offsetNormal, opts.offsetMm));
  return {
    ok: true,
    mode: 'vertex-to-target',
    deltaMm: sub3(targetPoint, from.pointMm),
    pivotMm: from.pivotMm,
    guideFromMm: from.pointMm,
    guideToMm: targetPoint,
    summary: `Aligned point to ${to.kind}`,
  };
}

function axisSlotDelta(
  slot: AlignAxisSlot,
  fromBox: AlignBoundingBoxMm,
  toBox: AlignBoundingBoxMm,
  axis: 'x' | 'y' | 'z',
): number {
  if (slot === 'none') return 0;
  if (slot === 'min') return toBox.min[axis] - fromBox.min[axis];
  if (slot === 'max') return toBox.max[axis] - fromBox.max[axis];
  return (toBox.min[axis] + toBox.max[axis]) * 0.5 - (fromBox.min[axis] + fromBox.max[axis]) * 0.5;
}

function bodyAlignTransform(
  from: AlignEntityRef,
  to: AlignEntityRef,
  opts: AlignOptions,
): AlignComputeResult {
  if (opts.bodyX === 'none' && opts.bodyY === 'none' && opts.bodyZ === 'none') {
    return {
      ok: false,
      reason: 'incomplete',
      message: 'Pick at least one X, Y, or Z alignment axis.',
    };
  }
  const dx = axisSlotDelta(opts.bodyX, from.bbox, to.bbox, 'x');
  const dy = axisSlotDelta(opts.bodyY, from.bbox, to.bbox, 'y');
  const dz = axisSlotDelta(opts.bodyZ, from.bbox, to.bbox, 'z');
  const raw = { x: dx, y: dy, z: dz };
  const dir = len3(raw) > 1e-4 ? norm3(raw) : { x: 0, y: 0, z: opts.bodyZ !== 'none' ? 1 : 0 };
  const offsetVec = scale3(dir, opts.offsetMm);
  const deltaMm = add3(raw, offsetVec);
  return {
    ok: true,
    mode: 'body-to-body',
    deltaMm,
    pivotMm: from.pivotMm,
    guideFromMm: from.pivotMm,
    guideToMm: add3(from.pivotMm, deltaMm),
    summary: 'Aligned body bounds',
  };
}

/** Computes the translation/rotation needed to align `from` onto fixed `to`. */
export function computeAlignmentTransform(
  from: AlignEntityRef | null,
  to: AlignEntityRef | null,
  opts: AlignOptions = DEFAULT_ALIGN_OPTIONS,
): AlignComputeResult {
  if (!from || !to) {
    return {
      ok: false,
      reason: 'incomplete',
      message: !from ? 'Pick source entity (moves).' : 'Pick target entity (fixed).',
    };
  }
  if (isSameBodyEntity(from, to)) {
    return {
      ok: false,
      reason: 'same-body',
      message: 'Pick a second body to align to.',
    };
  }
  const mode = detectAlignMode(from, to);
  if (mode === 'edge-to-edge') return edgeAlignTransform(from, to, opts);
  if (mode === 'face-to-face') return faceAlignTransform(from, to, opts);
  if (mode === 'body-to-body') return bodyAlignTransform(from, to, opts);
  return vertexOrMixedTransform(from, to, opts);
}

/** Computes per-body alignment steps when 2+ moving bodies align onto one fixed target body. */
export function computeMultiBodyAlignmentTransforms(
  moving: readonly AlignEntityRef[],
  target: AlignEntityRef,
  opts: AlignOptions = DEFAULT_ALIGN_OPTIONS,
): readonly AlignMultiBodyStep[] {
  const steps: AlignMultiBodyStep[] = [];
  for (const item of moving) {
    const res = computeAlignmentTransform(item, target, opts);
    if (res.ok) steps.push({ entity: item, result: res });
  }
  return steps;
}

export function formatGuideDistanceLabel(fromMm: Vec3Mm, toMm: Vec3Mm, unit: DisplayUnit): string {
  const distMm = len3(sub3(toMm, fromMm));
  return formatLength(distMm, unit);
}

/** Verifies where a body point lands after `rotationDeg` around `pivotMm` plus `deltaMm`. */
export function applyAlignPreviewToPoint(pt: Vec3Mm, result: AlignComputeSuccess): Vec3Mm {
  if (!result.rotationDeg) return add3(pt, result.deltaMm);
  const rotated = applyExtrinsicRotation(sub3(pt, result.pivotMm), result.rotationDeg);
  return add3(add3(result.pivotMm, rotated), result.deltaMm);
}
