import type { ReactElement } from 'react';
import { mmToDisplay, type HoleThreadEntryMode } from '@3da/core';
import { DialogSegmentedRow, OptionHelpBadge } from '@3da/ui';
import {
  DEFAULT_THREAD_SIZE_BY_SYSTEM,
  defaultHoleThreadDraft,
  listSizesForThreadSystem,
  resolveHoleThreadSpec,
} from './holeThreadResolve';
import { holeNumericRow, type SharedFieldHandlers } from './HolePanelSections';
import type { HoleDraft, HoleThreadDraft } from './types';

const THREAD_SYSTEM_OPTIONS = [
  { value: 'metric', label: 'ISO Metric (60°)' },
  { value: 'sae', label: 'SAE UNC/UNF (60°)' },
  { value: 'tr', label: 'ISO Tr Lead-Screw (30°)' },
  { value: 'acme', label: 'ACME Lead-Screw (29°)' },
  { value: 'custom', label: 'Custom Helical' },
] as const;

const SERIES_OPTIONS = [
  { value: 'coarse', label: 'Coarse' },
  { value: 'fine', label: 'Fine' },
] as const;

const HAND_OPTIONS = [
  { value: 'right', label: 'RH' },
  { value: 'left', label: 'LH' },
] as const;

const ENTRY_MODE_OPTIONS = [
  { value: 'none', label: 'None', testId: 'hole-thread-entry-none' },
  { value: 'chamfer', label: 'Chamfer', testId: 'hole-thread-entry-chamfer' },
  { value: 'countersink', label: "C'sink", testId: 'hole-thread-entry-countersink' },
] as const;

const FIT_OPTIONS = [
  { value: 'tight', label: 'Tight (0.10 mm/side)' },
  { value: 'snug', label: 'Snug (0.15 mm/side)' },
  { value: 'standard', label: 'Standard (0.20 mm/side)' },
  { value: 'loose', label: 'Loose (0.30 mm/side)' },
  { value: 'very-loose', label: 'Very loose (0.40 mm/side)' },
  { value: 'custom', label: 'Custom' },
] as const;

function ThreadSelectRow({
  label,
  testId,
  value,
  options,
  onChange,
}: {
  readonly label: string;
  readonly testId: string;
  readonly value: string;
  readonly options: readonly { readonly value: string; readonly label: string }[];
  readonly onChange: (value: string) => void;
}): ReactElement {
  return (
    <div className="dlg-row hole-thread-row">
      <span className="dlg-row__label">{label}</span>
      <select
        className="hole-thread-select"
        aria-label={label}
        data-testid={testId}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
        }}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
}

function ThreadCustomGeometryRows({
  t,
  shared,
}: {
  readonly t: HoleThreadDraft;
  readonly shared: SharedFieldHandlers;
}): ReactElement {
  return (
    <>
      {holeNumericRow(shared, {
        fieldKey: 'hole-thread-major',
        label: 'Major Ø',
        testId: 'hole-thread-major',
        inputTestId: 'hole-thread-major-input',
        value: mmToDisplay(t.customMajorDiaMm, shared.displayUnit),
        unit: shared.displayUnit,
      })}
      {holeNumericRow(shared, {
        fieldKey: 'hole-thread-pitch',
        label: 'Pitch',
        testId: 'hole-thread-pitch',
        inputTestId: 'hole-thread-pitch-input',
        value: mmToDisplay(t.customPitchMm, shared.displayUnit),
        unit: shared.displayUnit,
      })}
      {holeNumericRow(shared, {
        fieldKey: 'hole-thread-flank',
        label: 'Flank angle',
        testId: 'hole-thread-flank',
        inputTestId: 'hole-thread-flank-input',
        value: t.flankAngleDeg,
        unit: '°',
        precision: 0.1,
      })}
    </>
  );
}

function ThreadSpecControls({
  t,
  shared,
  onThreadChange,
}: {
  readonly t: HoleThreadDraft;
  readonly shared: SharedFieldHandlers;
  readonly onThreadChange: (patch: Partial<HoleThreadDraft>) => void;
}): ReactElement {
  const sizes = listSizesForThreadSystem(t.system);
  return (
    <>
      <ThreadSelectRow
        label="Standard"
        testId="hole-thread-system"
        value={t.system}
        options={THREAD_SYSTEM_OPTIONS}
        onChange={(val) => {
          const system = val as HoleThreadDraft['system'];
          onThreadChange({
            system,
            sizeLabel: DEFAULT_THREAD_SIZE_BY_SYSTEM[system],
            starts: system === 'tr' && DEFAULT_THREAD_SIZE_BY_SYSTEM[system] === 'Tr8x8' ? 4 : 1,
            sizeAutoMatched: false,
          });
        }}
      />
      {t.system === 'custom' ? (
        <ThreadCustomGeometryRows t={t} shared={shared} />
      ) : (
        <ThreadSelectRow
          label="Size"
          testId="hole-thread-size"
          value={t.sizeLabel}
          options={sizes}
          onChange={(val) => {
            onThreadChange({
              sizeLabel: val,
              ...(t.system === 'tr' ? { starts: val === 'Tr8x8' ? 4 : 1 } : {}),
              sizeAutoMatched: false,
            });
          }}
        />
      )}
      {t.system === 'metric' || t.system === 'sae' ? (
        <DialogSegmentedRow
          label="Pitch"
          testId="hole-thread-series"
          options={SERIES_OPTIONS}
          selectedValue={t.threadSeries}
          onSelect={(val) => {
            onThreadChange({ threadSeries: val as 'coarse' | 'fine' });
          }}
        />
      ) : null}
      {holeNumericRow(shared, {
        fieldKey: 'hole-thread-starts',
        label: 'Starts',
        testId: 'hole-thread-starts',
        inputTestId: 'hole-thread-starts-input',
        value: t.starts,
        unit: '',
        precision: 1,
        formatRaw: true,
      })}
      <DialogSegmentedRow
        label="Hand"
        testId="hole-thread-hand"
        options={HAND_OPTIONS}
        selectedValue={t.leftHand ? 'left' : 'right'}
        onSelect={(val) => {
          onThreadChange({ leftHand: val === 'left' });
        }}
      />
    </>
  );
}

