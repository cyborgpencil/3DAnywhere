import type { NodeId, ProjectDocument, Vec3 } from '@3da/core';
import { extractFaceBoundarySegments, type WorldBoundarySegment } from './outline';
import {
  addVec3,
  buildCameraViewPlaneFrame,
  computeFaceXAxis,
  crossVec3,
  dotVec3,
  normalizeVec3,
  pickPlanePreviewQuad,
  planesMatch,
  scaleVec3,
  subVec3,
  type OrientedPlaneFrame,
} from './planeMath';
import { evaluateSelectedFaceForSketch } from './selection';
import type {
  BuiltFaceResults,
  FacePlane,
  PickedSolidFaceGroup,
  PickedSolidMesh,
  PickedSolidRef,
  SelectedFaceEvaluation,
} from './types';

const EXISTING_PLANE_QUAD_MM = 100;
const GROUND_MAX_RADIUS_MM = 2000;
const GROUND_MIN_RAY_Z = 0.08;

export type ExistingPickablePlane = {
  readonly id: NodeId;
  readonly name: string;
  readonly frame: OrientedPlaneFrame;
};

export type AutoSketchPlaneTarget =
  | {
      readonly kind: 'linked-face';
      readonly label: string;
      readonly frame: OrientedPlaneFrame;
      readonly evaluation: Extract<SelectedFaceEvaluation, { readonly ok: true }>;
      readonly worldSegments?: readonly WorldBoundarySegment[] | undefined;
    }
  | {
      readonly kind: 'free-face';
      readonly label: string;
      readonly frame: OrientedPlaneFrame;
    }
  | {
      readonly kind: 'existing-plane';
      readonly label: string;
      readonly frame: OrientedPlaneFrame;
      readonly planeId: NodeId;
    }
  | {
      readonly kind: 'ground';
      readonly label: string;
      readonly frame: OrientedPlaneFrame;
      readonly baseChoice: 'XY' | 'XY-';
    }
  | {
      readonly kind: 'view-plane';
      readonly label: string;
      readonly frame: OrientedPlaneFrame;
    };

function toFacePlane(frame: OrientedPlaneFrame): FacePlane {
  return { originMm: frame.origin, normal: frame.normal, xAxis: frame.xAxis };
}

function fromFacePlane(plane: FacePlane, rayDir?: Vec3): OrientedPlaneFrame {
  const rawN = normalizeVec3(plane.normal);
  const flip = rayDir !== undefined && dotVec3(rawN, rayDir) > 0;
  const normal = flip ? scaleVec3(rawN, -1) : rawN;
  const xAxis = flip ? computeFaceXAxis(normal) : normalizeVec3(plane.xAxis);
  const yAxis = normalizeVec3(crossVec3(normal, xAxis));
  return { origin: plane.originMm, normal, xAxis, yAxis };
}

/** True when two oriented plane frames share the same plane normal and offset. */
export function framesCoplanar(a: OrientedPlaneFrame, b: OrientedPlaneFrame): boolean {
  return planesMatch(toFacePlane(a), toFacePlane(b));
}

function friendlyBodyLabel(doc: ProjectDocument, solid: PickedSolidMesh): string {
  if (solid.handleId.startsWith('import:') || solid.handleId.startsWith('mesh:')) {
    const id = solid.handleId.slice(solid.handleId.indexOf(':') + 1);
    const node = doc.nodes[id];
    if (node) return node.name;
  }
  if (solid.featureId) {
    for (const node of Object.values(doc.nodes)) {
      if (node.kind === 'body' && node.sourceFeatureId === solid.featureId) {
        return node.name;
      }
    }
    for (const node of Object.values(doc.nodes)) {
      if (node.kind !== 'component') continue;
      const feat = node.features.find((f) => f.id === solid.featureId);
      if (feat) return feat.name;
    }
  }
  const direct = doc.nodes[solid.handleId];
  return direct?.name ?? 'Body';
}

