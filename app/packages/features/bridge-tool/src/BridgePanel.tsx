import { useRef, type ReactElement, type RefObject } from 'react';
import { mmToDisplay, type BridgeOperation, type DisplayUnit } from '@3da/core';
import {
  DialogActionButtons,
  DialogNumericRow,
  DialogSegmentedRow,
  handleDialogContainerKeyDown,
  useDialogAutoFocus,
  type NumberPadKey,
} from '@3da/ui';
import {
  BridgeSelfIntersectModal,
  type BridgeSelfIntersectionPrompt,
} from './BridgeSelfIntersectModal';
import {
  BridgeModeAndStatus,
  BridgeSupportOptions,
  type SupportHitStatus,
} from './BridgeSupportControls';
import type { BridgeDraft, BridgeFieldKey, BridgeProfileKind, BridgeSketchOption } from './types';
import './bridge-panel.css';

export type BridgePanelProps = {
  readonly draft: BridgeDraft;
  readonly featureLabel: string;
  readonly displayUnit: DisplayUnit;
  readonly displayPrecision: number;
  readonly closedSketches: readonly BridgeSketchOption[];
  readonly canJoin: boolean;
  readonly targetBodyCount?: number | undefined;
  readonly joinDisabledReason?: string | undefined;
  readonly canApply: boolean;
  readonly disabledReason?: string | undefined;
  readonly editingFieldKey: string | null;
  readonly editingBuffer: string;
  readonly showKeypadButton?: boolean | undefined;
  readonly padVisible?: boolean | undefined;
  readonly bridgeSupportEnabled?: boolean | undefined;
  readonly sameBodyDetected?: boolean | undefined;
  readonly sameBodySelfIntersection?: boolean | undefined;
  readonly supportHitStatus?: SupportHitStatus | undefined;
  readonly selfIntersection?: BridgeSelfIntersectionPrompt | null | undefined;
  readonly selfIntersectConfirmOpen?: boolean | undefined;
  readonly onConfirmKeep?: (() => void) | undefined;
  readonly onConfirmFlipDirection?: (() => void) | undefined;
  readonly onConfirmCancel?: (() => void) | undefined;
  readonly onTogglePad?: (() => void) | undefined;
  readonly onOpenField: (key: BridgeFieldKey) => void;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
  readonly onUpdateDraft: (patch: Partial<BridgeDraft>) => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
};

const PROFILE_OPTIONS = [
  { value: 'rect', label: 'Rectangle', testId: 'bridge-profile-rect' },
  { value: 'round', label: 'Round', testId: 'bridge-profile-round' },
  { value: 'sketch', label: 'Sketch', testId: 'bridge-profile-sketch' },
] as const;

type SharedNumeric = {
  readonly precision: number;
  readonly editingFieldKey: string | null;
  readonly editingBuffer: string;
  readonly showKeypadButton?: boolean | undefined;
  readonly padVisible?: boolean | undefined;
  readonly dialogRef: RefObject<HTMLElement | null>;
  readonly applyDisabled: boolean;
  readonly onApply: () => void;
  readonly onTogglePad?: (() => void) | undefined;
  readonly onOpenField: (key: BridgeFieldKey) => void;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
};

function renderNumericRow(
  shared: SharedNumeric,
  key: BridgeFieldKey,
  label: string,
  value: number,
  unit: string,
): ReactElement {
  return (
    <DialogNumericRow
      fieldKey={key}
      label={label}
      testId={key}
      inputTestId={`${key}-input`}
      value={value}
      unit={unit}
      precision={key === 'bridge-rotate' ? 0.1 : shared.precision}
      fallbackZero={key === 'bridge-rotate'}
      isEditing={shared.editingFieldKey === key}
      editingBuffer={shared.editingBuffer}
      showKeypadButton={shared.showKeypadButton}
      padVisible={shared.padVisible}
      dialogRef={shared.dialogRef}
      applyDisabled={shared.applyDisabled}
      onApply={shared.onApply}
      onTogglePad={shared.onTogglePad}
      onOpenField={(k) => {
        shared.onOpenField(k as BridgeFieldKey);
      }}
      onPadKey={shared.onPadKey}
      onPadNext={shared.onPadNext}
      onPadDone={shared.onPadDone}
    />
  );
}

