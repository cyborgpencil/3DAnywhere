import type { CameraState, DisplayUnit, Feature, NodeId, RollbackTarget } from '@3da/core';
import type { RebuildResult } from '@3da/kernel';
import type { ModelSelectionRef, ToolPreviewSpec, WorldSolidMesh } from '@3da/render';
import type { BodyMeshView } from './rebuildController';
import type {
  ModelSelectMode,
  MoveFieldKey,
  NumberPadKey,
  SelectionBarMode,
  SelectionFilterState,
  TimelineFeatureStatus,
  TimelineStripProps,
} from '@3da/ui';
import type { ReactElement } from 'react';
import type { ExtrudeDraft } from '../../../features/extrude/src/index';
import type { ExtrudeHandleBinding } from './ExtrudeHandleChrome';
import type { ExtrudeRegionPickBinding } from './extrudeRegionPick';
import type { HoleFieldKey } from '../../../features/hole/src/index';
import type { HoleSession } from '../hole/useHoleSession';
import type { FilletFieldKey } from '../../../features/fillet/src/types';
import type { FilletSession } from '../fillet/useFilletSession';
import {
  FilletPanelChrome,
  HolePanelChrome,
  ModelSelectionBar,
  ModelSelectChrome,
  ModelWorkspaceChrome,
  MovePanelChrome,
} from './ModelChrome';
import type { GhostPickBinding } from './ghostPick';
import type { BooleanSession } from '../boolean/useBooleanSession';
import type { RevolvePadBindings, RevolveSession } from '../revolve/useRevolveSession';
import type { MoveGizmoSession } from './useMoveGizmoSession';
import type { ModelWorkspace } from './useModelWorkspace';

const BODY_ONLY_FILTERS: SelectionFilterState = { body: true, face: false, edge: false };
const FACE_ONLY_FILTERS: SelectionFilterState = { body: false, face: true, edge: false };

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

export type HolePadBindings = {
  readonly editingFieldKey: string | null;
  readonly editingBuffer: string;
  readonly padInvalid: boolean;
  readonly showKeypadButton?: boolean | undefined;
  readonly padVisible?: boolean | undefined;
  readonly onTogglePad?: (() => void) | undefined;
  readonly onOpenField: (key: HoleFieldKey) => void;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
  readonly onApplyWithPad: () => void;
  readonly onCancelWithPad: () => void;
};

export type FilletPadBindings = {
  readonly editingFieldKey: string | null;
  readonly editingBuffer: string;
  readonly padInvalid: boolean;
  readonly showKeypadButton?: boolean | undefined;
  readonly padVisible?: boolean | undefined;
  readonly onTogglePad?: (() => void) | undefined;
  readonly onOpenField: (key: FilletFieldKey) => void;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
  readonly onApplyWithPad: () => void;
  readonly onCancelWithPad: () => void;
};

