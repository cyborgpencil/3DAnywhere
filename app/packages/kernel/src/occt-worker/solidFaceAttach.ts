import type { Shape3D } from 'replicad';
import type { NodeId, Vec3, Vec3Mm } from '@3da/core';
import type { KernelFaceInfo, KernelShapeSummary, KernelTaggedFace } from '../protocol/types';
import { extractTaggedFaces } from '../rebuild/faceTagging';
import { rotatePointAroundAxis, rotateVectorAroundAxis } from '../rebuild/revolveMath';
import { inspectHighFacetCapFaces } from './fastTopoCounts';
import {
  carryRolesAfterMove,
  inspectShapeEdges,
  inspectShapeFaces,
  matchCarriedFaces,
} from './solidFaceTags';
import type { SolidSession } from './solidSession';

function assignFallbackPlanarRoles(
  faces: readonly KernelFaceInfo[],
  ownerFeatureId: NodeId,
): KernelFaceInfo[] {
  const highFacet = faces.length > 400;
  let idx = 0;
  return faces.map((f) => {
    if (!f.planar || f.role !== undefined || (highFacet && idx >= 32)) return f;
    idx += 1;
    return {
      ...f,
      sourceFeatureId: f.sourceFeatureId ?? ownerFeatureId,
      role: `face-${String(idx)}`,
    };
  });
}

/** Rotates planar faces around an arbitrary axis line by `angleDeg` (for circular patterns). */
export function rotateFaceInfosAroundAxis(
  faces: readonly KernelFaceInfo[] | undefined,
  originMm: Vec3Mm,
  direction: Vec3,
  angleDeg: number,
): readonly KernelFaceInfo[] | undefined {
  if (!faces) return undefined;
  const rad = (angleDeg * Math.PI) / 180;
  return faces.map((f) => {
    if (!f.plane) return f;
    return {
      ...f,
      plane: {
        originMm: rotatePointAroundAxis(f.plane.originMm, originMm, direction, rad),
        normal: rotateVectorAroundAxis(f.plane.normal, direction, rad),
        xAxis: rotateVectorAroundAxis(f.plane.xAxis, direction, rad),
      },
    };
  });
}

/** Attaches surviving carried roles (with fallback planar roles) and inspected edges to a shape summary. */
export function attachCarriedFacesAndEdges(args: {
  readonly session: SolidSession;
  readonly shape: Shape3D;
  readonly rawSummary: KernelShapeSummary;
  readonly prevFaces?: readonly KernelFaceInfo[] | undefined;
  readonly candidateFaces?: readonly KernelFaceInfo[] | undefined;
  readonly ownerFeatureId: NodeId;
  readonly deltaMm?: Vec3Mm | undefined;
}): { readonly summary: KernelShapeSummary; readonly taggedFaces: readonly KernelTaggedFace[] } {
  const { session, shape, rawSummary, prevFaces, candidateFaces, ownerFeatureId, deltaMm } = args;
  const highFacet =
    !candidateFaces && !prevFaces && (rawSummary.faceCount > 400 || rawSummary.edgeCount > 600);
  const baseFaces = candidateFaces
    ? matchCarriedFaces(inspectShapeFaces(shape), candidateFaces)
    : prevFaces
      ? carryRolesAfterMove(shape, prevFaces, deltaMm ?? { x: 0, y: 0, z: 0 })
      : highFacet
        ? inspectHighFacetCapFaces(shape, rawSummary.boundingBoxMm)
        : inspectShapeFaces(shape);
  const faces = assignFallbackPlanarRoles(baseFaces, ownerFeatureId);
  const edges = highFacet
    ? []
    : inspectShapeEdges(shape, faces, rawSummary.featureId ?? ownerFeatureId);
  const summary: KernelShapeSummary = { ...rawSummary, faces, edges };
  session.summaries.set(summary.handleId, summary);
  const taggedFaces = extractTaggedFaces(faces) ?? [];
  return { summary, taggedFaces };
}
