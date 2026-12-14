import type { DisplayUnit, ModeId } from '@3da/core';
import { useEffect, useRef, useState, type ReactElement, type RefObject } from 'react';
import { useSnapButtonAnchor } from '../popups/snapMenuAnchor';
import { RailButton } from './RailButton';
import {
  SELECT_TOOL_ITEMS,
  SelectToolPopup,
  type SelectModifierOp,
  type SelectToolKind,
} from './SelectToolPopup';

export type RightRailProps = {
  readonly uiMode: ModeId;
  readonly activeToolId: string | null;
  readonly toolPanelOpen?: boolean | undefined;
  readonly snapEnabled: boolean;
  readonly snapMenuOpen: boolean;
  readonly showMenuOpen: boolean;
  readonly settingsMenuOpen: boolean;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly nextUndoLabel?: string | null | undefined;
  readonly nextRedoLabel?: string | null | undefined;
  readonly onSelectIdle: () => void;
  readonly onSelectTool: (toolId: string) => void;
  readonly onToggleSnapMenu: () => void;
  readonly onToggleShowMenu: () => void;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
  readonly onToggleSettingsMenu: () => void;
  readonly onMeasure?: (() => void) | undefined;
  readonly measureActive?: boolean | undefined;
  readonly measureTooltip?: string | undefined;
  readonly onMove?: (() => void) | undefined;
  readonly moveActive?: boolean | undefined;
  readonly canMove?: boolean | undefined;
  readonly activeTransformMode?: 'move' | 'rotate' | 'scale' | null | undefined;
  readonly onRotate?: (() => void) | undefined;
  readonly canRotate?: boolean | undefined;
  readonly onScale?: (() => void) | undefined;
  readonly canScale?: boolean | undefined;
  readonly onSpline?: (() => void) | undefined;
  readonly onArray?: (() => void) | undefined;
  readonly arrayActive?: boolean | undefined;
  readonly onAlign?: (() => void) | undefined;
  readonly alignActive?: boolean | undefined;
  readonly canAlign?: boolean | undefined;
  readonly alignTooltip?: string | undefined;
  readonly splineActive?: boolean | undefined;
  readonly selectToolKind?: SelectToolKind | undefined;
  readonly selectModifierOp?: SelectModifierOp | undefined;
  readonly onChangeSelectToolKind?: ((kind: SelectToolKind) => void) | undefined;
  readonly onChangeSelectModifierOp?: ((op: SelectModifierOp) => void) | undefined;
  readonly displayUnit?: DisplayUnit | undefined;
  readonly onToggleUnits?: (() => void) | undefined;
  readonly onButtonHint?: ((hint: string | null) => void) | undefined;
};

const SPLINE_SKETCH_ONLY = 'Spline: Sketch mode only';
const ARRAY_SKETCH_OR_PART = 'Array: Sketch or Part only';
const ALIGN_NEEDS_BODY = 'Pick a body to align';

function splineApplies(uiMode: ModeId): boolean {
  return uiMode === 'sketch';
}

function arrayApplies(uiMode: ModeId): boolean {
  return uiMode === 'sketch' || uiMode === 'part';
}

/** Reason shown when Align is mounted but the Align tool is not wired for this mode. */
function alignDisabledTooltip(props: RightRailProps): string {
  if (!props.onAlign) return ALIGN_NEEDS_BODY;
  return props.alignTooltip ?? 'Align: create at least 2 bodies first';
}

function RightRailAlignButton(props: RightRailProps): ReactElement {
  const live = Boolean(props.onAlign) && Boolean(props.canAlign);
  return (
    <RailButton
      testId="rail-align"
      icon="align"
      label="Align"
      tooltip={
        live
          ? (props.alignTooltip ?? 'Align bodies, faces, edges, or vertices')
          : alignDisabledTooltip(props)
      }
      active={props.alignActive}
      ariaPressed={props.alignActive}
      disabled={!live}
      onClick={props.onAlign}
      onButtonHint={props.onButtonHint}
    />
  );
}

