import { useCallback, useMemo, useRef, useState, type ReactElement } from 'react';
import {
  formatLength,
  setActiveSketchCommand,
  type BasePlaneName,
  type Feature,
  type NodeId,
  type ProjectDocument,
  type SplitFeature,
  type SplitKeep,
} from '@3da/core';
import type { BoundingBoxMm } from '@3da/kernel';
import type { ModelSelectionRef } from '@3da/render';
import type { SplitBodyOption, SplitVolumesSummary } from '../../../features/split/src/index';
import { SPLIT_DISABLED_REASON, type SplitDraft } from '../../../features/split/src/manifest';
import type { BodyMeshView, RebuildController } from '../model/rebuildController';
import type { AppRuntime } from '../runtime';
import type { CustomNumberPadBridge, useNumberPadControls } from '../useSketchNumberPad';
import { LazySplitPanel } from './LazySplitPanel';
import {
  getLoadedSplitFeature,
  loadSplitFeature,
  type SplitFeatureModule,
} from './splitFeatureLoader';
import { createSplitNumberPadBridge } from './splitNumberPad';

const SPLIT_MISS_MESSAGE = 'plane does not cross the body';
const SPLIT_TOL_MM = 1e-6;
const EMPTY_VOLUMES: SplitVolumesSummary = { a: null, b: null };

type SplittableBody = SplitBodyOption & {
  readonly boundingBoxMm: BoundingBoxMm;
};

export type SplitSessionDeps = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly rebuild: RebuildController;
  readonly features: readonly Feature[];
  readonly meshes: readonly BodyMeshView[];
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly outlinerNodeId: NodeId | null;
  readonly timelineFeatureId: NodeId | null;
  readonly kernelStatus: 'idle' | 'loading' | 'ready' | 'error';
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly setAppMode: (mode: 'model') => void;
  readonly startKernel: () => void;
  readonly onBeforeOpen: () => void;
  readonly onSelectFeature: (id: NodeId) => void;
};

export type SplitSession = {
  readonly open: boolean;
  readonly canSplit: boolean;
  readonly hint: string | null;
  readonly bridge: CustomNumberPadBridge;
  readonly openSplit: () => void;
  readonly applySplit: () => void;
  readonly cancelSplit: () => boolean;
  readonly renderPanel: (
    pad: ReturnType<typeof useNumberPadControls>,
    showKeypadButton: boolean | undefined,
  ) => ReactElement | null;
};

function listSplittableBodies(
  doc: ProjectDocument,
  meshes: readonly BodyMeshView[],
): SplittableBody[] {
  const bodyByFeature = new Map<NodeId, string>();
  for (const node of Object.values(doc.nodes)) {
    if (node.kind === 'body' && node.sourceFeatureId !== null) {
      bodyByFeature.set(node.sourceFeatureId, node.name);
    }
  }
  const result: SplittableBody[] = [];
  for (const mesh of meshes) {
    if (mesh.featureId === null) continue;
    result.push({
      id: mesh.featureId,
      name: bodyByFeature.get(mesh.featureId) ?? mesh.featureId,
      boundingBoxMm: mesh.mesh.boundingBoxMm,
    });
  }
  return result;
}

function resolveDefaultBodyId(
  bodies: readonly SplittableBody[],
  selectedSolids: readonly ModelSelectionRef[],
  meshes: readonly BodyMeshView[],
  outlinerNodeId: NodeId | null,
  timelineFeatureId: NodeId | null,
  doc: ProjectDocument,
): NodeId | null {
  if (bodies.length === 0) return null;
  const known = new Set(bodies.map((b) => b.id));
  for (const ref of selectedSolids) {
    const mesh = meshes.find((m) => m.handleId === ref.handleId);
    if (mesh?.featureId && known.has(mesh.featureId)) return mesh.featureId;
  }
  const outlinerNode = outlinerNodeId ? doc.nodes[outlinerNodeId] : undefined;
  if (
    outlinerNode?.kind === 'body' &&
    outlinerNode.sourceFeatureId &&
    known.has(outlinerNode.sourceFeatureId)
  ) {
    return outlinerNode.sourceFeatureId;
  }
  if (timelineFeatureId) {
    if (known.has(timelineFeatureId)) return timelineFeatureId;
    if (known.has(`${timelineFeatureId}.A`)) return `${timelineFeatureId}.A`;
  }
  return bodies[bodies.length - 1]?.id ?? null;
}

function planeCrossesBox(box: BoundingBoxMm, plane: BasePlaneName, offsetMm: number): boolean {
  if (!Number.isFinite(offsetMm)) return false;
  const axis = plane === 'XY' ? 'z' : plane === 'XZ' ? 'y' : 'x';
  return offsetMm > box.min[axis] + SPLIT_TOL_MM && offsetMm < box.max[axis] - SPLIT_TOL_MM;
}

