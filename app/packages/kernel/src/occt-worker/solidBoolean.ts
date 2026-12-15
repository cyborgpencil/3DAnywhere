import { Compound, measureVolume, type Shape3D } from 'replicad';
import type { BooleanFeature, BooleanOperation, NodeId } from '@3da/core';
import { DEFAULT_VOLUME_TOLERANCE_MM3, defaultVolumeSanityCheck, KernelError } from '../api/types';
import type { FeatureRebuildReport, KernelShapeSummary, KernelTaggedFace } from '../protocol/types';
import {
  applyBooleanBuiltMutation,
  hashFeatureInput,
  mapBooleanOp,
  resolveBooleanShapeIndexes,
} from '../rebuild/helpers';
import { extractTaggedFaces } from '../rebuild/faceTagging';
import { recordFeatureLineage } from '../rebuild/holeHelpers';
import { attachCarriedFacesAndEdges } from './solidFaceAttach';
import { requireShape, summarizeShape, type SolidSession } from './solidSession';

function safeMeasureVolume(shape: Shape3D): number {
  try {
    const v = measureVolume(shape);
    return Number.isFinite(v) ? v : 0;
  } catch {
    return 0;
  }
}

/**
 * Fuses two shapes via OCCT union, retrying with swapped operand order if `a.fuse(b)`
 * throws or collapses to a zero/smaller volume (OCCT `BRepAlgoAPI_Fuse` order sensitivity).
 */
export function fuseShapesWithSwapFallback(a: Shape3D, b: Shape3D, featureId: string): Shape3D {
  const minExpectedVol =
    Math.max(safeMeasureVolume(a), safeMeasureVolume(b)) - DEFAULT_VOLUME_TOLERANCE_MM3;
  let first: Shape3D | null = null;
  let firstError: unknown = null;
  try {
    first = a.fuse(b);
  } catch (error) {
    firstError = error;
  }
  const firstVol = first ? safeMeasureVolume(first) : 0;
  if (first && firstVol > DEFAULT_VOLUME_TOLERANCE_MM3 && firstVol >= minExpectedVol) {
    return first;
  }
  let second: Shape3D | null = null;
  try {
    second = b.fuse(a);
  } catch {
    // Keep null when fallback fuse throws.
  }
  const secondVol = second ? safeMeasureVolume(second) : 0;
  if (second && secondVol > firstVol) {
    first?.delete();
    return second;
  }
  second?.delete();
  if (first) return first;
  const message = firstError instanceof Error ? firstError.message : 'Boolean operation failed.';
  throw new KernelError('kernel-error', message, featureId);
}

function runStepBoolean(
  operation: BooleanOperation,
  current: Shape3D,
  tool: Shape3D,
  featureId: string,
): Shape3D {
  try {
    if (operation === 'union') return fuseShapesWithSwapFallback(current, tool, featureId);
    if (operation === 'subtract') return current.cut(tool);
    return current.intersect(tool);
  } catch (error) {
    if (error instanceof KernelError) throw error;
    const message = error instanceof Error ? error.message : 'Boolean operation failed.';
    throw new KernelError('kernel-error', message, featureId);
  }
}

function dropFailedBooleanShape(session: SolidSession, handleId: string): void {
  const shape = session.shapes.get(handleId);
  session.shapes.delete(handleId);
  session.summaries.delete(handleId);
  shape?.delete();
}

function detectCompoundWarning(operation: BooleanOperation, shape: Shape3D): string | undefined {
  if (operation !== 'union' || !(shape instanceof Compound)) {
    return undefined;
  }
  const solids = shape.solids;
  const count = solids.length;
  for (const solid of solids) {
    solid.delete();
  }
  return count > 1 ? 'Bodies do not touch; created a compound body.' : undefined;
}

