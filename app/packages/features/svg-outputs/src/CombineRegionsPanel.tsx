import { useRef, type KeyboardEvent, type ReactElement } from 'react';
import {
  DialogActionButtons,
  DialogSegmentedRow,
  handleDialogContainerKeyDown,
  useDialogAutoFocus,
  type DialogSegmentedOption,
} from '@3da/ui';
import type {
  CombineLayerTarget,
  CombineOperation,
  CombineOriginalMode,
} from './combineRegionsTypes';
import './hatch.css';

export type CombineRegionsPanelProps = {
  readonly subtitle: string;
  readonly operation: CombineOperation;
  readonly original: CombineOriginalMode;
  readonly putOn: CombineLayerTarget;
  readonly isEmpty: boolean;
  readonly exceededCap: boolean;
  readonly canApply: boolean;
  readonly disabledReason: string;
  readonly isDesktopInput?: boolean | undefined;
  readonly onOperation: (op: CombineOperation) => void;
  readonly onOriginal: (mode: CombineOriginalMode) => void;
  readonly onPutOn: (target: CombineLayerTarget) => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
};

const OPERATION_OPTIONS: readonly DialogSegmentedOption[] = [
  { value: 'union', label: 'Union', testId: 'combine-op-union' },
  { value: 'subtract', label: 'Subtract', testId: 'combine-op-subtract' },
  { value: 'intersect', label: 'Intersect', testId: 'combine-op-intersect' },
];

const ORIGINAL_OPTIONS: readonly DialogSegmentedOption[] = [
  { value: 'keep', label: 'Keep', testId: 'combine-original-keep' },
  { value: 'remove', label: 'Remove', testId: 'combine-original-remove' },
];

const LAYER_OPTIONS: readonly DialogSegmentedOption[] = [
  { value: 'same', label: 'Same layer', testId: 'combine-layer-same' },
  { value: 'new', label: 'New layer', testId: 'combine-layer-new' },
];

function handleCombinePanelKeyDown(
  e: KeyboardEvent<HTMLElement>,
  applyDisabled: boolean,
  onApply: () => void,
): void {
  if (e.key === 'Enter' && e.target instanceof HTMLButtonElement) {
    if (e.target.classList.contains('dlg-seg__opt')) {
      e.preventDefault();
      e.stopPropagation();
      const native = e.nativeEvent as { stopPropagation?: () => void } | undefined;
      native?.stopPropagation?.();
      if (!applyDisabled) onApply();
      return;
    }
  }
  handleDialogContainerKeyDown(e, applyDisabled, onApply);
}

/** Floating Combine regions card matching the Hatch fill / Stroke to outline panel style. */
export function CombineRegionsPanel(props: CombineRegionsPanelProps): ReactElement {
  const dialogRef = useRef<HTMLElement>(null);
  useDialogAutoFocus(dialogRef, {
    initialFocusRef: dialogRef,
    trapFocus: Boolean(props.isDesktopInput),
    onEscape: props.onCancel,
  });

  const applyDisabled = !props.canApply;
  return (
    <section
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-label="Combine regions"
      className="hatch-panel"
      data-testid="combine-regions-panel"
      onKeyDown={(e) => {
        handleCombinePanelKeyDown(e, applyDisabled, props.onApply);
      }}
    >
      <div className="hatch-panel__hd">
        <h2 className="hatch-panel__title">Combine regions</h2>
        <span className="hatch-panel__sub" data-testid="combine-regions-subtitle">
          {props.subtitle}
        </span>
      </div>
      <DialogSegmentedRow
        label="Operation"
        testId="combine-operation-row"
        options={OPERATION_OPTIONS}
        selectedValue={props.operation}
        onSelect={(val) => {
          if (val === 'union' || val === 'subtract' || val === 'intersect') {
            props.onOperation(val);
          }
        }}
      />
      <DialogSegmentedRow
        label="Original"
        testId="combine-original-row"
        options={ORIGINAL_OPTIONS}
        selectedValue={props.original}
        onSelect={(val) => {
          if (val === 'keep' || val === 'remove') props.onOriginal(val);
        }}
      />
      <DialogSegmentedRow
        label="Put on"
        testId="combine-layer-row"
        options={LAYER_OPTIONS}
        selectedValue={props.putOn}
        onSelect={(val) => {
          if (val === 'same' || val === 'new') props.onPutOn(val);
        }}
      />
      {props.exceededCap ? (
        <div className="hatch-panel__warn" role="alert" data-testid="combine-cap-warning">
          Exceeds 20,000 segments — pick fewer regions.
        </div>
      ) : props.isEmpty ? (
        <div className="hatch-panel__warn" role="status" data-testid="combine-empty-note">
          Nothing left
        </div>
      ) : null}
      <DialogActionButtons
        cancelTestId="combine-regions-cancel"
        applyTestId="combine-regions-apply"
        applyDisabled={applyDisabled}
        disabledReason={props.disabledReason}
        readyGlow={props.canApply}
        onCancel={props.onCancel}
        onApply={props.onApply}
      />
    </section>
  );
}
