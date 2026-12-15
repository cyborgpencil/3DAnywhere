import type { ReactElement } from 'react';
import {
  DEFAULT_BRIDGE_BREAKAWAY_GAP_MM,
  mmToDisplay,
  type BridgeContactEnd,
  type BridgeMode,
  type BridgeSupportDirection,
  type DisplayUnit,
} from '@3da/core';
import { DialogNumericRow, DialogSegmentedRow, type NumberPadKey } from '@3da/ui';
import type { BridgeSelfIntersectionPrompt } from './BridgeSelfIntersectModal';
import type { BridgeDraft, BridgeFieldKey } from './types';

export type SupportHitStatus = {
  readonly state: 'idle' | 'pending' | 'hit' | 'miss';
  readonly label?: string | undefined;
};

const MODE_OPTIONS = [
  { value: 'two-nodes', label: 'Two nodes', testId: 'bridge-mode-two-nodes' },
  { value: 'support', label: 'Support', testId: 'bridge-mode-support' },
] as const;

const DIRECTION_OPTIONS: readonly {
  readonly value: BridgeSupportDirection;
  readonly label: string;
}[] = [
  { value: '-z', label: '−Z (down)' },
  { value: '+z', label: '+Z (up)' },
  { value: '-x', label: '−X' },
  { value: '+x', label: '+X' },
  { value: '-y', label: '−Y' },
  { value: '+y', label: '+Y' },
];

const CONTACT_END_OPTIONS = [
  { value: 'none', label: 'None', testId: 'bridge-contact-none' },
  { value: 'taper', label: 'Taper', testId: 'bridge-contact-taper' },
  { value: 'foot', label: 'Foot', testId: 'bridge-contact-foot' },
] as const;

function BridgeTwoNodesStatusBadges(props: {
  readonly sameBodyDetected: boolean;
  readonly operation: BridgeDraft['operation'];
  readonly sameBodySelfIntersection?: boolean | undefined;
  readonly selfIntersection?: BridgeSelfIntersectionPrompt | null | undefined;
}): ReactElement | null {
  if (!props.sameBodyDetected) return null;
  const info = props.sameBodySelfIntersection ? props.selfIntersection : null;
  const outcomeText = props.operation === 'join' ? 'and will fuse on OK' : 'as a new body on OK';
  return (
    <>
      <div className="bridge-status-pill" data-testid="bridge-same-body-badge">
        <span className="bridge-status-pill__dot" aria-hidden="true" />
        <span>Same body detected</span>
      </div>
      {info ? (
        <div
          className="bridge-status-pill bridge-status-pill--warn"
          role="status"
          data-testid="bridge-self-intersect-badge"
          title={`Bridge path crosses ${info.lengthMm.toFixed(1)} mm of ${info.bodyName} ${outcomeText}`}
        >
          <span className="bridge-status-pill__dot" aria-hidden="true" />
          <span>{`Passes through ${info.bodyName} (${info.lengthMm.toFixed(1)} mm)`}</span>
        </div>
      ) : null}
    </>
  );
}

/** Mode segmented switcher (`Two nodes` | `Support`) and same-body / ray-hit status pill (`bridge-09`, `bridge-10`). */
export function BridgeModeAndStatus(props: {
  readonly draft: BridgeDraft;
  readonly sameBodyDetected: boolean;
  readonly sameBodySelfIntersection?: boolean | undefined;
  readonly selfIntersection?: BridgeSelfIntersectionPrompt | null | undefined;
  readonly supportHitStatus?: SupportHitStatus | undefined;
  readonly onUpdateDraft: (patch: Partial<BridgeDraft>) => void;
}): ReactElement {
  const {
    draft,
    sameBodyDetected,
    sameBodySelfIntersection,
    selfIntersection,
    supportHitStatus,
    onUpdateDraft,
  } = props;
  const hitState = supportHitStatus?.state ?? 'idle';
  return (
    <>
      <DialogSegmentedRow
        label="Mode"
        testId="bridge-mode"
        selectedValue={draft.mode}
        options={MODE_OPTIONS}
        onSelect={(v) => {
          const nextMode = v as BridgeMode;
          onUpdateDraft({
            mode: nextMode,
            activeSlot: 0,
            nodeALabel:
              draft.nodeA !== null
                ? draft.nodeALabel
                : nextMode === 'support'
                  ? 'Pick overhang node'
                  : 'Pick node 1',
            ...(nextMode === 'support' && !draft.operationTouchedByUser && draft.breakawayGapMm > 0
              ? { operation: 'new-body', operationAuto: true }
              : {}),
          });
        }}
      />
      {draft.mode === 'two-nodes' ? (
        <BridgeTwoNodesStatusBadges
          sameBodyDetected={sameBodyDetected}
          operation={draft.operation}
          sameBodySelfIntersection={sameBodySelfIntersection}
          selfIntersection={selfIntersection}
        />
      ) : null}
      {draft.mode === 'support' && hitState === 'hit' ? (
        <div className="bridge-status-pill" data-testid="bridge-support-hit-badge">
          <span className="bridge-status-pill__dot" aria-hidden="true" />
          <span>{supportHitStatus?.label ?? 'Hits body'}</span>
        </div>
      ) : null}
      {draft.mode === 'support' && hitState === 'pending' ? (
        <div
          className="bridge-status-pill bridge-status-pill--pending"
          data-testid="bridge-support-hit-badge"
        >
          <span className="bridge-status-pill__dot" aria-hidden="true" />
          <span>{supportHitStatus?.label ?? 'Casting support ray…'}</span>
        </div>
      ) : null}
      {draft.mode === 'support' && hitState === 'miss' ? (
        <div className="bridge-warn" role="status" data-testid="bridge-support-miss-badge">
          {supportHitStatus?.label ?? 'No face hit along direction'}
        </div>
      ) : null}
    </>
  );
}

