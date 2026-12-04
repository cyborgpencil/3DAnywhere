import { useCallback, useMemo, useRef, useState } from 'react';
import {
  setActiveSketchCommand,
  type EdgeRef,
  type Feature,
  type FilletFeature,
  type FilletMode,
  type NodeId,
} from '@3da/core';
import type { ModelSelectionRef } from '@3da/render';
import type { ModelSelectMode, SelectionBarMode } from '@3da/ui';
import {
  DEFAULT_CHAMFER_ANGLE_DEG,
  DEFAULT_CHAMFER_DISTANCE_MM,
  DEFAULT_FILLET_RADIUS_MM,
} from '../../../features/fillet/src/manifest';
import { countTangentChainAdded, toggleEdgeRef } from '../../../features/fillet/src/edgeRefs';
import type { FilletDraft } from '../../../features/fillet/src/types';
import { defaultIsoCamera } from '../../../features/view-cube/src/index';
import {
  buildTangentChainMap,
  edgeRefsToSelectionRefs,
  type EdgePickResult,
} from '../model/pickEdgeAdapter';
import type { BodyMeshView, RebuildController } from '../model/rebuildController';
import type { AppRuntime } from '../runtime';
import { getLoadedFilletFeature, loadFilletFeature } from './filletLoader';

export type FilletSessionDeps = {
  readonly runtime: AppRuntime;
  readonly rebuild: RebuildController;
  readonly features: readonly Feature[];
  readonly meshes: readonly BodyMeshView[];
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly setSelectedSolids: (fn: (current: ModelSelectionRef[]) => ModelSelectionRef[]) => void;
  readonly selectMode: SelectionBarMode;
  readonly onSelectMode: (mode: SelectionBarMode) => void;
  readonly kernelStatus: 'idle' | 'loading' | 'ready' | 'error';
  readonly previewError: string | null;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly setAppMode: (mode: 'model') => void;
  readonly startKernel: () => void;
  readonly setSelectedFeatureId: (id: NodeId | null) => void;
};