function BridgeNodeChips(props: {
  readonly draft: BridgeDraft;
  readonly singleSlot: boolean;
  readonly onUpdateDraft: (patch: Partial<BridgeDraft>) => void;
}): ReactElement {
  const { draft, singleSlot, onUpdateDraft } = props;
  const items = singleSlot
    ? ([{ slot: 0, ref: draft.nodeA, label: draft.nodeALabel }] as const)
    : ([
        { slot: 0, ref: draft.nodeA, label: draft.nodeALabel },
        { slot: 1, ref: draft.nodeB, label: draft.nodeBLabel },
      ] as const);
  return (
    <div className="bridge-nodes">
      {items.map((item) => (
        <div
          key={item.slot}
          className={`bridge-node-chip${draft.activeSlot === item.slot ? ' bridge-node-chip--active' : ''}`}
          data-testid={`bridge-node-chip-${String(item.slot)}`}
        >
          <button
            type="button"
            className="bridge-node-chip__pick"
            aria-pressed={draft.activeSlot === item.slot}
            onClick={() => {
              onUpdateDraft({ activeSlot: item.slot });
            }}
          >
            {item.label}
          </button>
          {item.ref ? (
            <button
              type="button"
              className="bridge-node-chip__rm"
              aria-label={`Clear node ${String(item.slot + 1)}`}
              onClick={() => {
                onUpdateDraft(
                  item.slot === 0
                    ? {
                        nodeA: null,
                        nodeALabel: singleSlot ? 'Pick overhang node' : 'Pick node 1',
                        activeSlot: 0,
                      }
                    : { nodeB: null, nodeBLabel: 'Pick node 2', activeSlot: 1 },
                );
              }}
            >
              ×
            </button>
          ) : null}
        </div>
      ))}
    </div>
  );
}

function BridgeProfileInputs(props: {
  readonly draft: BridgeDraft;
  readonly displayUnit: DisplayUnit;
  readonly closedSketches: readonly BridgeSketchOption[];
  readonly shared: SharedNumeric;
  readonly onUpdateDraft: (patch: Partial<BridgeDraft>) => void;
}): ReactElement {
  const { draft, displayUnit, shared } = props;
  if (draft.profileKind === 'rect') {
    return (
      <>
        {renderNumericRow(
          shared,
          'bridge-width',
          'Width',
          mmToDisplay(draft.widthMm, displayUnit),
          displayUnit,
        )}
        {renderNumericRow(
          shared,
          'bridge-thickness',
          'Thickness',
          mmToDisplay(draft.thicknessMm, displayUnit),
          displayUnit,
        )}
      </>
    );
  }
  if (draft.profileKind === 'round') {
    return renderNumericRow(
      shared,
      'bridge-diameter',
      'Diameter',
      mmToDisplay(draft.diameterMm, displayUnit),
      displayUnit,
    );
  }
  return (
    <div className="dlg-row">
      <label className="dlg-row__label" htmlFor="bridge-sketch-select">
        Sketch
      </label>
      <select
        id="bridge-sketch-select"
        data-testid="bridge-sketch-select"
        className="bridge-select"
        value={draft.customSketchId ?? ''}
        onChange={(e) => {
          props.onUpdateDraft({ customSketchId: e.target.value || null });
        }}
      >
        <option value="">
          {props.closedSketches.length === 0 ? 'No closed sketch' : 'Pick sketch…'}
        </option>
        {props.closedSketches.map((sk) => (
          <option key={sk.id} value={sk.id}>
            {sk.name}
          </option>
        ))}
      </select>
    </div>
  );
}

