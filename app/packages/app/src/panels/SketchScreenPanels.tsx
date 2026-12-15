import type { ReactElement } from 'react';
import type { ActiveToolPanelProps, SketchScreenProps } from '@3da/ui';
import { PanelErrorBoundary } from '../errors/PanelErrorBoundary';
import { LazyFeatureActionPopup } from '../model/featurePopup/featurePopupLoader';
import {
  LazyBlockedMovePrompt,
  LazyCanvasContextMenu,
  LazyCommandSearch,
  LazyConfirmFileDialog,
  LazyFeaturesPanel,
  LazyFilesMenu,
  LazyLeaveAppDialog,
  LazyLeaveToolDialog,
  LazyNumberPad,
  LazySettingsMenu,
  LazyShowMenu,
  LazySnapMenu,
  LazyToolPill,
  LazyToolPopup,
} from './LazyPanels';

export type SketchScreenPanelsProps = Omit<
  SketchScreenProps,
  | 'canvasRef'
  | 'updatePrompt'
  | 'recoveryPrompt'
  | 'storageFullBanner'
  | 'extraChildren'
  | 'panelOverlays'
> & {
  readonly onFlushAutosave?: (() => Promise<void> | void) | undefined;
};

function renderActivePopup(
  panel: ActiveToolPanelProps | null,
  numberPad: SketchScreenPanelsProps['numberPad'],
  popupCollapsed: boolean | undefined,
  onExpandPopup: (() => void) | undefined,
): ReactElement | null {
  if (!panel) {
    return null;
  }
  if (popupCollapsed) {
    return (
      <LazyToolPill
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
    <LazyToolPopup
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

function renderSnapMenu(props: SketchScreenPanelsProps): ReactElement {
  return (
    <LazySnapMenu
      enabled={props.snapSettings.enabled}
      gridSizeMm={props.snapSettings.gridSizeMm}
      displayUnit={props.displayUnit ?? props.fileMenu?.displayUnit ?? 'mm'}
      displayPrecision={props.displayPrecision}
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
      onClose={props.onCloseFeaturesPanel}
    />
  );
}

function renderCanvasContextOverlay(props: SketchScreenPanelsProps): ReactElement | null {
  if (!props.contextMenuPos) {
    return null;
  }
  return (
    <>
      {renderActivePopup(
        props.activeToolPanel,
        props.numberPad,
        props.popupCollapsed,
        props.onExpandPopup,
      )}
      <LazyCanvasContextMenu
        position={props.contextMenuPos}
        viewport={props.viewport}
        coarse={props.contextMenuPos.coarse}
        canUndo={props.canUndo}
        canRedo={props.canRedo}
        hasActiveTool={
          props.activeToolId !== null ||
          Boolean(props.extrudeOpen) ||
          Boolean(props.revolveOpen) ||
          Boolean(props.booleanAction?.active) ||
          Boolean(props.moveUi?.open)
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

function renderOpenMenuPanel(props: SketchScreenPanelsProps): ReactElement | null {
  if (props.openMenu === 'snap') {
    return renderSnapMenu(props);
  }
  if (props.openMenu === 'show') {
    return (
      <LazyShowMenu
        showSketchDimensions={props.showSketchDimensions}
        constraintIconsVisible={props.constraintIconsVisible}
        onToggleShowSketchDimensions={props.onToggleShowSketchDimensions}
        onToggleConstraintIcons={props.onToggleConstraintIcons}
        onClose={props.onCloseFeaturesPanel}
      />
    );
  }
  if (props.openMenu === 'settings') {
    return (
      <LazySettingsMenu
        {...props.fileMenu}
        projectName={props.projectName}
        menuTransparency={props.menuTransparency}
        onChangeMenuTransparency={props.onChangeMenuTransparency}
        navigationPrefs={props.navigationPrefs}
        onChangeNavigationPrefs={props.onChangeNavigationPrefs}
        onClose={props.onCloseFeaturesPanel}
      />
    );
  }
  if (props.openMenu === 'files') {
    return (
      <LazyFilesMenu
        {...props.fileMenu}
        projectName={props.projectName}
        onClose={props.onCloseFeaturesPanel}
      />
    );
  }
  if (props.openMenu === 'features' && props.timeline) {
    return (
      <LazyFeaturesPanel
        {...props.timeline}
        componentName={props.activeComponentName}
        sketchLayers={props.sketchLayers}
        outlinerOpen={props.outlinerOpen ?? false}
        onToggleOutliner={props.onToggleOutliner}
        onClose={props.onCloseFeaturesPanel}
        escapeCloses={
          !(
            Boolean(props.extrudeOpen) ||
            Boolean(props.revolveOpen) ||
            Boolean(props.booleanAction?.active) ||
            Boolean(props.moveUi?.open)
          )
        }
      />
    );
  }
  if (props.openMenu === 'command-search' && props.commandSearch) {
    return <LazyCommandSearch {...props.commandSearch} />;
  }
  if (props.openMenu === 'canvas-context') {
    return renderCanvasContextOverlay(props);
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

/** Lazy-loaded overlays for SketchScreen menus, tool popups, number pad, and confirm dialogs. */
export function SketchScreenPanels(props: SketchScreenPanelsProps): ReactElement {
  const flush = props.onFlushAutosave;
  const openMenuNode = renderOpenMenuPanel(props);
  return (
    <>
      {props.openMenu !== 'none' && openMenuNode ? (
        <PanelErrorBoundary
          boundaryId="menu-panel"
          panelLabel="Menu panel"
          placement="panel"
          modeLabel={props.uiMode}
          onFlushAutosave={flush}
          onResetPanel={props.onCloseFeaturesPanel}
        >
          {openMenuNode}
        </PanelErrorBoundary>
      ) : (
        <PanelErrorBoundary
          boundaryId="tool-popup"
          panelLabel="Tool panel"
          placement="panel"
          modeLabel={props.uiMode}
          onFlushAutosave={flush}
        >
          {openMenuNode}
        </PanelErrorBoundary>
      )}
      {props.numberPad.state && props.numberPad.visible ? (
        <PanelErrorBoundary
          boundaryId="number-pad"
          panelLabel="Number pad"
          placement="panel"
          modeLabel={props.uiMode}
          onFlushAutosave={flush}
          onResetPanel={props.numberPad.onDone}
        >
          <LazyNumberPad
            state={props.numberPad.state}
            hasNextField={props.numberPad.hasNextField}
            onKey={props.numberPad.onKey}
            onNext={props.numberPad.onNext}
            onDone={props.numberPad.onDone}
          />
        </PanelErrorBoundary>
      ) : null}
      <PanelErrorBoundary
        boundaryId="dialogs-panel"
        panelLabel="Dialogs"
        placement="overlay"
        modeLabel={props.uiMode}
        onFlushAutosave={flush}
      >
        {props.blockedMovePrompt?.visible ? (
          <LazyBlockedMovePrompt {...props.blockedMovePrompt} />
        ) : null}
        {props.leaveToolPrompt.visible ? <LazyLeaveToolDialog {...props.leaveToolPrompt} /> : null}
        {props.leaveAppPrompt.visible ? <LazyLeaveAppDialog {...props.leaveAppPrompt} /> : null}
        {props.featurePopup ? <LazyFeatureActionPopup {...props.featurePopup} /> : null}
        {props.deleteFeaturePrompt?.visible ? (
          <LazyConfirmFileDialog {...props.deleteFeaturePrompt} />
        ) : null}
      </PanelErrorBoundary>
    </>
  );
}
