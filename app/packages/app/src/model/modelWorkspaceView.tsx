import type { CameraState, DisplayUnit, Feature, NodeId, RollbackTarget } from '@3da/core';
import type { ModelSelectionRef, WorldSolidMesh } from '@3da/render';
import type { MoveFieldKey, NumberPadKey, SelectionFilterState, TimelineStripProps } from '@3da/ui';
import type { ReactElement } from 'react';
import type { ExtrudeDraft } from '../../../features/extrude/src/index';
import {
  ModelFilterRail,
  ModelSelectChrome,
  ModelWorkspaceChrome,
  MovePanelChrome,
} from './ModelChrome';
import type { MoveGizmoSession } from './useMoveGizmoSession';
import type { ModelWorkspace } from './useModelWorkspace';

export type MovePadBindings = {
  readonly editingFieldKey: string | null;
  readonly editingBuffer: string;
  readonly padInvalid: boolean;
  readonly showKeypadButton?: boolean | undefined;
  readonly padVisible?: boolean | undefined;
  readonly onTogglePad?: (() => void) | undefined;
  readonly onOpenField: (key: MoveFieldKey) => void;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
  readonly onApplyWithPad: () => void;
  readonly onCancelWithPad: () => void;
};

export type ExtrudePadBindings = {
  readonly editingFieldKey: string | null;
  readonly editingBuffer: string;
  readonly padInvalid: boolean;
  readonly showKeypadButton?: boolean | undefined;
  readonly padVisible?: boolean | undefined;
  readonly onTogglePad?: (() => void) | undefined;
  readonly onOpenField: (key: 'extrude-distance' | 'extrude-thickness') => void;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
  readonly onApplyWithPad: () => void;
  readonly onCancelWithPad: () => void;
};

export type ModelViewBindings = {
  readonly kernelStatus: 'idle' | 'loading' | 'ready' | 'error';
  readonly kernelError: string | null;
  readonly draft: ExtrudeDraft | null;
  readonly openSketch: boolean;
  readonly hasExistingBody: boolean;
  readonly displayUnit: DisplayUnit;
  readonly displayPrecision: number;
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
  readonly moveGizmo: MoveGizmoSession;
  readonly bindMoveFieldOpener: (fn: (key: MoveFieldKey) => void) => void;
};

function createModelChromeRenderer(v: ModelViewBindings) {
  return (pad: ExtrudePadBindings): ReactElement => (
    <ModelWorkspaceChrome
      draft={v.draft}
      openSketch={v.openSketch}
      hasExistingBody={v.hasExistingBody}
      displayUnit={v.displayUnit}
      displayPrecision={v.displayPrecision}
      editingFieldKey={pad.editingFieldKey}
      editingBuffer={pad.editingBuffer}
      editingName={v.editingName}
      canApply={v.canApply && !pad.padInvalid}
      showKeypadButton={pad.showKeypadButton}
      padVisible={pad.padVisible}
      onTogglePad={pad.onTogglePad}
      onOpenField={pad.onOpenField}
      onPadKey={pad.onPadKey}
      onPadNext={pad.onPadNext}
      onPadDone={pad.onPadDone}
      onDirection={(value) => {
        v.updateDraft({ direction: value });
      }}
      onOperation={(value) => {
        v.updateDraft({ operation: value });
      }}
      onApply={pad.onApplyWithPad}
      onCancel={pad.onCancelWithPad}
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
}

function createSelectLayerRenderer(v: ModelViewBindings) {
  return (): ReactElement => (
    <ModelSelectChrome
      selectEnabled={v.selectEnabled}
      multi={v.multi}
      camera={v.camera}
      viewport={v.viewport}
      solids={v.solids}
      filters={v.filters}
      moveGizmo={v.moveGizmo}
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
}

function createMovePanelRenderer(v: ModelViewBindings) {
  return (pad: MovePadBindings): ReactElement => (
    <MovePanelChrome
      move={v.moveGizmo}
      displayUnit={v.displayUnit}
      displayPrecision={v.displayPrecision}
      editingFieldKey={pad.editingFieldKey}
      editingBuffer={pad.editingBuffer}
      canApply={!pad.padInvalid}
      showKeypadButton={pad.showKeypadButton}
      padVisible={pad.padVisible}
      onTogglePad={pad.onTogglePad}
      onOpenField={pad.onOpenField}
      onPadKey={pad.onPadKey}
      onPadNext={pad.onPadNext}
      onPadDone={pad.onPadDone}
      onApply={pad.onApplyWithPad}
      onCancel={pad.onCancelWithPad}
    />
  );
}

/** Renders model chrome and packs the public ModelWorkspace view object. */
export function buildModelWorkspaceView(v: ModelViewBindings): ModelWorkspace {
  const renderChrome = createModelChromeRenderer(v);
  const renderMovePanel = createMovePanelRenderer(v);
  const renderSelectLayer = createSelectLayerRenderer(v);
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
    renderChrome,
    renderMovePanel,
    renderSelectLayer,
    timeline,
    draft: v.draft,
    openSketch: v.openSketch,
    canApplyExtrude: v.canApply,
    updateExtrudeDraft: v.updateDraft,
    applyExtrude: v.applyDraft,
    extrudeOpen: v.draft !== null,
    cancelExtrude: v.cancelDraft,
    moveGizmo: v.moveGizmo,
    bindMoveFieldOpener: v.bindMoveFieldOpener,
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
