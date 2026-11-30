import type { ReactElement, ReactNode, Ref } from 'react';
import type { ParamFieldState, ParamSchema } from '@3da/core';
import type { UiIconName } from '../components/Icons';
import { NumberPad, type NumberPadKey, type NumberPadState } from '../numberpad';
import {
  CanvasOverlays,
  DimensionArrowDefs,
  DimensionLeaderGroup,
  SketchCanvas,
  type CanvasOverlaysProps,
  type SketchSceneData,
} from '../overlays';
import {
  LeaveAppDialog,
  LeaveToolDialog,
  MoreMenu,
  type MoreMenuProps,
  SnapMenu,
  ToolPill,
  ToolPopup,
  type ConstrainGridProps,
  type OverConstraintBannerProps,
  type PopupPickItem,
  type PopupPosition,
  type SnapTypeEntry,
} from '../popups';
import {
  HintToastBar,
  ThumbRails,
  TopRail,
  type RailToolItem,
  type ToastMessage,
  type ViewToolsProps,
} from '../rails';
import '../rails/rails.css';
import { AppShell, type AppShellProps } from './AppShell';
import type { OpenMenuKind } from './backController';
import type { ViewportSize } from './layout';

export type ActiveToolPanelProps = {
  readonly title: string;
  readonly icon: UiIconName;
  readonly summary: string;
  readonly params: ParamSchema;
  readonly paramValues: Readonly<Record<string, ParamFieldState>>;
  readonly readyToApply: boolean;
  readonly collapsed: boolean;
  readonly displayUnit: string;
  readonly displayPrecision?: number | undefined;
  readonly picks?: readonly PopupPickItem[] | undefined;
  readonly constrainGrid?: ConstrainGridProps | undefined;
  readonly overConstraint?: OverConstraintBannerProps | undefined;
  readonly readOnlyFieldKeys?: ReadonlySet<string> | undefined;
  readonly note?: string | undefined;
  readonly position: PopupPosition | null;
  readonly defaultPosition: PopupPosition;
  readonly onApply: () => void;
  readonly onCancel: () => void;
  readonly onCollapse: () => void;
  readonly onExpand: () => void;
  readonly onMove: (pos: PopupPosition) => void;
  readonly onOpenField: (key: string) => void;
  readonly onSelectOption?: ((key: string, value: string) => void) | undefined;
};

