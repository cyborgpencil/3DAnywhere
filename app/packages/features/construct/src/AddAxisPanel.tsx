import { useRef, type ReactElement } from 'react';
import type { Vec3Mm } from '@3da/core';
import {
  DialogActionButtons,
  DialogSegmentedRow,
  handleDialogContainerKeyDown,
  useDialogAutoFocus,
} from '@3da/ui';
import './construct.css';

export type AddAxisMethod = 'two-points' | 'line' | 'cylinder' | 'plane-intersection';

export type AxisSelectOption = {
  readonly id: string;
  readonly label: string;
};

export type AddAxisDraft = {
  readonly method: AddAxisMethod;
  readonly pointA: Vec3Mm;
  readonly pointB: Vec3Mm;
  readonly lineId: string;
  readonly cylinderLabel: string | null;
  readonly planeAId: string;
  readonly planeBId: string;
  readonly name: string;
};

export type AddAxisPanelProps = {
  readonly draft: AddAxisDraft;
  readonly lineOptions: readonly AxisSelectOption[];
  readonly planeOptions: readonly AxisSelectOption[];
  readonly errorMessage: string | null;
  readonly onChangeDraft: (patch: Partial<AddAxisDraft>) => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
};

const METHOD_OPTIONS = [
  { value: 'two-points', label: '2 Pts', testId: 'add-axis-method-two-points' },
  { value: 'line', label: 'Line', testId: 'add-axis-method-line' },
  { value: 'cylinder', label: 'Cyl', testId: 'add-axis-method-cylinder' },
  { value: 'plane-intersection', label: 'Planes', testId: 'add-axis-method-planes' },
] as const;

function XyzInputs(props: {
  readonly label: string;
  readonly value: Vec3Mm;
  readonly prefixTestId: string;
  readonly onChange: (next: Vec3Mm) => void;
}): ReactElement {
  const { value, onChange } = props;
  const field = (axis: 'x' | 'y' | 'z') => (
    <label key={axis}>
      <span>{axis.toUpperCase()}</span>
      <input
        type="number"
        step="1"
        className="construct-input construct-input--num"
        data-testid={`${props.prefixTestId}-${axis}`}
        value={String(value[axis])}
        onChange={(e) => {
          const n = Number(e.target.value);
          if (Number.isFinite(n)) onChange({ ...value, [axis]: n });
        }}
      />
    </label>
  );
  return (
    <div>
      <div className="dlg-row__label">{props.label} (mm)</div>
      <div className="construct-xyz">{(['x', 'y', 'z'] as const).map(field)}</div>
    </div>
  );
}

