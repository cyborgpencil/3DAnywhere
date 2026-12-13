import type { GeometryFeature, NodeId } from '@3da/core';
import type { VolumeSanityCheck } from '../api/types';
import type {
  FeatureRebuildReport,
  KernelShapeSummary,
  KernelTaggedFace,
  RebuildRequest,
} from '../protocol/types';
import { hashFeatureInput } from '../rebuild/helpers';
import { recordFeatureLineage } from '../rebuild/holeHelpers';
import { applyFakeBoolean, type FakeBooleanCacheEntry } from './booleanShape';
import { replayFakeBridge } from './fakeBridge';
import { rebuildFakeHoleFeature, rebuildFakeMoveFeature } from './fakeHole';
import { applyFakeFillet, buildFeatureShape, getRequiredProfile } from './featureShapes';
import { replayFakePartExtra } from './fakePartOps';
import { replayFakeLinearPattern } from './patternShape';
import { applyFakeSplit } from './splitShape';

export type FakeRebuildFeatureState = {
  readonly shapes: Map<string, KernelShapeSummary>;
  readonly rebuildCache: Map<string, KernelShapeSummary>;
  readonly booleanCache: Map<string, FakeBooleanCacheEntry>;
  readonly taggedCache: Map<string, readonly KernelTaggedFace[] | undefined>;
  readonly volumeCheck: VolumeSanityCheck;
};

function replaceOrAppendShape(
  builtShapes: KernelShapeSummary[],
  feature: GeometryFeature,
  nextShape: KernelShapeSummary,
): void {
  const targetBodyIds =
    feature.kind === 'cut'
      ? feature.targetBodyIds
      : feature.kind === 'extrude' &&
          (feature.operation === 'join' || feature.operation === 'intersect')
        ? (feature.targetBodyIds ?? [])
        : feature.kind === 'revolve' && feature.operation !== 'new-body'
          ? (feature.targetBodyIds ?? [])
          : null;
  if (targetBodyIds !== null) {
    const target = builtShapes.findIndex(
      (s) =>
        targetBodyIds.includes(s.handleId) ||
        (s.featureId !== null && targetBodyIds.includes(s.featureId)),
    );
    if (target >= 0) {
      builtShapes[target] = nextShape;
      return;
    }
    if (builtShapes.length > 0) {
      builtShapes[builtShapes.length - 1] = nextShape;
      return;
    }
  }
  builtShapes.push(nextShape);
}

export function fakeSkippedReport(featureId: NodeId): FeatureRebuildReport {
  return { featureId, status: 'ok', skipped: true, cached: false, handleId: null, volumeMm3: null };
}

function replayFakeSplit(
  feature: Extract<RebuildRequest['features'][number], { readonly kind: 'split' }>,
  builtShapes: KernelShapeSummary[],
  cache: Map<string, KernelShapeSummary>,
  prevHash: string,
  featureFaces: ReadonlyMap<NodeId, readonly KernelTaggedFace[]>,
  profiles: RebuildRequest['profiles'],
): { readonly cacheKey: string; readonly report: FeatureRebuildReport } {
  const splitProfile = feature.tool.kind === 'sketch' ? profiles[feature.tool.sketchId] : undefined;
  const splitKey = `${feature.id}:${hashFeatureInput(feature, splitProfile, prevHash)}`;
  const { outputs, cached } = applyFakeSplit(
    feature,
    builtShapes,
    cache,
    splitKey,
    featureFaces,
    profiles,
  );
  return {
    cacheKey: splitKey,
    report: {
      featureId: feature.id,
      status: 'ok',
      skipped: false,
      cached,
      handleId: outputs[0]?.handleId ?? null,
      volumeMm3: outputs.reduce((sum, s) => sum + s.volumeMm3, 0),
    },
  };
}

function rebuildFakeGeometryFeature(args: {
  readonly state: FakeRebuildFeatureState;
  readonly feature: GeometryFeature;
  readonly profiles: RebuildRequest['profiles'];
  readonly builtShapes: KernelShapeSummary[];
  readonly featureFaces: Map<NodeId, readonly KernelTaggedFace[]>;
  readonly lineage: Map<NodeId, Set<NodeId>>;
  readonly prevHash: string;
}): { readonly report: FeatureRebuildReport; readonly cacheKey: string } {
  const { state, feature, profiles, builtShapes, featureFaces, lineage, prevHash } = args;
  const profile = getRequiredProfile(profiles, feature);
  const cacheKey = `${feature.id}:${hashFeatureInput(feature, profile, prevHash)}`;
  const cachedShape = state.rebuildCache.get(cacheKey);
  const built = cachedShape
    ? { shape: cachedShape, taggedFaces: state.taggedCache.get(cacheKey) }
    : buildFeatureShape(feature, profile, cacheKey, builtShapes, state);
  if (!cachedShape) {
    state.rebuildCache.set(cacheKey, built.shape);
    state.taggedCache.set(cacheKey, built.taggedFaces);
  }
  replaceOrAppendShape(builtShapes, feature, built.shape);
  if (built.taggedFaces) featureFaces.set(feature.id, built.taggedFaces);
  const targets =
    feature.kind === 'cut'
      ? feature.targetBodyIds
      : feature.kind === 'extrude' &&
          (feature.operation === 'join' || feature.operation === 'intersect')
        ? (feature.targetBodyIds ?? [])
        : feature.kind === 'revolve' && feature.operation !== 'new-body'
          ? (feature.targetBodyIds ?? [])
          : [];
  recordFeatureLineage(lineage, feature.id, targets);
  return {
    cacheKey,
    report: {
      featureId: feature.id,
      status: 'ok',
      skipped: false,
      cached: cachedShape !== undefined,
      handleId: built.shape.handleId,
      volumeMm3: built.shape.volumeMm3,
      ...(built.taggedFaces && built.taggedFaces.length > 0
        ? { taggedFaces: built.taggedFaces }
        : {}),
    },
  };
}