function BridgeResultRadios(props: {
  readonly operation: BridgeOperation | null;
  readonly canJoin: boolean;
  readonly bridgeSupportEnabled: boolean;
  readonly targetBodyCount: number;
  readonly joinAutoLabel: boolean;
  readonly joinDisabledReason?: string | undefined;
  readonly onSelect: (operation: BridgeOperation) => void;
}): ReactElement {
  const joinText = props.joinAutoLabel
    ? 'Join (auto)'
    : props.bridgeSupportEnabled && props.targetBodyCount === 1
      ? 'Join'
      : 'Join both bodies';
  return (
    <div className="bridge-radios" role="radiogroup" aria-label="Bridge result">
      <label className="bridge-radio">
        <input
          type="radio"
          name="bridge-result"
          checked={props.operation === 'new-body'}
          data-testid="bridge-result-new"
          onChange={() => {
            props.onSelect('new-body');
          }}
        />
        <span>New body</span>
      </label>
      <label
        className={`bridge-radio${props.canJoin ? '' : ' bridge-radio--disabled'}`}
        title={!props.canJoin ? props.joinDisabledReason : undefined}
      >
        <input
          type="radio"
          name="bridge-result"
          disabled={!props.canJoin}
          checked={props.operation === 'join'}
          data-testid="bridge-result-join"
          onChange={() => {
            props.onSelect('join');
          }}
        />
        <span>
          {joinText}
          {!props.canJoin && props.joinDisabledReason ? ` (${props.joinDisabledReason})` : ''}
        </span>
      </label>
    </div>
  );
}

function BridgePanelHeader(props: {
  readonly featureLabel: string;
  readonly warningMessage?: string | undefined;
}): ReactElement {
  return (
    <>
      <div className="bridge-head">
        <span>Bridge</span>
        <span className="bridge-head__tag">{props.featureLabel}</span>
      </div>
      {props.warningMessage ? (
        <div className="bridge-warn" role="status" data-testid="bridge-warning-banner">
          {props.warningMessage}
        </div>
      ) : null}
    </>
  );
}

type BridgeResultSectionProps = {
  readonly draft: BridgeDraft;
  readonly shared: SharedNumeric;
  readonly closedSketches: readonly BridgeSketchOption[];
  readonly displayUnit: DisplayUnit;
  readonly canJoin: boolean;
  readonly targetBodyCount: number;
  readonly bridgeSupportEnabled: boolean;
  readonly sameBodyDetected: boolean;
  readonly joinDisabledReason?: string | undefined;
  readonly onUpdateDraft: (patch: Partial<BridgeDraft>) => void;
};

function BridgeResultSection(props: BridgeResultSectionProps): ReactElement {
  const { draft, shared, bridgeSupportEnabled, sameBodyDetected } = props;
  const isSupport = bridgeSupportEnabled && draft.mode === 'support';
  const joinAutoLabel = bridgeSupportEnabled && (sameBodyDetected || isSupport);
  return (
    <>
      <DialogSegmentedRow
        label="Profile"
        testId="bridge-profile"
        selectedValue={draft.profileKind}
        options={PROFILE_OPTIONS}
        onSelect={(v) => {
          props.onUpdateDraft({
            profileKind: v as BridgeProfileKind,
            ...(v === 'sketch' && !draft.customSketchId && props.closedSketches[0]
              ? { customSketchId: props.closedSketches[0].id }
              : {}),
          });
        }}
      />
      <BridgeProfileInputs
        draft={draft}
        displayUnit={props.displayUnit}
        closedSketches={props.closedSketches}
        shared={shared}
        onUpdateDraft={props.onUpdateDraft}
      />
      {renderNumericRow(shared, 'bridge-rotate', 'Rotate', draft.rotationDeg, '°')}
      {isSupport ? (
        <BridgeSupportOptions
          {...shared}
          draft={draft}
          displayUnit={props.displayUnit}
          precision={shared.precision}
          applyDisabled={shared.applyDisabled}
          onUpdateDraft={props.onUpdateDraft}
        />
      ) : (
        <div className="dlg-row">
          <span className="dlg-row__label">Ends</span>
          <span className="bridge-readonly" data-testid="bridge-ends-readonly">
            {bridgeSupportEnabled ? 'Flush' : 'Flush (v1 only)'}
          </span>
        </div>
      )}
      <div className="dlg-row">
        <span className="dlg-row__label">Result</span>
      </div>
      <BridgeResultRadios
        operation={draft.operation}
        canJoin={props.canJoin}
        bridgeSupportEnabled={bridgeSupportEnabled}
        targetBodyCount={props.targetBodyCount}
        joinAutoLabel={joinAutoLabel}
        joinDisabledReason={props.joinDisabledReason}
        onSelect={(operation) => {
          props.onUpdateDraft({ operation, operationAuto: false, operationTouchedByUser: true });
        }}
      />
    </>
  );
}

