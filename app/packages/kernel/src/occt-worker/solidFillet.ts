import { measureVolume, type ChamferRadius, type FaceFinder, type Shape3D } from 'replicad';
import type { EdgeRef, FilletFeature, NodeId, Vec3Mm } from '@3da/core';
import { KernelError } from '../api/types';
import type { KernelEdgeInfo, KernelFaceInfo, KernelShapeSummary } from '../protocol/types';
import { findEdgeInfoByRef } from '../rebuild/edgeTagging';
import { resolveTopoEdge, resolveTopoFace } from '../rebuild/topoNaming';
import { carryRolesAfterFillet, inspectShapeEdges } from './solidFaceTags';
import { requireShape, summarizeShape, type SolidSession } from './solidSession';

type ResolvedEdgeGroup = {
  readonly edgeIds: Set<number>;
  readonly refFaceIdByEdgeId: Map<number, number>;
};

function validateFilletFeature(feature: FilletFeature): void {
  if (feature.edges.length === 0) {
    throw new KernelError('invalid-input', 'Select at least one edge first.', feature.id);
  }
  if (feature.mode === 'fillet') {
    if (!Number.isFinite(feature.radiusMm) || feature.radiusMm <= 0) {
      throw new KernelError('invalid-input', 'Fillet radius must be positive.', feature.id);
    }
    return;
  }
  const d1 = feature.distanceMm ?? feature.radiusMm;
  if (!Number.isFinite(d1) || d1 <= 0) {
    throw new KernelError('invalid-input', 'Chamfer distance must be positive.', feature.id);
  }
  const cType = feature.chamferType ?? 'equal';
  if (cType === 'two-distances') {
    const d2 = feature.distance2Mm ?? d1;
    if (!Number.isFinite(d2) || d2 <= 0) {
      throw new KernelError(
        'invalid-input',
        'Chamfer second distance must be positive.',
        feature.id,
      );
    }
  } else if (cType === 'distance-angle') {
    const ang = feature.angleDeg ?? 45;
    if (!Number.isFinite(ang) || ang <= 0 || ang >= 90) {
      throw new KernelError(
        'invalid-input',
        'Chamfer angle must be between 0° and 90°.',
        feature.id,
      );
    }
  }
}

function findReferenceFaceId(
  faces: readonly KernelFaceInfo[] | undefined,
  ref: EdgeRef,
): number | undefined {
  if (!faces) return undefined;
  const colon = ref.roleA.indexOf(':');
  const srcFeature = colon > 0 ? ref.roleA.slice(0, colon) : ref.featureId;
  const targetRole = colon > 0 ? ref.roleA.slice(colon + 1) : ref.roleA;
  const match = resolveTopoFace({ featureId: srcFeature, role: targetRole, topo: ref.topo }, faces);
  if (match) return match.faceId;
  return faces.find((f) => f.role === targetRole)?.faceId;
}

function addChainIds(
  targetIds: Set<number>,
  edgeInfo: KernelEdgeInfo,
  edgeList: readonly KernelEdgeInfo[],
  refFaceIdByEdgeId: Map<number, number>,
  faces: readonly KernelFaceInfo[] | undefined,
): void {
  for (const chainId of edgeInfo.tangentChainIds ?? []) {
    targetIds.add(chainId);
    const chained = edgeList.find((e) => e.edgeId === chainId);
    if (chained?.featureId && chained.roleA && chained.roleB) {
      const fId = findReferenceFaceId(faces, {
        featureId: chained.featureId,
        roleA: chained.roleA,
        roleB: chained.roleB,
      });
      if (fId !== undefined) refFaceIdByEdgeId.set(chainId, fId);
    }
  }
}

