import type { FacePlaneSource, NodeId, PlaneNode, ProjectDocument } from '@3da/core';
import {
  basePlaneFrame3D,
  computeAngledPlaneFrame,
  computeOffsetPlaneFrame,
  frameFromOriginNormalX,
  resolvePlaneHinge,
  type PlaneFrame3D,
} from './planeMath';

export type FacePlaneResolver = (face: FacePlaneSource) => PlaneFrame3D | null;

export type ResolvedConstructionPlane = {
  readonly ok: boolean;
  readonly frame: PlaneFrame3D;
  readonly fixedPlacement: boolean;
  readonly warningMessage: string | null;
};

const MAX_PLANE_DEPTH = 8;

function fixedResult(frame: PlaneFrame3D, warningMessage: string): ResolvedConstructionPlane {
  return { ok: false, frame, fixedPlacement: true, warningMessage };
}

function resolveRefFrame(
  doc: ProjectDocument,
  refPlaneId: NodeId | undefined,
  face: FacePlaneSource | undefined,
  resolveFace: FacePlaneResolver | undefined,
  visited: Set<NodeId>,
): ResolvedConstructionPlane | null {
  if (face) {
    const faceFrame = resolveFace?.(face) ?? null;
    if (!faceFrame) return null;
    return { ok: true, frame: faceFrame, fixedPlacement: false, warningMessage: null };
  }
  if (!refPlaneId || visited.has(refPlaneId)) return null;
  const refNode = doc.nodes[refPlaneId];
  return refNode?.kind === 'plane'
    ? resolvePlaneInternal(doc, refNode, resolveFace, visited)
    : null;
}

function resolveDerivedPlane(
  doc: ProjectDocument,
  src: Extract<PlaneNode['source'], { readonly kind: 'offset' | 'angle' }>,
  stored: PlaneFrame3D,
  resolveFace: FacePlaneResolver | undefined,
  visited: Set<NodeId>,
): ResolvedConstructionPlane {
  const baseResolved = resolveRefFrame(doc, src.referencePlaneId, src.face, resolveFace, visited);
  if (!baseResolved || !baseResolved.ok) {
    return fixedResult(stored, 'Fixed placement · face not found · not linked');
  }
  if (src.kind === 'offset') {
    const offsetFrame = computeOffsetPlaneFrame(baseResolved.frame, src.offsetMm);
    // Preserve any in-plane tangent translation stored on node.originMm (e.g. whole-sketch Move).
    if (!src.face) {
      const dx = stored.origin.x - offsetFrame.origin.x;
      const dy = stored.origin.y - offsetFrame.origin.y;
      const dz = stored.origin.z - offsetFrame.origin.z;
      const n = offsetFrame.normal;
      const dn = dx * n.x + dy * n.y + dz * n.z;
      const tx = dx - dn * n.x;
      const ty = dy - dn * n.y;
      const tz = dz - dn * n.z;
      if (Math.hypot(tx, ty, tz) > 1e-6) {
        return {
          ok: true,
          frame: {
            ...offsetFrame,
            origin: {
              x: offsetFrame.origin.x + tx,
              y: offsetFrame.origin.y + ty,
              z: offsetFrame.origin.z + tz,
            },
          },
          fixedPlacement: false,
          warningMessage: null,
        };
      }
    }
    return {
      ok: true,
      frame: offsetFrame,
      fixedPlacement: false,
      warningMessage: null,
    };
  }
  const hinge = resolvePlaneHinge(doc, src.hinge, (planeId) => {
    const target = doc.nodes[planeId];
    return target?.kind === 'plane'
      ? resolvePlaneInternal(doc, target, resolveFace, new Set(visited)).frame
      : stored;
  });
  if (!hinge) return fixedResult(stored, 'Fixed placement · hinge missing · not linked');
  return {
    ok: true,
    frame: computeAngledPlaneFrame(baseResolved.frame, hinge.origin, hinge.direction, src.angleDeg),
    fixedPlacement: false,
    warningMessage: null,
  };
}

function resolvePlaneInternal(
  doc: ProjectDocument,
  node: PlaneNode,
  resolveFace: FacePlaneResolver | undefined,
  visited: Set<NodeId>,
): ResolvedConstructionPlane {
  const stored = frameFromOriginNormalX(node.originMm, node.normal, node.xAxis);
  if (visited.size >= MAX_PLANE_DEPTH || visited.has(node.id)) {
    return { ok: true, frame: stored, fixedPlacement: false, warningMessage: null };
  }
  visited.add(node.id);
  const src = node.source;
  if (src.kind === 'base') {
    return {
      ok: true,
      frame: basePlaneFrame3D(src.plane),
      fixedPlacement: false,
      warningMessage: null,
    };
  }
  if (src.kind === 'camera' || src.kind === 'free') {
    return { ok: true, frame: stored, fixedPlacement: false, warningMessage: null };
  }
  if (src.kind === 'face') {
    const faceFrame = resolveFace?.(src) ?? null;
    return faceFrame
      ? { ok: true, frame: faceFrame, fixedPlacement: false, warningMessage: null }
      : fixedResult(stored, 'Fixed placement · face not found · not linked');
  }
  return resolveDerivedPlane(doc, src, stored, resolveFace, visited);
}

/** Resolves any `PlaneNode` (`base`, `offset`, `angle`, `face`, `camera`, `free`) with `AP4` warning state. */
export function resolveConstructionPlane(
  doc: ProjectDocument,
  node: PlaneNode,
  resolveFace?: FacePlaneResolver,
): ResolvedConstructionPlane {
  return resolvePlaneInternal(doc, node, resolveFace, new Set<NodeId>());
}

/** Human-readable short badge describing a non-base PlaneNode's source for Outliner & pickers. */
export function formatPlaneSourceBadge(doc: ProjectDocument, node: PlaneNode): string | null {
  if (node.fixedPlacement) return '⚠ Fixed placement';
  const src = node.source;
  if (src.kind === 'offset') {
    const baseName = src.face
      ? 'selected face'
      : (doc.nodes[src.referencePlaneId ?? '']?.name.replace(/ Plane$/, '') ?? 'plane');
    const sign = src.offsetMm >= 0 ? '+' : '';
    return `offset ${sign}${String(Math.round(src.offsetMm * 100) / 100)} mm from ${baseName}`;
  }
  if (src.kind === 'angle') return `${String(Math.round(src.angleDeg * 10) / 10)}° angle`;
  if (src.kind === 'face') return 'on face';
  if (src.kind === 'camera') return 'view plane';
  if (src.kind === 'free') return 'free plane';
  return null;
}
