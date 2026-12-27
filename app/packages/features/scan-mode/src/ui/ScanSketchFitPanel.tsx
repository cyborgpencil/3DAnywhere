import './scanPanels.css';
import type { ReactElement } from 'react';
import { ScanDraftNumberInput } from './ScanDraftNumberInput';
import type { ScanNode } from '@3da/core';
import type { ClearanceOffsetResult } from '../scanClearanceOffset';
import { CLEARANCE_PRESETS, type ClearancePresetId } from '../scanClearancePresets';
import type { Fitted2DSketchResult } from '../scanSketchFit';

export type ScanSketchFitPanelProps = {
  readonly scan: ScanNode;
  readonly sliceLoopCount: number;
  readonly sliceOpenCount: number;
  readonly fitToleranceMm: number;
  readonly offsetEnabled: boolean;
  readonly offsetMm: number;
  readonly wallThicknessMm: number;
  readonly fitResult: Fitted2DSketchResult | null;
  readonly offsetResult: ClearanceOffsetResult | null;
  readonly onChangeFitTolerance: (mm: number) => void;
  readonly onToggleOffset: (on: boolean) => void;
  readonly onChangeOffsetMm: (mm: number) => void;
  readonly onChangeWallMm: (mm: number) => void;
  readonly onSendFittedSketch: () => void;
  readonly onClose: () => void;
};

const PRESET_IDS: readonly ClearancePresetId[] = ['snug', 'normal', 'loose'];

function ClearanceSection(props: ScanSketchFitPanelProps): ReactElement {
  return (
    <>
      <div className="scan-panel__divider">Clearance Offset (clipper2)</div>
      <label className="scan-panel__row" style={{ cursor: 'pointer' }}>
        <span>Apply offset</span>
        <input
          type="checkbox"
          data-testid="scan-fit-offset-toggle"
          checked={props.offsetEnabled}
          onChange={(e) => {
            props.onToggleOffset(e.target.checked);
          }}
        />
      </label>
      <div className="scan-panel__row">
        <span>Preset</span>
        <div className="scan-panel__seg">
          {PRESET_IDS.map((pid) => {
            const preset = CLEARANCE_PRESETS[pid];
            const active = Math.abs(props.offsetMm - preset.offsetMm) < 1e-4;
            return (
              <button
                key={pid}
                type="button"
                className={`scan-panel__segbtn${active ? ' scan-panel__segbtn--active' : ''}`}
                data-testid={`scan-fit-preset-${pid}`}
                onClick={() => {
                  props.onToggleOffset(true);
                  props.onChangeOffsetMm(preset.offsetMm);
                }}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>
      <div className="scan-panel__row">
        <span>Offset (mm)</span>
        <ScanDraftNumberInput
          testId="scan-fit-offset-mm"
          ariaLabel="Clearance offset in mm"
          value={props.offsetMm}
          min={-50}
          max={50}
          step={0.05}
          onCommit={props.onChangeOffsetMm}
        />
      </div>
      <div className="scan-panel__row">
        <span>Wall (mm)</span>
        <ScanDraftNumberInput
          testId="scan-fit-wall-mm"
          ariaLabel="Outer wall thickness in mm"
          value={props.wallThicknessMm}
          min={0}
          max={50}
          step={0.1}
          onCommit={props.onChangeWallMm}
        />
      </div>
      {props.offsetEnabled && props.offsetResult ? (
        <div className="scan-panel__hint" data-testid="scan-fit-offset-readout">
          {String(props.offsetResult.offsetLoops2D.length)} offset ·{' '}
          {String(props.offsetResult.outerWallLoops2D.length)} wall loop(s) · ΔA{' '}
          {props.offsetResult.areaDeltaMm2.toFixed(1)} mm²
        </div>
      ) : null}
    </>
  );
}

/** Fitted 2D sketch (F3.2) + Clearance Offset (F3.3) panel feeding native Parts sketches. */
export function ScanSketchFitPanel(props: ScanSketchFitPanelProps): ReactElement {
  const c = props.fitResult?.counts;
  const canSend =
    props.sliceLoopCount + props.sliceOpenCount > 0 &&
    (!props.offsetEnabled || (props.offsetResult?.combinedLoops2D.length ?? 0) > 0);
  return (
    <aside className="scan-panel" data-testid="scan-sketchfit-panel" aria-label="Fit Sketch">
      <div className="scan-panel__hd">
        <span className="scan-panel__title">Fit Sketch &amp; Offset</span>
        <span className="scan-panel__sub">{props.scan.name}</span>
      </div>
      <div className="scan-panel__hint">
        Source section: {String(props.sliceLoopCount)} loop(s), {String(props.sliceOpenCount)} open
      </div>
      <div className="scan-panel__row">
        <span>Fit tol (mm)</span>
        <ScanDraftNumberInput
          testId="scan-fit-tol"
          ariaLabel="Sketch fit tolerance in mm"
          value={props.fitToleranceMm}
          min={0.02}
          max={10}
          step={0.05}
          onCommit={props.onChangeFitTolerance}
        />
      </div>
      {c ? (
        <div className="scan-panel__hint" data-testid="scan-fit-summary">
          {String(c.circles)} circles · {String(c.lines)} lines · {String(c.arcs)} arcs ·{' '}
          {String(c.splines)} splines · {String(c.constraints)} cst · {String(c.dimensions)} dims ·
          RMS {props.fitResult.rmsErrorMm.toFixed(3)} mm
        </div>
      ) : null}
      <ClearanceSection {...props} />
      <div className="scan-panel__actions">
        <button type="button" className="scan-panel__btn" onClick={props.onClose}>
          Close
        </button>
        <button
          type="button"
          className="scan-panel__btn scan-panel__btn--primary"
          data-testid="scan-fit-send"
          disabled={!canSend}
          onClick={props.onSendFittedSketch}
        >
          Send to Sketch
        </button>
      </div>
    </aside>
  );
}
