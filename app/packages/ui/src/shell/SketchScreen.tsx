import type { ReactElement } from 'react';
import {
  AxisTriad,
  CanvasOverlays,
  LongPressRing,
  OffAxisSketchOverlay,
  SketchCanvas,
} from '../overlays';
import { FeatureRepickBanner } from '../model';
import { SelectOptionsHostProvider } from '../model/selectOptionsHost';
import { BottomTabs, LeftRail, RailPullTabs, RailSliders, RightRail, StatusPill } from '../rails';
import '../rails/rails.css';
import { AppShell } from './AppShell';
import { LiveAnnouncer } from './LiveAnnouncer';
import type { SketchScreenProps } from './sketchScreenTypes';

export type {
  ActiveToolPanelProps,
  ContextMenuAnchor,
  MoveUiChromeState,
  SketchScreenProps,
} from './sketchScreenTypes';

function SketchScreenSideControls(props: SketchScreenProps): ReactElement {
  return (
    <>
      <RailSliders
        binding={props.rightSlider}
        snapStrengthPx={props.snapStrengthPx}
        showRight={
          props.uiMode !== 'electronics' &&
          !(props.outlinerOpen ?? false) &&
          !(props.uiMode === 'part' && Boolean(props.measureActive)) &&
          !(props.uiMode === 'part' && Boolean(props.alignActive)) &&
          !(props.arrayActive ?? false) &&
          props.openMenu !== 'show' &&
          props.openMenu !== 'settings' &&
          props.openMenu !== 'files' &&
          props.openMenu !== 'snap'
        }
        onChangeStr={props.onChangeSnapStrengthPx}
        onButtonHint={props.onButtonHint}
      />
      <RailPullTabs
        featuresOpen={props.openMenu === 'features'}
        outlinerOpen={props.outlinerOpen ?? false}
        hideRight={props.openMenu === 'snap'}
        onToggleFeatures={props.onToggleFeaturesPanel}
        onToggleOutliner={props.onToggleOutliner}
        onButtonHint={props.onButtonHint}
      />
    </>
  );
}

function renderStatusPill(props: SketchScreenProps): ReactElement {
  return (
    <StatusPill
      projectName={props.projectName}
      contextName={props.contextName}
      uiMode={props.uiMode}
      viewMode={props.viewMode}
      viewLabel={props.viewLabel}
      imperativeViewLabel={props.imperativeViewLabel}
      lockedFace={props.lockedFace}
      activeToolLabel={props.activeToolLabel}
      activeSessionPill={props.activeSessionPill}
      splineHint={props.splineHint}
      ellipseHint={props.ellipseHint}
      extrudeOpen={props.extrudeToolActive ?? props.extrudeOpen}
      extrudeProfileHint={props.extrudeProfileHint}
      revolveProfileHint={props.revolveProfileHint}
      revolveOpen={props.revolveOpen}
      booleanOpen={props.booleanAction?.active}
      booleanHint={props.booleanHint}
      holeOpen={props.holeOpen}
      filletMode={props.filletMode}
      filletHint={props.filletHint}
      moveOpen={props.moveUi?.open}
      moveHint={props.moveUi?.hint}
      projectOpen={props.projectOpen}
      offsetOpen={props.offsetOpen}
      hatchOpen={props.hatchOpen}
      strokeOutlineOpen={props.strokeOutlineOpen}
      combineRegionsOpen={props.combineRegionsOpen}
      traceOpen={props.traceOpen}
      hint={props.hint}
      toast={props.toast}
      hoverHint={props.buttonHint}
      kernelStatus={props.kernelStatus}
      kernelError={props.kernelError}
      onRetryKernel={props.onRetryKernel}
      editContext={props.editContext}
    />
  );
}

function hasToolPanelOpen(props: SketchScreenProps): boolean {
  const anyPartActionOpen = Boolean(props.partActions?.some((action) => action.active));
  return (
    anyPartActionOpen ||
    Boolean(props.extrudeToolActive ?? props.extrudeOpen) ||
    Boolean(props.revolveOpen) ||
    Boolean(props.booleanAction?.active) ||
    Boolean(props.holeOpen) ||
    props.filletMode != null ||
    Boolean(props.splitOpen) ||
    Boolean(props.projectOpen) ||
    Boolean(props.offsetOpen) ||
    Boolean(props.hatchOpen) ||
    Boolean(props.strokeOutlineOpen) ||
    Boolean(props.combineRegionsOpen) ||
    Boolean(props.traceOpen) ||
    Boolean(props.constructActive) ||
    Boolean(props.alignActive) ||
    Boolean(props.toolPanelOpen)
  );
}

