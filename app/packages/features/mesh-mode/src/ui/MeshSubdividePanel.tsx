import './meshPanels.css';
import type { ReactElement } from 'react';
import { MESH_TRIANGLE_CAP, MESH_TRIANGLE_WARN } from '@3da/core';

export type MeshSubdividePanelProps = {
  readonly bodyName: string;
  readonly cuts: number;
  readonly smoothnessPct: number;
  readonly projectedTriangles: number;
  readonly scopeLabel: string;
  readonly onChangeCuts: (cuts: number) => void;
  readonly onChangeSmoothnessPct: (pct: number) => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
};

function SubdivideWarning(props: {
  readonly overCap: boolean;
  readonly overWarn: boolean;
}): ReactElement | null {
  if (props.overCap) {
    return (
      <div className="mesh-panel__warn" data-testid="mesh-subdivide-error">
        Exceeds {MESH_TRIANGLE_CAP.toLocaleString('en-US')} triangle cap. Reduce cuts.
      </div>
    );
  }
  if (props.overWarn) {
    return (
      <div className="mesh-panel__warn" data-testid="mesh-subdivide-warn">
        Large mesh ({'>'} {MESH_TRIANGLE_WARN.toLocaleString('en-US')} tris) may slow picking.
      </div>
    );
  }
  return null;
}

function SubdivideInputs(props: MeshSubdividePanelProps): ReactElement {
  return (
    <>
      <div className="mesh-panel__row">
        <span>Cuts (1–4)</span>
        <input
          type="number"
          min={1}
          max={4}
          step={1}
          className="mesh-panel__input"
          data-testid="mesh-subdivide-cuts"
          value={props.cuts}
          onChange={(e) => {
            const v = Number.parseInt(e.target.value, 10);
            if (Number.isFinite(v)) props.onChangeCuts(Math.min(4, Math.max(1, v)));
          }}
        />
      </div>
      <div className="mesh-panel__row">
        <span>Smoothness (%)</span>
        <input
          type="number"
          min={0}
          max={100}
          step={5}
          className="mesh-panel__input"
          data-testid="mesh-subdivide-smooth"
          value={props.smoothnessPct}
          onChange={(e) => {
            const v = Number.parseFloat(e.target.value);
            if (Number.isFinite(v)) props.onChangeSmoothnessPct(Math.min(100, Math.max(0, v)));
          }}
        />
      </div>
    </>
  );
}

/** Mesh Subdivide slide-out card (`C08`, flat midpoint default with optional Catmull-Clark smoothing). */
export function MeshSubdividePanel(props: MeshSubdividePanelProps): ReactElement {
  const overCap = props.projectedTriangles > MESH_TRIANGLE_CAP;
  const overWarn = !overCap && props.projectedTriangles > MESH_TRIANGLE_WARN;

  return (
    <section
      className="mesh-panel"
      data-testid="mesh-subdivide-panel"
      aria-label="Mesh Subdivide"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          props.onCancel();
        } else if (e.key === 'Enter' && !overCap) {
          e.preventDefault();
          e.stopPropagation();
          props.onApply();
        }
      }}
    >
      <div className="mesh-panel__hd">
        <h3 className="mesh-panel__title">{props.bodyName} · Subdivide</h3>
        <span className="mesh-panel__badge">{props.scopeLabel}</span>
      </div>
      <SubdivideInputs {...props} />
      <div className="mesh-panel__stats" data-testid="mesh-subdivide-stats">
        <span>Projected triangles</span>
        <b>{props.projectedTriangles.toLocaleString('en-US')}</b>
      </div>
      <SubdivideWarning overCap={overCap} overWarn={overWarn} />
      <div className="mesh-panel__actions">
        <button
          type="button"
          className="mesh-panel__btn"
          data-testid="mesh-subdivide-cancel"
          onClick={props.onCancel}
        >
          Cancel
        </button>
        <button
          type="button"
          className="mesh-panel__btn mesh-panel__btn--primary"
          data-testid="mesh-subdivide-ok"
          disabled={overCap}
          onClick={props.onApply}
        >
          OK
        </button>
      </div>
    </section>
  );
}
