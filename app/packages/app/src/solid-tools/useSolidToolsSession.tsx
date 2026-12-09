import { useCallback, useEffect, useState } from 'react';
import {
  addFeatureCommand,
  isFeatureEnabled,
  setNodeVisibilityCommand,
  updateFeatureCommand,
  type NodeId,
  type ProjectDocument,
} from '@3da/core';
import type { RebuildResult } from '@3da/kernel';
import type { ModelSelectionRef } from '@3da/render';
import type { RailFlyoutItem } from '@3da/ui';
import type { SolidExtraToolKind } from '../../../features/solid-tools-plus/src/solidToolsMath';
import type { BodyMeshView } from '../model/rebuildController';
import type { AppRuntime } from '../runtime';
import { SolidToolsPanelsChrome } from './SolidToolsPanelsChrome';
import {
  buildSolidExtraFeature,
  createInitialSolidToolDraft,
  listSketchSelectOptions,
  resolvePickedFaceForTool,
  solidToolDraftFromFeature,
  validateAnySolidToolsDraft,
  type AnySolidToolsDraft,
  type SolidExtraFeature,
} from './solidToolsHelpers';
import { loadSolidToolsFeature } from './solidToolsLoader';

export type SolidToolsSessionDeps = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly built: RebuildResult | null;
  readonly meshes: readonly BodyMeshView[];
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly onBeforeOpen: () => void;
};

export function isSolidExtraFeature(
  feature: { readonly kind: string } | undefined,
): feature is SolidExtraFeature {
  return (
    feature?.kind === 'shell' ||
    feature?.kind === 'draft' ||
    feature?.kind === 'sweep' ||
    feature?.kind === 'loft' ||
    feature?.kind === 'circular-pattern' ||
    feature?.kind === 'mirror-body' ||
    feature?.kind === 'direct-edit'
  );
}

function patchDraftFields(
  cur: AnySolidToolsDraft,
  patch: Record<string, unknown>,
): AnySolidToolsDraft {
  return { ...cur, data: { ...cur.data, ...patch } } as AnySolidToolsDraft;
}

function applyFaceSelectionToDraft(
  cur: AnySolidToolsDraft,
  picked: NonNullable<ReturnType<typeof resolvePickedFaceForTool>>,
): AnySolidToolsDraft {
  if (cur.kind === 'shell') {
    return {
      kind: 'shell',
      data: {
        ...cur.data,
        bodyId: picked.bodyId,
        openFaces: [picked.face],
        faceLabel: picked.faceLabel,
      },
    };
  }
  if (cur.kind === 'draft') {
    return {
      kind: 'draft',
      data: {
        ...cur.data,
        bodyId: picked.bodyId,
        faces: [picked.face],
        faceLabel: picked.faceLabel,
      },
    };
  }
  if (cur.kind === 'direct-edit') {
    return {
      kind: 'direct-edit',
      data: {
        ...cur.data,
        bodyId: picked.bodyId,
        face: picked.face,
        faceLabel: picked.faceLabel,
        broken: false,
      },
    };
  }
  return cur;
}

function commitSolidToolsDraft(
  runtime: AppRuntime,
  draft: AnySolidToolsDraft,
  showToast: (text: string, tone?: 'success' | 'warn') => void,
): boolean {
  const err = validateAnySolidToolsDraft(draft);
  if (err) {
    showToast(err, 'warn');
    return false;
  }
  const doc = runtime.store.getDocument();
  const comp = doc.nodes[doc.activeComponentId];
  const features = comp?.kind === 'component' ? comp.features : [];
  const nextId = draft.data.editingFeatureId ?? runtime.nextId();
  const feat = buildSolidExtraFeature(nextId, features, draft);
  if (!feat) {
    showToast('Unable to build solid feature.', 'warn');
    return false;
  }
  if (draft.data.editingFeatureId) {
    const patch = Object.fromEntries(
      Object.entries(feat).filter(([k]) => k !== 'id' && k !== 'kind'),
    );
    runtime.store.dispatch(updateFeatureCommand(doc.activeComponentId, nextId, patch));
    showToast(`${feat.kind} updated`, 'success');
  } else {
    const consumedIds: NodeId[] = [];
    if (isFeatureEnabled('partSketchInputs')) {
      const candidates =
        draft.kind === 'sweep'
          ? [draft.data.profileSketchId, draft.data.pathSketchId]
          : draft.kind === 'loft'
            ? [draft.data.sketchAId, draft.data.sketchBId]
            : [];
      for (const id of candidates) {
        if (id && !consumedIds.includes(id) && doc.nodes[id]?.visible) consumedIds.push(id);
      }
    }
    if (consumedIds.length > 0) {
      runtime.store.dispatchBatch(`Add ${feat.name}`, [
        addFeatureCommand(doc.activeComponentId, feat),
        ...consumedIds.map((id) => setNodeVisibilityCommand(id, false)),
      ]);
      runtime.pickState.clearPicked();
    } else {
      runtime.store.dispatch(addFeatureCommand(doc.activeComponentId, feat));
    }
    showToast(`${feat.name} added`, 'success');
  }
  return true;
}