function buildSharedNumeric(
  props: BridgePanelProps,
  dialogRef: RefObject<HTMLDivElement | null>,
): SharedNumeric {
  return {
    precision: props.displayPrecision,
    editingFieldKey: props.editingFieldKey,
    editingBuffer: props.editingBuffer,
    showKeypadButton: props.showKeypadButton,
    padVisible: props.padVisible,
    dialogRef,
    applyDisabled: !props.canApply,
    onApply: props.onApply,
    onTogglePad: props.onTogglePad,
    onOpenField: props.onOpenField,
    onPadKey: props.onPadKey,
    onPadNext: props.onPadNext,
    onPadDone: props.onPadDone,
  };
}

function renderBridgeSelfIntersectModal(props: BridgePanelProps): ReactElement | null {
  if (
    !props.bridgeSupportEnabled ||
    !props.selfIntersectConfirmOpen ||
    !props.selfIntersection ||
    props.sameBodySelfIntersection
  ) {
    return null;
  }
  return (
    <BridgeSelfIntersectModal
      info={props.selfIntersection}
      mode={props.draft.mode}
      onKeep={() => {
        props.onConfirmKeep?.();
      }}
      onFlipDirection={() => {
        props.onConfirmFlipDirection?.();
      }}
      onCancel={() => {
        props.onConfirmCancel?.();
      }}
    />
  );
}

/** Floating desktop / bottom-sheet Bridge panel (`bridge-03`, `bridge-07`, `bridge-09..12`). */
export function BridgePanel(props: BridgePanelProps): ReactElement {
  const { draft, displayUnit } = props;
  const dialogRef = useRef<HTMLDivElement>(null);
  const supportEnabled = Boolean(props.bridgeSupportEnabled);
  const sameBodyDetected = Boolean(props.sameBodyDetected);
  useDialogAutoFocus(dialogRef, {
    active: !props.selfIntersectConfirmOpen,
    trapFocus:
      Boolean(props.showKeypadButton) && !props.padVisible && !props.selfIntersectConfirmOpen,
  });
  const shared = buildSharedNumeric(props, dialogRef);

  return (
    <>
      <div
        ref={dialogRef}
        className="dlg-card bridge-panel"
        role="dialog"
        aria-label="Bridge"
        data-testid="bridge-panel"
        tabIndex={-1}
        onKeyDown={(e) => {
          if (props.selfIntersectConfirmOpen) return;
          if (e.key === 'Escape') {
            e.stopPropagation();
            props.onCancel();
            return;
          }
          handleDialogContainerKeyDown(e, !props.canApply, props.onApply);
        }}
      >
        <BridgePanelHeader
          featureLabel={props.featureLabel}
          warningMessage={draft.warningMessage}
        />
        {supportEnabled ? (
          <BridgeModeAndStatus
            draft={draft}
            sameBodyDetected={sameBodyDetected}
            sameBodySelfIntersection={Boolean(props.sameBodySelfIntersection)}
            selfIntersection={props.selfIntersection}
            supportHitStatus={props.supportHitStatus}
            onUpdateDraft={props.onUpdateDraft}
          />
        ) : null}
        <BridgeNodeChips
          draft={draft}
          singleSlot={supportEnabled && draft.mode === 'support'}
          onUpdateDraft={props.onUpdateDraft}
        />
        <BridgeResultSection
          draft={draft}
          shared={shared}
          closedSketches={props.closedSketches}
          displayUnit={displayUnit}
          canJoin={props.canJoin}
          targetBodyCount={props.targetBodyCount ?? 0}
          bridgeSupportEnabled={supportEnabled}
          sameBodyDetected={sameBodyDetected}
          joinDisabledReason={props.joinDisabledReason}
          onUpdateDraft={props.onUpdateDraft}
        />
        <DialogActionButtons
          applyDisabled={!props.canApply}
          disabledReason={props.disabledReason}
          applyTestId="bridge-ok"
          cancelTestId="bridge-cancel"
          onApply={props.onApply}
          onCancel={props.onCancel}
        />
      </div>
      {renderBridgeSelfIntersectModal(props)}
    </>
  );
}