function readVec3(positions: Float32Array, idx: number): Vec3 {
  const base = idx * 3;
  return {
    x: positions[base] ?? 0,
    y: positions[base + 1] ?? 0,
    z: positions[base + 2] ?? 0,
  };
}

function groupTriangleRange(
  mesh: PickedSolidMesh['mesh'],
  group: PickedSolidFaceGroup | undefined,
): { readonly start: number; readonly end: number } {
  const total = Math.floor(mesh.indices.length / 3);
  if (!group) return { start: 0, end: total };
  const maxEnd = (mesh.faceGroups ?? []).reduce((acc, g) => Math.max(acc, g.start + g.count), 0);
  const start = maxEnd > total ? Math.floor(group.start / 3) : group.start;
  const count = maxEnd > total ? Math.floor(group.count / 3) : group.count;
  return { start: Math.max(0, start), end: Math.min(total, start + count) };
}

function rayTriangleHit(
  ray: { readonly origin: Vec3; readonly dir: Vec3 },
  a: Vec3,
  b: Vec3,
  c: Vec3,
): { readonly t: number; readonly normal: Vec3 } | null {
  const e1 = subVec3(b, a);
  const e2 = subVec3(c, a);
  const p = crossVec3(ray.dir, e2);
  const det = dotVec3(e1, p);
  if (Math.abs(det) < 1e-8) return null;
  const invDet = 1 / det;
  const s = subVec3(ray.origin, a);
  const u = invDet * dotVec3(s, p);
  if (u < -1e-4 || u > 1 + 1e-4) return null;
  const q = crossVec3(s, e1);
  const v = invDet * dotVec3(ray.dir, q);
  if (v < -1e-4 || u + v > 1 + 1e-4) return null;
  const t = invDet * dotVec3(e2, q);
  if (t <= 0) return null;
  const rawN = crossVec3(e1, e2);
  if (Math.hypot(rawN.x, rawN.y, rawN.z) < 1e-10) return null;
  return { t, normal: normalizeVec3(rawN) };
}

function extractFreeFaceFrame(
  solid: PickedSolidMesh,
  faceId: number | undefined,
  ray: { readonly origin: Vec3; readonly dir: Vec3 },
): OrientedPlaneFrame {
  const group =
    faceId !== undefined ? solid.mesh.faceGroups?.find((g) => g.faceId === faceId) : undefined;
  if (group?.planar === true && group.plane) {
    return fromFacePlane(group.plane, ray.dir);
  }
  const { start, end } = groupTriangleRange(solid.mesh, group);
  const { positionsMm, indices } = solid.mesh;
  let bestT = Infinity;
  let bestNormal: Vec3 | null = null;
  for (let tri = start; tri < end; tri += 1) {
    const ia = indices[tri * 3];
    const ib = indices[tri * 3 + 1];
    const ic = indices[tri * 3 + 2];
    if (ia === undefined || ib === undefined || ic === undefined) continue;
    const hit = rayTriangleHit(
      ray,
      readVec3(positionsMm, ia),
      readVec3(positionsMm, ib),
      readVec3(positionsMm, ic),
    );
    if (hit && hit.t < bestT) {
      bestT = hit.t;
      bestNormal = hit.normal;
    }
  }
  if (bestNormal && Number.isFinite(bestT)) {
    const normal = dotVec3(bestNormal, ray.dir) > 0 ? scaleVec3(bestNormal, -1) : bestNormal;
    const xAxis = computeFaceXAxis(normal);
    const yAxis = normalizeVec3(crossVec3(normal, xAxis));
    return { origin: addVec3(ray.origin, scaleVec3(ray.dir, bestT)), normal, xAxis, yAxis };
  }
  const fallbackNormal = normalizeVec3(scaleVec3(ray.dir, -1));
  const xAxis = computeFaceXAxis(fallbackNormal);
  return {
    origin: { x: 0, y: 0, z: 0 },
    normal: fallbackNormal,
    xAxis,
    yAxis: normalizeVec3(crossVec3(fallbackNormal, xAxis)),
  };
}

