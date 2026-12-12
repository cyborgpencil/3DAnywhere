import { useRef, type ReactElement } from 'react';
import { mmToDisplay, type DisplayUnit, type Vec3, type Vec3Mm } from '@3da/core';
import type { NumberPadKey } from '../numberpad';
import {
  DialogActionButtons,
  DialogNumericRow,
  DialogSegmentedRow,
} from '../popups/DialogControls';
import { handleDialogContainerKeyDown, useDialogAutoFocus } from '../popups/dialogHooks';
import '../popups/popups.css';
import './model-chrome.css';

export type MoveSnapModeUi = 'off' | '1mm' | 'grid';
export type MoveFieldKey = 'move-x' | 'move-y' | 'move-z' | 'move-rx' | 'move-ry' | 'move-rz';
/** Same keys as {@link MoveFieldKey}; the Move card (sketches, entities, planes) name. */
export type MoveAxisKey = MoveFieldKey;

/**
 * One Move panel for both entry points (merge): the 3D gizmo passes `deltaMm` plus the Snap
 * row; the Move card passes display-unit `x` / `y` / `z`, `zEnabled` and `targetName`.
 */
export type MovePanelProps = {
  /** Gizmo: delta in mm (shown in the display unit). */
  readonly deltaMm?: Vec3Mm | undefined;
  /** Optional Euler XYZ rotation angles in degrees. */
  readonly rotationDeg?: Vec3 | undefined;
  /** True when Rx/Ry/Rz rotation inputs are enabled (solids & whole sketches). */
  readonly rotationEnabled?: boolean | undefined;
  /** Move card: distances already in the display unit (used when `deltaMm` is absent). */
  readonly x?: number | undefined;
  readonly y?: number | undefined;
  readonly z?: number | undefined;
  /** False inside a sketch: Z is read-only (in-plane move). Defaults to true. */
  readonly zEnabled?: boolean | undefined;
  /** Optional whole-sketch plane unlock toggle (`Unlock plane (Z)`). */
  readonly planeUnlock?: { readonly unlocked: boolean; readonly onToggle: () => void } | undefined;
  /** What moves ("Sketch 2", "4 entities"), for the dialog name. */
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
};

function snapOptionsFor(unit: DisplayUnit) {
  return [
    { value: 'off', label: 'Off', testId: 'move-snap-off' },
    { value: '1mm', label: unit === 'in' ? '0.039 in' : '1 mm', testId: 'move-snap-1mm' },
    { value: 'grid', label: 'Grid', testId: 'move-snap-grid' },
  ] as const;
}

const AXIS_ROWS: readonly {
  readonly axis: 'x' | 'y' | 'z';
  readonly key: MoveFieldKey;
  readonly label: string;
}[] = [
  { axis: 'x', key: 'move-x', label: 'X' },
  { axis: 'y', key: 'move-y', label: 'Y' },
  { axis: 'z', key: 'move-z', label: 'Z' },
];

const ROTATION_ROWS: readonly {
  readonly axis: 'x' | 'y' | 'z';
  readonly key: MoveFieldKey;
  readonly label: string;
}[] = [
  { axis: 'x', key: 'move-rx', label: 'Rx' },
  { axis: 'y', key: 'move-ry', label: 'Ry' },
  { axis: 'z', key: 'move-rz', label: 'Rz' },
];

function MoveSnapRow(props: {
  readonly snapMode: MoveSnapModeUi;
  readonly displayUnit: DisplayUnit;
  readonly onSnapMode?: ((mode: MoveSnapModeUi) => void) | undefined;
}): ReactElement {
  return (
    <DialogSegmentedRow
      label="Snap"
      testId="move-snap"
      options={snapOptionsFor(props.displayUnit)}
      selectedValue={props.snapMode}
      onSelect={(val) => {
        if (val === 'off' || val === '1mm' || val === 'grid') {
          props.onSnapMode?.(val);
        }
      }}
    />
  );
}

function MoveUnlockRow(props: {
  readonly planeUnlock: NonNullable<MovePanelProps['planeUnlock']>;
}): ReactElement {
  return (
    <div className="move-unlock-row">
      <button
        type="button"
        className={`move-unlock-btn${props.planeUnlock.unlocked ? ' move-unlock-btn--active' : ''}`}
        data-testid="move-unlock-plane"
        aria-pressed={props.planeUnlock.unlocked}
        title="Unlock the sketch plane to move along Z or tilt in 3D"
        onClick={props.planeUnlock.onToggle}
      >
        {props.planeUnlock.unlocked ? 'Plane unlocked (Z/3D)' : 'Unlock plane (Z)'}
      </button>
    </div>
  );
}

