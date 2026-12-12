import './meshPanels.css';
import type { ReactElement } from 'react';
import { displayToMm, mmToDisplay, roundToPrecision, type DisplayUnit } from '@3da/core';

export type MeshMergeMode = 'center' | 'distance';

export type MeshMergePanelProps = {
  readonly bodyName: string;
  readonly mode: MeshMergeMode;
  readonly thresholdMm: number;
  readonly displayUnit?: DisplayUnit | undefined;
  readonly selectedVertexCount: number;
  readonly previewRemovedCount: number;
  readonly onChangeMode: (mode: MeshMergeMode) => void;
  readonly onChangeThresholdMm: (mm: number) => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
};

function MergeMethodRow(props: {
  readonly mode: MeshMergeMode;
  readonly onChangeMode: (mode: MeshMergeMode) => void;
}): ReactElement {
  return (
    <div className="mesh-panel__row">
      <span>Method</span>
      <div className="mesh-panel__seg">
        <button
          type="button"
          className={`mesh-panel__segbtn${props.mode === 'center' ? ' mesh-panel__segbtn--active' : ''}`}
          data-testid="mesh-merge-mode-center"
          onClick={() => {
            props.onChangeMode('center');
          }}
        >
          At Center
        </button>
        <button
          type="button"
          className={`mesh-panel__segbtn${props.mode === 'distance' ? ' mesh-panel__segbtn--active' : ''}`}
          data-testid="mesh-merge-mode-distance"
          onClick={() => {
            props.onChangeMode('distance');
          }}
        >
          By Distance
        </button>
      </div>
    </div>
  );
}

/** Mesh Merge Vertices panel (`Alt+M`: At Center or By Distance). */
export function MeshMergePanel(props: MeshMergePanelProps): ReactElement {
  const centerDisabled = props.mode === 'center' && props.selectedVertexCount < 2;

  return (
    <section
      className="mesh-panel"
      data-testid="mesh-merge-panel"
      aria-label="Mesh Merge"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          props.onCancel();
        } else if (e.key === 'Enter' && !centerDisabled) {
          e.preventDefault();
          e.stopPropagation();
          props.onApply();
        }
      }}
    >
      <div className="mesh-panel__hd">
        <h3 className="mesh-panel__title">{props.bodyName} · Merge</h3>
        <span className="mesh-panel__badge">Alt+M</span>
      </div>
      <MergeMethodRow mode={props.mode} onChangeMode={props.onChangeMode} />
      {props.mode === 'distance' ? (
        <div className="mesh-panel__row">
          <span>Distance ({props.displayUnit ?? 'mm'})</span>
          <input
            type="number"
            min={props.displayUnit === 'in' ? 0.0001 : 0.001}
            step={props.displayUnit === 'in' ? 0.005 : 0.1}
            className="mesh-panel__input"
            data-testid="mesh-merge-distance"
            value={roundToPrecision(
              mmToDisplay(props.thresholdMm, props.displayUnit ?? 'mm'),
              props.displayUnit === 'in' ? 0.001 : 0.01,
            )}
            onChange={(e) => {
              const v = Number.parseFloat(e.target.value);
              if (Number.isFinite(v) && v >= 0) {
                props.onChangeThresholdMm(displayToMm(v, props.displayUnit ?? 'mm'));
              }
            }}
          />
        </div>
      ) : null}
      <div className="mesh-panel__stats" data-testid="mesh-merge-stats">
        <span>{props.mode === 'center' ? 'Selected vertices' : 'Vertices to weld'}</span>
        <b>{props.mode === 'center' ? props.selectedVertexCount : props.previewRemovedCount}</b>
      </div>
      {centerDisabled ? (
        <div className="mesh-panel__warn">Select at least 2 vertices to merge at center.</div>
      ) : null}
      <div className="mesh-panel__actions">
        <button
          type="button"
          className="mesh-panel__btn"
          data-testid="mesh-merge-cancel"
          onClick={props.onCancel}
        >
          Cancel
        </button>
        <button
          type="button"
          className="mesh-panel__btn mesh-panel__btn--primary"
          data-testid="mesh-merge-ok"
          disabled={centerDisabled}
          onClick={props.onApply}
        >
          OK
        </button>
      </div>
    </section>
  );
}
