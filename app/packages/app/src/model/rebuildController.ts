import {
  buildDagParentMap,
  buildFeatureDag,
  getComponentNode,
  isFeatureEnabled,
  type DocumentStore,
  type Feature,
  type NodeId,
  type ProjectDocument,
  type RollbackTarget,
} from '@3da/core';
import type { Kernel, KernelMeshData, RebuildResult, TessellationQuality } from '@3da/kernel';
import { rollbackTargetKey } from './editContextRollback';
import { getLoadedModelEngine, loadModelEngine } from './modelEngineLoader';

export type BodyMeshView = {
  readonly handleId: string;
  readonly featureId: NodeId | null;
  readonly mesh: KernelMeshData;
};

export type RebuildController = {
  readonly rebuild: (quality?: TessellationQuality) => Promise<RebuildResult>;
  readonly replayAfterRestart: () => Promise<RebuildResult | null>;
  readonly preview: (
    features: readonly Feature[],
    quality?: TessellationQuality,
  ) => Promise<readonly BodyMeshView[]>;
  readonly toolPreview: (
    features: readonly Feature[],
    quality?: TessellationQuality,
  ) => Promise<readonly BodyMeshView[]>;
  readonly setEditContext: (
    rollback: RollbackTarget | null,
    previewRollback?: RollbackTarget | null,
  ) => void;
  readonly getEditContext: () => RollbackTarget | null;
  readonly getMeshes: () => readonly BodyMeshView[];
  readonly getPreviewMeshes: () => readonly BodyMeshView[] | null;
  readonly getToolPreviewMeshes: () => readonly BodyMeshView[] | null;
  readonly getToolPreviewResult: () => RebuildResult | null;
  readonly getPreviewResult: () => RebuildResult | null;
  readonly clearPreview: () => void;
  readonly getLastResult: () => RebuildResult | null;
  readonly getLastPreviewResult: () => RebuildResult | null;
  readonly getErrorMessage: () => string | null;
  readonly getPreviewError: () => string | null;
  readonly subscribe: (listener: () => void) => () => void;
  readonly dispose: () => void;
};

function activeFeatures(doc: ProjectDocument): readonly Feature[] {
  const component = getComponentNode(doc, doc.activeComponentId);
  return component?.features ?? [];
}

const MAX_CACHED_MESHES = 128;

function cacheMesh(cache: Map<string, KernelMeshData>, key: string, mesh: KernelMeshData): void {
  if (cache.has(key)) cache.delete(key);
  cache.set(key, mesh);
  while (cache.size > MAX_CACHED_MESHES) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

async function tessellateShapes(
  kernel: Kernel,
  meshCache: Map<string, KernelMeshData>,
  shapes: readonly { handleId: string; featureId: NodeId | null }[],
  quality: TessellationQuality,
  isStale: () => boolean,
  skipHeapRecycle = false,
): Promise<BodyMeshView[] | null> {
  const missing = shapes.filter((shape) => !meshCache.has(`${shape.handleId}:${quality}`));
  if (missing.length > 0) {
    if (kernel.tessellateBatch) {
      const batch = await kernel.tessellateBatch(
        { items: missing.map((shape) => ({ handleId: shape.handleId, quality })) },
        { lane: 'preview', skipHeapRecycle },
      );
      if (isStale()) return null;
      for (let i = 0; i < missing.length; i += 1) {
        const shape = missing[i];
        const mesh = batch.meshes[i];
        if (shape && mesh) cacheMesh(meshCache, `${shape.handleId}:${quality}`, mesh);
      }
    } else {
      for (const shape of missing) {
        const tess = await kernel.tessellate(
          { handleId: shape.handleId, quality },
          { lane: 'preview', skipHeapRecycle },
        );
        if (isStale()) return null;
        cacheMesh(meshCache, `${shape.handleId}:${quality}`, tess.mesh);
      }
    }
  }
  const nextMeshes: BodyMeshView[] = [];
  for (const shape of shapes) {
    const mesh = meshCache.get(`${shape.handleId}:${quality}`);
    if (mesh) nextMeshes.push({ handleId: shape.handleId, featureId: shape.featureId, mesh });
  }
  return nextMeshes;
}

type PreviewSlot = 'preview' | 'toolPreview';

type RebuildState = {
  listeners: Set<() => void>;
  meshCache: Map<string, KernelMeshData>;
  meshes: BodyMeshView[];
  committedMeshes: BodyMeshView[];
  previewMeshes: BodyMeshView[] | null;
  toolPreviewMeshes: BodyMeshView[] | null;
  toolPreviewResult: RebuildResult | null;
  previewResult: RebuildResult | null;
  lastResult: RebuildResult | null;
  errorMessage: string | null;
  previewError: string | null;
  disposed: boolean;
  generation: number;
  committedSeq: number;
  previewGeneration: number;
  toolPreviewGeneration: number;
  editContextGeneration: number;
  editRollback: RollbackTarget | null;
  editPreviewRollback: RollbackTarget | null;
  editBaseCache: Map<string, readonly BodyMeshView[]>;
  previewChain: Promise<void>;
};

function notifyRebuild(state: RebuildState): void {
  for (const listener of [...state.listeners]) listener();
}

function generationFor(state: RebuildState, kind: 'commit' | PreviewSlot): number {
  if (kind === 'commit') return state.generation;
  return kind === 'preview' ? state.previewGeneration : state.toolPreviewGeneration;
}

function isStale(state: RebuildState, mine: number, kind: 'commit' | PreviewSlot): boolean {
  return state.disposed || mine !== generationFor(state, kind);
}

function profilesPlaneSignature(
  input: ReturnType<NonNullable<ReturnType<typeof getLoadedModelEngine>>['prepareKernelInput']>,
): string {
  return JSON.stringify([
    Object.entries(input.profiles)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([id, p]) => [id, p.planeOriginMm, p.planeNormal, p.planeXAxis]),
    Object.entries(input.points)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([k, p]) => [k, p.pointMm, p.normal, p.ownerBodyId ?? null]),
  ]);
}

