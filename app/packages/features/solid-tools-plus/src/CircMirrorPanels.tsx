import { useRef, type ReactElement } from 'react';
import type { BasePlaneName, PatternBaseAxis, PatternResultMode } from '@3da/core';
import {
  DialogActionButtons,
  DialogSegmentedRow,
  handleDialogContainerKeyDown,
  useDialogAutoFocus,
} from '@3da/ui';
import type { CircularPatternDraft, MirrorBodyDraft, SelectOptionItem } from './solidToolsMath';
import './solidToolsPlus.css';

const CIRC_RESULT = [
  { value: 'join', label: 'Join', testId: 'circ-res-join' },
  { value: 'new-bodies', label: 'New bodies', testId: 'circ-res-new' },
] as const;

const MIRROR_RESULT = [
  { value: 'join', label: 'Join', testId: 'mirror-res-join' },
  { value: 'new-body', label: 'New body', testId: 'mirror-res-new' },
] as const;

const AXES: readonly PatternBaseAxis[] = ['x', 'y', 'z'];
const PLANES: readonly BasePlaneName[] = ['XY', 'XZ', 'YZ'];

function CircAxisFields(props: {
  readonly draft: CircularPatternDraft;
  readonly axisOptions: readonly SelectOptionItem[];
  readonly onChange: (patch: Partial<CircularPatternDraft>) => void;
}): ReactElement {
  return (
    <>
      <div className="dlg-row">
        <span className="dlg-row__label">Axis</span>
        <div className="dlg-seg" role="group">
          {AXES.map((ax) => {
            const sel = props.draft.axisKind === 'base' && props.draft.baseAxis === ax;
            return (
              <button
                key={ax}
                type="button"
                className={`dlg-seg__opt${sel ? ' dlg-seg__opt--sel' : ''}`}
                data-testid={`circ-axis-${ax}`}
                onClick={() => {
                  props.onChange({ axisKind: 'base', baseAxis: ax });
                }}
              >
                {ax.toUpperCase()}
              </button>
            );
          })}
        </div>
      </div>
      {props.axisOptions.length > 0 ? (
        <div className="dlg-row">
          <span className="dlg-row__label">Axis node</span>
          <select
            className="stplus-sel"
            data-testid="circ-axis-node"
            value={props.draft.axisKind === 'axis-node' ? props.draft.axisId : ''}
            onChange={(e) => {
              const id = e.target.value;
              props.onChange(id ? { axisKind: 'axis-node', axisId: id } : { axisKind: 'base' });
            }}
          >
            <option value="">Base axis</option>
            {props.axisOptions.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
      ) : null}
    </>
  );
}

function CircCountAngleFields(props: {
  readonly draft: CircularPatternDraft;
  readonly onChange: (patch: Partial<CircularPatternDraft>) => void;
}): ReactElement {
  return (
    <>
      <div className="dlg-row">
        <span className="dlg-row__label">Count</span>
        <input
          type="number"
          min="2"
          max="200"
          className="stplus-inp"
          data-testid="circ-count"
          value={String(props.draft.count)}
          onChange={(e) => {
            const n = Math.round(Number(e.target.value));
            if (Number.isFinite(n)) props.onChange({ count: n });
          }}
        />
      </div>
      <div className="dlg-row">
        <span className="dlg-row__label">Angle (°)</span>
        <input
          type="number"
          step="15"
          className="stplus-inp"
          data-testid="circ-angle"
          value={String(props.draft.totalAngleDeg)}
          onChange={(e) => {
            const n = Number(e.target.value);
            if (Number.isFinite(n)) props.onChange({ totalAngleDeg: n });
          }}
        />
      </div>
      <DialogSegmentedRow
        label="Result"
        options={CIRC_RESULT}
        selectedValue={props.draft.result}
        onSelect={(v) => {
          props.onChange({ result: v as PatternResultMode });
        }}
      />
    </>
  );
}

/** `Circular pattern` dialog (`C30`, `solid-16-circular-pattern`). */
export function CircularPatternPanel(props: {
  readonly draft: CircularPatternDraft;
  readonly bodyOptions: readonly SelectOptionItem[];
  readonly axisOptions: readonly SelectOptionItem[];
  readonly errorMessage: string | null;
  readonly onChange: (patch: Partial<CircularPatternDraft>) => void;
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
      aria-label="Circular pattern"
      className="dlg-card stplus-card"
      data-testid="circ-pattern-panel"
      onKeyDown={(e) => {
        handleDialogContainerKeyDown(e, disabled, props.onApply);
      }}
    >
      <div className="stplus-card__hd">
        <h2 className="stplus-card__title">Circular pattern</h2>
      </div>
      <div className="dlg-row">
        <span className="dlg-row__label">Body</span>
        <select
          className="stplus-sel"
          data-testid="circ-body"
          value={props.draft.bodyId}
          onChange={(e) => {
            props.onChange({ bodyId: e.target.value });
          }}
        >
          {props.bodyOptions.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
      <CircAxisFields
        draft={props.draft}
        axisOptions={props.axisOptions}
        onChange={props.onChange}
      />
      <CircCountAngleFields draft={props.draft} onChange={props.onChange} />
      {props.errorMessage ? <div className="stplus-warn">{props.errorMessage}</div> : null}
      <DialogActionButtons
        cancelLabel="Cancel"
        applyLabel="OK"
        applyDisabled={disabled}
        disabledReason={props.errorMessage ?? 'Invalid circular pattern'}
        readyGlow={!disabled}
        cancelTestId="circ-cancel"
        applyTestId="circ-apply"
        onCancel={props.onCancel}
        onApply={props.onApply}
      />
    </div>
  );
}

function MirrorPlaneFields(props: {
  readonly draft: MirrorBodyDraft;
  readonly planeOptions: readonly SelectOptionItem[];
  readonly onChange: (patch: Partial<MirrorBodyDraft>) => void;
}): ReactElement {
  return (
    <>
      <div className="dlg-row">
        <span className="dlg-row__label">Plane</span>
        <div className="dlg-seg" role="group">
          {PLANES.map((pl) => {
            const sel = props.draft.planeKind === 'base' && props.draft.basePlane === pl;
            return (
              <button
                key={pl}
                type="button"
                className={`dlg-seg__opt${sel ? ' dlg-seg__opt--sel' : ''}`}
                data-testid={`mirror-plane-${pl.toLowerCase()}`}
                onClick={() => {
                  props.onChange({ planeKind: 'base', basePlane: pl });
                }}
              >
                {pl}
              </button>
            );
          })}
        </div>
      </div>
      {props.planeOptions.length > 0 ? (
        <div className="dlg-row">
          <span className="dlg-row__label">User plane</span>
          <select
            className="stplus-sel"
            data-testid="mirror-plane-node"
            value={props.draft.planeKind === 'plane-node' ? props.draft.planeId : ''}
            onChange={(e) => {
              const id = e.target.value;
              props.onChange(id ? { planeKind: 'plane-node', planeId: id } : { planeKind: 'base' });
            }}
          >
            <option value="">Base plane</option>
            {props.planeOptions.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
      ) : null}
    </>
  );
}

/** `Mirror body` dialog (`C30`, `solid-17-mirror-body`). */
export function MirrorBodyPanel(props: {
  readonly draft: MirrorBodyDraft;
  readonly bodyOptions: readonly SelectOptionItem[];
  readonly planeOptions: readonly SelectOptionItem[];
  readonly onChange: (patch: Partial<MirrorBodyDraft>) => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
}): ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  useDialogAutoFocus(ref, { onEscape: props.onCancel });
  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="dialog"
      aria-label="Mirror body"
      className="dlg-card stplus-card"
      data-testid="mirror-body-panel"
      onKeyDown={(e) => {
        handleDialogContainerKeyDown(e, !props.draft.bodyId, props.onApply);
      }}
    >
      <div className="stplus-card__hd">
        <h2 className="stplus-card__title">Mirror body</h2>
      </div>
      <div className="dlg-row">
        <span className="dlg-row__label">Body</span>
        <select
          className="stplus-sel"
          data-testid="mirror-body-select"
          value={props.draft.bodyId}
          onChange={(e) => {
            props.onChange({ bodyId: e.target.value });
          }}
        >
          {props.bodyOptions.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
      <MirrorPlaneFields
        draft={props.draft}
        planeOptions={props.planeOptions}
        onChange={props.onChange}
      />
      <DialogSegmentedRow
        label="Result"
        options={MIRROR_RESULT}
        selectedValue={props.draft.result}
        onSelect={(v) => {
          props.onChange({ result: v as 'join' | 'new-body' });
        }}
      />
      <DialogActionButtons
        cancelLabel="Cancel"
        applyLabel="OK"
        applyDisabled={!props.draft.bodyId}
        disabledReason="Pick a body first"
        readyGlow={Boolean(props.draft.bodyId)}
        cancelTestId="mirror-body-cancel"
        applyTestId="mirror-body-apply"
        onCancel={props.onCancel}
        onApply={props.onApply}
      />
    </div>
  );
}
