import { useEffect, useRef, useState, type KeyboardEvent, type ReactElement } from 'react';
import type { BooleanOperation, NodeId } from '@3da/core';
import {
  DialogActionButtons,
  DialogSegmentedRow,
  handleDialogContainerKeyDown,
  useDialogAutoFocus,
} from '@3da/ui';
import type {
  BooleanBodyOption,
  BooleanDraft,
  BooleanPickSlot,
  BooleanPreviewStats,
} from './applyBoolean';
import './booleanPanel.css';

export type BooleanPanelProps = {
  readonly contextName: string;
  readonly featureLabel: string;
  readonly draft: BooleanDraft;
  readonly bodies: readonly BooleanBodyOption[];
  readonly activePickSlot: BooleanPickSlot;
  readonly previewStats: BooleanPreviewStats;
  readonly canApply: boolean;
  readonly isDesktopInput: boolean;
  readonly onOperation: (op: BooleanOperation) => void;
  readonly onClearTarget: () => void;
  readonly onRemoveTool: (bodyId: NodeId) => void;
  readonly onSetPickSlot: (slot: BooleanPickSlot) => void;
  readonly onKeepTools: (keep: boolean) => void;
  readonly onClearanceMm?: ((clearanceMm: number) => void) | undefined;
  readonly isHybrid?: boolean | undefined;
  readonly onApply: () => void;
  readonly onCancel: () => void;
};

const OPERATION_OPTIONS: readonly {
  readonly value: BooleanOperation;
  readonly label: string;
  readonly testId: string;
}[] = [
  { value: 'union', label: 'Union', testId: 'boolean-op-union' },
  { value: 'subtract', label: 'Subtract', testId: 'boolean-op-subtract' },
  { value: 'intersect', label: 'Intersect', testId: 'boolean-op-intersect' },
];

const KEEP_OPTIONS = [
  { value: 'off', label: 'Off', testId: 'boolean-keep-off' },
  { value: 'on', label: 'On', testId: 'boolean-keep-on' },
] as const;

function formatVolume(mm3: number): string {
  return Math.round(mm3).toLocaleString('en-US');
}

function bodyKindTag(bodies: readonly BooleanBodyOption[], id: NodeId): string | null {
  const kind = bodies.find((body) => body.featureId === id)?.bodyKind;
  if (kind === 'mesh') return 'Mesh';
  if (kind === 'scan') return 'Scan';
  return null;
}

function ClearanceInputRow(props: {
  readonly value: number;
  readonly onCommit: (val: number) => void;
}): ReactElement {
  const [draft, setDraft] = useState(() => String(props.value));
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (!focused) setDraft(String(props.value));
  }, [props.value, focused]);
  const commit = (): void => {
    const parsed = Number(draft.trim());
    if (!Number.isFinite(parsed) || draft.trim() === '') {
      setDraft(String(props.value));
      return;
    }
    const clamped = Math.min(10, Math.max(0, parsed));
    setDraft(String(clamped));
    if (clamped !== props.value) props.onCommit(clamped);
  };
  return (
    <label className="bool-clearance">
      <span>Clearance (mm)</span>
      <input
        type="text"
        inputMode="decimal"
        aria-label="Clearance cut offset mm"
        data-testid="boolean-clearance-input"
        className="bool-clearance__input"
        value={draft}
        onFocus={() => {
          setFocused(true);
        }}
        onChange={(e) => {
          setDraft(e.target.value);
        }}
        onBlur={() => {
          setFocused(false);
          commit();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            e.stopPropagation();
            commit();
          }
        }}
      />
    </label>
  );
}