async function runConvergedRebuild(args: {
  readonly engine: NonNullable<ReturnType<typeof getLoadedModelEngine>>;
  readonly kernel: Kernel;
  readonly doc: ProjectDocument;
  readonly features: readonly Feature[];
  readonly rollback: Parameters<Kernel['rebuild']>[0]['rollback'];
  readonly initialBuilt: RebuildResult | null;
  readonly lane: 'commit' | 'preview';
  readonly converge?: boolean | undefined;
  readonly skipHeapRecycle?: boolean | undefined;
  readonly isStaleNow: () => boolean;
}): Promise<RebuildResult> {
  const dagFields = isFeatureEnabled('parametricDagTopo')
    ? { useDagTopo: true, dagParents: buildDagParentMap(buildFeatureDag(args.doc)) }
    : {};
  let input = args.engine.prepareKernelInput(args.doc, args.features, args.initialBuilt);
  let prevSig = profilesPlaneSignature(input);
  let result = await args.kernel.rebuild(
    {
      features: input.features,
      profiles: input.profiles,
      planes: input.planes,
      axes: input.axes,
      points: input.points,
      rollback: args.rollback,
      ...dagFields,
    },
    { lane: args.lane, skipHeapRecycle: args.skipHeapRecycle },
  );
  if (args.converge === false) return result;
  for (let pass = 0; pass < 3; pass += 1) {
    if (args.isStaleNow() || result.status !== 'ok') break;
    const nextInput = args.engine.prepareKernelInput(args.doc, args.features, result);
    const nextSig = profilesPlaneSignature(nextInput);
    if (nextSig === prevSig) break;
    input = nextInput;
    prevSig = nextSig;
    result = await args.kernel.rebuild(
      {
        features: input.features,
        profiles: input.profiles,
        planes: input.planes,
        axes: input.axes,
        points: input.points,
        rollback: args.rollback,
        ...dagFields,
      },
      { lane: args.lane, skipHeapRecycle: args.skipHeapRecycle },
    );
  }
  return result;
}

