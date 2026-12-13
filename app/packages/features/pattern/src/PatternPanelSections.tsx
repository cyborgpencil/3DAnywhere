import type { ReactElement } from 'react';
import type {
  NodeId,
  PatternAngleMode,
  PatternArrangement,
  PatternBaseAxis,
  PatternResultMode,
  PatternTargetKind,
} from '@3da/core';
import {
  DialogActionButtons,
  DialogSegmentedRow,
  OptionHelpBadge,
  type DialogSegmentedOption,
} from '@3da/ui';
import { MAX_LINEAR_PATTERN_PREVIEW_COUNT, type PatternCustomDirection } from './manifest';
import { PATTERN_DIRECTION_HELP } from './patternHelp';

export type PatternBodyOption = {
  readonly id: NodeId;
  readonly name: string;
};

const AXIS_OPTIONS: readonly {
  readonly value: PatternBaseAxis;
  readonly label: string;
}[] = [
  { value: 'x', label: 'X' },
  { value: 'y', label: 'Y' },
  { value: 'z', label: 'Z' },
];

export function PatternBodyRow({
  bodies,
  bodyId,
  locked,
  label = 'Objects',
  onSelectBody,
}: {
  readonly bodies: readonly PatternBodyOption[];
  readonly bodyId: NodeId;
  readonly locked: boolean;
  readonly label?: string | undefined;
  readonly onSelectBody: (bodyId: NodeId) => void;
}): ReactElement {
  return (
    <div>
      <div className="pattern-blk">{label}</div>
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

function PatternAxisSelector({
  axis,
  customDir,
  testIdPrefix,
  onAxis,
  onClearCustomDir,
}: {
  readonly axis: PatternBaseAxis;
  readonly customDir: PatternCustomDirection | null;
  readonly testIdPrefix: string;
  readonly onAxis: (axis: PatternBaseAxis) => void;
  readonly onClearCustomDir: () => void;
}): ReactElement {
  if (customDir) {
    return (
      <span className="pattern-dir-chip" data-testid={`${testIdPrefix}-custom`}>
        <span>{customDir.label}</span>
        <button
          type="button"
          className="pattern-dir-clear"
          aria-label="Clear picked direction"
          data-testid={`${testIdPrefix}-clear`}
          onClick={onClearCustomDir}
        >
          ×
        </button>
      </span>
    );
  }
  return (
    <div className="dlg-seg" role="group" aria-label="Pattern axis" data-testid={testIdPrefix}>
      {AXIS_OPTIONS.map((opt) => {
        const selected = opt.value === axis;
        return (
          <button
            key={opt.value}
            type="button"
            className={`dlg-seg__opt${selected ? ' dlg-seg__opt--sel' : ''}`}
            aria-pressed={selected}
            data-testid={`${testIdPrefix}-${opt.value}`}
            onClick={() => {
              onAxis(opt.value);
            }}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export function PatternDirectionRow({
  axis,
  flip,
  customDir,
  label = 'Direction',
  testIdPrefix = 'pattern-axis',
  flipTestId = 'pattern-flip',
  helpActiveKey,
  onToggleHelp,
  onAxis,
  onClearCustomDir,
  onFlip,
}: {
  readonly axis: PatternBaseAxis;
  readonly flip: boolean;
  readonly customDir: PatternCustomDirection | null;
  readonly label?: string | undefined;
  readonly testIdPrefix?: string | undefined;
  readonly flipTestId?: string | undefined;
  readonly helpActiveKey: string | null;
  readonly onToggleHelp: (key: string) => void;
  readonly onAxis: (axis: PatternBaseAxis) => void;
  readonly onClearCustomDir: () => void;
  readonly onFlip: () => void;
}): ReactElement {
  const customTestPrefix = testIdPrefix === 'pattern-axis' ? 'pattern-dir' : testIdPrefix;
  return (
    <div className="pattern-dir-row" data-tooltip={PATTERN_DIRECTION_HELP}>
      <span className="pattern-dir-label dlg-row__label--with-help">
        <span>{label}</span>
        <OptionHelpBadge
          label={label}
          helpText={PATTERN_DIRECTION_HELP}
          active={helpActiveKey === 'pattern-direction'}
          testId="pattern-help-direction"
          onToggle={() => {
            onToggleHelp('pattern-direction');
          }}
        />
      </span>
      <div className="pattern-dir-controls">
        <PatternAxisSelector
          axis={axis}
          customDir={customDir}
          testIdPrefix={customDir ? customTestPrefix : testIdPrefix}
          onAxis={onAxis}
          onClearCustomDir={onClearCustomDir}
        />
        <button
          type="button"
          className={`pattern-flip${flip ? ' pattern-flip--on' : ''}`}
          aria-pressed={flip}
          aria-label="Flip direction"
          data-tooltip="Flip direction"
          data-testid={flipTestId}
          onClick={onFlip}
        >
          ⇅
        </button>
      </div>
    </div>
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

function computePatternStepDeg(
  angleMode: PatternAngleMode,
  totalAngleDeg: number,
  count: number,
): number {
  if (angleMode === 'spacing') return totalAngleDeg;
  return totalAngleDeg >= 360 - 1e-5
    ? 360 / Math.max(2, count)
    : totalAngleDeg / Math.max(1, count - 1);
}

function PatternSummaryBox(props: {
  readonly arrangement: PatternArrangement;
  readonly count: number;
  readonly count2: number;
  readonly totalAngleDeg: number;
  readonly angleMode: PatternAngleMode;
  readonly spanText: string;
  readonly span2Text: string;
  readonly warningMessage: string | null;
  readonly errorMessage: string | null;
}): ReactElement {
  const totalInstances =
    props.arrangement === 'grid'
      ? Math.max(1, props.count * props.count2)
      : Math.max(1, props.count);
  const copies = Math.max(0, totalInstances - 1);
  const capped = totalInstances > MAX_LINEAR_PATTERN_PREVIEW_COUNT;
  const stepDeg = computePatternStepDeg(props.angleMode, props.totalAngleDeg, props.count);
  return (
    <div className="pattern-res" data-testid="pattern-result-summary">
      {props.arrangement === 'circular' ? (
        <div>
          Instances <b>{String(totalInstances)}</b> · Step <b>{stepDeg.toFixed(1)}°</b>
        </div>
      ) : props.arrangement === 'grid' ? (
        <div>
          Copies <b>{String(copies)}</b> ({String(props.count)}×{String(props.count2)}) · Span{' '}
          <b>
            {props.spanText} × {props.span2Text}
          </b>
        </div>
      ) : (
        <div>
          Copies <b>{String(copies)}</b> · Span <b>{props.spanText}</b>
        </div>
      )}
      {capped ? (
        <div className="pattern-res__warn">
          Previewing first {String(MAX_LINEAR_PATTERN_PREVIEW_COUNT)} of {String(totalInstances)}
        </div>
      ) : null}
      {props.warningMessage ? (
        <div className="pattern-res__warn">{props.warningMessage}</div>
      ) : null}
      {props.errorMessage ? <div className="pattern-res__err">{props.errorMessage}</div> : null}
    </div>
  );
}

export function PatternFooterSection(props: {
  readonly targetKind: PatternTargetKind;
  readonly arrangement: PatternArrangement;
  readonly result: PatternResultMode;
  readonly count: number;
  readonly count2: number;
  readonly totalAngleDeg: number;
  readonly angleMode: PatternAngleMode;
  readonly editingLocked: boolean;
  readonly applyDisabled: boolean;
  readonly canApply: boolean;
  readonly spanText: string;
  readonly span2Text: string;
  readonly disabledReason: string;
  readonly warningMessage: string | null;
  readonly errorMessage: string | null;
  readonly onResult: (result: PatternResultMode) => void;
  readonly onCancel: () => void;
  readonly onApply: () => void;
}): ReactElement {
  return (
    <>
      {props.targetKind === 'bodies' ? (
        <DialogSegmentedRow
          label="Result"
          testId="pattern-result"
          options={buildPatternResultOptions(props.editingLocked)}
          selectedValue={props.result}
          onSelect={(val) => {
            if (val === 'join' || val === 'new-bodies') props.onResult(val);
          }}
        />
      ) : null}
      <PatternSummaryBox
        arrangement={props.arrangement}
        count={props.count}
        count2={props.count2}
        totalAngleDeg={props.totalAngleDeg}
        angleMode={props.angleMode}
        spanText={props.spanText}
        span2Text={props.span2Text}
        warningMessage={props.warningMessage}
        errorMessage={props.errorMessage}
      />
      <DialogActionButtons
        cancelTestId="pattern-cancel"
        applyTestId="pattern-apply"
        applyDisabled={props.applyDisabled}
        disabledReason={props.disabledReason}
        readyGlow={props.canApply}
        onCancel={props.onCancel}
        onApply={props.onApply}
      />
    </>
  );
}
