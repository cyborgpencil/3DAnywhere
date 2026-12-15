import {
  isIdentityScale,
  isZeroVec3Deg,
  type CameraState,
  type DisplayUnit,
  type Feature,
  type NodeId,
  type RollbackTarget,
} from '@3da/core';
import type { RebuildResult } from '@3da/kernel';
import type { ModelSelectionRef, ToolPreviewSpec, WorldSolidMesh } from '@3da/render';
import type { BodyMeshView } from './rebuildController';
import type {
  ExtrudeFilterOptionAvailability,
  ExtrudePickedChip,
  ExtrudeSelectionFilterKind,
  ExtrudeSketchOption,
  MoveFieldKey,
  NumberPadKey,
  SelectionBarMode,
  SelectionFilterState,
  TimelineFeatureStatus,
} from '@3da/ui';
import type { ReactElement } from 'react';
import type { ExtrudeDraft } from '../../../features/extrude/src/index';
import type { ExtrudeHandleBinding } from './ExtrudeHandleChrome';
import type { ExtrudeRegionPickBinding } from './extrudeRegionPick';
import type { HoleFieldKey } from '../../../features/hole/src/index';
import type { HoleSession } from '../hole/useHoleSession';
import type { BridgeSession } from '../bridge/useBridgeSession';
import { buildExtrudeAndRevolveState } from './modelWorkspaceViewHelpers';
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
import { buildTimelineStripProps, selectionBarShown } from './modelPartActions';
import {
  applySolidHits,
  buildSelectLayerEvents,
  selectLayerFilters,
  type SelectLayerOptions,
} from './modelSelectLayerHelpers';
import type { BooleanSession } from '../boolean/useBooleanSession';
import type { RevolvePadBindings, RevolveSession } from '../revolve/useRevolveSession';
import type { MoveGizmoSession } from './useMoveGizmoSession';
import type { ModelWorkspace } from './useModelWorkspace';
import { RefSnapOverlayHost } from '../snap/RefSnapOverlayHost';

export { applySolidHits, type SelectLayerOptions };

type PadBindingsBase<K extends string> = {
  readonly editingFieldKey: string | null;
  readonly editingBuffer: string;
  readonly padInvalid: boolean;
  readonly showKeypadButton?: boolean | undefined;
  readonly padVisible?: boolean | undefined;
  readonly onTogglePad?: (() => void) | undefined;
  readonly onOpenField: (key: K) => void;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
  readonly onApplyWithPad: () => void;
  readonly onCancelWithPad: () => void;
};

export type MovePadBindings = PadBindingsBase<MoveFieldKey>;
export type ExtrudePadBindings = PadBindingsBase<'extrude-distance' | 'extrude-thickness'>;
export type HolePadBindings = PadBindingsBase<HoleFieldKey>;
export type FilletPadBindings = PadBindingsBase<FilletFieldKey>;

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
  readonly extrudeSketchOptions?: readonly ExtrudeSketchOption[] | undefined;
  readonly onSelectExtrudeSketch?: ((sketchId: string) => void) | undefined;
  readonly extrudePickFilter?: ExtrudeSelectionFilterKind | undefined;
  readonly extrudeFilterAvailability?:
    | Readonly<Partial<Record<ExtrudeSelectionFilterKind, ExtrudeFilterOptionAvailability>>>
    | undefined;
  readonly onExtrudePickFilter?: ((filter: ExtrudeSelectionFilterKind) => void) | undefined;
  readonly extrudePickedSummary?: string | undefined;
  readonly extrudePickedChips?: readonly ExtrudePickedChip[] | undefined;
  readonly onRemoveExtrudePickedChip?: ((id: string) => void) | undefined;
  readonly extrudeTargetBodyOptions?:
    readonly { readonly id: string; readonly label: string }[] | undefined;
  readonly extrudeSelectedTargetBodyId?: string | undefined;
  readonly onSelectExtrudeTargetBody?: ((bodyId: string) => void) | undefined;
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
  readonly onSetRollback: (rollback: RollbackTarget) => void;
  readonly onMove: (id: NodeId, direction: -1 | 1) => void;
  readonly selectEnabled: boolean;
  readonly multi: boolean;
  readonly camera: CameraState;
  readonly getCamera?: (() => CameraState) | undefined;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly solids: readonly WorldSolidMesh[];
  readonly allSolids: readonly WorldSolidMesh[];
  readonly toolPreview: ToolPreviewSpec | null;
  readonly committedSolids: readonly WorldSolidMesh[];
  readonly baseMeshes: readonly BodyMeshView[];
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly hoveredSolids: readonly ModelSelectionRef[];
  readonly setHoveredSolids: (next: ModelSelectionRef[]) => void;
  readonly viewportClearSeq: number;
  readonly notifyViewportClear: () => void;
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
  readonly snapEnabled?: boolean | undefined;
  readonly canHole: boolean;
  readonly onHoleTap: () => void;
  readonly hole: HoleSession;
  readonly bridge: BridgeSession;
  readonly onBridgeTap: () => void;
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
      sketchOptions={v.extrudeSketchOptions}
      onSelectSketch={v.onSelectExtrudeSketch}
      pickFilter={v.extrudePickFilter}
      filterAvailability={v.extrudeFilterAvailability}
      onPickFilter={v.onExtrudePickFilter}
      pickedSummary={v.extrudePickedSummary}
      pickedChips={v.extrudePickedChips}
      onRemovePickedChip={v.onRemoveExtrudePickedChip}
      targetBodyOptions={v.extrudeTargetBodyOptions}
      selectedTargetBodyId={v.extrudeSelectedTargetBodyId}
      onSelectTargetBody={v.onSelectExtrudeTargetBody}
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
        const needsTarget = value === 'add' || value === 'cut' || value === 'intersect';
        const seedTarget =
          needsTarget && (v.draft?.targetBodyIds.length ?? 0) === 0 && v.extrudeSelectedTargetBodyId
            ? { targetBodyIds: [v.extrudeSelectedTargetBodyId] }
            : {};
        v.updateDraft({ operation: value, ...seedTarget });
      }}
      onApply={pad.onApplyWithPad}
      onCancel={pad.onCancelWithPad}
    />
  );
}

