import { useRef, useState, type ReactElement, type RefObject } from 'react';
import {
  formatLength,
  mmToDisplay,
  type DisplayUnit,
  type NodeId,
  type PatternBaseAxis,
  type PatternDistanceMode,
  type PatternResultMode,
} from '@3da/core';
import {
  DialogActionButtons,
  DialogNumericRow,
  DialogSegmentedRow,
  OptionHelpBadge,
  OptionHelpPopover,
  handleDialogContainerKeyDown,
  useDialogAutoFocus,
  type DialogSegmentedOption,
  type NumberPadKey,
} from '@3da/ui';
import './pattern-panel.css';
import { MAX_LINEAR_PATTERN_PREVIEW_COUNT, type PatternCustomDirection } from './manifest';
import {
  PatternBodyRow,
  PatternDirectionRow,
  type PatternBodyOption,
} from './PatternPanelSections';
import {
  PATTERN_COUNT_HELP,
  PATTERN_MODE_HELP,
  patternDistanceHelp,
  resolvePatternHelpEntry,
} from './patternHelp';

export type { PatternBodyOption } from './PatternPanelSections';

export type PatternPanelProps = {
  readonly bodies: readonly PatternBodyOption[];
  readonly bodyId: NodeId;
  readonly axis: PatternBaseAxis;
  readonly flip: boolean;
  readonly customDir: PatternCustomDirection | null;
  readonly count: number;
  readonly distanceMode: PatternDistanceMode;
  readonly distanceMm: number;
  readonly result: PatternResultMode;
  readonly totalSpanMm: number;
  readonly warningMessage: string | null;
  readonly errorMessage: string | null;
  readonly displayUnit: DisplayUnit;
  readonly displayPrecision?: number | undefined;
  readonly editingFieldKey: string | null;
  readonly editingBuffer: string;
  readonly canApply: boolean;
  readonly editing?: boolean | undefined;
  readonly showKeypadButton?: boolean | undefined;
  readonly padVisible?: boolean | undefined;
  readonly onTogglePad?: (() => void) | undefined;
  readonly onSelectBody: (bodyId: NodeId) => void;
  readonly onAxis: (axis: PatternBaseAxis) => void;
  readonly onClearCustomDir: () => void;
  readonly onFlip: () => void;
  readonly onDistanceMode: (mode: PatternDistanceMode) => void;
  readonly onResult: (result: PatternResultMode) => void;
  readonly onOpenField: (key: 'pattern-count' | 'pattern-distance') => void;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
};

type CommonNumPadHandlers = {
  readonly isEditing: boolean;
  readonly editingBuffer: string;
  readonly showKeypadButton?: boolean | undefined;
  readonly padVisible: boolean;
  readonly dialogRef: RefObject<HTMLElement | null>;
  readonly applyDisabled: boolean;
  readonly onApply: () => void;
  readonly onTogglePad?: (() => void) | undefined;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
};

function PatternDistanceField({
  props,
  precision,
  common,
  helpActiveKey,
  onToggleHelp,
}: {
  readonly props: PatternPanelProps;
  readonly precision: number;
  readonly common: CommonNumPadHandlers;
  readonly helpActiveKey: string | null;
  readonly onToggleHelp: (key: string) => void;
}): ReactElement {
  const distanceLabel = props.distanceMode === 'total' ? 'Total' : 'Spacing';
  const distHelp = patternDistanceHelp(props.distanceMode, props.displayUnit);
  return (
    <DialogNumericRow
      {...common}
      fieldKey="pattern-distance"
      label={distanceLabel}
      tooltip={distHelp}
      labelTrailing={
        <OptionHelpBadge
          label={distanceLabel}
          helpText={distHelp}
          active={helpActiveKey === 'pattern-distance'}
          testId="pattern-help-distance"
          onToggle={() => {
            onToggleHelp('pattern-distance');
          }}
        />
      }
      testId="pattern-distance"
      inputTestId="pattern-distance-input"
      value={mmToDisplay(props.distanceMm, props.displayUnit)}
      unit={props.displayUnit}
      precision={precision}
      fallbackZero
      isEditing={props.editingFieldKey === 'pattern-distance'}
      onOpenField={(key) => {
        if (key === 'pattern-distance') props.onOpenField(key);
      }}
    />
  );
}

