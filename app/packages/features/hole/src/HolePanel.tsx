import { useRef, type ReactElement, type RefObject } from 'react';
import { mmToDisplay, type DisplayUnit, type HoleType } from '@3da/core';
import {
  DialogActionButtons,
  DialogNumericRow,
  DialogSegmentedRow,
  handleDialogContainerKeyDown,
  useDialogAutoFocus,
  type NumberPadKey,
} from '@3da/ui';
import { formatHoleSummary } from './holePlaneMath';
import type { HoleDraft, HoleFieldKey } from './types';
import './hole-panel.css';

export type HolePanelProps = {
  readonly draft: HoleDraft;
  readonly displayUnit: DisplayUnit;
  readonly displayPrecision?: number | undefined;
  readonly editingFieldKey: string | null;
  readonly editingBuffer: string;
  readonly selectedPointIndex: number | null;
  readonly canApply: boolean;
  readonly disabledReason?: string | undefined;
  readonly contextLabel: string;
  readonly featureLabel: string;
  readonly showKeypadButton?: boolean | undefined;
  readonly padVisible?: boolean | undefined;
  readonly onTogglePad?: (() => void) | undefined;
  readonly onOpenField: (key: HoleFieldKey) => void;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
  readonly onTypeChange: (value: HoleType) => void;
  readonly onDepthModeChange: (value: 'through' | 'distance') => void;
  readonly onSelectPoint: (index: number | null) => void;
  readonly onRemovePoint: (index: number) => void;
  readonly onTogglePickReference?: (() => void) | undefined;
  readonly onClearReference?: (() => void) | undefined;
  readonly onApply: () => void;
  readonly onCancel: () => void;
};

const TYPE_OPTIONS = [
  { value: 'simple', label: 'Simple', testId: 'hole-type-simple' },
  { value: 'counterbore', label: 'Counterbore', testId: 'hole-type-counterbore' },
  { value: 'countersink', label: 'Countersink', testId: 'hole-type-countersink' },
] as const;

const DEPTH_OPTIONS = [
  { value: 'through', label: 'Through all', testId: 'hole-depth-through' },
  { value: 'distance', label: 'Distance', testId: 'hole-depth-distance' },
] as const;

type SharedFieldHandlers = {
  readonly displayUnit: DisplayUnit;
  readonly precision: number;
  readonly editingFieldKey: string | null;
  readonly editingBuffer: string;
  readonly showKeypadButton?: boolean | undefined;
  readonly padVisible?: boolean | undefined;
  readonly dialogRef: RefObject<HTMLElement | null>;
  readonly applyDisabled: boolean;
  readonly onApply: () => void;
  readonly onTogglePad?: (() => void) | undefined;
  readonly onOpenField: (key: HoleFieldKey) => void;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
};

function numericRow(
  shared: SharedFieldHandlers,
  cfg: {
    readonly fieldKey: HoleFieldKey;
    readonly label: string;
    readonly testId: string;
    readonly inputTestId: string;
    readonly value: number;
    readonly unit: string;
  },
): ReactElement {
  return (
    <DialogNumericRow
      fieldKey={cfg.fieldKey}
      label={cfg.label}
      testId={cfg.testId}
      inputTestId={cfg.inputTestId}
      value={cfg.value}
      unit={cfg.unit}
      precision={shared.precision}
      fallbackZero
      isEditing={shared.editingFieldKey === cfg.fieldKey}
      editingBuffer={shared.editingBuffer}
      showKeypadButton={shared.showKeypadButton}
      padVisible={shared.padVisible}
      dialogRef={shared.dialogRef}
      applyDisabled={shared.applyDisabled}
      onApply={shared.onApply}
      onTogglePad={shared.onTogglePad}
      onOpenField={(k) => {
        shared.onOpenField(k as HoleFieldKey);
      }}
      onPadKey={shared.onPadKey}
      onPadNext={shared.onPadNext}
      onPadDone={shared.onPadDone}
    />
  );
}