async function committedRebuild(
  state: RebuildState,
  store: DocumentStore,
  kernel: Kernel,
  quality: TessellationQuality,
  skipHeapRecycle = false,
): Promise<RebuildResult> {
  const mine = (state.generation += 1);
  const engine = getLoadedModelEngine() ?? (await loadModelEngine());
  if (isStale(state, mine, 'commit')) {
    return (
      state.lastResult ?? {
        status: 'ok',
        shapes: [],
        featureReports: [],
        rolledBackToLastGood: false,
      }
    );
  }
  const doc = store.getDocument();
  const component = getComponentNode(doc, doc.activeComponentId);
  const features = activeFeatures(doc);
  const result = await runConvergedRebuild({
    engine,
    kernel,
    doc,
    features,
    rollback: component?.rollback,
    initialBuilt: state.lastResult,
    lane: 'commit',
    skipHeapRecycle,
    isStaleNow: () => isStale(state, mine, 'commit'),
  });
  if (isStale(state, mine, 'commit')) return result;
  state.lastResult = result;
  state.committedSeq += 1;
  state.editBaseCache.clear();
  state.errorMessage = result.error?.message ?? null;
  if (result.shapes.length > 0) {
    try {
      const nextMeshes = await tessellateShapes(
        kernel,
        state.meshCache,
        result.shapes,
        quality,
        () => state.disposed || mine !== state.generation,
        skipHeapRecycle,
      );
      if (nextMeshes === null) return result;
      state.committedMeshes = nextMeshes;
      if (state.editRollback === null) state.meshes = nextMeshes;
    } catch (error) {
      state.errorMessage = error instanceof Error ? error.message : 'Tessellation failed.';
    }
  } else {
    state.committedMeshes = [];
    if (state.editRollback === null) state.meshes = [];
  }
  notifyRebuild(state);
  return result;
}

function slotMeshes(state: RebuildState, slot: PreviewSlot): readonly BodyMeshView[] {
  const current = slot === 'preview' ? state.previewMeshes : state.toolPreviewMeshes;
  return current ?? [];
}

