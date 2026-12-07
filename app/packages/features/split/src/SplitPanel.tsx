import { useRef, type ReactElement, type RefObject } from 'react';
import {
  mmToDisplay,
  type BasePlaneName,
  type DisplayUnit,
  type NodeId,
  type SplitKeep,
} from '@3da/core';
import {
  DialogActionButtons,
  DialogNumericRow,
  DialogSegmentedRow,
  handleDialogContainerKeyDown,
  useDialogAutoFocus,
  type DialogSegmentedOption,
  type NumberPadKey,
} from '@3da/ui';
import './split-panel.css';
import type { SplitToolKind } from './manifest';

export type SplitBodyOption = {
  readonly id: NodeId;
  readonly name: string;
};

export type SplitVolumesSummary = {
  readonly a: number | null;
  readonly b: number | null;
};

export type SplitPanelProps = {
  readonly bodies: readonly SplitBodyOption[];
  readonly bodyId: NodeId;
  readonly toolKind: SplitToolKind;
  readonly plane: BasePlaneName;
  readonly faceLabel: string | null;
  readonly toolBodyId: NodeId | null;
  readonly offsetMm: number;
  readonly keep: SplitKeep;
  readonly volumes: SplitVolumesSummary;
  readonly errorMessage: string | null;
  readonly displayUnit: DisplayUnit;
  readonly displayPrecision?: number | undefined;
  readonly editingFieldKey: string | null;
  readonly editingBuffer: string;
  readonly canApply: boolean;
  /** Re-editing an existing Split: the body and Keep side are fixed, only tool and offset change. */
  readonly editing?: boolean | undefined;
  readonly showKeypadButton?: boolean | undefined;
  readonly padVisible?: boolean | undefined;
  readonly onTogglePad?: (() => void) | undefined;
  readonly onSelectBody: (bodyId: NodeId) => void;
  readonly onToolKind: (toolKind: SplitToolKind) => void;
  readonly onPlane: (plane: BasePlaneName) => void;
  readonly onClearFace: () => void;
  readonly onSelectToolBody: (bodyId: NodeId) => void;
  readonly onKeep: (keep: SplitKeep) => void;
  readonly onOpenField: (key: 'split-offset') => void;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
};

const TOOL_OPTIONS: readonly {
  readonly value: SplitToolKind;
  readonly label: string;
  readonly testId: string;
}[] = [
  { value: 'plane', label: 'Plane', testId: 'split-tool-plane' },
  { value: 'face', label: 'Face', testId: 'split-tool-face' },
  { value: 'body', label: 'Body', testId: 'split-tool-body' },
];

const PLANE_OPTIONS: readonly DialogSegmentedOption[] = [
  { value: 'XY', label: 'XY', testId: 'split-plane-xy' },
  { value: 'XZ', label: 'XZ', testId: 'split-plane-xz' },
  { value: 'YZ', label: 'YZ', testId: 'split-plane-yz' },
];

const KEEP_OPTIONS_PLANE: readonly DialogSegmentedOption[] = [
  { value: 'both', label: 'Both', testId: 'split-keep-both' },
  { value: 'a', label: 'A', testId: 'split-keep-a' },
  { value: 'b', label: 'B', testId: 'split-keep-b' },
];

const KEEP_OPTIONS_BODY: readonly DialogSegmentedOption[] = [
  { value: 'both', label: 'Both', testId: 'split-keep-both' },
  { value: 'a', label: 'Outside', testId: 'split-keep-a' },
  { value: 'b', label: 'Inside', testId: 'split-keep-b' },
];

function keepOptionsFor(
  toolKind: SplitToolKind,
  locked: boolean,
): readonly DialogSegmentedOption[] {
  const base = toolKind === 'body' ? KEEP_OPTIONS_BODY : KEEP_OPTIONS_PLANE;
  if (!locked) return base;
  return base.map((opt) => ({ ...opt, disabled: true, tooltip: 'Keep: fixed after Split' }));
}

function formatVolMm3(volumeMm3: number | null): string {
  if (volumeMm3 === null || !Number.isFinite(volumeMm3)) {
    return '—';
  }
  return `${Math.round(volumeMm3).toLocaleString('en-US')} mm³`;
}

