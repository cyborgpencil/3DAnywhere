import { useRef, type ReactElement, type RefObject } from 'react';
import { mmToDisplay, type ChamferType, type DisplayUnit, type FilletMode } from '@3da/core';
import {
  DialogActionButtons,
  DialogNumericRow,
  DialogSegmentedRow,
  handleDialogContainerKeyDown,
  useDialogAutoFocus,
  type DialogSegmentedOption,
  type NumberPadKey,
} from '@3da/ui';
import type { FilletDraft, FilletFieldKey } from '../types';
import './fillet-panel.css';

export type FilletPanelProps = {
  readonly draft: FilletDraft;
  readonly featureName: string;
  readonly contextLabel: string;
  readonly tangentAddedCount: number;
  readonly displayUnit: DisplayUnit;
  readonly displayPrecision?: number | undefined;
  readonly editingFieldKey: string | null;
  readonly editingBuffer: string;
  readonly canApply: boolean;
  readonly disabledReason?: string | undefined;
  readonly previewError?: string | null | undefined;
  readonly unpickableReason?: string | null | undefined;
  readonly showKeypadButton?: boolean | undefined;
  readonly padVisible?: boolean | undefined;
  readonly onTogglePad?: (() => void) | undefined;
  readonly onOpenField: (key: FilletFieldKey) => void;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
  readonly onUpdateDraft: (patch: Partial<FilletDraft>) => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
};

const FILLET_MODE_OPTIONS: readonly DialogSegmentedOption[] = [
  { value: 'fillet', label: 'Fillet', testId: 'fillet-mode-fillet' },
  { value: 'chamfer', label: 'Chamfer', testId: 'fillet-mode-chamfer' },
];

const FILLET_TYPE_OPTIONS: readonly DialogSegmentedOption[] = [
  { value: 'constant', label: 'Constant', testId: 'fillet-type-constant' },
  {
    value: 'variable',
    label: 'Variable',
    testId: 'fillet-type-variable',
    disabled: true,
    tooltip: 'Variable radius: coming later',
  },
];

const CHAMFER_TYPE_OPTIONS: readonly DialogSegmentedOption[] = [
  { value: 'equal', label: 'Equal', testId: 'chamfer-type-equal' },
  { value: 'two-distances', label: '2 dist.', testId: 'chamfer-type-two-distances' },
  { value: 'distance-angle', label: 'Dist. + ∠', testId: 'chamfer-type-distance-angle' },
];

const TANGENT_CHAIN_OPTIONS: readonly DialogSegmentedOption[] = [
  { value: 'on', label: 'On', testId: 'fillet-tangent-on' },
  { value: 'off', label: 'Off', testId: 'fillet-tangent-off' },
];

function FilletModeRows(props: {
  readonly draft: FilletDraft;
  readonly displayUnit: DisplayUnit;
  readonly precision: number;
  readonly editingFieldKey: string | null;
  readonly editingBuffer: string;
  readonly showKeypadButton?: boolean | undefined;
  readonly padVisible?: boolean | undefined;
  readonly dialogRef: RefObject<HTMLElement | null>;
  readonly applyDisabled: boolean;
  readonly onApply: () => void;
  readonly onTogglePad?: (() => void) | undefined;
  readonly onOpenField: (key: FilletFieldKey) => void;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
}): ReactElement {
  return (
    <>
      <DialogNumericRow
        fieldKey="fillet-radius"
        label="Radius"
        testId="fillet-radius"
        inputTestId="fillet-radius-input"
        value={mmToDisplay(props.draft.radiusMm, props.displayUnit)}
        unit={props.displayUnit}
        precision={props.precision}
        fallbackZero
        isEditing={props.editingFieldKey === 'fillet-radius'}
        editingBuffer={props.editingBuffer}
        showKeypadButton={props.showKeypadButton}
        padVisible={props.padVisible}
        dialogRef={props.dialogRef}
        applyDisabled={props.applyDisabled}
        onApply={props.onApply}
        onTogglePad={props.onTogglePad}
        onOpenField={(k) => {
          props.onOpenField(k as FilletFieldKey);
        }}
        onPadKey={props.onPadKey}
        onPadNext={props.onPadNext}
        onPadDone={props.onPadDone}
      />
      <DialogSegmentedRow
        label="Type"
        testId="fillet-type"
        options={FILLET_TYPE_OPTIONS}
        selectedValue="constant"
      />
    </>
  );
}

