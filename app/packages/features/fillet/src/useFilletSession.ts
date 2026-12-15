import { useCallback, useMemo, useRef, useState } from 'react';
import {
  setActiveSketchCommand,
  type EdgePickHit,
  type EdgeRef,
  type Feature,
  type FeatureHostContext,
  type FilletFeature,
  type FilletMode,
  type HostBodyMeshView,
  type ModelSelectionRef,
  type NodeId,
  type ToolPreviewTone,
} from '@3da/core';
import type { ModelSelectMode, SelectionBarMode } from '@3da/ui';
import { countTangentChainAdded, toggleEdgeRef } from './edgeRefs';
import type * as FilletFeatureIndex from './index';
import {
  DEFAULT_CHAMFER_ANGLE_DEG,
  DEFAULT_CHAMFER_DISTANCE_MM,
  DEFAULT_FILLET_RADIUS_MM,
} from './manifest';
import type { FilletDraft } from './types';
import {
  buildFilletPreviewFeatureList,
  buildTangentChainMap,
  edgeRefsToSelectionRefs,
  filletDraftMatchesFeature,
  filletToolPreviewTone,
} from './filletSessionHelpers';

export type FilletFeatureApi = Pick<typeof FilletFeatureIndex, 'applyFilletDraft'>;

export type FilletFeatureBridge = {
  readonly load: () => Promise<FilletFeatureApi>;
  readonly getLoaded: () => FilletFeatureApi | null;
};

export type FilletFeatureSessionDeps = {
  readonly host: FeatureHostContext;
  readonly features: readonly Feature[];
  readonly meshes: readonly HostBodyMeshView[];
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly selectMode: SelectionBarMode;
  readonly kernelStatus: 'idle' | 'loading' | 'ready' | 'error';
  readonly previewError: string | null;
  readonly setSelectedFeatureId: (id: NodeId | null) => void;
  readonly featureBridge: FilletFeatureBridge;
};

export type FilletSession = {
  readonly draft: FilletDraft | null;
  readonly editingFeatureId: NodeId | null;
  readonly toolPreviewTone: ToolPreviewTone | null;
  readonly unpickableReason: string | null;
  readonly tangentAddedCount: number;
  readonly canApply: boolean;
  readonly disabledReason: string;
  readonly openFillet: (mode: FilletMode, feature?: FilletFeature) => void;
  readonly updateDraft: (patch: Partial<FilletDraft>) => void;
  readonly onPickEdge: (result: EdgePickHit | null, mode: ModelSelectMode) => void;
  readonly onHoverEdge: (result: EdgePickHit | null) => EdgePickHit | null;
  readonly applyDraft: () => void;
  readonly cancelDraft: () => void;
};

function makeInitialDraft(mode: FilletMode, initialEdges: readonly EdgeRef[]): FilletDraft {
  return {
    mode,
    edges: [...initialEdges],
    radiusMm: DEFAULT_FILLET_RADIUS_MM,
    chamferType: 'equal',
    distanceMm: DEFAULT_CHAMFER_DISTANCE_MM,
    distance2Mm: DEFAULT_CHAMFER_DISTANCE_MM,
    angleDeg: DEFAULT_CHAMFER_ANGLE_DEG,
    tangentChain: true,
  };
}

function seedFromSelection(
  selected: readonly ModelSelectionRef[],
  meshes: readonly HostBodyMeshView[],
): EdgeRef[] {
  const refs: EdgeRef[] = [];
  for (const item of selected) {
    if (item.kind !== 'edge' || item.edgeId === undefined) continue;
    const mesh = meshes.find((m) => m.handleId === item.handleId);
    const group = mesh?.mesh.edgeGroups?.find((g) => g.edgeId === item.edgeId);
    if (group?.ref) refs.push(group.ref);
  }
  return refs;
}

function isValidDraftValues(draft: FilletDraft | null): boolean {
  if (!draft || draft.edges.length === 0) return false;
  if (draft.mode === 'fillet') return Number.isFinite(draft.radiusMm) && draft.radiusMm > 0;
  if (!Number.isFinite(draft.distanceMm) || draft.distanceMm <= 0) return false;
  if (draft.chamferType === 'two-distances') {
    return Number.isFinite(draft.distance2Mm) && draft.distance2Mm > 0;
  }
  if (draft.chamferType === 'distance-angle') {
    return Number.isFinite(draft.angleDeg) && draft.angleDeg > 0 && draft.angleDeg < 90;
  }
  return true;
}

