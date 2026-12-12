import { useRef, type ReactElement } from 'react';
import {
  displayToMm,
  mmToDisplay,
  roundToPrecision,
  type DisplayUnit,
  type Vec3Mm,
} from '@3da/core';
import {
  DialogActionButtons,
  DialogSegmentedRow,
  handleDialogContainerKeyDown,
  useDialogAutoFocus,
} from '@3da/ui';
import './construct.css';
import type { AxisSelectOption } from './AddAxisPanel';

export type AddPointMethod = 'coordinates' | 'midpoint' | 'center' | 'intersection';

export type AddPointDraft = {
  readonly method: AddPointMethod;
  readonly coords: Vec3Mm;
  readonly pointA: Vec3Mm;
  readonly pointB: Vec3Mm;
  readonly centerId: string;
  readonly planeId: string;
  readonly axisId: string;
  readonly name: string;
};

export type AddPointPanelProps = {
  readonly draft: AddPointDraft;
  readonly centerOptions: readonly AxisSelectOption[];
  readonly planeOptions: readonly AxisSelectOption[];
  readonly axisOptions: readonly AxisSelectOption[];
  readonly displayUnit?: DisplayUnit | undefined;
  readonly errorMessage: string | null;
  readonly onChangeDraft: (patch: Partial<AddPointDraft>) => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
};

const METHOD_OPTIONS = [
  { value: 'coordinates', label: 'XYZ', testId: 'add-point-method-coordinates' },
  { value: 'midpoint', label: 'Mid', testId: 'add-point-method-midpoint' },
  { value: 'center', label: 'Ctr', testId: 'add-point-method-center' },
  { value: 'intersection', label: 'Int', testId: 'add-point-method-intersection' },
] as const;

function PointXyzRow(props: {
  readonly label: string;
  readonly value: Vec3Mm;
  readonly displayUnit: DisplayUnit;
  readonly testIdPrefix: string;
  readonly onChange: (next: Vec3Mm) => void;
}): ReactElement {
  const prec = props.displayUnit === 'in' ? 0.001 : 0.01;
  const step = props.displayUnit === 'in' ? '0.05' : '1';
  return (
    <div>
      <div className="dlg-row__label">
        {props.label} ({props.displayUnit})
      </div>
      <div className="construct-xyz">
        {(['x', 'y', 'z'] as const).map((axis) => (
          <label key={axis}>
            <span>{axis.toUpperCase()}</span>
            <input
              type="number"
              step={step}
              className="construct-input construct-input--num"
              data-testid={`${props.testIdPrefix}-${axis}`}
              value={String(
                roundToPrecision(mmToDisplay(props.value[axis], props.displayUnit), prec),
              )}
              onChange={(e) => {
                const n = Number(e.target.value);
                if (Number.isFinite(n)) {
                  props.onChange({ ...props.value, [axis]: displayToMm(n, props.displayUnit) });
                }
              }}
            />
          </label>
        ))}
      </div>
    </div>
  );
}

