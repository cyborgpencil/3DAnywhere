import { useRef, type ReactElement, type RefObject } from 'react';
import {
  mmToDisplay,
  type DisplayUnit,
  type ImageNode,
  type PlaneSource,
  type ProjectDocument,
} from '@3da/core';
import {
  DialogActionButtons,
  DialogNumericRow,
  DialogSegmentedRow,
  handleDialogContainerKeyDown,
  useDialogAutoFocus,
  type NumberPadKey,
} from '@3da/ui';
import {
  formatImagePlacementSummary,
  type BasePlaneKey,
  type FacePlaneInfo,
  type OffsetPlaneOption,
} from './imagePlacement';
import './project-images.css';

export const PLACE_IMAGE_OFFSET_KEY = 'place-image-offset';

export type PlaceImagePanelProps = {
  readonly doc: ProjectDocument;
  readonly image: ImageNode;
  readonly thumbnailUrl?: string | undefined;
  readonly offsetPlanes: readonly OffsetPlaneOption[];
  readonly selectedFaceLabel: string | null;
  readonly pickingFace: boolean;
  readonly displayUnit: DisplayUnit;
  readonly displayPrecision: number;
  readonly editingFieldKey: string | null;
  readonly editingBuffer: string;
  readonly showKeypadButton?: boolean | undefined;
  readonly padVisible?: boolean | undefined;
  readonly focusOpacity?: boolean | undefined;
  readonly canApply: boolean;
  readonly formatFaceLabel?:
    ((role: string, featureName: string, plane?: FacePlaneInfo) => string) | undefined;
  readonly onSelectPlaneSource: (source: PlaneSource) => void;
  readonly onStartPickFace: () => void;
  readonly onChangeOpacity: (opacity: number) => void;
  readonly onChangeLocked: (locked: boolean) => void;
  readonly onOpenField: (key: typeof PLACE_IMAGE_OFFSET_KEY) => void;
  readonly onTogglePad?: (() => void) | undefined;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
};

const BASE_PLANES: readonly BasePlaneKey[] = ['XY', 'XZ', 'YZ'];

const LOCK_OPTIONS = [
  { value: 'off', label: 'Off', testId: 'place-image-lock-off' },
  { value: 'on', label: 'On', testId: 'place-image-lock-on' },
] as const;

function isSamePlaneSource(a: PlaneSource, b: PlaneSource): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === 'base' && b.kind === 'base') return a.plane === b.plane;
  if (a.kind === 'offset' && b.kind === 'offset') return a.referencePlaneId === b.referencePlaneId;
  if (a.kind === 'face' && b.kind === 'face') {
    return a.featureId === b.featureId && a.role === b.role;
  }
  return false;
}

function PlaceOnRow(props: {
  readonly source: PlaneSource;
  readonly offsetPlanes: readonly OffsetPlaneOption[];
  readonly selectedFaceLabel: string | null;
  readonly pickingFace: boolean;
  readonly onSelectPlaneSource: (source: PlaneSource) => void;
  readonly onStartPickFace: () => void;
}): ReactElement {
  return (
    <div className="dlg-row">
      <span className="dlg-label">Place on</span>
      <div className="project-image-plane-list">
        {BASE_PLANES.map((plane) => {
          const src: PlaneSource = { kind: 'base', plane };
          const active = isSamePlaneSource(props.source, src);
          return (
            <button
              key={plane}
              type="button"
              className={`project-image-plane-btn${active ? ' project-image-plane-btn--active' : ''}`}
              aria-pressed={active}
              data-testid={`place-image-plane-${plane.toLowerCase()}`}
              onClick={() => {
                props.onSelectPlaneSource(src);
              }}
            >
              {plane}
            </button>
          );
        })}
        {props.offsetPlanes.map((opt) => {
          const src: PlaneSource = { kind: 'offset', referencePlaneId: opt.id, offsetMm: 0 };
          const active = isSamePlaneSource(props.source, src);
          return (
            <button
              key={opt.id}
              type="button"
              className={`project-image-plane-btn${active ? ' project-image-plane-btn--active' : ''}`}
              aria-pressed={active}
              data-testid={`place-image-plane-${opt.id}`}
              onClick={() => {
                props.onSelectPlaneSource(src);
              }}
            >
              {opt.name}
            </button>
          );
        })}
        <button
          type="button"
          className={`project-image-plane-btn${props.source.kind === 'face' || props.pickingFace ? ' project-image-plane-btn--active' : ''}`}
          aria-pressed={props.source.kind === 'face' || props.pickingFace}
          data-testid="place-image-selected-face"
          data-tooltip="Use selected planar face or click a face in 3D"
          onClick={props.onStartPickFace}
        >
          {props.selectedFaceLabel ?? (props.pickingFace ? 'Pick face…' : 'Selected face')}
        </button>
      </div>
    </div>
  );
}

function OpacitySliderRow(props: {
  readonly opacity: number;
  readonly inputRef: RefObject<HTMLInputElement | null>;
  readonly onChangeOpacity: (opacity: number) => void;
}): ReactElement {
  const opacityPct = Math.round(props.opacity * 100);
  return (
    <div className="dlg-row">
      <label className="dlg-label" htmlFor="place-image-opacity-range">
        Opacity
      </label>
      <div className="project-image-slider-wrap">
        <input
          ref={props.inputRef}
          id="place-image-opacity-range"
          type="range"
          min={5}
          max={100}
          step={1}
          value={opacityPct}
          aria-label="Opacity"
          className="project-image-slider"
          data-testid="place-image-opacity"
          onChange={(e) => {
            const pct = Number(e.target.value);
            if (Number.isFinite(pct)) {
              props.onChangeOpacity(Math.max(0.05, Math.min(1, pct / 100)));
            }
          }}
        />
        <span className="project-image-pct" data-testid="place-image-opacity-pct">
          {String(opacityPct)}%
        </span>
      </div>
    </div>
  );
}

