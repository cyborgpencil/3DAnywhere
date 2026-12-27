import { useEffect, useState, type ReactElement } from 'react';
import type { Vec3Mm } from '@3da/core';
import type { Scan3DSnapMode, ScanSketch3dChromeProps } from '../scanSurfaceTypes';
import './scanPanels.css';

function DraftNumberInput(props: {
  readonly value: number;
  readonly min?: number;
  readonly step?: number;
  readonly testId: string;
  readonly ariaLabel: string;
  readonly onCommit: (val: number) => void;
}): ReactElement {
  const [draft, setDraft] = useState(String(props.value));
  useEffect(() => {
    setDraft(String(props.value));
  }, [props.value]);
  const commit = () => {
    const n = Number.parseFloat(draft);
    if (!Number.isFinite(n)) {
      setDraft(String(props.value));
      return;
    }
    const clamped = props.min !== undefined ? Math.max(props.min, n) : n;
    props.onCommit(clamped);
    setDraft(String(clamped));
  };
  return (
    <input
      type="number"
      step={props.step ?? 0.1}
      min={props.min}
      aria-label={props.ariaLabel}
      className="scan-panel__input"
      data-testid={props.testId}
      value={draft}
      onChange={(e) => {
        setDraft(e.target.value);
      }}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit();
      }}
    />
  );
}

function PointRow(props: {
  readonly idx: number;
  readonly pt: Vec3Mm;
  readonly pass: boolean;
  readonly onUpdate: (pt: Vec3Mm) => void;
  readonly onRemove: () => void;
}): ReactElement {
  const { idx, pt } = props;
  const nudge = (axis: 'x' | 'y' | 'z', val: number) => {
    props.onUpdate({ ...pt, [axis]: val });
  };
  return (
    <div className="scan-panel__row" data-testid={`scan-sketch3d-row-${String(idx)}`}>
      <span
        style={{ fontSize: '11px', minWidth: '28px', color: props.pass ? '#7ee8ea' : '#ff9b9d' }}
      >
        P{String(idx + 1)}
      </span>
      <span style={{ fontSize: '11px', flex: 1 }}>
        {pt.x.toFixed(1)}, {pt.y.toFixed(1)}, {pt.z.toFixed(1)}
      </span>
      <button
        type="button"
        className="scan-layer__chip"
        aria-label={`Raise point ${String(idx + 1)} Z`}
        onClick={() => {
          nudge('z', Number((pt.z + 0.5).toFixed(2)));
        }}
      >
        +Z
      </button>
      <button
        type="button"
        className="scan-layer__chip"
        aria-label={`Remove point ${String(idx + 1)}`}
        data-testid={`scan-sketch3d-remove-${String(idx)}`}
        onClick={props.onRemove}
      >
        ×
      </button>
    </div>
  );
}

const SNAP_OPTIONS: readonly { readonly id: Scan3DSnapMode; readonly label: string }[] = [
  { id: 'closest', label: 'Closest' },
  { id: 'normal-ray', label: 'Ray' },
  { id: 'off', label: 'Off' },
];