export type SketchScreenProps = Omit<AppShellProps, 'canvasContent' | 'children'> & {
  readonly canvasRef: Ref<HTMLDivElement>;
  readonly viewport: ViewportSize;
  readonly projectName: string;
  readonly sketchName: string;
  readonly activeToolLabel: string | null;
  readonly viewLabel: string;
  readonly viewMode: 'sketch' | '3d-view';
  readonly viewTools?: ViewToolsProps | undefined;
  readonly inputStatusLabel: string;
  readonly hint: string;
  readonly toast: ToastMessage | null;
  readonly openMenu: OpenMenuKind;
  readonly constraintIconsVisible: boolean;
  readonly constraintIconsForcedOn?: boolean | undefined;
  readonly showSketchDimensions?: boolean | undefined;
  readonly upperTools: readonly RailToolItem[];
  readonly lowerTools: readonly RailToolItem[];
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly hasClosedProfile: boolean;
  readonly hasExtrudableGeometry?: boolean | undefined;
  readonly hasActiveSketch?: boolean | undefined;
  readonly canvasUnderlay?: ReactNode;
  readonly snapSettings: {
    readonly enabled: boolean;
    readonly gridSizeMm: number;
    readonly types: Readonly<Record<SnapTypeEntry['key'], boolean>>;
  };
  readonly scene: SketchSceneData;
  readonly overlays: Omit<
    CanvasOverlaysProps,
    | 'editingFieldKey'
    | 'editingBuffer'
    | 'onTapField'
    | 'onTapDimensionValue'
    | 'onToggleDimensionLock'
    | 'onTapConstraintIcon'
    | 'onDeleteSelectedConstraint'
    | 'onSwapSelectedConstraint'
  >;
  readonly activeToolPanel: ActiveToolPanelProps | null;
  readonly numberPad: {
    readonly state: NumberPadState | null;
    readonly hasNextField: boolean;
    readonly onKey: (key: NumberPadKey) => void;
    readonly onNext: () => void;
    readonly onDone: () => void;
  };
  readonly leaveToolPrompt: {
    readonly visible: boolean;
    readonly toolLabel: string;
    readonly onApplyAndLeave: () => void;
    readonly onDiscardAndLeave: () => void;
    readonly onKeepEditing: () => void;
  };
  readonly leaveAppPrompt: {
    readonly visible: boolean;
    readonly onStay: () => void;
    readonly onConfirmLeave: () => void;
  };
  readonly onSelectTool: (toolId: string) => void;
  readonly onToggleConstraintIcons: () => void;
  readonly onToggleShowSketchDimensions?: (() => void) | undefined;
  readonly onToggleModeMenu: () => void;
  readonly onSelectModeSketch: () => void;
  readonly onSelectMode3dView: () => void;
  readonly onSelectModeModel?: (() => void) | undefined;
  readonly appMode?: 'sketch' | '3d-view' | 'model' | undefined;
  readonly selectionFilters?: React.ReactNode;
  readonly onToggleSnapMenu: () => void;
  readonly onToggleSnapMaster: () => void;
  readonly onToggleSnapType: (key: SnapTypeEntry['key']) => void;
  readonly onEditSnapGridSize: () => void;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
  readonly onToggleMoreMenu: () => void;
  readonly fileMenu?: MoreMenuProps | undefined;
  readonly onProjectNameTap?: (() => void) | undefined;
  readonly onExtrudeTap: () => void;
  readonly onFinishSketch?: (() => void) | undefined;
  readonly onOpenNewSketch?: (() => void) | undefined;
  readonly onCreateSketchOnPlane?: ((plane: 'XY' | 'XZ' | 'YZ') => void) | undefined;
  readonly onOpenCanvasField: (key: string) => void;
  readonly onTapDimensionValue?: ((dimId: string) => void) | undefined;
  readonly onToggleDimensionLock?: ((dimId: string) => void) | undefined;
  readonly onTapConstraintIcon?: ((constraintId: string) => void) | undefined;
  readonly onDeleteSelectedConstraint?: (() => void) | undefined;
  readonly onSwapSelectedConstraint?: (() => void) | undefined;
  readonly onTopRailTap?: (() => void) | undefined;
  readonly onToggleOutliner?: (() => void) | undefined;
  readonly outlinerOpen?: boolean | undefined;
  readonly extraChildren?: ReactNode;
};

function renderActivePopupOrPill(
  panel: ActiveToolPanelProps | null,
  viewport: ViewportSize,
  numberPad: SketchScreenProps['numberPad'],
): ReactElement | null {
  if (!panel) {
    return null;
  }
  if (panel.collapsed) {
    return (
      <ToolPill
        icon={panel.icon}
        summary={panel.summary}
        readyToApply={panel.readyToApply}
        onApply={panel.onApply}
        onCancel={panel.onCancel}
        onExpand={panel.onExpand}
      />
    );
  }
  return (
    <ToolPopup
      title={panel.title}
      icon={panel.icon}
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
      note={panel.note}
      position={panel.position}
      defaultPosition={panel.defaultPosition}
      viewport={viewport}
      onApply={panel.onApply}
      onCancel={panel.onCancel}
      onCollapse={panel.onCollapse}
      onMove={panel.onMove}
      onOpenField={panel.onOpenField}
      onSelectOption={panel.onSelectOption}
      onPadKey={numberPad.onKey}
      onPadNext={numberPad.onNext}
      onPadDone={numberPad.onDone}
    />
  );
}

function renderLowerLeftPanel(props: SketchScreenProps): ReactElement | null {
  if (props.openMenu === 'snap') {
    return (
      <SnapMenu
        enabled={props.snapSettings.enabled}
        gridSizeMm={props.snapSettings.gridSizeMm}
        types={props.snapSettings.types}
        editingGridSize={props.numberPad.state?.fieldKey === 'snapGridSize'}
        gridSizeBuffer={props.numberPad.state?.buffer ?? ''}
        onToggleMaster={props.onToggleSnapMaster}
        onToggleType={props.onToggleSnapType}
        onEditGridSize={props.onEditSnapGridSize}
      />
    );
  }
  if (props.openMenu === 'more') {
    return <MoreMenu {...props.fileMenu} />;
  }
  return renderActivePopupOrPill(props.activeToolPanel, props.viewport, props.numberPad);
}