function formatSplitHint(draft: SplitDraft, doc: ProjectDocument): string {
  const sign = draft.offsetMm < 0 ? '−' : '+';
  const mag = formatLength(Math.abs(draft.offsetMm), doc.units.displayUnit, {
    precision: doc.units.precision,
  });
  return `Split body · Plane · ${draft.plane} ${sign} ${mag}`;
}

function buildPreviewSplitFeature(draft: SplitDraft): SplitFeature {
  return {
    id: 'preview-split',
    name: 'Preview',
    suppressed: false,
    kind: 'split',
    bodyId: draft.bodyId,
    tool: { kind: 'plane', plane: draft.plane, offsetMm: draft.offsetMm },
    keep: draft.keep,
  };
}

function readPreviewVolumes(
  rebuild: RebuildController,
  keep: SplitKeep,
): { readonly volumes: SplitVolumesSummary; readonly error: string | null } {
  const res = rebuild.getLastPreviewResult();
  if (!res) {
    return { volumes: EMPTY_VOLUMES, error: null };
  }
  if (res.status === 'rolled-back') {
    return { volumes: EMPTY_VOLUMES, error: res.error?.message ?? SPLIT_MISS_MESSAGE };
  }
  const shapeA = res.shapes.find((s) => s.featureId === 'preview-split.A');
  const shapeB = res.shapes.find((s) => s.featureId === 'preview-split.B');
  return {
    volumes: {
      a: keep === 'b' ? null : (shapeA?.volumeMm3 ?? null),
      b: keep === 'a' ? null : (shapeB?.volumeMm3 ?? null),
    },
    error: null,
  };
}

function commitSplitWithModule(
  mod: SplitFeatureModule,
  deps: SplitSessionDeps,
  current: SplitDraft,
  clear: () => void,
): void {
  const applied = mod.applySplitDraft(deps.runtime.store, current, deps.runtime.nextId);
  if (applied === null) {
    deps.showToast('Split could not be applied', 'warn');
    return;
  }
  deps.onSelectFeature(applied.featureId);
  clear();
  deps.showToast('Split applied');
}

function useSplitPreviewState(deps: SplitSessionDeps, bodies: readonly SplittableBody[]) {
  const [draft, setDraft] = useState<SplitDraft | null>(null);
  const draftRef = useRef<SplitDraft | null>(null);
  const previewSeqRef = useRef(0);
  const previewErrorRef = useRef<string | null>(null);
  const [previewVolumes, setPreviewVolumes] = useState<SplitVolumesSummary>(EMPTY_VOLUMES);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const runPreview = useCallback(
    (next: SplitDraft) => {
      const seq = (previewSeqRef.current += 1);
      const target = bodies.find((b) => b.id === next.bodyId);
      if (!target || !planeCrossesBox(target.boundingBoxMm, next.plane, next.offsetMm)) {
        deps.rebuild.clearPreview();
        previewErrorRef.current = SPLIT_MISS_MESSAGE;
        setPreviewVolumes(EMPTY_VOLUMES);
        setPreviewError(SPLIT_MISS_MESSAGE);
        return;
      }
      previewErrorRef.current = null;
      setPreviewError(null);
      void deps.rebuild
        .preview([...deps.features, buildPreviewSplitFeature(next)], 'preview')
        .then(() => {
          if (seq !== previewSeqRef.current) return;
          const parsed = readPreviewVolumes(deps.rebuild, next.keep);
          previewErrorRef.current = parsed.error;
          setPreviewVolumes(parsed.volumes);
          setPreviewError(parsed.error);
        })
        .catch(() => undefined);
    },
    [bodies, deps.features, deps.rebuild],
  );

  const clear = useCallback(() => {
    previewSeqRef.current += 1;
    deps.rebuild.clearPreview();
    draftRef.current = null;
    previewErrorRef.current = null;
    setDraft(null);
    setPreviewVolumes(EMPTY_VOLUMES);
    setPreviewError(null);
  }, [deps.rebuild]);

  return {
    draft,
    setDraft,
    draftRef,
    previewVolumes,
    previewError,
    previewErrorRef,
    runPreview,
    clear,
  };
}

function canCommitSplit(
  draft: SplitDraft | null,
  bodies: readonly SplittableBody[],
  kernelStatus: SplitSessionDeps['kernelStatus'],
  previewError: string | null,
): boolean {
  if (!draft || kernelStatus !== 'ready') return false;
  const target = bodies.find((b) => b.id === draft.bodyId);
  if (!target || !planeCrossesBox(target.boundingBoxMm, draft.plane, draft.offsetMm)) {
    return false;
  }
  return previewError === null;
}

