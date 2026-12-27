import './scanPanels.css';
import type { ReactElement } from 'react';
import type { ScanNode } from '@3da/core';
import type { ScanSelectToolMode } from '../scanCleanupTypes';
import type { ScanSelectionOp } from '../scanRegionSelect';

export type ScanSelectPanelProps = {
  readonly scan: ScanNode;
  readonly mode: ScanSelectToolMode;
  readonly op: ScanSelectionOp;
  readonly visibleOnly: boolean;
  readonly angleDeg: number;
  readonly radiusMm: number;
  readonly selectedCount: number;
  readonly hiddenCount: number;
  readonly busy: boolean;
  readonly onChangeMode: (mode: ScanSelectToolMode) => void;
  readonly onChangeOp: (op: ScanSelectionOp) => void;
  readonly onChangeVisibleOnly: (v: boolean) => void;
  readonly onChangeAngleDeg: (v: number) => void;
  readonly onChangeRadiusMm: (v: number) => void;
  readonly onSeedCenter: () => void;
  readonly onSeedLargest: () => void;
  readonly onSeedSmallPieces: () => void;
  readonly onGrow: () => void;
  readonly onShrink: () => void;
  readonly onInvert: () => void;
  readonly onHide: () => void;
  readonly onIsolate: () => void;
  readonly onShowAll: () => void;
  readonly onClear: () => void;
  readonly onSaveSet: () => void;
  readonly onDeleteSelected: () => void;
  readonly onClose: () => void;
};

const TOOL_OPTIONS: readonly { readonly id: ScanSelectToolMode; readonly label: string }[] = [
  { id: 'grow', label: 'Grow' },
  { id: 'brush', label: 'Brush' },
  { id: 'lasso', label: 'Lasso' },
  { id: 'component', label: 'Piece' },
];

function SelectQuickMaskRows(props: {
  readonly hasMesh: boolean;
  readonly hasSelection: boolean;
  readonly onSeedCenter: () => void;
  readonly onSeedLargest: () => void;
  readonly onSeedSmallPieces: () => void;
  readonly onGrow: () => void;
  readonly onShrink: () => void;
  readonly onInvert: () => void;
}): ReactElement {
  return (
    <>
      <div className="scan-panel__row">
        <span>Quick</span>
        <div className="scan-panel__seg">
          <button
            type="button"
            className="scan-panel__segbtn"
            data-testid="scan-select-seed-center"
            disabled={!props.hasMesh}
            onClick={props.onSeedCenter}
          >
            Center
          </button>
          <button
            type="button"
            className="scan-panel__segbtn"
            data-testid="scan-select-seed-largest"
            disabled={!props.hasMesh}
            onClick={props.onSeedLargest}
          >
            Largest
          </button>
          <button
            type="button"
            className="scan-panel__segbtn"
            data-testid="scan-select-seed-small"
            disabled={!props.hasMesh}
            onClick={props.onSeedSmallPieces}
          >
            Small
          </button>
        </div>
      </div>
      <div className="scan-panel__row">
        <span>Mask</span>
        <div className="scan-panel__seg">
          <button
            type="button"
            className="scan-panel__segbtn"
            data-testid="scan-select-grow"
            disabled={!props.hasSelection}
            onClick={props.onGrow}
          >
            Grow+
          </button>
          <button
            type="button"
            className="scan-panel__segbtn"
            data-testid="scan-select-shrink"
            disabled={!props.hasSelection}
            onClick={props.onShrink}
          >
            Shrink
          </button>
          <button
            type="button"
            className="scan-panel__segbtn"
            data-testid="scan-select-invert"
            disabled={!props.hasMesh}
            onClick={props.onInvert}
          >
            Invert
          </button>
        </div>
      </div>
    </>
  );
}