function executeBooleanShapes(
  session: SolidSession,
  feature: BooleanFeature,
  target: KernelShapeSummary,
  tools: readonly KernelShapeSummary[],
): { readonly summary: KernelShapeSummary; readonly warningMessage?: string | undefined } {
  let current = requireShape(session, target.handleId, 'as the boolean target');
  let ownsCurrent = false;
  const volumeBefore = measureVolume(current);

  try {
    for (const tool of tools) {
      const toolShape = requireShape(session, tool.handleId, 'as a boolean tool');
      const next = runStepBoolean(feature.operation, current, toolShape, feature.id);
      if (ownsCurrent) current.delete();
      current = next;
      ownsCurrent = true;
    }
  } catch (error) {
    if (ownsCurrent) current.delete();
    throw error;
  }

  let rawSummary: KernelShapeSummary;
  try {
    rawSummary = summarizeShape(session, current, target.featureId);
  } catch (error) {
    // Bodies with nothing in common give an empty shape that cannot be measured.
    if (ownsCurrent) current.delete();
    throw new KernelError(
      'volume-check-failed',
      feature.operation === 'intersect'
        ? 'Intersect produced zero volume.'
        : error instanceof Error
          ? error.message
          : 'Boolean operation failed.',
      feature.id,
    );
  }
  const check = defaultVolumeSanityCheck({
    op: 'boolean',
    booleanOp: mapBooleanOp(feature.operation),
    featureId: feature.id,
    volumeBeforeMm3: volumeBefore,
    volumeAfterMm3: rawSummary.volumeMm3,
  });
  if (!check.ok) {
    dropFailedBooleanShape(session, rawSummary.handleId);
    throw new KernelError('volume-check-failed', check.reason, feature.id);
  }
  if (feature.operation === 'subtract' && rawSummary.volumeMm3 <= DEFAULT_VOLUME_TOLERANCE_MM3) {
    dropFailedBooleanShape(session, rawSummary.handleId);
    throw new KernelError(
      'volume-check-failed',
      'Subtract removed the entire target body.',
      feature.id,
    );
  }
  const candidateFaces = [...(target.faces ?? []), ...tools.flatMap((tool) => tool.faces ?? [])];
  const { summary } = attachCarriedFacesAndEdges({
    session,
    shape: current,
    rawSummary,
    candidateFaces,
    ownerFeatureId: target.featureId ?? feature.id,
  });
  const warningMessage = detectCompoundWarning(feature.operation, current);
  return { summary, warningMessage };
}

/** Replays a solid Boolean feature in OCCT and updates `built` in place (keeps target featureId). */
export function applySolidBoolean(
  session: SolidSession,
  feature: BooleanFeature,
  built: KernelShapeSummary[],
  prevHash: string,
  featureFaces?: Map<NodeId, readonly KernelTaggedFace[]>,
  lineage?: Map<NodeId, Set<NodeId>>,
): { readonly report: FeatureRebuildReport; readonly nextHash: string } {
  const { targetIndex, toolIndexes } = resolveBooleanShapeIndexes(feature, built);
  const target = built[targetIndex];
  if (target === undefined) {
    throw new KernelError(
      'not-found',
      `Boolean target "${feature.targetBodyId}" not found.`,
      feature.id,
    );
  }
  const tools = toolIndexes
    .map((idx) => built[idx])
    .filter((item): item is KernelShapeSummary => item !== undefined);
  const handleSig = `${target.handleId}:${tools.map((t) => t.handleId).join(',')}`;
  const cacheKey = `${feature.id}:${hashFeatureInput(feature, undefined, prevHash)}:${handleSig}`;
  const cached = session.rebuildCache.get(cacheKey);
  const builtOut =
    cached !== undefined
      ? { summary: cached.summary, warningMessage: cached.warningMessage }
      : executeBooleanShapes(session, feature, target, tools);

  if (cached === undefined) {
    session.rebuildCache.set(cacheKey, {
      handleId: builtOut.summary.handleId,
      summary: builtOut.summary,
      warningMessage: builtOut.warningMessage,
    });
  }
  applyBooleanBuiltMutation(built, targetIndex, toolIndexes, builtOut.summary, feature.keepTools);
  const taggedFaces = extractTaggedFaces(builtOut.summary.faces);
  if (taggedFaces && taggedFaces.length > 0 && featureFaces) {
    featureFaces.set(feature.id, taggedFaces);
    if (builtOut.summary.featureId) {
      featureFaces.set(builtOut.summary.featureId, taggedFaces);
    }
  }
  if (lineage) {
    const parents = [feature.targetBodyId, ...feature.toolBodyIds];
    recordFeatureLineage(lineage, feature.id, parents);
    if (builtOut.summary.featureId) {
      const targetSet =
        lineage.get(builtOut.summary.featureId) ?? new Set<NodeId>([builtOut.summary.featureId]);
      targetSet.add(feature.id);
      for (const p of parents) targetSet.add(p);
      lineage.set(builtOut.summary.featureId, targetSet);
    }
  }
  return {
    nextHash: cacheKey,
    report: {
      featureId: feature.id,
      status: builtOut.warningMessage ? 'warning' : 'ok',
      skipped: false,
      cached: cached !== undefined,
      handleId: builtOut.summary.handleId,
      volumeMm3: builtOut.summary.volumeMm3,
      ...(taggedFaces && taggedFaces.length > 0 ? { taggedFaces } : {}),
      ...(builtOut.warningMessage ? { message: builtOut.warningMessage } : {}),
    },
  };
}