function HoleSubtypeRows({
  draft,
  shared,
}: {
  readonly draft: HoleDraft;
  readonly shared: SharedFieldHandlers;
}): ReactElement | null {
  if (draft.holeType === 'counterbore') {
    return (
      <>
        {numericRow(shared, {
          fieldKey: 'hole-cb-diameter',
          label: "C'bore Ø",
          testId: 'hole-cb-diameter',
          inputTestId: 'hole-cb-diameter-input',
          value: mmToDisplay(draft.counterboreDiameterMm, shared.displayUnit),
          unit: shared.displayUnit,
        })}
        {numericRow(shared, {
          fieldKey: 'hole-cb-depth',
          label: "C'bore depth",
          testId: 'hole-cb-depth',
          inputTestId: 'hole-cb-depth-input',
          value: mmToDisplay(draft.counterboreDepthMm, shared.displayUnit),
          unit: shared.displayUnit,
        })}
      </>
    );
  }
  if (draft.holeType === 'countersink') {
    return (
      <>
        {numericRow(shared, {
          fieldKey: 'hole-cs-diameter',
          label: "C'sink Ø",
          testId: 'hole-cs-diameter',
          inputTestId: 'hole-cs-diameter-input',
          value: mmToDisplay(draft.countersinkDiameterMm, shared.displayUnit),
          unit: shared.displayUnit,
        })}
        {numericRow(shared, {
          fieldKey: 'hole-cs-angle',
          label: "C'sink angle",
          testId: 'hole-cs-angle',
          inputTestId: 'hole-cs-angle-input',
          value: draft.countersinkAngleDeg,
          unit: '°',
        })}
      </>
    );
  }
  return null;
}

function HolePointsRow({
  draft,
  selectedPointIndex,
  onSelectPoint,
  onRemovePoint,
}: {
  readonly draft: HoleDraft;
  readonly selectedPointIndex: number | null;
  readonly onSelectPoint: (index: number | null) => void;
  readonly onRemovePoint: (index: number) => void;
}): ReactElement {
  return (
    <div className="dlg-row">
      <span className="dlg-row__label">Points</span>
      <div className="hole-points" data-testid="hole-points-list">
        {draft.pointsMm.map((_, index) => {
          const selected = selectedPointIndex === index;
          return (
            <span
              key={index}
              className={`hole-pk${selected ? ' hole-pk--sel' : ''}`}
              data-testid={`hole-point-chip-${String(index)}`}
            >
              <i className="hole-pk__dot" aria-hidden="true" />
              <button
                type="button"
                className="hole-pk__pick"
                aria-pressed={selected}
                onClick={() => {
                  onSelectPoint(selected ? null : index);
                }}
              >
                {`Point ${String(index + 1)}`}
              </button>
              <button
                type="button"
                className="hole-pk__rm"
                aria-label={`Remove Point ${String(index + 1)}`}
                data-testid={`hole-point-remove-${String(index)}`}
                onClick={() => {
                  onRemovePoint(index);
                }}
              >
                ✕
              </button>
            </span>
          );
        })}
        <span className="hole-pk hole-pk--add">+ click face</span>
      </div>
    </div>
  );
}

function HoleResultBox({
  draft,
  displayUnit,
  precision,
  disabledReason,
}: {
  readonly draft: HoleDraft;
  readonly displayUnit: DisplayUnit;
  readonly precision: number;
  readonly disabledReason?: string | undefined;
}): ReactElement {
  const count = draft.pointsMm.length;
  const spec = formatHoleSummary(draft, displayUnit, precision);
  const faceText = draft.faceLabel || 'planar face';
  const isWarn = disabledReason !== undefined && count > 0;
  return (
    <div className={`hole-res${isWarn ? ' hole-res--warn' : ''}`} data-testid="hole-result">
      {count === 0 ? (
        <>Click a planar face to place holes · {spec}</>
      ) : (
        <>
          Holes <b>{String(count)}</b> on <b>{faceText}</b> · {spec}
          <br />
          {isWarn
            ? disabledReason
            : 'Click more points on the same face; click a point chip to edit X / Y.'}
        </>
      )}
    </div>
  );
}

