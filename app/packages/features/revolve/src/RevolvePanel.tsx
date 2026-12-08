import { useRef, type ReactElement } from 'react';
import type { NodeId, RevolveAngleMode, RevolveAxis, RevolveOperation } from '@3da/core';
import {
  DialogActionButtons,
  DialogNumericRow,
  handleDialogContainerKeyDown,
  useDialogAutoFocus,
  type ExtrudePickedChip,
  type ExtrudeSketchOption,
  type NumberPadKey,
} from '@3da/ui';
import type { RevolveDraft } from './applyRevolve';
import type { BaseAxisAvailability, SketchAxisLineOption } from './revolveMath';
import { RevolveProfileSection } from './RevolveProfileSection';
import './revolve.css';

export type RevolvePanelProps = {
  readonly sketchOptions?: readonly ExtrudeSketchOption[] | undefined;
  readonly onSelectSketch?: ((sketchId: string) => void) | undefined;
  readonly pickedChips?: readonly ExtrudePickedChip[] | undefined;
  readonly onRemovePickedChip?: ((id: string) => void) | undefined;
  readonly draft: RevolveDraft;
  readonly contextLabel: string;
  readonly featureLabel: string;
  readonly profileLabel: string | null;
  readonly profileSubLabel: string | null;
  readonly canPickProfile: boolean;
  readonly axisLines: readonly SketchAxisLineOption[];
  readonly axisNodes?: readonly { readonly id: NodeId; readonly name: string }[] | undefined;
  readonly baseAxes: readonly BaseAxisAvailability[];
  readonly hasExistingBody: boolean;
  readonly estimatedVolumeMm3: number | null;
  readonly previewVolumeMm3: number | null;
  readonly validationError: string | null;
  readonly previewError: string | null;
  readonly planeSummary: string;
  readonly nextBodyName: string;
  readonly editingFieldKey: string | null;
  readonly editingBuffer: string;
  readonly canApply: boolean;
  readonly engineStatus?: 'idle' | 'loading' | 'ready' | 'error' | undefined;
  readonly engineError?: string | null | undefined;
  readonly onRetryEngine?: (() => void) | undefined;
  readonly showKeypadButton?: boolean | undefined;
  readonly padVisible?: boolean | undefined;
  readonly onTogglePad?: (() => void) | undefined;
  readonly onOpenField: (key: 'revolve-angle' | 'revolve-angle2') => void;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
  readonly onClearProfile: () => void;
  readonly onCycleProfile: () => void;
  readonly onSelectAxis: (axis: RevolveAxis | null) => void;
  readonly onCycleAxisLine: () => void;
  readonly onAngleMode: (mode: RevolveAngleMode) => void;
  readonly onFlip: () => void;
  readonly onOperation: (op: RevolveOperation) => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
};

const ANGLE_MODE_OPTIONS = [
  { value: 'full', label: 'Full', testId: 'revolve-mode-full' },
  { value: 'one-side', label: 'One side', testId: 'revolve-mode-one-side' },
  { value: 'two-sides', label: 'Two sides', testId: 'revolve-mode-two-sides' },
] as const;

function AxisNodesRow(props: {
  readonly axis: RevolveAxis | null;
  readonly axisNodes: readonly { readonly id: NodeId; readonly name: string }[];
  readonly onSelectAxis: (axis: RevolveAxis | null) => void;
}): ReactElement {
  return (
    <div className="revolve-axis-row" style={{ marginTop: '4px' }}>
      {props.axisNodes.map((n) => {
        const selected = props.axis?.kind === 'axis-node' && props.axis.axisId === n.id;
        return (
          <button
            key={n.id}
            type="button"
            className={`revolve-pk${selected ? ' dlg-seg__opt--sel' : ''}`}
            aria-pressed={selected}
            data-testid={`revolve-axis-node-${n.id}`}
            onClick={() => {
              props.onSelectAxis({ kind: 'axis-node', axisId: n.id });
            }}
          >
            {n.name}
          </button>
        );
      })}
    </div>
  );
}

