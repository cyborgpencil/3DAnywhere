import { useRef, type ReactElement } from 'react';
import type { BasePlaneName } from '@3da/core';
import { useDialogAutoFocus } from '../popups/dialogHooks';
import type { ViewportSize } from '../shell/layout';
import { POPUP_LEFT } from '../shell/layout';
import '../popups/popups.css';
import './viewcube.css';

export type NewSketchPanelProps = {
  readonly viewport: ViewportSize;
  readonly top: number;
  readonly onChooseBasePlane: (plane: BasePlaneName) => void;
  readonly onCancel: () => void;
};

/** New sketch popup: base planes XY / XZ / YZ; Use selected face and Add plane stay later. */
export function NewSketchPanel(props: NewSketchPanelProps): ReactElement {
  const panelRef = useRef<HTMLDivElement>(null);
  useDialogAutoFocus(panelRef, { onEscape: props.onCancel });
  return (
    <div
      ref={panelRef}
      tabIndex={-1}
      role="dialog"
      aria-label="New sketch"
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
        <span className="btn-tip-slot" data-tooltip="Use selected face: coming later">
          <button type="button" disabled data-testid="new-sketch-use-face">
            Use selected face
          </button>
        </span>
      </div>
      <div className="new-sketch-panel__row">
        <span className="btn-tip-slot" data-tooltip="Add plane: coming later">
          <button type="button" disabled data-testid="new-sketch-add-plane">
            Add plane
          </button>
        </span>
      </div>
      <p className="new-sketch-panel__note">
        Use selected face and Add plane (offset / at angle / 3 nodes) come later, once a face or
        plane can be picked. Fillet, chamfer, hole, and combine stay held.
      </p>
    </div>
  );
}