function PlaneIntersectionAxisFields(props: {
  readonly planeAId: string;
  readonly planeBId: string;
  readonly planeOptions: readonly AxisSelectOption[];
  readonly onChangeDraft: (patch: Partial<AddAxisDraft>) => void;
}): ReactElement {
  return (
    <>
      <div className="dlg-row">
        <span className="dlg-row__label">Plane 1</span>
        <select
          className="construct-select"
          data-testid="add-axis-plane-a"
          value={props.planeAId}
          onChange={(e) => {
            props.onChangeDraft({ planeAId: e.target.value });
          }}
        >
          {props.planeOptions.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>
      <div className="dlg-row">
        <span className="dlg-row__label">Plane 2</span>
        <select
          className="construct-select"
          data-testid="add-axis-plane-b"
          value={props.planeBId}
          onChange={(e) => {
            props.onChangeDraft({ planeBId: e.target.value });
          }}
        >
          {props.planeOptions.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>
    </>
  );
}

function AxisMethodFields(props: {
  readonly draft: AddAxisDraft;
  readonly lineOptions: readonly AxisSelectOption[];
  readonly planeOptions: readonly AxisSelectOption[];
  readonly onChangeDraft: (patch: Partial<AddAxisDraft>) => void;
}): ReactElement | null {
  const { draft } = props;
  if (draft.method === 'two-points') {
    return (
      <>
        <XyzInputs
          label="Point 1"
          value={draft.pointA}
          prefixTestId="add-axis-p1"
          onChange={(pointA) => {
            props.onChangeDraft({ pointA });
          }}
        />
        <XyzInputs
          label="Point 2"
          value={draft.pointB}
          prefixTestId="add-axis-p2"
          onChange={(pointB) => {
            props.onChangeDraft({ pointB });
          }}
        />
      </>
    );
  }
  if (draft.method === 'line') {
    return (
      <div className="dlg-row">
        <span className="dlg-row__label">Edge / line</span>
        <select
          className="construct-select"
          data-testid="add-axis-line-select"
          value={draft.lineId}
          onChange={(e) => {
            props.onChangeDraft({ lineId: e.target.value });
          }}
        >
          {props.lineOptions.length === 0 ? (
            <option value="">No sketch line</option>
          ) : (
            props.lineOptions.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))
          )}
        </select>
      </div>
    );
  }
  if (draft.method === 'cylinder') {
    return (
      <div className="dlg-row">
        <span className="dlg-row__label">Cylinder</span>
        <span className="construct-note">
          {draft.cylinderLabel ?? 'Select a cylindrical face first'}
        </span>
      </div>
    );
  }
  return (
    <PlaneIntersectionAxisFields
      planeAId={draft.planeAId}
      planeBId={draft.planeBId}
      planeOptions={props.planeOptions}
      onChangeDraft={props.onChangeDraft}
    />
  );
}

/** Slide-out dialog for non-exporting construction axes (`C31`, `construct-01-axis-panel`). */
export function AddAxisPanel(props: AddAxisPanelProps): ReactElement {
  const { draft } = props;
  const panelRef = useRef<HTMLDivElement>(null);
  useDialogAutoFocus(panelRef, { onEscape: props.onCancel });
  const applyDisabled = props.errorMessage !== null || draft.name.trim().length === 0;
  return (
    <div
      ref={panelRef}
      tabIndex={-1}
      role="dialog"
      aria-label="Add axis"
      className="dlg-card construct-panel"
      data-testid="add-axis-panel"
      onKeyDown={(e) => {
        handleDialogContainerKeyDown(e, applyDisabled, props.onApply);
      }}
    >
      <div className="construct-panel__hd">
        <h2 className="construct-panel__title">Add axis</h2>
      </div>
      <DialogSegmentedRow
        label="Method"
        options={METHOD_OPTIONS}
        selectedValue={draft.method}
        onSelect={(val) => {
          props.onChangeDraft({ method: val as AddAxisMethod });
        }}
      />
      <AxisMethodFields
        draft={draft}
        lineOptions={props.lineOptions}
        planeOptions={props.planeOptions}
        onChangeDraft={props.onChangeDraft}
      />
      <div className="dlg-row">
        <span className="dlg-row__label">Name</span>
        <input
          type="text"
          className="construct-input"
          data-testid="add-axis-name-input"
          value={draft.name}
          onChange={(e) => {
            props.onChangeDraft({ name: e.target.value });
          }}
        />
      </div>
      {props.errorMessage ? (
        <div className="construct-warn" role="status" data-testid="add-axis-error">
          {props.errorMessage}
        </div>
      ) : (
        <p className="construct-note">Non-exporting axis for Revolve, Pattern &amp; Sketching.</p>
      )}
      <DialogActionButtons
        cancelLabel="Cancel"
        applyLabel="Create"
        applyDisabled={applyDisabled}
        disabledReason={props.errorMessage ?? 'Enter an axis name'}
        readyGlow={!applyDisabled}
        cancelTestId="add-axis-cancel"
        applyTestId="add-axis-apply"
        onCancel={props.onCancel}
        onApply={props.onApply}
      />
    </div>
  );
}
