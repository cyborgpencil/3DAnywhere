import type { ExtrudeDirection } from '@3da/core';
import type { ReactElement } from 'react';
import './model-chrome.css';

export type ExtrudePanelProps = {
  readonly distanceMm: number;
  readonly direction: ExtrudeDirection;
  readonly operation: 'add' | 'cut';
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
          data-testid="extrude-op-cut"
          onClick={() => {
            props.onOperation('cut');
          }}
        >
          Cut
        </button>
      </div>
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