function PatternCountField({
  props,
  countBtnRef,
  common,
  helpActiveKey,
  onToggleHelp,
}: {
  readonly props: PatternPanelProps;
  readonly countBtnRef: RefObject<HTMLButtonElement | null>;
  readonly common: CommonNumPadHandlers;
  readonly helpActiveKey: string | null;
  readonly onToggleHelp: (key: string) => void;
}): ReactElement {
  return (
    <DialogNumericRow
      {...common}
      fieldKey="pattern-count"
      label="Count"
      tooltip={PATTERN_COUNT_HELP}
      labelTrailing={
        <OptionHelpBadge
          label="Count"
          helpText={PATTERN_COUNT_HELP}
          active={helpActiveKey === 'pattern-count'}
          testId="pattern-help-count"
          onToggle={() => {
            onToggleHelp('pattern-count');
          }}
        />
      }
      testId="pattern-count"
      inputTestId="pattern-count-input"
      buttonRef={countBtnRef}
      value={props.count}
      unit=""
      precision={1}
      formatRaw
      fallbackZero={false}
      isEditing={props.editingFieldKey === 'pattern-count'}
      onOpenField={(key) => {
        if (key === 'pattern-count') props.onOpenField(key);
      }}
    />
  );
}

function PatternNumericFields({
  props,
  dialogRef,
  countBtnRef,
  precision,
  applyDisabled,
  helpActiveKey,
  onToggleHelp,
}: {
  readonly props: PatternPanelProps;
  readonly dialogRef: RefObject<HTMLElement | null>;
  readonly countBtnRef: RefObject<HTMLButtonElement | null>;
  readonly precision: number;
  readonly applyDisabled: boolean;
  readonly helpActiveKey: string | null;
  readonly onToggleHelp: (key: string) => void;
}): ReactElement {
  const distanceModeOptions: readonly DialogSegmentedOption[] = [
    { value: 'spacing', label: 'Spacing', testId: 'pattern-distance-mode-spacing' },
    { value: 'total', label: 'Total', testId: 'pattern-distance-mode-total' },
  ];
  const common: CommonNumPadHandlers = {
    isEditing: false,
    editingBuffer: props.editingBuffer,
    showKeypadButton: props.showKeypadButton,
    padVisible: Boolean(props.padVisible),
    dialogRef,
    applyDisabled,
    onApply: props.onApply,
    onTogglePad: props.onTogglePad,
    onPadKey: props.onPadKey,
    onPadNext: props.onPadNext,
    onPadDone: props.onPadDone,
  };
  return (
    <>
      <PatternCountField
        props={props}
        countBtnRef={countBtnRef}
        common={common}
        helpActiveKey={helpActiveKey}
        onToggleHelp={onToggleHelp}
      />
      <DialogSegmentedRow
        label="Distance"
        tooltip={PATTERN_MODE_HELP}
        labelTrailing={
          <OptionHelpBadge
            label="Distance mode"
            helpText={PATTERN_MODE_HELP}
            active={helpActiveKey === 'pattern-mode'}
            testId="pattern-help-mode"
            onToggle={() => {
              onToggleHelp('pattern-mode');
            }}
          />
        }
        testId="pattern-distance-mode"
        options={distanceModeOptions}
        selectedValue={props.distanceMode}
        onSelect={(val) => {
          if (val === 'spacing' || val === 'total') props.onDistanceMode(val);
        }}
      />
      <PatternDistanceField
        props={props}
        precision={precision}
        common={common}
        helpActiveKey={helpActiveKey}
        onToggleHelp={onToggleHelp}
      />
    </>
  );
}

function buildPatternResultOptions(editingLocked: boolean): readonly DialogSegmentedOption[] {
  return [
    {
      value: 'join',
      label: 'Join',
      testId: 'pattern-result-join',
      disabled: editingLocked,
      tooltip: editingLocked ? 'Join: result mode is fixed while editing' : undefined,
    },
    {
      value: 'new-bodies',
      label: 'New bodies',
      testId: 'pattern-result-new-bodies',
      disabled: editingLocked,
      tooltip: editingLocked ? 'New bodies: result mode is fixed while editing' : undefined,
    },
  ];
}

