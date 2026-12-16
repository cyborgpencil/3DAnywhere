import { useRef, useState, type ReactElement, type RefObject } from 'react';
import { mmToDisplay, type DisplayUnit, type HoleType } from '@3da/core';
import {
  DialogActionButtons,
  OptionHelpPopover,
  handleDialogContainerKeyDown,
  useDialogAutoFocus,
  type NumberPadKey,
} from '@3da/ui';
import {
  HolePrimaryRows,
  holeNumericRow,
  resolveHoleHelpEntry,
  type SharedFieldHandlers,
} from './HolePanelSections';
import { HoleReferenceRows } from './HoleReferenceSections';
import { HoleThreadRows } from './HoleThreadSections';
import { formatHoleSummary } from './holePlaneMath';
import { holeSpacingWarning } from './holeReferenceMath';
import { defaultHoleThreadDraft, resolveHoleThreadSpec } from './holeThreadResolve';
import type { HoleDraft, HoleFieldKey, HoleThreadDraft } from './types';
import './hole-panel.css';

export type HolePanelProps = {
  readonly draft: HoleDraft;
  readonly displayUnit: DisplayUnit;
  readonly displayPrecision?: number | undefined;
  readonly editingFieldKey: string | null;
  readonly editingBuffer: string;
  readonly selectedPointIndex: number | null;
  readonly canApply: boolean;
  readonly disabledReason?: string | undefined;
  readonly contextLabel: string;
  readonly featureLabel: string;
  readonly showKeypadButton?: boolean | undefined;
  readonly padVisible?: boolean | undefined;
  readonly onTogglePad?: (() => void) | undefined;
  readonly onOpenField: (key: HoleFieldKey) => void;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
  readonly onTypeChange: (value: HoleType) => void;
  readonly onDepthModeChange: (value: 'through' | 'distance') => void;
  readonly onSelectPoint: (index: number | null) => void;
  readonly onRemovePoint: (index: number) => void;
  readonly onTogglePickReference?: (() => void) | undefined;
  readonly onClearReference?: (() => void) | undefined;
  readonly onFlipReference?: (() => void) | undefined;
  readonly onTogglePickReference2?: (() => void) | undefined;
  readonly onClearReference2?: (() => void) | undefined;
  readonly onFlipReference2?: (() => void) | undefined;
  readonly onThreadChange?: ((nextThread: HoleThreadDraft) => void) | undefined;
  readonly onApply: () => void;
  readonly onCancel: () => void;
};

function HolePointsRow({
  draft,
  selectedPointIndex,
  onSelectPoint,
  onRemovePoint,
}: {
  readonly draft: HoleDraft;
  readonly selectedPointIndex: number | null;
  readonly onSelectPoint: (index: number | null) => void;
  readonly onRemovePoint: (index: number) => void;
}): ReactElement {
  return (
    <div className="dlg-row">
      <span className="dlg-row__label">Points</span>
      <div className="hole-points" data-testid="hole-points-list">
        {draft.pointsMm.map((_, index) => {
          const selected = selectedPointIndex === index;
          return (
            <span
              key={index}
              className={`hole-pk${selected ? ' hole-pk--sel' : ''}`}
              data-testid={`hole-point-chip-${String(index)}`}
            >
              <i className="hole-pk__dot" aria-hidden="true" />
              <button
                type="button"
                className="hole-pk__pick"
                aria-pressed={selected}
                onClick={() => {
                  onSelectPoint(selected ? null : index);
                }}
              >
                {`Point ${String(index + 1)}`}
              </button>
              <button
                type="button"
                className="hole-pk__rm"
                aria-label={`Remove Point ${String(index + 1)}`}
                data-testid={`hole-point-remove-${String(index)}`}
                onClick={() => {
                  onRemovePoint(index);
                }}
              >
                ✕
              </button>
            </span>
          );
        })}
        <span className="hole-pk hole-pk--add">+ click face</span>
      </div>
    </div>
  );
}

function HoleResultBox({
  draft,
  displayUnit,
  precision,
  disabledReason,
}: {
  readonly draft: HoleDraft;
  readonly displayUnit: DisplayUnit;
  readonly precision: number;
  readonly disabledReason?: string | undefined;
}): ReactElement {
  const count = draft.pointsMm.length;
  const spec = formatHoleSummary(draft, displayUnit, precision);
  const faceText = draft.faceLabel || 'planar face';
  const isWarn = disabledReason !== undefined && count > 0;
  return (
    <div className={`hole-res${isWarn ? ' hole-res--warn' : ''}`} data-testid="hole-result">
      {count === 0 ? (
        <>Hover and click any face to place holes · {spec}</>
      ) : (
        <>
          Holes <b>{String(count)}</b> on <b>{faceText}</b> · {spec}
          <br />
          {isWarn
            ? disabledReason
            : 'Drag hole or click to move; choose Select Reference for offset.'}
        </>
      )}
    </div>
  );
}

