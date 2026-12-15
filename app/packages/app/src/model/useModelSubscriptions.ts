import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { getComponentNode } from '@3da/core';
import type { ModelSelectionRef } from '@3da/render';
import type { SelectionBarMode } from '@3da/ui';
import { useLegacyOrImperativeCamera } from '../camera/useCameraSelectors';
import type { AppRuntime } from '../runtime';
import { isSelectionRefShown } from './partSketchInput';
import { filtersForMode } from './selectionFilters';

function useModelRebuildState(model: AppRuntime['model']) {
  const kernelStatus = useSyncExternalStore(
    model.kernelHandle.subscribe,
    model.kernelHandle.getStatus,
  );
  const kernelError = useSyncExternalStore(
    model.kernelHandle.subscribe,
    model.kernelHandle.getErrorMessage,
  );
  const meshes = useSyncExternalStore(model.rebuild.subscribe, model.rebuild.getMeshes);
  const preview = useSyncExternalStore(model.rebuild.subscribe, model.rebuild.getPreviewMeshes);
  const toolPreview = useSyncExternalStore(
    model.rebuild.subscribe,
    model.rebuild.getToolPreviewMeshes,
  );
  const externalToolPreview = useSyncExternalStore(
    model.externalToolPreview.subscribe,
    model.externalToolPreview.get,
  );
  const lastResult = useSyncExternalStore(model.rebuild.subscribe, model.rebuild.getLastResult);
  const previewResult = useSyncExternalStore(
    model.rebuild.subscribe,
    model.rebuild.getPreviewResult,
  );
  const toolPreviewResult = useSyncExternalStore(
    model.rebuild.subscribe,
    model.rebuild.getToolPreviewResult,
  );
  const previewError = useSyncExternalStore(model.rebuild.subscribe, model.rebuild.getPreviewError);
  return {
    kernelStatus,
    kernelError,
    meshes,
    preview,
    toolPreview,
    externalToolPreview,
    lastResult,
    previewResult,
    toolPreviewResult,
    previewError,
  };
}

function sameSelectionRefs(
  a: readonly ModelSelectionRef[],
  b: readonly ModelSelectionRef[],
): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const x = a[i];
    const y = b[i];
    if (
      !x ||
      !y ||
      x.kind !== y.kind ||
      x.handleId !== y.handleId ||
      x.sketchId !== y.sketchId ||
      x.faceId !== y.faceId ||
      x.edgeId !== y.edgeId ||
      x.vertexId !== y.vertexId
    ) {
      return false;
    }
  }
  return true;
}

/** Subscribes to kernel, document, camera, and selection-filter state for the model workspace. */
export function useModelSubscriptions(runtime: AppRuntime) {
  const model = runtime.model;
  const rebuildState = useModelRebuildState(model);
  const lastInputDevice = useSyncExternalStore(
    runtime.subscribeInputDevice,
    runtime.getLastInputDevice,
  );
  const doc = useSyncExternalStore(runtime.store.subscribe, runtime.store.getDocument);
  const camera = useLegacyOrImperativeCamera(runtime);
  const viewport = useSyncExternalStore(runtime.subscribeCanvasSize, runtime.getCanvasSize);
  const [appMode, setAppMode] = useState<'sketch' | '3d-view' | 'model'>('sketch');
  const [selectedSolids, setSelectedSolids] = useState<ModelSelectionRef[]>([]);
  const [hoveredSolids, setHoveredSolidsRaw] = useState<ModelSelectionRef[]>([]);
  const setHoveredSolids = useCallback((next: ModelSelectionRef[]) => {
    setHoveredSolidsRaw((cur) => (sameSelectionRefs(cur, next) ? cur : next));
  }, []);
  const [viewportClearSeq, setViewportClearSeq] = useState(0);
  const [selectMode, setSelectMode] = useState<SelectionBarMode>('body');
  const [xray, setXray] = useState(false);
  // Last sub-element mode, for Tab (Face until another is used: a guess).
  const [lastSubMode, setLastSubMode] = useState<SelectionBarMode>('face');
  const filters = useMemo(() => filtersForMode(selectMode, xray), [selectMode, xray]);
  const [multi, setMulti] = useState(false);
  useEffect(() => {
    if (selectedSolids.some((ref) => !isSelectionRefShown(doc, ref, rebuildState.meshes))) {
      setSelectedSolids((cur) =>
        cur.filter((ref) => isSelectionRefShown(doc, ref, rebuildState.meshes)),
      );
    }
    if (hoveredSolids.some((ref) => !isSelectionRefShown(doc, ref, rebuildState.meshes))) {
      setHoveredSolids(
        hoveredSolids.filter((ref) => isSelectionRefShown(doc, ref, rebuildState.meshes)),
      );
    }
  }, [doc, rebuildState.meshes, selectedSolids, hoveredSolids, setHoveredSolids]);
  const component = getComponentNode(doc, doc.activeComponentId);
  const onSelectMode = (mode: SelectionBarMode): void => {
    if (mode === selectMode) return;
    if (mode !== 'body') setLastSubMode(mode);
    setSelectMode(mode);
    setSelectedSolids([]);
    setHoveredSolids([]);
  };
  return {
    model,
    ...rebuildState,
    lastInputDevice,
    doc,
    camera,
    viewport,
    appMode,
    setAppMode,
    selectedSolids,
    setSelectedSolids,
    hoveredSolids,
    setHoveredSolids,
    viewportClearSeq,
    notifyViewportClear: () => {
      setViewportClearSeq((seq) => seq + 1);
    },
    filters,
    selectMode,
    xray,
    multi,
    setMulti,
    component,
    features: component?.features ?? [],
    /** Switches the selection-bar mode; a new mode starts with nothing picked. */
    onSelectMode,
    /** Tab: Body ↔ the last sub-element mode. */
    onToggleBodyMode: () => {
      onSelectMode(selectMode === 'body' ? lastSubMode : 'body');
    },
    onToggleXray: () => {
      setXray((current) => !current);
    },
    onToggleMulti: () => {
      setMulti((current) => !current);
    },
  };
}
