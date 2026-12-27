import type { ReactElement } from 'react';
import type { HybridBooleanOp, ScanHybridBooleanChromeProps } from '../scanSolidTypes';
import { ScanDraftNumberInput } from './ScanDraftNumberInput';
import './scanPanels.css';

const OPS: readonly { readonly id: HybridBooleanOp; readonly label: string }[] = [
  { id: 'union', label: 'Union' },
  { id: 'subtract', label: 'Subtract' },
  { id: 'intersect', label: 'Intersect' },
];

const CLEARANCE_PRESETS = [0, 0.15, 0.25, 0.4] as const;

function bodyOptionLabel(kind: string, name: string, watertight?: boolean): string {
  const tag =
    kind === 'brep'
      ? 'Solid'
      : kind === 'mesh'
        ? 'Mesh'
        : watertight === false
          ? 'Scan · Open'
          : 'Scan';
  return `${name} [${tag}]`;
}

function OperandSelectors(props: ScanHybridBooleanChromeProps): ReactElement {
  return (
    <>
      <div className="scan-panel__seg" role="group" aria-label="Boolean operation">
        {OPS.map((op) => (
          <button
            key={op.id}
            type="button"
            className={`scan-panel__segbtn${props.operation === op.id ? ' scan-panel__segbtn--active' : ''}`}
            data-testid={`scan-hybrid-bool-op-${op.id}`}
            onClick={() => {
              props.onChangeOperation(op.id);
            }}
          >
            {op.label}
          </button>
        ))}
      </div>
      <label className="scan-panel__row">
        <span>Target</span>
        <select
          className="scan-panel__select"
          aria-label="Boolean target body"
          data-testid="scan-hybrid-bool-target"
          value={props.targetId ?? ''}
          onChange={(e) => {
            props.onChangeTargetId(e.target.value || null);
          }}
        >
          <option value="">Pick target…</option>
          {props.bodies.map((b) => (
            <option key={b.id} value={b.id}>
              {bodyOptionLabel(b.kind, b.name, b.watertight)}
            </option>
          ))}
        </select>
      </label>
      <label className="scan-panel__row">
        <span>Tool</span>
        <select
          className="scan-panel__select"
          aria-label="Boolean tool body"
          data-testid="scan-hybrid-bool-tool"
          value={props.toolId ?? ''}
          onChange={(e) => {
            props.onChangeToolId(e.target.value || null);
          }}
        >
          <option value="">Pick tool…</option>
          {props.bodies.map((b) => (
            <option key={b.id} value={b.id}>
              {bodyOptionLabel(b.kind, b.name, b.watertight)}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}

function ClearanceSection(props: ScanHybridBooleanChromeProps): ReactElement | null {
  if (props.operation !== 'subtract') return null;
  return (
    <>
      <div className="scan-panel__row">
        <span>Clearance (mm)</span>
        <ScanDraftNumberInput
          value={props.clearanceMm}
          min={0}
          max={10}
          ariaLabel="Clearance cut offset mm"
          testId="scan-hybrid-bool-clearance"
          onCommit={props.onChangeClearanceMm}
        />
      </div>
      <div className="scan-panel__seg" role="group" aria-label="Clearance preset">
        {CLEARANCE_PRESETS.map((v) => (
          <button
            key={v}
            type="button"
            className={`scan-panel__segbtn${Math.abs(props.clearanceMm - v) < 1e-4 ? ' scan-panel__segbtn--active' : ''}`}
            data-testid={`scan-hybrid-bool-preset-${String(v)}`}
            onClick={() => {
              props.onChangeClearanceMm(v);
            }}
          >
            {v === 0 ? '0' : `+${String(v)}`}
          </button>
        ))}
      </div>
    </>
  );
}

function OpenScanCutterSection(props: ScanHybridBooleanChromeProps): ReactElement | null {
  if (!props.toolIsOpenScan && !props.targetIsOpenScan) return null;
  return (
    <div className="scan-panel__error" data-testid="scan-hybrid-bool-open-warn">
      Open scan selected. Build a closed cutter before Boolean subtraction.
      <label className="scan-panel__check-row">
        <input
          type="checkbox"
          checked={props.buildClosedCutter}
          data-testid="scan-hybrid-bool-closed-cutter"
          onChange={(e) => {
            props.onChangeBuildClosedCutter(e.target.checked);
          }}
        />
        <span>Build closed cutter from open scan</span>
      </label>
      {props.buildClosedCutter ? (
        <>
          <div className="scan-panel__row">
            <span>Thickness (mm)</span>
            <ScanDraftNumberInput
              value={props.cutterThicknessMm}
              min={0.5}
              max={100}
              ariaLabel="Cutter thickness mm"
              testId="scan-hybrid-bool-cutter-thick"
              onCommit={props.onChangeCutterThicknessMm}
            />
          </div>
          <label className="scan-panel__check-row">
            <input
              type="checkbox"
              checked={props.flipCutter}
              data-testid="scan-hybrid-bool-flip-cutter"
              onChange={(e) => {
                props.onChangeFlipCutter(e.target.checked);
              }}
            />
            <span>Flip cutter extrusion direction</span>
          </label>
        </>
      ) : null}
    </div>
  );
}

function HybridBoolFooter(
  props: ScanHybridBooleanChromeProps & { readonly canRun: boolean },
): ReactElement {
  return (
    <>
      <label className="scan-panel__check-row">
        <input
          type="checkbox"
          checked={props.keepTools}
          data-testid="scan-hybrid-bool-keep-tools"
          onChange={(e) => {
            props.onChangeKeepTools(e.target.checked);
          }}
        />
        <span>Keep tool / reference scan</span>
      </label>
      <div className="scan-panel__badge" data-testid="scan-hybrid-bool-route-badge">
        {props.route === 'brep-native'
          ? 'Output: Parametric B-rep Solid (STEP-ready)'
          : 'Output: Mesh-only body (exports as STL / 3MF; not smooth STEP)'}
      </div>
      {props.busy ? (
        <div className="scan-panel__progress">
          <div className="scan-panel__progress-meta">
            <span>Running hybrid Boolean…</span>
            <span>{props.progressPct}%</span>
          </div>
          <div className="scan-panel__bar">
            <span
              className="scan-panel__bar-fill"
              style={{ width: `${String(props.progressPct)}%` }}
            />
          </div>
        </div>
      ) : null}
      {props.lastStatus ? (
        <div className="scan-panel__badge" data-testid="scan-hybrid-bool-status">
          {props.lastStatus}
        </div>
      ) : null}
      {props.lastError ? (
        <div className="scan-panel__error" data-testid="scan-hybrid-bool-error">
          {props.lastError}
        </div>
      ) : null}
      <div className="scan-panel__actions">
        {props.busy ? (
          <button
            type="button"
            className="scan-panel__btn"
            data-testid="scan-hybrid-bool-cancel"
            onClick={props.onCancelJob}
          >
            Cancel
          </button>
        ) : (
          <button
            type="button"
            className="scan-panel__btn"
            data-testid="scan-hybrid-bool-open-parts"
            onClick={props.onOpenInParts}
          >
            Open in Parts
          </button>
        )}
        <button
          type="button"
          className="scan-panel__btn scan-panel__btn--primary"
          data-testid="scan-hybrid-bool-apply"
          disabled={!props.canRun}
          onClick={props.onApply}
        >
          Apply
        </button>
      </div>
    </>
  );
}

/** Scan & Parts Hybrid Boolean panel (`F5.5`) supporting Solid, Mesh, and Scan operands. */
export function ScanHybridBooleanPanel(props: ScanHybridBooleanChromeProps): ReactElement {
  const blockedOpenScan =
    (props.toolIsOpenScan || props.targetIsOpenScan) && !props.buildClosedCutter;
  const canRun =
    !props.busy &&
    props.targetId !== null &&
    props.toolId !== null &&
    props.targetId !== props.toolId &&
    !blockedOpenScan;
  return (
    <section
      className="scan-panel"
      aria-label="Hybrid Boolean"
      data-testid="scan-hybrid-bool-panel"
    >
      <div className="scan-panel__hd">
        <h3 className="scan-panel__title">Hybrid Boolean</h3>
        <button
          type="button"
          className="scan-layer__chip"
          aria-label="Close Hybrid Boolean panel"
          data-testid="scan-hybrid-bool-close"
          onClick={props.onClose}
        >
          ✕
        </button>
      </div>
      <OperandSelectors {...props} />
      <ClearanceSection {...props} />
      <OpenScanCutterSection {...props} />
      <HybridBoolFooter {...props} canRun={canRun} />
    </section>
  );
}
