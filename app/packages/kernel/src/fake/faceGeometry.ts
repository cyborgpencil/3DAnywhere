import type { NodeId, Vec3, Vec3Mm } from '@3da/core';
import type {
  BoundingBoxMm,
  ExtrudeRequest,
  KernelEdgeInfo,
  KernelFaceInfo,
  KernelFacePlane,
  ProfileContourMm,
  ProfileLoopMm,
} from '../protocol/types';
import { canonicalEdgeRef } from '../rebuild/edgeTagging';
import {
  computeFaceXAxis,
  expectedExtrudeCandidates,
  matchFaceToRole,
} from '../rebuild/faceTagging';

export type FaceSpec = {
  readonly normal: readonly [number, number, number];
  readonly corners: readonly [
    readonly [number, number, number],
    readonly [number, number, number],
    readonly [number, number, number],
    readonly [number, number, number],
  ];
};

export function boxFaceSpecs(bbox: BoundingBoxMm): readonly FaceSpec[] {
  const { min, max } = bbox;
  return [
    {
      normal: [0, 0, 1],
      corners: [
        [min.x, min.y, max.z],
        [max.x, min.y, max.z],
        [max.x, max.y, max.z],
        [min.x, max.y, max.z],
      ],
    },
    {
      normal: [0, 0, -1],
      corners: [
        [max.x, min.y, min.z],
        [min.x, min.y, min.z],
        [min.x, max.y, min.z],
        [max.x, max.y, min.z],
      ],
    },
    {
      normal: [1, 0, 0],
      corners: [
        [max.x, min.y, max.z],
        [max.x, min.y, min.z],
        [max.x, max.y, min.z],
        [max.x, max.y, max.z],
      ],
    },
    {
      normal: [-1, 0, 0],
      corners: [
        [min.x, min.y, min.z],
        [min.x, min.y, max.z],
        [min.x, max.y, max.z],
        [min.x, max.y, min.z],
      ],
    },
    {
      normal: [0, 1, 0],
      corners: [
        [min.x, max.y, max.z],
        [max.x, max.y, max.z],
        [max.x, max.y, min.z],
        [min.x, max.y, min.z],
      ],
    },
    {
      normal: [0, -1, 0],
      corners: [
        [min.x, min.y, min.z],
        [max.x, min.y, min.z],
        [max.x, min.y, max.z],
        [min.x, min.y, max.z],
      ],
    },
  ];
}

export function faceSpecPlane(spec: FaceSpec): KernelFacePlane {
  const [c0, c1, c2, c3] = spec.corners;
  const normal: Vec3 = { x: spec.normal[0], y: spec.normal[1], z: spec.normal[2] };
  const originMm: Vec3Mm = {
    x: (c0[0] + c1[0] + c2[0] + c3[0]) / 4,
    y: (c0[1] + c1[1] + c2[1] + c3[1]) / 4,
    z: (c0[2] + c1[2] + c2[2] + c3[2]) / 4,
  };
  return { originMm, normal, xAxis: computeFaceXAxis(normal) };
}

function countCurvedSegments(loops: readonly ProfileLoopMm[] | undefined): number {
  let count = 0;
  for (const loop of loops ?? []) {
    for (const seg of loop.segmentsMm ?? []) {
      if (seg.kind === 'circle' || seg.kind === 'arc') count += 1;
    }
    for (const rawHole of loop.holesMm ?? []) {
      const segs = Array.isArray(rawHole) ? [] : ((rawHole as ProfileContourMm).segmentsMm ?? []);
      for (const seg of segs) {
        if (seg.kind === 'circle' || seg.kind === 'arc') count += 1;
      }
    }
  }
  return count;
}

function fallbackBoxSideRole(normal: Vec3): string | undefined {
  if (normal.x > 0.9) return 'side:x-max';
  if (normal.x < -0.9) return 'side:x-min';
  if (normal.y > 0.9) return 'side:y-max';
  if (normal.y < -0.9) return 'side:y-min';
  return undefined;
}

