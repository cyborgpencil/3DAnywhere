import type { ReactElement } from 'react';
import type { NodeId, ScanNode } from '@3da/core';
import type { GlobalAlignResult } from '../scanGlobalAlign';
import { ScanDraftNumberInput } from './ScanDraftNumberInput';

export type ScanGlobalRegisterSectionProps = {
  readonly scans: readonly ScanNode[];
  readonly includedScanIds: readonly NodeId[];
  readonly fixedScanId: NodeId | null;
  readonly maxDistanceMm: number;
  readonly minOverlapPct: number;
  readonly result: GlobalAlignResult | null;
  readonly error: string | null;
  readonly onToggleIncludeScan: (id: NodeId) => void;
  readonly onChangeFixedScan: (id: NodeId) => void;
  readonly onChangeMaxDistance: (mm: number) => void;
  readonly onChangeMinOverlap: (pct: number) => void;
  readonly onRunGlobal: () => void;
  readonly onApplyGlobal: () => void;
  readonly onClose: () => void;
};

function scanShortName(scans: readonly ScanNode[], id: NodeId): string {
  return scans.find((s) => s.id === id)?.name ?? id;
}

function GlobalMatrixTable(props: {
  readonly scans: readonly ScanNode[];
  readonly result: GlobalAlignResult;
}): ReactElement {
  const { result: res } = props;
  return (
    <>
      <div className="scan-panel__hint" data-testid="scan-global-readout">
        RMS {res.initialMeanRmsMm.toFixed(3)} → {res.finalMeanRmsMm.toFixed(3)} mm ·{' '}
        {String(res.activeEdgeCount)} active / {String(res.prunedEdgeCount)} pruned (
        {String(res.outerIterations)} iters)
      </div>
      <table className="scan-p6__matrix" data-testid="scan-global-matrix">
        <thead>
          <tr>
            <th>Pair</th>
            <th>RMS</th>
            <th>Ovlp</th>
            <th>State</th>
          </tr>
        </thead>
        <tbody>
          {res.pairwiseMatrix.map((edge) => (
            <tr key={`${edge.scanAId}-${edge.scanBId}`}>
              <td>
                {scanShortName(props.scans, edge.scanAId).slice(0, 8)}↔
                {scanShortName(props.scans, edge.scanBId).slice(0, 8)}
              </td>
              <td>{edge.rmsErrorMm.toFixed(2)}</td>
              <td>{edge.overlapPct.toFixed(0)}%</td>
              <td className={edge.active ? 'scan-p6__status-on' : 'scan-p6__status-off'}>
                {edge.active ? 'Active' : 'Pruned'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {res.warning ? <div className="scan-panel__error">{res.warning}</div> : null}
    </>
  );
}

function GlobalParamsFields(props: ScanGlobalRegisterSectionProps): ReactElement {
  return (
    <>
      <div className="scan-panel__row">
        <span>Fixed</span>
        <select
          className="scan-panel__select"
          data-testid="scan-global-fixed"
          value={props.fixedScanId ?? ''}
          onChange={(e) => {
            props.onChangeFixedScan(e.target.value);
          }}
        >
          {props.scans
            .filter((sc) => props.includedScanIds.includes(sc.id))
            .map((sc) => (
              <option key={sc.id} value={sc.id}>
                {sc.name}
              </option>
            ))}
        </select>
      </div>
      <div className="scan-p6__pair-row">
        <label>
          <span>Max dist (mm)</span>
          <ScanDraftNumberInput
            testId="scan-global-max-dist"
            ariaLabel="Global align max distance mm"
            value={props.maxDistanceMm}
            min={0.5}
            max={500}
            step={1}
            onCommit={props.onChangeMaxDistance}
          />
        </label>
        <label>
          <span>Min ovlp (%)</span>
          <ScanDraftNumberInput
            testId="scan-global-min-overlap"
            ariaLabel="Global align min overlap percent"
            value={props.minOverlapPct}
            min={5}
            max={95}
            step={5}
            onCommit={props.onChangeMinOverlap}
          />
        </label>
      </div>
    </>
  );
}

/** Global Multi-Scan Alignment (F2.4) tab content rendered inside `ScanRegisterPanel`. */
export function ScanGlobalRegisterSection(props: ScanGlobalRegisterSectionProps): ReactElement {
  const res = props.result;
  return (
    <div data-testid="scan-global-section">
      <div className="scan-panel__hint">Include scans (3+ recommended):</div>
      <div className="scan-p6__check-list">
        {props.scans.map((sc) => (
          <label key={sc.id} className="scan-panel__check-row">
            <input
              type="checkbox"
              data-testid={`scan-global-inc-${sc.id}`}
              checked={props.includedScanIds.includes(sc.id)}
              onChange={() => {
                props.onToggleIncludeScan(sc.id);
              }}
            />
            <span>
              {sc.name}
              {sc.locked ? ' (locked)' : ''}
            </span>
          </label>
        ))}
      </div>
      <GlobalParamsFields {...props} />
      {res ? <GlobalMatrixTable scans={props.scans} result={res} /> : null}
      {props.error ? (
        <div className="scan-panel__error" data-testid="scan-global-error">
          {props.error}
        </div>
      ) : null}
      <div className="scan-panel__actions">
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-global-run"
          disabled={props.includedScanIds.length < 2}
          onClick={props.onRunGlobal}
        >
          Run Global
        </button>
        <button type="button" className="scan-panel__btn" onClick={props.onClose}>
          Close
        </button>
      </div>
      <div className="scan-panel__actions">
        <button
          type="button"
          className="scan-panel__btn scan-panel__btn--primary"
          data-testid="scan-global-apply"
          disabled={!res || res.activeEdgeCount === 0}
          onClick={props.onApplyGlobal}
        >
          Apply All
        </button>
      </div>
    </div>
  );
}