function selectLayerSolids(
  v: ModelViewBindings,
  pickingModal: boolean,
  newSketchPick: SelectLayerOptions['newSketchPick'] | undefined,
) {
  if (newSketchPick) {
    return v.solids
      .filter((s) => !s.preview)
      .map((m) => ({
        handleId: m.handleId,
        featureId: m.featureId,
        mesh: m.mesh,
      }));
  }
  return pickingModal ? v.committedSolids : v.solids;
}

function canDoubleClickModelBody(
  v: ModelViewBindings,
  pickingModal: boolean,
  options?: SelectLayerOptions,
): boolean {
  const noPanel =
    v.draft === null &&
    !v.revolve.open &&
    !v.moveGizmo.open &&
    !v.hole.open &&
    !v.bridge.open &&
    v.fillet.draft === null &&
    !pickingModal;
  return noPanel && !options?.measureActive && (options?.allowBodyDoubleClick ?? true);
}

function renderSelectLayerContent(
  v: ModelViewBindings,
  options: SelectLayerOptions | undefined,
  pickingForBoolean: boolean,
): ReactElement {
  const { splitPick, edgePick } = options ?? {};
  const extrudeFilter =
    v.draft !== null && (v.draft.pickFilter === 'bodies' || v.draft.pickFilter === 'faces')
      ? v.draft.pickFilter
      : undefined;
  const pickingModal = pickingForBoolean || splitPick !== undefined || edgePick !== undefined;
  const pickSolids = pickingModal ? v.committedSolids : v.solids;
  const canDoubleClickBody = canDoubleClickModelBody(v, pickingModal, options);
  const events = buildSelectLayerEvents({
    draft: v.draft,
    updateDraft: v.updateDraft,
    booleanSession: v.booleanSession,
    setSelectedSolids: v.setSelectedSolids,
    setHoveredSolids: v.setHoveredSolids,
    onViewportClear: v.notifyViewportClear,
    options,
    pickSolids,
    onDoubleClickBody: canDoubleClickBody ? (options?.onEditFeature ?? v.onEditFeature) : undefined,
  });
  return (
    <>
      <ModelSelectChrome
        selectEnabled={v.selectEnabled}
        suppressed={options?.suppressed ?? false}
        selectToolKind={options?.selectToolKind}
        selectModifierOp={options?.selectModifierOp}
        paintRadiusPx={options?.paintRadiusPx}
        pick={options?.pick}
        isTouch={options?.isTouch}
        touchTolerancePx={options?.touchTolerancePx}
        snapEnabled={options?.snapEnabled ?? v.snapEnabled}
        measureActive={options?.measureActive}
        onMeasureHover={options?.onMeasureHover}
        onMeasurePick={options?.onMeasurePick}
        alignActive={options?.alignActive}
        onAlignHover={options?.onAlignHover}
        onAlignPick={options?.onAlignPick}
        onLongPress={options?.onLongPress}
        newSketchPick={options?.newSketchPick}
        moveGizmo={v.moveGizmo}
        extrudeHandle={v.extrudeHandle}
        extrudeRegionPick={v.extrudeRegionPick}
        hole={v.hole}
        bridge={v.bridge}
        filletActive={v.fillet.draft !== null}
        filletDraft={v.fillet.draft}
        revolveDraft={v.revolve.open ? v.revolve.draft : null}
        onFilletHoverEdge={v.fillet.onHoverEdge}
        onFilletPickEdge={v.fillet.onPickEdge}
        multi={pickingModal ? false : v.multi}
        camera={v.camera}
        getCamera={v.getCamera}
        viewport={v.viewport}
        solids={selectLayerSolids(v, pickingModal, options?.newSketchPick)}
        baseMeshes={v.baseMeshes}
        features={v.features}
        featureReports={v.lastRebuild?.featureReports}
        filters={selectLayerFilters(
          pickingForBoolean,
          splitPick,
          edgePick,
          extrudeFilter,
          v.filters,
        )}
        displayUnit={v.displayUnit}
        displayPrecision={v.displayPrecision}
        {...events}
      />
      <RefSnapOverlayHost camera={v.camera} viewport={v.viewport} />
    </>
  );
}

