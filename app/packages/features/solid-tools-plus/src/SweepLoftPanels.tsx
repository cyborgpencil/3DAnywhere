import { useRef, type ReactElement } from 'react';
import type { SolidOpCombineMode } from '@3da/core';
import {
  DialogActionButtons,
  DialogSegmentedRow,
  handleDialogContainerKeyDown,
  useDialogAutoFocus,
} from '@3da/ui';
import {
  resolveLoftProfileIds,
  type LoftDraft,
  type SelectOptionItem,
  type SweepDraft,
} from './solidToolsMath';
import './solidToolsPlus.css';

const COMBINE_OPS = [
  { value: 'new-body', label: 'New', testId: 'op-new' },
  { value: 'join', label: 'Join', testId: 'op-join' },
  { value: 'cut', label: 'Cut', testId: 'op-cut' },
] as const;

const LOFT_MODES = [
  { value: 'smooth', label: 'Smooth', testId: 'loft-mode-smooth' },
  { value: 'ruled', label: 'Ruled', testId: 'loft-mode-ruled' },
] as const;

function SketchPick(props: {
  readonly label: string;
  readonly testId: string;
  readonly value: string;
  readonly options: readonly SelectOptionItem[];
  readonly onChange: (id: string) => void;
}): ReactElement {
  return (
    <div className="dlg-row">
      <span className="dlg-row__label">{props.label}</span>
      <select
        className="stplus-sel"
        data-testid={props.testId}
        value={props.value}
        onChange={(e) => {
          props.onChange(e.target.value);
        }}
      >
        {props.options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

/** `Sweep` dialog (`C29`, `solid-14-sweep-panel`). */
export function SweepPanel(props: {
  readonly draft: SweepDraft;
  readonly sketchOptions: readonly SelectOptionItem[];
  readonly errorMessage: string | null;
  readonly onChange: (patch: Partial<SweepDraft>) => void;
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
      aria-label="Sweep"
      className="dlg-card stplus-card"
      data-testid="sweep-panel"
      onKeyDown={(e) => {
        handleDialogContainerKeyDown(e, disabled, props.onApply);
      }}
    >
      <div className="stplus-card__hd">
        <h2 className="stplus-card__title">Sweep</h2>
      </div>
      <SketchPick
        label="Profile"
        testId="sweep-profile"
        value={props.draft.profileSketchId}
        options={props.sketchOptions}
        onChange={(profileSketchId) => {
          props.onChange({ profileSketchId });
        }}
      />
      <SketchPick
        label="Path"
        testId="sweep-path"
        value={props.draft.pathSketchId}
        options={props.sketchOptions}
        onChange={(pathSketchId) => {
          props.onChange({ pathSketchId });
        }}
      />
      <DialogSegmentedRow
        label="Operation"
        options={COMBINE_OPS}
        selectedValue={props.draft.operation}
        onSelect={(v) => {
          props.onChange({ operation: v as SolidOpCombineMode });
        }}
      />
      {props.errorMessage ? <div className="stplus-warn">{props.errorMessage}</div> : null}
      <DialogActionButtons
        cancelLabel="Cancel"
        applyLabel="OK"
        applyDisabled={disabled}
        disabledReason={props.errorMessage ?? 'Pick distinct profile and path'}
        readyGlow={!disabled}
        cancelTestId="sweep-cancel"
        applyTestId="sweep-apply"
        onCancel={props.onCancel}
        onApply={props.onApply}
      />
    </div>
  );
}

function LoftProfileRows(props: {
  readonly profiles: readonly string[];
  readonly sketchOptions: readonly SelectOptionItem[];
  readonly onChange: (patch: Partial<LoftDraft>) => void;
}): ReactElement {
  const { profiles, onChange } = props;
  const setProfileAt = (idx: number, sketchId: string) => {
    const next = [...profiles];
    next[idx] = sketchId;
    onChange({
      profileSketchIds: next,
      sketchAId: next[0] ?? '',
      sketchBId: next[1] ?? '',
    });
  };
  const addProfile = () => {
    const unused = props.sketchOptions.find((o) => !profiles.includes(o.id))?.id ?? '';
    const next = [...profiles, unused];
    onChange({
      profileSketchIds: next,
      sketchAId: next[0] ?? '',
      sketchBId: next[1] ?? '',
    });
  };
  const removeProfileAt = (idx: number) => {
    if (profiles.length <= 2) return;
    const next = profiles.filter((_, i) => i !== idx);
    onChange({
      profileSketchIds: next,
      sketchAId: next[0] ?? '',
      sketchBId: next[1] ?? '',
    });
  };
  return (
    <>
      {profiles.map((sid, idx) => (
        <div key={idx} className="stplus-loft-row">
          <SketchPick
            label={`Profile ${String(idx + 1)}`}
            testId={
              idx === 0
                ? 'loft-sketch-a'
                : idx === 1
                  ? 'loft-sketch-b'
                  : `loft-sketch-${String(idx)}`
            }
            value={sid}
            options={props.sketchOptions}
            onChange={(nextId) => {
              setProfileAt(idx, nextId);
            }}
          />
          {profiles.length > 2 ? (
            <button
              type="button"
              className="timeline-item__btn"
              data-testid={`loft-remove-profile-${String(idx)}`}
              onClick={() => {
                removeProfileAt(idx);
              }}
            >
              Remove
            </button>
          ) : null}
        </div>
      ))}
      <div className="dlg-row">
        <button
          type="button"
          className="timeline-item__btn"
          data-testid="loft-add-profile"
          onClick={addProfile}
        >
          + Add profile
        </button>
      </div>
    </>
  );
}

/** `Loft` dialog (`C29`, `solid-15-loft-panel`). */
export function LoftPanel(props: {
  readonly draft: LoftDraft;
  readonly sketchOptions: readonly SelectOptionItem[];
  readonly errorMessage: string | null;
  readonly onChange: (patch: Partial<LoftDraft>) => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
}): ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  useDialogAutoFocus(ref, { onEscape: props.onCancel });
  const disabled = props.errorMessage !== null;
  const profiles = resolveLoftProfileIds(props.draft);
  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="dialog"
      aria-label="Loft"
      className="dlg-card stplus-card"
      data-testid="loft-panel"
      onKeyDown={(e) => {
        handleDialogContainerKeyDown(e, disabled, props.onApply);
      }}
    >
      <div className="stplus-card__hd">
        <h2 className="stplus-card__title">Loft</h2>
      </div>
      <LoftProfileRows
        profiles={profiles}
        sketchOptions={props.sketchOptions}
        onChange={props.onChange}
      />
      <DialogSegmentedRow
        label="Surface"
        options={LOFT_MODES}
        selectedValue={props.draft.ruled ? 'ruled' : 'smooth'}
        onSelect={(v) => {
          props.onChange({ ruled: v === 'ruled' });
        }}
      />
      <DialogSegmentedRow
        label="Operation"
        options={COMBINE_OPS}
        selectedValue={props.draft.operation}
        onSelect={(v) => {
          props.onChange({ operation: v as SolidOpCombineMode });
        }}
      />
      {props.errorMessage ? <div className="stplus-warn">{props.errorMessage}</div> : null}
      <DialogActionButtons
        cancelLabel="Cancel"
        applyLabel="OK"
        applyDisabled={disabled}
        disabledReason={props.errorMessage ?? 'Pick two sketches'}
        readyGlow={!disabled}
        cancelTestId="loft-cancel"
        applyTestId="loft-apply"
        onCancel={props.onCancel}
        onApply={props.onApply}
      />
    </div>
  );
}
