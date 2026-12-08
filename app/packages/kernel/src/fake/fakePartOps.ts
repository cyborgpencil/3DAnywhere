import type {
  CircularPatternFeature,
  DirectEditFeature,
  DraftFeature,
  MirrorBodyFeature,
  NodeId,
  ShellFeature,
} from '@3da/core';
import { KernelError } from '../api/types';
import type {
  BoundingBoxMm,
  FeatureRebuildReport,
  KernelProfile2D,
  KernelShapeSummary,
  KernelTaggedFace,
  RebuildRequest,
} from '../protocol/types';
import { hashFeatureInput } from '../rebuild/helpers';
import { recordFeatureLineage } from '../rebuild/holeHelpers';

let fakeExtraSeq = 0;

function nextHandle(): string {
  fakeExtraSeq += 1;
  return `fake-extra-${String(fakeExtraSeq)}`;
}

function resolveTarget(built: KernelShapeSummary[], bodyId: NodeId, featureId: NodeId) {
  const index = built.findIndex((s) => s.handleId === bodyId || s.featureId === bodyId);
  const summary = index >= 0 ? built[index] : undefined;
  if (!summary) {
    throw new KernelError('not-found', `Target body "${bodyId}" not found.`, featureId);
  }
  return { index, summary };
}

function updateSummaryVolume(
  summary: KernelShapeSummary,
  volumeMm3: number,
  bbox?: BoundingBoxMm,
): KernelShapeSummary {
  return {
    ...summary,
    handleId: nextHandle(),
    volumeMm3: Math.max(1, volumeMm3),
    boundingBoxMm: bbox ?? summary.boundingBoxMm,
  };
}

function fakeSweepOrLoft(
  feature: Extract<RebuildRequest['features'][number], { readonly kind: 'sweep' | 'loft' }>,
  profiles: Readonly<Record<NodeId, KernelProfile2D>>,
  built: KernelShapeSummary[],
  lineage: Map<NodeId, Set<NodeId>>,
): KernelShapeSummary {
  const profId =
    feature.kind === 'sweep' ? feature.profileSketchId : (feature.profileSketchIds[0] ?? '');
  const prof = profiles[profId];
  const area = Math.max(100, prof?.areaMm2 ?? 400);
  const vol = Math.round(area * 30);
  const summary: KernelShapeSummary = {
    handleId: nextHandle(),
    featureId: feature.id,
    volumeMm3: vol,
    boundingBoxMm: { min: { x: 0, y: 0, z: 0 }, max: { x: 20, y: 20, z: 30 } },
    faceCount: 6,
    edgeCount: 12,
  };
  if (feature.operation === 'new-body' || built.length === 0) {
    built.push(summary);
    return summary;
  }
  const tId = feature.targetBodyIds?.[0] ?? built[built.length - 1]?.featureId ?? '';
  const { index, summary: target } = resolveTarget(built, tId, feature.id);
  const nextVol =
    feature.operation === 'cut'
      ? Math.max(10, target.volumeMm3 - vol * 0.25)
      : target.volumeMm3 + vol;
  const updated = updateSummaryVolume(target, nextVol);
  built[index] = updated;
  recordFeatureLineage(lineage, feature.id, feature.targetBodyIds ?? []);
  return updated;
}

