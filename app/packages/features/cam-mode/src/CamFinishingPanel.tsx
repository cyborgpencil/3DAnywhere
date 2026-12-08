import { useRef, type ReactElement } from 'react';
import type { CamTool } from '@3da/core';
import { DialogSegmentedRow, handleDialogContainerKeyDown, useDialogAutoFocus } from '@3da/ui';
import type { CamToolpathResult } from './dropCutter';
import './camMode.css';

const FINISHING_MODES = [
  { value: 'parallel-finishing', label: 'Parallel', testId: 'cam-finish-parallel' },
  { value: 'waterline-finishing', label: 'Waterline', testId: 'cam-finish-waterline' },
] as const;

export type FinishingDraft = {
  readonly kind: 'parallel-finishing' | 'waterline-finishing';
  readonly toolId: string;
  readonly stepoverMm: number;
  readonly stepdownMm: number;
  readonly stockToLeaveMm: number;
  readonly angleDeg: number;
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

function FinishingFields(props: {
  readonly draft: FinishingDraft;
  readonly tools: readonly CamTool[];
  readonly onChange: (patch: Partial<FinishingDraft>) => void;
}): ReactElement {
  return (
    <>
      <DialogSegmentedRow
        label="Strategy"
        options={FINISHING_MODES}
        selectedValue={props.draft.kind}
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
      {props.draft.kind === 'parallel-finishing' ? (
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
      ) : (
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
      )}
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
      <div className="cam-card__hd">
        <h2 className="cam-card__title">3D Finishing</h2>
      </div>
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
      <div className="dlg-actions">
        <button
          type="button"
          className="dlg-btn dlg-btn--ghost"
          data-testid="cam-finishing-close"
          onClick={props.onClose}
        >
          Close
        </button>
        <button
          type="button"
          className="dlg-btn"
          data-testid="cam-export-nc-btn"
          disabled={!props.ncText}
          onClick={props.onExportNc}
        >
          Export .nc
        </button>
        <button
          type="button"
          className="dlg-btn dlg-btn--primary"
          data-testid="cam-generate-btn"
          disabled={props.busy}
          onClick={props.onGenerate}
        >
          {props.busy ? 'Generating…' : 'Generate'}
        </button>
      </div>
    </div>
  );
}
