import { useMemo } from 'react';
import { type ProjectDocument } from '@3da/core';
import type { RebuildResult } from '@3da/kernel';
import type { ModelSelectionRef } from '@3da/render';
import {
  isSolidExtraFeature as isSolidExtraFeatureKind,
  toggleFaceList,
  useSolidToolsSession as useFeatureSolidToolsSession,
  type SolidToolsSessionBridge,
} from '../../../features/solid-tools-plus/src/useSolidToolsSession';
import type { SolidExtraToolKind } from '../../../features/solid-tools-plus/src/solidToolsMath';
import { useAppFeatureHost, useRegisterFeatureSession } from '../featureHost/useAppFeatureHost';
import type { BodyMeshView } from '../model/rebuildController';
import type { AppRuntime } from '../runtime';
import { SolidToolsPanelsChrome } from './SolidToolsPanelsChrome';
import {
  buildSolidExtraFeature,
  buildSolidToolBodyCommands,
  createInitialSolidToolDraft,
  listSketchSelectOptions,
  resolvePickedFaceForTool,
  solidToolDraftFromFeature,
  validateAnySolidToolsDraft,
  type AnySolidToolsDraft,
  type SolidExtraFeature,
} from './solidToolsHelpers';
import { loadSolidToolsFeature } from './solidToolsLoader';
import { useSolidToolsPreview } from './solidToolsPreview';

export { toggleFaceList };

/** Narrow type guard for solid-tools extra features (`shell`, `draft`, `sweep`, `loft`, etc.). */
export function isSolidExtraFeature(
  feature: { readonly kind: string } | undefined,
): feature is SolidExtraFeature {
  return isSolidExtraFeatureKind(feature);
}

export type SolidToolsSessionDeps = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly built: RebuildResult | null;
  readonly meshes: readonly BodyMeshView[];
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly onBeforeOpen: () => void;
};

/** App wrapper hosting the feature-owned Solid Tools session. */
export function useSolidToolsSession(deps: SolidToolsSessionDeps) {
  const { runtime, doc, built, meshes, selectedSolids, showToast, onBeforeOpen } = deps;
  const host = useAppFeatureHost({ runtime, showToast });
  const picked = useMemo(
    () => resolvePickedFaceForTool(doc, built, meshes, selectedSolids),
    [built, doc, meshes, selectedSolids],
  );
  const pickedFaceKey = picked
    ? `${picked.bodyId}:${picked.face.featureId}:${picked.face.role}`
    : null;
  const sketchCount = useMemo(() => listSketchSelectOptions(doc).length, [doc]);

  const bridge = useMemo<SolidToolsSessionBridge<AnySolidToolsDraft, SolidExtraFeature>>(
    () => ({
      preloadFeature: () => {
        void loadSolidToolsFeature().catch(() => undefined);
      },
      createInitialDraft: (kind: SolidExtraToolKind) =>
        createInitialSolidToolDraft({ kind, doc, built, meshes, selectedSolids }),
      draftFromFeature: (feature: SolidExtraFeature) => {
        const report = built?.featureReports.find((r) => r.featureId === feature.id);
        return solidToolDraftFromFeature(doc, built, feature, report?.status);
      },
      resolvePickedFace: () => resolvePickedFaceForTool(doc, built, meshes, selectedSolids),
      pickedFaceKey,
      validateDraft: validateAnySolidToolsDraft,
      buildFeature: (nextId, draft) => {
        const comp = doc.nodes[doc.activeComponentId];
        const features = comp?.kind === 'component' ? comp.features : [];
        return buildSolidExtraFeature(nextId, features, draft);
      },
      buildBodyCommands: (feat, isEdit) =>
        buildSolidToolBodyCommands({ doc, feat, nextId: runtime.nextId, isEdit }),
      sketchCount,
      hasBodies: meshes.length > 0,
      onClearPickedAfterConsume: () => {
        runtime.pickState.clearPicked();
      },
    }),
    [
      built,
      doc,
      meshes,
      pickedFaceKey,
      runtime.nextId,
      runtime.pickState,
      selectedSolids,
      sketchCount,
    ],
  );

  const core = useFeatureSolidToolsSession({ host, onBeforeOpen, bridge });
  useSolidToolsPreview(runtime, doc, core.draft);

  useRegisterFeatureSession(runtime.featureHostRegistry, {
    id: 'solid-tools-session',
    featureId: 'solid-tools-plus',
    modeId: 'part',
    lazy: false,
    isActive: () => core.open,
  });

  const panelChrome = core.draft ? (
    <SolidToolsPanelsChrome
      doc={doc}
      meshes={meshes}
      draft={core.draft}
      onChangeDraft={core.patchDraft}
      onUseSelectedFace={core.onUseSelectedFace}
      onApply={core.apply}
      onCancel={core.cancel}
    />
  ) : null;

  return { ...core, panelChrome };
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