function railModeBtn(args: {
  readonly testId: string;
  readonly icon: 'move' | 'rotate' | 'scale';
  readonly label: string;
  readonly active: boolean;
  readonly can: boolean | undefined;
  readonly handler: (() => void) | undefined;
  readonly tip: string;
  readonly disabledTip: string;
  readonly onButtonHint?: ((hint: string | null) => void) | undefined;
}): ReactElement {
  return (
    <RailButton
      testId={args.testId}
      icon={args.icon}
      label={args.label}
      tooltip={
        args.handler ? (args.can ? args.tip : args.disabledTip) : `${args.label}: coming later`
      }
      active={args.active}
      ariaPressed={args.active}
      disabled={!args.handler || !args.can}
      onClick={args.handler}
      onButtonHint={args.onButtonHint}
    />
  );
}

function RightRailTransformButtons(props: RightRailProps): ReactElement {
  const txMode = props.activeTransformMode ?? 'move';
  const open = Boolean(props.moveActive);
  return (
    <>
      {railModeBtn({
        testId: 'rail-move',
        icon: 'move',
        label: 'Move',
        active: open && txMode === 'move',
        can: props.canMove,
        handler: props.onMove,
        tip: 'Move (G)',
        disabledTip: 'Move (G): select a solid first',
        onButtonHint: props.onButtonHint,
      })}
      {railModeBtn({
        testId: 'rail-rotate',
        icon: 'rotate',
        label: 'Rotate',
        active: open && txMode === 'rotate',
        can: props.canRotate,
        handler: props.onRotate,
        tip: 'Rotate (Transform)',
        disabledTip: 'Rotate: select a solid first',
        onButtonHint: props.onButtonHint,
      })}
      {railModeBtn({
        testId: 'rail-scale',
        icon: 'scale',
        label: 'Scale',
        active: open && txMode === 'scale',
        can: props.canScale,
        handler: props.onScale,
        tip: 'Scale (Transform)',
        disabledTip: 'Scale: select a solid first',
        onButtonHint: props.onButtonHint,
      })}
      <RailButton
        testId="rail-array"
        icon="pattern"
        label="Array"
        tooltip={
          arrayApplies(props.uiMode) && props.onArray
            ? props.uiMode === 'part'
              ? 'Array (select a body): Linear pattern'
              : 'Array (select sketch geometry first)'
            : ARRAY_SKETCH_OR_PART
        }
        active={props.arrayActive}
        ariaPressed={props.arrayActive}
        disabled={!arrayApplies(props.uiMode) || !props.onArray}
        onClick={props.onArray}
        onButtonHint={props.onButtonHint}
      />
      <RightRailAlignButton {...props} />
      <RailButton
        testId="rail-measure"
        icon="measure"
        label="Measure"
        tooltip={
          props.measureTooltip ?? (props.onMeasure ? 'Measure (M)' : 'Measure: coming later')
        }
        active={props.measureActive}
        ariaPressed={props.measureActive}
        disabled={!props.onMeasure}
        onClick={props.onMeasure}
        onButtonHint={props.onButtonHint}
      />
    </>
  );
}

const SELECT_HOLD_MS = 450;
const SELECT_HOLD_SLOP_PX = 8;

function useSelectPopupTrigger(
  onSelectToolKind: ((kind: SelectToolKind) => void) | undefined,
  onSelectIdle: () => void,
) {
  const [popupOpen, setPopupOpen] = useState(false);
  const [anchorTopPx, setAnchorTopPx] = useState<number>(18);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const timerRef = useRef<number | null>(null);
  const downPosRef = useRef<{ readonly x: number; readonly y: number } | null>(null);
  const openedByHoldRef = useRef(false);

  const clearTimer = (): void => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    downPosRef.current = null;
  };

  useEffect(() => clearTimer, []);

  const openPopup = (): void => {
    setAnchorTopPx(Math.round(buttonRef.current?.getBoundingClientRect().top ?? 18));
    setPopupOpen(true);
  };

  return {
    popupOpen,
    setPopupOpen,
    anchorTopPx,
    buttonRef,
    onPointerDownExtra: (e: React.PointerEvent<HTMLButtonElement>): void => {
      openedByHoldRef.current = false;
      downPosRef.current = { x: e.clientX, y: e.clientY };
      if (!onSelectToolKind) return;
      timerRef.current = window.setTimeout(() => {
        openedByHoldRef.current = true;
        openPopup();
      }, SELECT_HOLD_MS);
    },
    onPointerMoveExtra: (e: React.PointerEvent<HTMLButtonElement>): void => {
      const origin = downPosRef.current;
      if (!origin) return;
      if (Math.hypot(e.clientX - origin.x, e.clientY - origin.y) > SELECT_HOLD_SLOP_PX) {
        clearTimer();
      }
    },
    onPointerUpExtra: (): void => {
      clearTimer();
    },
    onContextMenu: (e: React.MouseEvent<HTMLButtonElement>): void => {
      if (!onSelectToolKind) return;
      e.preventDefault();
      clearTimer();
      openPopup();
    },
    onClick: (): void => {
      if (openedByHoldRef.current) {
        openedByHoldRef.current = false;
        return;
      }
      setPopupOpen(false);
      onSelectIdle();
    },
  };
}

