import type { ReactElement, RefObject } from 'react';
import { isFeatureEnabled, mmToDisplay, type DisplayUnit, type HoleType } from '@3da/core';
import {
  DialogNumericRow,
  DialogSegmentedRow,
  OptionHelpBadge,
  type NumberPadKey,
  type OptionHelpEntry,
} from '@3da/ui';
import type { HoleDraft, HoleFieldKey, HoleThreadDraft } from './types';

export const BASE_TYPE_OPTIONS = [
  { value: 'simple', label: 'Simple', testId: 'hole-type-simple' },
  { value: 'counterbore', label: 'Counterbore', testId: 'hole-type-counterbore' },
  { value: 'countersink', label: 'Countersink', testId: 'hole-type-countersink' },
  { value: 'counterdrill', label: "C'drill", testId: 'hole-type-counterdrill' },
] as const;

export const THREAD_TYPE_OPTIONS = [
  { value: 'threaded', label: 'Threaded', testId: 'hole-type-threaded' },
  { value: 'external-thread', label: 'Ext. Thread', testId: 'hole-type-external-thread' },
] as const;

export function getTypeOptions() {
  return isFeatureEnabled('paramThreadsPlus')
    ? [...BASE_TYPE_OPTIONS, ...THREAD_TYPE_OPTIONS]
    : [...BASE_TYPE_OPTIONS];
}

export const DEPTH_OPTIONS = [
  { value: 'through', label: 'Through all', testId: 'hole-depth-through' },
  { value: 'distance', label: 'Distance', testId: 'hole-depth-distance' },
] as const;

export type SharedFieldHandlers = {
  readonly displayUnit: DisplayUnit;
  readonly precision: number;
  readonly editingFieldKey: string | null;
  readonly editingBuffer: string;
  readonly showKeypadButton?: boolean | undefined;
  readonly padVisible?: boolean | undefined;
  readonly dialogRef: RefObject<HTMLElement | null>;
  readonly applyDisabled: boolean;
  readonly helpActiveKey: string | null;
  readonly onToggleHelp: (key: string) => void;
  readonly onApply: () => void;
  readonly onTogglePad?: (() => void) | undefined;
  readonly onOpenField: (key: HoleFieldKey) => void;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
};

export function resolveHoleHelpEntry(
  key: string | null,
  unit: DisplayUnit,
): OptionHelpEntry | null {
  if (!key) return null;
  const map: Record<string, { readonly title: string; readonly text: string }> = {
    'hole-type': {
      title: 'Hole type',
      text: 'Simple straight bore, Counterbore (flat seat), Countersink (chamfered cone), or Counterdrill (bore + cone).',
    },
    'hole-diameter': {
      title: `Diameter (${unit})`,
      text: `Finished bore diameter in ${unit}.`,
    },
    'hole-depth-mode': {
      title: 'Depth mode',
      text: 'Through all cuts completely through the body; Distance cuts a blind hole.',
    },
    'hole-depth': { title: `Distance (${unit})`, text: `Blind hole cut depth in ${unit}.` },
    'hole-count': {
      title: 'Count',
      text: 'Number of equally spaced holes (1–20) along the pattern direction.',
    },
    'hole-spacing': {
      title: `Hole spacing (${unit})`,
      text: `Center-to-center distance between holes in ${unit}. Warns if smaller than hole diameter.`,
    },
    'hole-ref': {
      title: 'Select Reference',
      text: 'Click an edge, planar face, vertex, hole center, body, or Outliner item to measure center-to-reference offset from it (Esc exits pick mode).',
    },
    'hole-ref-offset': {
      title: `Offset (${unit})`,
      text: `Center-to-reference distance away from the picked reference (default 2× Ø) in ${unit}.`,
    },
    'hole-ref-offset-y': {
      title: `Offset Y (${unit})`,
      text: `Vertical center-to-reference offset from the picked point or object in ${unit}.`,
    },
    'hole-ref2-offset': {
      title: `2nd Offset (${unit})`,
      text: `Center-to-reference distance from the 2nd reference for full 2D positioning in ${unit}.`,
    },
  };
  const hit = map[key];
  return hit ? { key, ...hit } : null;
}

