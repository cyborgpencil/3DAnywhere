import { useState, useSyncExternalStore } from 'react';
import { getComponentNode } from '@3da/core';
import type { ModelSelectionRef } from '@3da/render';
import type { SelectionFilterState } from '@3da/ui';
import type { AppRuntime } from '../runtime';
import { toggleFilter } from './selectionFilters';

/** Subscribes to kernel, document, camera, and selection-filter state for the model workspace. */
export function useModelSubscriptions(runtime: AppRuntime) {
  const model = runtime.model;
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
  const lastResult = useSyncExternalStore(model.rebuild.subscribe, model.rebuild.getLastResult);
  const previewResult = useSyncExternalStore(
    model.rebuild.subscribe,
    model.rebuild.getPreviewResult,
  );
  const lastInputDevice = useSyncExternalStore(
    runtime.subscribeInputDevice,
    runtime.getLastInputDevice,
  );
  const doc = useSyncExternalStore(runtime.store.subscribe, runtime.store.getDocument);
  const camera = useSyncExternalStore(runtime.store.subscribeCamera, runtime.store.getCamera);
  const viewport = useSyncExternalStore(runtime.subscribeCanvasSize, runtime.getCanvasSize);
  const [appMode, setAppMode] = useState<'sketch' | '3d-view' | 'model'>('sketch');
  const [selectedSolids, setSelectedSolids] = useState<ModelSelectionRef[]>([]);
  const [hoveredSolids, setHoveredSolids] = useState<ModelSelectionRef[]>([]);
  const [filters, setFilters] = useState<SelectionFilterState>({
    body: true,
    face: false,
    edge: false,
  });
  const [multi, setMulti] = useState(false);
  const component = getComponentNode(doc, doc.activeComponentId);
  return {
    model,
    kernelStatus,
    kernelError,
    meshes,
    preview,
    lastResult,
    previewResult,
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
    filters,
    setFilters,
    multi,
    setMulti,
    component,
    features: component?.features ?? [],
    onToggleFilter: (key: keyof SelectionFilterState) => {
      setFilters((current) => toggleFilter(current, key));
    },
    onToggleMulti: () => {
      setMulti((current) => !current);
    },
  };
}
