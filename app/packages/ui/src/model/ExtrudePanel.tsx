import { useRef, type ReactElement, type RefObject } from 'react';
import { mmToDisplay, type DisplayUnit, type ExtrudeDirection } from '@3da/core';
import type { NumberPadKey } from '../numberpad';
import {
  DialogActionButtons,
  DialogNumericRow,
  DialogSegmentedRow,
} from '../popups/DialogControls';
import { handleDialogContainerKeyDown, useDialogAutoFocus } from '../popups/dialogHooks';
import {
  ExtrudeSelectionSection,
  type ExtrudeFilterOptionAvailability,
  type ExtrudePickedChip,
  type ExtrudeSelectionFilterKind,
  type ExtrudeSketchOption,
} from './ExtrudeSelectionSection';
import '../popups/popups.css';
import './model-chrome.css';

export type ExtrudePanelProps = {
  readonly sketchId?: string | undefined;
  readonly sketchOptions?: readonly ExtrudeSketchOption[] | undefined;
  readonly onSelectSketch?: ((sketchId: string) => void) | undefined;
  readonly pickFilter?: ExtrudeSelectionFilterKind | undefined;
  readonly filterAvailability?:
    | Readonly<Partial<Record<ExtrudeSelectionFilterKind, ExtrudeFilterOptionAvailability>>>
    | undefined;
  readonly onPickFilter?: ((filter: ExtrudeSelectionFilterKind) => void) | undefined;
  readonly pickedSummary?: string | undefined;
  readonly pickedChips?: readonly ExtrudePickedChip[] | undefined;
  readonly onRemovePickedChip?: ((id: string) => void) | undefined;
  readonly distanceMm: number;
  readonly direction: ExtrudeDirection;
  readonly operation: 'add' | 'cut' | 'new' | 'intersect';
  readonly hasExistingBody: boolean;
  /** Open sketch (DESIGN.md §8): 0 mm thickness makes a surface; a thickness makes a solid. */
  readonly openSketch?: boolean | undefined;
  readonly thicknessMm?: number | undefined;
  readonly displayUnit: DisplayUnit;
  readonly displayPrecision?: number | undefined;
  readonly editingFieldKey: string | null;
  readonly editingBuffer: string;
  readonly canApply: boolean;
  /** 3D engine state: OK waits for `ready`; the panel says so while it starts or after a failure. */
  readonly engineStatus?: 'idle' | 'loading' | 'ready' | 'error' | undefined;
  readonly engineError?: string | null | undefined;
  readonly onRetryEngine?: (() => void) | undefined;
  readonly editingName?: string | undefined;
  /** After the first apply the panel stays open on the feature: ✗ Close / ✓ Update (DESIGN.md §8). */
  readonly headerSubtitle?: string | undefined;
  readonly regionMode?: 'all' | 'pick' | undefined;
  readonly onRegionMode?: ((mode: 'all' | 'pick') => void) | undefined;
  /** Profile picked from a ghosted sketch (mt-06): `Sketch 3 · 1 of 2` or `pick a profile`. */
  readonly profileLabel?: string | undefined;
  readonly showKeypadButton?: boolean | undefined;
  readonly padVisible?: boolean | undefined;
  readonly onTogglePad?: (() => void) | undefined;
  readonly onOpenField: (key: 'extrude-distance' | 'extrude-thickness') => void;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
  readonly onDirection: (value: ExtrudeDirection) => void;
  readonly onOperation: (value: 'add' | 'cut' | 'new' | 'intersect') => void;
  readonly targetBodyOptions?:
    readonly { readonly id: string; readonly label: string }[] | undefined;
  readonly selectedTargetBodyId?: string | undefined;
  readonly onSelectTargetBody?: ((bodyId: string) => void) | undefined;
  readonly onApply: () => void;
  readonly onCancel: () => void;
};

const DIRECTION_OPTIONS = [
  { value: 'one-side', label: 'One side', testId: 'extrude-direction-one-side' },
  { value: 'both', label: 'Both', testId: 'extrude-direction-both' },
] as const;

const CLOSED_RESULT_OPTIONS = [
  { value: 'new', label: 'New', testId: 'extrude-op-new' },
  { value: 'add', label: 'Join', testId: 'extrude-op-add' },
  { value: 'cut', label: 'Cut', testId: 'extrude-op-cut' },
  { value: 'intersect', label: 'Intersect', testId: 'extrude-op-intersect' },
] as const;