export type FilletSession = {
  readonly draft: FilletDraft | null;
  readonly editingFeatureId: NodeId | null;
  readonly unpickableReason: string | null;
  readonly tangentAddedCount: number;
  readonly canApply: boolean;
  readonly disabledReason: string;
  readonly openFillet: (mode: FilletMode, feature?: FilletFeature) => void;
  readonly updateDraft: (patch: Partial<FilletDraft>) => void;
  readonly onPickEdge: (result: EdgePickResult | null, mode: ModelSelectMode) => void;
  readonly onHoverEdge: (result: EdgePickResult | null) => EdgePickResult | null;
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
  meshes: readonly BodyMeshView[],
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

function buildPreviewFeatureList(
  features: readonly Feature[],
  editingFeatureId: NodeId | null,
  draft: FilletDraft,
): Feature[] {
  const previewItem: FilletFeature = {
    id: editingFeatureId ?? 'preview-fillet',
    name: draft.mode === 'chamfer' ? 'Chamfer Preview' : 'Fillet Preview',
    suppressed: false,
    kind: 'fillet',
    mode: draft.mode,
    edges: draft.edges,
    radiusMm: draft.mode === 'fillet' ? draft.radiusMm : draft.distanceMm,
    ...(draft.mode === 'chamfer'
      ? {
          chamferType: draft.chamferType,
          distanceMm: draft.distanceMm,
          ...(draft.chamferType === 'two-distances' ? { distance2Mm: draft.distance2Mm } : {}),
          ...(draft.chamferType === 'distance-angle' ? { angleDeg: draft.angleDeg } : {}),
        }
      : {}),
    tangentChain: draft.tangentChain,
  };
  if (!editingFeatureId) return [...features, previewItem];
  return features.map((f) =>
    f.id === editingFeatureId ? { ...previewItem, id: f.id, name: f.name } : f,
  );
}

/** Manages Fillet / Chamfer tool state, edge picking, live preview, and single-undo commit. */
function buildOpenedFilletDraft(
  mode: FilletMode,
  feature: FilletFeature | undefined,
  selectedSolids: FilletSessionDeps['selectedSolids'],
  meshes: FilletSessionDeps['meshes'],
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
  mod: NonNullable<ReturnType<typeof getLoadedFilletFeature>>,
  deps: FilletSessionDeps,
  current: FilletDraft,
  editingFeatureId: NodeId | null,
  closeSession: () => void,
): void {
  const label = current.mode === 'chamfer' ? 'Chamfer' : 'Fillet';
  const applied = mod.applyFilletDraft(
    deps.runtime.store,
    current,
    deps.runtime.nextId,
    editingFeatureId,
  );
  if (!applied) {
    deps.showToast(`${label} could not be applied`, 'warn');
    return;
  }
  deps.setSelectedFeatureId(applied.featureId);
  deps.setSelectedSolids(() => []);
  closeSession();
  deps.showToast(`${applied.name} applied`);
}

function resolveFilletDisabledReason(draft: FilletDraft | null, valid: boolean): string {
  if ((draft?.edges.length ?? 0) === 0) return 'OK: pick at least one edge';
  if (!valid) return 'OK: enter a valid size';
  return 'OK: waiting for engine';
}

function useFilletPreviewAndClose(
  deps: FilletSessionDeps,
  draftRef: { current: FilletDraft | null },
  setDraft: (d: FilletDraft | null) => void,
  setEditingFeatureId: (id: NodeId | null) => void,
  setUnpickableReason: (reason: string | null) => void,
  savedSelectModeRef: { current: SelectionBarMode | null },
) {
  const runPreview = useCallback(
    (next: FilletDraft, editId: NodeId | null) => {
      if (!isValidDraftValues(next)) {
        deps.rebuild.clearPreview();
        return;
      }
      void deps.rebuild
        .preview(buildPreviewFeatureList(deps.features, editId, next), 'preview')
        .catch(() => undefined);
    },
    [deps.features, deps.rebuild],
  );

  const setDraftAndPreview = useCallback(
    (next: FilletDraft, editId: NodeId | null, syncSelection: boolean) => {
      draftRef.current = next;
      setDraft(next);
      if (syncSelection) {
        deps.setSelectedSolids(() => edgeRefsToSelectionRefs(next.edges, deps.meshes));
      }
      runPreview(next, editId);
    },
    [deps, draftRef, runPreview, setDraft],
  );

  const closeSession = useCallback(() => {
    deps.rebuild.clearPreview();
    draftRef.current = null;
    setDraft(null);
    setEditingFeatureId(null);
    setUnpickableReason(null);
    if (savedSelectModeRef.current !== null) {
      const prev = savedSelectModeRef.current;
      savedSelectModeRef.current = null;
      deps.onSelectMode(prev);
    }
  }, [deps, draftRef, savedSelectModeRef, setDraft, setEditingFeatureId, setUnpickableReason]);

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
    (result: EdgePickResult | null, mode: ModelSelectMode) => {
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
    (result: EdgePickResult | null): EdgePickResult | null => {
      setUnpickableReason(result?.kind === 'unpickable' ? result.reason : null);
      return result;
    },
    [setUnpickableReason],
  );

  return { updateDraft, onPickEdge, onHoverEdge };
}

function applyCurrentDraftOrLoad(
  deps: FilletSessionDeps,
  current: FilletDraft | null,
  editingFeatureId: NodeId | null,
  closeSession: () => void,
): void {
  if (!current || !isValidDraftValues(current)) return;
  const label = current.mode === 'chamfer' ? 'Chamfer' : 'Fillet';
  const loaded = getLoadedFilletFeature();
  if (loaded) {
    commitFilletModuleDraft(loaded, deps, current, editingFeatureId, closeSession);
    return;
  }
  void loadFilletFeature().then(
    (mod) => {
      commitFilletModuleDraft(mod, deps, current, editingFeatureId, closeSession);
    },
    () => {
      deps.showToast(`${label} could not be loaded`, 'warn');
    },
  );
}

/** Owns Fillet / Chamfer panel state, edge picking, live preview, and single-command commit. */
export function useFilletSession(deps: FilletSessionDeps): FilletSession {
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
        deps.showToast(
          `Create a solid before ${mode === 'chamfer' ? 'Chamfer' : 'Fillet'}`,
          'warn',
        );
        return;
      }
      void loadFilletFeature().catch(() => undefined);
      deps.startKernel();
      deps.runtime.toolManager.deactivate({ force: 'discard' });
      if (deps.runtime.store.getDocument().activeSketchId !== null) {
        deps.runtime.store.dispatch(setActiveSketchCommand(null));
      }
      deps.runtime.store.setCamera(defaultIsoCamera(deps.runtime.store.getCamera()));
      deps.setAppMode('model');
      const next = buildOpenedFilletDraft(mode, feature, deps.selectedSolids, deps.meshes);
      if (savedSelectModeRef.current === null) savedSelectModeRef.current = deps.selectMode;
      deps.onSelectMode('edge');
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
  return {
    draft,
    editingFeatureId,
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
