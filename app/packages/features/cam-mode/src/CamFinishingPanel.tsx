import { useRef, type ReactElement } from 'react';
import { isFeatureEnabled, type CamTool } from '@3da/core';
import { DialogSegmentedRow, handleDialogContainerKeyDown, useDialogAutoFocus } from '@3da/ui';
import type { CamToolpathResult, FinishingToolpathInput } from './dropCutter';
import './camMode.css';

const FINISHING_MODES_BASE = [
  { value: 'parallel-finishing', label: 'Parallel', testId: 'cam-finish-parallel' },
  { value: 'waterline-finishing', label: 'Waterline', testId: 'cam-finish-waterline' },
] as const;

const FINISHING_MODES_V3 = [
  { value: 'parallel-finishing', label: 'Parallel', testId: 'cam-finish-parallel' },
  { value: 'waterline-finishing', label: 'Waterline', testId: 'cam-finish-waterline' },
  { value: 'scallop-finishing', label: 'Scallop', testId: 'cam-finish-scallop' },
  { value: 'pencil-finishing', label: 'Pencil', testId: 'cam-finish-pencil' },
  { value: 'steep-shallow-finishing', label: 'Steep/Shallow', testId: 'cam-finish-steep-shallow' },
] as const;

export type FinishingDraft = {
  readonly kind: FinishingToolpathInput['kind'];
  readonly toolId: string;
  readonly stepoverMm: number;
  readonly stepdownMm: number;
  readonly stockToLeaveMm: number;
  readonly angleDeg: number;
  readonly steepShallowDeg?: number | undefined;
  readonly scallopCuspMm?: number | undefined;
};

function FinishingNumRow(props: {
  readonly label: string;
  readonly testId: string;
  readonly value: number;
  readonly min: number;
  readonly step: number;
  readonly onChange: (n: number) => void;
}): ReactElement {
  return (
    <div className="dlg-row">
      <span className="dlg-row__label">{props.label}</span>
      <input
        type="number"
        min={props.min}
        step={props.step}
        className="cam-inp"
        data-testid={props.testId}
        value={props.value}
        onChange={(e) => {
          const v = Number(e.target.value);
          if (Number.isFinite(v) && v >= props.min) props.onChange(v);
        }}
      />
    </div>
  );
}

function FinishingV3Fields(props: {
  readonly draft: FinishingDraft;
  readonly onChange: (patch: Partial<FinishingDraft>) => void;
}): ReactElement | null {
  if (!isFeatureEnabled('camV3')) return null;
  const k = props.draft.kind;
  return (
    <>
      {k === 'scallop-finishing' || k === 'steep-shallow-finishing' ? (
        <FinishingNumRow
          label="Scallop cusp"
          testId="cam-finish-cusp"
          value={props.draft.scallopCuspMm ?? 0.015}
          min={0.005}
          step={0.005}
          onChange={(v) => {
            props.onChange({ scallopCuspMm: v });
          }}
        />
      ) : null}
      {k === 'steep-shallow-finishing' ? (
        <FinishingNumRow
          label="Steep threshold°"
          testId="cam-finish-steep-deg"
          value={props.draft.steepShallowDeg ?? 45}
          min={15}
          step={5}
          onChange={(v) => {
            props.onChange({ steepShallowDeg: v });
          }}
        />
      ) : null}
      {k === 'waterline-finishing' ? (
        <div className="cam-summary" data-testid="cam-finish-true-loops">
          True slice loops · Clipper2 cutter offset
        </div>
      ) : null}
    </>
  );
}

