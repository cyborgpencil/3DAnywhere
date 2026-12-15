import type { ReactElement } from 'react';
import './viewcube.css';

export type ProjectedFaceSegment = {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
};

export type ReferenceChipState = {
  readonly status: 'linked' | 'fixed-copy';
  readonly text: string;
  readonly posPx: { readonly x: number; readonly y: number };
};

export type UpdatedChipState = {
  readonly text: string;
  readonly posPx: { readonly x: number; readonly y: number };
};

export type SketchFaceChromeProps = {
  readonly sourceLabel: string | null;
  readonly outlineSegments: readonly ProjectedFaceSegment[];
  readonly errorMessage: string | null;
  readonly referenceChip?: ReferenceChipState | null | undefined;
  readonly updatedChip?: UpdatedChipState | null | undefined;
  readonly autoMode?: boolean | undefined;
  readonly autoPlaneLabel?: string | null | undefined;
  readonly onPickPlane?: (() => void) | undefined;
  readonly onCreate3DSketch?: (() => void) | undefined;
  readonly onLookAtPlane: () => void;
  readonly onChangePlane?: (() => void) | undefined;
  readonly onFinishSketch?: (() => void) | undefined;
};

function renderAutoPlaneBar(props: SketchFaceChromeProps): ReactElement {
  return (
    <div className="sketch-plane-strip sketch-anywhere-strip" data-testid="sketch-anywhere-strip">
      <span className="sketch-plane-strip__label">
        Sketch plane · <strong>{props.autoPlaneLabel ?? 'Auto (tap any face or plane)'}</strong>
      </span>
      <span className="btn-tip-slot" data-tooltip="Pick or change sketch plane">
        <button
          type="button"
          className="sketch-plane-strip__btn"
          disabled={!props.onPickPlane}
          data-testid="sketch-anywhere-pick-plane"
          onClick={props.onPickPlane}
        >
          Pick plane…
        </button>
      </span>
      {props.onCreate3DSketch ? (
        <span
          className="btn-tip-slot"
          data-tooltip="Draw lines, arcs, and splines freely in 3D space"
        >
          <button
            type="button"
            className="sketch-plane-strip__btn"
            data-testid="sketch-anywhere-3d"
            onClick={props.onCreate3DSketch}
          >
            3D Sketch
          </button>
        </span>
      ) : null}
    </div>
  );
}

function renderSketchPlaneBar(props: SketchFaceChromeProps): ReactElement {
  if (props.errorMessage !== null) {
    return (
      <div className="sketch-plane-error" role="status" data-testid="sketch-plane-error">
        <span className="sketch-plane-error__msg">{props.errorMessage}</span>
        <span className="btn-tip-slot" data-tooltip="Change sketch plane">
          <button
            type="button"
            className="sketch-plane-strip__btn"
            disabled={!props.onChangePlane}
            data-testid="sketch-plane-change"
            onClick={props.onChangePlane}
          >
            Change…
          </button>
        </span>
      </div>
    );
  }
  return (
    <div className="sketch-plane-strip" data-testid="sketch-plane-strip">
      <span className="sketch-plane-strip__label">
        Sketch plane · <strong>{props.sourceLabel}</strong>
      </span>
      <button
        type="button"
        className="sketch-plane-strip__btn"
        data-testid="sketch-plane-look-at"
        onClick={props.onLookAtPlane}
      >
        Look at plane
      </button>
      <span className="btn-tip-slot" data-tooltip="Change sketch plane">
        <button
          type="button"
          className="sketch-plane-strip__btn"
          disabled={!props.onChangePlane}
          data-testid="sketch-plane-change"
          onClick={props.onChangePlane}
        >
          Change…
        </button>
      </span>
      {props.onFinishSketch ? (
        <span className="btn-tip-slot" data-tooltip="Finish sketch & send to 2D folder">
          <button
            type="button"
            className="sketch-plane-strip__btn"
            data-testid="sketch-finish-btn"
            onClick={props.onFinishSketch}
          >
            Finish
          </button>
        </span>
      ) : null}
    </div>
  );
}

/** Renders the dashed reference outline, reference chip, and Sketch plane strip for face-based sketches. */
export function SketchFaceChrome(props: SketchFaceChromeProps): ReactElement | null {
  if (props.autoMode) {
    return renderAutoPlaneBar(props);
  }
  if (props.sourceLabel === null && props.errorMessage === null && !props.referenceChip) {
    return null;
  }

  return (
    <>
      {props.outlineSegments.length > 0 && props.errorMessage === null ? (
        <svg className="sketch-face-outline" aria-hidden="true" data-testid="sketch-face-outline">
          {props.outlineSegments.map((seg, index) => (
            <line
              key={index}
              x1={seg.x1}
              y1={seg.y1}
              x2={seg.x2}
              y2={seg.y2}
              stroke="#e9ecef"
              strokeOpacity={0.85}
              strokeWidth={1.5}
              strokeDasharray="6 4"
            />
          ))}
        </svg>
      ) : null}

      {props.referenceChip ? (
        <div
          className={`sketch-ref-chip${props.referenceChip.status === 'fixed-copy' ? ' sketch-ref-chip--warn' : ''}`}
          data-testid="sketch-reference-chip"
          data-status={props.referenceChip.status}
          style={{
            left: `${String(Math.round(props.referenceChip.posPx.x))}px`,
            top: `${String(Math.round(props.referenceChip.posPx.y))}px`,
          }}
        >
          {props.referenceChip.text}
        </div>
      ) : null}

      {props.updatedChip ? (
        <div
          className="sketch-ref-chip sketch-ref-chip--updated"
          data-testid="sketch-reference-updated-chip"
          style={{
            left: `${String(Math.round(props.updatedChip.posPx.x))}px`,
            top: `${String(Math.round(props.updatedChip.posPx.y))}px`,
          }}
        >
          {props.updatedChip.text}
        </div>
      ) : null}

      {renderSketchPlaneBar(props)}
    </>
  );
}
