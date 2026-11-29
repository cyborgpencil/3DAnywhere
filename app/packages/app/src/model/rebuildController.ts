import {
  getComponentNode,
  getSketchNode,
  type DocumentStore,
  type Feature,
  type NodeId,
  type ProjectDocument,
} from '@3da/core';
import type {
  Kernel,
  KernelMeshData,
  KernelProfile2D,
  RebuildResult,
  TessellationQuality,
} from '@3da/kernel';
import { getSketchKernelProfiles } from './buildKernelProfiles';

export type BodyMeshView = {
  readonly handleId: string;
  readonly featureId: NodeId | null;
  readonly mesh: KernelMeshData;
};

export type RebuildController = {
  readonly rebuild: (quality?: TessellationQuality) => Promise<RebuildResult>;
  readonly preview: (
    features: readonly Feature[],
    quality?: TessellationQuality,
  ) => Promise<readonly BodyMeshView[]>;
  readonly getMeshes: () => readonly BodyMeshView[];
  readonly getPreviewMeshes: () => readonly BodyMeshView[] | null;
  readonly clearPreview: () => void;
  readonly getLastResult: () => RebuildResult | null;
  readonly getErrorMessage: () => string | null;
  readonly subscribe: (listener: () => void) => () => void;
  readonly dispose: () => void;
};

function collectProfiles(
  doc: ProjectDocument,
  features: readonly Feature[],
): Record<string, KernelProfile2D> {
  const profiles: Record<string, KernelProfile2D> = {};
  for (const feature of features) {
    const sketch = getSketchNode(doc, feature.sketchId);
    if (!sketch) continue;
    Object.assign(profiles, getSketchKernelProfiles(doc, sketch.id));
  }
  return profiles;
}

function activeFeatures(doc: ProjectDocument): readonly Feature[] {
  const component = getComponentNode(doc, doc.activeComponentId);
  return component?.features ?? [];
}

async function tessellateShapes(
  kernel: Kernel,
  shapes: readonly { handleId: string; featureId: NodeId | null }[],
  quality: TessellationQuality,
  isStale: () => boolean,
): Promise<BodyMeshView[] | null> {
  const nextMeshes: BodyMeshView[] = [];
  for (const shape of shapes) {
    const tess = await kernel.tessellate(
      { handleId: shape.handleId, quality },
      { lane: 'preview' },
    );
    if (isStale()) {
      return null;
    }
    nextMeshes.push({ handleId: shape.handleId, featureId: shape.featureId, mesh: tess.mesh });
  }
  return nextMeshes;
}

type RebuildState = {
  listeners: Set<() => void>;
  meshes: BodyMeshView[];
  previewMeshes: BodyMeshView[] | null;
  lastResult: RebuildResult | null;
  errorMessage: string | null;
  disposed: boolean;
  generation: number;
  previewGeneration: number;
};

function notifyRebuild(state: RebuildState): void {
  for (const listener of [...state.listeners]) listener();
}

async function committedRebuild(
  state: RebuildState,
  store: DocumentStore,
  kernel: Kernel,
  quality: TessellationQuality,
): Promise<RebuildResult> {
  const mine = (state.generation += 1);
  const doc = store.getDocument();
  const component = getComponentNode(doc, doc.activeComponentId);
  const features = activeFeatures(doc);
  const result = await kernel.rebuild(
    { features, profiles: collectProfiles(doc, features), rollback: component?.rollback },
    { lane: 'commit' },
  );
  if (state.disposed || mine !== state.generation) return result;
  state.lastResult = result;
  state.errorMessage = result.error?.message ?? null;
  if (result.shapes.length > 0) {
    try {
      const nextMeshes = await tessellateShapes(
        kernel,
        result.shapes,
        quality,
        () => state.disposed || mine !== state.generation,
      );
      if (nextMeshes === null) return result;
      state.meshes = nextMeshes;
    } catch (error) {
      state.errorMessage = error instanceof Error ? error.message : 'Tessellation failed.';
    }
  } else {
    state.meshes = [];
  }
  notifyRebuild(state);
  return result;
}

async function previewRebuild(
  state: RebuildState,
  store: DocumentStore,
  kernel: Kernel,
  features: readonly Feature[],
  quality: TessellationQuality,
): Promise<readonly BodyMeshView[]> {
  const mine = (state.previewGeneration += 1);
  const doc = store.getDocument();
  const component = getComponentNode(doc, doc.activeComponentId);
  const result = await kernel.rebuild(
    { features, profiles: collectProfiles(doc, features), rollback: component?.rollback },
    { lane: 'preview' },
  );
  if (state.disposed || mine !== state.previewGeneration) {
    return state.previewMeshes ?? [];
  }
  if (result.status === 'ok') {
    const nextMeshes = await tessellateShapes(
      kernel,
      result.shapes,
      quality,
      () => state.disposed || mine !== state.previewGeneration,
    );
    if (nextMeshes === null) {
      return state.previewMeshes === null ? [] : state.previewMeshes;
    }
    state.previewMeshes = nextMeshes;
  } else {
    state.errorMessage = result.error?.message ?? state.errorMessage;
  }
  notifyRebuild(state);
  return state.previewMeshes === null ? [] : state.previewMeshes;
}

/** Runs kernel rebuild + tessellation for the active component and keeps last-good meshes. */
export function createRebuildController(store: DocumentStore, kernel: Kernel): RebuildController {
  const state: RebuildState = {
    listeners: new Set(),
    meshes: [],
    previewMeshes: null,
    lastResult: null,
    errorMessage: null,
    disposed: false,
    generation: 0,
    previewGeneration: 0,
  };
  return {
    rebuild: (quality = 'standard') => committedRebuild(state, store, kernel, quality),
    preview: (features, quality = 'preview') =>
      previewRebuild(state, store, kernel, features, quality),
    getMeshes: () => state.meshes,
    getPreviewMeshes: () => state.previewMeshes,
    clearPreview: () => {
      state.previewMeshes = null;
      notifyRebuild(state);
    },
    getLastResult: () => state.lastResult,
    getErrorMessage: () => state.errorMessage,
    subscribe: (listener) => {
      state.listeners.add(listener);
      return () => {
        state.listeners.delete(listener);
      };
    },
    dispose: () => {
      state.disposed = true;
      state.listeners.clear();
    },
  };
}
