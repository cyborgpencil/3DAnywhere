import type { ReactNode, Ref } from 'react';
import type {
  DisplayUnit,
  ModeId,
  ParamFieldState,
  ParamSchema,
  WorkspaceNavigation,
} from '@3da/core';
import type { LongPressFeedback } from '@3da/input';
import type { ConfirmFileDialogProps } from '../files';
import type {
  FeatureActionPopupProps,
  FeatureRepickBannerProps,
  TimelineStripProps,
} from '../model';
import type { SketchLayersSectionProps } from '../model/SketchLayersSection';
import type { NumberPadKey, NumberPadState } from '../numberpad';
import type { CanvasOverlaysProps, SketchSceneData } from '../overlays';
import type {
  BlockedMovePromptProps,
  CanvasContextActions,
  CommandSearchProps,
  ConstrainGridProps,
  FileActionsMenuProps,
  OverConstraintBannerProps,
  PopupPickItem,
  SnapTypeEntry,
} from '../popups';
import type {
  ActiveSessionPill,
  BottomTabItem,
  BlueprintsRailProps,
  BottomTimelineData,
  LeftRailPartAction,
  ModeOption,
  RailFlyoutItem,
  RailToolItem,
  RightSliderBinding,
  SketchPlaneMenuState,
  SelectModifierOp,
  SelectToolKind,
  StatusPillEditContext,
  StatusPillProps,
  ToastMessage,
} from '../rails';
import type { ViewCubeFace } from '../view-cube';
import type { AppShellProps, CanvasCursorKind } from './AppShell';
import type { OpenMenuKind } from './backController';
import type { ViewportSize } from './layout';

export type ActiveToolPanelProps = {
  readonly title: string;
  readonly params: ParamSchema;
  readonly paramValues: Readonly<Record<string, ParamFieldState>>;
  readonly readyToApply: boolean;
  readonly displayUnit: string;
  readonly displayPrecision?: number | undefined;
  readonly picks?: readonly PopupPickItem[] | undefined;
  readonly constrainGrid?: ConstrainGridProps | undefined;
  readonly overConstraint?: OverConstraintBannerProps | undefined;
  readonly readOnlyFieldKeys?: ReadonlySet<string> | undefined;
  readonly onApply: () => void;
  readonly onCancel: () => void;
  readonly onOpenField: (key: string) => void;
  readonly onSelectOption?: ((key: string, value: string) => void) | undefined;
};

export type ContextMenuAnchor = {
  readonly x: number;
  readonly y: number;
  readonly coarse?: boolean | undefined;
};

export type MoveUiChromeState = {
  readonly open: boolean;
  readonly canMove: boolean;
  readonly mode?: 'move' | 'rotate' | 'scale' | undefined;
  readonly hint?: string | undefined;
  readonly onMove: () => void;
  readonly onRotate?: (() => void) | undefined;
  readonly canRotate?: boolean | undefined;
  readonly onScale?: (() => void) | undefined;
  readonly canScale?: boolean | undefined;
};

export type SketchScreenProps = Omit<
  AppShellProps,
  'canvasContent' | 'children' | 'onCanvasContextMenu'
