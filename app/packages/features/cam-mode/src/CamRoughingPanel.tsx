import { useRef, type ReactElement } from 'react';
import type { CamTool } from '@3da/core';
import { DialogSegmentedRow, handleDialogContainerKeyDown, useDialogAutoFocus } from '@3da/ui';
import type { CamToolpathResult } from './dropCutter';
import './camMode.css';

const ROUGHING_KINDS = [
  { value: 'pocket-roughing', label: '3D Pocket', testId: 'cam-rough-pocket' },
  { value: 'contour-3d', label: '3D Contour', testId: 'cam-rough-contour' },
] as const;

export type RoughingDraft = {
  readonly kind: 'pocket-roughing' | 'contour-3d';
  readonly toolId: string;
  readonly stepoverMm: number;
  readonly stepdownMm: number;
  readonly stockToLeaveMm: number;
  readonly climb: boolean;
  readonly rampLeadIn: boolean;
};

function RoughNumRow(props: {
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

function RoughFields(props: {
  readonly draft: RoughingDraft;
  readonly tools: readonly CamTool[];
  readonly onChange: (patch: Partial<RoughingDraft>) => void;
}): ReactElement {
  return (
    <>
      <DialogSegmentedRow
        label="Strategy"
        options={ROUGHING_KINDS}
        selectedValue={props.draft.kind}
        onSelect={(kind) => {
          props.onChange({ kind: kind as RoughingDraft['kind'] });
        }}
      />
      <div className="dlg-row">
        <span className="dlg-row__label">Cutter</span>
        <select
          className="cam-sel"
          data-testid="cam-rough-tool"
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
      <RoughNumRow
        label="Stepover mm"
        testId="cam-rough-stepover"
        value={props.draft.stepoverMm}
        min={0.4}
        step={0.5}
        onChange={(v) => {
          props.onChange({ stepoverMm: v });
        }}
      />
      <RoughNumRow
        label="Stepdown mm"
        testId="cam-rough-stepdown"
        value={props.draft.stepdownMm}
        min={0.3}
        step={0.5}
        onChange={(v) => {
          props.onChange({ stepdownMm: v });
        }}
      />
      <RoughNumRow
        label="Stock leave mm"
        testId="cam-rough-stock-leave"
        value={props.draft.stockToLeaveMm}
        min={0}
        step={0.1}
        onChange={(v) => {
          props.onChange({ stockToLeaveMm: v });
        }}
      />
    </>
  );
}

/** 3D Z-level Pocket Roughing & 3D Contour dialog (`C19`/`C20`, `cam-mode-04-roughing`). */
export function CamRoughingPanel(props: {
  readonly draft: RoughingDraft;
  readonly tools: readonly CamTool[];
  readonly busy: boolean;
  readonly result: CamToolpathResult | null;
  readonly ncText: string | null;
  readonly onChange: (patch: Partial<RoughingDraft>) => void;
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
      aria-label="3D Pocket Roughing"
      className="dlg-card cam-card"
      data-testid="cam-roughing-panel"
      onKeyDown={(e) => {
        handleDialogContainerKeyDown(e, props.busy, props.onGenerate);
      }}
    >
      <RoughFields draft={props.draft} tools={props.tools} onChange={props.onChange} />
      {props.result ? (
        <div className="cam-summary" data-testid="cam-rough-summary">
          {props.result.passCount} levels | {props.result.segments.length} segs |{' '}
          {props.result.cutLengthMm.toFixed(0)} mm
        </div>
      ) : null}
      {props.ncText ? (
        <pre className="cam-nc-preview" data-testid="cam-nc-preview">
          {props.ncText.split('\n').slice(0, 24).join('\n')}
        </pre>
      ) : null}
      <div className="dlg-btns">
        <button
          type="button"
          className="dlg-btn dlg-btn--no"
          data-testid="cam-rough-close"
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
          data-testid="cam-rough-generate-btn"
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