function HoleReferenceRows({
  draft,
  shared,
  onTogglePickReference,
  onClearReference,
}: {
  readonly draft: HoleDraft;
  readonly shared: SharedFieldHandlers;
  readonly onTogglePickReference?: (() => void) | undefined;
  readonly onClearReference?: (() => void) | undefined;
}): ReactElement {
  const picking = Boolean(draft.referencePicking);
  const ref = draft.reference ?? null;
  const offsetMm = draft.referenceOffsetMm ?? 10;
  const offsetYMm = draft.referenceOffsetYMm ?? 0;
  return (
    <>
      <div className="dlg-row">
        <span className="dlg-row__label">Reference</span>
        <div className="hole-ref-ctl">
          {ref ? (
            <span className="hole-pk hole-pk--sel hole-ref-chip" data-testid="hole-ref-chip">
              <i className="hole-pk__dot" aria-hidden="true" />
              <span className="hole-ref-chip__label">{ref.label}</span>
              {onClearReference ? (
                <button
                  type="button"
                  className="hole-pk__rm"
                  aria-label="Clear reference"
                  data-testid="hole-ref-clear"
                  onPointerDown={(e) => {
                    e.preventDefault();
                  }}
                  onClick={onClearReference}
                >
                  ✕
                </button>
              ) : null}
            </span>
          ) : null}
          {onTogglePickReference ? (
            <button
              type="button"
              className={`hole-ref-btn${picking ? ' hole-ref-btn--on' : ''}`}
              aria-pressed={picking}
              data-testid="hole-pick-ref"
              onPointerDown={(e) => {
                e.preventDefault();
              }}
              onClick={onTogglePickReference}
            >
              {picking ? 'Pick edge / node / item…' : ref ? 'Re-pick' : 'Pick reference'}
            </button>
          ) : null}
        </div>
      </div>
      {ref
        ? numericRow(shared, {
            fieldKey: 'hole-ref-offset',
            label: ref.kind === 'edge' ? 'Offset' : 'Offset X',
            testId: 'hole-ref-offset',
            inputTestId: 'hole-ref-offset-input',
            value: mmToDisplay(offsetMm, shared.displayUnit),
            unit: shared.displayUnit,
          })
        : null}
      {ref && ref.kind !== 'edge'
        ? numericRow(shared, {
            fieldKey: 'hole-ref-offset-y',
            label: 'Offset Y',
            testId: 'hole-ref-offset-y',
            inputTestId: 'hole-ref-offset-y-input',
            value: mmToDisplay(offsetYMm, shared.displayUnit),
            unit: shared.displayUnit,
          })
        : null}
    </>
  );
}

function HolePointCoordRows({
  selectedPoint,
  shared,
}: {
  readonly selectedPoint: { readonly x: number; readonly y: number } | undefined;
  readonly shared: SharedFieldHandlers;
}): ReactElement | null {
  if (!selectedPoint) return null;
  return (
    <>
      {numericRow(shared, {
        fieldKey: 'hole-pt-x',
        label: 'Point X',
        testId: 'hole-pt-x',
        inputTestId: 'hole-pt-x-input',
        value: mmToDisplay(selectedPoint.x, shared.displayUnit),
        unit: shared.displayUnit,
      })}
      {numericRow(shared, {
        fieldKey: 'hole-pt-y',
        label: 'Point Y',
        testId: 'hole-pt-y',
        inputTestId: 'hole-pt-y-input',
        value: mmToDisplay(selectedPoint.y, shared.displayUnit),
        unit: shared.displayUnit,
      })}
    </>
  );
}

