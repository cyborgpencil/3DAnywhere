import './meshPanels.css';
import type { ReactElement } from 'react';
import { displayToMm, mmToDisplay, roundToPrecision, type DisplayUnit } from '@3da/core';

export type MeshExtrudePanelProps = {
  readonly bodyName: string;
  readonly distanceMm: number;
  readonly displayUnit?: DisplayUnit | undefined;
  readonly direction: 'normal' | 'z';
  readonly faceMode: 'region' | 'each';
  readonly beforeFaces: number;
  readonly afterFaces: number;
  readonly beforeVertices: number;
  readonly afterVertices: number;
  readonly onChangeDistance: (distanceMm: number) => void;
  readonly onChangeDirection: (dir: 'normal' | 'z') => void;
  readonly onChangeFaceMode: (mode: 'region' | 'each') => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
};

function ExtrudeOptionsRows(props: MeshExtrudePanelProps): ReactElement {
  return (
    <>
      <div className="mesh-panel__row">
        <span>Direction</span>
        <div className="mesh-panel__seg">
          <button
            type="button"
            className={`mesh-panel__segbtn${props.direction === 'normal' ? ' mesh-panel__segbtn--active' : ''}`}
            data-testid="mesh-extrude-dir-normal"
            onClick={() => {
              props.onChangeDirection('normal');
            }}
          >
            Normal
          </button>
          <button
            type="button"
            className={`mesh-panel__segbtn${props.direction === 'z' ? ' mesh-panel__segbtn--active' : ''}`}
            data-testid="mesh-extrude-dir-z"
            onClick={() => {
              props.onChangeDirection('z');
            }}
          >
            Z Axis
          </button>
        </div>
      </div>
      <div className="mesh-panel__row">
        <span>Faces</span>
        <div className="mesh-panel__seg">
          <button
            type="button"
            className={`mesh-panel__segbtn${props.faceMode === 'region' ? ' mesh-panel__segbtn--active' : ''}`}
            data-testid="mesh-extrude-mode-region"
            onClick={() => {
              props.onChangeFaceMode('region');
            }}
          >
            Region
          </button>
          <button
            type="button"
            className={`mesh-panel__segbtn${props.faceMode === 'each' ? ' mesh-panel__segbtn--active' : ''}`}
            data-testid="mesh-extrude-mode-each"
            onClick={() => {
              props.onChangeFaceMode('each');
            }}
          >
            Each
          </button>
        </div>
      </div>
    </>
  );
}

/** Mesh Extrude Face slide-out card (`mesh-mode-06`, `mesh-mode-07-inner-screen`). */
export function MeshExtrudePanel(props: MeshExtrudePanelProps): ReactElement {
  return (
    <section
      className="mesh-panel"
      data-testid="mesh-extrude-panel"
      aria-label="Mesh Extrude"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          props.onCancel();
        } else if (e.key === 'Enter') {
          e.preventDefault();
          e.stopPropagation();
          props.onApply();
        }
      }}
    >
      <div className="mesh-panel__hd">
        <h3 className="mesh-panel__title">{props.bodyName} · Extrude</h3>
        <span className="mesh-panel__badge">E</span>
      </div>
      <div className="mesh-panel__row">
        <span>Distance ({props.displayUnit ?? 'mm'})</span>
        <input
          type="number"
          step={props.displayUnit === 'in' ? 0.05 : 1}
          className="mesh-panel__input"
          data-testid="mesh-extrude-distance"
          value={roundToPrecision(
            mmToDisplay(props.distanceMm, props.displayUnit ?? 'mm'),
            props.displayUnit === 'in' ? 0.001 : 0.01,
          )}
          onChange={(e) => {
            const v = Number.parseFloat(e.target.value);
            if (Number.isFinite(v))
              props.onChangeDistance(displayToMm(v, props.displayUnit ?? 'mm'));
          }}
        />
      </div>
      <ExtrudeOptionsRows {...props} />
      <div className="mesh-panel__stats" data-testid="mesh-extrude-stats">
        <span>
          Faces{' '}
          <b>
            {props.beforeFaces} → {props.afterFaces}
          </b>
        </span>
        <span>
          Verts{' '}
          <b>
            {props.beforeVertices} → {props.afterVertices}
          </b>
        </span>
      </div>
      <div className="mesh-panel__actions">
        <button
          type="button"
          className="mesh-panel__btn"
          data-testid="mesh-extrude-cancel"
          onClick={props.onCancel}
        >
          Cancel
        </button>
        <button
          type="button"
          className="mesh-panel__btn mesh-panel__btn--primary"
          data-testid="mesh-extrude-ok"
          onClick={props.onApply}
        >
          OK
        </button>
      </div>
    </section>
  );
}