const OPEN_RESULT_OPTIONS = [
  { value: 'surface', label: 'Surface' },
  { value: 'solid', label: 'Solid' },
] as const;

const REGION_MODE_OPTIONS = [
  { value: 'all', label: 'All closed', testId: 'extrude-regions-all' },
  { value: 'pick', label: 'Pick', testId: 'extrude-regions-pick' },
] as const;

function DirectionRow({
  direction,
  onDirection,
}: {
  readonly direction: ExtrudeDirection;
  readonly onDirection: (value: ExtrudeDirection) => void;
}): ReactElement {
  const lastOneSideRef = useRef<'positive' | 'negative'>(
    direction === 'negative' ? 'negative' : 'positive',
  );
  if (direction === 'positive' || direction === 'negative') {
    lastOneSideRef.current = direction;
  }

  return (
    <DialogSegmentedRow
      label="Direction"
      testId="extrude-direction"
      options={DIRECTION_OPTIONS}
      selectedValue={direction === 'symmetric' ? 'both' : 'one-side'}
      onSelect={(val) => {
        onDirection(val === 'both' ? 'symmetric' : lastOneSideRef.current);
      }}
      trailing={
        <button
          type="button"
          className={`dlg-flip${direction === 'negative' ? ' dlg-flip--flipped' : ''}`}
          aria-label="Flip direction"
          aria-pressed={direction === 'negative'}
          data-tooltip="Flip direction"
          data-testid="extrude-direction-flip"
          onClick={() => {
            onDirection(
              direction === 'positive'
                ? 'negative'
                : direction === 'negative'
                  ? 'positive'
                  : 'negative',
            );
          }}
        >
          ⇅
        </button>
      }
    />
  );
}

type ExtrudeResultSectionProps = {
  readonly openSketch: boolean;
  readonly thicknessMm: number;
  readonly hasExistingBody: boolean;
  readonly operation: 'add' | 'cut' | 'new' | 'intersect';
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
  readonly onOpenField: (key: 'extrude-distance' | 'extrude-thickness') => void;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
  readonly onOperation: (value: 'add' | 'cut' | 'new' | 'intersect') => void;
  readonly targetBodyOptions?:
    readonly { readonly id: string; readonly label: string }[] | undefined;
  readonly selectedTargetBodyId?: string | undefined;
  readonly onSelectTargetBody?: ((bodyId: string) => void) | undefined;
};