function HolePrimaryRows({
  draft,
  shared,
  onTypeChange,
  onDepthModeChange,
}: {
  readonly draft: HoleDraft;
  readonly shared: SharedFieldHandlers;
  readonly onTypeChange: (value: HoleType) => void;
  readonly onDepthModeChange: (value: 'through' | 'distance') => void;
}): ReactElement {
  return (
    <>
      <DialogSegmentedRow
        label="Type"
        testId="hole-type"
        options={TYPE_OPTIONS}
        selectedValue={draft.holeType}
        onSelect={(val) => {
          onTypeChange(val as HoleType);
        }}
      />
      {numericRow(shared, {
        fieldKey: 'hole-diameter',
        label: 'Diameter',
        testId: 'hole-diameter',
        inputTestId: 'hole-diameter-input',
        value: mmToDisplay(draft.diameterMm, shared.displayUnit),
        unit: shared.displayUnit,
      })}
      <HoleSubtypeRows draft={draft} shared={shared} />
      <DialogSegmentedRow
        label="Depth"
        testId="hole-depth-mode"
        options={DEPTH_OPTIONS}
        selectedValue={draft.depthMode}
        onSelect={(val) => {
          onDepthModeChange(val as 'through' | 'distance');
        }}
      />
      {draft.depthMode === 'distance'
        ? numericRow(shared, {
            fieldKey: 'hole-depth',
            label: 'Distance',
            testId: 'hole-depth',
            inputTestId: 'hole-depth-input',
            value: mmToDisplay(draft.distanceDepthMm, shared.displayUnit),
            unit: shared.displayUnit,
          })
        : null}
    </>
  );
}

/** Main UI v2 floating Hole card matching solid-09-hole-panel.html. */
export function HolePanel(props: HolePanelProps): ReactElement {
  const dialogRef = useRef<HTMLElement>(null);
  const isDesktopInput = Boolean(props.showKeypadButton);
  useDialogAutoFocus(dialogRef, { trapFocus: isDesktopInput && !props.padVisible });
  const precision = props.displayPrecision ?? 0.01;
  const applyDisabled = !props.canApply;
  const shared: SharedFieldHandlers = {
    displayUnit: props.displayUnit,
    precision,
    editingFieldKey: props.editingFieldKey,
    editingBuffer: props.editingBuffer,
    showKeypadButton: props.showKeypadButton,
    padVisible: props.padVisible,
    dialogRef,
    applyDisabled,
    onApply: props.onApply,
    onTogglePad: props.onTogglePad,
    onOpenField: props.onOpenField,
    onPadKey: props.onPadKey,
    onPadNext: props.onPadNext,
    onPadDone: props.onPadDone,
  };
  const selectedPoint =
    props.selectedPointIndex !== null ? props.draft.pointsMm[props.selectedPointIndex] : undefined;

  return (
    <section
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-label={`${props.featureLabel} options`}
      className="dlg-card hole-panel"
      data-testid="hole-panel"
      onKeyDown={(e) => {
        handleDialogContainerKeyDown(e, applyDisabled, props.onApply);
      }}
    >
      <div className="hole-ctx">
        <span>{props.contextLabel}</span>
        <span>{props.featureLabel}</span>
      </div>
      <HolePrimaryRows
        draft={props.draft}
        shared={shared}
        onTypeChange={props.onTypeChange}
        onDepthModeChange={props.onDepthModeChange}
      />
      <HolePointsRow
        draft={props.draft}
        selectedPointIndex={props.selectedPointIndex}
        onSelectPoint={props.onSelectPoint}
        onRemovePoint={props.onRemovePoint}
      />
      <HoleReferenceRows
        draft={props.draft}
        shared={shared}
        onTogglePickReference={props.onTogglePickReference}
        onClearReference={props.onClearReference}
      />
      <HolePointCoordRows selectedPoint={selectedPoint} shared={shared} />
      <HoleResultBox
        draft={props.draft}
        displayUnit={props.displayUnit}
        precision={precision}
        disabledReason={props.disabledReason}
      />
      <DialogActionButtons
        cancelTestId="hole-cancel"
        applyTestId="hole-apply"
        applyDisabled={applyDisabled}
        disabledReason={props.disabledReason ?? 'Click a planar face to place a hole'}
        readyGlow={props.canApply}
        onCancel={props.onCancel}
        onApply={props.onApply}
      />
    </section>
  );
}