function BodyPickerRow({
  bodies,
  bodyId,
  locked,
  onSelectBody,
}: {
  readonly bodies: readonly SplitBodyOption[];
  readonly bodyId: NodeId;
  readonly locked: boolean;
  readonly onSelectBody: (id: NodeId) => void;
}): ReactElement {
  return (
    <div data-testid="split-body-row">
      <div className="split-blk">Body to split</div>
      <div className="split-body-list" role="group" aria-label="Body to split">
        {bodies.map((body) => {
          const selected = body.id === bodyId;
          return (
            <button
              key={body.id}
              type="button"
              className={`split-pk${selected ? ' split-pk--sel' : ''}`}
              aria-pressed={selected}
              disabled={locked}
              data-testid={`split-body-${body.id}`}
              onClick={() => {
                onSelectBody(body.id);
              }}
            >
              <i className="split-pk__dot" aria-hidden="true" />
              <span>{body.name}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function SplitResultBox({
  toolKind,
  keep,
  volumes,
  errorMessage,
}: {
  readonly toolKind: SplitToolKind;
  readonly keep: SplitKeep;
  readonly volumes: SplitVolumesSummary;
  readonly errorMessage: string | null;
}): ReactElement {
  if (errorMessage) {
    return (
      <div className="split-res split-res--err" role="status" data-testid="split-result">
        {errorMessage}
      </div>
    );
  }
  const outCount = keep === 'both' ? 2 : 1;
  const labelA = toolKind === 'body' ? 'Outside' : 'A';
  const labelB = toolKind === 'body' ? 'Inside' : 'B';
  return (
    <div className="split-res" data-testid="split-result">
      <div>
        Bodies <b>1 → {outCount}</b>
      </div>
      <div>
        {keep !== 'b' ? (
          <>
            <span className="split-vol-a">{labelA}</span> {formatVolMm3(volumes.a)}
          </>
        ) : null}
        {keep === 'both' ? ' · ' : null}
        {keep !== 'a' ? (
          <>
            <span className="split-vol-b">{labelB}</span> {formatVolMm3(volumes.b)}
          </>
        ) : null}
      </div>
    </div>
  );
}

function SplitToolSegRow({
  toolKind,
  onToolKind,
}: {
  readonly toolKind: SplitToolKind;
  readonly onToolKind: (toolKind: SplitToolKind) => void;
}): ReactElement {
  return (
    <div className="split-seg-full">
      <div className="dlg-seg" role="group" aria-label="Splitting tool" data-testid="split-tool">
        {TOOL_OPTIONS.map((opt) => {
          const selected = opt.value === toolKind;
          return (
            <button
              key={opt.value}
              type="button"
              className={`dlg-seg__opt${selected ? ' dlg-seg__opt--sel' : ''}`}
              aria-pressed={selected}
              data-testid={opt.testId}
              onClick={() => {
                onToolKind(opt.value);
              }}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function SplitFacePickerRow({
  faceLabel,
  onClearFace,
}: {
  readonly faceLabel: string | null;
  readonly onClearFace: () => void;
}): ReactElement {
  return (
    <div data-testid="split-face-row">
      <div className="split-blk">Splitting face</div>
      <div className="split-face-chip" data-testid="split-face-value">
        {faceLabel ? (
          <>
            <span className="split-face-chip__txt">{faceLabel}</span>
            <button
              type="button"
              className="split-face-clear"
              data-testid="split-face-clear"
              aria-label="Clear splitting face"
              onClick={onClearFace}
            >
              ×
            </button>
          </>
        ) : (
          <span className="split-empty-hint">Click a planar face on a body</span>
        )}
      </div>
    </div>
  );
}

function SplitToolBodyRow({
  bodies,
  targetBodyId,
  toolBodyId,
  onSelectToolBody,
}: {
  readonly bodies: readonly SplitBodyOption[];
  readonly targetBodyId: NodeId;
  readonly toolBodyId: NodeId | null;
  readonly onSelectToolBody: (bodyId: NodeId) => void;
}): ReactElement {
  const candidates = bodies.filter((b) => b.id !== targetBodyId);
  return (
    <div data-testid="split-tool-body-row">
      <div className="split-blk">Cutting body</div>
      {candidates.length === 0 ? (
        <div className="split-empty-hint">Needs another body to split with</div>
      ) : (
        <div className="split-body-list" role="group" aria-label="Cutting body">
          {candidates.map((body) => {
            const selected = body.id === toolBodyId;
            return (
              <button
                key={body.id}
                type="button"
                className={`split-pk${selected ? ' split-pk--sel' : ''}`}
                aria-pressed={selected}
                data-testid={`split-tool-body-${body.id}`}
                onClick={() => {
                  onSelectToolBody(body.id);
                }}
              >
                <i className="split-pk__dot split-pk__dot--tool" aria-hidden="true" />
                <span>{body.name}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function SplitOffsetRow({
  props,
  dialogRef,
  offsetBtnRef,
  precision,
  applyDisabled,
}: {
  readonly props: SplitPanelProps;
  readonly dialogRef: RefObject<HTMLElement | null>;
  readonly offsetBtnRef: RefObject<HTMLButtonElement | null>;
  readonly precision: number;
  readonly applyDisabled: boolean;
}): ReactElement {
  return (
    <DialogNumericRow
      fieldKey="split-offset"
      label="Offset"
      testId="split-offset"
      inputTestId="split-offset-input"
      buttonRef={offsetBtnRef}
      value={mmToDisplay(props.offsetMm, props.displayUnit)}
      unit={props.displayUnit}
      precision={precision}
      fallbackZero
      isEditing={props.editingFieldKey === 'split-offset'}
      editingBuffer={props.editingBuffer}
      showKeypadButton={props.showKeypadButton}
      padVisible={props.padVisible}
      dialogRef={dialogRef}
      applyDisabled={applyDisabled}
      onApply={props.onApply}
      onTogglePad={props.onTogglePad}
      onOpenField={(key) => {
        if (key === 'split-offset') props.onOpenField(key);
      }}
      onPadKey={props.onPadKey}
      onPadNext={props.onPadNext}
      onPadDone={props.onPadDone}
    />
  );
}

function SplitToolSection({
  props,
  dialogRef,
  offsetBtnRef,
  precision,
  applyDisabled,
}: {
  readonly props: SplitPanelProps;
  readonly dialogRef: RefObject<HTMLElement | null>;
  readonly offsetBtnRef: RefObject<HTMLButtonElement | null>;
  readonly precision: number;
  readonly applyDisabled: boolean;
}): ReactElement {
  return (
    <>
      <div className="split-blk">Splitting tool</div>
      <SplitToolSegRow toolKind={props.toolKind} onToolKind={props.onToolKind} />
      {props.toolKind === 'plane' ? (
        <DialogSegmentedRow
          label="Plane"
          testId="split-plane"
          options={PLANE_OPTIONS}
          selectedValue={props.plane}
          onSelect={(val) => {
            if (val === 'XY' || val === 'XZ' || val === 'YZ') props.onPlane(val);
          }}
        />
      ) : null}
      {props.toolKind === 'face' ? (
        <SplitFacePickerRow faceLabel={props.faceLabel} onClearFace={props.onClearFace} />
      ) : null}
      {props.toolKind === 'body' ? (
        <SplitToolBodyRow
          bodies={props.bodies}
          targetBodyId={props.bodyId}
          toolBodyId={props.toolBodyId}
          onSelectToolBody={props.onSelectToolBody}
        />
      ) : null}
      {props.toolKind !== 'body' ? (
        <SplitOffsetRow
          props={props}
          dialogRef={dialogRef}
          offsetBtnRef={offsetBtnRef}
          precision={precision}
          applyDisabled={applyDisabled}
        />
      ) : null}
    </>
  );
}

/** Floating Split body card matching frame `solid-06-split-body.html` (no heading). */
export function SplitPanel(props: SplitPanelProps): ReactElement {
  const dialogRef = useRef<HTMLElement>(null);
  const offsetBtnRef = useRef<HTMLButtonElement>(null);
  const isDesktopInput = Boolean(props.showKeypadButton);
  useDialogAutoFocus(dialogRef, {
    initialFocusRef: offsetBtnRef,
    trapFocus: isDesktopInput && !props.padVisible,
  });
  const precision = props.displayPrecision ?? 0.01;
  const applyDisabled = !props.canApply;
  let disabledReason = 'OK: plane does not cross the body';
  if (props.errorMessage) {
    disabledReason = `OK: ${props.errorMessage}`;
  } else if (props.toolKind === 'face' && !props.faceLabel) {
    disabledReason = 'OK: click a planar face';
  } else if (props.toolKind === 'body' && !props.toolBodyId) {
    disabledReason = 'OK: pick a cutting body';
  } else if (props.toolKind === 'body') {
    disabledReason = 'OK: tool body does not cross the body';
  }

  return (
    <section
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-label="Split body options"
      className="dlg-card split-panel"
      data-testid="split-panel"
      onKeyDown={(e) => {
        handleDialogContainerKeyDown(e, applyDisabled, props.onApply);
      }}
    >
      <BodyPickerRow
        bodies={props.bodies}
        bodyId={props.bodyId}
        locked={Boolean(props.editing)}
        onSelectBody={props.onSelectBody}
      />
      <SplitToolSection
        props={props}
        dialogRef={dialogRef}
        offsetBtnRef={offsetBtnRef}
        precision={precision}
        applyDisabled={applyDisabled}
      />
      <DialogSegmentedRow
        label="Keep"
        testId="split-keep"
        options={keepOptionsFor(props.toolKind, Boolean(props.editing))}
        selectedValue={props.keep}
        onSelect={(val) => {
          if (val === 'both' || val === 'a' || val === 'b') props.onKeep(val);
        }}
      />
      <SplitResultBox
        toolKind={props.toolKind}
        keep={props.keep}
        volumes={props.volumes}
        errorMessage={props.errorMessage}
      />
      <DialogActionButtons
        cancelTestId="split-cancel"
        applyTestId="split-apply"
        applyDisabled={applyDisabled}
        disabledReason={disabledReason}
        readyGlow={props.canApply}
        onCancel={props.onCancel}
        onApply={props.onApply}
      />
    </section>
  );
}
