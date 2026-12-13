import type { ReactElement, RefObject } from 'react';
import {
  mmToDisplay,
  type DisplayUnit,
  type NodeId,
  type PatternArrangement,
  type PatternBaseAxis,
  type PatternDistanceMode,
  type PatternTargetKind,
} from '@3da/core';
import {
  DialogNumericRow,
  DialogSegmentedRow,
  OptionHelpBadge,
  type DialogSegmentedOption,
  type NumberPadKey,
} from '@3da/ui';
import type { PatternCustomDirection } from './manifest';
import { PATTERN_ARRANGEMENT_HELP, PATTERN_TARGET_HELP } from './patternHelp';
import { PatternDirectionRow } from './PatternPanelSections';

export { PatternCircularSection } from './PatternCircularSection';

export type PatternFeatureOption = {
  readonly id: NodeId;
  readonly name: string;
  readonly badge: string;
  readonly hostBodyId: NodeId;
};

export type PatternAxisNodeOption = {
  readonly id: NodeId;
  readonly label: string;
};

export type PatternNumPadHandlers = {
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

function PatternTargetRow(props: {
  readonly targetKind: PatternTargetKind;
  readonly featureCount: number;
  readonly editingLocked: boolean;
  readonly helpActiveKey: string | null;
  readonly onToggleHelp: (key: string) => void;
  readonly onTargetKind: (kind: PatternTargetKind) => void;
}): ReactElement {
  const options: readonly DialogSegmentedOption[] = [
    {
      value: 'bodies',
      label: 'Bodies',
      testId: 'pattern-target-bodies',
      disabled: props.editingLocked,
    },
    {
      value: 'features',
      label: 'Features',
      testId: 'pattern-target-features',
      disabled: props.editingLocked || props.featureCount === 0,
      tooltip:
        props.featureCount === 0
          ? 'Add a Hole, Cut, Boss, or Fillet first to pattern features'
          : props.editingLocked
            ? 'Target kind is locked while editing'
            : undefined,
    },
  ];
  return (
    <DialogSegmentedRow
      label="Target"
      tooltip={PATTERN_TARGET_HELP}
      labelTrailing={
        <OptionHelpBadge
          label="Target"
          helpText={PATTERN_TARGET_HELP}
          active={props.helpActiveKey === 'pattern-target'}
          testId="pattern-help-target"
          onToggle={() => {
            props.onToggleHelp('pattern-target');
          }}
        />
      }
      testId="pattern-target"
      options={options}
      selectedValue={props.targetKind}
      onSelect={(val) => {
        if (val === 'bodies' || val === 'features') props.onTargetKind(val);
      }}
    />
  );
}

export function PatternTargetAndTypeRows(props: {
  readonly targetKind: PatternTargetKind;
  readonly arrangement: PatternArrangement;
  readonly featureCount: number;
  readonly editingLocked: boolean;
  readonly helpActiveKey: string | null;
  readonly onToggleHelp: (key: string) => void;
  readonly onTargetKind: (kind: PatternTargetKind) => void;
  readonly onArrangement: (arr: PatternArrangement) => void;
}): ReactElement {
  const arrOptions: readonly DialogSegmentedOption[] = [
    { value: 'linear', label: 'Linear', testId: 'pattern-arr-linear' },
    { value: 'grid', label: 'Grid', testId: 'pattern-arr-grid' },
    { value: 'circular', label: 'Circular', testId: 'pattern-arr-circular' },
  ];
  return (
    <>
      <PatternTargetRow
        targetKind={props.targetKind}
        featureCount={props.featureCount}
        editingLocked={props.editingLocked}
        helpActiveKey={props.helpActiveKey}
        onToggleHelp={props.onToggleHelp}
        onTargetKind={props.onTargetKind}
      />
      <DialogSegmentedRow
        label="Type"
        tooltip={PATTERN_ARRANGEMENT_HELP}
        labelTrailing={
          <OptionHelpBadge
            label="Type"
            helpText={PATTERN_ARRANGEMENT_HELP}
            active={props.helpActiveKey === 'pattern-arrangement'}
            testId="pattern-help-arrangement"
            onToggle={() => {
              props.onToggleHelp('pattern-arrangement');
            }}
          />
        }
        testId="pattern-arrangement"
        options={arrOptions}
        selectedValue={props.arrangement}
        onSelect={(val) => {
          if (val === 'linear' || val === 'grid' || val === 'circular') props.onArrangement(val);
        }}
      />
    </>
  );
}

export function PatternFeatureListRow(props: {
  readonly features: readonly PatternFeatureOption[];
  readonly selectedIds: readonly NodeId[];
  readonly locked: boolean;
  readonly onToggleFeature: (featureId: NodeId) => void;
}): ReactElement {
  return (
    <div>
      <div className="pattern-blk">Features to pattern</div>
      <div className="pattern-body-list" role="group" aria-label="Features to pattern">
        {props.features.map((feat) => {
          const selected = props.selectedIds.includes(feat.id);
          return (
            <button
              key={feat.id}
              type="button"
              disabled={props.locked}
              title={props.locked ? 'Patterned features are locked while editing' : feat.name}
              className={`pattern-pk${selected ? ' pattern-pk--sel' : ''}`}
              aria-pressed={selected}
              data-testid={`pattern-feat-${feat.id}`}
              onClick={() => {
                props.onToggleFeature(feat.id);
              }}
            >
              <span className="pattern-feat-badge">{feat.badge}</span>
              <span>{feat.name}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function PatternGridNumericFields(props: {
  readonly count2: number;
  readonly distanceMode2: PatternDistanceMode;
  readonly distance2Mm: number;
  readonly displayUnit: DisplayUnit;
  readonly precision: number;
  readonly editingFieldKey: string | null;
  readonly common: PatternNumPadHandlers;
  readonly onDistanceMode2: (mode: PatternDistanceMode) => void;
  readonly onOpenField: (key: 'pattern-count2' | 'pattern-distance2') => void;
}): ReactElement {
  const dist2Label = props.distanceMode2 === 'total' ? 'Total 2' : 'Space 2';
  const mode2Options: readonly DialogSegmentedOption[] = [
    { value: 'spacing', label: 'Spacing', testId: 'pattern-distance2-mode-spacing' },
    { value: 'total', label: 'Total', testId: 'pattern-distance2-mode-total' },
  ];
  return (
    <>
      <DialogNumericRow
        {...props.common}
        fieldKey="pattern-count2"
        label="Count 2"
        testId="pattern-count2"
        inputTestId="pattern-count2-input"
        value={props.count2}
        unit=""
        precision={1}
        formatRaw
        fallbackZero={false}
        isEditing={props.editingFieldKey === 'pattern-count2'}
        onOpenField={(k) => {
          if (k === 'pattern-count2') props.onOpenField(k);
        }}
      />
      <DialogSegmentedRow
        label="Dist 2"
        testId="pattern-distance2-mode"
        options={mode2Options}
        selectedValue={props.distanceMode2}
        onSelect={(val) => {
          if (val === 'spacing' || val === 'total') props.onDistanceMode2(val);
        }}
      />
      <DialogNumericRow
        {...props.common}
        fieldKey="pattern-distance2"
        label={dist2Label}
        testId="pattern-distance2"
        inputTestId="pattern-distance2-input"
        value={mmToDisplay(props.distance2Mm, props.displayUnit)}
        unit={props.displayUnit}
        precision={props.precision}
        fallbackZero
        isEditing={props.editingFieldKey === 'pattern-distance2'}
        onOpenField={(k) => {
          if (k === 'pattern-distance2') props.onOpenField(k);
        }}
      />
    </>
  );
}

export function PatternGridSection(props: {
  readonly axis2: PatternBaseAxis;
  readonly flip2: boolean;
  readonly customDir2: PatternCustomDirection | null;
  readonly count2: number;
  readonly distanceMode2: PatternDistanceMode;
  readonly distance2Mm: number;
  readonly activeDirSlot: 1 | 2;
  readonly displayUnit: DisplayUnit;
  readonly precision: number;
  readonly editingFieldKey: string | null;
  readonly common: PatternNumPadHandlers;
  readonly helpActiveKey: string | null;
  readonly onToggleHelp: (key: string) => void;
  readonly onActiveDirSlot: (slot: 1 | 2) => void;
  readonly onAxis2: (axis: PatternBaseAxis) => void;
  readonly onClearCustomDir2: () => void;
  readonly onFlip2: () => void;
  readonly onDistanceMode2: (mode: PatternDistanceMode) => void;
  readonly onOpenField: (key: 'pattern-count2' | 'pattern-distance2') => void;
}): ReactElement {
  const slotOptions: readonly DialogSegmentedOption[] = [
    { value: '1', label: 'Pick Dir 1', testId: 'pattern-pick-slot-1' },
    { value: '2', label: 'Pick Dir 2', testId: 'pattern-pick-slot-2' },
  ];
  return (
    <div className="pattern-subcard" data-testid="pattern-grid-section">
      <DialogSegmentedRow
        label="Edge click"
        testId="pattern-dir-slot"
        options={slotOptions}
        selectedValue={String(props.activeDirSlot)}
        onSelect={(v) => {
          props.onActiveDirSlot(v === '2' ? 2 : 1);
        }}
      />
      <PatternDirectionRow
        label="Dir 2"
        axis={props.axis2}
        flip={props.flip2}
        customDir={props.customDir2}
        testIdPrefix="pattern-axis2"
        flipTestId="pattern-flip2"
        helpActiveKey={props.helpActiveKey}
        onToggleHelp={props.onToggleHelp}
        onAxis={props.onAxis2}
        onClearCustomDir={props.onClearCustomDir2}
        onFlip={props.onFlip2}
      />
      <PatternGridNumericFields
        count2={props.count2}
        distanceMode2={props.distanceMode2}
        distance2Mm={props.distance2Mm}
        displayUnit={props.displayUnit}
        precision={props.precision}
        editingFieldKey={props.editingFieldKey}
        common={props.common}
        onDistanceMode2={props.onDistanceMode2}
        onOpenField={props.onOpenField}
      />
    </div>
  );
}
