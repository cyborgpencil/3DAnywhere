import { useCallback, useRef, useState } from 'react';
import {
  setActiveSketchCommand,
  updateFeatureCommand,
  type ExtrudeDirection,
  type Feature,
  type NodeId,
} from '@3da/core';
import type { ModelSelectionRef } from '@3da/render';
import { defaultIsoCamera } from '../../../features/view-cube/src/index';
import {
  applyExtrudeDraft,
  defaultExtrudeDraft,
  type ExtrudeDraft,
} from '../../../features/extrude/src/index';
import type { AppRuntime } from '../runtime';
import type { BodyMeshView } from './rebuildController';
import type { RebuildController } from './rebuildController';

function selectedBodyIds(
  selected: readonly ModelSelectionRef[],
  meshes: readonly BodyMeshView[],
): NodeId[] {
  const ids: NodeId[] = [];
  for (const item of selected) {
    if (item.kind !== 'body') {
      continue;
    }
    const mesh = meshes.find((view) => view.handleId === item.handleId);
    if (mesh?.featureId) {
      ids.push(mesh.featureId);
    }
  }
  return ids;
}

function previewFeature(next: ExtrudeDraft): Feature {
  if (next.operation === 'cut') {
    return {
      id: 'preview-extrude',
      name: 'Preview',
      suppressed: false,
      kind: 'cut',
      sketchId: next.sketchId,
      profileId: null,
      distanceMm: next.distanceMm,
      direction: next.direction,
      thicknessMm: next.thicknessMm ?? 0,
      targetBodyIds: next.targetBodyIds,
    };
  }
  return {
    id: 'preview-extrude',
    name: 'Preview',
    suppressed: false,
    kind: 'extrude',
    sketchId: next.sketchId,
    profileId: null,
    distanceMm: next.distanceMm,
    direction: next.direction,
    thicknessMm: next.thicknessMm ?? 0,
  };
}

function draftFromFeature(
  feature: Feature,
  selected: readonly ModelSelectionRef[],
  meshes: readonly BodyMeshView[],
): ExtrudeDraft | null {
  if (feature.kind === 'move') {
    return null;
  }
  const isCut = feature.kind === 'cut';
  return {
    distanceMm: feature.distanceMm,
    direction: feature.direction,
    thicknessMm: feature.thicknessMm ?? 0,
    operation: isCut ? 'cut' : 'add',
    sketchId: feature.sketchId,
    targetBodyIds: isCut ? feature.targetBodyIds : selectedBodyIds(selected, meshes),
  };
}

export type ExtrudeSessionDeps = {
  readonly runtime: AppRuntime;
  readonly rebuild: RebuildController;
  readonly features: readonly Feature[];
  readonly componentId: NodeId;
  readonly sketchId: NodeId | null;
  readonly hasExtrudeProfile: boolean;
  readonly hasBodyExcept: (featureId: NodeId | null) => boolean;
  readonly sketchHasProfile: (id: NodeId | null) => boolean;
  readonly meshes: readonly BodyMeshView[];
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly kernelReady: boolean;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly setAppMode: (mode: 'model') => void;
  readonly startKernel: () => void;
};

export type ExtrudeSession = {
  readonly draft: ExtrudeDraft | null;
  readonly editingFeatureId: NodeId | null;
  readonly selectedFeatureId: NodeId | null;
  readonly setSelectedFeatureId: (id: NodeId | null) => void;
  readonly openExtrude: (feature?: Feature) => void;
  readonly updateDraft: (patch: Partial<ExtrudeDraft>) => void;
  readonly applyDraft: () => void;
  readonly cancelDraft: () => void;
};