function resolveEdgesAcrossBuilt(
  feature: FilletFeature,
  built: readonly KernelShapeSummary[],
): Map<number, ResolvedEdgeGroup> {
  const byShape = new Map<number, ResolvedEdgeGroup>();
  for (const ref of feature.edges) {
    let matchedIndex = -1;
    let matchedEdge: KernelEdgeInfo | undefined;
    for (let i = 0; i < built.length; i += 1) {
      const shape = built[i];
      if (!shape) continue;
      const found = findEdgeInfoByRef(shape.edges, ref);
      if (found) {
        matchedIndex = i;
        matchedEdge = found;
        break;
      }
    }
    if (matchedIndex < 0) {
      for (let i = 0; i < built.length; i += 1) {
        const shape = built[i];
        if (!shape) continue;
        const found = resolveTopoEdge(ref, shape.edges);
        if (found) {
          matchedIndex = i;
          matchedEdge = found;
          break;
        }
      }
    }
    if (matchedIndex < 0 || !matchedEdge) {
      throw new KernelError(
        'not-found',
        `Edge reference (${ref.roleA} / ${ref.roleB}) no longer exists. Edit ${feature.name} to re-pick edges.`,
        feature.id,
      );
    }
    const shape = built[matchedIndex];
    const group = byShape.get(matchedIndex) ?? {
      edgeIds: new Set<number>(),
      refFaceIdByEdgeId: new Map<number, number>(),
    };
    group.edgeIds.add(matchedEdge.edgeId);
    const refFaceId = findReferenceFaceId(shape?.faces, ref);
    if (refFaceId !== undefined) group.refFaceIdByEdgeId.set(matchedEdge.edgeId, refFaceId);
    if (feature.tangentChain && shape?.edges) {
      addChainIds(group.edgeIds, matchedEdge, shape.edges, group.refFaceIdByEdgeId, shape.faces);
    }
    byShape.set(matchedIndex, group);
  }
  return byShape;
}

function makeChamferConfig(feature: FilletFeature, refFaceId: number | undefined): ChamferRadius {
  const d1 = feature.distanceMm ?? feature.radiusMm;
  const cType = feature.chamferType ?? 'equal';
  if (cType === 'equal' || refFaceId === undefined) return d1;
  const selectedFace = (finder: FaceFinder) =>
    finder.when(({ element }) => element.hashCode === refFaceId);
  if (cType === 'two-distances') {
    return { distances: [d1, feature.distance2Mm ?? d1], selectedFace };
  }
  return { distance: d1, angle: feature.angleDeg ?? 45, selectedFace };
}

function runOcctFilletOrChamfer(
  sourceShape: Shape3D,
  feature: FilletFeature,
  group: ResolvedEdgeGroup,
): Shape3D {
  const label = feature.mode === 'chamfer' ? 'Chamfer' : 'Fillet';
  try {
    if (feature.mode === 'fillet') {
      return sourceShape.fillet((edge) =>
        group.edgeIds.has(edge.hashCode) ? feature.radiusMm : null,
      );
    }
    return sourceShape.chamfer((edge) =>
      group.edgeIds.has(edge.hashCode)
        ? makeChamferConfig(feature, group.refFaceIdByEdgeId.get(edge.hashCode))
        : null,
    );
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new KernelError(
      'rebuild-failed',
      `${label} failed — size may be too large for the selected edges (${detail}).`,
      feature.id,
    );
  }
}

/** Extracts midpoint coordinates for selected `edgeIds` on an OCCT `Shape3D`. */
export function collectEdgeMidpoints(sourceShape: Shape3D, edgeIds: ReadonlySet<number>): Vec3Mm[] {
  const edges = sourceShape.edges;
  const pts: Vec3Mm[] = [];
  try {
    for (const edge of edges) {
      if (!edgeIds.has(edge.hashCode)) continue;
      let ptVec: ReturnType<typeof edge.pointAt> | undefined;
      try {
        ptVec = edge.pointAt(0.5);
        const [x, y, z] = ptVec.toTuple();
        pts.push({ x, y, z });
      } catch {
        // Skip degenerate edges without midpoint evaluation.
      } finally {
        ptVec?.delete();
      }
    }
  } finally {
    for (const edge of edges) edge.delete();
  }
  return pts;
}