function SelectRailControl({
  props,
  selectActive,
}: {
  readonly props: RightRailProps;
  readonly selectActive: boolean;
}): ReactElement {
  const toolKind = props.selectToolKind ?? 'click';
  const toolMeta = SELECT_TOOL_ITEMS.find((item) => item.kind === toolKind) ?? {
    kind: 'click' as const,
    label: 'Select',
    icon: 'select' as const,
    hint: 'Tap or click to select',
  };
  const trigger = useSelectPopupTrigger(props.onChangeSelectToolKind, props.onSelectIdle);
  return (
    <>
      <RailButton
        buttonRef={trigger.buttonRef}
        testId="rail-select"
        icon={toolMeta.icon}
        label={toolKind === 'click' ? 'Select' : toolMeta.label}
        tooltip={
          toolKind === 'click'
            ? 'Select (Esc · hold or right-click for Box/Circle/Lasso/Paint)'
            : `Select · ${toolMeta.label} (Esc · hold or right-click to switch)`
        }
        active={selectActive}
        ariaPressed={selectActive}
        ariaExpanded={props.onChangeSelectToolKind ? trigger.popupOpen : undefined}
        flyoutCorner={Boolean(props.onChangeSelectToolKind)}
        onClick={trigger.onClick}
        onContextMenu={trigger.onContextMenu}
        onPointerDownExtra={trigger.onPointerDownExtra}
        onPointerMoveExtra={trigger.onPointerMoveExtra}
        onPointerUpExtra={trigger.onPointerUpExtra}
        onPointerCancelExtra={trigger.onPointerUpExtra}
        onButtonHint={props.onButtonHint}
      />
      {trigger.popupOpen && props.onChangeSelectToolKind ? (
        <SelectToolPopup
          toolKind={toolKind}
          modifierOp={props.selectModifierOp ?? 'replace'}
          anchorTopPx={trigger.anchorTopPx}
          onSelectToolKind={(next) => {
            props.onChangeSelectToolKind?.(next);
            props.onSelectIdle();
          }}
          onChangeModifierOp={props.onChangeSelectModifierOp ?? (() => undefined)}
          onClose={() => {
            trigger.setPopupOpen(false);
          }}
        />
      ) : null}
    </>
  );
}

function RightRailTopGroup(props: RightRailProps): ReactElement {
  const otherRightActive =
    Boolean(props.moveActive) ||
    Boolean(props.measureActive) ||
    Boolean(props.splineActive) ||
    Boolean(props.arrayActive) ||
    Boolean(props.alignActive);
  const selectActive = !otherRightActive && !props.toolPanelOpen && props.activeToolId === null;
  const splineLive = splineApplies(props.uiMode) && Boolean(props.onSpline);
  return (
    <>
      <SelectRailControl props={props} selectActive={selectActive} />
      <RailButton
        testId="rail-spline"
        icon="spline"
        label="Spline"
        tooltip={
          splineLive
            ? 'Spline (S)'
            : splineApplies(props.uiMode)
              ? 'Spline: coming later'
              : SPLINE_SKETCH_ONLY
        }
        active={props.splineActive}
        ariaPressed={props.splineActive}
        disabled={!splineLive}
        onClick={props.onSpline}
        onButtonHint={props.onButtonHint}
      />
      <RightRailTransformButtons {...props} />
    </>
  );
}

