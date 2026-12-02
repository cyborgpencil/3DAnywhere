import { useRef, type ReactElement } from 'react';
import { mmToDisplay, type DisplayUnit, type Vec3Mm } from '@3da/core';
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
export type MoveFieldKey = 'move-x' | 'move-y' | 'move-z';
/** Same keys as {@link MoveFieldKey}; the Move card (sketches, entities, planes) name. */
export type MoveAxisKey = MoveFieldKey;

/**
 * One Move panel for both entry points (DE-21 merge): the 3D gizmo passes `deltaMm` plus the Snap
 * row; the Move card passes display-unit `x` / `y` / `z`, `zEnabled` and `targetName`.
 */
export type MovePanelProps = {
  /** Gizmo: delta in mm (shown in the display unit). */
  readonly deltaMm?: Vec3Mm | undefined;
  /** Move card: distances already in the display unit (used when `deltaMm` is absent). */
  readonly x?: number | undefined;
  readonly y?: number | undefined;
  readonly z?: number | undefined;
  /** False inside a sketch: Z is read-only (in-plane move). Defaults to true. */
  readonly zEnabled?: boolean | undefined;
  /** What moves ("Sketch 2", "4 entities"), for the dialog name. */
  readonly targetName?: string | undefined;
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

const SNAP_OPTIONS = [
  { value: 'off', label: 'Off', testId: 'move-snap-off' },
  { value: '1mm', label: '1 mm', testId: 'move-snap-1mm' },
  { value: 'grid', label: 'Grid', testId: 'move-snap-grid' },
] as const;

const AXIS_ROWS: readonly {
  readonly axis: 'x' | 'y' | 'z';
  readonly key: MoveFieldKey;
  readonly label: string;
}[] = [
  { axis: 'x', key: 'move-x', label: 'X' },
  { axis: 'y', key: 'move-y', label: 'Y' },
  { axis: 'z', key: 'move-z', label: 'Z' },
];

function MoveSnapRow(props: {
  readonly snapMode: MoveSnapModeUi;
  readonly onSnapMode?: ((mode: MoveSnapModeUi) => void) | undefined;
}): ReactElement {
  return (
    <DialogSegmentedRow
      label="Snap"
      testId="move-snap"
      options={SNAP_OPTIONS}
      selectedValue={props.snapMode}
      onSelect={(val) => {
        if (val === 'off' || val === '1mm' || val === 'grid') {
          props.onSnapMode?.(val);
        }
      }}
    />
  );
}

/** Floating Move numeric panel using the shared v2 dialog controls and desktop keyboard rules. */
export function MovePanel(props: MovePanelProps): ReactElement {
  const dialogRef = useRef<HTMLElement>(null);
  const isDesktopInput = Boolean(props.showKeypadButton);
  useDialogAutoFocus(dialogRef, { trapFocus: isDesktopInput && !props.padVisible });
  const precision = props.displayPrecision ?? 0.01;
  const zEnabled = props.zEnabled ?? true;
  const { deltaMm } = props;
  const valueFor = (axis: 'x' | 'y' | 'z'): number | null => {
    if (axis === 'z' && !zEnabled) return null;
    if (deltaMm) return mmToDisplay(deltaMm[axis], props.displayUnit);
    return props[axis] ?? 0;
  };
  const applyDisabled = !props.canApply;
  const handleOpenMoveField = (key: string): void => {
    if (key === 'move-x' || key === 'move-y' || key === 'move-z') {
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
      {AXIS_ROWS.map((row) => (
        <DialogNumericRow
          key={row.key}
          fieldKey={row.key}
          label={row.label}
          testId={row.key}
          inputTestId={`${row.key}-input`}
          value={valueFor(row.axis)}
          unit={props.displayUnit}
          precision={precision}
          readOnly={row.axis === 'z' && !zEnabled}
          fallbackZero={deltaMm !== undefined}
          highlighted={props.editingFieldKey === null && props.activeAxis === row.axis}
          isEditing={props.editingFieldKey === row.key}
          editingBuffer={props.editingBuffer}
          showKeypadButton={props.showKeypadButton}
          padVisible={props.padVisible}
          dialogRef={dialogRef}
          applyDisabled={applyDisabled}
          onApply={props.onApply}
          onTogglePad={props.onTogglePad}
          onOpenField={handleOpenMoveField}
          onPadKey={props.onPadKey}
          onPadNext={props.onPadNext}
          onPadDone={props.onPadDone}
        />
      ))}

      {props.snapMode !== undefined && (
        <MoveSnapRow snapMode={props.snapMode} onSnapMode={props.onSnapMode} />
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