function MoveRotationRows(props: {
  readonly props: MovePanelProps;
  readonly dialogRef: { readonly current: HTMLElement | null };
  readonly applyDisabled: boolean;
  readonly onOpenMoveField: (key: string) => void;
}): ReactElement {
  const { props: p } = props;
  const rotLocked = (axis: 'x' | 'y' | 'z'): boolean =>
    Boolean(p.planeUnlock && !p.planeUnlock.unlocked && axis !== 'z');
  return (
    <>
      {ROTATION_ROWS.map((row) => (
        <DialogNumericRow
          key={row.key}
          fieldKey={row.key}
          label={row.label}
          testId={row.key}
          inputTestId={`${row.key}-input`}
          value={rotLocked(row.axis) ? null : (p.rotationDeg?.[row.axis] ?? 0)}
          unit="°"
          precision={0.1}
          readOnly={rotLocked(row.axis)}
          fallbackZero={true}
          highlighted={false}
          isEditing={p.editingFieldKey === row.key}
          editingBuffer={p.editingBuffer}
          showKeypadButton={p.showKeypadButton}
          padVisible={p.padVisible}
          dialogRef={props.dialogRef}
          applyDisabled={props.applyDisabled}
          onApply={p.onApply}
          onTogglePad={p.onTogglePad}
          onOpenField={props.onOpenMoveField}
          onPadKey={p.onPadKey}
          onPadNext={p.onPadNext}
          onPadDone={p.onPadDone}
        />
      ))}
    </>
  );
}

function MoveAxisRows(props: {
  readonly props: MovePanelProps;
  readonly dialogRef: { readonly current: HTMLElement | null };
  readonly applyDisabled: boolean;
  readonly precision: number;
  readonly zEnabled: boolean;
  readonly onOpenMoveField: (key: string) => void;
}): ReactElement {
  const { props: p, zEnabled, precision } = props;
  const valueFor = (axis: 'x' | 'y' | 'z'): number | null => {
    if (axis === 'z' && !zEnabled) return null;
    if (p.deltaMm) return mmToDisplay(p.deltaMm[axis], p.displayUnit);
    return p[axis] ?? 0;
  };
  return (
    <>
      {AXIS_ROWS.map((row) => (
        <DialogNumericRow
          key={row.key}
          fieldKey={row.key}
          label={row.label}
          testId={row.key}
          inputTestId={`${row.key}-input`}
          value={valueFor(row.axis)}
          unit={p.displayUnit}
          precision={precision}
          readOnly={row.axis === 'z' && !zEnabled}
          fallbackZero={p.deltaMm !== undefined}
          highlighted={p.editingFieldKey === null && p.activeAxis === row.axis}
          isEditing={p.editingFieldKey === row.key}
          editingBuffer={p.editingBuffer}
          showKeypadButton={p.showKeypadButton}
          padVisible={p.padVisible}
          dialogRef={props.dialogRef}
          applyDisabled={props.applyDisabled}
          onApply={p.onApply}
          onTogglePad={p.onTogglePad}
          onOpenField={props.onOpenMoveField}
          onPadKey={p.onPadKey}
          onPadNext={p.onPadNext}
          onPadDone={p.onPadDone}
        />
      ))}
    </>
  );
}

/** Floating Move numeric panel using the shared v2 dialog controls and desktop keyboard rules. */
export function MovePanel(props: MovePanelProps): ReactElement {
  const dialogRef = useRef<HTMLElement>(null);
  const isDesktopInput = Boolean(props.showKeypadButton);
  useDialogAutoFocus(dialogRef, { trapFocus: isDesktopInput && !props.padVisible });
  const precision = props.displayPrecision ?? 0.01;
  const zEnabled = props.zEnabled ?? true;
  const showRotation = (props.rotationEnabled ?? false) || props.rotationDeg !== undefined;
  const applyDisabled = !props.canApply;
  const handleOpenMoveField = (key: string): void => {
    if (
      key === 'move-x' ||
      key === 'move-y' ||
      key === 'move-z' ||
      key === 'move-rx' ||
      key === 'move-ry' ||
      key === 'move-rz'
    ) {
      props.onOpenField(key);
    }
  };

  return (
    <section
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-label={props.targetName ? `Move ${props.targetName} options` : 'Move options'}
      className="dlg-card extrude-panel move-panel"
      data-testid="move-panel"
      onKeyDown={(e) => {
        handleDialogContainerKeyDown(e, applyDisabled, props.onApply);
      }}
    >
      {props.editingName ? (
        <div className="move-panel__hd" data-testid="move-panel-header">
          <span className="move-panel__hd-title">
            {props.editingName.split(' · ')[0] ?? props.editingName} · editing
          </span>
          {props.targetName ? <span className="move-panel__target">{props.targetName}</span> : null}
        </div>
      ) : null}

      <MoveAxisRows
        props={props}
        dialogRef={dialogRef}
        applyDisabled={applyDisabled}
        precision={precision}
        zEnabled={zEnabled}
        onOpenMoveField={handleOpenMoveField}
      />

      {props.planeUnlock && <MoveUnlockRow planeUnlock={props.planeUnlock} />}

      {showRotation && (
        <MoveRotationRows
          props={props}
          dialogRef={dialogRef}
          applyDisabled={applyDisabled}
          onOpenMoveField={handleOpenMoveField}
        />
      )}

      {props.snapMode !== undefined && (
        <MoveSnapRow
          snapMode={props.snapMode}
          displayUnit={props.displayUnit}
          onSnapMode={props.onSnapMode}
        />
      )}

      <DialogActionButtons
        cancelTestId="move-cancel"
        applyTestId="move-apply"
        applyDisabled={applyDisabled}
        readyGlow={props.canApply}
        onCancel={props.onCancel}
        onApply={props.onApply}
      />
    </section>
  );
}