export function holeNumericRow(
  shared: SharedFieldHandlers,
  cfg: {
    readonly fieldKey: HoleFieldKey;
    readonly label: string;
    readonly helpText?: string | undefined;
    readonly testId: string;
    readonly inputTestId: string;
    readonly value: number;
    readonly unit: string;
    readonly precision?: number | undefined;
    readonly formatRaw?: boolean | undefined;
  },
): ReactElement {
  return (
    <DialogNumericRow
      fieldKey={cfg.fieldKey}
      label={cfg.label}
      tooltip={cfg.helpText}
      labelTrailing={
        cfg.helpText ? (
          <OptionHelpBadge
            label={cfg.label}
            helpText={cfg.helpText}
            active={shared.helpActiveKey === cfg.fieldKey}
            testId={`hole-help-${cfg.fieldKey}`}
            onToggle={() => {
              shared.onToggleHelp(cfg.fieldKey);
            }}
          />
        ) : undefined
      }
      testId={cfg.testId}
      inputTestId={cfg.inputTestId}
      value={cfg.value}
      unit={cfg.unit}
      precision={cfg.precision ?? shared.precision}
      formatRaw={cfg.formatRaw}
      fallbackZero
      isEditing={shared.editingFieldKey === cfg.fieldKey}
      editingBuffer={shared.editingBuffer}
      showKeypadButton={shared.showKeypadButton}
      padVisible={shared.padVisible}
      dialogRef={shared.dialogRef}
      applyDisabled={shared.applyDisabled}
      onApply={shared.onApply}
      onTogglePad={shared.onTogglePad}
      onOpenField={(k) => {
        shared.onOpenField(k as HoleFieldKey);
      }}
      onPadKey={shared.onPadKey}
      onPadNext={shared.onPadNext}
      onPadDone={shared.onPadDone}
    />
  );
}

function CounterdrillSubtypeRows({
  draft,
  shared,
}: {
  readonly draft: HoleDraft;
  readonly shared: SharedFieldHandlers;
}): ReactElement {
  return (
    <>
      {holeNumericRow(shared, {
        fieldKey: 'hole-cb-diameter',
        label: "C'drill Ø",
        testId: 'hole-cb-diameter',
        inputTestId: 'hole-cb-diameter-input',
        value: mmToDisplay(draft.counterboreDiameterMm, shared.displayUnit),
        unit: shared.displayUnit,
      })}
      {holeNumericRow(shared, {
        fieldKey: 'hole-cb-depth',
        label: "C'drill depth",
        testId: 'hole-cb-depth',
        inputTestId: 'hole-cb-depth-input',
        value: mmToDisplay(draft.counterboreDepthMm, shared.displayUnit),
        unit: shared.displayUnit,
      })}
      {holeNumericRow(shared, {
        fieldKey: 'hole-cs-angle',
        label: "C'drill angle",
        testId: 'hole-cs-angle',
        inputTestId: 'hole-cs-angle-input',
        value: draft.countersinkAngleDeg,
        unit: '°',
      })}
    </>
  );
}

export function HoleSubtypeRows({
  draft,
  shared,
}: {
  readonly draft: HoleDraft;
  readonly shared: SharedFieldHandlers;
}): ReactElement | null {
  if (draft.holeType === 'counterbore') {
    return (
      <>
        {holeNumericRow(shared, {
          fieldKey: 'hole-cb-diameter',
          label: "C'bore Ø",
          testId: 'hole-cb-diameter',
          inputTestId: 'hole-cb-diameter-input',
          value: mmToDisplay(draft.counterboreDiameterMm, shared.displayUnit),
          unit: shared.displayUnit,
        })}
        {holeNumericRow(shared, {
          fieldKey: 'hole-cb-depth',
          label: "C'bore depth",
          testId: 'hole-cb-depth',
          inputTestId: 'hole-cb-depth-input',
          value: mmToDisplay(draft.counterboreDepthMm, shared.displayUnit),
          unit: shared.displayUnit,
        })}
      </>
    );
  }
  if (draft.holeType === 'countersink') {
    return (
      <>
        {holeNumericRow(shared, {
          fieldKey: 'hole-cs-diameter',
          label: "C'sink Ø",
          testId: 'hole-cs-diameter',
          inputTestId: 'hole-cs-diameter-input',
          value: mmToDisplay(draft.countersinkDiameterMm, shared.displayUnit),
          unit: shared.displayUnit,
        })}
        {holeNumericRow(shared, {
          fieldKey: 'hole-cs-angle',
          label: "C'sink angle",
          testId: 'hole-cs-angle',
          inputTestId: 'hole-cs-angle-input',
          value: draft.countersinkAngleDeg,
          unit: '°',
        })}
      </>
    );
  }
  if (draft.holeType === 'counterdrill') {
    return <CounterdrillSubtypeRows draft={draft} shared={shared} />;
  }
  return null;
}

