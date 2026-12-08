import { useRef, type ReactElement } from 'react';
import type { BasePlaneName, NodeId } from '@3da/core';
import { useDialogAutoFocus } from '../popups/dialogHooks';
import type { ViewportSize } from '../shell/layout';
import { POPUP_LEFT } from '../shell/layout';
import '../popups/popups.css';
import './viewcube.css';

export type SelectedFaceOption =
  | { readonly enabled: true; readonly label: string }
  | { readonly enabled: false; readonly reason: string };

export type PlaneChoiceOption = {
  readonly id: NodeId;
  readonly name: string;
};

export type NewSketchPanelProps = {
  readonly viewport: ViewportSize;
  readonly top: number;
  readonly title?: string | undefined;
  readonly selectedFace?: SelectedFaceOption | undefined;
  readonly planes?: readonly PlaneChoiceOption[] | undefined;
  readonly onChooseBasePlane: (plane: BasePlaneName) => void;
  readonly onChooseViewPlane?: (() => void) | undefined;
  readonly onHoverViewPlane?: ((hovered: boolean) => void) | undefined;
  readonly onChooseSelectedFace?: (() => void) | undefined;
  readonly onChoosePlane?: ((planeId: NodeId) => void) | undefined;
  readonly onOpenAddPlane?: (() => void) | undefined;
  readonly onCancel: () => void;
};

function SelectedFaceSection(props: {
  readonly isChangeMode: boolean;
  readonly selectedFace: SelectedFaceOption | undefined;
  readonly planes: readonly PlaneChoiceOption[] | undefined;
  readonly onChooseSelectedFace: (() => void) | undefined;
  readonly onChoosePlane: ((planeId: NodeId) => void) | undefined;
}): ReactElement {
  return (
    <>
      <div className="new-sketch-panel__sec">FACE OR PLANE</div>
      <div className="new-sketch-panel__row">
        <span
          className="btn-tip-slot"
          data-tooltip={
            props.selectedFace?.enabled
              ? `${props.isChangeMode ? 'Move sketch to' : 'Sketch on'} ${props.selectedFace.label}${props.isChangeMode ? '' : ' (S)'}`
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
      {props.planes && props.planes.length > 0 && props.onChoosePlane
        ? props.planes.map((pl) => (
            <div className="new-sketch-panel__row" key={pl.id}>
              <button
                type="button"
                className="new-sketch-panel__face-btn"
                data-testid={`new-sketch-plane-node-${pl.id}`}
                onClick={() => {
                  props.onChoosePlane?.(pl.id);
                }}
              >
                <span>{pl.name}</span>
              </button>
            </div>
          ))
        : null}
    </>
  );
}

function NewSketchFooter(props: {
  readonly isChangeMode: boolean;
  readonly onOpenAddPlane?: (() => void) | undefined;
}): ReactElement {
  return (
    <>
      {!props.isChangeMode ? (
        <div className="new-sketch-panel__row">
          {props.onOpenAddPlane ? (
            <button
              type="button"
              data-testid="new-sketch-add-plane"
              data-tooltip="Create an offset or angled construction plane"
              onClick={props.onOpenAddPlane}
            >
              Add plane…
            </button>
          ) : (
            <span className="btn-tip-slot" data-tooltip="Add plane: coming later">
              <button type="button" disabled data-testid="new-sketch-add-plane">
                Add plane
              </button>
            </span>
          )}
        </div>
      ) : null}
      <p className="new-sketch-panel__note">
        {props.isChangeMode
          ? 'Click a planar face on a solid or choose a plane to move this sketch.'
          : 'Pick a planar face on a solid, a construction plane, or create an offset / angled plane.'}
      </p>
    </>
  );
}

/** New sketch / Change sketch plane picker: base planes, picked planar face, and existing planes. */
export function NewSketchPanel(props: NewSketchPanelProps): ReactElement {
  const panelRef = useRef<HTMLDivElement>(null);
  useDialogAutoFocus(panelRef, { onEscape: props.onCancel });
  const heading = props.title ?? 'New sketch';
  const isChangeMode = props.title !== undefined;
  return (
    <div
      ref={panelRef}
      tabIndex={-1}
      role="dialog"
      aria-label={heading}
      className="new-sketch-panel"
      style={{ left: `${String(POPUP_LEFT)}px`, top: `${String(props.top)}px` }}
      data-testid="new-sketch-panel"
    >
      <h2>{heading}</h2>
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
      {!isChangeMode && props.onChooseViewPlane ? (
        <div className="new-sketch-panel__row">
          <button
            type="button"
            className="new-sketch-panel__view-btn"
            data-testid="new-sketch-view-plane"
            data-tooltip="Project sketch plane facing current camera at origin (0, 0, 0)"
            onClick={props.onChooseViewPlane}
            onMouseEnter={() => {
              props.onHoverViewPlane?.(true);
            }}
            onMouseLeave={() => {
              props.onHoverViewPlane?.(false);
            }}
            onFocus={() => {
              props.onHoverViewPlane?.(true);
            }}
            onBlur={() => {
              props.onHoverViewPlane?.(false);
            }}
          >
            View plane (origin)
          </button>
        </div>
      ) : null}
      <SelectedFaceSection
        isChangeMode={isChangeMode}
        selectedFace={props.selectedFace}
        planes={props.planes}
        onChooseSelectedFace={props.onChooseSelectedFace}
        onChoosePlane={props.onChoosePlane}
      />
      <NewSketchFooter isChangeMode={isChangeMode} onOpenAddPlane={props.onOpenAddPlane} />
    </div>
  );
}
