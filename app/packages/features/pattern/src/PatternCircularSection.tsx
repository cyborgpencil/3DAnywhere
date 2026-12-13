import type { ReactElement, RefObject } from 'react';
import type {
  NodeId,
  PatternAngleMode,
  PatternBaseAxis,
  PatternCircularCenterMode,
} from '@3da/core';
import {
  DialogNumericRow,
  DialogSegmentedRow,
  OptionHelpBadge,
  type DialogSegmentedOption,
} from '@3da/ui';
import type { PatternCircularPointNormal } from './manifest';
import type { PatternAxisNodeOption, PatternNumPadHandlers } from './PatternFeatureSections';
import { PATTERN_CIRCULAR_AXIS_HELP, PATTERN_CIRCULAR_CENTER_HELP } from './patternHelp';

const AXES: readonly PatternBaseAxis[] = ['x', 'y', 'z'];

function PatternCircularAxisRow(props: {
  readonly axisKind: 'base' | 'axis-node' | 'point-normal';
  readonly baseAxis: PatternBaseAxis;
  readonly pointNormal: PatternCircularPointNormal | null;
  readonly flip: boolean;
  readonly helpActiveKey: string | null;
  readonly onToggleHelp: (key: string) => void;
  readonly onCircularBaseAxis: (axis: PatternBaseAxis) => void;
  readonly onClearCircularPointNormal: () => void;
  readonly onCircularFlip: () => void;
}): ReactElement {
  return (
    <div className="pattern-dir-row" data-tooltip={PATTERN_CIRCULAR_AXIS_HELP}>
      <span className="pattern-dir-label dlg-row__label--with-help">
        <span>Axis</span>
        <OptionHelpBadge
          label="Circular Axis"
          helpText={PATTERN_CIRCULAR_AXIS_HELP}
          active={props.helpActiveKey === 'pattern-circ-axis'}
          testId="pattern-help-circ-axis"
          onToggle={() => {
            props.onToggleHelp('pattern-circ-axis');
          }}
        />
      </span>
      <div className="pattern-dir-controls">
        {props.axisKind === 'point-normal' && props.pointNormal ? (
          <span className="pattern-dir-chip" data-testid="pattern-circ-axis-custom">
            <span>{props.pointNormal.label}</span>
            <button
              type="button"
              className="pattern-dir-clear"
              aria-label="Clear picked axis"
              data-testid="pattern-circ-axis-clear"
              onClick={props.onClearCircularPointNormal}
            >
              ×
            </button>
          </span>
        ) : (
          <div className="dlg-seg" role="group" aria-label="Circular axis">
            {AXES.map((ax) => {
              const selected = props.axisKind === 'base' && props.baseAxis === ax;
              return (
                <button
                  key={ax}
                  type="button"
                  className={`dlg-seg__opt${selected ? ' dlg-seg__opt--sel' : ''}`}
                  aria-pressed={selected}
                  data-testid={`pattern-circ-axis-${ax}`}
                  onClick={() => {
                    props.onCircularBaseAxis(ax);
                  }}
                >
                  {ax.toUpperCase()}
                </button>
              );
            })}
          </div>
        )}
        <button
          type="button"
          className={`pattern-flip${props.flip ? ' pattern-flip--on' : ''}`}
          aria-pressed={props.flip}
          aria-label="Flip circular direction"
          data-tooltip="Reverse rotation direction"
          data-testid="pattern-circ-flip"
          onClick={props.onCircularFlip}
        >
          ⇅
        </button>
      </div>
    </div>
  );
}

