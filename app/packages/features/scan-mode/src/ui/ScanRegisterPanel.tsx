import './scanPanels.css';
import type { ReactElement } from 'react';
import type { NodeId, ScanNode, ScanSelectionSet } from '@3da/core';
import type {
  IcpRegistrationResult,
  KabschRegistrationResult,
  ScanPointPair,
} from '../scanRegistration';

export type RegisterPickMode = 'off' | 'moving' | 'fixed';

export type ScanRegisterPanelProps = {
  readonly scans: readonly ScanNode[];
  readonly movingScanId: NodeId | null;
  readonly fixedScanId: NodeId | null;
  readonly pickMode: RegisterPickMode;
  readonly pairs: readonly ScanPointPair[];
  readonly selectionSets: readonly ScanSelectionSet[];
  readonly regionSetId: string | null;
  readonly maxDistanceMm: number;
  readonly kabschResult: KabschRegistrationResult | null;
  readonly icpResult: IcpRegistrationResult | null;
  readonly error: string | null;
  readonly onChangeMovingScan: (id: NodeId) => void;
  readonly onChangeFixedScan: (id: NodeId) => void;
  readonly onChangePickMode: (mode: RegisterPickMode) => void;
  readonly onAutoSeedPairs: () => void;
  readonly onClearPairs: () => void;
  readonly onChangeRegionSet: (id: string | null) => void;
  readonly onChangeMaxDistance: (mm: number) => void;
  readonly onRunKabsch: () => void;
  readonly onRunIcp: () => void;
  readonly onApply: () => void;
  readonly onClose: () => void;
};

function RegisterPairSelectors(props: ScanRegisterPanelProps): ReactElement {
  return (
    <>
      <div className="scan-panel__row">
        <span>Fixed</span>
        <select
          className="scan-panel__input"
          style={{ width: '165px' }}
          data-testid="scan-reg-fixed"
          value={props.fixedScanId ?? ''}
          onChange={(e) => {
            props.onChangeFixedScan(e.target.value);
          }}
        >
          {props.scans.map((sc) => (
            <option key={sc.id} value={sc.id}>
              {sc.name}
            </option>
          ))}
        </select>
      </div>
      <div className="scan-panel__row">
        <span>Moving</span>
        <select
          className="scan-panel__input"
          style={{ width: '165px' }}
          data-testid="scan-reg-moving"
          value={props.movingScanId ?? ''}
          onChange={(e) => {
            props.onChangeMovingScan(e.target.value);
          }}
        >
          {props.scans.map((sc) => (
            <option key={sc.id} value={sc.id}>
              {sc.name}
            </option>
          ))}
        </select>
      </div>
    </>
  );
}

function RegisterReadout(props: ScanRegisterPanelProps): ReactElement | null {
  const icp = props.icpResult;
  const kab = props.kabschResult;
  if (icp) {
    return (
      <div className="scan-panel__hint" data-testid="scan-reg-readout">
        ICP RMS {icp.rmsErrorMm.toFixed(3)} mm · Max {icp.maxErrorMm.toFixed(2)} mm · Overlap{' '}
        {icp.overlapPct.toFixed(0)}% ({String(icp.inlierCount)} pts)
        {icp.warning ? <div className="scan-panel__error">{icp.warning}</div> : null}
      </div>
    );
  }
  if (kab) {
    return (
      <div className="scan-panel__hint" data-testid="scan-reg-readout">
        Kabsch RMS {kab.rmsErrorMm.toFixed(3)} mm · Max {kab.maxErrorMm.toFixed(2)} mm
      </div>
    );
  }
  return null;
}

function RegisterRegionRow(props: ScanRegisterPanelProps): ReactElement | null {
  if (props.selectionSets.length === 0) return null;
  return (
    <div className="scan-panel__row">
      <span>ICP Region</span>
      <select
        className="scan-panel__input"
        style={{ width: '150px' }}
        data-testid="scan-reg-region"
        value={props.regionSetId ?? ''}
        onChange={(e) => {
          props.onChangeRegionSet(e.target.value || null);
        }}
      >
        <option value="">All triangles</option>
        {props.selectionSets.map((set) => (
          <option key={set.id} value={set.id}>
            {set.name} ({String(set.triangleIndices.length)})
          </option>
        ))}
      </select>
    </div>
  );
}

function RegisterControlsSection(props: ScanRegisterPanelProps): ReactElement {
  return (
    <>
      <div className="scan-panel__row">
        <span>Pick</span>
        <div className="scan-panel__seg">
          {(['moving', 'fixed', 'off'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              className={`scan-panel__segbtn${props.pickMode === mode ? ' scan-panel__segbtn--active' : ''}`}
              data-testid={`scan-reg-pick-${mode}`}
              onClick={() => {
                props.onChangePickMode(mode);
              }}
            >
              {mode === 'moving' ? 'Move' : mode === 'fixed' ? 'Fix' : 'Off'}
            </button>
          ))}
        </div>
      </div>
      <div className="scan-panel__row">
        <span data-testid="scan-reg-pair-count">Pairs: {String(props.pairs.length)} / 3+</span>
        <div style={{ display: 'flex', gap: '4px' }}>
          <button
            type="button"
            className="scan-panel__btn"
            data-testid="scan-reg-auto-pairs"
            onClick={props.onAutoSeedPairs}
          >
            Auto 3-Pt
          </button>
          <button
            type="button"
            className="scan-panel__btn"
            data-testid="scan-reg-clear-pairs"
            onClick={props.onClearPairs}
          >
            Clear
          </button>
        </div>
      </div>
      <RegisterRegionRow {...props} />
      <div className="scan-panel__row">
        <span>Max dist (mm)</span>
        <input
          type="number"
          step={1}
          min={0.5}
          className="scan-panel__input"
          data-testid="scan-reg-max-dist"
          value={props.maxDistanceMm}
          onChange={(e) => {
            const v = Number.parseFloat(e.target.value);
            if (Number.isFinite(v) && v >= 0.5) props.onChangeMaxDistance(v);
          }}
        />
      </div>
    </>
  );
}

/** Multi-scan registration panel (F2.2): 3+ point-pair Kabsch + region-filtered point-to-plane ICP. */
export function ScanRegisterPanel(props: ScanRegisterPanelProps): ReactElement {
  const canApply = Boolean(props.icpResult ?? props.kabschResult);
  return (
    <aside className="scan-panel" data-testid="scan-register-panel" aria-label="Register Scans">
      <div className="scan-panel__hd">
        <span className="scan-panel__title">Register &amp; ICP</span>
        <span className="scan-panel__sub">Rigid</span>
      </div>
      <RegisterPairSelectors {...props} />
      <RegisterControlsSection {...props} />
      <RegisterReadout {...props} />
      {props.error ? (
        <div className="scan-panel__error" data-testid="scan-reg-error">
          {props.error}
        </div>
      ) : null}
      <div className="scan-panel__actions">
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-reg-kabsch"
          onClick={props.onRunKabsch}
        >
          Align Pairs
        </button>
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-reg-icp"
          onClick={props.onRunIcp}
        >
          Refine ICP
        </button>
      </div>
      <div className="scan-panel__actions">
        <button type="button" className="scan-panel__btn" onClick={props.onClose}>
          Close
        </button>
        <button
          type="button"
          className="scan-panel__btn scan-panel__btn--primary"
          data-testid="scan-reg-apply"
          disabled={!canApply}
          onClick={props.onApply}
        >
          Apply
        </button>
      </div>
    </aside>
  );
}