function buildOpenedFilletDraft(
  mode: FilletMode,
  feature: FilletFeature | undefined,
  selectedSolids: readonly ModelSelectionRef[],
  meshes: readonly HostBodyMeshView[],
): FilletDraft {
  if (feature) {
    return {
      mode: feature.mode,
      edges: [...feature.edges],
      radiusMm: feature.radiusMm,
      chamferType: feature.chamferType ?? 'equal',
      distanceMm: feature.distanceMm ?? feature.radiusMm,
      distance2Mm: feature.distance2Mm ?? feature.distanceMm ?? feature.radiusMm,
      angleDeg: feature.angleDeg ?? DEFAULT_CHAMFER_ANGLE_DEG,
      tangentChain: feature.tangentChain,
    };
  }
  return makeInitialDraft(mode, seedFromSelection(selectedSolids, meshes));
}

function commitFilletModuleDraft(
  mod: FilletFeatureApi,
  deps: FilletFeatureSessionDeps,
  current: FilletDraft,
  editingFeatureId: NodeId | null,
  closeSession: () => void,
): void {
  const label = current.mode === 'chamfer' ? 'Chamfer' : 'Fillet';
  if (editingFeatureId !== null) {
    const stored = deps.features.find((f) => f.id === editingFeatureId);
    if (filletDraftMatchesFeature(current, stored)) {
      deps.setSelectedFeatureId(editingFeatureId);
      deps.host.picking.setSelectedSolids(() => []);
      closeSession();
      deps.host.toast.show(`${stored?.name ?? label} applied`);
      return;
    }
  }
  const applied = mod.applyFilletDraft(
    deps.host.document.store,
    current,
    deps.host.document.nextId,
    editingFeatureId,
  );
  if (!applied) {
    deps.host.toast.show(`${label} could not be applied`, 'warn');
    return;
  }
  deps.setSelectedFeatureId(applied.featureId);
  deps.host.picking.setSelectedSolids(() => []);
  closeSession();
  deps.host.toast.show(`${applied.name} applied`);
}

function resolveFilletDisabledReason(draft: FilletDraft | null, valid: boolean): string {
  if ((draft?.edges.length ?? 0) === 0) return 'OK: pick at least one edge';
  if (!valid) return 'OK: enter a valid size';
  return 'OK: waiting for engine';
}

function useFilletPreviewAndClose(
  deps: FilletFeatureSessionDeps,
  draftRef: { current: FilletDraft | null },
  setDraft: (d: FilletDraft | null) => void,
  setEditingFeatureId: (id: NodeId | null) => void,
  setUnpickableReason: (reason: string | null) => void,
  savedSelectModeRef: { current: SelectionBarMode | null },
) {
  const runPreview = useCallback(
    (next: FilletDraft, editId: NodeId | null) => {
      if (!isValidDraftValues(next)) {
        deps.host.kernel.clearPreview();
        return;
      }
      const list = buildFilletPreviewFeatureList(deps.features, editId, next);
      void deps.host.kernel.preview(list, 'preview').catch(() => undefined);
      void deps.host.kernel.toolPreview(list, 'preview').catch(() => undefined);
    },
    [deps.features, deps.host.kernel],
  );

  const setDraftAndPreview = useCallback(
    (next: FilletDraft, editId: NodeId | null, syncSelection: boolean) => {
      draftRef.current = next;
      setDraft(next);
      if (syncSelection) {
        deps.host.picking.setSelectedSolids(() => edgeRefsToSelectionRefs(next.edges, deps.meshes));
      }
      runPreview(next, editId);
    },
    [deps.host.picking, deps.meshes, draftRef, runPreview, setDraft],
  );

  const closeSession = useCallback(() => {
    if (draftRef.current === null) return;
    deps.host.kernel.clearPreview();
    draftRef.current = null;
    setDraft(null);
    setEditingFeatureId(null);
    setUnpickableReason(null);
    if (savedSelectModeRef.current !== null) {
      const prev = savedSelectModeRef.current;
      savedSelectModeRef.current = null;
      deps.host.picking.setSelectMode(prev);
    }
  }, [deps.host, draftRef, savedSelectModeRef, setDraft, setEditingFeatureId, setUnpickableReason]);

  return { setDraftAndPreview, closeSession };
}

function useFilletEdgeActions(
  draftRef: { current: FilletDraft | null },
  editingFeatureId: NodeId | null,
  setUnpickableReason: (reason: string | null) => void,
  setDraftAndPreview: (next: FilletDraft, editId: NodeId | null, syncSelection: boolean) => void,
) {
  const updateDraft = useCallback(
    (patch: Partial<FilletDraft>) => {
      const current = draftRef.current;
      if (!current) return;
      setDraftAndPreview({ ...current, ...patch }, editingFeatureId, false);
    },
    [draftRef, editingFeatureId, setDraftAndPreview],
  );

  const onPickEdge = useCallback(
    (result: EdgePickHit | null, mode: ModelSelectMode) => {
      const current = draftRef.current;
      if (!current) return;
      if (result === null) {
        setUnpickableReason(null);
        return;
      }
      if (result.kind === 'unpickable') {
        setUnpickableReason(result.reason);
        return;
      }
      setUnpickableReason(null);
      const nextEdges = toggleEdgeRef(current.edges, result.ref, mode === 'add' ? 'add' : 'toggle');
      setDraftAndPreview({ ...current, edges: nextEdges }, editingFeatureId, true);
    },
    [draftRef, editingFeatureId, setDraftAndPreview, setUnpickableReason],
  );

  const onHoverEdge = useCallback(
    (result: EdgePickHit | null): EdgePickHit | null => {
      setUnpickableReason(result?.kind === 'unpickable' ? result.reason : null);
      return result;
    },
    [setUnpickableReason],
  );

  return { updateDraft, onPickEdge, onHoverEdge };
}