function SelectParamInputs(props: {
  readonly visibleOnly: boolean;
  readonly angleDeg: number;
  readonly radiusMm: number;
  readonly onChangeVisibleOnly: (v: boolean) => void;
  readonly onChangeAngleDeg: (v: number) => void;
  readonly onChangeRadiusMm: (v: number) => void;
}): ReactElement {
  return (
    <>
      <label className="scan-panel__check-row">
        <input
          type="checkbox"
          data-testid="scan-select-visible-only"
          checked={props.visibleOnly}
          onChange={(e) => {
            props.onChangeVisibleOnly(e.target.checked);
          }}
        />
        <span>Visible only</span>
      </label>
      <div className="scan-panel__row">
        <span>Angle (°)</span>
        <input
          type="number"
          min={1}
          max={180}
          className="scan-panel__input"
          data-testid="scan-select-angle"
          value={props.angleDeg}
          onChange={(e) => {
            const v = Number.parseFloat(e.target.value);
            if (Number.isFinite(v) && v >= 1) props.onChangeAngleDeg(v);
          }}
        />
      </div>
      <div className="scan-panel__row">
        <span>Radius (mm)</span>
        <input
          type="number"
          min={0.5}
          step={0.5}
          className="scan-panel__input"
          data-testid="scan-select-radius"
          value={props.radiusMm}
          onChange={(e) => {
            const v = Number.parseFloat(e.target.value);
            if (Number.isFinite(v) && v >= 0.5) props.onChangeRadiusMm(v);
          }}
        />
      </div>
    </>
  );
}

