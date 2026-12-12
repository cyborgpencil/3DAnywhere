import { useRef, type ReactElement } from 'react';
import {
  displayToMm,
  mmToDisplay,
  roundToPrecision,
  type DirectEditMode,
  type DisplayUnit,
  type Vec3Mm,
} from '@3da/core';
import {
  DialogActionButtons,
  DialogSegmentedRow,
  handleDialogContainerKeyDown,
  useDialogAutoFocus,
} from '@3da/ui';
import type { DirectEditDraft } from './solidToolsMath';
import './solidToolsPlus.css';

const MODES = [
  { value: 'push-pull', label: 'Push / Pull', testId: 'de-mode-push-pull' },
  { value: 'move-face', label: 'Move face', testId: 'de-mode-move-face' },
] as const;

function DeltaXyzInputs(props: {
  readonly deltaMm: Vec3Mm;
  readonly displayUnit: DisplayUnit;
  readonly onChange: (next: Vec3Mm) => void;
}): ReactElement {
  const prec = props.displayUnit === 'in' ? 0.001 : 0.01;
  const step = props.displayUnit === 'in' ? '0.05' : '1';
  return (
    <div className="stplus-xyz">
      {(['x', 'y', 'z'] as const).map((k) => (
        <label key={k}>
          <span>
            {k.toUpperCase()} ({props.displayUnit})
          </span>
          <input
            type="number"
            step={step}
            className="stplus-inp"
            data-testid={`de-delta-${k}`}
            value={String(roundToPrecision(mmToDisplay(props.deltaMm[k], props.displayUnit), prec))}
            onChange={(e) => {
              const n = Number(e.target.value);
              if (Number.isFinite(n)) {
                props.onChange({ ...props.deltaMm, [k]: displayToMm(n, props.displayUnit) });
              }
            }}
          />
        </label>
      ))}
    </div>
  );
}

function DirectEditInputs(props: {
  readonly draft: DirectEditDraft;
  readonly displayUnit: DisplayUnit;
  readonly onChange: (patch: Partial<DirectEditDraft>) => void;
}): ReactElement {
  const prec = props.displayUnit === 'in' ? 0.001 : 0.01;
  return props.draft.mode === 'push-pull' ? (
    <div className="dlg-row">
      <span className="dlg-row__label">Distance ({props.displayUnit})</span>
      <input
        type="number"
        step={props.displayUnit === 'in' ? '0.05' : '1'}
        className="stplus-inp"
        data-testid="de-distance"
        value={String(
          roundToPrecision(mmToDisplay(props.draft.distanceMm, props.displayUnit), prec),
        )}
        onChange={(e) => {
          const n = Number(e.target.value);
          if (Number.isFinite(n)) props.onChange({ distanceMm: displayToMm(n, props.displayUnit) });
        }}
      />
    </div>
  ) : (
    <DeltaXyzInputs
      deltaMm={props.draft.deltaMm}
      displayUnit={props.displayUnit}
      onChange={(deltaMm) => {
        props.onChange({ deltaMm });
      }}
    />
  );
}

/** Direct face Push/Pull & Move face dialog (`C32`, `direct-edit-01`, `direct-edit-02`). */
export function DirectEditPanel(props: {
  readonly draft: DirectEditDraft;
  readonly displayUnit?: DisplayUnit | undefined;
  readonly errorMessage: string | null;
  readonly onChange: (patch: Partial<DirectEditDraft>) => void;
  readonly onUseSelectedFace: () => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
}): ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  useDialogAutoFocus(ref, { onEscape: props.onCancel });
  const disabled = props.errorMessage !== null;
  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="dialog"
      aria-label="Push / Pull"
      className="dlg-card stplus-card"
      data-testid="direct-edit-panel"
      onKeyDown={(e) => {
        handleDialogContainerKeyDown(e, disabled, props.onApply);
      }}
    >
      <div className="stplus-card__hd">
        <h2 className="stplus-card__title">Push / Pull</h2>
      </div>
      <DialogSegmentedRow
        label="Mode"
        options={MODES}
        selectedValue={props.draft.mode}
        onSelect={(v) => {
          props.onChange({ mode: v as DirectEditMode });
        }}
      />
      <div className="dlg-row">
        <span className="dlg-row__label">Face</span>
        <span className="stplus-chip" data-testid="de-face-chip">
          {props.draft.faceLabel}
        </span>
      </div>
      {props.draft.broken ? (
        <div className="stplus-warn" role="status" data-testid="de-broken-banner">
          <span>Original face missing · Re-pick face </span>
          <button
            type="button"
            className="dlg-flip"
            data-testid="de-repick-btn"
            onClick={props.onUseSelectedFace}
          >
            Re-pick face
          </button>
        </div>
      ) : null}
      <DirectEditInputs
        draft={props.draft}
        displayUnit={props.displayUnit ?? 'mm'}
        onChange={props.onChange}
      />
      {props.errorMessage && !props.draft.broken ? (
        <div className="stplus-warn">{props.errorMessage}</div>
      ) : null}
      <DialogActionButtons
        cancelLabel="Cancel"
        applyLabel="OK"
        applyDisabled={disabled}
        disabledReason={props.errorMessage ?? 'Pick a planar face first'}
        readyGlow={!disabled}
        cancelTestId="de-cancel"
        applyTestId="de-apply"
        onCancel={props.onCancel}
        onApply={props.onApply}
      />
    </div>
  );
}