function ChamferExtraRow(props: {
  readonly draft: FilletDraft;
  readonly displayUnit: DisplayUnit;
  readonly precision: number;
  readonly editingFieldKey: string | null;
  readonly editingBuffer: string;
  readonly showKeypadButton?: boolean | undefined;
  readonly padVisible?: boolean | undefined;
  readonly dialogRef: RefObject<HTMLElement | null>;
  readonly applyDisabled: boolean;
  readonly onApply: () => void;
  readonly onTogglePad?: (() => void) | undefined;
  readonly onOpenField: (key: FilletFieldKey) => void;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
}): ReactElement | null {
  const { draft } = props;
  if (draft.chamferType === 'two-distances') {
    return (
      <DialogNumericRow
        fieldKey="fillet-distance2"
        label="Distance 2"
        testId="fillet-distance2"
        inputTestId="fillet-distance2-input"
        value={mmToDisplay(draft.distance2Mm, props.displayUnit)}
        unit={props.displayUnit}
        precision={props.precision}
        fallbackZero
        isEditing={props.editingFieldKey === 'fillet-distance2'}
        editingBuffer={props.editingBuffer}
        showKeypadButton={props.showKeypadButton}
        padVisible={props.padVisible}
        dialogRef={props.dialogRef}
        applyDisabled={props.applyDisabled}
        onApply={props.onApply}
        onTogglePad={props.onTogglePad}
        onOpenField={(k) => {
          props.onOpenField(k as FilletFieldKey);
        }}
        onPadKey={props.onPadKey}
        onPadNext={props.onPadNext}
        onPadDone={props.onPadDone}
      />
    );
  }
  if (draft.chamferType === 'distance-angle') {
    return (
      <DialogNumericRow
        fieldKey="fillet-angle"
        label="Angle"
        testId="fillet-angle"
        inputTestId="fillet-angle-input"
        value={draft.angleDeg}
        unit="°"
        precision={0.1}
        fallbackZero
        isEditing={props.editingFieldKey === 'fillet-angle'}
        editingBuffer={props.editingBuffer}
        showKeypadButton={props.showKeypadButton}
        padVisible={props.padVisible}
        dialogRef={props.dialogRef}
        applyDisabled={props.applyDisabled}
        onApply={props.onApply}
        onTogglePad={props.onTogglePad}
        onOpenField={(k) => {
          props.onOpenField(k as FilletFieldKey);
        }}
        onPadKey={props.onPadKey}
        onPadNext={props.onPadNext}
        onPadDone={props.onPadDone}
      />
    );
  }
  return null;
}

function ChamferModeRows(props: {
  readonly draft: FilletDraft;
  readonly displayUnit: DisplayUnit;
  readonly precision: number;
  readonly editingFieldKey: string | null;
  readonly editingBuffer: string;
  readonly showKeypadButton?: boolean | undefined;
  readonly padVisible?: boolean | undefined;
  readonly dialogRef: RefObject<HTMLElement | null>;
  readonly applyDisabled: boolean;
  readonly onApply: () => void;
  readonly onTogglePad?: (() => void) | undefined;
  readonly onOpenField: (key: FilletFieldKey) => void;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
  readonly onUpdateDraft: (patch: Partial<FilletDraft>) => void;
}): ReactElement {
  const { draft } = props;
  const dist1Label = draft.chamferType === 'two-distances' ? 'Distance 1' : 'Distance';
  return (
    <>
      <DialogSegmentedRow
        label="Type"
        testId="chamfer-type"
        options={CHAMFER_TYPE_OPTIONS}
        selectedValue={draft.chamferType}
        onSelect={(val) => {
          props.onUpdateDraft({ chamferType: val as ChamferType });
        }}
      />
      <DialogNumericRow
        fieldKey="fillet-distance"
        label={dist1Label}
        testId="fillet-distance"
        inputTestId="fillet-distance-input"
        value={mmToDisplay(draft.distanceMm, props.displayUnit)}
        unit={props.displayUnit}
        precision={props.precision}
        fallbackZero
        isEditing={props.editingFieldKey === 'fillet-distance'}
        editingBuffer={props.editingBuffer}
        showKeypadButton={props.showKeypadButton}
        padVisible={props.padVisible}
        dialogRef={props.dialogRef}
        applyDisabled={props.applyDisabled}
        onApply={props.onApply}
        onTogglePad={props.onTogglePad}
        onOpenField={(k) => {
          props.onOpenField(k as FilletFieldKey);
        }}
        onPadKey={props.onPadKey}
        onPadNext={props.onPadNext}
        onPadDone={props.onPadDone}
      />
      <ChamferExtraRow {...props} />
    </>
  );
}

