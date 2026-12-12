import { useRef, type ReactElement } from 'react';
import {
  displayToMm,
  mmToDisplay,
  roundToPrecision,
  type BasePlaneName,
  type DisplayUnit,
  type NodeId,
} from '@3da/core';
import {
  DialogActionButtons,
  DialogSegmentedRow,
  handleDialogContainerKeyDown,
  useDialogAutoFocus,
} from '@3da/ui';
import './addPlane.css';

export type AddPlaneMode = 'offset' | 'angle';

export type AddPlaneFromOption = {
  readonly id: string;
  readonly label: string;
  readonly disabled?: boolean | undefined;
};

export type AddPlaneHingeOption = {
  readonly id: string;
  readonly label: string;
};

export type AddPlaneDraft = {
  readonly mode: AddPlaneMode;
  readonly fromId: string;
  readonly offsetMm: number;
  readonly hingeId: string;
  readonly angleDeg: number;
  readonly name: string;
};

export type AddPlanePanelProps = {
  readonly draft: AddPlaneDraft;
  readonly fromOptions: readonly AddPlaneFromOption[];
  readonly hingeOptions: readonly AddPlaneHingeOption[];
  readonly displayUnit?: DisplayUnit | undefined;
  readonly errorMessage: string | null;
  readonly basePlanes?: readonly BasePlaneName[] | undefined;
  readonly existingPlaneIds?: readonly NodeId[] | undefined;
  readonly onChangeDraft: (patch: Partial<AddPlaneDraft>) => void;
  readonly onFlip: () => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
};

const MODE_OPTIONS = [
  { value: 'offset', label: 'Offset', testId: 'add-plane-mode-offset' },
  { value: 'angle', label: 'Angle', testId: 'add-plane-mode-angle' },
] as const;

function OffsetControls(props: {
  readonly offsetMm: number;
  readonly displayUnit: DisplayUnit;
  readonly onChange: (n: number) => void;
  readonly onFlip: () => void;
}): ReactElement {
  const prec = props.displayUnit === 'in' ? 0.001 : 0.01;
  return (
    <div className="dlg-row">
      <span className="dlg-row__label">Offset ({props.displayUnit})</span>
      <div className="dlg-row__ctrl">
        <input
          type="number"
          step={props.displayUnit === 'in' ? '0.05' : '1'}
          className="construct-input construct-input--num"
          data-testid="add-plane-offset-input"
          value={String(roundToPrecision(mmToDisplay(props.offsetMm, props.displayUnit), prec))}
          onChange={(e) => {
            const n = Number(e.target.value);
            if (Number.isFinite(n)) props.onChange(displayToMm(n, props.displayUnit));
          }}
        />
        <button
          type="button"
          className="dlg-flip"
          data-testid="add-plane-flip"
          data-tooltip="Flip offset direction"
          onClick={props.onFlip}
        >
          Flip
        </button>
      </div>
    </div>
  );
}

