import type { ReactElement } from 'react';
import { FeaturesPanel } from '../model';
import { NumberPad } from '../numberpad';
import { AxisTriad, CanvasOverlays, OffAxisSketchOverlay, SketchCanvas } from '../overlays';
import {
  BlockedMovePrompt,
  CanvasContextMenu,
  CommandSearch,
  FilesMenu,
  LeaveAppDialog,
  LeaveToolDialog,
  SettingsMenu,
  ShowMenu,
  SnapMenu,
  ToolPill,
  ToolPopup,
} from '../popups';
import { BottomTabs, LeftRail, RailPullTabs, RailSliders, RightRail, StatusPill } from '../rails';
import '../rails/rails.css';
import { AppShell } from './AppShell';
import type { ActiveToolPanelProps, SketchScreenProps } from './sketchScreenTypes';

export type {
  ActiveToolPanelProps,
  MoveUiChromeState,
  SketchScreenProps,
} from './sketchScreenTypes';

function renderActivePopup(
  panel: ActiveToolPanelProps | null,
  numberPad: SketchScreenProps['numberPad'],
  popupCollapsed: boolean | undefined,
  onExpandPopup: (() => void) | undefined,
): ReactElement | null {
  if (!panel) {
    return null;
  }
  if (popupCollapsed) {
    return (
      <ToolPill
        title={panel.title}
        readyToApply={panel.readyToApply}
        applyDisabled={panel.overConstraint !== undefined}
        onApply={panel.onApply}
        onCancel={panel.onCancel}
        onExpand={onExpandPopup ?? (() => undefined)}
      />
    );
  }
  return (
    <ToolPopup
      title={panel.title}
      params={panel.params}
      paramValues={panel.paramValues}
      readyToApply={panel.readyToApply}
      editingFieldKey={numberPad.state?.fieldKey ?? null}
      editingBuffer={numberPad.state?.buffer ?? ''}
      displayUnit={panel.displayUnit}
      displayPrecision={panel.displayPrecision}
      picks={panel.picks}
      constrainGrid={panel.constrainGrid}
      overConstraint={panel.overConstraint}
      readOnlyFieldKeys={panel.readOnlyFieldKeys}
      showKeypadButton={numberPad.showToggleButton}
      padVisible={numberPad.visible}
      onTogglePad={numberPad.onToggleVisible}
      onApply={panel.onApply}
      onCancel={panel.onCancel}
      onOpenField={panel.onOpenField}
      onSelectOption={panel.onSelectOption}
      onPadKey={numberPad.onKey}
      onPadNext={numberPad.onNext}
      onPadDone={numberPad.onDone}
    />
  );
}

function renderSnapMenu(props: SketchScreenProps): ReactElement {
  return (
    <SnapMenu
      enabled={props.snapSettings.enabled}
      gridSizeMm={props.snapSettings.gridSizeMm}
      types={props.snapSettings.types}
      editingGridSize={props.numberPad.state?.fieldKey === 'snapGridSize'}
      gridSizeBuffer={props.numberPad.state?.buffer ?? ''}
      showKeypadButton={props.numberPad.showToggleButton}
      padVisible={props.numberPad.visible}
      onTogglePad={props.numberPad.onToggleVisible}
      onPadKey={props.numberPad.onKey}
      onPadNext={props.numberPad.onNext}
      onPadDone={props.numberPad.onDone}
      onToggleMaster={props.onToggleSnapMaster}
      onToggleType={props.onToggleSnapType}
      onEditGridSize={props.onEditSnapGridSize}
    />
  );
}