function HolePointCoordRows({
  selectedPoint,
  shared,
}: {
  readonly selectedPoint: { readonly x: number; readonly y: number } | undefined;
  readonly shared: SharedFieldHandlers;
}): ReactElement | null {
  if (!selectedPoint) return null;
  return (
    <>
      {holeNumericRow(shared, {
        fieldKey: 'hole-pt-x',
        label: 'Point X',
        testId: 'hole-pt-x',
        inputTestId: 'hole-pt-x-input',
        value: mmToDisplay(selectedPoint.x, shared.displayUnit),
        unit: shared.displayUnit,
      })}
      {holeNumericRow(shared, {
        fieldKey: 'hole-pt-y',
        label: 'Point Y',
        testId: 'hole-pt-y',
        inputTestId: 'hole-pt-y-input',
        value: mmToDisplay(selectedPoint.y, shared.displayUnit),
        unit: shared.displayUnit,
      })}
    </>
  );
}

function createHoleSharedHandlers(
  props: HolePanelProps,
  precision: number,
  dialogRef: RefObject<HTMLElement | null>,
  applyDisabled: boolean,
  helpActiveKey: string | null,
  onToggleHelp: (key: string) => void,
): SharedFieldHandlers {
  return {
    displayUnit: props.displayUnit,
    precision,
    editingFieldKey: props.editingFieldKey,
    editingBuffer: props.editingBuffer,
    showKeypadButton: props.showKeypadButton,
    padVisible: props.padVisible,
    dialogRef,
    applyDisabled,
    helpActiveKey,
    onToggleHelp,
    onApply: props.onApply,
    onTogglePad: props.onTogglePad,
    onOpenField: props.onOpenField,
    onPadKey: props.onPadKey,
    onPadNext: props.onPadNext,
    onPadDone: props.onPadDone,
  };
}

function HolePanelTopChrome({
  contextLabel,
  featureLabel,
  helpActiveKey,
  displayUnit,
  onDismissHelp,
}: {
  readonly contextLabel: string;
  readonly featureLabel: string;
  readonly helpActiveKey: string | null;
  readonly displayUnit: DisplayUnit;
  readonly onDismissHelp: () => void;
}): ReactElement {
  return (
    <>
      <div className="hole-ctx">
        <span>{contextLabel}</span>
        <span>{featureLabel}</span>
      </div>
      <OptionHelpPopover
        entry={resolveHoleHelpEntry(helpActiveKey, displayUnit)}
        onDismiss={onDismissHelp}
      />
    </>
  );
}

function HolePanelFooterChrome({
  draft,
  displayUnit,
  precision,
  spacingWarn,
  canApply,
  disabledReason,
  onCancel,
  onApply,
}: {
  readonly draft: HoleDraft;
  readonly displayUnit: DisplayUnit;
  readonly precision: number;
  readonly spacingWarn: string | null;
  readonly canApply: boolean;
  readonly disabledReason?: string | undefined;
  readonly onCancel: () => void;
  readonly onApply: () => void;
}): ReactElement {
  return (
    <>
      {spacingWarn ? (
        <div className="hole-warn-box" role="status" data-testid="hole-spacing-warning">
          {spacingWarn}
        </div>
      ) : null}
      <HoleResultBox
        draft={draft}
        displayUnit={displayUnit}
        precision={precision}
        disabledReason={disabledReason}
      />
      <DialogActionButtons
        cancelTestId="hole-cancel"
        applyTestId="hole-apply"
        applyDisabled={!canApply}
        disabledReason={disabledReason ?? 'Hover and click a face to place a hole'}
        readyGlow={canApply}
        onCancel={onCancel}
        onApply={onApply}
      />
    </>
  );
}

