import { useRef, type ReactElement } from 'react';
import { mmToDisplay, type DisplayUnit, type ImageNode } from '@3da/core';
import {
  DialogActionButtons,
  DialogNumericRow,
  handleDialogContainerKeyDown,
  useDialogAutoFocus,
  type NumberPadKey,
} from '@3da/ui';
import {
  computeTwoPointScale,
  formatScaleRatioReadout,
  formatScaledImageSize,
  type ScaleImagePoint,
} from './imageScale';
import './project-images.css';

export const SCALE_IMAGE_DISTANCE_KEY = 'scale-image-distance';

export type ScaleImagePanelProps = {
  readonly image: ImageNode;
  readonly point1: ScaleImagePoint | null;
  readonly point2: ScaleImagePoint | null;
  readonly distanceMm: number;
  readonly displayUnit: DisplayUnit;
  readonly displayPrecision: number;
  readonly editingFieldKey: string | null;
  readonly editingBuffer: string;
  readonly showKeypadButton?: boolean | undefined;
  readonly padVisible?: boolean | undefined;
  readonly canApply: boolean;
  readonly onOpenField: (key: typeof SCALE_IMAGE_DISTANCE_KEY) => void;
  readonly onTogglePad?: (() => void) | undefined;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
};

function PickPointRow(props: {
  readonly label: string;
  readonly point: ScaleImagePoint | null;
  readonly emptyPrompt: string;
  readonly testId: string;
}): ReactElement {
  return (
    <div className="dlg-row">
      <span className="dlg-label">{props.label}</span>
      <span className="project-image-pick-readout" data-testid={props.testId}>
        <span
          className={`project-image-pick-dot${props.point ? '' : ' project-image-pick-dot--empty'}`}
        />
        <span>
          {props.point
            ? `Picked (${String(props.point.pixel.x)}, ${String(props.point.pixel.y)} px)`
            : props.emptyPrompt}
        </span>
      </span>
    </div>
  );
}

function ScaleHeaderAndPicks(props: {
  readonly imageName: string;
  readonly point1: ScaleImagePoint | null;
  readonly point2: ScaleImagePoint | null;
}): ReactElement {
  return (
    <>
      <div className="project-image-head">
        <span className="project-image-title">Scale image</span>
        <span className="project-image-subtitle" title={props.imageName}>
          {props.imageName}
        </span>
      </div>
      <PickPointRow
        label="Point 1"
        point={props.point1}
        emptyPrompt="Click point 1 on image"
        testId="scale-image-p1"
      />
      <PickPointRow
        label="Point 2"
        point={props.point2}
        emptyPrompt={props.point1 ? 'Click point 2 on image' : 'Waiting for Point 1'}
        testId="scale-image-p2"
      />
    </>
  );
}

/** Panel v2 card for scaling a project image from two picked points + real-world distance (`pi-03`). */
export function ScaleImagePanel(props: ScaleImagePanelProps): ReactElement {
  const dialogRef = useRef<HTMLElement>(null);
  useDialogAutoFocus(dialogRef, {
    trapFocus: Boolean(props.showKeypadButton) && !props.padVisible,
  });
  const comp = computeTwoPointScale(props.image, props.point1, props.point2, props.distanceMm);
  const applyDisabled = !props.canApply || comp === null;

  return (
    <section
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-label="Scale image"
      className="dlg-card extrude-panel project-image-card"
      data-testid="scale-image-panel"
      onKeyDown={(e) => {
        handleDialogContainerKeyDown(e, applyDisabled, props.onApply);
      }}
    >
      <ScaleHeaderAndPicks
        imageName={props.image.name}
        point1={props.point1}
        point2={props.point2}
      />
      <DialogNumericRow
        fieldKey={SCALE_IMAGE_DISTANCE_KEY}
        label="Distance"
        testId="scale-image-distance"
        inputTestId="scale-image-distance-input"
        value={mmToDisplay(props.distanceMm, props.displayUnit)}
        unit={props.displayUnit}
        precision={props.displayPrecision}
        isEditing={props.editingFieldKey === SCALE_IMAGE_DISTANCE_KEY}
        editingBuffer={props.editingBuffer}
        showKeypadButton={props.showKeypadButton}
        padVisible={props.padVisible}
        dialogRef={dialogRef}
        applyDisabled={applyDisabled}
        onApply={props.onApply}
        onTogglePad={props.onTogglePad}
        onOpenField={() => {
          props.onOpenField(SCALE_IMAGE_DISTANCE_KEY);
        }}
        onPadKey={props.onPadKey}
        onPadNext={props.onPadNext}
        onPadDone={props.onPadDone}
      />
      <div className="project-image-summary" data-testid="scale-image-readout">
        {comp ? (
          <>
            <div className="project-image-ratio">
              {formatScaleRatioReadout(comp, props.displayUnit)}
            </div>
            <div>{formatScaledImageSize(comp, props.displayUnit)}</div>
          </>
        ) : (
          <div>Pick two points on the image and enter the real distance.</div>
        )}
      </div>
      <DialogActionButtons
        applyLabel="Apply scale"
        cancelLabel="Cancel"
        applyDisabled={applyDisabled}
        applyTestId="scale-image-apply"
        cancelTestId="scale-image-cancel"
        onApply={props.onApply}
        onCancel={props.onCancel}
      />
    </section>
  );
}