function OperationRow(props: {
  readonly operation: BooleanOperation;
  readonly onOperation: (op: BooleanOperation) => void;
}): ReactElement {
  return (
    <div
      className="dlg-seg bool-seg-fw"
      role="group"
      aria-label="Operation"
      data-testid="boolean-operation"
    >
      {OPERATION_OPTIONS.map((opt) => {
        const selected = props.operation === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            className={`dlg-seg__opt${selected ? ' dlg-seg__opt--sel' : ''}`}
            aria-pressed={selected}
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
  );
}

function bodyName(bodies: readonly BooleanBodyOption[], id: NodeId): string {
  return bodies.find((body) => body.featureId === id)?.name ?? id;
}

function TargetRow(props: {
  readonly targetBodyId: NodeId | null;
  readonly bodies: readonly BooleanBodyOption[];
  readonly active: boolean;
  readonly onClearTarget: () => void;
  readonly onActivatePick: () => void;
}): ReactElement {
  return (
    <>
      <div className="bool-blk">Target body</div>
      <div className="bool-chips">
        {props.targetBodyId ? (
          <span className="bool-pk" data-testid="boolean-target-chip">
            <i className="bool-pk__dot bool-pk__dot--target" aria-hidden="true" />
            <span>{bodyName(props.bodies, props.targetBodyId)}</span>
            {bodyKindTag(props.bodies, props.targetBodyId) ? (
              <span className="bool-pk__tag">{bodyKindTag(props.bodies, props.targetBodyId)}</span>
            ) : null}
            <button
              type="button"
              className="bool-pk__rm"
              aria-label="Remove target body"
              data-testid="boolean-target-clear"
              onClick={props.onClearTarget}
            >
              ✕
            </button>
          </span>
        ) : (
          <button
            type="button"
            className={`bool-pk__add${props.active ? ' bool-pk__add--active' : ''}`}
            data-testid="boolean-pick-target"
            onClick={props.onActivatePick}
          >
            + pick target
          </button>
        )}
      </div>
    </>
  );
}

function ToolRow(props: {
  readonly draft: BooleanDraft;
  readonly bodies: readonly BooleanBodyOption[];
  readonly active: boolean;
  readonly onRemoveTool: (bodyId: NodeId) => void;
  readonly onActivatePick: () => void;
}): ReactElement {
  const hasMore = props.bodies.some(
    (b) =>
      b.featureId !== props.draft.targetBodyId && !props.draft.toolBodyIds.includes(b.featureId),
  );
  return (
    <>
      <div className="bool-blk">Tool bodies</div>
      <div className="bool-chips">
        {props.draft.toolBodyIds.map((toolId) => (
          <span className="bool-pk" key={toolId} data-testid={`boolean-tool-chip-${toolId}`}>
            <i className="bool-pk__dot bool-pk__dot--tool" aria-hidden="true" />
            <span>{bodyName(props.bodies, toolId)}</span>
            {bodyKindTag(props.bodies, toolId) ? (
              <span className="bool-pk__tag">{bodyKindTag(props.bodies, toolId)}</span>
            ) : null}
            <button
              type="button"
              className="bool-pk__rm"
              aria-label={`Remove ${bodyName(props.bodies, toolId)}`}
              data-testid={`boolean-tool-remove-${toolId}`}
              onClick={() => {
                props.onRemoveTool(toolId);
              }}
            >
              ✕
            </button>
          </span>
        ))}
        {hasMore ? (
          <button
            type="button"
            className={`bool-pk__add${props.active ? ' bool-pk__add--active' : ''}`}
            data-testid="boolean-pick-tool"
            onClick={props.onActivatePick}
          >
            {props.draft.toolBodyIds.length > 0 ? '+ pick another' : '+ pick tool'}
          </button>
        ) : null}
      </div>
    </>
  );
}

function ResultSummary({ stats }: { readonly stats: BooleanPreviewStats }): ReactElement {
  const showVol = stats.volumeBeforeMm3 !== null && stats.volumeAfterMm3 !== null;
  const warnTone = stats.status === 'warning' || stats.status === 'error';
  return (
    <div className="bool-res" data-testid="boolean-result">
      <div>
        Bodies{' '}
        <b>
          {stats.bodyCountBefore} → {stats.bodyCountAfter}
        </b>
        {showVol ? (
          <>
            {' '}
            · Volume{' '}
            <b>
              {formatVolume(stats.volumeBeforeMm3)} → {formatVolume(stats.volumeAfterMm3)} mm³
            </b>
          </>
        ) : null}
      </div>
      {stats.message ? (
        <div className={`bool-res__note${warnTone ? ' bool-res__note--warn' : ''}`}>
          {stats.message}
        </div>
      ) : null}
    </div>
  );
}

function handleBooleanPanelKeyDown(
  e: KeyboardEvent<HTMLElement>,
  applyDisabled: boolean,
  onApply: () => void,
): void {
  if (e.key === 'Enter' && e.target instanceof HTMLButtonElement) {
    // Segmented options use Space/click to toggle; Enter submits the dialog once valid.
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

function BooleanPanelOptions(props: BooleanPanelProps): ReactElement {
  return (
    <>
      <OperationRow operation={props.draft.operation} onOperation={props.onOperation} />
      <TargetRow
        targetBodyId={props.draft.targetBodyId}
        bodies={props.bodies}
        active={props.activePickSlot === 'target'}
        onClearTarget={props.onClearTarget}
        onActivatePick={() => {
          props.onSetPickSlot('target');
        }}
      />
      <ToolRow
        draft={props.draft}
        bodies={props.bodies}
        active={props.activePickSlot === 'tool'}
        onRemoveTool={props.onRemoveTool}
        onActivatePick={() => {
          props.onSetPickSlot('tool');
        }}
      />
      {props.draft.operation === 'subtract' && props.onClearanceMm ? (
        <ClearanceInputRow value={props.draft.clearanceMm ?? 0} onCommit={props.onClearanceMm} />
      ) : null}
      <DialogSegmentedRow
        label="Keep tools"
        testId="boolean-keep-tools"
        options={KEEP_OPTIONS}
        selectedValue={props.draft.keepTools ? 'on' : 'off'}
        onSelect={(val) => {
          props.onKeepTools(val === 'on');
        }}
      />
      {props.isHybrid ? (
        <div className="bool-hybrid-notice" data-testid="boolean-hybrid-notice">
          Hybrid Boolean: output will be a Mesh-only body (export as STL or 3MF).
        </div>
      ) : null}
    </>
  );
}

/** Floating Part-mode Boolean card matching design/solid-tools/mockups/solid-02 (no title heading). */
export function BooleanPanel(props: BooleanPanelProps): ReactElement {
  const dialogRef = useRef<HTMLElement>(null);
  useDialogAutoFocus(dialogRef, {
    initialFocusRef: dialogRef,
    trapFocus: props.isDesktopInput,
    onEscape: props.onCancel,
  });
  const pickKey = `${props.draft.targetBodyId ?? ''}|${props.draft.toolBodyIds.join(',')}`;
  useEffect(() => {
    const el = dialogRef.current;
    if (props.isDesktopInput && el && !el.contains(document.activeElement)) {
      el.focus({ preventScroll: true });
    }
  }, [pickKey, props.isDesktopInput]);
  const applyDisabled = !props.canApply;
  const disabledTooltip =
    props.previewStats.status === 'error' && props.previewStats.message
      ? props.previewStats.message
      : 'OK: pick target and tool bodies';

  return (
    <section
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-label="Boolean options"
      className="dlg-card boolean-panel"
      data-testid="boolean-panel"
      onKeyDown={(e) => {
        handleBooleanPanelKeyDown(e, applyDisabled, props.onApply);
      }}
    >
      <div className="bool-ctx">
        <span>
          {props.contextName} · {props.bodies.length} bodies
        </span>
        <span>{props.featureLabel}</span>
      </div>
      <BooleanPanelOptions {...props} />
      <ResultSummary stats={props.previewStats} />
      <DialogActionButtons
        cancelTestId="boolean-cancel"
        applyTestId="boolean-apply"
        applyDisabled={applyDisabled}
        disabledTooltip={disabledTooltip}
        readyGlow={props.canApply}
        onCancel={props.onCancel}
        onApply={props.onApply}
      />
    </section>
  );
}