function enqueuePreviewWork<T>(state: RebuildState, task: () => Promise<T>): Promise<T> {
  const run = state.previewChain.then(task);
  state.previewChain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function applySlotFailure(state: RebuildState, slot: PreviewSlot, result: RebuildResult): void {
  if (slot === 'preview') {
    state.previewMeshes = null;
    // A failed live preview stays in `previewError`: the "Rebuild failed" banner reads
    // `errorMessage`, which only a committed rebuild (or OK / Apply) may set.
    state.previewError = result.error?.message ?? 'Preview failed.';
  } else {
    state.toolPreviewMeshes = null;
  }
}

function isEditBaseStale(state: RebuildState, mine: number): boolean {
  return state.disposed || mine !== state.editContextGeneration || state.editRollback === null;
}

async function applyTransientEditBase(
  state: RebuildState,
  store: DocumentStore,
  kernel: Kernel,
  rollback: RollbackTarget,
): Promise<void> {
  const mine = (state.editContextGeneration += 1);
  const cacheKey = `${rollbackTargetKey(rollback)}:${String(state.committedSeq)}`;
  const cached = state.editBaseCache.get(cacheKey);
  if (cached) {
    state.meshes = [...cached];
    notifyRebuild(state);
    return;
  }
  if (rollback.mode === 'start') {
    state.editBaseCache.set(cacheKey, []);
    state.meshes = [];
    notifyRebuild(state);
    return;
  }
  const engine = getLoadedModelEngine() ?? (await loadModelEngine());
  if (isEditBaseStale(state, mine)) return;
  const doc = store.getDocument();
  const result = await runConvergedRebuild({
    engine,
    kernel,
    doc,
    features: activeFeatures(doc),
    rollback,
    initialBuilt: state.lastResult,
    lane: 'preview',
    isStaleNow: () => isEditBaseStale(state, mine),
  });
  if (isEditBaseStale(state, mine)) return;
  const nextMeshes =
    result.status === 'ok' && result.shapes.length > 0
      ? await tessellateShapes(kernel, state.meshCache, result.shapes, 'standard', () =>
          isEditBaseStale(state, mine),
        )
      : [];
  if (nextMeshes === null || isEditBaseStale(state, mine)) return;
  state.editBaseCache.set(cacheKey, nextMeshes);
  state.meshes = nextMeshes;
  notifyRebuild(state);
}

async function previewSlotRebuild(
  state: RebuildState,
  store: DocumentStore,
  kernel: Kernel,
  features: readonly Feature[],
  quality: TessellationQuality,
  slot: PreviewSlot,
): Promise<readonly BodyMeshView[]> {
  const mine =
    slot === 'preview' ? (state.previewGeneration += 1) : (state.toolPreviewGeneration += 1);
  return enqueuePreviewWork(state, async () => {
    if (isStale(state, mine, slot)) return slotMeshes(state, slot);
    const engine = getLoadedModelEngine() ?? (await loadModelEngine());
    if (isStale(state, mine, slot)) return slotMeshes(state, slot);
    const doc = store.getDocument();
    const component = getComponentNode(doc, doc.activeComponentId);
    const result = await runConvergedRebuild({
      engine,
      kernel,
      doc,
      features,
      rollback: slot === 'preview' ? (state.editPreviewRollback ?? component?.rollback) : undefined,
      initialBuilt: state.lastResult,
      lane: 'preview',
      converge: slot !== 'toolPreview',
      isStaleNow: () => isStale(state, mine, slot),
    });
    if (isStale(state, mine, slot)) return slotMeshes(state, slot);
    if (slot === 'preview') state.previewResult = result;
    else state.toolPreviewResult = result;
    if (result.status === 'ok') {
      if (slot === 'preview') state.previewError = null;
      const nextMeshes = await tessellateShapes(
        kernel,
        state.meshCache,
        result.shapes,
        quality,
        () => isStale(state, mine, slot),
      );
      if (nextMeshes === null) return slotMeshes(state, slot);
      if (slot === 'preview') state.previewMeshes = nextMeshes;
      else state.toolPreviewMeshes = nextMeshes;
    } else {
      applySlotFailure(state, slot, result);
    }
    notifyRebuild(state);
    return slotMeshes(state, slot);
  });
}

function performReplayAfterRestart(
  state: RebuildState,
  store: DocumentStore,
  kernel: Kernel,
): Promise<RebuildResult | null> {
  if (state.disposed) return Promise.resolve(null);
  state.meshCache.clear();
  state.editBaseCache.clear();
  if (activeFeatures(store.getDocument()).length === 0) {
    notifyRebuild(state);
    return Promise.resolve(null);
  }
  return committedRebuild(state, store, kernel, 'standard', true);
}

function createInitialRebuildState(): RebuildState {
  return {
    listeners: new Set(),
    meshCache: new Map(),
    meshes: [],
    committedMeshes: [],
    previewMeshes: null,
    toolPreviewMeshes: null,
    toolPreviewResult: null,
    previewResult: null,
    lastResult: null,
    errorMessage: null,
    previewError: null,
    disposed: false,
    generation: 0,
    committedSeq: 0,
    previewGeneration: 0,
    toolPreviewGeneration: 0,
    editContextGeneration: 0,
    editRollback: null,
    editPreviewRollback: null,
    editBaseCache: new Map(),
    previewChain: Promise.resolve(),
  };
}

/** Runs kernel rebuild + tessellation for the active component and keeps last-good meshes. */
export function createRebuildController(store: DocumentStore, kernel: Kernel): RebuildController {
  const state = createInitialRebuildState();
  return {
    rebuild: (quality = 'standard') => committedRebuild(state, store, kernel, quality),
    replayAfterRestart: () => performReplayAfterRestart(state, store, kernel),
    preview: (features, quality = 'preview') =>
      previewSlotRebuild(state, store, kernel, features, quality, 'preview'),
    toolPreview: (features, quality = 'preview') =>
      previewSlotRebuild(state, store, kernel, features, quality, 'toolPreview'),
    setEditContext: (rollback, previewRollback = null) => {
      if (
        rollbackTargetKey(state.editRollback) === rollbackTargetKey(rollback) &&
        rollbackTargetKey(state.editPreviewRollback) === rollbackTargetKey(previewRollback)
      ) {
        return;
      }
      state.editRollback = rollback;
      state.editPreviewRollback = previewRollback;
      if (rollback === null) {
        state.editContextGeneration += 1;
        state.meshes = state.committedMeshes;
        notifyRebuild(state);
        return;
      }
      void applyTransientEditBase(state, store, kernel, rollback).catch(() => undefined);
    },
    getEditContext: () => state.editRollback,
    getMeshes: () => state.meshes,
    getPreviewMeshes: () => state.previewMeshes,
    getToolPreviewMeshes: () => state.toolPreviewMeshes,
    getToolPreviewResult: () => state.toolPreviewResult,
    getPreviewResult: () => state.previewResult,
    clearPreview: () => {
      state.previewGeneration += 1;
      state.toolPreviewGeneration += 1;
      state.previewMeshes = null;
      state.toolPreviewMeshes = null;
      state.toolPreviewResult = null;
      state.previewResult = null;
      state.previewError = null;
      notifyRebuild(state);
    },
    getLastResult: () => state.lastResult,
    getLastPreviewResult: () => state.previewResult,
    getErrorMessage: () => state.errorMessage,
    getPreviewError: () => state.previewError,
    subscribe: (listener) => {
      state.listeners.add(listener);
      return () => {
        state.listeners.delete(listener);
      };
    },
    dispose: () => {
      state.disposed = true;
      state.meshCache.clear();
      state.listeners.clear();
    },
  };
}