function Sketch3dSnapDrawRows(props: ScanSketch3dChromeProps): ReactElement {
  return (
    <>
      <div className="scan-panel__row">
        <span>Snap</span>
        <div className="scan-panel__seg">
          {SNAP_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              className={`scan-panel__segbtn${props.snapMode === opt.id ? ' scan-panel__segbtn--active' : ''}`}
              data-testid={`scan-sketch3d-snap-${opt.id}`}
              onClick={() => {
                props.onChangeSnapMode(opt.id);
              }}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>
      <div className="scan-panel__row">
        <span>Draw</span>
        <div className="scan-panel__seg">
          <button
            type="button"
            className={`scan-panel__segbtn${props.drawMode === 'tap' ? ' scan-panel__segbtn--active' : ''}`}
            data-testid="scan-sketch3d-mode-tap"
            onClick={() => {
              props.onChangeDrawMode('tap');
            }}
          >
            Tap Pts
          </button>
          <button
            type="button"
            className={`scan-panel__segbtn${props.drawMode === 'stroke' ? ' scan-panel__segbtn--active' : ''}`}
            data-testid="scan-sketch3d-mode-stroke"
            onClick={() => {
              props.onChangeDrawMode('stroke');
            }}
          >
            Stroke
          </button>
        </div>
      </div>
    </>
  );
}

function Sketch3dControls(props: ScanSketch3dChromeProps): ReactElement {
  return (
    <>
      <Sketch3dSnapDrawRows {...props} />
      <div className="scan-panel__row">
        <span>Resample (mm)</span>
        <DraftNumberInput
          value={props.resampleSpacingMm}
          min={0.2}
          step={0.5}
          testId="scan-sketch3d-resample"
          ariaLabel="Resample spacing mm"
          onCommit={props.onChangeResampleSpacing}
        />
      </div>
      <div className="scan-panel__row">
        <span>Tol (mm)</span>
        <DraftNumberInput
          value={props.toleranceMm}
          min={0.01}
          step={0.05}
          testId="scan-sketch3d-tol"
          ariaLabel="Snap tolerance mm"
          onCommit={props.onChangeTolerance}
        />
      </div>
      <label className="scan-panel__row" style={{ cursor: 'pointer' }}>
        <span>Close loop (spline)</span>
        <input
          type="checkbox"
          data-testid="scan-sketch3d-closed"
          checked={props.closed}
          onChange={(e) => {
            props.onChangeClosed(e.target.checked);
          }}
        />
      </label>
    </>
  );
}

function Sketch3dFooter(props: ScanSketch3dChromeProps): ReactElement {
  return (
    <>
      <div style={{ maxHeight: '128px', overflowY: 'auto' }}>
        {props.points.map((pt, idx) => (
          <PointRow
            key={pt.id}
            idx={idx}
            pt={pt.point}
            pass={pt.pass}
            onUpdate={(next) => {
              props.onUpdatePoint(idx, next);
            }}
            onRemove={() => {
              props.onRemovePoint(idx);
            }}
          />
        ))}
      </div>
      <div className="scan-panel__actions">
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-sketch3d-add-pt"
          onClick={() => {
            props.onAddFreePoint({
              x: props.points.length * 4 - 8,
              y: 0,
              z: props.points.length * 1.5,
            });
          }}
        >
          + Pt
        </button>
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-sketch3d-clear"
          disabled={props.points.length === 0}
          onClick={props.onClearPoints}
        >
          Clear
        </button>
      </div>
      <div className="scan-panel__actions">
        <button
          type="button"
          className="scan-panel__btn scan-panel__btn--primary"
          data-testid="scan-sketch3d-create"
          disabled={props.points.length < 2}
          onClick={props.onCreateSketch3d}
        >
          Create 3D Sketch
        </button>
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-sketch3d-open-parts"
          onClick={props.onOpenInParts}
        >
          Parts
        </button>
      </div>
    </>
  );
}

/** Lazy Scan Mode F4.1 panel for snapping 3D curves & splines onto a scan mesh via BVH. */
export function ScanSketch3dPanel(props: ScanSketch3dChromeProps): ReactElement {
  const allPass = props.points.length === 0 || props.points.every((p) => p.pass);
  return (
    <section
      className="scan-panel"
      data-testid="scan-sketch3d-panel"
      aria-label="Scan 3D Sketch"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          props.onClose();
        }
      }}
    >
      <div className="scan-panel__hd">
        <h3 className="scan-panel__title">3D Sketch</h3>
        <span className="scan-panel__sub">BVH Mesh Snap</span>
      </div>
      <Sketch3dControls {...props} />
      <div
        className="scan-panel__value"
        data-testid="scan-sketch3d-status"
        style={{
          width: '100%',
          textAlign: 'center',
          margin: '6px 0',
          color: allPass ? '#7ee8ea' : '#ff9b9d',
        }}
      >
        Pts: {String(props.points.length)} | Max: {props.maxDistMm.toFixed(2)} mm |{' '}
        {props.withinTolPct.toFixed(0)}% {allPass ? 'PASS' : 'WARN'}
      </div>
      {!props.activeScanHasMesh ? (
        <div className="scan-panel__error" data-testid="scan-sketch3d-no-mesh">
          Reconstruct surface mesh to snap points onto scan (Off mode places free points).
        </div>
      ) : null}
      <Sketch3dFooter {...props} />
    </section>
  );
}
