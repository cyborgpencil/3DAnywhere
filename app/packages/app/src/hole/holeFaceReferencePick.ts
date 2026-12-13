import type {
  CameraState,
  FacePlaneSource,
  NodeId,
  ProjectDocument,
  Vec2Mm,
  Vec3Mm,
} from '@3da/core';
import type { RebuildResult } from '@3da/kernel';
import type { WorldSolidMesh } from '@3da/render';
import {
  applyHoleSpacingPattern,
  computePointFromHoleReference,
  flipHoleReferenceSide,
  formatFriendlyFaceName,
  solveTwoHoleReferences2D,
  type HoleDraft,
  type HoleFacePlane,
  type HoleReferenceSpec,
} from '../../../features/hole/src/index';
import { pickSolidElementAt } from '../model/pickFaceAdapter';
import type { BodyMeshView } from '../model/rebuildController';
import type { WorldViewModule } from '../world/worldViewLoader';

function worldToFace2DLocal(plane: HoleFacePlane, worldMm: Vec3Mm): Vec2Mm {
  const nLen = Math.hypot(plane.normal.x, plane.normal.y, plane.normal.z) || 1;
  const nx = plane.normal.x / nLen;
  const ny = plane.normal.y / nLen;
  const nz = plane.normal.z / nLen;
  const xLen = Math.hypot(plane.xAxis.x, plane.xAxis.y, plane.xAxis.z) || 1;
  const xx = plane.xAxis.x / xLen;
  const xy = plane.xAxis.y / xLen;
  const xz = plane.xAxis.z / xLen;
  const yx = ny * xz - nz * xy;
  const yy = nz * xx - nx * xz;
  const yz = nx * xy - ny * xx;
  const dx = worldMm.x - plane.originMm.x;
  const dy = worldMm.y - plane.originMm.y;
  const dz = worldMm.z - plane.originMm.z;
  return {
    x: Math.round((dx * xx + dy * xy + dz * xz) * 1000) / 1000,
    y: Math.round((dx * yx + dy * yy + dz * yz) * 1000) / 1000,
  };
}

/** Estimates the smaller 2D bounding span (mm) of vertices lying on `facePlane`. */
export function estimateFaceSpan2DMm(
  meshes: readonly BodyMeshView[],
  targetBodyId: NodeId | null,
  facePlane: HoleFacePlane | null,
): number | undefined {
  if (!facePlane) return undefined;
  const body =
    (targetBodyId ? meshes.find((m) => m.featureId === targetBodyId) : undefined) ?? meshes[0];
  if (!body) return undefined;
  const pos = body.mesh.positionsMm;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  const nLen = Math.hypot(facePlane.normal.x, facePlane.normal.y, facePlane.normal.z) || 1;
  const nx = facePlane.normal.x / nLen;
  const ny = facePlane.normal.y / nLen;
  const nz = facePlane.normal.z / nLen;
  for (let i = 0; i + 2 < pos.length; i += 3) {
    const vx = pos[i] ?? 0;
    const vy = pos[i + 1] ?? 0;
    const vz = pos[i + 2] ?? 0;
    const dist = Math.abs(
      (vx - facePlane.originMm.x) * nx +
        (vy - facePlane.originMm.y) * ny +
        (vz - facePlane.originMm.z) * nz,
    );
    if (dist > 0.25) continue;
    const pt = worldToFace2DLocal(facePlane, { x: vx, y: vy, z: vz });
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.y > maxY) maxY = pt.y;
  }
  if (minX > maxX || minY > maxY) return undefined;
  return Math.round(Math.min(maxX - minX, maxY - minY) * 1000) / 1000;
}

function intersectTwoPlanesLine(
  p1: HoleFacePlane,
  p2: {
    readonly originMm: Vec3Mm;
    readonly normal: { readonly x: number; readonly y: number; readonly z: number };
  },
): { readonly a: Vec3Mm; readonly b: Vec3Mm } | null {
  const n1 = p1.normal;
  const n2 = p2.normal;
  const dx = n1.y * n2.z - n1.z * n2.y;
  const dy = n1.z * n2.x - n1.x * n2.z;
  const dz = n1.x * n2.y - n1.y * n2.x;
  const dLen = Math.hypot(dx, dy, dz);
  if (dLen < 1e-4) return null;
  const ux = dx / dLen;
  const uy = dy / dLen;
  const uz = dz / dLen;
  const c1 = n1.x * p1.originMm.x + n1.y * p1.originMm.y + n1.z * p1.originMm.z;
  const c2 = n2.x * p2.originMm.x + n2.y * p2.originMm.y + n2.z * p2.originMm.z;
  const n1n2 = n1.x * n2.x + n1.y * n2.y + n1.z * n2.z;
  const n1sq = n1.x * n1.x + n1.y * n1.y + n1.z * n1.z;
  const n2sq = n2.x * n2.x + n2.y * n2.y + n2.z * n2.z;
  const det = n1sq * n2sq - n1n2 * n1n2;
  if (Math.abs(det) < 1e-6) return null;
  const a1 = (c1 * n2sq - c2 * n1n2) / det;
  const a2 = (c2 * n1sq - c1 * n1n2) / det;
  const base = {
    x: a1 * n1.x + a2 * n2.x,
    y: a1 * n1.y + a2 * n2.y,
    z: a1 * n1.z + a2 * n2.z,
  };
  return {
    a: { x: base.x - ux * 20, y: base.y - uy * 20, z: base.z - uz * 20 },
    b: { x: base.x + ux * 20, y: base.y + uy * 20, z: base.z + uz * 20 },
  };
}

