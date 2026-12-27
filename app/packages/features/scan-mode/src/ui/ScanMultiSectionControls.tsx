import type { ReactElement } from 'react';
import type { MultiSectionResult, ScanSectionSeriesMode } from '../scanMultiSection';
import { ScanDraftNumberInput } from './ScanDraftNumberInput';

export type ScanMultiSectionControlsProps = {
  readonly mode: ScanSectionSeriesMode;
  readonly startOffsetMm: number;
  readonly endOffsetMm: number;
  readonly count: number;
  readonly radialAxis: 'X' | 'Y' | 'Z';
  readonly radialSweepDeg: number;
  readonly result: MultiSectionResult | null;
  readonly onChangeMode: (m: ScanSectionSeriesMode) => void;
  readonly onChangeStartOffset: (mm: number) => void;
  readonly onChangeEndOffset: (mm: number) => void;
  readonly onChangeCount: (n: number) => void;
  readonly onChangeRadialAxis: (a: 'X' | 'Y' | 'Z') => void;
  readonly onChangeRadialSweep: (deg: number) => void;
};

const MODES: readonly { readonly id: ScanSectionSeriesMode; readonly lbl: string }[] = [
  { id: 'single', lbl: '1' },
  { id: 'parallel', lbl: 'Par' },
  { id: 'radial', lbl: 'Rad' },
  { id: 'silhouette', lbl: 'Sil' },
  { id: 'stacked', lbl: 'Stk' },
];

function ParallelRangeFields(props: ScanMultiSectionControlsProps): ReactElement {
  return (
    <>
      <div className="scan-p6__pair-row">
        <label>
          <span>Start (mm)</span>
          <ScanDraftNumberInput
            testId="scan-slice-range-start"
            ariaLabel="Multi-section start offset mm"
            value={props.startOffsetMm}
            min={-500}
            max={500}
            step={0.5}
            onCommit={props.onChangeStartOffset}
          />
        </label>
        <label>
          <span>End (mm)</span>
          <ScanDraftNumberInput
            testId="scan-slice-range-end"
            ariaLabel="Multi-section end offset mm"
            value={props.endOffsetMm}
            min={-500}
            max={500}
            step={0.5}
            onCommit={props.onChangeEndOffset}
          />
        </label>
      </div>
      <div className="scan-panel__row">
        <span>Count (2..24)</span>
        <ScanDraftNumberInput
          testId="scan-slice-multi-count"
          ariaLabel="Number of parallel sections"
          value={props.count}
          min={2}
          max={24}
          step={1}
          onCommit={(v) => {
            props.onChangeCount(Math.round(v));
          }}
        />
      </div>
    </>
  );
}

function RadialFields(props: ScanMultiSectionControlsProps): ReactElement {
  return (
    <>
      <div className="scan-panel__row">
        <span>Axis</span>
        <div className="scan-panel__seg">
          {(['X', 'Y', 'Z'] as const).map((a) => (
            <button
              key={a}
              type="button"
              className={`scan-panel__segbtn${props.radialAxis === a ? ' scan-panel__segbtn--active' : ''}`}
              data-testid={`scan-slice-radial-axis-${a}`}
              onClick={() => {
                props.onChangeRadialAxis(a);
              }}
            >
              {a}
            </button>
          ))}
        </div>
      </div>
      <div className="scan-p6__pair-row">
        <label>
          <span>Count (2..24)</span>
          <ScanDraftNumberInput
            testId="scan-slice-radial-count"
            ariaLabel="Number of radial sections"
            value={props.count}
            min={2}
            max={24}
            step={1}
            onCommit={(v) => {
              props.onChangeCount(Math.round(v));
            }}
          />
        </label>
        <label>
          <span>Sweep (°)</span>
          <ScanDraftNumberInput
            testId="scan-slice-radial-sweep"
            ariaLabel="Radial sweep degrees"
            value={props.radialSweepDeg}
            min={15}
            max={360}
            step={15}
            onCommit={props.onChangeRadialSweep}
          />
        </label>
      </div>
    </>
  );
}

/** Mode switcher and controls for Parallel, Radial, Silhouette, and Stacked sections (F3.6). */
export function ScanMultiSectionControls(props: ScanMultiSectionControlsProps): ReactElement {
  const showRange = props.mode === 'parallel' || props.mode === 'stacked';
  const showRadial = props.mode === 'radial';
  return (
    <div data-testid="scan-multi-section-controls">
      <div className="scan-p6__grid-5">
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            className={`scan-panel__segbtn${props.mode === m.id ? ' scan-panel__segbtn--active' : ''}`}
            data-testid={`scan-slice-mode-${m.id}`}
            onClick={() => {
              props.onChangeMode(m.id);
            }}
          >
            {m.lbl}
          </button>
        ))}
      </div>
      {showRange ? <ParallelRangeFields {...props} /> : null}
      {showRadial ? <RadialFields {...props} /> : null}
      {props.mode !== 'single' && props.result ? (
        <div className="scan-panel__hint" data-testid="scan-multi-section-readout">
          {props.mode === 'silhouette'
            ? `Silhouette: ${String(props.result.outerLoopCount)} outer · ${String(props.result.holeLoopCount)} hole(s)`
            : `${String(props.result.slices.length)} planes · ${String(props.result.totalLoopCount)} loops${props.result.spacingMm !== null ? ` · step ${props.result.spacingMm.toFixed(1)} mm` : ''}`}
        </div>
      ) : null}
    </div>
  );
}
