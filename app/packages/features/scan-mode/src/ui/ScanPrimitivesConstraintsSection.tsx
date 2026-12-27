import type { ReactElement } from 'react';
import type {
  FittedPrimitiveEntry,
  PrimitiveConstraintKind,
  PrimitiveConstraintResult,
} from '../scanPrimitiveConstraints';
import { ScanDraftNumberInput } from './ScanDraftNumberInput';

export type ScanPrimitivesConstraintsSectionProps = {
  readonly fittedList: readonly FittedPrimitiveEntry[];
  readonly anchorId: string | null;
  readonly targetId: string | null;
  readonly constraintKind: PrimitiveConstraintKind;
  readonly distanceMm: number;
  readonly lastResult: PrimitiveConstraintResult | null;
  readonly error: string | null;
  readonly onChangeAnchor: (id: string) => void;
  readonly onChangeTarget: (id: string) => void;
  readonly onChangeKind: (k: PrimitiveConstraintKind) => void;
  readonly onChangeDistance: (mm: number) => void;
  readonly onApply: () => void;
  readonly onResetTarget: () => void;
};

const RULES: readonly { readonly id: PrimitiveConstraintKind; readonly lbl: string }[] = [
  { id: 'parallel', lbl: 'Par' },
  { id: 'perpendicular', lbl: 'Perp' },
  { id: 'coaxial', lbl: 'Coax' },
  { id: 'coincident', lbl: 'Coinc' },
  { id: 'fixed-distance', lbl: 'Dist' },
];

function ConstraintSelectors(props: ScanPrimitivesConstraintsSectionProps): ReactElement {
  return (
    <>
      <div className="scan-panel__row">
        <span>Anchor</span>
        <select
          className="scan-panel__select"
          data-testid="scan-prim-con-anchor"
          value={props.anchorId ?? ''}
          onChange={(e) => {
            props.onChangeAnchor(e.target.value);
          }}
        >
          {props.fittedList.map((entry) => (
            <option key={entry.id} value={entry.id}>
              {entry.name} ({entry.unconstrained.kind})
            </option>
          ))}
        </select>
      </div>
      <div className="scan-panel__row">
        <span>Target</span>
        <select
          className="scan-panel__select"
          data-testid="scan-prim-con-target"
          value={props.targetId ?? ''}
          onChange={(e) => {
            props.onChangeTarget(e.target.value);
          }}
        >
          {props.fittedList.map((entry) => (
            <option key={entry.id} value={entry.id}>
              {entry.name} ({entry.unconstrained.kind})
            </option>
          ))}
        </select>
      </div>
    </>
  );
}

/** Design-intent constraint solver UI (F3.7) rendered inside `ScanPrimitivesPanel`. */
export function ScanPrimitivesConstraintsSection(
  props: ScanPrimitivesConstraintsSectionProps,
): ReactElement {
  if (props.fittedList.length < 2) {
    return (
      <div className="scan-panel__hint" data-testid="scan-prim-constraints-empty">
        Fit at least 2 primitives (Plane, Cylinder, Circle, Cone, Sphere, or Torus) to apply
        design-intent constraints.
      </div>
    );
  }
  return (
    <div data-testid="scan-prim-constraints-section">
      <ConstraintSelectors {...props} />
      <div className="scan-p6__grid-5">
        {RULES.map((r) => (
          <button
            key={r.id}
            type="button"
            className={`scan-panel__segbtn${props.constraintKind === r.id ? ' scan-panel__segbtn--active' : ''}`}
            data-testid={`scan-prim-con-${r.id}`}
            onClick={() => {
              props.onChangeKind(r.id);
            }}
          >
            {r.lbl}
          </button>
        ))}
      </div>
      {props.constraintKind === 'fixed-distance' ? (
        <div className="scan-panel__row">
          <span>Dist (mm)</span>
          <ScanDraftNumberInput
            testId="scan-prim-con-dist"
            ariaLabel="Constraint fixed distance in mm"
            value={props.distanceMm}
            min={0}
            max={500}
            step={0.5}
            onCommit={props.onChangeDistance}
          />
        </div>
      ) : null}
      {props.lastResult ? (
        <div className="scan-panel__hint" data-testid="scan-prim-con-readout">
          {props.lastResult.summary}
        </div>
      ) : null}
      {props.error ? (
        <div className="scan-panel__error" data-testid="scan-prim-con-error">
          {props.error}
        </div>
      ) : null}
      <div className="scan-panel__actions">
        <button
          type="button"
          className="scan-panel__btn scan-panel__btn--primary"
          data-testid="scan-prim-con-apply"
          disabled={!props.anchorId || !props.targetId || props.anchorId === props.targetId}
          onClick={props.onApply}
        >
          Apply Rule
        </button>
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-prim-con-reset"
          disabled={!props.targetId}
          onClick={props.onResetTarget}
        >
          Reset
        </button>
      </div>
    </div>
  );
}
