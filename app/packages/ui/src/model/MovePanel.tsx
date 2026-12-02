import { useRef, type ReactElement } from 'react';
import type { NumberPadKey } from '../numberpad';
import { DialogActionButtons, DialogNumericRow } from '../popups/DialogControls';
import { handleDialogContainerKeyDown, useDialogAutoFocus } from '../popups/dialogHooks';
import '../popups/popups.css';
import './model-chrome.css';

export type MoveAxisKey = 'move-x' | 'move-y' | 'move-z';

export type MovePanelProps = {
  /** Distances in the display unit; Z is ignored while `zEnabled` is false (in a sketch). */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly zEnabled: boolean;
  readonly displayUnit: string;
  readonly displayPrecision?: number | undefined;
  /** What moves ("Sketch 2", "4 entities"), for the dialog name. */
  readonly targetName: string;
  readonly editingFieldKey: string | null;
  readonly editingBuffer: string;
  readonly canApply: boolean;
  readonly showKeypadButton?: boolean | undefined;
  readonly padVisible?: boolean | undefined;
  readonly onTogglePad?: (() => void) | undefined;
  readonly onOpenField: (key: MoveAxisKey) => void;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
};

const AXES: ReadonlyArray<{
  readonly key: MoveAxisKey;
  readonly label: string;
  readonly id: string;
}> = [
  { key: 'move-x', label: 'X', id: 'x' },
  { key: 'move-y', label: 'Y', id: 'y' },
  { key: 'move-z', label: 'Z', id: 'z' },
];

function isAxisKey(key: string): key is MoveAxisKey {
  return key === 'move-x' || key === 'move-y' || key === 'move-z';
}

/** Move card: exact X / Y / Z distance entry in the same dialog style as Extrude and the tools. */
export function MovePanel(props: MovePanelProps): ReactElement {
  const dialogRef = useRef<HTMLElement>(null);
  const isDesktopInput = Boolean(props.showKeypadButton);
  useDialogAutoFocus(dialogRef, { trapFocus: isDesktopInput && !props.padVisible });
  const values = { x: props.x, y: props.y, z: props.z } as const;
  const applyDisabled = !props.canApply;
  return (
    <section
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-label={`Move ${props.targetName} options`}
      className="dlg-card pop move-panel"
      data-testid="move-panel"
      onKeyDown={(e) => {
        handleDialogContainerKeyDown(e, applyDisabled, props.onApply);
      }}
    >
      {AXES.map((axis) => {
        const readOnly = axis.id === 'z' && !props.zEnabled;
        return (
          <DialogNumericRow
            key={axis.key}
            fieldKey={axis.key}
            label={axis.label}
            testId={`move-${axis.id}`}
            inputTestId={`move-${axis.id}-input`}
            value={readOnly ? null : values[axis.id as 'x' | 'y' | 'z']}
            unit={props.displayUnit}
            precision={props.displayPrecision ?? 0.01}
            readOnly={readOnly}
            fallbackZero={false}
            isEditing={props.editingFieldKey === axis.key}
            editingBuffer={props.editingBuffer}
            showKeypadButton={props.showKeypadButton}
            padVisible={props.padVisible}
            dialogRef={dialogRef}
            applyDisabled={applyDisabled}
            onApply={props.onApply}
            onTogglePad={props.onTogglePad}
            onOpenField={(key) => {
              if (isAxisKey(key)) props.onOpenField(key);
            }}
            onPadKey={props.onPadKey}
            onPadNext={props.onPadNext}
            onPadDone={props.onPadDone}
          />
        );
      })}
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