> & {
  readonly canvasRef: Ref<HTMLDivElement>;
  readonly viewport: ViewportSize;
  readonly projectName: string;
  readonly contextName: string;
  readonly a11ySelectionCount?: number | undefined;
  readonly activeComponentName?: string | undefined;
  readonly uiMode: ModeId;
  readonly modes?: readonly ModeOption[] | undefined;
  readonly viewLabel: string;
  readonly viewMode: 'sketch' | '3d-view';
  readonly lockedFace?: ViewCubeFace | null | undefined;
  readonly activeToolId: string | null;
  readonly activeToolLabel: string | null;
  readonly activeSessionPill?: ActiveSessionPill | null | undefined;
  readonly extrudeOpen?: boolean | undefined;
  readonly revolveOpen?: boolean | undefined;
  readonly booleanAction?: LeftRailPartAction | undefined;
  readonly booleanHint?: string | undefined;
  readonly splitOpen?: boolean | undefined;
  readonly patternOpen?: boolean | undefined;
  readonly holeOpen?: boolean | undefined;
  readonly filletMode?: 'fillet' | 'chamfer' | null | undefined;
  readonly filletHint?: string | undefined;
  readonly projectOpen?: boolean | undefined;
  readonly offsetOpen?: boolean | undefined;
  readonly trimOpen?: boolean | undefined;
  readonly mirrorOpen?: boolean | undefined;
  readonly hatchOpen?: boolean | undefined;
  readonly strokeOutlineOpen?: boolean | undefined;
  readonly combineRegionsOpen?: boolean | undefined;
  readonly traceOpen?: boolean | undefined;
  /** True when an auxiliary feature panel (such as Place/Scale image) owns the canvas. */
  readonly toolPanelOpen?: boolean | undefined;

  /** Extrude is the active tool (panel open). Defaults to `extrudeOpen`. */
  readonly extrudeToolActive?: boolean | undefined;
  /** Extrude open with ghost sketch profiles to pick (mt-06): the pill's hint. */
  readonly extrudeProfileHint?: string | undefined;
  /** Revolve open with ghost sketch profiles or axis lines to pick (frame `mt-15`). */
  readonly revolveProfileHint?: string | undefined;
  readonly popupCollapsed?: boolean | undefined;
  readonly onExpandPopup?: (() => void) | undefined;
  readonly canvasCursor?: CanvasCursorKind | undefined;
  readonly contextMenuPos?: ContextMenuAnchor | null | undefined;
  readonly onCanvasContextMenu?:
    ((pos: { readonly x: number; readonly y: number }, coarse?: boolean) => void) | undefined;
  readonly longPressFeedback?: LongPressFeedback | null | undefined;
  readonly onCloseContextMenu?: (() => void) | undefined;
  readonly onFitAll?: (() => void) | undefined;
  readonly kernelError?: string | null | undefined;
  readonly onRetryKernel?: (() => void) | undefined;
  readonly hint: string;
  readonly toast: ToastMessage | null;
  readonly buttonHint?: string | null | undefined;
  readonly onButtonHint?: ((hint: string | null) => void) | undefined;
  readonly openMenu: OpenMenuKind;
  readonly constraintIconsVisible: boolean;
  readonly constraintIconsForcedOn?: boolean | undefined;
  readonly showSketchDimensions: boolean;
  readonly leftTools: readonly RailToolItem[];
  readonly partActions?: readonly LeftRailPartAction[] | undefined;
  readonly blueprints?: BlueprintsRailProps | undefined;
  readonly partSketchItems?: readonly RailFlyoutItem[] | undefined;
  readonly partMoreItems?: readonly RailFlyoutItem[] | undefined;
  readonly meshActions?: readonly LeftRailPartAction[] | undefined;
  readonly modeActions?: readonly LeftRailPartAction[] | undefined;
  readonly shapesItems?: readonly RailFlyoutItem[] | undefined;
  readonly drawConvertItems?: readonly RailFlyoutItem[] | undefined;
  readonly sketchPlaneMenu?: SketchPlaneMenuState | undefined;
  readonly bottomTabs: readonly BottomTabItem[];
  readonly bottomTimeline?: BottomTimelineData | undefined;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly nextUndoLabel?: string | null | undefined;
  readonly nextRedoLabel?: string | null | undefined;
  readonly canExtrude: boolean;
  readonly canRevolve?: boolean | undefined;
  readonly canSplit?: boolean | undefined;
  readonly canPattern?: boolean | undefined;
  readonly canHole?: boolean | undefined;
  readonly canFillet?: boolean | undefined;
  readonly canvasUnderlay?: ReactNode;
  readonly canvasInteractionLayer?: ReactNode;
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
    readonly visible: boolean;
    readonly showToggleButton: boolean;
    readonly hasNextField: boolean;
    readonly onKey: (key: NumberPadKey) => void;
    readonly onNext: () => void;
    readonly onDone: () => void;
    readonly onToggleVisible: () => void;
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
  readonly blockedMovePrompt?: BlockedMovePromptProps | undefined;
  readonly timeline?: TimelineStripProps | undefined;
  readonly sketchLayers?: SketchLayersSectionProps | undefined;
  readonly outlinerOpen?: boolean | undefined;
  readonly sizeScale: number;
  readonly snapStrengthPx: number;
  readonly onChangeSizeScale: (scale: number) => void;
  readonly onChangeSnapStrengthPx: (px: number) => void;
  readonly onChangeMenuTransparency?: ((percent: number) => void) | undefined;
  readonly navigationPrefs?: WorkspaceNavigation | undefined;
  readonly onChangeNavigationPrefs?: ((next: WorkspaceNavigation) => void) | undefined;
  readonly fileMenu?: FileActionsMenuProps | undefined;
  readonly displayUnit?: DisplayUnit | undefined;
  readonly displayPrecision?: number | undefined;
  readonly onToggleUnits?: (() => void) | undefined;
  readonly onSelectIdle: () => void;
  readonly onSelectTool: (toolId: string) => void;
  readonly onSelectMode?: ((id: ModeId) => void) | undefined;
  readonly onSelectModeSketch: () => void;
  readonly onSelectModePart: () => void;
  readonly onSelectBottomTab: (tab: BottomTabItem) => void;
  readonly onAddSketch: () => void;
  readonly onToggleConstraintIcons: () => void;
  readonly onToggleShowSketchDimensions: () => void;
  readonly onToggleSnapMenu: () => void;
  readonly onToggleSnapMaster: () => void;
  readonly onToggleSnapType: (key: SnapTypeEntry['key']) => void;
  readonly onEditSnapGridSize: () => void;
  readonly onToggleShowMenu: () => void;
  readonly onToggleSettingsMenu: () => void;
  readonly onToggleFilesMenu: () => void;
  readonly onToggleFeaturesPanel: () => void;
  readonly onCloseFeaturesPanel: () => void;
  readonly onToggleOutliner: () => void;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
  readonly onExtrudeTap: () => void;
  readonly onRevolveTap?: (() => void) | undefined;
  readonly onSplitTap?: (() => void) | undefined;
  readonly onPatternTap?: (() => void) | undefined;
  readonly onHoleTap?: (() => void) | undefined;
  readonly onFilletTap?: (() => void) | undefined;
  readonly onChamferTap?: (() => void) | undefined;
  readonly onConstruct?: (() => void) | undefined;
  readonly constructActive?: boolean | undefined;
  readonly onOpenProject?: (() => void) | undefined;
  readonly onOpenOffset?: (() => void) | undefined;
  readonly onOpenTrim?: (() => void) | undefined;
  readonly onOpenMirror?: (() => void) | undefined;
  readonly onOpenHatch?: (() => void) | undefined;
  readonly onOpenStrokeOutline?: (() => void) | undefined;
  readonly onOpenCombineRegions?: (() => void) | undefined;
  readonly sendSketchOpen?: boolean | undefined;
  readonly onOpenSendSketch?: (() => void) | undefined;
  readonly onMeasure?: (() => void) | undefined;
  readonly measureActive?: boolean | undefined;
  readonly measureTooltip?: string | undefined;
  readonly onAlign?: (() => void) | undefined;
  readonly alignActive?: boolean | undefined;
  readonly canAlign?: boolean | undefined;
  readonly alignTooltip?: string | undefined;
  readonly onSpline?: (() => void) | undefined;
  /** Right-rail Array (sketch geometry copies, or the Linear pattern on a body). */
  readonly onArray?: (() => void) | undefined;
  readonly arrayActive?: boolean | undefined;
  readonly splineActive?: boolean | undefined;
  readonly splineHint?: string | undefined;
  readonly ellipseHint?: string | undefined;
  readonly selectToolKind?: SelectToolKind | undefined;
  readonly selectModifierOp?: SelectModifierOp | undefined;
  readonly onChangeSelectToolKind?: ((kind: SelectToolKind) => void) | undefined;
  readonly onChangeSelectModifierOp?: ((op: SelectModifierOp) => void) | undefined;
  readonly rightSlider?: RightSliderBinding | null | undefined;
  readonly moveUi?: MoveUiChromeState | undefined;
  readonly commandSearch?: CommandSearchProps | undefined;
  readonly onOpenCanvasField: (key: string) => void;
  readonly onTapDimensionValue?: ((dimId: string) => void) | undefined;
  readonly onToggleDimensionLock?: ((dimId: string) => void) | undefined;
  readonly onTapConstraintIcon?: ((constraintId: string) => void) | undefined;
  readonly onDeleteSelectedConstraint?: (() => void) | undefined;
  readonly onSwapSelectedConstraint?: (() => void) | undefined;
  readonly panelOverlays?: ReactNode;
  readonly extraChildren?: ReactNode;
  readonly cursorReadout?: string | null | undefined;
  readonly cursorReadoutSlot?: ReactNode | undefined;
  readonly contextActions?: CanvasContextActions | undefined;
  readonly editContext?: StatusPillEditContext | null | undefined;
  readonly featureRepick?: FeatureRepickBannerProps | null | undefined;
  readonly featurePopup?: FeatureActionPopupProps | undefined;
  readonly deleteFeaturePrompt?: ConfirmFileDialogProps | undefined;
  readonly imperativeCanvasOverlays?: CanvasOverlaysProps['imperativeProjection'];
  readonly imperativeViewLabel?: StatusPillProps['imperativeViewLabel'];
  readonly liveSketchSceneSlot?: ReactNode | undefined;
};
