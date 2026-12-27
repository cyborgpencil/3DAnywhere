import './scanPanels.css';
import type { ReactElement } from 'react';
import type { ScanNode, ScanSelectionSet } from '@3da/core';
import type { FittedPrimitive } from '../scanPrimitives';

export type ScanPrimitiveKind = 'plane' | 'cylinder' | 'circle';

export type ScanPrimitivesPanelProps = {
  readonly scan: ScanNode;
  readonly kind: ScanPrimitiveKind;
  readonly toleranceMm: number;
  readonly selectionSets: readonly ScanSelectionSet[];
  readonly regionSetId: string | null;
  readonly result: FittedPrimitive | null;
  readonly error: string | null;
  readonly onChangeKind: (k: ScanPrimitiveKind) => void;
  readonly onChangeTolerance: (mm: number) => void;
  readonly onChangeRegionSet: (id: string | null) => void;
  readonly onFit: () => void;
  readonly onCreateReference: () => void;
  readonly onClose: () => void;
};

function PrimitiveReadout(props: { readonly result: FittedPrimitive | null }): ReactElement | null {
  const r = props.result;
  if (!r) return null;
  if (r.kind === 'plane') {
    return (
      <div className="scan-panel__hint" data-testid="scan-prim-readout">
        Normal ({r.normal.x.toFixed(2)}, {r.normal.y.toFixed(2)}, {r.normal.z.toFixed(2)}) · RMS{' '}
        {r.rmsErrorMm.toFixed(3)} mm · Inliers {r.inlierPct.toFixed(0)}%
      </div>
    );
  }
  if (r.kind === 'cylinder') {
    return (
      <div className="scan-panel__hint" data-testid="scan-prim-readout">
        Radius {r.radiusMm.toFixed(2)} mm · Ø {r.diameterMm.toFixed(2)} mm · H{' '}
        {r.heightMm.toFixed(1)} mm · RMS {r.rmsErrorMm.toFixed(3)} mm · Inliers{' '}
        {r.inlierPct.toFixed(0)}%
      </div>
    );
  }
  return (
    <div className="scan-panel__hint" data-testid="scan-prim-readout">
      Radius {r.radiusMm.toFixed(2)} mm · Ø {r.diameterMm.toFixed(2)} mm · RMS{' '}
      {r.rmsErrorMm.toFixed(3)} mm · Inliers {r.inlierPct.toFixed(0)}%
    </div>
  );
}

function PrimitiveRegionRow(props: ScanPrimitivesPanelProps): ReactElement | null {
  if (props.selectionSets.length === 0) return null;
  return (
    <div className="scan-panel__row">
      <span>Region</span>
      <select
        className="scan-panel__input"
        style={{ width: '150px' }}
        data-testid="scan-prim-region"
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
  );
}

/** Basic primitive & axis extraction panel (F3.4): Plane, Cylinder, Circle -> native Parts nodes. */
export function ScanPrimitivesPanel(props: ScanPrimitivesPanelProps): ReactElement {
  const createLabel =
    props.kind === 'plane'
      ? 'Create Plane'
      : props.kind === 'cylinder'
        ? 'Create Axis & Pt'
        : 'Create Circle';
  return (
    <aside className="scan-panel" data-testid="scan-primitives-panel" aria-label="Fit Primitives">
      <div className="scan-panel__hd">
        <span className="scan-panel__title">Primitives &amp; Axes</span>
        <span className="scan-panel__sub">{props.scan.name}</span>
      </div>
      <div className="scan-panel__row">
        <span>Shape</span>
        <div className="scan-panel__seg">
          {(['plane', 'cylinder', 'circle'] as const).map((k) => (
            <button
              key={k}
              type="button"
              className={`scan-panel__segbtn${props.kind === k ? ' scan-panel__segbtn--active' : ''}`}
              data-testid={`scan-prim-tab-${k}`}
              onClick={() => {
                props.onChangeKind(k);
              }}
            >
              {k === 'plane' ? 'Plane' : k === 'cylinder' ? 'Cyl' : 'Circle'}
            </button>
          ))}
        </div>
      </div>
      <PrimitiveRegionRow {...props} />
      <div className="scan-panel__row">
        <span>Tol (mm)</span>
        <input
          type="number"
          step={0.1}
          min={0.05}
          className="scan-panel__input"
          data-testid="scan-prim-tol"
          value={props.toleranceMm}
          onChange={(e) => {
            const v = Number.parseFloat(e.target.value);
            if (Number.isFinite(v) && v >= 0.05) props.onChangeTolerance(v);
          }}
        />
      </div>
      <PrimitiveReadout result={props.result} />
      {props.error ? (
        <div className="scan-panel__error" data-testid="scan-prim-error">
          {props.error}
        </div>
      ) : null}
      <div className="scan-panel__actions">
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-prim-fit"
          onClick={props.onFit}
        >
          Fit Shape
        </button>
        <button
          type="button"
          className="scan-panel__btn scan-panel__btn--primary"
          data-testid="scan-prim-create"
          disabled={!props.result}
          onClick={props.onCreateReference}
        >
          {createLabel}
        </button>
      </div>
      <div className="scan-panel__actions">
        <button type="button" className="scan-panel__btn" onClick={props.onClose}>
          Close
        </button>
      </div>
    </aside>
  );
}
