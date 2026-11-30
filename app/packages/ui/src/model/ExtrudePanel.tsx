import type { ExtrudeDirection } from '@3da/core';
import type { ReactElement } from 'react';
import './model-chrome.css';

export type ExtrudePanelProps = {
  readonly distanceMm: number;
  readonly direction: ExtrudeDirection;
  readonly operation: 'add' | 'cut';
  /** Open sketch (DESIGN.md §8): 0 mm thickness makes a surface; a thickness makes a solid. */
  readonly openSketch?: boolean | undefined;
  readonly thicknessMm?: number | undefined;
  readonly onThickness?: ((value: number) => void) | undefined;
  readonly canApply: boolean;
  readonly editingName?: string | undefined;
  readonly onDistance: (value: number) => void;
  readonly onDirection: (value: ExtrudeDirection) => void;
  readonly onOperation: (value: 'add' | 'cut') => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
};

function runApply(canApply: boolean, onApply: () => void): void {
  if (canApply) {
    onApply();
  }
}

/** Open-sketch thickness (DESIGN.md §8): 0 mm makes a surface, more makes a solid. */
function ThicknessField(props: ExtrudePanelProps): ReactElement {
  const t = props.thicknessMm ?? 0;
  return (
    <>
      <label htmlFor="extrude-thickness">Thickness (mm)</label>
      <input
        id="extrude-thickness"
        data-testid="extrude-thickness"
        type="number"
        min={0}
        step={0.1}
        value={t}
        onChange={(event) => {
          const value = Number(event.target.value);
          if (Number.isFinite(value) && value >= 0) {
            props.onThickness?.(value);
          }
        }}
      />
      <p className="extrude-panel__result" data-testid="extrude-result">
        Result: {t > 0 ? 'Solid' : 'Surface'}
      </p>
    </>
  );
}

function OperationToggle(props: ExtrudePanelProps): ReactElement {
  return (
    <div className="extrude-panel__ops">
      <button
        type="button"
        className={props.operation === 'add' ? 'is-on' : ''}
        data-testid="extrude-op-add"
        onClick={() => {
          props.onOperation('add');
        }}
      >
        Add
      </button>
      <button
        type="button"
        className={props.operation === 'cut' ? 'is-on' : ''}
        disabled={props.openSketch === true && (props.thicknessMm ?? 0) <= 0}
        data-testid="extrude-op-cut"
        onClick={() => {
          props.onOperation('cut');
        }}
      >
        Cut
      </button>
    </div>
  );
}

/** Parameter panel for Extrude add/cut: distance, direction, and apply. */
export function ExtrudePanel(props: ExtrudePanelProps): ReactElement {
  return (
    <form
      className="extrude-panel"
      data-testid="extrude-panel"
      onSubmit={(event) => {
        event.preventDefault();
        runApply(props.canApply, props.onApply);
      }}
    >
      <h2 className="extrude-panel__title">{props.editingName ?? 'Extrude'}</h2>
      <label htmlFor="extrude-distance">Distance (mm)</label>
      <input
        id="extrude-distance"
        data-testid="extrude-distance"
        type="number"
        min={0.01}
        step={0.1}
        value={props.distanceMm}
        onChange={(event) => {
          const value = Number(event.target.value);
          if (Number.isFinite(value)) {
            props.onDistance(value);
          }
        }}
      />
      <label htmlFor="extrude-direction">Direction</label>
      <select
        id="extrude-direction"
        data-testid="extrude-direction"
        value={props.direction}
        onChange={(event) => {
          props.onDirection(event.target.value as ExtrudeDirection);
        }}
      >
        <option value="positive">Positive</option>
        <option value="negative">Negative</option>
        <option value="symmetric">Symmetric</option>
      </select>
      {props.openSketch ? <ThicknessField {...props} /> : null}
      <OperationToggle {...props} />
      <div className="extrude-panel__actions">
        <button type="button" data-testid="extrude-cancel" onClick={props.onCancel}>
          Cancel
        </button>
        <button
          type="button"
          className="is-apply"
          data-testid="extrude-apply"
          disabled={!props.canApply}
          onClick={() => {
            runApply(props.canApply, props.onApply);
          }}
        >
          Apply
        </button>
      </div>
    </form>
  );
}
