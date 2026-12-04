import { measureVolume, Plane, type Compound, type Solid } from 'replicad';
import type { BasePlaneName, SplitFeature } from '@3da/core';
import { KernelError } from '../api/types';
import type { KernelShapeSummary } from '../protocol/types';
import { requireShape, summarizeShape, type SolidSession } from './solidSession';

const MIN_SPLIT_VOLUME_MM3 = 1e-6;
export const SPLIT_MISS_MESSAGE = 'plane does not cross the body';

/**
 * Matches 3DAnywhere's base plane normals in `core/src/document/factory.ts`.
 * Note: replicad's built-in `'XZ'` uses `(0, -1, 0)`, so we always construct an explicit Plane.
 */
function createBaseSplitPlane(plane: BasePlaneName): Plane {
  if (plane === 'XY') {
    return new Plane([0, 0, 0], [1, 0, 0], [0, 0, 1]);
  }
  if (plane === 'XZ') {
    return new Plane([0, 0, 0], [1, 0, 0], [0, 1, 0]);
  }
  return new Plane([0, 0, 0], [0, 1, 0], [1, 0, 0]);
}

function cachedSplitOutputs(
  session: SolidSession,
  feature: SplitFeature,
  splitKey: string,
): KernelShapeSummary[] | null {
  const cachedA = session.rebuildCache.get(`${splitKey}:A`);
  const cachedB = session.rebuildCache.get(`${splitKey}:B`);
  const hasA = cachedA !== undefined && session.shapes.has(cachedA.handleId);
  const hasB = cachedB !== undefined && session.shapes.has(cachedB.handleId);
  if (feature.keep === 'both') {
    return hasA && hasB ? [cachedA.summary, cachedB.summary] : null;
  }
  if (feature.keep === 'a') {
    return hasA ? [cachedA.summary] : null;
  }
  return hasB ? [cachedB.summary] : null;
}

function storeSplitPiece(
  session: SolidSession,
  piece: Solid | Compound,
  bodyId: string,
  cacheKey: string,
): KernelShapeSummary {
  const summary = summarizeShape(session, piece, bodyId);
  session.rebuildCache.set(cacheKey, { handleId: summary.handleId, summary });
  return summary;
}

function commitSplitPieces(
  session: SolidSession,
  feature: SplitFeature,
  splitKey: string,
  pos: Solid | Compound,
  neg: Solid | Compound,
): KernelShapeSummary[] {
  if (feature.keep === 'both') {
    return [
      storeSplitPiece(session, pos, `${feature.id}.A`, `${splitKey}:A`),
      storeSplitPiece(session, neg, `${feature.id}.B`, `${splitKey}:B`),
    ];
  }
  if (feature.keep === 'a') {
    neg.delete();
    return [storeSplitPiece(session, pos, `${feature.id}.A`, `${splitKey}:A`)];
  }
  pos.delete();
  return [storeSplitPiece(session, neg, `${feature.id}.B`, `${splitKey}:B`)];
}

/**
 * Splits a solid by a base plane + offset in the OCCT worker rebuild.
 * Side A is the positive normal side (`<id>.A`); side B is the negative side (`<id>.B`).
 */
export function applySolidSplit(
  session: SolidSession,
  feature: SplitFeature,
  built: KernelShapeSummary[],
  splitKey: string,
): { readonly outputs: readonly KernelShapeSummary[]; readonly cached: boolean } {
  if (!Number.isFinite(feature.tool.offsetMm)) {
    throw new KernelError('invalid-input', 'Split offset must be finite.', feature.id);
  }
  const targetIndex = built.findIndex(
    (s) => s.featureId === feature.bodyId || s.handleId === feature.bodyId,
  );
  if (targetIndex < 0) {
    throw new KernelError('not-found', `Split body "${feature.bodyId}" not found.`, feature.id);
  }
  const cached = cachedSplitOutputs(session, feature, splitKey);
  if (cached !== null) {
    built.splice(targetIndex, 1, ...cached);
    return { outputs: cached, cached: true };
  }
  const source = built[targetIndex];
  if (source === undefined || source.volumeMm3 <= MIN_SPLIT_VOLUME_MM3) {
    throw new KernelError('invalid-input', SPLIT_MISS_MESSAGE, feature.id);
  }
  const shape = requireShape(session, source.handleId, 'to split');
  const plane = createBaseSplitPlane(feature.tool.plane);
  const res = (() => {
    try {
      return shape.split(plane, feature.tool.offsetMm);
    } finally {
      plane.delete();
    }
  })();
  res.on?.delete();
  const pos = res.positive;
  const neg = res.negative;
  if (
    pos === null ||
    neg === null ||
    measureVolume(pos) <= MIN_SPLIT_VOLUME_MM3 ||
    measureVolume(neg) <= MIN_SPLIT_VOLUME_MM3
  ) {
    pos?.delete();
    neg?.delete();
    throw new KernelError('invalid-input', SPLIT_MISS_MESSAGE, feature.id);
  }
  const outputs = commitSplitPieces(session, feature, splitKey, pos, neg);
  built.splice(targetIndex, 1, ...outputs);
  return { outputs, cached: false };
}