function AxisSection(props: {
  readonly axis: RevolveAxis | null;
  readonly axisLines: readonly SketchAxisLineOption[];
  readonly axisNodes?: readonly { readonly id: NodeId; readonly name: string }[] | undefined;
  readonly baseAxes: readonly BaseAxisAvailability[];
  readonly onSelectAxis: (axis: RevolveAxis | null) => void;
  readonly onCycleAxisLine: () => void;
}): ReactElement {
  const pickedLineId = props.axis?.kind === 'line' ? props.axis.entityId : null;
  const pickedLine =
    pickedLineId !== null ? props.axisLines.find((l) => l.entityId === pickedLineId) : undefined;
  return (
    <>
      <div className="revolve-blk">Axis</div>
      <div className="revolve-axis-row">
        {pickedLine ? (
          <span className="revolve-pk" data-testid="revolve-axis-chip">
            <i className="revolve-pk__dot revolve-pk__dot--or" aria-hidden="true" />
            <span>{pickedLine.label}</span>
            <button
              type="button"
              className="revolve-pk__clear"
              aria-label="Clear axis"
              data-testid="revolve-axis-clear"
              onClick={() => {
                props.onSelectAxis(null);
              }}
            >
              ✕
            </button>
          </span>
        ) : (
          <button
            type="button"
            className="revolve-pk revolve-pk--add"
            data-testid="revolve-axis-pick-line"
            disabled={props.axisLines.length === 0}
            data-tooltip={
              props.axisLines.length === 0
                ? 'No sketch line available'
                : 'Pick a sketch or construction line'
            }
            onClick={props.onCycleAxisLine}
          >
            + pick line
          </button>
        )}
        <div className="dlg-seg" role="group" aria-label="Base axis">
          {props.baseAxes.map((item) => {
            const selected = props.axis?.kind === 'base' && props.axis.axis === item.axis;
            return (
              <button
                key={item.axis}
                type="button"
                className={`dlg-seg__opt${selected ? ' dlg-seg__opt--sel' : ''}`}
                aria-pressed={selected}
                disabled={!item.available}
                data-tooltip={item.reason ?? `${item.label} axis`}
                data-testid={`revolve-axis-${item.axis}`}
                onClick={() => {
                  props.onSelectAxis({ kind: 'base', axis: item.axis });
                }}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>
      {props.axisNodes && props.axisNodes.length > 0 ? (
        <AxisNodesRow
          axis={props.axis}
          axisNodes={props.axisNodes}
          onSelectAxis={props.onSelectAxis}
        />
      ) : null}
    </>
  );
}

function AngleModeAndFlip(props: {
  readonly angleMode: RevolveAngleMode;
  readonly flip: boolean;
  readonly onAngleMode: (mode: RevolveAngleMode) => void;
  readonly onFlip: () => void;
}): ReactElement {
  return (
    <>
      <div className="revolve-fw">
        <div className="dlg-seg" role="group" aria-label="Angle mode">
          {ANGLE_MODE_OPTIONS.map((opt) => {
            const selected = props.angleMode === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                className={`dlg-seg__opt${selected ? ' dlg-seg__opt--sel' : ''}`}
                aria-pressed={selected}
                data-testid={opt.testId}
                onClick={() => {
                  props.onAngleMode(opt.value);
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>
      {props.angleMode !== 'full' ? (
        <div className="dlg-row">
          <span className="dlg-row__label">Direction</span>
          <button
            type="button"
            className={`dlg-flip${props.flip ? ' dlg-flip--flipped' : ''}`}
            aria-label="Flip revolve direction"
            aria-pressed={props.flip}
            data-tooltip="Flip direction"
            data-testid="revolve-flip"
            onClick={props.onFlip}
          >
            ⇅
          </button>
        </div>
      ) : null}
    </>
  );
}

function AngleSection(props: {
  readonly draft: RevolveDraft;
  readonly editingFieldKey: string | null;
  readonly editingBuffer: string;
  readonly showKeypadButton?: boolean | undefined;
  readonly padVisible?: boolean | undefined;
  readonly dialogRef: React.RefObject<HTMLElement | null>;
  readonly applyDisabled: boolean;
  readonly onApply: () => void;
  readonly onTogglePad?: (() => void) | undefined;
  readonly onOpenField: (key: 'revolve-angle' | 'revolve-angle2') => void;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
  readonly onAngleMode: (mode: RevolveAngleMode) => void;
  readonly onFlip: () => void;
}): ReactElement {
  const angleValue = props.draft.angleMode === 'full' ? 360 : props.draft.angleDeg;
  const openField = (key: string): void => {
    if (key === 'revolve-angle' || key === 'revolve-angle2') props.onOpenField(key);
  };
  return (
    <>
      <DialogNumericRow
        fieldKey="revolve-angle"
        label="Angle"
        testId="revolve-angle"
        inputTestId="revolve-angle-input"
        value={angleValue}
        unit="°"
        precision={0.01}
        fallbackZero={false}
        isEditing={props.editingFieldKey === 'revolve-angle'}
        editingBuffer={props.editingBuffer}
        showKeypadButton={props.showKeypadButton}
        padVisible={props.padVisible}
        dialogRef={props.dialogRef}
        applyDisabled={props.applyDisabled}
        onApply={props.onApply}
        onTogglePad={props.onTogglePad}
        onOpenField={openField}
        onPadKey={props.onPadKey}
        onPadNext={props.onPadNext}
        onPadDone={props.onPadDone}
      />
      {props.draft.angleMode === 'two-sides' ? (
        <DialogNumericRow
          fieldKey="revolve-angle2"
          label="Angle 2"
          testId="revolve-angle2"
          inputTestId="revolve-angle2-input"
          value={props.draft.angle2Deg}
          unit="°"
          precision={0.01}
          fallbackZero
          isEditing={props.editingFieldKey === 'revolve-angle2'}
          editingBuffer={props.editingBuffer}
          showKeypadButton={props.showKeypadButton}
          padVisible={props.padVisible}
          dialogRef={props.dialogRef}
          applyDisabled={props.applyDisabled}
          onApply={props.onApply}
          onTogglePad={props.onTogglePad}
          onOpenField={openField}
          onPadKey={props.onPadKey}
          onPadNext={props.onPadNext}
          onPadDone={props.onPadDone}
        />
      ) : null}
      <AngleModeAndFlip
        angleMode={props.draft.angleMode}
        flip={props.draft.flip}
        onAngleMode={props.onAngleMode}
        onFlip={props.onFlip}
      />
    </>
  );
}

function revolveOpLabel(op: RevolveOperation, nextBodyName: string): string {
  if (op === 'new-body') return `New (${nextBodyName})`;
  if (op === 'join') return 'Join';
  if (op === 'intersect') return 'Intersect';
  return 'Cut';
}

function OperationAndResult(props: {
  readonly draft: RevolveDraft;
  readonly hasExistingBody: boolean;
  readonly estimatedVolumeMm3: number | null;
  readonly previewVolumeMm3: number | null;
  readonly validationError: string | null;
  readonly previewError: string | null;
  readonly planeSummary: string;
  readonly nextBodyName: string;
  readonly onOperation: (op: RevolveOperation) => void;
}): ReactElement {
  const opOptions = [
    { value: 'new-body', label: 'New body', testId: 'revolve-op-new-body', disabled: false },
    { value: 'join', label: 'Join', testId: 'revolve-op-join', disabled: !props.hasExistingBody },
    { value: 'cut', label: 'Cut', testId: 'revolve-op-cut', disabled: !props.hasExistingBody },
    {
      value: 'intersect',
      label: 'Intersect',
      testId: 'revolve-op-intersect',
      disabled: !props.hasExistingBody,
    },
  ] as const;
  const err = props.validationError ?? props.previewError;
  const vol = props.previewVolumeMm3 ?? props.estimatedVolumeMm3;
  const volText = vol !== null ? `${Math.round(vol).toLocaleString('en-US')} mm³` : '—';
  const opLabel = revolveOpLabel(props.draft.operation, props.nextBodyName);
  const { angleMode, angleDeg, angle2Deg } = props.draft;
  const deg =
    angleMode === 'full' ? 360 : angleMode === 'one-side' ? angleDeg : angleDeg + angle2Deg;
  const modeNote = angleMode === 'full' ? 'full revolve' : 'revolve';
  return (
    <>
      <div className="revolve-blk">Operation</div>
      <div className="revolve-fw">
        <div
          className="dlg-seg"
          role="group"
          aria-label="Operation"
          data-testid="revolve-operation"
        >
          {opOptions.map((opt) => {
            const selected = props.draft.operation === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                className={`dlg-seg__opt${selected ? ' dlg-seg__opt--sel' : ''}`}
                aria-pressed={selected}
                disabled={opt.disabled}
                data-testid={opt.testId}
                onClick={() => {
                  props.onOperation(opt.value);
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>
      <div className={`revolve-res${err ? ' revolve-res--warn' : ''}`} data-testid="revolve-result">
        {err ? (
          <span>{err}</span>
        ) : (
          <>
            Body <b>{opLabel}</b> · <b>{deg.toFixed(2)}°</b> {modeNote}
            <br />
            Volume <b>{volText}</b> · {props.planeSummary}
          </>
        )}
      </div>
    </>
  );
}

function RevolveEngineStatus(props: {
  readonly status: RevolvePanelProps['engineStatus'];
  readonly error: string | null | undefined;
  readonly onRetry: (() => void) | undefined;
}): ReactElement | null {
  if (props.status === 'loading' || props.status === 'idle') {
    return (
      <p className="revolve-engine" role="status" data-testid="revolve-engine-status">
        Starting 3D engine…
      </p>
    );
  }
  if (props.status === 'error') {
    return (
      <p
        className="revolve-engine revolve-engine--warn"
        role="alert"
        data-testid="revolve-engine-status"
      >
        {props.error ?? "3D engine couldn't start"}
        {props.onRetry ? (
          <button
            type="button"
            className="revolve-engine__retry"
            data-testid="revolve-engine-retry"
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

/** Main UI v2 Revolve card matching solid-10-revolve-panel (no title heading). */
export function RevolvePanel(props: RevolvePanelProps): ReactElement {
  const dialogRef = useRef<HTMLElement>(null);
  const isDesktopInput = Boolean(props.showKeypadButton);
  useDialogAutoFocus(dialogRef, { trapFocus: isDesktopInput && !props.padVisible });
  const applyDisabled = !props.canApply;
  return (
    <section
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-label="Revolve options"
      className="dlg-card revolve-panel"
      data-testid="revolve-panel"
      onKeyDown={(e) => {
        handleDialogContainerKeyDown(e, applyDisabled, props.onApply);
      }}
    >
      <div className="revolve-ctx">
        <span>{props.contextLabel}</span>
        <span>{props.featureLabel}</span>
      </div>
      <RevolveProfileSection sketchId={props.draft.sketchId} {...props} />
      <AxisSection
        axis={props.draft.axis}
        axisLines={props.axisLines}
        axisNodes={props.axisNodes}
        baseAxes={props.baseAxes}
        onSelectAxis={props.onSelectAxis}
        onCycleAxisLine={props.onCycleAxisLine}
      />
      <AngleSection
        draft={props.draft}
        editingFieldKey={props.editingFieldKey}
        editingBuffer={props.editingBuffer}
        showKeypadButton={props.showKeypadButton}
        padVisible={props.padVisible}
        dialogRef={dialogRef}
        applyDisabled={applyDisabled}
        onApply={props.onApply}
        onTogglePad={props.onTogglePad}
        onOpenField={props.onOpenField}
        onPadKey={props.onPadKey}
        onPadNext={props.onPadNext}
        onPadDone={props.onPadDone}
        onAngleMode={props.onAngleMode}
        onFlip={props.onFlip}
      />
      <OperationAndResult
        draft={props.draft}
        hasExistingBody={props.hasExistingBody}
        estimatedVolumeMm3={props.estimatedVolumeMm3}
        previewVolumeMm3={props.previewVolumeMm3}
        validationError={props.validationError}
        previewError={props.previewError}
        planeSummary={props.planeSummary}
        nextBodyName={props.nextBodyName}
        onOperation={props.onOperation}
      />
      <RevolveEngineStatus
        status={props.engineStatus}
        error={props.engineError}
        onRetry={props.onRetryEngine}
      />
      <DialogActionButtons
        cancelTestId="revolve-cancel"
        applyTestId="revolve-apply"
        applyDisabled={applyDisabled}
        readyGlow={!applyDisabled}
        onCancel={props.onCancel}
        onApply={props.onApply}
      />
    </section>
  );
}