function HolePatternRows({
  draft,
  shared,
}: {
  readonly draft: HoleDraft;
  readonly shared: SharedFieldHandlers;
}): ReactElement {
  const count = draft.holeCount ?? Math.max(1, draft.pointsMm.length);
  const spacingMm = draft.holeSpacingMm ?? 15;
  return (
    <>
      {holeNumericRow(shared, {
        fieldKey: 'hole-count',
        label: 'Count',
        helpText: 'Number of equally spaced holes (1–20) along the pattern direction.',
        testId: 'hole-count',
        inputTestId: 'hole-count-input',
        value: count,
        unit: '',
        precision: 1,
        formatRaw: true,
      })}
      {holeNumericRow(shared, {
        fieldKey: 'hole-spacing',
        label: 'Hole spacing',
        helpText: `Center-to-center distance between holes in ${shared.displayUnit}. Warns if smaller than hole diameter.`,
        testId: 'hole-spacing',
        inputTestId: 'hole-spacing-input',
        value: mmToDisplay(spacingMm, shared.displayUnit),
        unit: shared.displayUnit,
      })}
    </>
  );
}

function HoleDepthRows({
  draft,
  shared,
  onDepthModeChange,
}: {
  readonly draft: HoleDraft;
  readonly shared: SharedFieldHandlers;
  readonly onDepthModeChange: (value: 'through' | 'distance') => void;
}): ReactElement {
  const depthHelp = 'Through all cuts completely through the body; Distance cuts a blind hole.';
  return (
    <>
      <DialogSegmentedRow
        label="Depth"
        tooltip={depthHelp}
        labelTrailing={
          <OptionHelpBadge
            label="Depth"
            helpText={depthHelp}
            active={shared.helpActiveKey === 'hole-depth-mode'}
            testId="hole-help-depth-mode"
            onToggle={() => {
              shared.onToggleHelp('hole-depth-mode');
            }}
          />
        }
        testId="hole-depth-mode"
        options={DEPTH_OPTIONS}
        selectedValue={draft.depthMode}
        onSelect={(val) => {
          onDepthModeChange(val as 'through' | 'distance');
        }}
      />
      {draft.depthMode === 'distance'
        ? holeNumericRow(shared, {
            fieldKey: 'hole-depth',
            label: 'Distance',
            helpText: `Blind hole cut depth in ${shared.displayUnit}.`,
            testId: 'hole-depth',
            inputTestId: 'hole-depth-input',
            value: mmToDisplay(draft.distanceDepthMm, shared.displayUnit),
            unit: shared.displayUnit,
          })
        : null}
    </>
  );
}

export function HolePrimaryRows({
  draft,
  shared,
  onTypeChange,
  onDepthModeChange,
}: {
  readonly draft: HoleDraft;
  readonly shared: SharedFieldHandlers;
  readonly onTypeChange: (value: HoleType) => void;
  readonly onDepthModeChange: (value: 'through' | 'distance') => void;
}): ReactElement {
  const isThreadMode = draft.holeType === 'threaded' || draft.holeType === 'external-thread';
  const typeHelp = isFeatureEnabled('paramThreadsPlus')
    ? 'Simple, Counterbore, Countersink, Counterdrill, Threaded hole, or External thread on a cylindrical boss.'
    : 'Simple straight bore, Counterbore (flat seat), Countersink (chamfered cone), or Counterdrill (bore + cone).';
  return (
    <>
      <DialogSegmentedRow
        label="Type"
        tooltip={typeHelp}
        labelTrailing={
          <OptionHelpBadge
            label="Type"
            helpText={typeHelp}
            active={shared.helpActiveKey === 'hole-type'}
            testId="hole-help-type"
            onToggle={() => {
              shared.onToggleHelp('hole-type');
            }}
          />
        }
        testId="hole-type"
        options={getTypeOptions()}
        selectedValue={draft.holeType}
        onSelect={(val) => {
          onTypeChange(val as HoleType);
        }}
      />
      {!isThreadMode
        ? holeNumericRow(shared, {
            fieldKey: 'hole-diameter',
            label: 'Diameter',
            helpText: `Finished bore diameter in ${shared.displayUnit}.`,
            testId: 'hole-diameter',
            inputTestId: 'hole-diameter-input',
            value: mmToDisplay(draft.diameterMm, shared.displayUnit),
            unit: shared.displayUnit,
          })
        : null}
      <HoleSubtypeRows draft={draft} shared={shared} />
      <HoleDepthRows draft={draft} shared={shared} onDepthModeChange={onDepthModeChange} />
      {draft.holeType !== 'external-thread' ? (
        <HolePatternRows draft={draft} shared={shared} />
      ) : null}
    </>
  );
}
export type { HoleThreadDraft };
