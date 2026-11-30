import type { CameraState, Feature, NodeId, RollbackTarget } from '@3da/core';
import type { ModelSelectionRef, WorldSolidMesh } from '@3da/render';
import type { SelectionFilterState, TimelineStripProps } from '@3da/ui';
import type { ReactElement } from 'react';
import type { ExtrudeDraft } from '../../../features/extrude/src/index';
import { ModelFilterRail, ModelWorkspaceChrome } from './ModelChrome';
import type { ModelWorkspace } from './useModelWorkspace';

export type ModelViewBindings = {
  readonly kernelStatus: 'idle' | 'loading' | 'ready' | 'error';
  readonly kernelError: string | null;
  readonly draft: ExtrudeDraft | null;
  readonly openSketch?: boolean | undefined;
  readonly editingName?: string | undefined;
  readonly canApply: boolean;
  readonly updateDraft: (patch: Partial<ExtrudeDraft>) => void;
  readonly applyDraft: () => void;
  readonly cancelDraft: () => void;
  readonly features: readonly Feature[];
  readonly rollback: RollbackTarget;
  readonly selectedFeatureId: NodeId | null;
  readonly onSelectFeature: (id: NodeId | null) => void;
  readonly onEditFeature: (id: NodeId) => void;
  readonly onSuppress: (id: NodeId, suppressed: boolean) => void;
  readonly onRollbackAfter: (id: NodeId | null) => void;
  readonly onMove: (id: NodeId, direction: -1 | 1) => void;
  readonly selectEnabled: boolean;
  readonly multi: boolean;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly solids: readonly WorldSolidMesh[];
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly filters: SelectionFilterState;
  readonly setSelectedSolids: (fn: (current: ModelSelectionRef[]) => ModelSelectionRef[]) => void;
  readonly appMode: 'sketch' | '3d-view' | 'model';
  readonly setAppMode: (mode: 'sketch' | '3d-view' | 'model') => void;
  readonly onToggleFilter: (key: keyof SelectionFilterState) => void;
  readonly onToggleMulti: () => void;
  readonly onExtrudeTap: () => void;
  readonly hasExtrudeProfile: boolean;
  readonly filterVisible: boolean;
};

/** Renders model chrome and packs the public ModelWorkspace view object. */
export function buildModelWorkspaceView(v: ModelViewBindings): ModelWorkspace {
  const chrome: ReactElement = (
    <ModelWorkspaceChrome
      draft={v.draft}
      openSketch={v.openSketch}
      onThickness={(value) => {
        v.updateDraft({ thicknessMm: value });
      }}
      editingName={v.editingName}
      canApply={v.canApply}
      onDistance={(value) => {
        v.updateDraft({ distanceMm: value });
      }}
      onDirection={(value) => {
        v.updateDraft({ direction: value });
      }}
      onOperation={(value) => {
        v.updateDraft({ operation: value });
      }}
      onApply={v.applyDraft}
      onCancel={v.cancelDraft}
      selectEnabled={v.selectEnabled}
      multi={v.multi}
      camera={v.camera}
      viewport={v.viewport}
      solids={v.solids}
      filters={v.filters}
      onSelectHits={(hits, additive) => {
        v.setSelectedSolids((current) =>
          hits.length === 0
            ? additive
              ? current
              : []
            : additive
              ? [...current, ...hits]
              : [...hits],
        );
      }}
    />
  );
  const timeline: TimelineStripProps = {
    features: v.features,
    rollback: v.rollback,
    selectedFeatureId: v.selectedFeatureId,
    onSelect: v.onSelectFeature,
    onEdit: v.onEditFeature,
    onSuppress: v.onSuppress,
    onRollbackAfter: v.onRollbackAfter,
    onMove: v.onMove,
  };
  return {
    solids: v.solids,
    selectedSolids: v.selectedSolids,
    appMode: v.appMode,
    setAppMode: v.setAppMode,
    chrome,
    timeline,
    extrudeOpen: v.draft !== null,
    cancelExtrude: v.cancelDraft,
    filterRail: (
      <ModelFilterRail
        visible={v.filterVisible}
        filters={v.filters}
        multi={v.multi}
        onToggle={v.onToggleFilter}
        onToggleMulti={v.onToggleMulti}
      />
    ),
    filters: v.filters,
    multi: v.multi,
    onToggleFilter: v.onToggleFilter,
    onToggleMulti: v.onToggleMulti,
    onExtrudeTap: v.onExtrudeTap,
    hasExtrudeProfile: v.hasExtrudeProfile,
    kernelStatus: v.kernelStatus,
    kernelError: v.kernelError,
  };
}