function FinishingFields(props: {
  readonly draft: FinishingDraft;
  readonly tools: readonly CamTool[];
  readonly onChange: (patch: Partial<FinishingDraft>) => void;
}): ReactElement {
  const v3 = isFeatureEnabled('camV3');
  const modes = v3 ? FINISHING_MODES_V3 : FINISHING_MODES_BASE;
  const k = props.draft.kind;
  return (
    <>
      <DialogSegmentedRow
        label="Strategy"
        options={modes}
        selectedValue={k}
        onSelect={(kind) => {
          props.onChange({ kind: kind as FinishingDraft['kind'] });
        }}
      />
      <div className="dlg-row">
        <span className="dlg-row__label">Cutter</span>
        <select
          className="cam-sel"
          data-testid="cam-finish-tool"
          value={props.draft.toolId}
          onChange={(e) => {
            props.onChange({ toolId: e.target.value });
          }}
        >
          {props.tools.map((t) => (
            <option key={t.id} value={t.id}>
              T{t.toolNumber} {t.name}
            </option>
          ))}
        </select>
      </div>
      {k === 'waterline-finishing' || k === 'steep-shallow-finishing' ? (
        <FinishingNumRow
          label="Stepdown mm"
          testId="cam-finish-stepdown"
          value={props.draft.stepdownMm}
          min={0.2}
          step={0.25}
          onChange={(v) => {
            props.onChange({ stepdownMm: v });
          }}
        />
      ) : (
        <FinishingNumRow
          label="Stepover mm"
          testId="cam-finish-stepover"
          value={props.draft.stepoverMm}
          min={0.2}
          step={0.2}
          onChange={(v) => {
            props.onChange({ stepoverMm: v });
          }}
        />
      )}
      <FinishingV3Fields draft={props.draft} onChange={props.onChange} />
      <FinishingNumRow
        label="Stock to leave"
        testId="cam-finish-stock-leave"
        value={props.draft.stockToLeaveMm}
        min={0}
        step={0.05}
        onChange={(v) => {
          props.onChange({ stockToLeaveMm: v });
        }}
      />
    </>
  );
}

/** 3D Finishing & Post Export panel (`C18`, `cam-mode-03-finishing`). */
export function CamFinishingPanel(props: {
  readonly draft: FinishingDraft;
  readonly tools: readonly CamTool[];
  readonly busy: boolean;
  readonly progressText: string | null;
  readonly result: CamToolpathResult | null;
  readonly ncText: string | null;
  readonly onChange: (patch: Partial<FinishingDraft>) => void;
  readonly onGenerate: () => void;
  readonly onExportNc: () => void;
  readonly onClose: () => void;
}): ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  useDialogAutoFocus(ref, { onEscape: props.onClose });
  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="dialog"
      aria-label="3D Finishing"
      className="dlg-card cam-card"
      data-testid="cam-finishing-panel"
      onKeyDown={(e) => {
        handleDialogContainerKeyDown(e, props.busy, props.onGenerate);
      }}
    >
      <FinishingFields draft={props.draft} tools={props.tools} onChange={props.onChange} />
      {props.result ? (
        <div className="cam-summary" data-testid="cam-status-summary">
          {props.result.segments.length} segs | {props.result.cutLengthMm.toFixed(0)} mm cut |{' '}
          {props.result.estMinutes.toFixed(1)} min
        </div>
      ) : null}
      {props.progressText ? <div className="cam-summary">{props.progressText}</div> : null}
      {props.ncText ? (
        <pre className="cam-nc-preview" data-testid="cam-nc-preview">
          {props.ncText.split('\n').slice(0, 24).join('\n')}
        </pre>
      ) : null}
      <div className="dlg-btns">
        <button
          type="button"
          className="dlg-btn dlg-btn--no"
          data-testid="cam-finishing-close"
          onPointerDown={(e) => {
            e.preventDefault();
          }}
          onClick={props.onClose}
        >
          Close
        </button>
        <button
          type="button"
          className="dlg-btn cam-btn--sec"
          data-testid="cam-export-nc-btn"
          disabled={!props.ncText}
          onPointerDown={(e) => {
            e.preventDefault();
          }}
          onClick={props.onExportNc}
        >
          Export .nc
        </button>
        <button
          type="button"
          className="dlg-btn dlg-btn--ok"
          data-testid="cam-generate-btn"
          disabled={props.busy}
          onPointerDown={(e) => {
            e.preventDefault();
          }}
          onClick={props.onGenerate}
        >
          {props.busy ? 'Generating…' : 'Generate'}
        </button>
      </div>
    </div>
  );
}
