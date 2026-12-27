import './scanPanels.css';
import type { ReactElement } from 'react';
import type { ScanNode } from '@3da/core';
import type { ScanWorkerRepairReport } from '../scanTypes';

export type ScanRepairPanelProps = {
  readonly scan: ScanNode;
  readonly report: ScanWorkerRepairReport | null;
  readonly maxHoleEdges: number;
  readonly smoothIterations: number;
  readonly busy: boolean;
  readonly onAnalyze: () => void;
  readonly onChangeMaxHoleEdges: (v: number) => void;
  readonly onFillSmallHoles: () => void;
  readonly onFillSingleHole: (holeId: number) => void;
  readonly onFixNormals: () => void;
  readonly onChangeSmoothIterations: (v: number) => void;
  readonly onApplySmooth: () => void;
  readonly onClose: () => void;
};

function RepairDiagnosticsSummary(props: {
  readonly report: ScanWorkerRepairReport | null;
}): ReactElement {
  const r = props.report;
  return (
    <div className="scan-repair__stats">
      <div className="scan-panel__row">
        <span>Holes</span>
        <span className="scan-panel__value" data-testid="scan-repair-holes">
          {r ? String(r.holes.length) : '—'}
        </span>
      </div>
      <div className="scan-panel__row">
        <span>Non-manifold</span>
        <span className="scan-panel__value" data-testid="scan-repair-nonmanifold">
          {r ? String(r.nonManifoldEdges) : '—'}
        </span>
      </div>
      <div className="scan-panel__row">
        <span>Flipped</span>
        <span className="scan-panel__value" data-testid="scan-repair-flipped">
          {r ? String(r.flippedEdges) : '—'}
        </span>
      </div>
      <div className="scan-panel__row">
        <span>Pieces</span>
        <span className="scan-panel__value" data-testid="scan-repair-pieces">
          {r ? String(r.componentCount) : '—'}
        </span>
      </div>
      <div className="scan-panel__row">
        <span>Watertight</span>
        <span className="scan-panel__value" data-testid="scan-repair-watertight">
          {r ? (r.isWatertight ? 'Yes' : 'No') : '—'}
        </span>
      </div>
    </div>
  );
}

function RepairHoleList(props: {
  readonly report: ScanWorkerRepairReport;
  readonly maxHoleEdges: number;
  readonly busy: boolean;
  readonly onFillSingleHole: (holeId: number) => void;
}): ReactElement | null {
  if (props.report.holes.length === 0) return null;
  return (
    <div className="scan-layers__list">
      {props.report.holes.slice(0, 8).map((hole) => {
        const isSmall = hole.edgeCount <= props.maxHoleEdges;
        return (
          <div
            key={hole.id}
            className="scan-layer"
            data-testid={`scan-repair-hole-${String(hole.id)}`}
          >
            <div className="scan-layer__top">
              <span className="scan-layer__name">
                H{String(hole.id + 1)} · {String(hole.edgeCount)} edges ·{' '}
                {hole.perimeterMm.toFixed(1)} mm
              </span>
              <span className="scan-panel__sub">{isSmall ? 'small' : 'open'}</span>
              <button
                type="button"
                className="scan-layer__chip scan-layer__chip--on"
                data-testid={`scan-repair-fill-hole-${String(hole.id)}`}
                disabled={props.busy}
                onClick={() => {
                  props.onFillSingleHole(hole.id);
                }}
              >
                Fill
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function RepairSmoothFooter(props: {
  readonly hasMesh: boolean;
  readonly busy: boolean;
  readonly smoothIterations: number;
  readonly onFillSmallHoles: () => void;
  readonly onFixNormals: () => void;
  readonly onChangeSmoothIterations: (v: number) => void;
  readonly onApplySmooth: () => void;
}): ReactElement {
  return (
    <>
      <div className="scan-panel__actions">
        <button
          type="button"
          className="scan-panel__btn scan-panel__btn--primary"
          data-testid="scan-repair-fill-small"
          disabled={!props.hasMesh || props.busy}
          onClick={props.onFillSmallHoles}
        >
          Fill Small
        </button>
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-repair-fix-normals"
          disabled={!props.hasMesh || props.busy}
          onClick={props.onFixNormals}
        >
          Fix Normals
        </button>
      </div>
      <div className="scan-panel__row">
        <span>Smooth iters</span>
        <input
          type="number"
          min={1}
          max={20}
          className="scan-panel__input"
          data-testid="scan-repair-smooth-iters"
          value={props.smoothIterations}
          onChange={(e) => {
            const v = Number.parseInt(e.target.value, 10);
            if (Number.isFinite(v) && v >= 1) props.onChangeSmoothIterations(v);
          }}
        />
      </div>
      <div className="scan-panel__actions">
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-repair-smooth-apply"
          disabled={!props.hasMesh || props.busy}
          onClick={props.onApplySmooth}
        >
          Taubin Smooth
        </button>
      </div>
    </>
  );
}

/** Mesh diagnostics & repair panel (holes, normals, non-manifold check, boundary-locking smooth). */
export function ScanRepairPanel(props: ScanRepairPanelProps): ReactElement {
  const hasMesh = props.scan.reconstructed && props.scan.triangleCount > 0;
  return (
    <section
      className="scan-panel"
      data-testid="scan-repair-panel"
      aria-label="Scan Repair"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          props.onClose();
        }
      }}
    >
      <div className="scan-panel__hd">
        <h3 className="scan-panel__title">Scan · Repair</h3>
        <span className="scan-panel__sub">Diagnostics</span>
      </div>
      <div className="scan-panel__actions">
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-repair-analyze"
          disabled={!hasMesh || props.busy}
          onClick={props.onAnalyze}
        >
          Analyze Mesh
        </button>
      </div>
      <RepairDiagnosticsSummary report={props.report} />
      <div className="scan-panel__row">
        <span>Max hole edges</span>
        <input
          type="number"
          min={3}
          max={256}
          className="scan-panel__input"
          data-testid="scan-repair-max-edges"
          value={props.maxHoleEdges}
          onChange={(e) => {
            const v = Number.parseInt(e.target.value, 10);
            if (Number.isFinite(v) && v >= 3) props.onChangeMaxHoleEdges(v);
          }}
        />
      </div>
      {props.report ? (
        <RepairHoleList
          report={props.report}
          maxHoleEdges={props.maxHoleEdges}
          busy={props.busy}
          onFillSingleHole={props.onFillSingleHole}
        />
      ) : null}
      <RepairSmoothFooter
        hasMesh={hasMesh}
        busy={props.busy}
        smoothIterations={props.smoothIterations}
        onFillSmallHoles={props.onFillSmallHoles}
        onFixNormals={props.onFixNormals}
        onChangeSmoothIterations={props.onChangeSmoothIterations}
        onApplySmooth={props.onApplySmooth}
      />
    </section>
  );
}
