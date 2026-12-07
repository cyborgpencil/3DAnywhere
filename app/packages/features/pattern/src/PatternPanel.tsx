import { useRef, type ReactElement, type RefObject } from 'react';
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
  handleDialogContainerKeyDown,
  useDialogAutoFocus,
  type DialogSegmentedOption,
  type NumberPadKey,
} from '@3da/ui';
import './pattern-panel.css';
import { MAX_LINEAR_PATTERN_PREVIEW_COUNT, type PatternCustomDirection } from './manifest';

export type PatternBodyOption = {
  readonly id: NodeId;
  readonly name: string;
};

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

const AXIS_OPTIONS: readonly {
  readonly value: PatternBaseAxis;
  readonly label: string;
  readonly testId: string;
}[] = [
  { value: 'x', label: 'X', testId: 'pattern-axis-x' },
  { value: 'y', label: 'Y', testId: 'pattern-axis-y' },
  { value: 'z', label: 'Z', testId: 'pattern-axis-z' },
];

function PatternBodyRow({
  bodies,
  bodyId,
  locked,
  onSelectBody,
}: {
  readonly bodies: readonly PatternBodyOption[];
  readonly bodyId: NodeId;
  readonly locked: boolean;
  readonly onSelectBody: (bodyId: NodeId) => void;
}): ReactElement {
  return (
    <div>
      <div className="pattern-blk">Objects</div>
      <div className="pattern-body-list" role="group" aria-label="Body to pattern">
        {bodies.map((body) => {
          const selected = body.id === bodyId;
          return (
            <button
              key={body.id}
              type="button"
              disabled={locked}
              title={locked ? 'Objects: locked while editing' : undefined}
              className={`pattern-pk${selected ? ' pattern-pk--sel' : ''}`}
              aria-pressed={selected}
              data-testid={`pattern-body-${body.id}`}
              onClick={() => {
                onSelectBody(body.id);
              }}
            >
              <i className="pattern-pk__dot" aria-hidden="true" />
              <span>{body.name}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function PatternDirectionRow({
  axis,
  flip,
  customDir,
  onAxis,
  onClearCustomDir,
  onFlip,
}: {
  readonly axis: PatternBaseAxis;
  readonly flip: boolean;
  readonly customDir: PatternCustomDirection | null;
  readonly onAxis: (axis: PatternBaseAxis) => void;
  readonly onClearCustomDir: () => void;
  readonly onFlip: () => void;
}): ReactElement {
  return (
    <div className="pattern-dir-row">
      <span className="pattern-dir-label">Direction</span>
      <div className="pattern-dir-controls">
        {customDir ? (
          <span className="pattern-dir-chip" data-testid="pattern-dir-custom">
            <span>{customDir.label}</span>
            <button
              type="button"
              className="pattern-dir-clear"
              aria-label="Clear picked direction"
              data-testid="pattern-dir-clear"
              onClick={onClearCustomDir}
            >
              ×
            </button>
          </span>
        ) : (
          <div
            className="dlg-seg"
            role="group"
            aria-label="Pattern axis"
            data-testid="pattern-axis"
          >
            {AXIS_OPTIONS.map((opt) => {
              const selected = opt.value === axis;
              return (
                <button
                  key={opt.value}
                  type="button"
                  className={`dlg-seg__opt${selected ? ' dlg-seg__opt--sel' : ''}`}
                  aria-pressed={selected}
                  data-testid={opt.testId}
                  onClick={() => {
                    onAxis(opt.value);
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        )}
        <button
          type="button"
          className={`pattern-flip${flip ? ' pattern-flip--on' : ''}`}
          aria-pressed={flip}
          aria-label="Flip direction"
          data-tooltip="Flip direction"
          data-testid="pattern-flip"
          onClick={onFlip}
        >
          ⇅
        </button>
      </div>
    </div>
  );
}

function PatternNumericFields({
  props,
  dialogRef,
  countBtnRef,
  precision,
  applyDisabled,
}: {
  readonly props: PatternPanelProps;
  readonly dialogRef: RefObject<HTMLElement | null>;
  readonly countBtnRef: RefObject<HTMLButtonElement | null>;
  readonly precision: number;
  readonly applyDisabled: boolean;
}): ReactElement {
  const distanceModeOptions: readonly DialogSegmentedOption[] = [
    { value: 'spacing', label: 'Spacing', testId: 'pattern-distance-mode-spacing' },
    { value: 'total', label: 'Total', testId: 'pattern-distance-mode-total' },
  ];
  const distanceLabel = props.distanceMode === 'total' ? 'Total' : 'Spacing';
  const common = {
    isEditing: false,
    editingBuffer: props.editingBuffer,
    showKeypadButton: props.showKeypadButton,
    padVisible: props.padVisible,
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
      <DialogNumericRow
        {...common}
        fieldKey="pattern-count"
        label="Count"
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
      <DialogSegmentedRow
        label="Distance"
        testId="pattern-distance-mode"
        options={distanceModeOptions}
        selectedValue={props.distanceMode}
        onSelect={(val) => {
          if (val === 'spacing' || val === 'total') props.onDistanceMode(val);
        }}
      />
      <DialogNumericRow
        {...common}
        fieldKey="pattern-distance"
        label={distanceLabel}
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

/** Floating Linear pattern card matching frame `solid-08-linear-pattern.html`. */
export function PatternPanel(props: PatternPanelProps): ReactElement {
  const dialogRef = useRef<HTMLElement>(null);
  const countBtnRef = useRef<HTMLButtonElement>(null);
  const isDesktopInput = Boolean(props.showKeypadButton);
  useDialogAutoFocus(dialogRef, {
    initialFocusRef: countBtnRef,
    trapFocus: isDesktopInput && !props.padVisible,
  });
  const precision = props.displayPrecision ?? 0.01;
  const editingLocked = Boolean(props.editing);
  const applyDisabled = !props.canApply;
  const spanText = formatLength(props.totalSpanMm, props.displayUnit, { precision });
  const disabledReason = props.errorMessage
    ? `OK: ${props.errorMessage}`
    : 'OK: waiting for preview';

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
      />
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
    </section>
  );
}
