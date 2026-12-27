import './scanPanels.css';
import type { ReactElement } from 'react';
import { ScanDraftNumberInput } from './ScanDraftNumberInput';
import type { ScanNode, ScanSelectionSet } from '@3da/core';
import type { ExtendedFittedPrimitive, ExtendedScanPrimitiveKind } from '../scanExtendedPrimitives';
import {
  ScanPrimitivesConstraintsSection,
  type ScanPrimitivesConstraintsSectionProps,
} from './ScanPrimitivesConstraintsSection';

export type ScanPrimitiveKind = ExtendedScanPrimitiveKind;
export type ScanPrimitivesTab = 'fit' | 'constraints';

export type ScanPrimitivesPanelProps = {
  readonly scan: ScanNode;
  readonly kind: ScanPrimitiveKind;
  readonly toleranceMm: number;
  readonly selectionSets: readonly ScanSelectionSet[];
  readonly regionSetId: string | null;
  readonly result: ExtendedFittedPrimitive | null;
  readonly error: string | null;
  readonly onChangeKind: (k: ScanPrimitiveKind) => void;
  readonly onChangeTolerance: (mm: number) => void;
  readonly onChangeRegionSet: (id: string | null) => void;
  readonly onFit: () => void;
  readonly onCreateReference: () => void;
  readonly tab?: ScanPrimitivesTab | undefined;
  readonly onChangeTab?: ((t: ScanPrimitivesTab) => void) | undefined;
  readonly constraintsProps?: ScanPrimitivesConstraintsSectionProps | undefined;
  readonly onClose: () => void;
};

function PrimitiveReadout(props: {
  readonly result: ExtendedFittedPrimitive | null;
}): ReactElement | null {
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
  if (r.kind === 'cone') {
    return (
      <div className="scan-panel__hint" data-testid="scan-prim-readout">
        Half-angle {r.halfAngleDeg.toFixed(1)}° · R {r.minRadiusMm.toFixed(1)}–
        {r.maxRadiusMm.toFixed(1)} mm · H {r.heightMm.toFixed(1)} mm · RMS {r.rmsErrorMm.toFixed(3)}{' '}
        mm
      </div>
    );
  }
  if (r.kind === 'sphere') {
    return (
      <div className="scan-panel__hint" data-testid="scan-prim-readout">
        Sphere R {r.radiusMm.toFixed(2)} mm · Ø {r.diameterMm.toFixed(2)} mm · RMS{' '}
        {r.rmsErrorMm.toFixed(3)} mm · Inliers {r.inlierPct.toFixed(0)}%
      </div>
    );
  }
  if (r.kind === 'torus') {
    return (
      <div className="scan-panel__hint" data-testid="scan-prim-readout">
        Torus R {r.majorRadiusMm.toFixed(2)} mm · r {r.minorRadiusMm.toFixed(2)} mm · RMS{' '}
        {r.rmsErrorMm.toFixed(3)} mm · Inliers {r.inlierPct.toFixed(0)}%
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

const SHAPE_ITEMS: readonly { readonly id: ScanPrimitiveKind; readonly lbl: string }[] = [
  { id: 'plane', lbl: 'Plane' },
  { id: 'cylinder', lbl: 'Cyl' },
  { id: 'circle', lbl: 'Circle' },
  { id: 'cone', lbl: 'Cone' },
  { id: 'sphere', lbl: 'Sphere' },
  { id: 'torus', lbl: 'Torus' },
];

function PrimitivesFitBody(props: ScanPrimitivesPanelProps): ReactElement {
  const createLabel =
    props.kind === 'plane'
      ? 'Create Plane'
      : props.kind === 'cylinder'
        ? 'Create Axis & Pt'
        : props.kind === 'circle'
          ? 'Create Circle'
          : props.kind === 'cone'
            ? 'Create Cone Refs'
            : props.kind === 'sphere'
              ? 'Create Sphere Refs'
              : 'Create Torus Refs';
  return (
    <>
      <div className="scan-p6__grid-3">
        {SHAPE_ITEMS.map((sh) => (
          <button
            key={sh.id}
            type="button"
            className={`scan-panel__segbtn${props.kind === sh.id ? ' scan-panel__segbtn--active' : ''}`}
            data-testid={`scan-prim-tab-${sh.id}`}
            onClick={() => {
              props.onChangeKind(sh.id);
            }}
          >
            {sh.lbl}
          </button>
        ))}
      </div>
      <PrimitiveRegionRow {...props} />
      <div className="scan-panel__row">
        <span>Tol (mm)</span>
        <ScanDraftNumberInput
          testId="scan-prim-tol"
          ariaLabel="Primitive fit tolerance in mm"
          value={props.toleranceMm}
          min={0.05}
          max={50}
          step={0.1}
          onCommit={props.onChangeTolerance}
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
    </>
  );
}

/** Primitive, extended primitive & design-intent constraint panel (F3.4 + F3.7). */
export function ScanPrimitivesPanel(props: ScanPrimitivesPanelProps): ReactElement {
  const activeTab = props.tab ?? 'fit';
  return (
    <aside className="scan-panel" data-testid="scan-primitives-panel" aria-label="Fit Primitives">
      <div className="scan-panel__hd">
        <span className="scan-panel__title">Primitives &amp; Axes</span>
        <span className="scan-panel__sub">{props.scan.name}</span>
      </div>
      {props.onChangeTab && props.constraintsProps ? (
        <div className="scan-panel__row">
          <span>Mode</span>
          <div className="scan-panel__seg">
            <button
              type="button"
              className={`scan-panel__segbtn${activeTab === 'fit' ? ' scan-panel__segbtn--active' : ''}`}
              data-testid="scan-prim-mode-fit"
              onClick={() => {
                props.onChangeTab?.('fit');
              }}
            >
              Fit
            </button>
            <button
              type="button"
              className={`scan-panel__segbtn${activeTab === 'constraints' ? ' scan-panel__segbtn--active' : ''}`}
              data-testid="scan-prim-mode-constraints"
              onClick={() => {
                props.onChangeTab?.('constraints');
              }}
            >
              Rules ({String(props.constraintsProps.fittedList.length)})
            </button>
          </div>
        </div>
      ) : null}
      {activeTab === 'constraints' && props.constraintsProps ? (
        <ScanPrimitivesConstraintsSection {...props.constraintsProps} />
      ) : (
        <PrimitivesFitBody {...props} />
      )}
      <div className="scan-panel__actions">
        <button type="button" className="scan-panel__btn" onClick={props.onClose}>
          Close
        </button>
      </div>
    </aside>
  );
}