/** Matches closest unmatched edges on `shape` to target world midpoints within `tolMm`. */
export function matchEdgeIdsByMidpoints(
  shape: Shape3D,
  anchors: readonly Vec3Mm[],
  tolMm = 2.0,
): Set<number> {
  const matched = new Set<number>();
  if (anchors.length === 0) return matched;
  const edges = shape.edges;
  const samples: { readonly id: number; readonly pt: Vec3Mm }[] = [];
  try {
    for (const edge of edges) {
      let ptVec: ReturnType<typeof edge.pointAt> | undefined;
      try {
        ptVec = edge.pointAt(0.5);
        const [x, y, z] = ptVec.toTuple();
        samples.push({ id: edge.hashCode, pt: { x, y, z } });
      } catch {
        // Ignore un-evaluatable edges.
      } finally {
        ptVec?.delete();
      }
    }
  } finally {
    for (const edge of edges) edge.delete();
  }
  for (const anchor of anchors) {
    let bestId: number | null = null;
    let bestDist = tolMm;
    for (const s of samples) {
      if (matched.has(s.id)) continue;
      const d = Math.hypot(s.pt.x - anchor.x, s.pt.y - anchor.y, s.pt.z - anchor.z);
      if (d <= bestDist) {
        bestDist = d;
        bestId = s.id;
      }
    }
    if (bestId !== null) matched.add(bestId);
  }
  return matched;
}

/** Runs Fillet or Chamfer directly on a resolved edgeId set on an OCCT `Shape3D`. */
export function applyFilletOrChamferEdgeIds(
  sourceShape: Shape3D,
  feature: FilletFeature,
  edgeIds: ReadonlySet<number>,
): Shape3D {
  return runOcctFilletOrChamfer(sourceShape, feature, {
    edgeIds: new Set(edgeIds),
    refFaceIdByEdgeId: new Map(),
  });
}

/** Applies a Fillet or Chamfer feature across resolved role-tagged edges of built shapes. */
export function applyFilletFeature(
  session: SolidSession,
  feature: FilletFeature,
  built: KernelShapeSummary[],
  cacheKey: string,
  featureEdgeAnchors?: Map<NodeId, readonly Vec3Mm[]>,
): KernelShapeSummary {
  validateFilletFeature(feature);
  const byShape = resolveEdgesAcrossBuilt(feature, built);
  const label = feature.mode === 'chamfer' ? 'Chamfer' : 'Fillet';
  let lastModified: KernelShapeSummary | undefined;
  const collectedAnchors: Vec3Mm[] = [];
  for (const [index, group] of byShape) {
    const source = built[index];
    if (!source) continue;
    const sourceShape = requireShape(session, source.handleId, `to ${label.toLowerCase()}`);
    if (featureEdgeAnchors) {
      collectedAnchors.push(...collectEdgeMidpoints(sourceShape, group.edgeIds));
    }
    const key = `${cacheKey}>${source.handleId}`;
    const cached = session.rebuildCache.get(key);
    if (cached) {
      built[index] = cached.summary;
      lastModified = cached.summary;
      continue;
    }
    const volumeBefore = measureVolume(sourceShape);
    const nextShape = runOcctFilletOrChamfer(sourceShape, feature, group);
    const volumeAfter = measureVolume(nextShape);
    if (
      !Number.isFinite(volumeAfter) ||
      volumeAfter <= 0 ||
      Math.abs(volumeAfter - volumeBefore) <= 1e-6
    ) {
      nextShape.delete();
      throw new KernelError(
        'volume-check-failed',
        `${label} had no geometric effect — size may be too large for the selected edges.`,
        feature.id,
      );
    }
    const rawSummary = summarizeShape(session, nextShape, source.featureId);
    const faces = carryRolesAfterFillet(nextShape, source.faces);
    const edges = inspectShapeEdges(nextShape, faces, source.featureId);
    const summary: KernelShapeSummary = { ...rawSummary, faces, edges };
    session.summaries.set(summary.handleId, summary);
    session.rebuildCache.set(key, { handleId: summary.handleId, summary });
    built[index] = summary;
    lastModified = summary;
  }
  if (featureEdgeAnchors && collectedAnchors.length > 0) {
    featureEdgeAnchors.set(feature.id, collectedAnchors);
  }
  if (!lastModified) {
    throw new KernelError('not-found', `${label} target solid not found.`, feature.id);
  }
  return lastModified;
}