function isCoplanarHolePlane(a: HoleFacePlane, b: HoleFacePlane): boolean {
  const dot = a.normal.x * b.normal.x + a.normal.y * b.normal.y + a.normal.z * b.normal.z;
  if (Math.abs(dot) <= 0.999) return false;
  const dist =
    (b.originMm.x - a.originMm.x) * a.normal.x +
    (b.originMm.y - a.originMm.y) * a.normal.y +
    (b.originMm.z - a.originMm.z) * a.normal.z;
  return Math.abs(dist) < 0.05;
}

type FaceRefApplyHelpers = {
  readonly findOwner: (doc: ProjectDocument, fid: NodeId) => string | undefined;
  readonly ensureFace: (
    doc: ProjectDocument,
    lastRebuild: RebuildResult | null,
    meshes: readonly BodyMeshView[],
    current: HoleDraft,
    preferredFeatureId?: NodeId | null,
  ) => {
    readonly face: FacePlaneSource;
    readonly targetBodyId: NodeId | null;
    readonly faceLabel: string;
    readonly facePlane: HoleFacePlane;
  } | null;
  readonly applyRef: (
    draft: HoleDraft,
    raw: {
      readonly kind: HoleReferenceSpec['kind'];
      readonly id: string;
      readonly label: string;
      readonly anchorWorldMm: Vec3Mm;
      readonly endWorldMm?: Vec3Mm | undefined;
    },
    selectedPointIndex: number | null,
    fallbackFace?: {
      readonly face: FacePlaneSource;
      readonly targetBodyId: NodeId | null;
      readonly faceLabel: string;
      readonly facePlane: HoleFacePlane;
    } | null,
    slot?: 1 | 2,
  ) => { readonly nextDraft: HoleDraft; readonly nextSelectedPointIndex: number } | null;
};

/** Picks an intersecting or parallel planar face as a Hole reference. */
export function pickPlanarFaceReference(
  deps: {
    readonly doc: ProjectDocument;
    readonly lastRebuild: RebuildResult | null;
    readonly camera: CameraState;
    readonly viewport: { readonly width: number; readonly height: number };
    readonly meshes: readonly BodyMeshView[];
    readonly solids: readonly WorldSolidMesh[];
  },
  worldView: WorldViewModule,
  pointPx: { readonly x: number; readonly y: number },
  current: HoleDraft,
  selectedPointIndex: number | null,
  helpers: FaceRefApplyHelpers,
) {
  const faceHit = pickSolidElementAt(worldView, {
    camera: deps.camera,
    viewport: deps.viewport,
    point: pointPx,
    solids: deps.solids,
    filters: { body: false, face: true, edge: false },
  });
  if (!faceHit || faceHit.kind !== 'face' || faceHit.faceId === undefined) return null;
  const mesh = deps.meshes.find((m) => m.handleId === faceHit.handleId);
  const group = mesh?.mesh.faceGroups?.find((g) => g.faceId === faceHit.faceId);
  if (!mesh || !group || !group.plane) return null;
  if (current.facePlane && isCoplanarHolePlane(current.facePlane, group.plane)) return null;
  const face = helpers.ensureFace(deps.doc, deps.lastRebuild, deps.meshes, current, mesh.featureId);
  const holePlane = current.facePlane ?? face?.facePlane ?? null;
  const line = holePlane ? intersectTwoPlanesLine(holePlane, group.plane) : null;
  const owner = mesh.featureId ? (helpers.findOwner(deps.doc, mesh.featureId) ?? 'Body') : 'Body';
  const rawLabel = formatFriendlyFaceName(group.plane.normal, owner);
  const label = rawLabel.includes('face') ? rawLabel : `${owner} · side face`;
  return helpers.applyRef(
    current,
    {
      kind: 'face',
      id: `${faceHit.handleId}:f${String(faceHit.faceId)}`,
      label,
      anchorWorldMm: line ? line.a : group.plane.originMm,
      ...(line ? { endWorldMm: line.b } : {}),
    },
    selectedPointIndex,
    face,
    current.referencePickSlot ?? 1,
  );
}

function buildOffsetPoints(
  draft: HoleDraft,
  anchorPt: Vec2Mm,
  targetIdx: number,
): readonly Vec2Mm[] {
  const count = draft.holeCount ?? 1;
  if (count >= 2) {
    return applyHoleSpacingPattern(
      anchorPt,
      count,
      draft.holeSpacingMm ?? 15,
      draft.spacingDirection2d ?? { x: 1, y: 0 },
    );
  }
  if (draft.pointsMm.length === 0) return [anchorPt];
  return draft.pointsMm.map((pt, i) => (i === targetIdx ? anchorPt : pt));
}