function BridgeDirectionSelect(props: {
  readonly direction: BridgeSupportDirection;
  readonly onChange: (direction: BridgeSupportDirection) => void;
}): ReactElement {
  return (
    <div className="dlg-row">
      <label className="dlg-row__label" htmlFor="bridge-support-direction">
        Direction
      </label>
      <select
        id="bridge-support-direction"
        data-testid="bridge-support-direction"
        className="bridge-select"
        value={props.direction}
        onChange={(e) => {
          props.onChange(e.target.value as BridgeSupportDirection);
        }}
      >
        {DIRECTION_OPTIONS.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
}

function BridgeBreakawayToggle(props: {
  readonly draft: BridgeDraft;
  readonly onUpdateDraft: (patch: Partial<BridgeDraft>) => void;
}): ReactElement {
  const breakawayOn = props.draft.breakawayGapMm > 0;
  return (
    <>
      <label className="bridge-breakaway-row">
        <input
          type="checkbox"
          data-testid="bridge-breakaway-toggle"
          checked={breakawayOn}
          onChange={(e) => {
            const checked = e.target.checked;
            props.onUpdateDraft({
              breakawayGapMm: checked ? DEFAULT_BRIDGE_BREAKAWAY_GAP_MM : 0,
              ...(!props.draft.operationTouchedByUser
                ? { operation: checked ? 'new-body' : 'join', operationAuto: true }
                : {}),
            });
          }}
        />
        <span>{breakawayOn ? 'Breakaway (separate body)' : 'Fused (0 mm)'}</span>
      </label>
      <div className="bridge-support-tip" data-testid="bridge-support-array-tip">
        For multiple supports, use Pattern on a breakaway support body.
      </div>
    </>
  );
}

/** Support-only controls: Direction dropdown, Contact end (`None` | `Taper` | `Foot`), Breakaway toggle, Contact gap (`bridge-10`, `bridge-11`). */
export function BridgeSupportOptions(props: {
  readonly draft: BridgeDraft;
  readonly displayUnit: DisplayUnit;
  readonly precision: number;
  readonly editingFieldKey: string | null;
  readonly editingBuffer: string;
  readonly showKeypadButton?: boolean | undefined;
  readonly padVisible?: boolean | undefined;
  readonly dialogRef: React.RefObject<HTMLElement | null>;
  readonly applyDisabled: boolean;
  readonly onApply: () => void;
  readonly onTogglePad?: (() => void) | undefined;
  readonly onOpenField: (key: BridgeFieldKey) => void;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
  readonly onUpdateDraft: (patch: Partial<BridgeDraft>) => void;
}): ReactElement {
  const { draft, displayUnit, onUpdateDraft } = props;
  return (
    <>
      <BridgeDirectionSelect
        direction={draft.direction}
        onChange={(direction) => {
          onUpdateDraft({ direction });
        }}
      />
      <DialogSegmentedRow
        label="Contact end"
        testId="bridge-contact-end"
        selectedValue={draft.contactEnd}
        options={CONTACT_END_OPTIONS}
        onSelect={(v) => {
          onUpdateDraft({ contactEnd: v as BridgeContactEnd });
        }}
      />
      <DialogNumericRow
        fieldKey="bridge-gap"
        label="Contact gap"
        testId="bridge-gap"
        inputTestId="bridge-gap-input"
        value={mmToDisplay(draft.breakawayGapMm, displayUnit)}
        unit={displayUnit}
        precision={props.precision}
        fallbackZero
        isEditing={props.editingFieldKey === 'bridge-gap'}
        editingBuffer={props.editingBuffer}
        showKeypadButton={props.showKeypadButton}
        padVisible={props.padVisible}
        dialogRef={props.dialogRef}
        applyDisabled={props.applyDisabled}
        onApply={props.onApply}
        onTogglePad={props.onTogglePad}
        onOpenField={(k) => {
          props.onOpenField(k as BridgeFieldKey);
        }}
        onPadKey={props.onPadKey}
        onPadNext={props.onPadNext}
        onPadDone={props.onPadDone}
      />
      <BridgeBreakawayToggle draft={draft} onUpdateDraft={onUpdateDraft} />
    </>
  );
}