function useSplitActions(
  deps: SplitSessionDeps,
  bodies: readonly SplittableBody[],
  state: ReturnType<typeof useSplitPreviewState>,
) {
  const applyingRef = useRef(false);
  const { setDraft, draftRef, previewErrorRef, runPreview, clear } = state;

  const updateDraft = useCallback(
    (patch: Partial<SplitDraft>) => {
      if (draftRef.current === null) return;
      const next: SplitDraft = { ...draftRef.current, ...patch };
      draftRef.current = next;
      setDraft(next);
      runPreview(next);
    },
    [draftRef, runPreview, setDraft],
  );

  const openSplit = useCallback(() => {
    const bodyId = resolveDefaultBodyId(
      bodies,
      deps.selectedSolids,
      deps.meshes,
      deps.outlinerNodeId,
      deps.timelineFeatureId,
      deps.doc,
    );
    if (bodyId === null) {
      deps.showToast(SPLIT_DISABLED_REASON, 'warn');
      return;
    }
    deps.startKernel();
    void loadSplitFeature().catch(() => undefined);
    deps.onBeforeOpen();
    if (deps.runtime.store.getDocument().activeSketchId !== null) {
      deps.runtime.store.dispatch(setActiveSketchCommand(null));
    }
    deps.setAppMode('model');
    const next: SplitDraft = { bodyId, plane: 'YZ', offsetMm: 0, keep: 'both' };
    draftRef.current = next;
    setDraft(next);
    runPreview(next);
  }, [bodies, deps, draftRef, runPreview, setDraft]);

  const applySplit = useCallback(() => {
    const current = draftRef.current;
    if (!current || !canCommitSplit(current, bodies, deps.kernelStatus, previewErrorRef.current)) {
      return;
    }
    const loaded = getLoadedSplitFeature();
    if (loaded) {
      commitSplitWithModule(loaded, deps, current, clear);
      return;
    }
    if (applyingRef.current) return;
    applyingRef.current = true;
    void loadSplitFeature().then(
      (mod) => {
        applyingRef.current = false;
        if (draftRef.current !== null) commitSplitWithModule(mod, deps, draftRef.current, clear);
      },
      () => {
        applyingRef.current = false;
        deps.showToast('Split tool could not be loaded', 'warn');
      },
    );
  }, [bodies, clear, deps, draftRef, previewErrorRef]);

  const cancelSplit = useCallback((): boolean => {
    if (draftRef.current === null) return false;
    clear();
    return true;
  }, [clear, draftRef]);

  return { updateDraft, openSplit, applySplit, cancelSplit };
}

/** Split body session: eager descriptor + state, lazy SplitPanel and command module. */
export function useSplitSession(deps: SplitSessionDeps): SplitSession {
  const bodies = useMemo(
    () => listSplittableBodies(deps.doc, deps.meshes),
    [deps.doc, deps.meshes],
  );
  const state = useSplitPreviewState(deps, bodies);
  const actions = useSplitActions(deps, bodies, state);
  const bridge = useMemo<CustomNumberPadBridge>(
    () =>
      createSplitNumberPadBridge({
        isOpen: () => state.draftRef.current !== null,
        getDraft: () => state.draftRef.current,
        getUnits: () => deps.runtime.store.getDocument().units,
        updateDraft: actions.updateDraft,
      }),
    [actions.updateDraft, deps.runtime, state.draftRef],
  );

  const canApply = canCommitSplit(state.draft, bodies, deps.kernelStatus, state.previewError);
  const renderPanel: SplitSession['renderPanel'] = (pad, showKeypadButton) => {
    if (state.draft === null) return null;
    const padState = pad.padState;
    const errorMessage =
      state.previewError ?? (canApply || deps.kernelStatus !== 'ready' ? null : SPLIT_MISS_MESSAGE);
    return (
      <LazySplitPanel
        bodies={bodies}
        bodyId={state.draft.bodyId}
        plane={state.draft.plane}
        offsetMm={state.draft.offsetMm}
        keep={state.draft.keep}
        volumes={state.previewVolumes}
        errorMessage={errorMessage}
        displayUnit={deps.doc.units.displayUnit}
        displayPrecision={deps.doc.units.precision}
        editingFieldKey={padState?.fieldKey ?? null}
        editingBuffer={padState?.buffer ?? ''}
        canApply={canApply}
        showKeypadButton={showKeypadButton}
        padVisible={pad.padVisible}
        onTogglePad={pad.togglePadVisible}
        onSelectBody={(bodyId) => {
          actions.updateDraft({ bodyId });
        }}
        onPlane={(plane) => {
          actions.updateDraft({ plane });
        }}
        onKeep={(keep) => {
          actions.updateDraft({ keep });
        }}
        onOpenField={(key) => {
          pad.openField(key);
        }}
        onPadKey={pad.handlePadKey}
        onPadNext={pad.handlePadNext}
        onPadDone={pad.handlePadDone}
        onApply={() => {
          pad.flushPad();
          actions.applySplit();
        }}
        onCancel={() => {
          pad.clearPad();
          actions.cancelSplit();
        }}
      />
    );
  };

  return {
    open: state.draft !== null,
    canSplit: bodies.length > 0,
    hint: state.draft ? formatSplitHint(state.draft, deps.doc) : null,
    bridge,
    openSplit: actions.openSplit,
    applySplit: actions.applySplit,
    cancelSplit: actions.cancelSplit,
    renderPanel,
  };
}
