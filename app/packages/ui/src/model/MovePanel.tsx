import { useRef, useState, type ReactElement } from 'react';
import { type DisplayUnit, type Vec3, type Vec3Mm } from '@3da/core';
import type { NumberPadKey } from '../numberpad';
import { DialogActionButtons } from '../popups/DialogControls';
import { OptionHelpPopover } from '../popups/OptionHelp';
import { handleDialogContainerKeyDown, useDialogAutoFocus } from '../popups/dialogHooks';
import {
  MoveAxisRows,
  MoveRotationRows,
  MoveScaleRows,
  MoveSnapRow,
  MoveUnlockRow,
  TransformHeader,
  TransformModeTabs,
  TransformOriginRow,
  isMoveKeyValid,
  resolveTransformHelpEntry,
  type MoveFieldKey,
  type MoveSnapModeUi,
  type TransformFieldSharedProps,
  type TransformMode,
  type TransformOriginInfo,
} from './MovePanelModeControls';
import '../popups/popups.css';
import './model-chrome.css';

export type {
  MoveAxisKey,
  MoveFieldKey,
  MoveSnapModeUi,
  TransformMode,
  TransformOriginInfo,
} from './MovePanelModeControls';

/**
 * One Transform/Move panel: in 3D Transform mode (`mode` set) shows separated Move/Rotate/Scale tabs
 * and stays open across body selection changes; in sketch Move card mode (`mode` omitted) shows
 * classic Move/Rotate inputs.
 */
export type MovePanelProps = {
  /** Active Transform gizmo mode (`'move' | 'rotate' | 'scale'`) for 3D Transform panel. */
  readonly mode?: TransformMode | undefined;
  readonly onChangeMode?: ((mode: TransformMode) => void) | undefined;
  /** Gizmo: delta in mm (shown in the display unit). */
  readonly deltaMm?: Vec3Mm | undefined;
  /** Optional Euler XYZ rotation angles in degrees. */
  readonly rotationDeg?: Vec3 | undefined;
  /** True when Rx/Ry/Rz rotation inputs are enabled (solids & whole sketches). */
  readonly rotationEnabled?: boolean | undefined;
  /** Scale factors (1,1,1 = identity). */
  readonly scale?: Vec3 | undefined;
  readonly uniformScale?: boolean | undefined;
  readonly onToggleUniformScale?: (() => void) | undefined;
  readonly nonUniformCommitBlocked?: boolean | undefined;
  readonly customOrigin?: TransformOriginInfo | null | undefined;
  readonly pickOriginActive?: boolean | undefined;
  readonly onTogglePickOrigin?: (() => void) | undefined;
  readonly onResetOrigin?: (() => void) | undefined;
  readonly noSelection?: boolean | undefined;
  /** Move card: distances already in the display unit (used when `deltaMm` is absent). */
  readonly x?: number | undefined;
  readonly y?: number | undefined;
  readonly z?: number | undefined;
  /** False inside a sketch: Z is read-only (in-plane move). Defaults to true. */
  readonly zEnabled?: boolean | undefined;
  /** Optional whole-sketch plane unlock toggle (`Unlock plane (Z)`). */
  readonly planeUnlock?: { readonly unlocked: boolean; readonly onToggle: () => void } | undefined;
  /** What moves ("Extrude 1", "2 bodies"), for the header pill/dialog name. */
  readonly targetName?: string | undefined;
  /** Feature name when reopening an existing Move timeline row for editing. */
  readonly editingName?: string | undefined;
  /** Snap row (gizmo only); hidden when absent. */
  readonly snapMode?: MoveSnapModeUi | undefined;
  readonly displayUnit: DisplayUnit;
  readonly displayPrecision?: number | undefined;
  readonly editingFieldKey: string | null;
  readonly editingBuffer: string;
  readonly activeAxis?: 'x' | 'y' | 'z' | null | undefined;
  readonly canApply: boolean;
  /** Inline reason shown inside the panel when locked constraints/dimensions block Move OK. */
  readonly blockedReason?: string | null | undefined;
  readonly onUnlockBlockers?: (() => void) | undefined;
  readonly showKeypadButton?: boolean | undefined;
  readonly padVisible?: boolean | undefined;
  readonly onTogglePad?: (() => void) | undefined;
  readonly onOpenField: (key: MoveFieldKey) => void;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
  readonly onSnapMode?: ((mode: MoveSnapModeUi) => void) | undefined;
  readonly onApply: () => void;
  readonly onCancel: () => void;
  readonly onClose?: (() => void) | undefined;
};

