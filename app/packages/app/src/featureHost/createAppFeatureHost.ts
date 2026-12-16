import type {
  FeatureHostContext,
  FeatureToastTone,
  ModelSelectionRef,
  SelectionFilterKind,
  TessellationQualityKind,
  ToolPreviewSpec,
} from '@3da/core';
import { defaultIsoCamera } from '../../../features/view-cube/src/index';
import type { AppRuntime } from '../runtime';

export type AppFeatureHostOptions = {
  readonly runtime: AppRuntime;
  readonly getSelectedSolids?: (() => readonly ModelSelectionRef[]) | undefined;
  readonly setSelectedSolids?:
    ((updater: (current: ModelSelectionRef[]) => ModelSelectionRef[]) => void) | undefined;
  readonly getSelectMode?: (() => SelectionFilterKind) | undefined;
  readonly setSelectMode?: ((mode: SelectionFilterKind) => void) | undefined;
  readonly setAppMode?: ((mode: 'sketch' | 'model') => void) | undefined;
  readonly showToast?: ((text: string, tone?: FeatureToastTone) => void) | undefined;
  readonly clearToast?: (() => void) | undefined;
};

const EMPTY_SELECTION: readonly ModelSelectionRef[] = [];

function createViewportPort(
  runtime: AppRuntime,
  optionsRef: { readonly current: AppFeatureHostOptions },
): FeatureHostContext['viewport'] {
  return {
    getCamera: () => runtime.store.getCamera(),
    setCamera: (camera) => {
      runtime.store.setCamera(camera);
    },
    setIsoCamera: () => {
      runtime.store.setCamera(defaultIsoCamera(runtime.store.getCamera()));
    },
    getCanvasSize: () => runtime.getCanvasSize(),
    setAppMode: (mode) => {
      optionsRef.current.setAppMode?.(mode);
    },
    setExternalToolPreview: (spec: ToolPreviewSpec | null) => {
      runtime.model.externalToolPreview.set(
        spec
          ? {
              editingFeatureId: null,
              editingInstanceId: spec.editingInstanceId ?? null,
              tone: spec.tone,
              meshes: spec.meshes.map((mesh) => ({ mesh })),
              ...(spec.cutMeshes && spec.cutMeshes.length > 0
                ? { cutMeshes: spec.cutMeshes.map((mesh) => ({ mesh })) }
                : {}),
              offsetMm: spec.offsetMm,
              rotationDeg: spec.rotationDeg,
              scale: spec.scale,
              pivotMm: spec.pivotMm,
            }
          : null,
      );
    },
    clearExternalToolPreview: () => {
      runtime.model.externalToolPreview.set(null);
    },
  };
}

function createPickingPort(
  runtime: AppRuntime,
  optionsRef: { readonly current: AppFeatureHostOptions },
): FeatureHostContext['picking'] {
  return {
    getSelectedSolids: () => optionsRef.current.getSelectedSolids?.() ?? EMPTY_SELECTION,
    setSelectedSolids: (updater) => {
      optionsRef.current.setSelectedSolids?.(updater);
    },
    getSelectMode: () => optionsRef.current.getSelectMode?.() ?? 'auto',
    setSelectMode: (mode) => {
      optionsRef.current.setSelectMode?.(mode);
    },
    getPickState: () => runtime.pickState.getSnapshot(),
    subscribePickState: (listener) => runtime.pickState.subscribe(listener),
    clearPickedGhosts: () => {
      runtime.pickState.clearPicked();
    },
    setTapInterceptor: (handler) => {
      runtime.setTapInterceptor(handler);
    },
    setToolEventInterceptor: (handler) => {
      runtime.setToolEventInterceptor(handler);
    },
    setHoverObserver: (handler) => {
      runtime.setHoverObserver(handler);
    },
  };
}

function createKernelJobsPort(runtime: AppRuntime): FeatureHostContext['kernel'] {
  const { kernelHandle, rebuild } = runtime.model;
  return {
    startKernel: () => {
      void kernelHandle.init();
    },
    getStatus: () => kernelHandle.getStatus(),
    getError: () => kernelHandle.getErrorMessage(),
    rebuild: (quality?: TessellationQualityKind) => rebuild.rebuild(quality),
    preview: (features, quality) => rebuild.preview(features, quality),
    toolPreview: (features, quality) => rebuild.toolPreview(features, quality),
    clearPreview: () => {
      rebuild.clearPreview();
    },
    setEditContext: (rollback, previewRollback) => {
      rebuild.setEditContext(rollback, previewRollback);
    },
    getEditContext: () => rebuild.getEditContext(),
    getMeshes: () => rebuild.getMeshes(),
    getPreviewMeshes: () => rebuild.getPreviewMeshes(),
    getLastResult: () => rebuild.getLastResult(),
    getPreviewResult: () => rebuild.getPreviewResult(),
    getPreviewError: () => rebuild.getPreviewError(),
    subscribe: (listener) => rebuild.subscribe(listener),
  };
}

/** Live `FeatureHostContext` reading volatile callbacks through `optionsRef` on each call. */
export function createLiveAppFeatureHost(
  runtime: AppRuntime,
  optionsRef: { readonly current: AppFeatureHostOptions },
): FeatureHostContext {
  return {
    document: {
      store: runtime.store,
      getDocument: () => runtime.store.getDocument(),
      nextId: runtime.nextId,
      toolManager: runtime.toolManager,
    },
    viewport: createViewportPort(runtime, optionsRef),
    picking: createPickingPort(runtime, optionsRef),
    kernel: createKernelJobsPort(runtime),
    modeHost: {
      registerSlot: (slot) => runtime.modeHost.registerSlot(slot),
      cancelActive: (exceptModeId) => {
        runtime.modeHost.cancelActive(exceptModeId);
      },
      getModeState: (modeId) => runtime.modeHost.getModeState(modeId),
      setModeState: (modeId, state) => {
        runtime.modeHost.setModeState(modeId, state);
      },
    },
    toast: {
      show: (text, tone) => {
        optionsRef.current.showToast?.(text, tone);
      },
      clear: () => {
        optionsRef.current.clearToast?.();
      },
    },
  };
}

/** Throws a consistent error when a lazy feature session reads an unloaded module chunk. */
export function requireLoadedFeature<T>(mod: T | null | undefined, label: string): T {
  if (!mod) throw new Error(`${label} feature chunk is not loaded.`);
  return mod;
}

/**
 * Adapts `AppRuntime` and reactive workspace callbacks into a stable `FeatureHostContext`
 * consumed by feature-owned session hooks.
 */
export function createAppFeatureHost(options: AppFeatureHostOptions): FeatureHostContext {
  return createLiveAppFeatureHost(options.runtime, { current: options });
}