function applyThreadTypeSelection(
  props: HolePanelProps,
  holeType: HolePanelProps['draft']['holeType'],
): void {
  if (holeType === 'threaded' || holeType === 'external-thread') {
    const cur = props.draft.thread ?? defaultHoleThreadDraft();
    const resolved = resolveHoleThreadSpec(cur, holeType);
    props.onThreadChange?.({
      ...cur,
      ...(holeType === 'threaded' && cur.cylinderAxis ? { cylinderAxis: null } : {}),
      resolvedSpec: resolved.spec,
    });
  }
  props.onTypeChange(holeType);
}

function applyThreadDraftPatch(
  props: HolePanelProps,
  patch: Partial<NonNullable<HolePanelProps['draft']['thread']>>,
): void {
  const cur = props.draft.thread ?? defaultHoleThreadDraft();
  const merged = { ...cur, ...patch };
  const mode = props.draft.holeType === 'external-thread' ? 'external-thread' : 'threaded';
  const resolved = resolveHoleThreadSpec(merged, mode);
  props.onThreadChange?.({ ...merged, resolvedSpec: resolved.spec });
}

function HolePointPlacementFields({
  props,
  shared,
  selectedPoint,
}: {
  readonly props: HolePanelProps;
  readonly shared: ReturnType<typeof createHoleSharedHandlers>;
  readonly selectedPoint: HolePanelProps['draft']['pointsMm'][number] | undefined;
}): ReactElement | null {
  if (props.draft.holeType === 'external-thread') return null;
  return (
    <>
      <HolePointsRow
        draft={props.draft}
        selectedPointIndex={props.selectedPointIndex}
        onSelectPoint={props.onSelectPoint}
        onRemovePoint={props.onRemovePoint}
      />
      <HoleReferenceRows
        draft={props.draft}
        shared={shared}
        onTogglePickReference={props.onTogglePickReference}
        onClearReference={props.onClearReference}
        onFlipReference={props.onFlipReference}
        onTogglePickReference2={props.onTogglePickReference2}
        onClearReference2={props.onClearReference2}
        onFlipReference2={props.onFlipReference2}
      />
      <HolePointCoordRows selectedPoint={selectedPoint} shared={shared} />
    </>
  );
}

/** Main UI v2 floating Hole card matching solid-09-hole-panel.html and param-interactive-02. */
export function HolePanel(props: HolePanelProps): ReactElement {
  const dialogRef = useRef<HTMLElement>(null);
  useDialogAutoFocus(dialogRef, {
    trapFocus: Boolean(props.showKeypadButton) && !props.padVisible,
  });
  const precision = props.displayPrecision ?? 0.01;
  const applyDisabled = !props.canApply;
  const [helpActiveKey, setHelpActiveKey] = useState<string | null>(null);
  const onToggleHelp = (key: string): void => {
    setHelpActiveKey((prev) => (prev === key ? null : key));
  };
  const shared = createHoleSharedHandlers(
    props,
    precision,
    dialogRef,
    applyDisabled,
    helpActiveKey,
    onToggleHelp,
  );
  const selectedPoint =
    props.selectedPointIndex !== null ? props.draft.pointsMm[props.selectedPointIndex] : undefined;
  const spacingWarn = holeSpacingWarning(props.draft, props.displayUnit, precision);

  return (
    <section
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-label={`${props.featureLabel} options`}
      className="dlg-card hole-panel"
      data-testid="hole-panel"
      onKeyDown={(e) => {
        handleDialogContainerKeyDown(e, applyDisabled, props.onApply);
      }}
    >
      <HolePanelTopChrome
        contextLabel={props.contextLabel}
        featureLabel={props.featureLabel}
        helpActiveKey={helpActiveKey}
        displayUnit={props.displayUnit}
        onDismissHelp={() => {
          setHelpActiveKey(null);
        }}
      />
      <HolePrimaryRows
        draft={props.draft}
        shared={shared}
        onTypeChange={(holeType) => {
          applyThreadTypeSelection(props, holeType);
        }}
        onDepthModeChange={props.onDepthModeChange}
      />
      {props.onThreadChange ? (
        <HoleThreadRows
          draft={props.draft}
          shared={shared}
          onThreadChange={(patch) => {
            applyThreadDraftPatch(props, patch);
          }}
        />
      ) : null}
      <HolePointPlacementFields props={props} shared={shared} selectedPoint={selectedPoint} />
      <HolePanelFooterChrome
        draft={props.draft}
        displayUnit={props.displayUnit}
        precision={precision}
        spacingWarn={spacingWarn}
        canApply={props.canApply}
        disabledReason={props.disabledReason}
        onCancel={props.onCancel}
        onApply={props.onApply}
      />
    </section>
  );
}