function renderTransformModeBody(args: {
  readonly props: MovePanelProps;
  readonly mode: TransformMode;
  readonly shared: TransformFieldSharedProps;
  readonly zEnabled: boolean;
  readonly activeHelpKey: string | null;
  readonly onToggleHelp: (key: string) => void;
}): ReactElement {
  const { props: p, mode, shared, zEnabled, activeHelpKey, onToggleHelp } = args;
  if (p.noSelection) {
    return (
      <div className="transform-empty-note" data-testid="transform-empty-note">
        Select a body in the viewport or Outliner to transform it.
      </div>
    );
  }
  if (mode === 'rotate') {
    return (
      <MoveRotationRows
        {...shared}
        rotationDeg={p.rotationDeg}
        hasPlaneUnlock={Boolean(p.planeUnlock)}
        planeUnlocked={p.planeUnlock?.unlocked}
        activeHelpKey={activeHelpKey}
        onToggleHelp={onToggleHelp}
      />
    );
  }
  if (mode === 'scale') {
    return (
      <MoveScaleRows
        {...shared}
        scale={p.scale}
        uniformScale={p.uniformScale ?? true}
        onToggleUniformScale={p.onToggleUniformScale}
        nonUniformCommitBlocked={p.nonUniformCommitBlocked}
        activeHelpKey={activeHelpKey}
        onToggleHelp={onToggleHelp}
      />
    );
  }
  return (
    <MoveAxisRows
      {...shared}
      deltaMm={p.deltaMm}
      x={p.x}
      y={p.y}
      z={p.z}
      zEnabled={zEnabled}
      activeHelpKey={activeHelpKey}
      onToggleHelp={onToggleHelp}
    />
  );
}

function MovePanelBody(props: {
  readonly panelProps: MovePanelProps;
  readonly shared: TransformFieldSharedProps;
  readonly zEnabled: boolean;
  readonly helpKey: string | null;
  readonly onToggleHelp: (key: string) => void;
}): ReactElement {
  const { panelProps: p, shared, zEnabled, helpKey, onToggleHelp } = props;
  const showRotationInCard =
    p.mode === undefined && ((p.rotationEnabled ?? false) || p.rotationDeg !== undefined);
  if (p.mode !== undefined) {
    return renderTransformModeBody({
      props: p,
      mode: p.mode,
      shared,
      zEnabled,
      activeHelpKey: helpKey,
      onToggleHelp,
    });
  }
  return (
    <>
      <MoveAxisRows {...shared} deltaMm={p.deltaMm} x={p.x} y={p.y} z={p.z} zEnabled={zEnabled} />
      {p.planeUnlock && <MoveUnlockRow planeUnlock={p.planeUnlock} />}
      {showRotationInCard && (
        <MoveRotationRows
          {...shared}
          rotationDeg={p.rotationDeg}
          hasPlaneUnlock={Boolean(p.planeUnlock)}
          planeUnlocked={p.planeUnlock?.unlocked}
        />
      )}
    </>
  );
}

function MovePanelTop(props: {
  readonly panelProps: MovePanelProps;
  readonly isTransform: boolean;
  readonly helpKey: string | null;
  readonly toggleHelp: (key: string) => void;
  readonly clearHelp: () => void;
}): ReactElement {
  const { panelProps: p, isTransform, helpKey, toggleHelp, clearHelp } = props;
  return (
    <>
      {isTransform ? (
        <TransformHeader
          editingName={p.editingName}
          targetName={p.targetName}
          noSelection={p.noSelection}
          onClose={p.onClose ?? p.onCancel}
        />
      ) : p.editingName ? (
        <div className="move-panel__hd" data-testid="move-panel-header">
          <span className="move-panel__hd-title">
            {p.editingName.split(' · ')[0] ?? p.editingName} · editing
          </span>
          {p.targetName ? <span className="move-panel__target">{p.targetName}</span> : null}
        </div>
      ) : null}

      {p.mode !== undefined && p.onChangeMode ? (
        <TransformModeTabs
          mode={p.mode}
          onChangeMode={p.onChangeMode}
          activeHelpKey={helpKey}
          onToggleHelp={toggleHelp}
        />
      ) : null}

      {isTransform && !p.noSelection && p.onTogglePickOrigin ? (
        <TransformOriginRow
          customOrigin={p.customOrigin}
          pickOriginActive={p.pickOriginActive}
          displayUnit={p.displayUnit}
          displayPrecision={p.displayPrecision ?? 0.01}
          activeHelpKey={helpKey}
          onToggleHelp={toggleHelp}
          onTogglePickOrigin={p.onTogglePickOrigin}
          onResetOrigin={p.onResetOrigin}
        />
      ) : null}

      {helpKey ? (
        <OptionHelpPopover
          entry={resolveTransformHelpEntry(helpKey, p.displayUnit)}
          onDismiss={clearHelp}
        />
      ) : null}
    </>
  );
}

