import type { ReactElement } from 'react';
import type { BasePlaneName } from '@3da/core';
import type { ViewportSize } from '../shell/layout';
import { POPUP_LEFT } from '../shell/layout';
import './viewcube.css';

export type NewSketchPanelProps = {
  readonly viewport: ViewportSize;
  readonly top: number;
  readonly onChooseBasePlane: (plane: BasePlaneName) => void;
  readonly onCancel: () => void;
};

/** New sketch popup: base planes XY / XZ / YZ; Use selected face and Add plane wait for Step 4. */
export function NewSketchPanel(props: NewSketchPanelProps): ReactElement {
  return (
    <div
      className="new-sketch-panel"
      style={{ left: `${String(POPUP_LEFT)}px`, top: `${String(props.top)}px` }}
      data-testid="new-sketch-panel"
    >
      <h2>New sketch</h2>
      <div className="new-sketch-panel__sec">BASE PLANE</div>
      <div className="new-sketch-panel__row">
        {(['XY', 'XZ', 'YZ'] as const).map((plane) => (
          <button
            key={plane}
            type="button"
            onClick={() => {
              props.onChooseBasePlane(plane);
            }}
            data-testid={`new-sketch-plane-${plane.toLowerCase()}`}
          >
            {plane}
          </button>
        ))}
      </div>
      <div className="new-sketch-panel__sec">FACE OR PLANE</div>
      <div className="new-sketch-panel__row">
        <button type="button" disabled data-testid="new-sketch-use-face">
          Use selected face
        </button>
      </div>
      <div className="new-sketch-panel__row">
        <button type="button" disabled data-testid="new-sketch-add-plane">
          Add plane
        </button>
      </div>
      <p className="new-sketch-panel__note">
        Use selected face and Add plane (offset / at angle / 3 nodes) come in Step 4 with Model
        selection. Axis is a placeholder.
      </p>
    </div>
  );
}
