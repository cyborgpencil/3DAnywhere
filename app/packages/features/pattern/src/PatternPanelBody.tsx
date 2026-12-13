import type { ReactElement, RefObject } from 'react';
import {
  formatLength,
  mmToDisplay,
  type PatternArrangement,
  type PatternTargetKind,
} from '@3da/core';
import {
  DialogNumericRow,
  DialogSegmentedRow,
  OptionHelpBadge,
  type DialogSegmentedOption,
} from '@3da/ui';
import {
  PatternCircularSection,
  PatternFeatureListRow,
  PatternGridSection,
  PatternTargetAndTypeRows,
} from './PatternFeatureSections';
import { PatternBodyRow, PatternDirectionRow, PatternFooterSection } from './PatternPanelSections';
import { PATTERN_COUNT_HELP, PATTERN_MODE_HELP, patternDistanceHelp } from './patternHelp';
import type { CommonNumPadHandlers, PatternPanelProps } from './patternPanelTypes';

function PatternCountRow({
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

function PatternDistanceFields({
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
  const distanceModeOptions: readonly DialogSegmentedOption[] = [
    { value: 'spacing', label: 'Spacing', testId: 'pattern-distance-mode-spacing' },
    { value: 'total', label: 'Total', testId: 'pattern-distance-mode-total' },
  ];
  return (
    <>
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
    </>
  );
}

function PatternCircularBody({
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
    <PatternCircularSection
      axisKind={props.circularAxisKind ?? 'base'}
      baseAxis={props.circularBaseAxis ?? 'z'}
      axisId={props.circularAxisId ?? ''}
      pointNormal={props.circularPointNormal ?? null}
      axisOptions={props.axisOptions ?? []}
      centerMode={props.circularCenterMode ?? 'body-center'}
      flip={Boolean(props.circularFlip)}
      count={props.count}
      angleMode={props.angleMode ?? 'total'}
      totalAngleDeg={props.totalAngleDeg ?? 360}
      editingFieldKey={props.editingFieldKey}
      countBtnRef={countBtnRef}
      common={common}
      helpActiveKey={helpActiveKey}
      onToggleHelp={onToggleHelp}
      onCircularBaseAxis={(ax) => props.onCircularBaseAxis?.(ax)}
      onCircularAxisNode={(id) => props.onCircularAxisNode?.(id)}
      onClearCircularPointNormal={() => props.onClearCircularPointNormal?.()}
      onCircularCenterMode={(m) => props.onCircularCenterMode?.(m)}
      onCircularFlip={() => props.onCircularFlip?.()}
      onAngleMode={(m) => props.onAngleMode?.(m)}
      onOpenField={(k) => {
        props.onOpenField(k);
      }}
    />
  );
}

function PatternLinearOrGridBody({
  props,
  arrangement,
  countBtnRef,
  precision,
  common,
  helpActiveKey,
  onToggleHelp,
}: {
  readonly props: PatternPanelProps;
  readonly arrangement: PatternArrangement;
  readonly countBtnRef: RefObject<HTMLButtonElement | null>;
  readonly precision: number;
  readonly common: CommonNumPadHandlers;
  readonly helpActiveKey: string | null;
  readonly onToggleHelp: (key: string) => void;
}): ReactElement {
  return (
    <>
      <PatternDirectionRow
        label={arrangement === 'grid' ? 'Dir 1' : 'Direction'}
        axis={props.axis}
        flip={props.flip}
        customDir={props.customDir}
        helpActiveKey={helpActiveKey}
        onToggleHelp={onToggleHelp}
        onAxis={props.onAxis}
        onClearCustomDir={props.onClearCustomDir}
        onFlip={props.onFlip}
      />
      <PatternCountRow
        props={props}
        countBtnRef={countBtnRef}
        common={common}
        helpActiveKey={helpActiveKey}
        onToggleHelp={onToggleHelp}
      />
      <PatternDistanceFields
        props={props}
        precision={precision}
        common={common}
        helpActiveKey={helpActiveKey}
        onToggleHelp={onToggleHelp}
      />
      {arrangement === 'grid' && props.onAxis2 && props.onDistanceMode2 && props.onFlip2 ? (
        <PatternGridSection
          axis2={props.axis2 ?? 'y'}
          flip2={Boolean(props.flip2)}
          customDir2={props.customDir2 ?? null}
          count2={props.count2 ?? 2}
          distanceMode2={props.distanceMode2 ?? 'spacing'}
          distance2Mm={props.distance2Mm ?? 15}
          activeDirSlot={props.activeDirSlot ?? 1}
          displayUnit={props.displayUnit}
          precision={precision}
          editingFieldKey={props.editingFieldKey}
          common={common}
          helpActiveKey={helpActiveKey}
          onToggleHelp={onToggleHelp}
          onActiveDirSlot={(s) => props.onActiveDirSlot?.(s)}
          onAxis2={props.onAxis2}
          onClearCustomDir2={() => props.onClearCustomDir2?.()}
          onFlip2={props.onFlip2}
          onDistanceMode2={props.onDistanceMode2}
          onOpenField={(k) => {
            props.onOpenField(k);
          }}
        />
      ) : null}
    </>
  );
}

function PatternHeaderSelectors({
  props,
  targetKind,
  arrangement,
  editingLocked,
  helpActiveKey,
  onToggleHelp,
}: {
  readonly props: PatternPanelProps;
  readonly targetKind: PatternTargetKind;
  readonly arrangement: PatternArrangement;
  readonly editingLocked: boolean;
  readonly helpActiveKey: string | null;
  readonly onToggleHelp: (key: string) => void;
}): ReactElement {
  const featureList = props.features ?? [];
  return (
    <>
      {props.onTargetKind && props.onArrangement ? (
        <PatternTargetAndTypeRows
          targetKind={targetKind}
          arrangement={arrangement}
          featureCount={featureList.length}
          editingLocked={editingLocked}
          helpActiveKey={helpActiveKey}
          onToggleHelp={onToggleHelp}
          onTargetKind={props.onTargetKind}
          onArrangement={props.onArrangement}
        />
      ) : null}
      {targetKind === 'features' && props.onToggleFeature ? (
        <PatternFeatureListRow
          features={featureList}
          selectedIds={props.featureIds ?? []}
          locked={editingLocked}
          onToggleFeature={props.onToggleFeature}
        />
      ) : (
        <PatternBodyRow
          bodies={props.bodies}
          bodyId={props.bodyId}
          locked={editingLocked}
          onSelectBody={props.onSelectBody}
        />
      )}
    </>
  );
}

function PatternFooterBridge({
  props,
  targetKind,
  arrangement,
  editingLocked,
  precision,
}: {
  readonly props: PatternPanelProps;
  readonly targetKind: PatternTargetKind;
  readonly arrangement: PatternArrangement;
  readonly editingLocked: boolean;
  readonly precision: number;
}): ReactElement {
  return (
    <PatternFooterSection
      targetKind={targetKind}
      arrangement={arrangement}
      result={props.result}
      count={props.count}
      count2={props.count2 ?? 2}
      totalAngleDeg={props.totalAngleDeg ?? 360}
      angleMode={props.angleMode ?? 'total'}
      editingLocked={editingLocked}
      applyDisabled={!props.canApply}
      canApply={props.canApply}
      spanText={formatLength(props.totalSpanMm, props.displayUnit, { precision })}
      span2Text={formatLength(props.totalSpan2Mm ?? 0, props.displayUnit, { precision })}
      disabledReason={props.errorMessage ? `OK: ${props.errorMessage}` : 'OK: waiting for preview'}
      warningMessage={props.warningMessage}
      errorMessage={props.errorMessage}
      onResult={props.onResult}
      onCancel={props.onCancel}
      onApply={props.onApply}
    />
  );
}

/** Inner content for the floating Pattern options dialog. */
export function PatternPanelBody({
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
  const targetKind: PatternTargetKind = props.targetKind ?? 'bodies';
  const arrangement: PatternArrangement = props.arrangement ?? 'linear';
  const precision = props.displayPrecision ?? 0.01;
  const editingLocked = Boolean(props.editing);
  return (
    <>
      <PatternHeaderSelectors
        props={props}
        targetKind={targetKind}
        arrangement={arrangement}
        editingLocked={editingLocked}
        helpActiveKey={helpActiveKey}
        onToggleHelp={onToggleHelp}
      />
      {arrangement === 'circular' ? (
        <PatternCircularBody
          props={props}
          countBtnRef={countBtnRef}
          common={common}
          helpActiveKey={helpActiveKey}
          onToggleHelp={onToggleHelp}
        />
      ) : (
        <PatternLinearOrGridBody
          props={props}
          arrangement={arrangement}
          countBtnRef={countBtnRef}
          precision={precision}
          common={common}
          helpActiveKey={helpActiveKey}
          onToggleHelp={onToggleHelp}
        />
      )}
      <PatternFooterBridge
        props={props}
        targetKind={targetKind}
        arrangement={arrangement}
        editingLocked={editingLocked}
        precision={precision}
      />
    </>
  );
}