function createSelectLayerRenderer(v: ModelViewBindings) {
  const pickingForBoolean = v.booleanSession.open;
  return (options?: SelectLayerOptions): ReactElement =>
    renderSelectLayerContent(v, options, pickingForBoolean);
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
        !v.moveGizmo.noSelection &&
        !v.moveGizmo.nonUniformCommitBlocked &&
        (Math.hypot(v.moveGizmo.deltaMm.x, v.moveGizmo.deltaMm.y, v.moveGizmo.deltaMm.z) > 1e-6 ||
          !isZeroVec3Deg(v.moveGizmo.rotationDeg) ||
          !isIdentityScale(v.moveGizmo.scale))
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

/**
 * X-ray turns on by itself while a tool preview or the Move gizmo is open, so geometry behind
 * faces is visible while editing; the user's own X-ray choice is left alone (2026-12-08).
 */
function resolveEditingXray(v: ModelViewBindings): boolean {
  return !v.xray && (v.toolPreview !== null || v.moveGizmo.open);
}

function buildSelectionBar(
  v: ModelViewBindings,
  visible: boolean,
  editingXray: boolean,
): ReactElement {
  return (
    <ModelSelectionBar
      visible={visible}
      mode={v.selectMode}
      xray={v.xray}
      xrayAuto={editingXray}
      multi={v.multi}
      onMode={v.onSelectMode}
      onToggleXray={v.onToggleXray}
      onToggleMulti={v.onToggleMulti}
    />
  );
}

/** Renders model chrome and packs the public ModelWorkspace view object. */
export function buildModelWorkspaceView(
  v: ModelViewBindings,
): Omit<ModelWorkspace, 'toolSessions'> {
  const barVisible = selectionBarShown(v);
  const editingXray = resolveEditingXray(v);
  return {
    displayUnit: v.displayUnit,
    displayPrecision: v.displayPrecision,
    solids: v.solids,
    allSolids: v.allSolids,
    toolPreview: v.toolPreview,
    selectedSolids: v.selectedSolids,
    setSelectedSolids: v.setSelectedSolids,
    viewportClearSeq: v.viewportClearSeq,
    hoveredSolids: v.hoveredSolids,
    setHoveredSolids: v.setHoveredSolids,
    appMode: v.appMode,
    setAppMode: v.setAppMode,
    renderChrome: createModelChromeRenderer(v),
    renderRevolveChrome: v.revolve.renderPanel,
    renderMovePanel: createMovePanelRenderer(v),
    renderHolePanel: createHolePanelRenderer(v),
    renderBridgePanel: v.bridge.renderPanel,
    renderFilletPanel: createFilletPanelRenderer(v),
    renderSelectLayer: createSelectLayerRenderer(v),
    timeline: buildTimelineStripProps(v),
    onClearSelectedFeature: () => {
      v.onSelectFeature(null);
    },
    ...buildExtrudeAndRevolveState(v),
    fillet: v.fillet,
    canFillet: v.canFillet,
    onFilletTap: v.onFilletTap,
    onChamferTap: v.onChamferTap,
    moveGizmo: v.moveGizmo,
    booleanSession: v.booleanSession,
    bindMoveFieldOpener: v.bindMoveFieldOpener,
    selectionBarVisible: barVisible,
    selectionBar: buildSelectionBar(v, barVisible || (v.filterVisible && editingXray), editingXray),
    filters: editingXray ? { ...v.filters, xray: true } : v.filters,
    selectMode: v.selectMode,
    xray: v.xray,
    editingXray,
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
    bridge: v.bridge,
    onBridgeTap: v.onBridgeTap,
    kernelStatus: v.kernelStatus,
    kernelError: v.kernelError,
    builtMeshes: v.builtMeshes,
    lastRebuild: v.lastRebuild,
    onRetryKernel: v.onRetryKernel,
  };
}