function PatternCircularPivotAndNodeRow(props: {
  readonly axisKind: 'base' | 'axis-node' | 'point-normal';
  readonly baseAxis: PatternBaseAxis;
  readonly axisId: NodeId;
  readonly axisOptions: readonly PatternAxisNodeOption[];
  readonly centerMode: PatternCircularCenterMode;
  readonly helpActiveKey: string | null;
  readonly onToggleHelp: (key: string) => void;
  readonly onCircularBaseAxis: (axis: PatternBaseAxis) => void;
  readonly onCircularAxisNode: (id: NodeId) => void;
  readonly onCircularCenterMode: (mode: PatternCircularCenterMode) => void;
}): ReactElement {
  const centerOptions: readonly DialogSegmentedOption[] = [
    { value: 'body-center', label: 'Body center', testId: 'pattern-circ-center-body' },
    { value: 'world-origin', label: 'Origin', testId: 'pattern-circ-center-origin' },
  ];
  return (
    <>
      {props.axisOptions.length > 0 ? (
        <div className="dlg-row">
          <span className="dlg-row__label">Axis node</span>
          <select
            className="pattern-sel"
            data-testid="pattern-circ-axis-node"
            value={props.axisKind === 'axis-node' ? props.axisId : ''}
            onChange={(e) => {
              const id = e.target.value;
              if (id) props.onCircularAxisNode(id);
              else props.onCircularBaseAxis(props.baseAxis);
            }}
          >
            <option value="">Base / Picked axis</option>
            {props.axisOptions.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      {props.axisKind === 'base' ? (
        <DialogSegmentedRow
          label="Center"
          tooltip={PATTERN_CIRCULAR_CENTER_HELP}
          labelTrailing={
            <OptionHelpBadge
              label="Pivot Center"
              helpText={PATTERN_CIRCULAR_CENTER_HELP}
              active={props.helpActiveKey === 'pattern-circ-center'}
              testId="pattern-help-circ-center"
              onToggle={() => {
                props.onToggleHelp('pattern-circ-center');
              }}
            />
          }
          testId="pattern-circ-center"
          options={centerOptions}
          selectedValue={props.centerMode}
          onSelect={(val) => {
            if (val === 'body-center' || val === 'world-origin') props.onCircularCenterMode(val);
          }}
        />
      ) : null}
    </>
  );
}

function PatternCircularNumericRows(props: {
  readonly count: number;
  readonly angleMode: PatternAngleMode;
  readonly totalAngleDeg: number;
  readonly editingFieldKey: string | null;
  readonly countBtnRef: RefObject<HTMLButtonElement | null>;
  readonly common: PatternNumPadHandlers;
  readonly onAngleMode: (mode: PatternAngleMode) => void;
  readonly onOpenField: (key: 'pattern-count' | 'pattern-angle') => void;
}): ReactElement {
  const angleLabel = props.angleMode === 'spacing' ? 'Step angle' : 'Total angle';
  const angleModeOptions: readonly DialogSegmentedOption[] = [
    { value: 'total', label: 'Total', testId: 'pattern-angle-mode-total' },
    { value: 'spacing', label: 'Step', testId: 'pattern-angle-mode-spacing' },
  ];
  return (
    <>
      <DialogNumericRow
        {...props.common}
        fieldKey="pattern-count"
        label="Count"
        testId="pattern-count"
        inputTestId="pattern-count-input"
        buttonRef={props.countBtnRef}
        value={props.count}
        unit=""
        precision={1}
        formatRaw
        fallbackZero={false}
        isEditing={props.editingFieldKey === 'pattern-count'}
        onOpenField={(k) => {
          if (k === 'pattern-count') props.onOpenField(k);
        }}
      />
      <DialogSegmentedRow
        label="Angle mode"
        testId="pattern-angle-mode"
        options={angleModeOptions}
        selectedValue={props.angleMode}
        onSelect={(val) => {
          if (val === 'total' || val === 'spacing') props.onAngleMode(val);
        }}
      />
      <DialogNumericRow
        {...props.common}
        fieldKey="pattern-angle"
        label={angleLabel}
        testId="pattern-angle"
        inputTestId="pattern-angle-input"
        value={props.totalAngleDeg}
        unit="°"
        precision={0.1}
        fallbackZero={false}
        isEditing={props.editingFieldKey === 'pattern-angle'}
        onOpenField={(k) => {
          if (k === 'pattern-angle') props.onOpenField(k);
        }}
      />
    </>
  );
}

export function PatternCircularSection(props: {
  readonly axisKind: 'base' | 'axis-node' | 'point-normal';
  readonly baseAxis: PatternBaseAxis;
  readonly axisId: NodeId;
  readonly pointNormal: PatternCircularPointNormal | null;
  readonly axisOptions: readonly PatternAxisNodeOption[];
  readonly centerMode: PatternCircularCenterMode;
  readonly flip: boolean;
  readonly count: number;
  readonly angleMode: PatternAngleMode;
  readonly totalAngleDeg: number;
  readonly editingFieldKey: string | null;
  readonly countBtnRef: RefObject<HTMLButtonElement | null>;
  readonly common: PatternNumPadHandlers;
  readonly helpActiveKey: string | null;
  readonly onToggleHelp: (key: string) => void;
  readonly onCircularBaseAxis: (axis: PatternBaseAxis) => void;
  readonly onCircularAxisNode: (id: NodeId) => void;
  readonly onClearCircularPointNormal: () => void;
  readonly onCircularCenterMode: (mode: PatternCircularCenterMode) => void;
  readonly onCircularFlip: () => void;
  readonly onAngleMode: (mode: PatternAngleMode) => void;
  readonly onOpenField: (key: 'pattern-count' | 'pattern-angle') => void;
}): ReactElement {
  return (
    <div className="pattern-subcard" data-testid="pattern-circular-section">
      <PatternCircularAxisRow
        axisKind={props.axisKind}
        baseAxis={props.baseAxis}
        pointNormal={props.pointNormal}
        flip={props.flip}
        helpActiveKey={props.helpActiveKey}
        onToggleHelp={props.onToggleHelp}
        onCircularBaseAxis={props.onCircularBaseAxis}
        onClearCircularPointNormal={props.onClearCircularPointNormal}
        onCircularFlip={props.onCircularFlip}
      />
      <PatternCircularPivotAndNodeRow
        axisKind={props.axisKind}
        baseAxis={props.baseAxis}
        axisId={props.axisId}
        axisOptions={props.axisOptions}
        centerMode={props.centerMode}
        helpActiveKey={props.helpActiveKey}
        onToggleHelp={props.onToggleHelp}
        onCircularBaseAxis={props.onCircularBaseAxis}
        onCircularAxisNode={props.onCircularAxisNode}
        onCircularCenterMode={props.onCircularCenterMode}
      />
      <PatternCircularNumericRows
        count={props.count}
        angleMode={props.angleMode}
        totalAngleDeg={props.totalAngleDeg}
        editingFieldKey={props.editingFieldKey}
        countBtnRef={props.countBtnRef}
        common={props.common}
        onAngleMode={props.onAngleMode}
        onOpenField={props.onOpenField}
      />
    </div>
  );
}
