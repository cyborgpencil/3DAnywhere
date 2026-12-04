import { useRef, type ReactElement } from 'react';
import type { BasePlaneName } from '@3da/core';
import { useDialogAutoFocus } from '../popups/dialogHooks';
import type { ViewportSize } from '../shell/layout';
import { POPUP_LEFT } from '../shell/layout';
import '../popups/popups.css';
import './viewcube.css';

export type SelectedFaceOption =
  | { readonly enabled: true; readonly label: string }
  | { readonly enabled: false; readonly reason: string };

export type NewSketchPanelProps = {
  readonly viewport: ViewportSize;
  readonly top: number;
  readonly selectedFace?: SelectedFaceOption | undefined;
  readonly onChooseBasePlane: (plane: BasePlaneName) => void;
  readonly onChooseSelectedFace?: (() => void) | undefined;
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
        <span
          className="btn-tip-slot"
          data-tooltip={
            props.selectedFace?.enabled
              ? `Sketch on ${props.selectedFace.label} (S)`
              : `Selected face: ${props.selectedFace?.reason ?? 'pick a planar face'}`
          }
        >
          <button
            type="button"
            className="new-sketch-panel__face-btn"
            disabled={!props.selectedFace?.enabled}
            data-testid="new-sketch-use-face"
            onClick={props.onChooseSelectedFace}
          >
            <span>Selected face</span>
            <span className="new-sketch-panel__reason">
              {props.selectedFace?.enabled
                ? props.selectedFace.label
                : (props.selectedFace?.reason ?? 'pick a planar face')}
            </span>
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
        Pick a planar face on a solid or choose a base plane. Add plane (offset / at angle / 3
        nodes) comes later.
      </p>
    </div>
  );
}