function ExtrudeTargetBodyRow(props: {
  readonly operation: 'add' | 'cut' | 'new' | 'intersect';
  readonly openSketch: boolean;
  readonly thicknessMm: number;
  readonly targetBodyOptions?:
    readonly { readonly id: string; readonly label: string }[] | undefined;
  readonly selectedTargetBodyId?: string | undefined;
  readonly onSelectTargetBody?: ((bodyId: string) => void) | undefined;
}): ReactElement | null {
  const needsTarget =
    props.operation === 'add' || props.operation === 'cut' || props.operation === 'intersect';
  if (!needsTarget || (props.openSketch && props.thicknessMm <= 0)) return null;
  if (!props.targetBodyOptions || props.targetBodyOptions.length < 2 || !props.onSelectTargetBody) {
    return null;
  }
  const value = props.selectedTargetBodyId ?? props.targetBodyOptions[0]?.id ?? '';
  const onSelect = props.onSelectTargetBody;
  return (
    <div className="dlg-row">
      <label className="dlg-row__label" htmlFor="extrude-target-body">
        Target
      </label>
      <select
        id="extrude-target-body"
        className="dlg-select"
        data-testid="extrude-target-body"
        value={value}
        onChange={(e) => {
          onSelect(e.target.value);
        }}
      >
        {props.targetBodyOptions.map((opt) => (
          <option key={opt.id} value={opt.id}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
}

function OpenSketchResultRows(props: ExtrudeResultSectionProps): ReactElement {
  return (
    <>
      <DialogNumericRow
        fieldKey="extrude-thickness"
        label="Thickness"
        testId="extrude-thickness"
        inputTestId="extrude-thickness-input"
        value={mmToDisplay(props.thicknessMm, props.displayUnit)}
        unit={props.displayUnit}
        precision={props.precision}
        fallbackZero
        isEditing={props.editingFieldKey === 'extrude-thickness'}
        editingBuffer={props.editingBuffer}
        showKeypadButton={props.showKeypadButton}
        padVisible={props.padVisible}
        dialogRef={props.dialogRef}
        applyDisabled={props.applyDisabled}
        onApply={props.onApply}
        onTogglePad={props.onTogglePad}
        onOpenField={(key) => {
          if (key === 'extrude-distance' || key === 'extrude-thickness') {
            props.onOpenField(key);
          }
        }}
        onPadKey={props.onPadKey}
        onPadNext={props.onPadNext}
        onPadDone={props.onPadDone}
      />
      <DialogSegmentedRow
        label="Result"
        testId="extrude-result"
        dataResult={props.thicknessMm > 0 ? 'solid' : 'surface'}
        readOnly
        options={OPEN_RESULT_OPTIONS}
        selectedValue={props.thicknessMm > 0 ? 'solid' : 'surface'}
      />
      {props.hasExistingBody && props.thicknessMm > 0 ? (
        <DialogSegmentedRow
          label="Body"
          testId="extrude-operation"
          options={CLOSED_RESULT_OPTIONS}
          selectedValue={props.operation}
          onSelect={(val) => {
            props.onOperation(val as 'add' | 'cut' | 'new' | 'intersect');
          }}
        />
      ) : null}
    </>
  );
}

function ExtrudeResultSection(props: ExtrudeResultSectionProps): ReactElement | null {
  if (!props.openSketch) {
    if (!props.hasExistingBody) return null;
    return (
      <>
        <DialogSegmentedRow
          label="Result"
          testId="extrude-result"
          dataResult={props.operation}
          options={CLOSED_RESULT_OPTIONS}
          selectedValue={props.operation}
          onSelect={(val) => {
            props.onOperation(val as 'add' | 'cut' | 'new' | 'intersect');
          }}
        />
        <ExtrudeTargetBodyRow
          operation={props.operation}
          openSketch={false}
          thicknessMm={props.thicknessMm}
          targetBodyOptions={props.targetBodyOptions}
          selectedTargetBodyId={props.selectedTargetBodyId}
          onSelectTargetBody={props.onSelectTargetBody}
        />
      </>
    );
  }
  return (
    <>
      <OpenSketchResultRows {...props} />
      <ExtrudeTargetBodyRow
        operation={props.operation}
        openSketch={props.openSketch}
        thicknessMm={props.thicknessMm}
        targetBodyOptions={props.targetBodyOptions}
        selectedTargetBodyId={props.selectedTargetBodyId}
        onSelectTargetBody={props.onSelectTargetBody}
      />
    </>
  );
}

function EngineStatusRow(props: {
  readonly status: ExtrudePanelProps['engineStatus'];
  readonly error: string | null | undefined;
  readonly onRetry: (() => void) | undefined;
}): ReactElement | null {
  if (props.status === 'loading' || props.status === 'idle') {
    return (
      <p className="extrude-panel__engine" role="status" data-testid="extrude-engine-status">
        <span className="extrude-panel__spinner" aria-hidden="true" />
        Starting 3D engine…
      </p>
    );
  }
  if (props.status === 'error') {
    return (
      <p
        className="extrude-panel__engine extrude-panel__engine--warn"
        role="alert"
        data-testid="extrude-engine-status"
      >
        {props.error ?? "3D engine couldn't start"}
        {props.onRetry ? (
          <button
            type="button"
            className="extrude-panel__retry"
            data-testid="extrude-engine-retry"
            onClick={props.onRetry}
          >
            Retry
          </button>
        ) : null}
      </p>
    );
  }
  return null;
}

function ExtrudePanelFooter(props: ExtrudePanelProps): ReactElement {
  return (
    <>
      <EngineStatusRow
        status={props.engineStatus}
        error={props.engineError}
        onRetry={props.onRetryEngine}
      />
      <DialogActionButtons
        cancelTestId="extrude-cancel"
        applyTestId="extrude-apply"
        applyDisabled={!props.canApply}
        readyGlow={props.canApply}
        onCancel={props.onCancel}
        onApply={props.onApply}
      />
    </>
  );
}

function ExtrudeRegionsRow(props: {
  readonly regionMode?: 'all' | 'pick' | undefined;
  readonly onRegionMode?: ((mode: 'all' | 'pick') => void) | undefined;
}): ReactElement | null {
  if (!props.regionMode || !props.onRegionMode) return null;
  const onSelect = props.onRegionMode;
  return (
    <DialogSegmentedRow
      label="Regions"
      testId="extrude-regions"
      options={REGION_MODE_OPTIONS}
      selectedValue={props.regionMode}
      onSelect={(val) => {
        onSelect(val === 'pick' ? 'pick' : 'all');
      }}
    />
  );
}

/** Read-only Profile field for a ghost-picked profile; picking happens on the canvas. */
function ExtrudeProfileRow(props: { readonly label: string | undefined }): ReactElement | null {
  if (props.label === undefined) return null;
  const empty = props.label === 'pick a profile';
  return (
    <div className="dlg-row">
      <span className="dlg-row__label">Profile</span>
      <div
        className={`dlg-field ${empty ? 'dlg-field--empty' : 'dlg-field--act'}`}
        data-testid="extrude-profile"
      >
        <span>{props.label}</span>
      </div>
    </div>
  );
}

function buildExtrudeResultProps(
  props: ExtrudePanelProps,
  dialogRef: RefObject<HTMLElement | null>,
  onOpenField: (key: 'extrude-distance' | 'extrude-thickness') => void,
): ExtrudeResultSectionProps {
  return {
    openSketch: props.openSketch ?? false,
    thicknessMm: props.thicknessMm ?? 0,
    hasExistingBody: props.hasExistingBody,
    operation: props.operation,
    displayUnit: props.displayUnit,
    precision: props.displayPrecision ?? 0.01,
    editingFieldKey: props.editingFieldKey,
    editingBuffer: props.editingBuffer,
    showKeypadButton: props.showKeypadButton,
    padVisible: props.padVisible,
    dialogRef,
    applyDisabled: !props.canApply,
    onApply: props.onApply,
    onTogglePad: props.onTogglePad,
    onOpenField,
    onPadKey: props.onPadKey,
    onPadNext: props.onPadNext,
    onPadDone: props.onPadDone,
    onOperation: props.onOperation,
    targetBodyOptions: props.targetBodyOptions,
    selectedTargetBodyId: props.selectedTargetBodyId,
    onSelectTargetBody: props.onSelectTargetBody,
  };
}

/** Main UI v2 floating Extrude card using shared dialog row, segmented, and NumberPad controls. */
export function ExtrudePanel(props: ExtrudePanelProps): ReactElement {
  const dialogRef = useRef<HTMLElement>(null);
  const isDesktopInput = Boolean(props.showKeypadButton);
  useDialogAutoFocus(dialogRef, { trapFocus: isDesktopInput && !props.padVisible });
  const precision = props.displayPrecision ?? 0.01;
  const applyDisabled = !props.canApply;
  const handleOpenExtrudeField = (key: string): void => {
    if (key === 'extrude-distance' || key === 'extrude-thickness') {
      props.onOpenField(key);
    }
  };
  const resultProps = buildExtrudeResultProps(props, dialogRef, handleOpenExtrudeField);

  return (
    <section
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-label={props.editingName ? `${props.editingName} options` : 'Extrude options'}
      className={`dlg-card extrude-panel${props.headerSubtitle ? ' extrude-panel--svg' : ''}`}
      data-testid="extrude-panel"
      onKeyDown={(e) => {
        handleDialogContainerKeyDown(e, applyDisabled, props.onApply);
      }}
    >
      {props.headerSubtitle ? (
        <div className="extrude-panel__sub" data-testid="extrude-header-subtitle">
          {props.headerSubtitle}
        </div>
      ) : null}
      <ExtrudeProfileRow label={props.profileLabel} />
      <ExtrudeSelectionSection {...props} />
      <DialogNumericRow
        fieldKey="extrude-distance"
        label="Depth"
        testId="extrude-distance"
        inputTestId="extrude-distance-input"
        value={mmToDisplay(props.distanceMm, props.displayUnit)}
        unit={props.displayUnit}
        precision={precision}
        fallbackZero
        isEditing={props.editingFieldKey === 'extrude-distance'}
        editingBuffer={props.editingBuffer}
        showKeypadButton={props.showKeypadButton}
        padVisible={props.padVisible}
        dialogRef={dialogRef}
        applyDisabled={applyDisabled}
        onApply={props.onApply}
        onTogglePad={props.onTogglePad}
        onOpenField={handleOpenExtrudeField}
        onPadKey={props.onPadKey}
        onPadNext={props.onPadNext}
        onPadDone={props.onPadDone}
      />
      <DirectionRow direction={props.direction} onDirection={props.onDirection} />
      <ExtrudeResultSection {...resultProps} />
      <ExtrudeRegionsRow regionMode={props.regionMode} onRegionMode={props.onRegionMode} />
      <ExtrudePanelFooter {...props} />
    </section>
  );
}