/** Builds deterministic face info (`cap:start`, `cap:end`, `side:<entityId>`) for FakeKernel extrusions/cuts. */
export function buildFakeExtrudeFaces(
  request: ExtrudeRequest,
  bbox: BoundingBoxMm,
  invertNormals = false,
): KernelFaceInfo[] {
  if (request.profile.surface === true) return [];
  const candidates = expectedExtrudeCandidates(
    request.profile,
    request.distanceMm,
    request.direction,
    invertNormals,
  );
  const curvedCount = countCurvedSegments(request.profile.loopsMm);
  if (curvedCount === 0 && candidates.length <= 6) {
    const usedRoles = new Set<string>();
    const hasSegments = (request.profile.loopsMm ?? []).some(
      (l) => (l.segmentsMm?.length ?? 0) > 0,
    );
    return boxFaceSpecs(bbox).map((spec, faceId) => {
      const plane = faceSpecPlane(spec);
      let role = matchFaceToRole(plane, candidates, usedRoles);
      if (role === undefined && !hasSegments) {
        role = fallbackBoxSideRole(plane.normal);
      }
      if (role !== undefined) usedRoles.add(role);
      return {
        faceId,
        planar: true,
        ...(request.featureId !== undefined ? { sourceFeatureId: request.featureId } : {}),
        ...(role !== undefined ? { role } : {}),
        plane,
      };
    });
  }
  const out: KernelFaceInfo[] = candidates.map((c, idx) => ({
    faceId: idx,
    ...(request.featureId !== undefined ? { sourceFeatureId: request.featureId } : {}),
    role: c.role,
    planar: true,
    plane: c.plane,
  }));
  for (let k = 0; k < curvedCount; k += 1) {
    out.push({ faceId: out.length, planar: false });
  }
  return out;
}

type BoxEdgeSpec = {
  readonly faceA: number;
  readonly faceB: number;
  readonly a: (b: BoundingBoxMm) => readonly [number, number, number];
  readonly b: (b: BoundingBoxMm) => readonly [number, number, number];
};

export const BOX_EDGE_SPECS: readonly BoxEdgeSpec[] = [
  {
    faceA: 0,
    faceB: 5,
    a: (b) => [b.min.x, b.min.y, b.max.z],
    b: (b) => [b.max.x, b.min.y, b.max.z],
  },
  {
    faceA: 0,
    faceB: 2,
    a: (b) => [b.max.x, b.min.y, b.max.z],
    b: (b) => [b.max.x, b.max.y, b.max.z],
  },
  {
    faceA: 0,
    faceB: 4,
    a: (b) => [b.max.x, b.max.y, b.max.z],
    b: (b) => [b.min.x, b.max.y, b.max.z],
  },
  {
    faceA: 0,
    faceB: 3,
    a: (b) => [b.min.x, b.max.y, b.max.z],
    b: (b) => [b.min.x, b.min.y, b.max.z],
  },
  {
    faceA: 1,
    faceB: 5,
    a: (b) => [b.min.x, b.min.y, b.min.z],
    b: (b) => [b.max.x, b.min.y, b.min.z],
  },
  {
    faceA: 1,
    faceB: 2,
    a: (b) => [b.max.x, b.min.y, b.min.z],
    b: (b) => [b.max.x, b.max.y, b.min.z],
  },
  {
    faceA: 1,
    faceB: 4,
    a: (b) => [b.max.x, b.max.y, b.min.z],
    b: (b) => [b.min.x, b.max.y, b.min.z],
  },
  {
    faceA: 1,
    faceB: 3,
    a: (b) => [b.min.x, b.max.y, b.min.z],
    b: (b) => [b.min.x, b.min.y, b.min.z],
  },
  {
    faceA: 5,
    faceB: 3,
    a: (b) => [b.min.x, b.min.y, b.min.z],
    b: (b) => [b.min.x, b.min.y, b.max.z],
  },
  {
    faceA: 5,
    faceB: 2,
    a: (b) => [b.max.x, b.min.y, b.min.z],
    b: (b) => [b.max.x, b.min.y, b.max.z],
  },
  {
    faceA: 4,
    faceB: 2,
    a: (b) => [b.max.x, b.max.y, b.min.z],
    b: (b) => [b.max.x, b.max.y, b.max.z],
  },
  {
    faceA: 4,
    faceB: 3,
    a: (b) => [b.min.x, b.max.y, b.min.z],
    b: (b) => [b.min.x, b.max.y, b.max.z],
  },
];

/** Builds deterministic role-tagged box edges for FakeKernel extrusions. */
export function buildFakeBoxEdges(
  faces: readonly KernelFaceInfo[],
  fallbackFeatureId: NodeId | null,
): KernelEdgeInfo[] {
  return BOX_EDGE_SPECS.map((spec, edgeId) => {
    const fA = faces.find((f) => f.faceId === spec.faceA);
    const fB = faces.find((f) => f.faceId === spec.faceB);
    const featA = fA?.sourceFeatureId ?? fallbackFeatureId;
    const featB = fB?.sourceFeatureId ?? fallbackFeatureId;
    if (
      fA?.role !== undefined &&
      fB?.role !== undefined &&
      featA !== null &&
      featA === featB &&
      fA.role !== fB.role
    ) {
      return { edgeId, ...canonicalEdgeRef(featA, fA.role, fB.role) };
    }
    return { edgeId };
  });
}