function buildPartMoreItems(
  activeKind: SolidExtraToolKind | null,
  hasBodies: boolean,
  sketchCount: number,
  openTool: (kind: SolidExtraToolKind) => void,
): readonly RailFlyoutItem[] {
  return [
    {
      id: 'draft',
      label: 'Draft',
      icon: 'modify',
      testId: 'part-more-draft',
      active: activeKind === 'draft',
      disabled: !hasBodies,
      onChoose: () => {
        openTool('draft');
      },
    },
    {
      id: 'sweep',
      label: 'Sweep',
      icon: 'extrude',
      testId: 'part-more-sweep',
      active: activeKind === 'sweep',
      disabled: sketchCount < 2,
      onChoose: () => {
        openTool('sweep');
      },
    },
    {
      id: 'loft',
      label: 'Loft',
      icon: 'modify',
      testId: 'part-more-loft',
      active: activeKind === 'loft',
      disabled: sketchCount < 2,
      onChoose: () => {
        openTool('loft');
      },
    },
    {
      id: 'circular-pattern',
      label: 'Circular pattern',
      icon: 'pattern',
      testId: 'part-more-circular-pattern',
      active: activeKind === 'circular-pattern',
      disabled: !hasBodies,
      onChoose: () => {
        openTool('circular-pattern');
      },
    },
    {
      id: 'mirror-body',
      label: 'Mirror body',
      icon: 'mirror',
      testId: 'part-more-mirror-body',
      active: activeKind === 'mirror-body',
      disabled: !hasBodies,
      onChoose: () => {
        openTool('mirror-body');
      },
    },
    {
      id: 'direct-edit',
      label: 'Push / Pull',
      icon: 'extrude',
      testId: 'part-more-direct-edit',
      active: activeKind === 'direct-edit',
      disabled: !hasBodies,
      onChoose: () => {
        openTool('direct-edit');
      },
    },
  ];
}

function useSyncPickedFaceEffect(
  activeKind: SolidExtraToolKind | null,
  doc: ProjectDocument,
  built: RebuildResult | null,
  meshes: readonly BodyMeshView[],
  selectedSolids: readonly ModelSelectionRef[],
  setDraft: React.Dispatch<React.SetStateAction<AnySolidToolsDraft | null>>,
): void {
  useEffect(() => {
    if (activeKind !== 'shell' && activeKind !== 'draft' && activeKind !== 'direct-edit') return;
    const picked = resolvePickedFaceForTool(doc, built, meshes, selectedSolids);
    if (!picked) return;
    setDraft((cur) => {
      if (!cur) return cur;
      if (
        cur.kind === 'direct-edit' &&
        !cur.data.broken &&
        cur.data.face?.featureId === picked.face.featureId &&
        cur.data.face.role === picked.face.role
      ) {
        return cur;
      }
      return applyFaceSelectionToDraft(cur, picked);
    });
  }, [activeKind, built, doc, meshes, selectedSolids, setDraft]);
}

