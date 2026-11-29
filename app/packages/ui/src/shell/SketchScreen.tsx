import type { ReactElement, ReactNode, Ref } from 'react';
import type { ParamFieldState, ParamSchema } from '@3da/core';
import type { UiIconName } from '../components/Icons';
import { NumberPad, type NumberPadKey, type NumberPadState } from '../numberpad';
import {
  CanvasOverlays,
  SketchCanvas,
  type CanvasOverlaysProps,
  type SketchSceneData,
} from '../overlays';
import {
  LeaveAppDialog,
  LeaveToolDialog,
  MoreMenu,
  SnapMenu,
  ToolPill,
  ToolPopup,
  type PopupPosition,
  type SnapTypeEntry,
} from '../popups';
import {
  HintToastBar,
  ThumbRails,
  TopRail,
  type RailToolItem,
  type ToastMessage,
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
  readonly inputStatusLabel: string;
  readonly hint: string;
  readonly toast: ToastMessage | null;
  readonly openMenu: OpenMenuKind;
  readonly upperTools: readonly RailToolItem[];
  readonly lowerTools: readonly RailToolItem[];
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly hasClosedProfile: boolean;
  readonly snapSettings: {
    readonly enabled: boolean;
    readonly gridSizeMm: number;
    readonly types: Readonly<Record<SnapTypeEntry['key'], boolean>>;
  };
  readonly scene: SketchSceneData;
  readonly overlays: Omit<
    CanvasOverlaysProps,
    'editingFieldKey' | 'editingBuffer' | 'onTapField'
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
  readonly onToggleModeMenu: () => void;
  readonly onSelectModeSketch: () => void;
  readonly onToggleSnapMenu: () => void;
  readonly onToggleSnapMaster: () => void;
  readonly onToggleSnapType: (key: SnapTypeEntry['key']) => void;
  readonly onEditSnapGridSize: () => void;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
  readonly onToggleMoreMenu: () => void;
  readonly onExtrudeTap: () => void;
  readonly onOpenCanvasField: (key: string) => void;
  readonly onTopRailTap?: (() => void) | undefined;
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
    return <MoreMenu />;
  }
  return renderActivePopupOrPill(props.activeToolPanel, props.viewport, props.numberPad);
}

/** Composes the full Step 1 sketch screen inside AppShell. */
export function SketchScreen(props: SketchScreenProps): ReactElement {
  return (
    <AppShell
      updatePrompt={props.updatePrompt}
      recoveryPrompt={props.recoveryPrompt}
      storageFullBanner={props.storageFullBanner}
      canvasRef={props.canvasRef}
      canvasContent={<SketchCanvas scene={props.scene} />}
    >
      <CanvasOverlays
        {...props.overlays}
        editingFieldKey={props.numberPad.state?.fieldKey ?? null}
        editingBuffer={props.numberPad.state?.buffer ?? ''}
        onTapField={props.onOpenCanvasField}
      />
      <TopRail
        projectName={props.projectName}
        sketchName={props.sketchName}
        activeToolLabel={props.activeToolLabel}
        viewLabel={props.viewLabel}
        modeOpen={props.openMenu === 'mode'}
        inputStatusLabel={props.inputStatusLabel}
        onToggleModeMenu={props.onToggleModeMenu}
        onSelectModeSketch={props.onSelectModeSketch}
        onStripTap={props.onTopRailTap}
      />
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
        onSelectTool={props.onSelectTool}
        onToggleSnapMenu={props.onToggleSnapMenu}
        onUndo={props.onUndo}
        onRedo={props.onRedo}
        onToggleMoreMenu={props.onToggleMoreMenu}
        onExtrudeTap={props.onExtrudeTap}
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