function ThreadFitControls({
  t,
  shared,
  onThreadChange,
}: {
  readonly t: HoleThreadDraft;
  readonly shared: SharedFieldHandlers;
  readonly onThreadChange: (patch: Partial<HoleThreadDraft>) => void;
}): ReactElement {
  return (
    <>
      <ThreadSelectRow
        label="Fit"
        testId="hole-thread-fit"
        value={t.fitPreset}
        options={FIT_OPTIONS}
        onChange={(val) => {
          onThreadChange({ fitPreset: val as HoleThreadDraft['fitPreset'] });
        }}
      />
      {t.fitPreset === 'custom'
        ? holeNumericRow(shared, {
            fieldKey: 'hole-thread-clearance',
            label: 'Clearance',
            testId: 'hole-thread-clearance',
            inputTestId: 'hole-thread-clearance-input',
            value: mmToDisplay(t.radialClearanceMm, shared.displayUnit),
            unit: shared.displayUnit,
          })
        : null}
      <label className="dlg-row hole-thread-check">
        <span className="dlg-row__label">Mates with metal</span>
        <input
          type="checkbox"
          data-testid="hole-thread-metal"
          checked={t.matesWithMetal}
          onChange={(e) => {
            onThreadChange({ matesWithMetal: e.target.checked });
          }}
        />
      </label>
      {holeNumericRow(shared, {
        fieldKey: 'hole-thread-crest',
        label: 'Crest trunc.',
        testId: 'hole-thread-crest',
        inputTestId: 'hole-thread-crest-input',
        value: mmToDisplay(t.crestTruncationMm, shared.displayUnit),
        unit: shared.displayUnit,
      })}
      {holeNumericRow(shared, {
        fieldKey: 'hole-thread-root',
        label: 'Root clear.',
        testId: 'hole-thread-root',
        inputTestId: 'hole-thread-root-input',
        value: mmToDisplay(t.rootClearanceMm, shared.displayUnit),
        unit: shared.displayUnit,
      })}
      <label className="dlg-row hole-thread-check">
        <span className="dlg-row__label">First-turn chamfer</span>
        <input
          type="checkbox"
          data-testid="hole-thread-chamfer"
          checked={t.firstTurnChamfer}
          onChange={(e) => {
            onThreadChange({ firstTurnChamfer: e.target.checked });
          }}
        />
      </label>
    </>
  );
}

/** Shared thread standard, size, Fit & Clearance, and Entry rows for Threaded & Ext. Thread holes. */
export function HoleThreadRows({
  draft,
  shared,
  onThreadChange,
}: {
  readonly draft: HoleDraft;
  readonly shared: SharedFieldHandlers;
  readonly onThreadChange: (patch: Partial<HoleThreadDraft>) => void;
}): ReactElement | null {
  if (draft.holeType !== 'threaded' && draft.holeType !== 'external-thread') {
    return null;
  }
  const t = draft.thread ?? defaultHoleThreadDraft();
  const mode = draft.holeType;
  const resolved = resolveHoleThreadSpec(t, mode);
  const entryHelp =
    'Optional lead-in chamfer or countersink at thread entry for clean first-turn engagement.';
  return (
    <div className="hole-thread-section" data-testid="hole-thread-section">
      {t.cylinderAxis ? (
        <div className="hole-res" data-testid="hole-cylinder-info">
          {`Boss cylinder: Ø ${String(Math.round(t.cylinderAxis.radiusMm * 20) / 10)} × ${String(Math.round(t.cylinderAxis.lengthMm * 10) / 10)} mm`}
        </div>
      ) : null}
      <ThreadSpecControls t={t} shared={shared} onThreadChange={onThreadChange} />
      <ThreadFitControls t={t} shared={shared} onThreadChange={onThreadChange} />
      {mode === 'threaded' ? (
        <DialogSegmentedRow
          label="Entry"
          tooltip={entryHelp}
          labelTrailing={
            <OptionHelpBadge
              label="Entry"
              helpText={entryHelp}
              active={shared.helpActiveKey === 'hole-thread-entry'}
              testId="hole-help-thread-entry"
              onToggle={() => {
                shared.onToggleHelp('hole-thread-entry');
              }}
            />
          }
          testId="hole-thread-entry"
          options={ENTRY_MODE_OPTIONS}
          selectedValue={t.entryMode}
          onSelect={(val) => {
            onThreadChange({ entryMode: val as HoleThreadEntryMode });
          }}
        />
      ) : null}
      {mode === 'threaded' && t.entryMode === 'countersink' ? (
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
      ) : null}
      {resolved.fitHint ? (
        <div className="hole-warn-box" role="status" data-testid="hole-thread-hint">
          {resolved.fitHint}
        </div>
      ) : null}
      <div className="hole-res" data-testid="hole-thread-summary">
        {resolved.summaryText}
      </div>
    </div>
  );
}
