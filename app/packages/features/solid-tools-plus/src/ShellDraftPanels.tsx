import { useRef, type ReactElement } from 'react';
import {
  displayToMm,
  mmToDisplay,
  roundToPrecision,
  type DisplayUnit,
  type NodeId,
  type ShellDirection,
} from '@3da/core';
import {
  DialogActionButtons,
  DialogSegmentedRow,
  handleDialogContainerKeyDown,
  useDialogAutoFocus,
} from '@3da/ui';
import type { DraftToolDraft, SelectOptionItem, ShellDraft } from './solidToolsMath';
import './solidToolsPlus.css';

const SHELL_DIRS = [
  { value: 'inside', label: 'Inside', testId: 'shell-dir-inside' },
  { value: 'outside', label: 'Outside', testId: 'shell-dir-outside' },
] as const;

const DRAFT_PULL = [
  { value: '1', label: 'Out (+)', testId: 'draft-pull-pos' },
  { value: '-1', label: 'In (-)', testId: 'draft-pull-neg' },
] as const;

function SelectRow(props: {
  readonly label: string;
  readonly testId: string;
  readonly value: string;
  readonly options: readonly SelectOptionItem[];
  readonly onChange: (v: string) => void;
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

function ShellFields(props: {
  readonly draft: ShellDraft;
  readonly bodyOptions: readonly SelectOptionItem[];
  readonly displayUnit: DisplayUnit;
  readonly onChange: (patch: Partial<ShellDraft>) => void;
}): ReactElement {
  return (
    <>
      <SelectRow
        label="Body"
        testId="shell-body"
        value={props.draft.bodyId}
        options={props.bodyOptions}
        onChange={(bodyId) => {
          props.onChange({ bodyId });
        }}
      />
      <div className="dlg-row">
        <span className="dlg-row__label">Open face</span>
        <span className="stplus-chip" data-testid="shell-open-face">
          {props.draft.faceLabel}
        </span>
        {props.draft.openFaces.length > 0 ? (
          <button
            type="button"
            className="timeline-item__btn"
            data-testid="solid-tool-clear-faces"
            onClick={() => {
              props.onChange({ openFaces: [], faceLabel: 'Closed (or tap face)' });
            }}
          >
            Clear
          </button>
        ) : null}
      </div>
      <DialogSegmentedRow
        label="Direction"
        options={SHELL_DIRS}
        selectedValue={props.draft.direction}
        onSelect={(v) => {
          props.onChange({ direction: v as ShellDirection });
        }}
      />
      <div className="dlg-row">
        <span className="dlg-row__label">Thickness ({props.displayUnit})</span>
        <input
          type="number"
          step={props.displayUnit === 'in' ? '0.02' : '0.5'}
          className="stplus-inp"
          data-testid="shell-thickness"
          value={String(
            roundToPrecision(
              mmToDisplay(props.draft.thicknessMm, props.displayUnit),
              props.displayUnit === 'in' ? 0.001 : 0.01,
            ),
          )}
          onChange={(e) => {
            const n = Number(e.target.value);
            if (Number.isFinite(n))
              props.onChange({ thicknessMm: displayToMm(n, props.displayUnit) });
          }}
        />
      </div>
    </>
  );
}

/** `Shell` dialog (`C28`, `solid-12-shell-panel`). */
export function ShellPanel(props: {
  readonly draft: ShellDraft;
  readonly bodyOptions: readonly SelectOptionItem[];
  readonly displayUnit?: DisplayUnit | undefined;
  readonly errorMessage: string | null;
  readonly onChange: (patch: Partial<ShellDraft>) => void;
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
      aria-label="Shell"
      className="dlg-card stplus-card"
      data-testid="shell-panel"
      onKeyDown={(e) => {
        handleDialogContainerKeyDown(e, disabled, props.onApply);
      }}
    >
      <div className="stplus-card__hd">
        <h2 className="stplus-card__title">Shell</h2>
      </div>
      <ShellFields
        draft={props.draft}
        bodyOptions={props.bodyOptions}
        displayUnit={props.displayUnit ?? 'mm'}
        onChange={props.onChange}
      />
      {props.errorMessage ? <div className="stplus-warn">{props.errorMessage}</div> : null}
      <DialogActionButtons
        cancelLabel="Cancel"
        applyLabel="OK"
        applyDisabled={disabled}
        disabledReason={props.errorMessage ?? 'Invalid thickness'}
        readyGlow={!disabled}
        cancelTestId="shell-cancel"
        applyTestId="shell-apply"
        onCancel={props.onCancel}
        onApply={props.onApply}
      />
    </div>
  );
}

function DraftFields(props: {
  readonly draft: DraftToolDraft;
  readonly bodyOptions: readonly SelectOptionItem[];
  readonly planeOptions: readonly SelectOptionItem[];
  readonly onChange: (patch: Partial<DraftToolDraft>) => void;
}): ReactElement {
  return (
    <>
      <SelectRow
        label="Body"
        testId="draft-body"
        value={props.draft.bodyId}
        options={props.bodyOptions}
        onChange={(bodyId) => {
          props.onChange({ bodyId });
        }}
      />
      <div className="dlg-row">
        <span className="dlg-row__label">Faces</span>
        <span className="stplus-chip" data-testid="draft-faces">
          {props.draft.faceLabel}
        </span>
        {props.draft.faces.length > 0 ? (
          <button
            type="button"
            className="timeline-item__btn"
            data-testid="solid-tool-clear-faces"
            onClick={() => {
              props.onChange({ faces: [], faceLabel: 'Side walls (auto)' });
            }}
          >
            Clear
          </button>
        ) : null}
      </div>
      <SelectRow
        label="Neutral"
        testId="draft-neutral"
        value={props.draft.neutralPlane}
        options={props.planeOptions}
        onChange={(neutralPlane: NodeId) => {
          props.onChange({ neutralPlane });
        }}
      />
      <div className="dlg-row">
        <span className="dlg-row__label">Angle (°)</span>
        <input
          type="number"
          step="1"
          className="stplus-inp"
          data-testid="draft-angle"
          value={String(props.draft.angleDeg)}
          onChange={(e) => {
            const n = Number(e.target.value);
            if (Number.isFinite(n)) props.onChange({ angleDeg: n });
          }}
        />
      </div>
      <DialogSegmentedRow
        label="Pull"
        options={DRAFT_PULL}
        selectedValue={String(props.draft.pullSign)}
        onSelect={(v) => {
          props.onChange({ pullSign: v === '-1' ? -1 : 1 });
        }}
      />
    </>
  );
}

/** `Draft` dialog (`C28`, `solid-13-draft-panel`). */
export function DraftPanel(props: {
  readonly draft: DraftToolDraft;
  readonly bodyOptions: readonly SelectOptionItem[];
  readonly planeOptions: readonly SelectOptionItem[];
  readonly errorMessage: string | null;
  readonly onChange: (patch: Partial<DraftToolDraft>) => void;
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
      aria-label="Draft"
      className="dlg-card stplus-card"
      data-testid="draft-panel"
      onKeyDown={(e) => {
        handleDialogContainerKeyDown(e, disabled, props.onApply);
      }}
    >
      <div className="stplus-card__hd">
        <h2 className="stplus-card__title">Draft</h2>
      </div>
      <DraftFields
        draft={props.draft}
        bodyOptions={props.bodyOptions}
        planeOptions={props.planeOptions}
        onChange={props.onChange}
      />
      {props.errorMessage ? <div className="stplus-warn">{props.errorMessage}</div> : null}
      <DialogActionButtons
        cancelLabel="Cancel"
        applyLabel="OK"
        applyDisabled={disabled}
        disabledReason={props.errorMessage ?? 'Invalid angle'}
        readyGlow={!disabled}
        cancelTestId="draft-cancel"
        applyTestId="draft-apply"
        onCancel={props.onCancel}
        onApply={props.onApply}
      />
    </div>
  );
}