function RightRailUnitsToggle({
  displayUnit,
  onToggleUnits,
  onButtonHint,
}: {
  readonly displayUnit: DisplayUnit;
  readonly onToggleUnits: () => void;
  readonly onButtonHint?: ((hint: string | null) => void) | undefined;
}): ReactElement {
  const isInch = displayUnit === 'in';
  const hint = isInch ? 'Units: Inches (click for mm)' : 'Units: Millimetres (click for in)';
  return (
    <button
      type="button"
      className="rail-units"
      data-testid="rail-units-toggle"
      data-unit={displayUnit}
      aria-label={
        isInch
          ? 'Display units: inches (click for millimetres)'
          : 'Display units: millimetres (click for inches)'
      }
      aria-pressed={isInch}
      data-tooltip={hint}
      onClick={() => {
        onButtonHint?.(null);
        onToggleUnits();
      }}
      onPointerEnter={() => {
        onButtonHint?.(hint);
      }}
      onPointerLeave={() => {
        onButtonHint?.(null);
      }}
    >
      <span
        className={`rail-units__seg${!isInch ? ' rail-units__seg--on' : ''}`}
        aria-hidden="true"
      >
        mm
      </span>
      <span className={`rail-units__seg${isInch ? ' rail-units__seg--on' : ''}`} aria-hidden="true">
        in
      </span>
    </button>
  );
}

function buildUndoTooltip(props: RightRailProps): string {
  if (!props.canUndo) return 'Undo (Ctrl+Z): nothing to undo';
  return props.nextUndoLabel ? `Undo · ${props.nextUndoLabel} (Ctrl+Z)` : 'Undo (Ctrl+Z)';
}

function buildRedoTooltip(props: RightRailProps): string {
  if (!props.canRedo) return 'Redo (Ctrl+Y): nothing to redo';
  return props.nextRedoLabel ? `Redo · ${props.nextRedoLabel} (Ctrl+Y)` : 'Redo (Ctrl+Y)';
}

function RightRailBottomGroup(
  props: RightRailProps & { readonly snapButtonRef: RefObject<HTMLButtonElement | null> },
): ReactElement {
  return (
    <>
      <RailButton
        buttonRef={props.snapButtonRef}
        testId="rail-snap"
        icon="snap"
        label="Snap"
        tooltip="Snapping"
        active={props.snapMenuOpen}
        ariaExpanded={props.snapMenuOpen}
        dot={props.snapEnabled}
        dotTestId="snap-active-dot"
        onClick={props.onToggleSnapMenu}
        onButtonHint={props.onButtonHint}
      />
      <RailButton
        testId="rail-show"
        icon="eye"
        label="Show"
        tooltip="Show options"
        active={props.showMenuOpen}
        ariaExpanded={props.showMenuOpen}
        onClick={props.onToggleShowMenu}
        onButtonHint={props.onButtonHint}
      />
      {props.onToggleUnits ? (
        <RightRailUnitsToggle
          displayUnit={props.displayUnit ?? 'mm'}
          onToggleUnits={props.onToggleUnits}
          onButtonHint={props.onButtonHint}
        />
      ) : null}
      <div className="rail-spacer" />
      <div className="rail-sep" />
      <RailButton
        testId="rail-undo"
        icon="undo"
        label="Undo"
        tooltip={buildUndoTooltip(props)}
        disabled={!props.canUndo}
        onClick={props.onUndo}
        onButtonHint={props.onButtonHint}
      />
      <RailButton
        testId="rail-redo"
        icon="redo"
        label="Redo"
        tooltip={buildRedoTooltip(props)}
        disabled={!props.canRedo}
        onClick={props.onRedo}
        onButtonHint={props.onButtonHint}
      />
      <div className="rail-sep" />
      <RailButton
        testId="rail-settings"
        icon="settings"
        label="Settings"
        tooltip="Settings"
        active={props.settingsMenuOpen}
        ariaExpanded={props.settingsMenuOpen}
        onClick={props.onToggleSettingsMenu}
        onButtonHint={props.onButtonHint}
      />
    </>
  );
}

/** Global right rail. Every tool stays mounted; a tool that does not apply is disabled in place. */
export function RightRail(props: RightRailProps): ReactElement {
  const snapButtonRef = useSnapButtonAnchor(props.snapMenuOpen);
  return (
    <nav className="rail rail--right" aria-label="Edit, view, and settings">
      <RightRailTopGroup {...props} />
      <div className="rail-sep" />
      <RightRailBottomGroup {...props} snapButtonRef={snapButtonRef} />
    </nav>
  );
}