function applyCurrentDraftOrLoad(
  deps: FilletFeatureSessionDeps,
  current: FilletDraft | null,
  editingFeatureId: NodeId | null,
  closeSession: () => void,
): void {
  if (!current || !isValidDraftValues(current)) return;
  const label = current.mode === 'chamfer' ? 'Chamfer' : 'Fillet';
  const loaded = deps.featureBridge.getLoaded();
  if (loaded) {
    commitFilletModuleDraft(loaded, deps, current, editingFeatureId, closeSession);
    return;
  }
  void deps.featureBridge.load().then(
    (mod) => {
      commitFilletModuleDraft(mod, deps, current, editingFeatureId, closeSession);
    },
    () => {
      deps.host.toast.show(`${label} could not be loaded`, 'warn');
    },
  );
}

/** Feature-owned Fillet / Chamfer session consuming `FeatureHostContext`. */
export function useFilletFeatureSession(deps: FilletFeatureSessionDeps): FilletSession {
  const [draft, setDraft] = useState<FilletDraft | null>(null);
  const draftRef = useRef<FilletDraft | null>(null);
  const [editingFeatureId, setEditingFeatureId] = useState<NodeId | null>(null);
  const [unpickableReason, setUnpickableReason] = useState<string | null>(null);
  const savedSelectModeRef = useRef<SelectionBarMode | null>(null);

  const chainMap = useMemo(() => buildTangentChainMap(deps.meshes), [deps.meshes]);
  const tangentAddedCount = useMemo(
    () => (draft ? countTangentChainAdded(draft.edges, chainMap, draft.tangentChain) : 0),
    [draft, chainMap],
  );
  const { setDraftAndPreview, closeSession } = useFilletPreviewAndClose(
    deps,
    draftRef,
    setDraft,
    setEditingFeatureId,
    setUnpickableReason,
    savedSelectModeRef,
  );
  const { updateDraft, onPickEdge, onHoverEdge } = useFilletEdgeActions(
    draftRef,
    editingFeatureId,
    setUnpickableReason,
    setDraftAndPreview,
  );

  const openFillet = useCallback(
    (mode: FilletMode, feature?: FilletFeature) => {
      if (deps.meshes.length === 0 && !feature) {
        deps.host.toast.show(
          `Create a solid before ${mode === 'chamfer' ? 'Chamfer' : 'Fillet'}`,
          'warn',
        );
        return;
      }
      void deps.featureBridge.load().catch(() => undefined);
      deps.host.kernel.startKernel();
      deps.host.document.toolManager.deactivate({ force: 'discard' });
      if (deps.host.document.getDocument().activeSketchId !== null) {
        deps.host.document.store.applyTransient(setActiveSketchCommand(null));
      }
      deps.host.viewport.setIsoCamera();
      deps.host.viewport.setAppMode('model');
      const next = buildOpenedFilletDraft(mode, feature, deps.selectedSolids, deps.meshes);
      if (savedSelectModeRef.current === null) savedSelectModeRef.current = deps.selectMode;
      deps.host.picking.setSelectMode('edge');
      const editId = feature?.id ?? null;
      setEditingFeatureId(editId);
      setUnpickableReason(null);
      setDraftAndPreview(next, editId, true);
    },
    [deps, setDraftAndPreview],
  );

  const applyDraft = useCallback(() => {
    applyCurrentDraftOrLoad(deps, draftRef.current, editingFeatureId, closeSession);
  }, [closeSession, deps, editingFeatureId]);

  const valid = isValidDraftValues(draft);
  const toolPreviewTone = filletToolPreviewTone(draft, valid, deps.previewError);
  return {
    draft,
    editingFeatureId,
    toolPreviewTone,
    unpickableReason,
    tangentAddedCount,
    canApply: valid && deps.kernelStatus === 'ready',
    disabledReason: resolveFilletDisabledReason(draft, valid),
    openFillet,
    updateDraft,
    onPickEdge,
    onHoverEdge,
    applyDraft,
    cancelDraft: closeSession,
  };
}