function PlaneAxisPointFields(props: {
  readonly planeId: string;
  readonly axisId: string;
  readonly planeOptions: readonly AxisSelectOption[];
  readonly axisOptions: readonly AxisSelectOption[];
  readonly onChangeDraft: (patch: Partial<AddPointDraft>) => void;
}): ReactElement {
  return (
    <>
      <div className="dlg-row">
        <span className="dlg-row__label">Plane</span>
        <select
          className="construct-select"
          data-testid="add-point-plane"
          value={props.planeId}
          onChange={(e) => {
            props.onChangeDraft({ planeId: e.target.value });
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
        <span className="dlg-row__label">Axis</span>
        <select
          className="construct-select"
          data-testid="add-point-axis"
          value={props.axisId}
          onChange={(e) => {
            props.onChangeDraft({ axisId: e.target.value });
          }}
        >
          {props.axisOptions.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>
    </>
  );
}

function MidpointFields(props: {
  readonly draft: AddPointDraft;
  readonly displayUnit: DisplayUnit;
  readonly onChangeDraft: (patch: Partial<AddPointDraft>) => void;
}): ReactElement {
  return (
    <>
      <PointXyzRow
        label="Point A"
        value={props.draft.pointA}
        displayUnit={props.displayUnit}
        testIdPrefix="add-point-a"
        onChange={(pointA) => {
          props.onChangeDraft({ pointA });
        }}
      />
      <PointXyzRow
        label="Point B"
        value={props.draft.pointB}
        displayUnit={props.displayUnit}
        testIdPrefix="add-point-b"
        onChange={(pointB) => {
          props.onChangeDraft({ pointB });
        }}
      />
    </>
  );
}

function PointMethodFields(props: {
  readonly draft: AddPointDraft;
  readonly centerOptions: readonly AxisSelectOption[];
  readonly planeOptions: readonly AxisSelectOption[];
  readonly axisOptions: readonly AxisSelectOption[];
  readonly displayUnit: DisplayUnit;
  readonly onChangeDraft: (patch: Partial<AddPointDraft>) => void;
}): ReactElement | null {
  const { draft } = props;
  if (draft.method === 'coordinates') {
    return (
      <PointXyzRow
        label="Coordinates"
        value={draft.coords}
        displayUnit={props.displayUnit}
        testIdPrefix="add-point"
        onChange={(coords) => {
          props.onChangeDraft({ coords });
        }}
      />
    );
  }
  if (draft.method === 'midpoint') {
    return (
      <MidpointFields
        draft={draft}
        displayUnit={props.displayUnit}
        onChangeDraft={props.onChangeDraft}
      />
    );
  }
  if (draft.method === 'center') {
    return (
      <div className="dlg-row">
        <span className="dlg-row__label">Circle / arc</span>
        <select
          className="construct-select"
          data-testid="add-point-center-select"
          value={draft.centerId}
          onChange={(e) => {
            props.onChangeDraft({ centerId: e.target.value });
          }}
        >
          {props.centerOptions.length === 0 ? (
            <option value="">No circle or arc</option>
          ) : (
            props.centerOptions.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))
          )}
        </select>
      </div>
    );
  }
  return (
    <PlaneAxisPointFields
      planeId={draft.planeId}
      axisId={draft.axisId}
      planeOptions={props.planeOptions}
      axisOptions={props.axisOptions}
      onChangeDraft={props.onChangeDraft}
    />
  );
}

/** Slide-out dialog for non-exporting construction points (`C31`, `construct-02-point-and-outliner`). */
export function AddPointPanel(props: AddPointPanelProps): ReactElement {
  const { draft } = props;
  const panelRef = useRef<HTMLDivElement>(null);
  useDialogAutoFocus(panelRef, { onEscape: props.onCancel });
  const applyDisabled = props.errorMessage !== null || draft.name.trim().length === 0;
  return (
    <div
      ref={panelRef}
      tabIndex={-1}
      role="dialog"
      aria-label="Add point"
      className="dlg-card construct-panel"
      data-testid="add-point-panel"
      onKeyDown={(e) => {
        handleDialogContainerKeyDown(e, applyDisabled, props.onApply);
      }}
    >
      <div className="construct-panel__hd">
        <h2 className="construct-panel__title">Add point</h2>
      </div>
      <DialogSegmentedRow
        label="Method"
        options={METHOD_OPTIONS}
        selectedValue={draft.method}
        onSelect={(val) => {
          props.onChangeDraft({ method: val as AddPointMethod });
        }}
      />
      <PointMethodFields
        draft={draft}
        centerOptions={props.centerOptions}
        planeOptions={props.planeOptions}
        axisOptions={props.axisOptions}
        displayUnit={props.displayUnit ?? 'mm'}
        onChangeDraft={props.onChangeDraft}
      />
      <div className="dlg-row">
        <span className="dlg-row__label">Name</span>
        <input
          type="text"
          className="construct-input"
          data-testid="add-point-name-input"
          value={draft.name}
          onChange={(e) => {
            props.onChangeDraft({ name: e.target.value });
          }}
        />
      </div>
      {props.errorMessage ? (
        <div className="construct-warn" role="status" data-testid="add-point-error">
          {props.errorMessage}
        </div>
      ) : (
        <p className="construct-note">Non-exporting reference point for Sketch &amp; Measure.</p>
      )}
      <DialogActionButtons
        cancelLabel="Cancel"
        applyLabel="Create"
        applyDisabled={applyDisabled}
        disabledReason={props.errorMessage ?? 'Enter a point name'}
        readyGlow={!applyDisabled}
        cancelTestId="add-point-cancel"
        applyTestId="add-point-apply"
        onCancel={props.onCancel}
        onApply={props.onApply}
      />
    </div>
  );
}