function PlaceImageMetaRows(props: {
  readonly image: ImageNode;
  readonly thumbnailUrl?: string | undefined;
}): ReactElement {
  return (
    <>
      <div className="project-image-head">
        <span className="project-image-title">Place image</span>
        <span className="project-image-subtitle" title={props.image.fileName}>
          {props.image.fileName} · {String(props.image.pixelWidth)} ×{' '}
          {String(props.image.pixelHeight)}
        </span>
      </div>
      <div className="dlg-row">
        <span className="dlg-label">Image</span>
        <span className="project-image-file-chip">
          {props.thumbnailUrl ? (
            <img className="project-image-mini-thumb" src={props.thumbnailUrl} alt="" />
          ) : null}
          <span>{props.image.name}</span>
        </span>
      </div>
    </>
  );
}

/** Panel v2 card for placing a project image on a plane/face with offset, opacity, and lock (`pi-02`). */
export function PlaceImagePanel(props: PlaceImagePanelProps): ReactElement {
  const dialogRef = useRef<HTMLElement>(null);
  const opacityInputRef = useRef<HTMLInputElement>(null);
  useDialogAutoFocus(dialogRef, {
    trapFocus: Boolean(props.showKeypadButton) && !props.padVisible,
    initialFocusRef: props.focusOpacity ? opacityInputRef : dialogRef,
  });
  const applyDisabled = !props.canApply;

  return (
    <section
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-label="Place image"
      className="dlg-card extrude-panel project-image-card"
      data-testid="place-image-panel"
      onKeyDown={(e) => {
        handleDialogContainerKeyDown(e, applyDisabled, props.onApply);
      }}
    >
      <PlaceImageMetaRows image={props.image} thumbnailUrl={props.thumbnailUrl} />
      <PlaceOnRow
        source={props.image.placement.planeSource}
        offsetPlanes={props.offsetPlanes}
        selectedFaceLabel={props.selectedFaceLabel}
        pickingFace={props.pickingFace}
        onSelectPlaneSource={props.onSelectPlaneSource}
        onStartPickFace={props.onStartPickFace}
      />
      {props.image.placement.fixedPlacement ? (
        <div className="project-image-fixed-chip" data-testid="place-image-fixed-chip">
          Fixed placement · referenced face is unavailable
        </div>
      ) : null}
      <DialogNumericRow
        fieldKey={PLACE_IMAGE_OFFSET_KEY}
        label="Offset"
        testId="place-image-offset"
        inputTestId="place-image-offset-input"
        value={mmToDisplay(props.image.placement.offsetMm, props.displayUnit)}
        unit={props.displayUnit}
        precision={props.displayPrecision}
        isEditing={props.editingFieldKey === PLACE_IMAGE_OFFSET_KEY}
        editingBuffer={props.editingBuffer}
        showKeypadButton={props.showKeypadButton}
        padVisible={props.padVisible}
        dialogRef={dialogRef}
        applyDisabled={applyDisabled}
        onApply={props.onApply}
        onTogglePad={props.onTogglePad}
        onOpenField={() => {
          props.onOpenField(PLACE_IMAGE_OFFSET_KEY);
        }}
        onPadKey={props.onPadKey}
        onPadNext={props.onPadNext}
        onPadDone={props.onPadDone}
      />
      <OpacitySliderRow
        opacity={props.image.opacity}
        inputRef={opacityInputRef}
        onChangeOpacity={props.onChangeOpacity}
      />
      <PlaceFooterSection
        doc={props.doc}
        image={props.image}
        displayUnit={props.displayUnit}
        applyDisabled={applyDisabled}
        formatFaceLabel={props.formatFaceLabel}
        onChangeLocked={props.onChangeLocked}
        onApply={props.onApply}
        onCancel={props.onCancel}
      />
    </section>
  );
}

function PlaceFooterSection(props: {
  readonly doc: ProjectDocument;
  readonly image: ImageNode;
  readonly displayUnit: DisplayUnit;
  readonly applyDisabled: boolean;
  readonly formatFaceLabel?:
    ((role: string, featureName: string, plane?: FacePlaneInfo) => string) | undefined;
  readonly onChangeLocked: (locked: boolean) => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
}): ReactElement {
  return (
    <>
      <DialogSegmentedRow
        label="Lock after placing"
        testId="place-image-lock"
        options={LOCK_OPTIONS}
        selectedValue={props.image.locked ? 'on' : 'off'}
        onSelect={(val) => {
          props.onChangeLocked(val === 'on');
        }}
      />
      <div className="project-image-summary" data-testid="place-image-summary">
        {formatImagePlacementSummary(
          props.doc,
          props.image,
          props.displayUnit,
          props.formatFaceLabel,
        )}
      </div>
      <DialogActionButtons
        applyLabel="OK"
        cancelLabel="Cancel"
        applyDisabled={props.applyDisabled}
        applyTestId="place-image-apply"
        cancelTestId="place-image-cancel"
        onApply={props.onApply}
        onCancel={props.onCancel}
      />
    </>
  );
}