/** Composes the full Step 1 sketch screen inside AppShell. */
function SketchTopRail(props: SketchScreenProps): ReactElement {
  return (
    <TopRail
      projectName={props.projectName}
      sketchName={props.sketchName}
      activeToolLabel={props.activeToolLabel}
      viewLabel={props.viewLabel}
      viewMode={props.viewMode}
      viewTools={props.viewTools}
      modeOpen={props.openMenu === 'mode'}
      constraintIconsVisible={props.constraintIconsVisible}
      constraintIconsForcedOn={props.constraintIconsForcedOn}
      inputStatusLabel={props.inputStatusLabel}
      onToggleConstraintIcons={props.onToggleConstraintIcons}
      onToggleShowSketchDimensions={props.onToggleShowSketchDimensions}
      showSketchDimensions={props.showSketchDimensions}
      onToggleModeMenu={props.onToggleModeMenu}
      onSelectModeSketch={props.onSelectModeSketch}
      onSelectMode3dView={props.onSelectMode3dView}
      onSelectModeModel={props.onSelectModeModel}
      appMode={props.appMode}
      onStripTap={props.onTopRailTap}
      onToggleOutliner={props.onToggleOutliner}
      outlinerOpen={props.outlinerOpen}
      onProjectNameTap={props.onProjectNameTap}
    />
  );
}

function OffAxisDimensionLeaders(props: {
  readonly visible: boolean;
  readonly leaders: SketchSceneData['dimensionLeaders'];
}): ReactElement | null {
  if (!props.visible || !props.leaders || props.leaders.length === 0) {
    return null;
  }
  return (
    <svg className="sketch-svg" data-testid="dimension-leaders-svg" aria-hidden="true">
      <DimensionArrowDefs />
      <DimensionLeaderGroup leaders={props.leaders} />
    </svg>
  );
}

export function SketchScreen(props: SketchScreenProps): ReactElement {
  return (
    <AppShell
      updatePrompt={props.updatePrompt}
      recoveryPrompt={props.recoveryPrompt}
      storageFullBanner={props.storageFullBanner}
      canvasRef={props.canvasRef}
      canvasContent={
        <>
          {props.canvasUnderlay}
          <SketchCanvas scene={props.scene} visible={props.viewMode === 'sketch'} />
          <OffAxisDimensionLeaders
            visible={props.viewMode === '3d-view'}
            leaders={props.scene.dimensionLeaders}
          />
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
      <SketchTopRail {...props} />
      <HintToastBar hint={props.hint} toast={props.toast} />
      <ThumbRails
        upperTools={props.upperTools}
        lowerTools={props.lowerTools}
        snapEnabled={props.snapSettings.enabled}
        snapMenuOpen={props.openMenu === 'snap'}
        moreMenuOpen={props.openMenu === 'more'}
        canUndo={props.canUndo}
        canRedo={props.canRedo}
        hasClosedProfile={props.hasClosedProfile}
        hasActiveSketch={props.hasActiveSketch}
        onSelectTool={props.onSelectTool}
        onToggleSnapMenu={props.onToggleSnapMenu}
        onUndo={props.onUndo}
        onRedo={props.onRedo}
        onToggleMoreMenu={props.onToggleMoreMenu}
        onExtrudeTap={props.onExtrudeTap}
        onFinishSketch={props.onFinishSketch}
        onOpenNewSketch={props.onOpenNewSketch}
        selectionFilters={props.selectionFilters}
        newSketchOpen={props.openMenu === 'new-sketch'}
        constraintIconsVisible={props.constraintIconsVisible}
        constraintIconsForcedOn={props.constraintIconsForcedOn}
        onToggleConstraintIcons={props.onToggleConstraintIcons}
        hasExtrudableGeometry={props.hasExtrudableGeometry}
        appMode={props.appMode}
        onSelectModeSketch={props.onSelectModeSketch}
        onSelectModeModel={props.onSelectModeModel}
      />
      {renderLowerLeftPanel(props)}
      {props.numberPad.state ? (
        <NumberPad
          state={props.numberPad.state}
          hasNextField={props.numberPad.hasNextField}
          onKey={props.numberPad.onKey}
          onNext={props.numberPad.onNext}
          onDone={props.numberPad.onDone}
        />
      ) : null}
      <LeaveToolDialog {...props.leaveToolPrompt} />
      <LeaveAppDialog {...props.leaveAppPrompt} />
      {props.extraChildren}
    </AppShell>
  );
}