function buildSharedFieldProps(
  props: MovePanelProps,
  dialogRef: { current: HTMLElement | null },
  firstFieldRef: { current: HTMLButtonElement | null },
  applyDisabled: boolean,
): TransformFieldSharedProps {
  return {
    displayUnit: props.displayUnit,
    displayPrecision: props.displayPrecision ?? 0.01,
    editingFieldKey: props.editingFieldKey,
    editingBuffer: props.editingBuffer,
    activeAxis: props.activeAxis,
    applyDisabled,
    showKeypadButton: props.showKeypadButton,
    padVisible: props.padVisible,
    dialogRef,
    firstFieldRef,
    onApply: props.onApply,
    onTogglePad: props.onTogglePad,
    onOpenField: (key: MoveFieldKey) => {
      if (isMoveKeyValid(key)) props.onOpenField(key);
    },
    onPadKey: props.onPadKey,
    onPadNext: props.onPadNext,
    onPadDone: props.onPadDone,
  };
}

function MoveBlockedBanner(props: {
  readonly blockedReason?: string | null | undefined;
  readonly onUnlockBlockers?: (() => void) | undefined;
}): ReactElement | null {
  if (!props.blockedReason) return null;
  return (
    <div className="move-blocked-banner" role="status" data-testid="move-blocked-banner">
      <span className="move-blocked-banner__text" data-testid="move-blocked-reason">
        {props.blockedReason}
      </span>
      {props.onUnlockBlockers ? (
        <button
          type="button"
          className="move-blocked-banner__btn"
          data-testid="move-unlock-blockers"
          onClick={props.onUnlockBlockers}
        >
          Unlock
        </button>
      ) : null}
    </div>
  );
}

/** Floating Transform / Move numeric panel using the shared v2 controls and desktop keyboard rules. */
export function MovePanel(props: MovePanelProps): ReactElement {
  const dialogRef = useRef<HTMLElement>(null);
  const firstFieldRef = useRef<HTMLButtonElement>(null);
  const [helpKey, setHelpKey] = useState<string | null>(null);
  useDialogAutoFocus(dialogRef, {
    trapFocus: Boolean(props.showKeypadButton) && !props.padVisible,
    initialFocusRef: firstFieldRef,
  });
  const applyDisabled = !props.canApply || Boolean(props.noSelection);
  const isTransform = props.mode !== undefined;
  const toggleHelp = (key: string): void => {
    setHelpKey((cur) => (cur === key ? null : key));
  };
  const shared = buildSharedFieldProps(props, dialogRef, firstFieldRef, applyDisabled);

  return (
    <section
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-label={props.targetName ? `Transform ${props.targetName}` : 'Transform options'}
      className="dlg-card extrude-panel move-panel"
      data-testid="move-panel"
      onKeyDown={(e) => {
        handleDialogContainerKeyDown(e, applyDisabled, props.onApply);
      }}
    >
      <MovePanelTop
        panelProps={props}
        isTransform={isTransform}
        helpKey={helpKey}
        toggleHelp={toggleHelp}
        clearHelp={() => {
          setHelpKey(null);
        }}
      />
      <MovePanelBody
        panelProps={props}
        shared={shared}
        zEnabled={props.zEnabled ?? true}
        helpKey={helpKey}
        onToggleHelp={toggleHelp}
      />
      {props.snapMode !== undefined && !props.noSelection && (
        <MoveSnapRow
          snapMode={props.snapMode}
          displayUnit={props.displayUnit}
          mode={props.mode}
          activeHelpKey={helpKey}
          onToggleHelp={isTransform ? toggleHelp : undefined}
          onSnapMode={props.onSnapMode}
        />
      )}
      <MoveBlockedBanner
        blockedReason={props.blockedReason}
        onUnlockBlockers={props.onUnlockBlockers}
      />
      <DialogActionButtons
        cancelLabel={isTransform ? 'Close' : 'Cancel'}
        cancelTestId="move-cancel"
        applyTestId="move-apply"
        applyDisabled={applyDisabled}
        disabledReason={props.blockedReason ?? undefined}
        readyGlow={props.canApply && !props.noSelection}
        onCancel={props.onCancel}
        onApply={props.onApply}
      />
    </section>
  );
}