function renderOpenMenuPanel(props: SketchScreenProps): ReactElement | null {
  if (props.openMenu === 'snap') {
    return renderSnapMenu(props);
  }
  if (props.openMenu === 'show') {
    return (
      <ShowMenu
        showSketchDimensions={props.showSketchDimensions}
        constraintIconsVisible={props.constraintIconsVisible}
        onToggleShowSketchDimensions={props.onToggleShowSketchDimensions}
        onToggleConstraintIcons={props.onToggleConstraintIcons}
      />
    );
  }
  if (props.openMenu === 'settings') {
    return (
      <SettingsMenu
        {...props.fileMenu}
        projectName={props.projectName}
        menuTransparency={props.menuTransparency}
        onChangeMenuTransparency={props.onChangeMenuTransparency}
      />
    );
  }
  if (props.openMenu === 'files') {
    return <FilesMenu {...props.fileMenu} projectName={props.projectName} />;
  }
  if (props.openMenu === 'features' && props.timeline) {
    return (
      <FeaturesPanel
        {...props.timeline}
        outlinerOpen={props.outlinerOpen ?? false}
        onToggleOutliner={props.onToggleOutliner}
        onClose={props.onCloseFeaturesPanel}
      />
    );
  }
  if (props.openMenu === 'command-search' && props.commandSearch) {
    return <CommandSearch {...props.commandSearch} />;
  }
  if (props.openMenu === 'canvas-context' && props.contextMenuPos) {
    return (
      <>
        {renderActivePopup(
          props.activeToolPanel,
          props.numberPad,
          props.popupCollapsed,
          props.onExpandPopup,
        )}
        <CanvasContextMenu
          position={props.contextMenuPos}
          viewport={props.viewport}
          canUndo={props.canUndo}
          canRedo={props.canRedo}
          hasActiveTool={
            props.activeToolId !== null || Boolean(props.extrudeOpen) || Boolean(props.moveUi?.open)
          }
          onUndo={props.onUndo}
          onRedo={props.onRedo}
          onFitAll={props.onFitAll ?? (() => undefined)}
          onLeaveTool={props.onSelectIdle}
          onClose={props.onCloseContextMenu ?? (() => undefined)}
          contextActions={props.contextActions}
        />
      </>
    );
  }
  if (props.openMenu !== 'none') {
    return null;
  }
  return renderActivePopup(
    props.activeToolPanel,
    props.numberPad,
    props.popupCollapsed,
    props.onExpandPopup,
  );
}

function SketchScreenSideControls(props: SketchScreenProps): ReactElement {
  return (
    <>
      <RailSliders
        sizeScale={props.sizeScale}
        snapStrengthPx={props.snapStrengthPx}
        showSize={props.openMenu !== 'features' && props.openMenu !== 'snap'}
        showStr={
          !(props.outlinerOpen ?? false) &&
          props.openMenu !== 'show' &&
          props.openMenu !== 'settings' &&
          props.openMenu !== 'files'
        }
        onChangeSize={props.onChangeSizeScale}
        onChangeStr={props.onChangeSnapStrengthPx}
        onButtonHint={props.onButtonHint}
      />
      <RailPullTabs
        featuresOpen={props.openMenu === 'features'}
        outlinerOpen={props.outlinerOpen ?? false}
        onToggleFeatures={props.onToggleFeaturesPanel}
        onToggleOutliner={props.onToggleOutliner}
        onButtonHint={props.onButtonHint}
      />
    </>
  );
}