function fakeShellDraftCircMirror(
  feature:
    ShellFeature | DraftFeature | CircularPatternFeature | MirrorBodyFeature | DirectEditFeature,
  built: KernelShapeSummary[],
  featureFaces: Map<NodeId, readonly KernelTaggedFace[]>,
  lineage: Map<NodeId, Set<NodeId>>,
): {
  readonly summary: KernelShapeSummary;
  readonly status?: 'ok' | 'warning';
  readonly message?: string;
} {
  if (feature.kind === 'direct-edit') {
    const idx = built.findIndex(
      (s) => s.featureId === feature.bodyId || s.handleId === feature.bodyId,
    );
    const tgt = idx >= 0 ? built[idx] : undefined;
    const face = featureFaces
      .get(feature.face.featureId)
      ?.find((f) => f.role === feature.face.role);
    if (!tgt || !face) {
      return {
        summary: tgt ?? {
          handleId: 'none',
          featureId: feature.id,
          volumeMm3: 0,
          boundingBoxMm: { min: { x: 0, y: 0, z: 0 }, max: { x: 0, y: 0, z: 0 } },
          faceCount: 0,
          edgeCount: 0,
        },
        status: 'warning',
        message: 'Original face missing · Re-pick face',
      };
    }
    const delta = feature.distanceMm;
    const factor = 1 + Math.max(-0.8, delta * 0.05);
    const updated = updateSummaryVolume(tgt, tgt.volumeMm3 * factor);
    built[idx] = updated;
    featureFaces.set(feature.id, featureFaces.get(feature.face.featureId) ?? []);
    recordFeatureLineage(lineage, feature.id, [feature.bodyId, feature.face.featureId]);
    return { summary: updated };
  }
  const { index, summary: target } = resolveTarget(built, feature.bodyId, feature.id);
  if (feature.kind === 'shell') {
    const updated = updateSummaryVolume(
      target,
      target.volumeMm3 * (feature.direction === 'outside' ? 0.45 : 0.35),
    );
    built[index] = updated;
    return { summary: updated };
  }
  if (feature.kind === 'draft') {
    const updated = updateSummaryVolume(target, target.volumeMm3 * (1 - feature.angleDeg * 0.01));
    built[index] = updated;
    return { summary: updated };
  }
  if (feature.kind === 'circular-pattern') {
    if (feature.result === 'join') {
      const updated = updateSummaryVolume(target, target.volumeMm3 * feature.count);
      built[index] = updated;
      return { summary: updated };
    }
    let last = target;
    for (let i = 1; i < feature.count; i += 1) {
      last = { ...target, handleId: nextHandle(), featureId: `${feature.id}.${String(i)}` };
      built.push(last);
    }
    return { summary: last };
  }
  if (feature.result === 'join') {
    const updated = updateSummaryVolume(target, target.volumeMm3 * 2);
    built[index] = updated;
    return { summary: updated };
  }
  const copy = { ...target, handleId: nextHandle(), featureId: feature.id };
  built.push(copy);
  return { summary: copy };
}

/** Deterministic FakeKernel implementation for Schema 7 solid & direct-edit features. */
export function replayFakePartExtra(args: {
  readonly feature: Extract<
    RebuildRequest['features'][number],
    {
      readonly kind:
        'shell' | 'draft' | 'sweep' | 'loft' | 'circular-pattern' | 'mirror-body' | 'direct-edit';
    }
  >;
  readonly profiles: RebuildRequest['profiles'];
  readonly builtShapes: KernelShapeSummary[];
  readonly featureFaces: Map<NodeId, readonly KernelTaggedFace[]>;
  readonly lineage: Map<NodeId, Set<NodeId>>;
  readonly prevHash: string;
}): { readonly cacheKey: string; readonly report: FeatureRebuildReport } {
  const { feature, profiles, builtShapes, featureFaces, lineage, prevHash } = args;
  const cacheKey = `${feature.id}:${hashFeatureInput(feature, undefined, prevHash)}`;
  if (feature.kind === 'sweep' || feature.kind === 'loft') {
    const s = fakeSweepOrLoft(feature, profiles, builtShapes, lineage);
    return {
      cacheKey,
      report: {
        featureId: feature.id,
        status: 'ok',
        skipped: false,
        cached: false,
        handleId: s.handleId,
        volumeMm3: s.volumeMm3,
      },
    };
  }
  const res = fakeShellDraftCircMirror(feature, builtShapes, featureFaces, lineage);
  return {
    cacheKey,
    report: {
      featureId: feature.id,
      status: res.status ?? 'ok',
      skipped: false,
      cached: false,
      handleId: res.summary.handleId,
      volumeMm3: res.summary.volumeMm3,
      ...(res.message ? { message: res.message } : {}),
    },
  };
}