export function useSolidToolsSession(deps: SolidToolsSessionDeps) {
  const { runtime, doc, built, meshes, selectedSolids, showToast, onBeforeOpen } = deps;
  const [draft, setDraft] = useState<AnySolidToolsDraft | null>(null);
  const activeKind = draft?.kind ?? null;
  const cancel = useCallback((): boolean => {
    if (draft === null) return false;
    setDraft(null);
    return true;
  }, [draft]);
  const openTool = useCallback(
    (kind: SolidExtraToolKind) => {
      onBeforeOpen();
      void loadSolidToolsFeature().catch(() => undefined);
      setDraft(createInitialSolidToolDraft({ kind, doc, built, meshes, selectedSolids }));
    },
    [built, doc, meshes, onBeforeOpen, selectedSolids],
  );
  const openFeature = useCallback(
    (feature: SolidExtraFeature) => {
      onBeforeOpen();
      void loadSolidToolsFeature().catch(() => undefined);
      const report = built?.featureReports.find((r) => r.featureId === feature.id);
      setDraft(solidToolDraftFromFeature(doc, built, feature, report?.status));
    },
    [built, doc, onBeforeOpen],
  );
  const onUseSelectedFace = useCallback(() => {
    const picked = resolvePickedFaceForTool(doc, built, meshes, selectedSolids);
    if (!picked) {
      showToast('Select a planar face on a solid body to re-pick.', 'warn');
      return;
    }
    setDraft((cur) => (cur ? applyFaceSelectionToDraft(cur, picked) : cur));
  }, [built, doc, meshes, selectedSolids, showToast]);
  useSyncPickedFaceEffect(activeKind, doc, built, meshes, selectedSolids, setDraft);
  const apply = useCallback((): boolean => {
    if (!draft) return false;
    if (!commitSolidToolsDraft(runtime, draft, showToast)) return false;
    setDraft(null);
    return true;
  }, [draft, runtime, showToast]);
  const hasBodies = meshes.length > 0;
  return {
    open: draft !== null,
    activeKind,
    canShell: hasBodies,
    shellActive: activeKind === 'shell',
    openTool,
    openFeature,
    apply,
    cancel,
    panelChrome: (
      <SolidToolsPanelsChrome
        doc={doc}
        meshes={meshes}
        draft={draft}
        onChangeDraft={(patch) => {
          setDraft((cur) => (cur ? patchDraftFields(cur, patch) : cur));
        }}
        onUseSelectedFace={onUseSelectedFace}
        onApply={apply}
        onCancel={cancel}
      />
    ),
    partMoreItems: buildPartMoreItems(
      activeKind,
      hasBodies,
      listSketchSelectOptions(doc).length,
      openTool,
    ),
  };
}

export type SolidToolsSession = ReturnType<typeof useSolidToolsSession>;

export function useWithSolidTools<
  TBase extends {
    readonly move: { readonly cancel: () => boolean };
    readonly split: { readonly cancelSplit: () => boolean };
    readonly pattern: { readonly cancelPattern: () => boolean };
    readonly modelUi: {
      readonly lastRebuild?: RebuildResult | null | undefined;
      readonly builtMeshes?: readonly BodyMeshView[] | undefined;
      readonly selectedSolids: readonly ModelSelectionRef[];
      readonly cancelExtrude: () => void;
      readonly cancelRevolve: () => void;
      readonly booleanSession: { readonly cancelBoolean: () => void };
      readonly hole: { readonly cancelDraft: () => void };
      readonly fillet: { readonly cancelDraft: () => void };
    };
  },
>(
  runtime: AppRuntime,
  doc: ProjectDocument,
  base: TBase,
  showToast: (text: string, tone?: 'success' | 'warn') => void,
): TBase & { readonly solidTools: SolidToolsSession } {
  const solidTools = useSolidToolsSession({
    runtime,
    doc,
    built: base.modelUi.lastRebuild ?? null,
    meshes: base.modelUi.builtMeshes ?? [],
    selectedSolids: base.modelUi.selectedSolids,
    showToast,
    onBeforeOpen: () => {
      base.move.cancel();
      base.split.cancelSplit();
      base.pattern.cancelPattern();
      base.modelUi.cancelExtrude();
      base.modelUi.cancelRevolve();
      base.modelUi.booleanSession.cancelBoolean();
      base.modelUi.hole.cancelDraft();
      base.modelUi.fillet.cancelDraft();
    },
  });
  return { ...base, solidTools };
}
