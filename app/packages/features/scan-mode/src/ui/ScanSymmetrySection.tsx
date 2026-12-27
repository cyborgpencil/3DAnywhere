import type { ReactElement } from 'react';
import type { ScanSelectionSet } from '@3da/core';
import type { SymmetryPlaneResult, SymmetrySeedMode } from '../scanSymmetry';
import { ScanDraftNumberInput } from './ScanDraftNumberInput';

export type ScanSymmetrySectionProps = {
  readonly seedMode: SymmetrySeedMode;
  readonly selectionSets: readonly ScanSelectionSet[];
  readonly regionSetId: string | null;
  readonly toleranceMm: number;
  readonly offsetDeltaMm: number;
  readonly tiltXDeg: number;
  readonly tiltYDeg: number;
  readonly showMirror: boolean;
  readonly pickActive: boolean;
  readonly pickCount: number;
  readonly result: SymmetryPlaneResult | null;
  readonly error: string | null;
  readonly onChangeSeedMode: (mode: SymmetrySeedMode) => void;
  readonly onChangeRegionSet: (id: string | null) => void;
  readonly onChangeTolerance: (mm: number) => void;
  readonly onChangeAdjustment: (offsetMm: number, tiltXDeg: number, tiltYDeg: number) => void;
  readonly onToggleMirror: (show: boolean) => void;
  readonly onTogglePick: () => void;
  readonly onSeed: () => void;
  readonly onOptimize: () => void;
  readonly onCreateDatumPlane: () => void;
  readonly onClose: () => void;
};

const SEEDS: readonly { readonly id: SymmetrySeedMode; readonly lbl: string }[] = [
  { id: 'X', lbl: 'X' },
  { id: 'Y', lbl: 'Y' },
  { id: 'Z', lbl: 'Z' },
  { id: 'three-points', lbl: '3-Pt' },
  { id: 'line', lbl: 'Line' },
];

function SymmetryAdjustInputs(props: ScanSymmetrySectionProps): ReactElement {
  return (
    <>
      <div className="scan-p6__pair-row">
        <label>
          <span>Tol (mm)</span>
          <ScanDraftNumberInput
            testId="scan-sym-tol"
            ariaLabel="Symmetry tolerance in mm"
            value={props.toleranceMm}
            min={0.05}
            max={25}
            step={0.1}
            onCommit={props.onChangeTolerance}
          />
        </label>
        <label>
          <span>Offset Δ (mm)</span>
          <ScanDraftNumberInput
            testId="scan-sym-offset"
            ariaLabel="Symmetry plane offset delta in mm"
            value={props.offsetDeltaMm}
            min={-500}
            max={500}
            step={0.5}
            onCommit={(off) => {
              props.onChangeAdjustment(off, props.tiltXDeg, props.tiltYDeg);
            }}
          />
        </label>
      </div>
      <div className="scan-p6__pair-row">
        <label>
          <span>Tilt X (°)</span>
          <ScanDraftNumberInput
            testId="scan-sym-tilt-x"
            ariaLabel="Symmetry plane tilt X degrees"
            value={props.tiltXDeg}
            min={-45}
            max={45}
            step={1}
            onCommit={(tx) => {
              props.onChangeAdjustment(props.offsetDeltaMm, tx, props.tiltYDeg);
            }}
          />
        </label>
        <label>
          <span>Tilt Y (°)</span>
          <ScanDraftNumberInput
            testId="scan-sym-tilt-y"
            ariaLabel="Symmetry plane tilt Y degrees"
            value={props.tiltYDeg}
            min={-45}
            max={45}
            step={1}
            onCommit={(ty) => {
              props.onChangeAdjustment(props.offsetDeltaMm, props.tiltXDeg, ty);
            }}
          />
        </label>
      </div>
    </>
  );
}

function SymmetryFooterActions(props: ScanSymmetrySectionProps): ReactElement {
  return (
    <>
      <div className="scan-panel__actions">
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-sym-seed-btn"
          onClick={props.onSeed}
        >
          Seed
        </button>
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-sym-optimize"
          onClick={props.onOptimize}
        >
          Optimize
        </button>
      </div>
      <div className="scan-panel__actions">
        <button type="button" className="scan-panel__btn" onClick={props.onClose}>
          Close
        </button>
        <button
          type="button"
          className="scan-panel__btn scan-panel__btn--primary"
          data-testid="scan-sym-create-datum"
          disabled={!props.result}
          onClick={props.onCreateDatumPlane}
        >
          Create Datum
        </button>
      </div>
    </>
  );
}

function SymmetrySeedAndRegion(props: ScanSymmetrySectionProps): ReactElement {
  const needsPick = props.seedMode === 'three-points' || props.seedMode === 'line';
  const needCount = props.seedMode === 'three-points' ? 3 : 2;
  return (
    <>
      <div className="scan-p6__grid-5">
        {SEEDS.map((sd) => (
          <button
            key={sd.id}
            type="button"
            className={`scan-panel__segbtn${props.seedMode === sd.id ? ' scan-panel__segbtn--active' : ''}`}
            data-testid={`scan-sym-seed-${sd.id}`}
            onClick={() => {
              props.onChangeSeedMode(sd.id);
            }}
          >
            {sd.lbl}
          </button>
        ))}
      </div>
      {needsPick ? (
        <div className="scan-panel__row">
          <span data-testid="scan-sym-pick-count">
            Picked {String(props.pickCount)}/{String(needCount)} pts
          </span>
          <button
            type="button"
            className={`scan-layer__chip${props.pickActive ? ' scan-layer__chip--on' : ''}`}
            data-testid="scan-sym-pick-btn"
            onClick={props.onTogglePick}
          >
            {props.pickActive ? 'Picking…' : 'Pick Pts'}
          </button>
        </div>
      ) : null}
      {props.selectionSets.length > 0 ? (
        <div className="scan-panel__row">
          <span>Region</span>
          <select
            className="scan-panel__select"
            data-testid="scan-sym-region"
            value={props.regionSetId ?? ''}
            onChange={(e) => {
              props.onChangeRegionSet(e.target.value || null);
            }}
          >
            <option value="">Whole scan</option>
            {props.selectionSets.map((set) => (
              <option key={set.id} value={set.id}>
                {set.name} ({String(set.triangleIndices.length)})
              </option>
            ))}
          </select>
        </div>
      ) : null}
    </>
  );
}

/** Symmetry Plane (F2.3) tab content rendered inside `ScanAlignPanel`. */
export function ScanSymmetrySection(props: ScanSymmetrySectionProps): ReactElement {
  return (
    <div data-testid="scan-sym-section">
      <SymmetrySeedAndRegion {...props} />
      <SymmetryAdjustInputs {...props} />
      <label className="scan-panel__check-row">
        <input
          type="checkbox"
          data-testid="scan-sym-mirror-toggle"
          checked={props.showMirror}
          onChange={(e) => {
            props.onToggleMirror(e.target.checked);
          }}
        />
        <span>Mirrored overlay</span>
      </label>
      {props.result ? (
        <div className="scan-panel__hint" data-testid="scan-sym-readout">
          RMS {props.result.rmsErrorMm.toFixed(3)} mm · Max {props.result.maxErrorMm.toFixed(2)} mm
          · {props.result.withinTolerancePct.toFixed(0)}% in tol
          {props.result.selectionDriven ? ' · Region' : ''}
        </div>
      ) : null}
      {props.error ? (
        <div className="scan-panel__error" data-testid="scan-sym-error">
          {props.error}
        </div>
      ) : null}
      <SymmetryFooterActions {...props} />
    </div>
  );
}