function commitDraft(
  deps: ExtrudeSessionDeps,
  draft: ExtrudeDraft,
  editingFeatureId: NodeId | null,
  setSelectedFeatureId: (id: NodeId | null) => void,
  clear: () => void,
): void {
  if (!deps.hasExtrudeProfile) {
    deps.showToast('Draw something before Extrude', 'warn');
    return;
  }
  try {
    if (editingFeatureId) {
      const patch: {
        distanceMm: number;
        direction: ExtrudeDirection;
        thicknessMm?: number;
        targetBodyIds?: readonly NodeId[];
      } = {
        distanceMm: draft.distanceMm,
        direction: draft.direction,
        thicknessMm: draft.thicknessMm ?? 0,
      };
      if (draft.operation === 'cut') {
        patch.targetBodyIds = draft.targetBodyIds;
      }
      deps.runtime.store.dispatch(updateFeatureCommand(deps.componentId, editingFeatureId, patch));
    } else {
      const applied = applyExtrudeDraft(deps.runtime.store, draft, deps.runtime.nextId);
      if (applied === null) {
        deps.showToast('Extrude could not be applied', 'warn');
        return;
      }
      setSelectedFeatureId(applied.featureId);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Extrude could not be applied';
    deps.showToast(message, 'warn');
    return;
  }
  clear();
  deps.showToast('Extrude applied');
}

function buildPreviewFeatures(
  features: readonly Feature[],
  editingFeatureId: NodeId | null,
  next: ExtrudeDraft,
): Feature[] {
  const temp = previewFeature(next);
  if (!editingFeatureId) {
    return [...features, temp];
  }
  return features.map((feature) =>
    feature.id === editingFeatureId
      ? { ...feature, ...temp, id: feature.id, name: feature.name }
      : feature,
  );
}

function applyDraftPatch(
  current: ExtrudeDraft | null,
  patch: Partial<ExtrudeDraft>,
  hasOtherBody: boolean,
): ExtrudeDraft | null {
  if (current === null) {
    return null;
  }
  const merged: ExtrudeDraft = { ...current, ...patch };
  if (patch.thicknessMm !== undefined && patch.thicknessMm <= 0 && merged.operation === 'cut') {
    return { ...merged, operation: hasOtherBody ? 'add' : 'new' };
  }
  return merged;
}

function resolveExtrudeOpenDraft(deps: ExtrudeSessionDeps, feature?: Feature): ExtrudeDraft | null {
  if (feature?.kind === 'move') {
    return null;
  }
  const targetSketch = feature?.sketchId ?? deps.sketchId;
  if (targetSketch === null || !deps.sketchHasProfile(targetSketch)) {
    deps.showToast('Draw something before Extrude', 'warn');
    return null;
  }
  deps.startKernel();
  deps.runtime.toolManager.deactivate({ force: 'discard' });
  if (deps.runtime.store.getDocument().activeSketchId !== null) {
    deps.runtime.store.dispatch(setActiveSketchCommand(null));
  }
  deps.runtime.store.setCamera(defaultIsoCamera(deps.runtime.store.getCamera()));
  deps.setAppMode('model');
  return feature
    ? draftFromFeature(feature, deps.selectedSolids, deps.meshes)
    : defaultExtrudeDraft(
        targetSketch,
        selectedBodyIds(deps.selectedSolids, deps.meshes),
        deps.hasBodyExcept(null),
      );
}

export function useExtrudeSession(deps: ExtrudeSessionDeps): ExtrudeSession {
  const [draft, setDraft] = useState<ExtrudeDraft | null>(null);
  const draftRef = useRef<ExtrudeDraft | null>(null);
  const [editingFeatureId, setEditingFeatureId] = useState<NodeId | null>(null);
  const [selectedFeatureId, setSelectedFeatureId] = useState<NodeId | null>(null);

  const runPreview = useCallback(
    (next: ExtrudeDraft) => {
      if (deps.hasExtrudeProfile) {
        void deps.rebuild
          .preview(buildPreviewFeatures(deps.features, editingFeatureId, next), 'preview')
          .catch(() => undefined);
      }
    },
    [deps, editingFeatureId],
  );

  const openExtrude = useCallback(
    (feature?: Feature) => {
      const next = resolveExtrudeOpenDraft(deps, feature);
      if (next === null) return;
      setEditingFeatureId(feature?.id ?? null);
      draftRef.current = next;
      setDraft(next);
      runPreview(next);
    },
    [deps, runPreview],
  );

  const updateDraft = useCallback(
    (patch: Partial<ExtrudeDraft>) => {
      const next = applyDraftPatch(draftRef.current, patch, deps.hasBodyExcept(editingFeatureId));
      if (next !== null) {
        draftRef.current = next;
        runPreview(next);
      }
      setDraft(next);
    },
    [deps, editingFeatureId, runPreview],
  );

  const applyDraft = useCallback(() => {
    const current = draftRef.current;
    if (current === null) {
      return;
    }
    commitDraft(deps, current, editingFeatureId, setSelectedFeatureId, () => {
      deps.rebuild.clearPreview();
      draftRef.current = null;
      setDraft(null);
      setEditingFeatureId(null);
    });
  }, [deps, editingFeatureId]);

  const cancelDraft = useCallback(() => {
    deps.rebuild.clearPreview();
    draftRef.current = null;
    setDraft(null);
    setEditingFeatureId(null);
  }, [deps.rebuild]);

  return {
    draft,
    editingFeatureId,
    selectedFeatureId,
    setSelectedFeatureId,
    openExtrude,
    updateDraft,
    applyDraft,
    cancelDraft,
  };
}