function PatternResultSummary(props: {
  readonly count: number;
  readonly spanText: string;
  readonly warningMessage?: string | null | undefined;
  readonly errorMessage?: string | null | undefined;
}): ReactElement {
  const copies = Math.max(0, props.count - 1);
  const capped = props.count > MAX_LINEAR_PATTERN_PREVIEW_COUNT;
  return (
    <div className="pattern-res" data-testid="pattern-result-summary">
      <div>
        Copies <b>{String(copies)}</b> · Span <b>{props.spanText}</b>
      </div>
      {capped ? (
        <div className="pattern-res__warn">
          Previewing first {String(MAX_LINEAR_PATTERN_PREVIEW_COUNT)} of {String(props.count)}
        </div>
      ) : null}
      {props.warningMessage ? (
        <div className="pattern-res__warn">{props.warningMessage}</div>
      ) : null}
      {props.errorMessage ? <div className="pattern-res__err">{props.errorMessage}</div> : null}
    </div>
  );
}

function PatternFooterSection({
  props,
  editingLocked,
  applyDisabled,
  spanText,
  disabledReason,
}: {
  readonly props: PatternPanelProps;
  readonly editingLocked: boolean;
  readonly applyDisabled: boolean;
  readonly spanText: string;
  readonly disabledReason: string;
}): ReactElement {
  return (
    <>
      <DialogSegmentedRow
        label="Result"
        testId="pattern-result"
        options={buildPatternResultOptions(editingLocked)}
        selectedValue={props.result}
        onSelect={(val) => {
          if (val === 'join' || val === 'new-bodies') props.onResult(val);
        }}
      />
      <PatternResultSummary
        count={props.count}
        spanText={spanText}
        warningMessage={props.warningMessage}
        errorMessage={props.errorMessage}
      />
      <DialogActionButtons
        cancelTestId="pattern-cancel"
        applyTestId="pattern-apply"
        applyDisabled={applyDisabled}
        disabledReason={disabledReason}
        readyGlow={props.canApply}
        onCancel={props.onCancel}
        onApply={props.onApply}
      />
    </>
  );
}

/** Floating Linear pattern card matching frame `solid-08-linear-pattern.html`. */
export function PatternPanel(props: PatternPanelProps): ReactElement {
  const dialogRef = useRef<HTMLElement>(null);
  const countBtnRef = useRef<HTMLButtonElement>(null);
  useDialogAutoFocus(dialogRef, {
    initialFocusRef: countBtnRef,
    trapFocus: Boolean(props.showKeypadButton) && !props.padVisible,
  });
  const precision = props.displayPrecision ?? 0.01;
  const editingLocked = Boolean(props.editing);
  const applyDisabled = !props.canApply;
  const spanText = formatLength(props.totalSpanMm, props.displayUnit, { precision });
  const disabledReason = props.errorMessage
    ? `OK: ${props.errorMessage}`
    : 'OK: waiting for preview';
  const [helpActiveKey, setHelpActiveKey] = useState<string | null>(null);
  const onToggleHelp = (key: string): void => {
    setHelpActiveKey((prev) => (prev === key ? null : key));
  };
  return (
    <section
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-label="Linear pattern options"
      className="dlg-card pattern-panel"
      data-testid="pattern-panel"
      onKeyDown={(e) => {
        handleDialogContainerKeyDown(e, applyDisabled, props.onApply);
      }}
    >
      <OptionHelpPopover
        entry={resolvePatternHelpEntry(helpActiveKey, props.distanceMode, props.displayUnit)}
        onDismiss={() => {
          setHelpActiveKey(null);
        }}
      />
      <PatternBodyRow
        bodies={props.bodies}
        bodyId={props.bodyId}
        locked={editingLocked}
        onSelectBody={props.onSelectBody}
      />
      <PatternDirectionRow
        axis={props.axis}
        flip={props.flip}
        customDir={props.customDir}
        helpActiveKey={helpActiveKey}
        onToggleHelp={onToggleHelp}
        onAxis={props.onAxis}
        onClearCustomDir={props.onClearCustomDir}
        onFlip={props.onFlip}
      />
      <PatternNumericFields
        props={props}
        dialogRef={dialogRef}
        countBtnRef={countBtnRef}
        precision={precision}
        applyDisabled={applyDisabled}
        helpActiveKey={helpActiveKey}
        onToggleHelp={onToggleHelp}
      />
      <PatternFooterSection
        props={props}
        editingLocked={editingLocked}
        applyDisabled={applyDisabled}
        spanText={spanText}
        disabledReason={disabledReason}
      />
    </section>
  );
}