function SelectModeControls(props: {
  readonly mode: ScanSelectToolMode;
  readonly op: ScanSelectionOp;
  readonly visibleOnly: boolean;
  readonly angleDeg: number;
  readonly radiusMm: number;
  readonly onChangeMode: (m: ScanSelectToolMode) => void;
  readonly onChangeOp: (op: ScanSelectionOp) => void;
  readonly onChangeVisibleOnly: (v: boolean) => void;
  readonly onChangeAngleDeg: (v: number) => void;
  readonly onChangeRadiusMm: (v: number) => void;
}): ReactElement {
  return (
    <>
      <div className="scan-panel__row">
        <span>Tool</span>
        <div className="scan-panel__seg">
          {TOOL_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              className={`scan-panel__segbtn${props.mode === opt.id ? ' scan-panel__segbtn--active' : ''}`}
              data-testid={`scan-select-mode-${opt.id}`}
              onClick={() => {
                props.onChangeMode(opt.id);
              }}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>
      <div className="scan-panel__row">
        <span>Op</span>
        <div className="scan-panel__seg">
          <button
            type="button"
            className={`scan-panel__segbtn${props.op === 'add' ? ' scan-panel__segbtn--active' : ''}`}
            data-testid="scan-select-op-add"
            onClick={() => {
              props.onChangeOp('add');
            }}
          >
            Add
          </button>
          <button
            type="button"
            className={`scan-panel__segbtn${props.op === 'subtract' ? ' scan-panel__segbtn--active' : ''}`}
            data-testid="scan-select-op-subtract"
            onClick={() => {
              props.onChangeOp('subtract');
            }}
          >
            Remove
          </button>
        </div>
      </div>
      <SelectParamInputs
        visibleOnly={props.visibleOnly}
        angleDeg={props.angleDeg}
        radiusMm={props.radiusMm}
        onChangeVisibleOnly={props.onChangeVisibleOnly}
        onChangeAngleDeg={props.onChangeAngleDeg}
        onChangeRadiusMm={props.onChangeRadiusMm}
      />
    </>
  );
}

function SelectViewFooter(props: {
  readonly hasSelection: boolean;
  readonly hasHidden: boolean;
  readonly busy: boolean;
  readonly onHide: () => void;
  readonly onIsolate: () => void;
  readonly onShowAll: () => void;
  readonly onClear: () => void;
  readonly onSaveSet: () => void;
  readonly onDeleteSelected: () => void;
}): ReactElement {
  return (
    <>
      <div className="scan-panel__row">
        <span>View</span>
        <div className="scan-panel__seg">
          <button
            type="button"
            className="scan-panel__segbtn"
            data-testid="scan-select-hide"
            disabled={!props.hasSelection}
            onClick={props.onHide}
          >
            Hide
          </button>
          <button
            type="button"
            className="scan-panel__segbtn"
            data-testid="scan-select-isolate"
            disabled={!props.hasSelection}
            onClick={props.onIsolate}
          >
            Isolate
          </button>
          <button
            type="button"
            className="scan-panel__segbtn"
            data-testid="scan-select-show-all"
            disabled={!props.hasHidden}
            onClick={props.onShowAll}
          >
            Show All
          </button>
        </div>
      </div>
      <div className="scan-panel__actions">
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-select-clear"
          disabled={!props.hasSelection}
          onClick={props.onClear}
        >
          Clear
        </button>
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-select-save-set"
          disabled={!props.hasSelection}
          onClick={props.onSaveSet}
        >
          Save Set
        </button>
        <button
          type="button"
          className="scan-panel__btn scan-panel__btn--primary"
          data-testid="scan-select-delete"
          disabled={!props.hasSelection || props.busy}
          onClick={props.onDeleteSelected}
        >
          Delete
        </button>
      </div>
    </>
  );
}

function SelectRegionActions(props: {
  readonly hasMesh: boolean;
  readonly hasSelection: boolean;
  readonly hasHidden: boolean;
  readonly busy: boolean;
  readonly onSeedCenter: () => void;
  readonly onSeedLargest: () => void;
  readonly onSeedSmallPieces: () => void;
  readonly onGrow: () => void;
  readonly onShrink: () => void;
  readonly onInvert: () => void;
  readonly onHide: () => void;
  readonly onIsolate: () => void;
  readonly onShowAll: () => void;
  readonly onClear: () => void;
  readonly onSaveSet: () => void;
  readonly onDeleteSelected: () => void;
}): ReactElement {
  return (
    <>
      <SelectQuickMaskRows
        hasMesh={props.hasMesh}
        hasSelection={props.hasSelection}
        onSeedCenter={props.onSeedCenter}
        onSeedLargest={props.onSeedLargest}
        onSeedSmallPieces={props.onSeedSmallPieces}
        onGrow={props.onGrow}
        onShrink={props.onShrink}
        onInvert={props.onInvert}
      />
      <SelectViewFooter
        hasSelection={props.hasSelection}
        hasHidden={props.hasHidden}
        busy={props.busy}
        onHide={props.onHide}
        onIsolate={props.onIsolate}
        onShowAll={props.onShowAll}
        onClear={props.onClear}
        onSaveSet={props.onSaveSet}
        onDeleteSelected={props.onDeleteSelected}
      />
    </>
  );
}

/** Interactive scan region selection panel (tap-grow, brush, lasso, component, visibility, save set). */
export function ScanSelectPanel(props: ScanSelectPanelProps): ReactElement {
  const hasMesh = props.scan.reconstructed && props.scan.triangleCount > 0;
  return (
    <section
      className="scan-panel"
      data-testid="scan-select-panel"
      aria-label="Scan Select"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          props.onClose();
        }
      }}
    >
      <div className="scan-panel__hd">
        <h3 className="scan-panel__title">Scan · Select</h3>
        <span className="scan-panel__sub">Region</span>
      </div>
      {!hasMesh ? (
        <div className="scan-panel__empty">
          Import or reconstruct a mesh to select triangle regions.
        </div>
      ) : null}
      <SelectModeControls
        mode={props.mode}
        op={props.op}
        visibleOnly={props.visibleOnly}
        angleDeg={props.angleDeg}
        radiusMm={props.radiusMm}
        onChangeMode={props.onChangeMode}
        onChangeOp={props.onChangeOp}
        onChangeVisibleOnly={props.onChangeVisibleOnly}
        onChangeAngleDeg={props.onChangeAngleDeg}
        onChangeRadiusMm={props.onChangeRadiusMm}
      />
      <div className="scan-panel__badge" data-testid="scan-select-count">
        Selected: {String(props.selectedCount)} tris · Hidden: {String(props.hiddenCount)} tris
      </div>
      <SelectRegionActions
        hasMesh={hasMesh}
        hasSelection={props.selectedCount > 0}
        hasHidden={props.hiddenCount > 0}
        busy={props.busy}
        onSeedCenter={props.onSeedCenter}
        onSeedLargest={props.onSeedLargest}
        onSeedSmallPieces={props.onSeedSmallPieces}
        onGrow={props.onGrow}
        onShrink={props.onShrink}
        onInvert={props.onInvert}
        onHide={props.onHide}
        onIsolate={props.onIsolate}
        onShowAll={props.onShowAll}
        onClear={props.onClear}
        onSaveSet={props.onSaveSet}
        onDeleteSelected={props.onDeleteSelected}
      />
    </section>
  );
}