function moveRailProps(moveUi: SketchScreenProps['moveUi']) {
  return {
    onMove: moveUi?.onMove,
    moveActive: moveUi?.open,
    canMove: moveUi?.canMove,
    activeTransformMode: moveUi?.open ? (moveUi.mode ?? 'move') : null,
    onRotate: moveUi?.onRotate,
    canRotate: moveUi?.canRotate,
    onScale: moveUi?.onScale,
    canScale: moveUi?.canScale,
  };
}

function rightRailExtraProps(props: SketchScreenProps) {
  return {
    onMeasure: props.onMeasure,
    measureActive: props.measureActive,
    measureTooltip: props.measureTooltip,
    onAlign: props.onAlign,
    alignActive: props.alignActive,
    canAlign: props.canAlign,
    alignTooltip: props.alignTooltip,
    ...moveRailProps(props.moveUi),
    onArray: props.onArray,
    arrayActive: props.arrayActive,
    onSpline: props.onSpline,
    splineActive: props.splineActive,
  };
}

function SketchScreenRails(props: SketchScreenProps): ReactElement {
  return (
    <>
      <LeftRail
        uiMode={props.uiMode}
        modes={props.modes}
        tools={props.leftTools}
        partActions={props.partActions ?? []}
        partSketchItems={props.partSketchItems}
        partMoreItems={props.partMoreItems}
        blueprints={props.blueprints}
        meshActions={props.meshActions}
        modeActions={props.modeActions}
        shapesItems={props.shapesItems}
        drawConvertItems={props.drawConvertItems}
        constraintIconsVisible={props.constraintIconsVisible}
        constraintIconsForcedOn={props.constraintIconsForcedOn}
        featuresOpen={props.openMenu === 'features'}
        newSketchOpen={props.openMenu === 'new-sketch'}
        onNewSketch={props.onAddSketch}
        sketchPlaneMenu={props.sketchPlaneMenu}
        onSelectMode={props.onSelectMode}
        onSelectModeSketch={props.onSelectModeSketch}
        onSelectModePart={props.onSelectModePart}
        onSelectTool={props.onSelectTool}
        onToggleConstraintIcons={props.onToggleConstraintIcons}
        onConstruct={props.onConstruct}
        constructActive={props.constructActive}
        projectOpen={props.projectOpen}
        onOpenProject={props.onOpenProject}
        offsetOpen={props.offsetOpen}
        onOpenOffset={props.onOpenOffset}
        trimOpen={props.trimOpen}
        onOpenTrim={props.onOpenTrim}
        mirrorOpen={props.mirrorOpen}
        onOpenMirror={props.onOpenMirror}
        hatchOpen={props.hatchOpen}
        onOpenHatch={props.onOpenHatch}
        strokeOutlineOpen={props.strokeOutlineOpen}
        onOpenStrokeOutline={props.onOpenStrokeOutline}
        combineRegionsOpen={props.combineRegionsOpen}
        onOpenCombineRegions={props.onOpenCombineRegions}
        sendSketchOpen={props.sendSketchOpen}
        onOpenSendSketch={props.onOpenSendSketch}
        onToggleFeatures={props.onToggleFeaturesPanel}
        onButtonHint={props.onButtonHint}
      />
      <RightRail
        uiMode={props.uiMode}
        activeToolId={props.activeToolId}
        toolPanelOpen={hasToolPanelOpen(props)}
        snapEnabled={props.snapSettings.enabled}
        snapMenuOpen={props.openMenu === 'snap'}
        showMenuOpen={props.openMenu === 'show'}
        canUndo={props.canUndo}
        canRedo={props.canRedo}
        nextUndoLabel={props.nextUndoLabel}
        nextRedoLabel={props.nextRedoLabel}
        onSelectIdle={props.onSelectIdle}
        onSelectTool={props.onSelectTool}
        onToggleSnapMenu={props.onToggleSnapMenu}
        onToggleShowMenu={props.onToggleShowMenu}
        onUndo={props.onUndo}
        onRedo={props.onRedo}
        {...rightRailExtraProps(props)}
        selectToolKind={props.selectToolKind}
        selectModifierOp={props.selectModifierOp}
        onChangeSelectToolKind={props.onChangeSelectToolKind}
        onChangeSelectModifierOp={props.onChangeSelectModifierOp}
        displayUnit={props.displayUnit ?? props.fileMenu?.displayUnit}
        onToggleUnits={props.onToggleUnits ?? props.fileMenu?.onToggleUnits}
        onButtonHint={props.onButtonHint}
      />
    </>
  );
}

