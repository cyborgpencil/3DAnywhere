import { useRef, type ReactElement } from 'react';
import type { CamTool } from '@3da/core';
import { DialogSegmentedRow, handleDialogContainerKeyDown, useDialogAutoFocus } from '@3da/ui';
import type { CamDrillHole, DrillingToolpathResult } from './drilling';
import './camMode.css';

const DRILL_CYCLES = [
  { value: 'standard', label: 'G81 Standard', testId: 'cam-drill-g81' },
  { value: 'peck', label: 'G83 Peck', testId: 'cam-drill-g83' },
] as const;

export type DrillingDraft = {
  readonly toolId: string;
  readonly cycleMode: 'standard' | 'peck';
  readonly peckDepthMm: number;
  readonly customXMm: number;
  readonly customYMm: number;
  readonly customDepthMm: number;
};

function DrillCoordInputs(props: {
  readonly draft: DrillingDraft;
  readonly onChange: (patch: Partial<DrillingDraft>) => void;
}): ReactElement {
  const fields: Array<{
    readonly label: string;
    readonly testId: string;
    readonly val: number;
    readonly set: (n: number) => void;
  }> = [
    {
      label: 'Hole X mm',
      testId: 'cam-drill-x',
      val: props.draft.customXMm,
      set: (n) => {
        props.onChange({ customXMm: n });
      },
    },
    {
      label: 'Hole Y mm',
      testId: 'cam-drill-y',
      val: props.draft.customYMm,
      set: (n) => {
        props.onChange({ customYMm: n });
      },
    },
    {
      label: 'Depth mm',
      testId: 'cam-drill-depth',
      val: props.draft.customDepthMm,
      set: (n) => {
        props.onChange({ customDepthMm: Math.max(0.5, n) });
      },
    },
  ];
  return (
    <>
      {fields.map((f) => (
        <div className="dlg-row" key={f.testId}>
          <span className="dlg-row__label">{f.label}</span>
          <input
            type="number"
            step={1}
            className="cam-inp"
            data-testid={f.testId}
            value={f.val}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (Number.isFinite(v)) f.set(v);
            }}
          />
        </div>
      ))}
    </>
  );
}

function DrillingTopRows(props: {
  readonly draft: DrillingDraft;
  readonly tools: readonly CamTool[];
  readonly onChange: (patch: Partial<DrillingDraft>) => void;
}): ReactElement {
  return (
    <>
      <DialogSegmentedRow
        label="Cycle"
        options={DRILL_CYCLES}
        selectedValue={props.draft.cycleMode}
        onSelect={(m) => {
          props.onChange({ cycleMode: m as DrillingDraft['cycleMode'] });
        }}
      />
      <div className="dlg-row">
        <span className="dlg-row__label">Drill bit</span>
        <select
          className="cam-sel"
          data-testid="cam-drill-tool"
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
      {props.draft.cycleMode === 'peck' ? (
        <div className="dlg-row">
          <span className="dlg-row__label">Peck mm</span>
          <input
            type="number"
            min={0.5}
            step={0.5}
            className="cam-inp"
            data-testid="cam-drill-peck"
            value={props.draft.peckDepthMm}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (Number.isFinite(v) && v >= 0.5) props.onChange({ peckDepthMm: v });
            }}
          />
        </div>
      ) : null}
    </>
  );
}

/** 3D Drilling (`G81`/`G83`) dialog (`C20`). */
export function CamDrillingPanel(props: {
  readonly draft: DrillingDraft;
  readonly tools: readonly CamTool[];
  readonly detectedHoles: readonly CamDrillHole[];
  readonly busy: boolean;
  readonly result: DrillingToolpathResult | null;
  readonly ncText: string | null;
  readonly onChange: (patch: Partial<DrillingDraft>) => void;
  readonly onGenerate: () => void;
  readonly onClose: () => void;
}): ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  useDialogAutoFocus(ref, { onEscape: props.onClose });
  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="dialog"
      aria-label="3D Drilling"
      className="dlg-card cam-card"
      data-testid="cam-drilling-panel"
      onKeyDown={(e) => {
        handleDialogContainerKeyDown(e, props.busy, props.onGenerate);
      }}
    >
      <DrillingTopRows draft={props.draft} tools={props.tools} onChange={props.onChange} />
      <DrillCoordInputs draft={props.draft} onChange={props.onChange} />
      <div className="cam-summary" data-testid="cam-drill-detected">
        CAD holes detected: {props.detectedHoles.length}
      </div>
      {props.result ? (
        <div className="cam-summary" data-testid="cam-drill-summary">
          {props.result.cycles.length} drill cycles ({props.result.cycles[0]?.cycle ?? 'G81'})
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
          data-testid="cam-drill-close"
          onPointerDown={(e) => {
            e.preventDefault();
          }}
          onClick={props.onClose}
        >
          Close
        </button>
        <button
          type="button"
          className="dlg-btn dlg-btn--ok"
          data-testid="cam-drill-generate-btn"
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