function SketchScreenChrome(props: SketchScreenProps): ReactElement {
  return (
    <>
      <AxisTriad />
      <StatusPill
        projectName={props.projectName}
        contextName={props.contextName}
        uiMode={props.uiMode}
        viewMode={props.viewMode}
        viewLabel={props.viewLabel}
        lockedFace={props.lockedFace}
        activeToolLabel={props.activeToolLabel}
        extrudeOpen={props.extrudeOpen}
        moveOpen={props.moveUi?.open}
        moveHint={props.moveUi?.hint}
        hint={props.hint}
        toast={props.toast}
        hoverHint={props.buttonHint}
        kernelStatus={props.kernelStatus}
        kernelError={props.kernelError}
      />
      <LeftRail
        uiMode={props.uiMode}
        tools={props.leftTools}
        constraintIconsVisible={props.constraintIconsVisible}
        constraintIconsForcedOn={props.constraintIconsForcedOn}
        canExtrude={props.canExtrude}
        extrudeOpen={props.extrudeOpen ?? false}
        featuresOpen={props.openMenu === 'features'}
        onSelectModeSketch={props.onSelectModeSketch}
        onSelectModePart={props.onSelectModePart}
        onSelectTool={props.onSelectTool}
        onToggleConstraintIcons={props.onToggleConstraintIcons}
        onConstruct={props.onConstruct}
        constructActive={props.constructActive}
        onExtrudeTap={props.onExtrudeTap}
        onToggleFeatures={props.onToggleFeaturesPanel}
        onButtonHint={props.onButtonHint}
      />
      <RightRail
        uiMode={props.uiMode}
        activeToolId={props.activeToolId}
        extrudeOpen={props.extrudeOpen ?? false}
        snapEnabled={props.snapSettings.enabled}
        snapMenuOpen={props.openMenu === 'snap'}
        showMenuOpen={props.openMenu === 'show'}
        settingsMenuOpen={props.openMenu === 'settings'}
        canUndo={props.canUndo}
        canRedo={props.canRedo}
        onSelectIdle={props.onSelectIdle}
        onSelectTool={props.onSelectTool}
        onToggleSnapMenu={props.onToggleSnapMenu}
        onToggleShowMenu={props.onToggleShowMenu}
        onUndo={props.onUndo}
        onRedo={props.onRedo}
        onToggleSettingsMenu={props.onToggleSettingsMenu}
        onMeasure={props.onMeasure}
        measureActive={props.measureActive}
        onMove={props.moveUi?.onMove}
        moveActive={props.moveUi?.open}
        canMove={props.moveUi?.canMove}
        onButtonHint={props.onButtonHint}
      />
      <SketchScreenSideControls {...props} />
      <BottomTabs
        tabs={props.bottomTabs}
        projectName={props.projectName}
        newSketchOpen={props.openMenu === 'new-sketch'}
        filesMenuOpen={props.openMenu === 'files'}
        onSelectTab={props.onSelectBottomTab}
        onAddSketch={props.onAddSketch}
        onToggleFilesMenu={props.onToggleFilesMenu}
        onButtonHint={props.onButtonHint}
        cursorReadout={props.cursorReadout}
      />
    </>
  );
}

/** Composes the main UI v2 screen inside AppShell. */
export function SketchScreen(props: SketchScreenProps): ReactElement {
  return (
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
          <SketchCanvas
            scene={props.scene}
            visible={props.viewMode === 'sketch'}
            nodeSizeScale={props.sizeScale}
          />
          <OffAxisSketchOverlay
            visible={props.viewMode === '3d-view'}
            leaders={props.scene.dimensionLeaders}
            openEndBadges={props.overlays.openEndBadges}
            snap={props.scene.snap}
            blockedDrag={props.scene.blockedDrag}
            nodeSizeScale={props.sizeScale}
          />
          {props.canvasInteractionLayer}
        </>
      }
    >
      <CanvasOverlays
        {...props.overlays}
        editingFieldKey={props.numberPad.state?.fieldKey ?? null}
        editingBuffer={props.numberPad.state?.buffer ?? ''}
        onTapField={props.onOpenCanvasField}
        onTapDimensionValue={props.onTapDimensionValue}
        onToggleDimensionLock={props.onToggleDimensionLock}
        onTapConstraintIcon={props.onTapConstraintIcon}
        onDeleteSelectedConstraint={props.onDeleteSelectedConstraint}
        onSwapSelectedConstraint={props.onSwapSelectedConstraint}
      />
      <SketchScreenChrome {...props} />
      {renderOpenMenuPanel(props)}
      {props.numberPad.state && props.numberPad.visible ? (
        <NumberPad
          state={props.numberPad.state}
          hasNextField={props.numberPad.hasNextField}
          onKey={props.numberPad.onKey}
          onNext={props.numberPad.onNext}
          onDone={props.numberPad.onDone}
        />
      ) : null}
      {props.blockedMovePrompt ? <BlockedMovePrompt {...props.blockedMovePrompt} /> : null}
      <LeaveToolDialog {...props.leaveToolPrompt} />
      <LeaveAppDialog {...props.leaveAppPrompt} />
      {props.extraChildren}
    </AppShell>
  );
}