/** Recomputes the active hole point(s) when Ref 1 / Ref 2 offsets or side flips change. */
export function recomputeDraftForReferences(
  draft: HoleDraft,
  selectedPointIndex: number | null,
  override?: {
    readonly offset1Mm?: number | undefined;
    readonly offsetYMm?: number | undefined;
    readonly offset2Mm?: number | undefined;
  },
): HoleDraft {
  const ref1 = draft.reference ?? null;
  const ref2 = draft.reference2 ?? null;
  const off1 = override?.offset1Mm ?? draft.referenceOffsetMm ?? 12;
  const offY = override?.offsetYMm ?? draft.referenceOffsetYMm ?? 0;
  const off2 = override?.offset2Mm ?? draft.reference2OffsetMm ?? 12;
  const targetIdx =
    selectedPointIndex !== null && draft.pointsMm[selectedPointIndex]
      ? selectedPointIndex
      : draft.pointsMm.length > 0
        ? draft.pointsMm.length - 1
        : 0;
  const seedPt = draft.pointsMm[targetIdx];

  if (!ref1) {
    const anchor = draft.pointsMm[0]
      ? { x: off1, y: draft.pointsMm[0].y }
      : draft.facePlane
        ? { x: off1, y: 0 }
        : null;
    const nextPoints = anchor === null ? draft.pointsMm : buildOffsetPoints(draft, anchor, 0);
    return {
      ...draft,
      pointsMm: nextPoints,
      referenceOffsetMm: off1,
      referenceOffsetYMm: offY,
      referenceOffsetEdited: true,
    };
  }

  if (ref2) {
    const solved = solveTwoHoleReferences2D(ref1, off1, ref2, off2, seedPt);
    if (!solved.ok) {
      return {
        ...draft,
        referenceOffsetMm: off1,
        referenceOffsetYMm: offY,
        reference2OffsetMm: off2,
        reference2Error: solved.reason,
      };
    }
    return {
      ...draft,
      pointsMm: buildOffsetPoints(draft, solved.point, targetIdx),
      referenceOffsetMm: off1,
      referenceOffsetYMm: offY,
      reference2OffsetMm: off2,
      reference2Error: null,
    };
  }

  const nextPt = computePointFromHoleReference(ref1, off1, offY, seedPt);
  return {
    ...draft,
    pointsMm: buildOffsetPoints(draft, nextPt, targetIdx),
    referenceOffsetMm: off1,
    referenceOffsetYMm: offY,
    reference2Error: null,
  };
}

/** Recomputes the active hole point(s) when the 1st reference offset(s) change. */
export function recomputeHolePointForReferenceOffset(
  draft: HoleDraft,
  selectedPointIndex: number | null,
  offsetMm: number,
  offsetYMm?: number,
): HoleDraft {
  return recomputeDraftForReferences(
    { ...draft, referenceOffsetEdited: true },
    selectedPointIndex,
    { offset1Mm: offsetMm, offsetYMm: offsetYMm ?? draft.referenceOffsetYMm ?? 0 },
  );
}

/** Recomputes the active hole point(s) when the 2nd reference offset changes. */
export function recomputeHolePointForReference2Offset(
  draft: HoleDraft,
  selectedPointIndex: number | null,
  offset2Mm: number,
): HoleDraft {
  return recomputeDraftForReferences(
    { ...draft, reference2OffsetEdited: true },
    selectedPointIndex,
    { offset2Mm },
  );
}

/** Flips the perpendicular/radial side of Reference `slot` (1 or 2) and recomputes points. */
export function flipHoleReferenceInDraft(
  draft: HoleDraft,
  slot: 1 | 2,
  selectedPointIndex: number | null,
): HoleDraft {
  if (slot === 2 && draft.reference2) {
    return recomputeDraftForReferences(
      { ...draft, reference2: flipHoleReferenceSide(draft.reference2) },
      selectedPointIndex,
    );
  }
  if (slot === 1 && draft.reference) {
    return recomputeDraftForReferences(
      { ...draft, reference: flipHoleReferenceSide(draft.reference) },
      selectedPointIndex,
    );
  }
  return draft;
}

/** Updates a placed hole point (or pattern anchor) during handle drag, syncing single-ref offset if active. */
export function dragHolePointInDraft(
  draft: HoleDraft,
  pointIndex: number,
  nextPt2d: Vec2Mm,
): HoleDraft {
  const count = draft.holeCount ?? Math.max(1, draft.pointsMm.length);
  const nextPoints =
    count >= 2 && pointIndex === 0
      ? applyHoleSpacingPattern(
          nextPt2d,
          count,
          draft.holeSpacingMm ?? 15,
          draft.spacingDirection2d ?? { x: 1, y: 0 },
        )
      : draft.pointsMm.map((pt, i) => (i === pointIndex ? nextPt2d : pt));
  return {
    ...draft,
    pointsMm: nextPoints,
    reference2Error: null,
  };
}