/** Floating Fillet / Chamfer card matching design/solid-tools/mockups/solid-07-fillet-panel.html. */
function FilletResultBox(props: {
  readonly edgeCount: number;
  readonly tangentAddedCount: number;
  readonly warningText: string | null;
}): ReactElement {
  return (
    <>
      <div className="fillet-panel__res" data-testid="fillet-result">
        <div>
          Edges <b>{props.edgeCount} picked</b> · <b>{props.tangentAddedCount}</b> added by the
          tangent chain
        </div>
        <div className="fillet-panel__note">
          Fails (and keeps the last good solid) if the size is bigger than the faces it touches.
        </div>
      </div>

      {props.warningText ? (
        <div className="warn" role="status" data-testid="fillet-warn">
          {props.warningText}
        </div>
      ) : null}
    </>
  );
}

function FilletPanelModeFields(props: {
  readonly panelProps: FilletPanelProps;
  readonly precision: number;
  readonly dialogRef: RefObject<HTMLElement | null>;
  readonly applyDisabled: boolean;
}): ReactElement {
  const { panelProps: p, precision, dialogRef, applyDisabled } = props;
  if (p.draft.mode === 'fillet') {
    return (
      <FilletModeRows
        draft={p.draft}
        displayUnit={p.displayUnit}
        precision={precision}
        editingFieldKey={p.editingFieldKey}
        editingBuffer={p.editingBuffer}
        showKeypadButton={p.showKeypadButton}
        padVisible={p.padVisible}
        dialogRef={dialogRef}
        applyDisabled={applyDisabled}
        onApply={p.onApply}
        onTogglePad={p.onTogglePad}
        onOpenField={p.onOpenField}
        onPadKey={p.onPadKey}
        onPadNext={p.onPadNext}
        onPadDone={p.onPadDone}
      />
    );
  }
  return (
    <ChamferModeRows
      draft={p.draft}
      displayUnit={p.displayUnit}
      precision={precision}
      editingFieldKey={p.editingFieldKey}
      editingBuffer={p.editingBuffer}
      showKeypadButton={p.showKeypadButton}
      padVisible={p.padVisible}
      dialogRef={dialogRef}
      applyDisabled={applyDisabled}
      onApply={p.onApply}
      onTogglePad={p.onTogglePad}
      onOpenField={p.onOpenField}
      onPadKey={p.onPadKey}
      onPadNext={p.onPadNext}
      onPadDone={p.onPadDone}
      onUpdateDraft={p.onUpdateDraft}
    />
  );
}

export function FilletPanel(props: FilletPanelProps): ReactElement {
  const dialogRef = useRef<HTMLElement>(null);
  const isDesktopInput = Boolean(props.showKeypadButton);
  useDialogAutoFocus(dialogRef, { trapFocus: isDesktopInput && !props.padVisible });
  const precision = props.displayPrecision ?? 0.01;
  const applyDisabled = !props.canApply;
  const warningText = props.previewError ?? props.unpickableReason ?? null;

  return (
    <section
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-label={props.draft.mode === 'chamfer' ? 'Chamfer options' : 'Fillet options'}
      className="dlg-card fillet-panel"
      data-testid="fillet-panel"
      onKeyDown={(e) => {
        handleDialogContainerKeyDown(e, applyDisabled, props.onApply);
      }}
    >
      <div className="fillet-panel__ctx">
        <span>{props.contextLabel}</span>
        <span>{props.featureName}</span>
      </div>

      <DialogSegmentedRow
        label="Mode"
        testId="fillet-mode"
        options={FILLET_MODE_OPTIONS}
        selectedValue={props.draft.mode}
        onSelect={(val) => {
          props.onUpdateDraft({ mode: val as FilletMode });
        }}
      />

      <FilletPanelModeFields
        panelProps={props}
        precision={precision}
        dialogRef={dialogRef}
        applyDisabled={applyDisabled}
      />

      <DialogSegmentedRow
        label="Tangent chain"
        testId="fillet-tangent-chain"
        options={TANGENT_CHAIN_OPTIONS}
        selectedValue={props.draft.tangentChain ? 'on' : 'off'}
        onSelect={(val) => {
          props.onUpdateDraft({ tangentChain: val === 'on' });
        }}
      />

      <FilletResultBox
        edgeCount={props.draft.edges.length}
        tangentAddedCount={props.tangentAddedCount}
        warningText={warningText}
      />

      <DialogActionButtons
        cancelTestId="fillet-cancel"
        applyTestId="fillet-apply"
        applyDisabled={applyDisabled}
        disabledReason={props.disabledReason ?? 'OK: pick at least one edge'}
        readyGlow={!applyDisabled}
        onCancel={props.onCancel}
        onApply={props.onApply}
      />
    </section>
  );
}