function SketchScreenChrome(props: SketchScreenProps): ReactElement {
  return (
    <>
      {props.uiMode !== 'electronics' ? <AxisTriad /> : null}
      {renderStatusPill(props)}
      <LiveAnnouncer
        uiMode={props.uiMode}
        selectionCount={props.a11ySelectionCount ?? 0}
        toolResult={props.toast}
      />
      {props.featureRepick ? <FeatureRepickBanner {...props.featureRepick} /> : null}
      <SketchScreenRails {...props} />
      <SketchScreenSideControls {...props} />
      <BottomTabs
        tabs={props.bottomTabs}
        projectName={props.projectName}
        newSketchOpen={props.openMenu === 'new-sketch'}
        filesMenuOpen={props.openMenu === 'files'}
        settingsMenuOpen={props.openMenu === 'settings'}
        timeline={props.bottomTimeline}
        onSelectTab={props.onSelectBottomTab}
        onAddSketch={props.onAddSketch}
        onToggleFilesMenu={props.onToggleFilesMenu}
        onToggleSettingsMenu={props.onToggleSettingsMenu}
        onButtonHint={props.onButtonHint}
        cursorReadout={props.cursorReadout}
        cursorReadoutSlot={props.cursorReadoutSlot}
      />
    </>
  );
}

/** Composes the main UI v2 screen inside AppShell. */
export function SketchScreen(props: SketchScreenProps): ReactElement {
  return (
    <SelectOptionsHostProvider>
      <AppShell
        kernelStatus={props.kernelStatus}
        nodeSizeScale={props.sizeScale}
        menuTransparency={props.menuTransparency}
        viewport={props.viewport}
        canvasCursor={props.canvasCursor}
        onPointerDevice={props.onPointerDevice}
        dragBlocked={props.dragBlocked}
        dragBlockerIds={props.dragBlockerIds}
        onCanvasContextMenu={(event) => {
          event.preventDefault();
          const native = event.nativeEvent as MouseEvent & { readonly pointerType?: string };
          if (native.pointerType === 'touch' || native.pointerType === 'pen') return;
          if (!props.onCanvasContextMenu) return;
          const rect = event.currentTarget.getBoundingClientRect();
          props.onCanvasContextMenu({
            x: event.clientX - rect.left,
            y: event.clientY - rect.top,
          });
        }}
        updatePrompt={props.updatePrompt}
        recoveryPrompt={props.recoveryPrompt}
        storageFullBanner={props.storageFullBanner}
        canvasRef={props.canvasRef}
        canvasContent={
          <>
            {props.canvasUnderlay}
            {props.liveSketchSceneSlot ?? (
              <>
                <SketchCanvas
                  scene={props.scene}
                  visible={props.viewMode === 'sketch'}
                  nodeSizeScale={props.sizeScale}
                />
                <OffAxisSketchOverlay
                  visible={props.viewMode === '3d-view'}
                  leaders={props.scene.dimensionLeaders}
                  closedRegionsPx={
                    props.uiMode === 'sketch' || props.uiMode === 'draw'
                      ? props.scene.closedRegionsPx
                      : undefined
                  }
                  openEndBadges={props.overlays.openEndBadges}
                  snap={props.scene.snap}
                  blockedDrag={props.scene.blockedDrag}
                  nodeSizeScale={props.sizeScale}
                />
              </>
            )}
            {props.canvasInteractionLayer}
          </>
        }
      >
        <CanvasOverlays
          {...props.overlays}
          imperativeProjection={props.imperativeCanvasOverlays}
          editingFieldKey={props.numberPad.state?.fieldKey ?? null}
          editingBuffer={props.numberPad.state?.buffer ?? ''}
          onTapField={props.onOpenCanvasField}
          onTapDimensionValue={props.onTapDimensionValue}
          onToggleDimensionLock={props.onToggleDimensionLock}
          onTapConstraintIcon={props.onTapConstraintIcon}
          onDeleteSelectedConstraint={props.onDeleteSelectedConstraint}
          onSwapSelectedConstraint={props.onSwapSelectedConstraint}
        />
        <LongPressRing feedback={props.longPressFeedback ?? null} />
        <SketchScreenChrome {...props} />
        {props.panelOverlays}
        {props.extraChildren}
      </AppShell>
    </SelectOptionsHostProvider>
  );
}