export type ModelViewBindings = {
  readonly kernelStatus: 'idle' | 'loading' | 'ready' | 'error';
  readonly kernelError: string | null;
  readonly onRetryKernel: () => void;
  readonly draft: ExtrudeDraft | null;
  readonly openSketch: boolean;
  readonly hasExistingBody: boolean;
  readonly displayUnit: DisplayUnit;
  readonly displayPrecision: number;
  readonly editingName?: string | undefined;
  readonly extrudeHeaderSubtitle?: string | undefined;
  readonly extrudeRegionMode?: 'all' | 'pick' | undefined;
  readonly onExtrudeRegionMode?: ((mode: 'all' | 'pick') => void) | undefined;
  readonly extrudeRegionPick?: ExtrudeRegionPickBinding | null | undefined;
  readonly extrudeProfileLabel?: string | undefined;
  readonly extrudeProfileHint?: string | undefined;
  readonly revolveProfileHint?: string | undefined;
  readonly extrudeHandle: ExtrudeHandleBinding | null;
  readonly canApply: boolean;
  readonly updateDraft: (patch: Partial<ExtrudeDraft>) => void;
  readonly applyDraft: () => void;
  readonly cancelDraft: () => void;
  readonly revolve: RevolveSession;
  readonly hasRevolveProfile: boolean;
  readonly onRevolveTap: () => void;
  readonly renderRevolveChrome?: ((pad: RevolvePadBindings) => ReactElement | null) | undefined;
  readonly features: readonly Feature[];
  readonly featureStatuses?: Readonly<Record<string, TimelineFeatureStatus>> | undefined;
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
  readonly toolPreview: ToolPreviewSpec | null;
  readonly committedSolids: readonly WorldSolidMesh[];
  readonly baseMeshes: readonly BodyMeshView[];
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly hoveredSolids: readonly ModelSelectionRef[];
  readonly setHoveredSolids: (next: ModelSelectionRef[]) => void;
  readonly filters: SelectionFilterState;
  readonly selectMode: SelectionBarMode;
  readonly xray: boolean;
  readonly setSelectedSolids: (fn: (current: ModelSelectionRef[]) => ModelSelectionRef[]) => void;
  readonly builtMeshes?: readonly BodyMeshView[] | undefined;
  readonly lastRebuild?: RebuildResult | null | undefined;
  readonly appMode: 'sketch' | '3d-view' | 'model';
  readonly setAppMode: (mode: 'sketch' | '3d-view' | 'model') => void;
  readonly onSelectMode: (mode: SelectionBarMode) => void;
  readonly onToggleBodyMode: () => void;
  readonly onToggleXray: () => void;
  readonly onToggleMulti: () => void;
  readonly onExtrudeTap: () => void;
  readonly onExtrudeSvgSketch: (target: {
    readonly sketchId: NodeId;
    readonly fileName: string;
  }) => void;
  readonly hasExtrudeProfile: boolean;
  readonly canHole: boolean;
  readonly onHoleTap: () => void;
  readonly hole: HoleSession;
  readonly filterVisible: boolean;
  readonly moveGizmo: MoveGizmoSession;
  readonly booleanSession: BooleanSession;
  readonly bindMoveFieldOpener: (fn: (key: MoveFieldKey) => void) => void;
  readonly fillet: FilletSession;
  readonly filletFeatureName: string;
  readonly filletContextLabel: string;
  readonly previewError: string | null;
  readonly canFillet: boolean;
  readonly onFilletTap: () => void;
  readonly onChamferTap: () => void;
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
      headerSubtitle={v.extrudeHeaderSubtitle}
      regionMode={v.extrudeRegionMode}
      profileLabel={v.extrudeProfileLabel}
      onRegionMode={v.onExtrudeRegionMode}
      canApply={v.canApply && !pad.padInvalid}
      engineStatus={v.kernelStatus}
      engineError={v.kernelError}
      onRetryEngine={v.onRetryKernel}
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
    />
  );
}

function sameSolidRef(a: ModelSelectionRef, b: ModelSelectionRef): boolean {
  return (
    a.kind === b.kind &&
    a.handleId === b.handleId &&
    a.faceId === b.faceId &&
    a.edgeId === b.edgeId &&
    a.vertexId === b.vertexId
  );
}

/**
 * Replace, add or toggle `hits` in the selection. A click with Shift (or Multi on touch) adds an
 * element, or removes it when it is already selected; Ctrl / Cmd+click always toggles. A box
 * with Shift only ever adds, so boxing over a selected body never drops it.
 */
export function applySolidHits(
  current: readonly ModelSelectionRef[],
  hits: readonly ModelSelectionRef[],
  mode: ModelSelectMode,
  fromBox = false,
): ModelSelectionRef[] {
  if (mode === 'replace') return [...hits];
  if (hits.length === 0) return [...current];
  const next = [...current];
  for (const hit of hits) {
    const index = next.findIndex((item) => sameSolidRef(item, hit));
    if (index < 0) next.push(hit);
    else if (mode === 'toggle' || !fromBox) next.splice(index, 1);
  }
  return next;
}

export type SelectLayerOptions = {
  readonly allowBodyDoubleClick?: boolean | undefined;
  readonly onEditFeature?: ((featureId: NodeId) => void) | undefined;
  /** Hides selection hover and picks while the canvas context menu is open. */
  readonly suppressed?: boolean | undefined;
  /** Ghost sketch picking and the hover label (Part mode). */
  readonly pick?: GhostPickBinding | undefined;
  /** True while the last input came from a finger (touch hover). */
  readonly isTouch?: (() => boolean) | undefined;
  readonly measureActive?: boolean | undefined;
  readonly onMeasureHover?: ((hit: ModelSelectionRef | null) => void) | undefined;
  readonly onMeasurePick?:
    | ((hit: ModelSelectionRef | null, point: { readonly x: number; readonly y: number }) => void)
    | undefined;
  /** Active Split Face / Body pick mode while the Split panel is open. */
  readonly splitPick?:
    | {
        readonly mode: 'face' | 'body';
        readonly onPickHit: (hit: ModelSelectionRef | null) => void;
      }
    | undefined;
};