function resolveFaceTarget(input: {
  readonly doc: ProjectDocument;
  readonly built: BuiltFaceResults | null;
  readonly solids: readonly PickedSolidMesh[];
  readonly faceHit: PickedSolidRef;
  readonly ray: { readonly origin: Vec3; readonly dir: Vec3 };
}): AutoSketchPlaneTarget | null {
  const { doc, built, solids, faceHit, ray } = input;
  const evalRes = evaluateSelectedFaceForSketch({
    doc,
    built,
    solids,
    selectedSolids: [faceHit],
  });
  const solid = solids.find((s) => s.handleId === faceHit.handleId);
  if (evalRes.ok) {
    const worldSegments =
      solid && faceHit.faceId !== undefined
        ? extractFaceBoundarySegments(solid, faceHit.faceId)
        : undefined;
    return {
      kind: 'linked-face',
      label: evalRes.label,
      frame: fromFacePlane(evalRes.plane),
      evaluation: evalRes,
      worldSegments,
    };
  }
  if (!solid) return null;
  return {
    kind: 'free-face',
    label: `${friendlyBodyLabel(doc, solid)} · face`,
    frame: extractFreeFaceFrame(solid, faceHit.faceId, ray),
  };
}

/**
 * Resolves the Phase A auto-sketch plane under the pointer in strict priority order:
 * (1) face of any visible object -> (2) existing visible construction/free plane ->
 * (3) ground grid (Z = 0) -> (4) camera-facing view plane at camera target.
 */
export function resolveAutoSketchPlaneTarget(input: {
  readonly doc: ProjectDocument;
  readonly built: BuiltFaceResults | null;
  readonly solids: readonly PickedSolidMesh[];
  readonly faceHit: PickedSolidRef | null;
  readonly existingPlanes: readonly ExistingPickablePlane[];
  readonly ray: { readonly origin: Vec3; readonly dir: Vec3 };
  readonly camera: { readonly position: Vec3; readonly target: Vec3; readonly up: Vec3 };
}): AutoSketchPlaneTarget {
  if (input.faceHit && (input.faceHit.kind === 'face' || input.faceHit.kind === 'body')) {
    const faceTarget = resolveFaceTarget({
      doc: input.doc,
      built: input.built,
      solids: input.solids,
      faceHit: input.faceHit,
      ray: input.ray,
    });
    if (faceTarget) return faceTarget;
  }

  if (input.existingPlanes.length > 0) {
    const quads = input.existingPlanes.map((p) => ({
      id: p.id,
      frame: p.frame,
      sizeMm: EXISTING_PLANE_QUAD_MM,
    }));
    const hitPlaneId = pickPlanePreviewQuad(input.ray, quads);
    const hitPlane = hitPlaneId ? input.existingPlanes.find((p) => p.id === hitPlaneId) : undefined;
    if (hitPlane) {
      return {
        kind: 'existing-plane',
        label: hitPlane.name,
        frame: hitPlane.frame,
        planeId: hitPlane.id,
      };
    }
  }

  if (Math.abs(input.ray.dir.z) >= GROUND_MIN_RAY_Z) {
    const t = -input.ray.origin.z / input.ray.dir.z;
    if (t > 0) {
      const hit = addVec3(input.ray.origin, scaleVec3(input.ray.dir, t));
      if (Math.hypot(hit.x, hit.y) <= GROUND_MAX_RADIUS_MM) {
        const top = input.camera.position.z >= 0;
        const baseChoice = top ? 'XY' : 'XY-';
        return {
          kind: 'ground',
          label: top ? 'Ground (XY)' : 'Ground (XY Bottom)',
          baseChoice,
          frame: {
            origin: { x: 0, y: 0, z: 0 },
            normal: { x: 0, y: 0, z: top ? 1 : -1 },
            xAxis: { x: 1, y: 0, z: 0 },
            yAxis: { x: 0, y: top ? 1 : -1, z: 0 },
          },
        };
      }
    }
  }

  const baseView = buildCameraViewPlaneFrame(input.camera);
  return {
    kind: 'view-plane',
    label: 'View plane',
    frame: { ...baseView, origin: input.camera.target },
  };
}