function replayNonGeomFakeFeature(args: {
  readonly state: FakeRebuildFeatureState;
  readonly feature: RebuildRequest['features'][number];
  readonly activeFeatures?: readonly RebuildRequest['features'][number][] | undefined;
  readonly axes?: RebuildRequest['axes'];
  readonly profiles: RebuildRequest['profiles'];
  readonly builtShapes: KernelShapeSummary[];
  readonly featureFaces: Map<NodeId, readonly KernelTaggedFace[]>;
  readonly lineage: Map<NodeId, Set<NodeId>>;
  readonly prevHash: string;
}): { readonly cacheKey: string; readonly report: FeatureRebuildReport } | null {
  const {
    state,
    feature,
    activeFeatures,
    axes,
    profiles,
    builtShapes,
    featureFaces,
    lineage,
    prevHash,
  } = args;
  if (feature.kind === 'fillet') {
    const filletKey = `${feature.id}:${hashFeatureInput(feature, undefined, prevHash)}`;
    const modified = applyFakeFillet(feature, builtShapes, state.rebuildCache, filletKey);
    return {
      cacheKey: filletKey,
      report: {
        featureId: feature.id,
        status: 'ok',
        skipped: false,
        cached: false,
        handleId: modified.handleId,
        volumeMm3: modified.volumeMm3,
      },
    };
  }
  if (feature.kind === 'linear-pattern') {
    return replayFakeLinearPattern(
      feature,
      builtShapes,
      state.rebuildCache,
      prevHash,
      activeFeatures ?? [],
      axes,
    );
  }
  if (
    feature.kind === 'shell' ||
    feature.kind === 'draft' ||
    feature.kind === 'sweep' ||
    feature.kind === 'loft' ||
    feature.kind === 'circular-pattern' ||
    feature.kind === 'mirror-body' ||
    feature.kind === 'direct-edit'
  ) {
    return replayFakePartExtra({ feature, profiles, builtShapes, featureFaces, lineage, prevHash });
  }
  return null;
}

export function replayFakeActiveFeature(args: {
  readonly state: FakeRebuildFeatureState;
  readonly feature: RebuildRequest['features'][number];
  readonly activeFeatures?: readonly RebuildRequest['features'][number][] | undefined;
  readonly axes?: RebuildRequest['axes'];
  readonly profiles: RebuildRequest['profiles'];
  readonly points?: RebuildRequest['points'];
  readonly builtShapes: KernelShapeSummary[];
  readonly featureFaces: Map<NodeId, readonly KernelTaggedFace[]>;
  readonly lineage: Map<NodeId, Set<NodeId>>;
  readonly prevHash: string;
}): { readonly cacheKey: string; readonly report: FeatureRebuildReport } {
  const { state, feature, profiles, points, builtShapes, featureFaces, lineage, prevHash } = args;
  if (feature.kind === 'boolean') {
    const outcome = applyFakeBoolean(
      feature,
      builtShapes,
      state.booleanCache,
      prevHash,
      state.volumeCheck,
    );
    return { cacheKey: outcome.nextHash, report: outcome.report };
  }
  if (feature.kind === 'split') {
    return replayFakeSplit(
      feature,
      builtShapes,
      state.rebuildCache,
      prevHash,
      featureFaces,
      profiles,
    );
  }
  if (feature.kind === 'move') {
    return rebuildFakeMoveFeature({
      feature,
      builtShapes,
      rebuildCache: state.rebuildCache,
      featureFaces,
      lineage,
      prevHash,
    });
  }
  if (feature.kind === 'hole') {
    return rebuildFakeHoleFeature({
      feature,
      builtShapes,
      rebuildCache: state.rebuildCache,
      featureFaces,
      lineage,
      volumeCheck: state.volumeCheck,
      prevHash,
    });
  }
  if (feature.kind === 'bridge') {
    return replayFakeBridge({
      feature,
      profiles,
      points,
      builtShapes,
      lineage,
      rebuildCache: state.rebuildCache,
      prevHash,
    });
  }
  if (feature.kind !== 'extrude' && feature.kind !== 'cut' && feature.kind !== 'revolve') {
    const mod = replayNonGeomFakeFeature(args);
    if (mod) return mod;
    throw new Error(`Unsupported feature kind: ${feature.kind}`);
  }
  return rebuildFakeGeometryFeature({
    state,
    feature,
    profiles,
    builtShapes,
    featureFaces,
    lineage,
    prevHash,
  });
}