function selectLayerFilters(
  pickingForBoolean: boolean,
  splitPick: SelectLayerOptions['splitPick'],
  defaultFilters: SelectionFilterState,
): SelectionFilterState {
  if (splitPick) return splitPick.mode === 'face' ? FACE_ONLY_FILTERS : BODY_ONLY_FILTERS;
  return pickingForBoolean ? BODY_ONLY_FILTERS : defaultFilters;
}

function createSelectLayerRenderer(v: ModelViewBindings) {
  const pickingForBoolean = v.booleanSession.open;
  return (options?: SelectLayerOptions): ReactElement => {
    const splitPick = options?.splitPick;
    const pickingModal = pickingForBoolean || splitPick !== undefined;
    const pickSolids = pickingModal ? v.committedSolids : v.solids;
    const noModelPanelOpen =
      v.draft === null &&
      !v.revolve.open &&
      !v.moveGizmo.open &&
      !v.hole.open &&
      v.fillet.draft === null &&
      !pickingModal;
    const canDoubleClickBody =
      noModelPanelOpen && !options?.measureActive && (options?.allowBodyDoubleClick ?? true);
    return (
      <ModelSelectChrome
        selectEnabled={v.selectEnabled}
        suppressed={options?.suppressed ?? false}
        pick={options?.pick}
        isTouch={options?.isTouch}
        measureActive={options?.measureActive}
        onMeasureHover={options?.onMeasureHover}
        onMeasurePick={options?.onMeasurePick}
        moveGizmo={v.moveGizmo}
        extrudeHandle={v.extrudeHandle}
        extrudeRegionPick={v.extrudeRegionPick}
        hole={v.hole}
        filletActive={v.fillet.draft !== null}
        filletDraft={v.fillet.draft}
        revolveDraft={v.revolve.open ? v.revolve.draft : null}
        onFilletHoverEdge={v.fillet.onHoverEdge}
        onFilletPickEdge={v.fillet.onPickEdge}
        multi={pickingModal ? false : v.multi}
        camera={v.camera}
        viewport={v.viewport}
        solids={pickSolids}
        baseMeshes={v.baseMeshes}
        features={v.features}
        featureReports={v.lastRebuild?.featureReports}
        filters={selectLayerFilters(pickingForBoolean, splitPick, v.filters)}
        displayUnit={v.displayUnit}
        displayPrecision={v.displayPrecision}
        onHoverHit={(hit) => {
          v.setHoveredSolids(hit ? [hit] : []);
        }}
        onSelectHits={(hits, mode, fromBox) => {
          if (splitPick) {
            splitPick.onPickHit(hits[0] ?? null);
            return;
          }
          if (pickingForBoolean) {
            const hit = hits[0];
            const solid = hit
              ? pickSolids.find((item) => item.handleId === hit.handleId)
              : undefined;
            if (solid?.featureId) v.booleanSession.pickBody(solid.featureId);
            return;
          }
          v.setSelectedSolids((current) => applySolidHits(current, hits, mode, fromBox));
        }}
        onDoubleClickBody={
          canDoubleClickBody ? (options?.onEditFeature ?? v.onEditFeature) : undefined
        }
      />
    );
  };
}