function AngleControls(props: {
  readonly hingeId: string;
  readonly angleDeg: number;
  readonly hingeOptions: readonly AddPlaneHingeOption[];
  readonly onChange: (patch: Partial<AddPlaneDraft>) => void;
  readonly onFlip: () => void;
}): ReactElement {
  return (
    <>
      <div className="dlg-row">
        <span className="dlg-row__label">Hinge</span>
        <select
          className="construct-select"
          data-testid="add-plane-hinge"
          value={props.hingeId}
          onChange={(e) => {
            props.onChange({ hingeId: e.target.value });
          }}
        >
          {props.hingeOptions.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>
      <div className="dlg-row">
        <span className="dlg-row__label">Angle (°)</span>
        <div className="dlg-row__ctrl">
          <input
            type="number"
            step="5"
            className="construct-input construct-input--num"
            data-testid="add-plane-angle-input"
            value={String(props.angleDeg)}
            onChange={(e) => {
              const n = Number(e.target.value);
              if (Number.isFinite(n)) props.onChange({ angleDeg: n });
            }}
          />
          <button
            type="button"
            className="dlg-flip"
            data-testid="add-plane-flip"
            data-tooltip="Flip angle direction"
            onClick={props.onFlip}
          >
            Flip
          </button>
        </div>
      </div>
    </>
  );
}

function AddPlaneBodyFields(props: {
  readonly draft: AddPlaneDraft;
  readonly fromOptions: readonly AddPlaneFromOption[];
  readonly hingeOptions: readonly AddPlaneHingeOption[];
  readonly displayUnit: DisplayUnit;
  readonly onChangeDraft: (patch: Partial<AddPlaneDraft>) => void;
  readonly onFlip: () => void;
}): ReactElement {
  const { draft } = props;
  return (
    <>
      <DialogSegmentedRow
        label="Mode"
        options={MODE_OPTIONS}
        selectedValue={draft.mode}
        onSelect={(val) => {
          props.onChangeDraft({ mode: val as AddPlaneMode });
        }}
      />
      <div className="dlg-row">
        <span className="dlg-row__label">From</span>
        <select
          className="construct-select"
          data-testid="add-plane-from"
          value={draft.fromId}
          onChange={(e) => {
            props.onChangeDraft({ fromId: e.target.value });
          }}
        >
          {props.fromOptions.map((opt) => (
            <option key={opt.id} value={opt.id} disabled={opt.disabled}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>
      {draft.mode === 'offset' ? (
        <OffsetControls
          offsetMm={draft.offsetMm}
          displayUnit={props.displayUnit}
          onChange={(offsetMm) => {
            props.onChangeDraft({ offsetMm });
          }}
          onFlip={props.onFlip}
        />
      ) : (
        <AngleControls
          hingeId={draft.hingeId}
          angleDeg={draft.angleDeg}
          hingeOptions={props.hingeOptions}
          onChange={props.onChangeDraft}
          onFlip={props.onFlip}
        />
      )}
      <div className="dlg-row">
        <span className="dlg-row__label">Name</span>
        <input
          type="text"
          className="construct-input"
          data-testid="add-plane-name-input"
          value={draft.name}
          onChange={(e) => {
            props.onChangeDraft({ name: e.target.value });
          }}
        />
      </div>
    </>
  );
}

/** Slide-out v2 dialog for creating offset or angled construction planes (`C26`, `plane-01..02`). */
export function AddPlanePanel(props: AddPlanePanelProps): ReactElement {
  const { draft } = props;
  const panelRef = useRef<HTMLDivElement>(null);
  useDialogAutoFocus(panelRef, { onEscape: props.onCancel });
  const applyDisabled = props.errorMessage !== null || draft.name.trim().length === 0;
  return (
    <div
      ref={panelRef}
      tabIndex={-1}
      role="dialog"
      aria-label="Add plane"
      className="dlg-card construct-panel"
      data-testid="add-plane-panel"
      onKeyDown={(e) => {
        handleDialogContainerKeyDown(e, applyDisabled, props.onApply);
      }}
    >
      <div className="construct-panel__hd">
        <h2 className="construct-panel__title">Add plane</h2>
      </div>
      <AddPlaneBodyFields
        draft={draft}
        fromOptions={props.fromOptions}
        hingeOptions={props.hingeOptions}
        displayUnit={props.displayUnit ?? 'mm'}
        onChangeDraft={props.onChangeDraft}
        onFlip={props.onFlip}
      />
      {props.errorMessage ? (
        <div className="construct-warn" role="status" data-testid="add-plane-error">
          {props.errorMessage}
        </div>
      ) : (
        <p className="construct-note">Non-exporting reference plane for sketching.</p>
      )}
      <DialogActionButtons
        cancelLabel="Cancel"
        applyLabel="Create"
        applyDisabled={applyDisabled}
        disabledReason={props.errorMessage ?? 'Enter a plane name'}
        readyGlow={!applyDisabled}
        cancelTestId="add-plane-cancel"
        applyTestId="add-plane-apply"
        onCancel={props.onCancel}
        onApply={props.onApply}
      />
    </div>
  );
}