function createHolePanelRenderer(v: ModelViewBindings) {
  return (pad: HolePadBindings): ReactElement => (
    <HolePanelChrome
      hole={v.hole}
      displayUnit={v.displayUnit}
      displayPrecision={v.displayPrecision}
      editingFieldKey={pad.editingFieldKey}
      editingBuffer={pad.editingBuffer}
      canApply={v.hole.canApply && !pad.padInvalid}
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

function createMovePanelRenderer(v: ModelViewBindings) {
  return (pad: MovePadBindings): ReactElement => (
    <MovePanelChrome
      move={v.moveGizmo}
      displayUnit={v.displayUnit}
      displayPrecision={v.displayPrecision}
      editingFieldKey={pad.editingFieldKey}
      editingBuffer={pad.editingBuffer}
      canApply={
        !pad.padInvalid &&
        Math.hypot(v.moveGizmo.deltaMm.x, v.moveGizmo.deltaMm.y, v.moveGizmo.deltaMm.z) > 1e-6
      }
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

function createFilletPanelRenderer(v: ModelViewBindings) {
  return (pad: FilletPadBindings): ReactElement => (
    <FilletPanelChrome
      fillet={v.fillet}
      featureName={v.filletFeatureName}
      contextLabel={v.filletContextLabel}
      displayUnit={v.displayUnit}
      displayPrecision={v.displayPrecision}
      editingFieldKey={pad.editingFieldKey}
      editingBuffer={pad.editingBuffer}
      padInvalid={pad.padInvalid}
      previewError={v.previewError}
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

function buildTimelineStrip(v: ModelViewBindings): TimelineStripProps {
  return {
    features: v.features,
    rollback: v.rollback,
    selectedFeatureId: v.selectedFeatureId,
    featureStatuses: v.featureStatuses,
    onSelect: v.onSelectFeature,
    onEdit: v.onEditFeature,
    onSuppress: v.onSuppress,
    onRollbackAfter: v.onRollbackAfter,
    onMove: v.onMove,
  };
}

function selectionBarShown(v: ModelViewBindings): boolean {
  return (
    v.filterVisible &&
    v.draft === null &&
    !v.revolve.open &&
    !v.moveGizmo.open &&
    !v.hole.open &&
    v.fillet.draft === null
  );
}

/** Renders model chrome and packs the public ModelWorkspace view object. */
export function buildModelWorkspaceView(
  v: ModelViewBindings,
): Omit<ModelWorkspace, 'toolSessions'> {
  const barVisible = selectionBarShown(v);
  return {
    solids: v.solids,
    toolPreview: v.toolPreview,
    selectedSolids: v.selectedSolids,
    setSelectedSolids: v.setSelectedSolids,
    hoveredSolids: v.hoveredSolids,
    setHoveredSolids: v.setHoveredSolids,
    appMode: v.appMode,
    setAppMode: v.setAppMode,
    renderChrome: createModelChromeRenderer(v),
    renderRevolveChrome: v.revolve.renderPanel,
    renderMovePanel: createMovePanelRenderer(v),
    renderHolePanel: createHolePanelRenderer(v),
    renderFilletPanel: createFilletPanelRenderer(v),
    renderSelectLayer: createSelectLayerRenderer(v),
    timeline: buildTimelineStrip(v),
    draft: v.draft,
    openSketch: v.openSketch,
    canApplyExtrude: v.canApply,
    updateExtrudeDraft: v.updateDraft,
    applyExtrude: v.applyDraft,
    extrudeOpen: v.draft !== null,
    extrudeToolActive: v.draft !== null,
    extrudeProfileHint: v.extrudeProfileHint,
    revolveProfileHint: v.revolveProfileHint,
    cancelExtrude: v.cancelDraft,
    revolveDraft: v.revolve.draft,
    revolveOpen: v.revolve.open,
    canApplyRevolve: v.revolve.canApply,
    hasRevolveProfile: v.hasRevolveProfile,
    onRevolveTap: v.onRevolveTap,
    updateRevolveDraft: v.revolve.updateDraft,
    applyRevolve: v.revolve.applyDraft,
    cancelRevolve: v.revolve.cancelDraft,
    fillet: v.fillet,
    canFillet: v.canFillet,
    onFilletTap: v.onFilletTap,
    onChamferTap: v.onChamferTap,
    moveGizmo: v.moveGizmo,
    booleanSession: v.booleanSession,
    bindMoveFieldOpener: v.bindMoveFieldOpener,
    selectionBarVisible: barVisible,
    selectionBar: (
      <ModelSelectionBar
        visible={barVisible}
        mode={v.selectMode}
        xray={v.xray}
        multi={v.multi}
        onMode={v.onSelectMode}
        onToggleXray={v.onToggleXray}
        onToggleMulti={v.onToggleMulti}
      />
    ),
    filters: v.filters,
    selectMode: v.selectMode,
    xray: v.xray,
    multi: v.multi,
    onSelectMode: v.onSelectMode,
    onToggleBodyMode: v.onToggleBodyMode,
    onToggleXray: v.onToggleXray,
    onToggleMulti: v.onToggleMulti,
    onExtrudeTap: v.onExtrudeTap,
    onExtrudeSvgSketch: v.onExtrudeSvgSketch,
    hasExtrudeProfile: v.hasExtrudeProfile,
    canHole: v.canHole,
    onHoleTap: v.onHoleTap,
    holeOpen: v.hole.open,
    hole: v.hole,
    kernelStatus: v.kernelStatus,
    kernelError: v.kernelError,
    builtMeshes: v.builtMeshes,
    lastRebuild: v.lastRebuild,
    onRetryKernel: v.onRetryKernel,
  };
}
