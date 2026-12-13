import type { ReactElement } from 'react';
import { mmToDisplay } from '@3da/core';
import { OptionHelpBadge } from '@3da/ui';
import { holeNumericRow, type SharedFieldHandlers } from './HolePanelSections';
import type { HoleDraft } from './types';

function HoleReferenceChip({
  label,
  chipTestId = 'hole-ref-chip',
  clearTestId = 'hole-ref-clear',
  accentR2 = false,
  onClearReference,
}: {
  readonly label: string;
  readonly chipTestId?: string | undefined;
  readonly clearTestId?: string | undefined;
  readonly accentR2?: boolean | undefined;
  readonly onClearReference?: (() => void) | undefined;
}): ReactElement {
  return (
    <span
      className={`hole-pk hole-pk--sel hole-ref-chip${accentR2 ? ' hole-ref-chip--r2' : ''}`}
      data-testid={chipTestId}
    >
      <i className="hole-pk__dot" aria-hidden="true" />
      <span className="hole-ref-chip__label">{label}</span>
      {onClearReference ? (
        <button
          type="button"
          className="hole-pk__rm"
          aria-label="Clear reference"
          data-testid={clearTestId}
          onPointerDown={(e) => {
            e.preventDefault();
          }}
          onClick={onClearReference}
        >
          ✕
        </button>
      ) : null}
    </span>
  );
}

function HoleRef1Row({
  draft,
  shared,
  onTogglePickReference,
  onClearReference,
  onFlipReference,
}: {
  readonly draft: HoleDraft;
  readonly shared: SharedFieldHandlers;
  readonly onTogglePickReference?: (() => void) | undefined;
  readonly onClearReference?: (() => void) | undefined;
  readonly onFlipReference?: (() => void) | undefined;
}): ReactElement {
  const picking1 = Boolean(draft.referencePicking) && (draft.referencePickSlot ?? 1) === 1;
  const ref = draft.reference ?? null;
  const refHelp =
    'Click an edge, planar face, vertex, hole center, body, or Outliner item to measure hole offset from it (Esc exits pick mode).';
  return (
    <div className="dlg-row" data-tooltip={refHelp}>
      <span className="dlg-row__label dlg-row__label--with-help">
        <span>Reference</span>
        <OptionHelpBadge
          label="Reference"
          helpText={refHelp}
          active={shared.helpActiveKey === 'hole-ref'}
          testId="hole-help-ref"
          onToggle={() => {
            shared.onToggleHelp('hole-ref');
          }}
        />
      </span>
      <div className="hole-ref-ctl">
        {ref ? <HoleReferenceChip label={ref.label} onClearReference={onClearReference} /> : null}
        {onTogglePickReference ? (
          <button
            type="button"
            className={`hole-ref-btn${picking1 ? ' hole-ref-btn--on' : ''}`}
            aria-pressed={picking1}
            data-tooltip={refHelp}
            data-testid="hole-pick-ref"
            onPointerDown={(e) => {
              e.preventDefault();
            }}
            onClick={onTogglePickReference}
          >
            {picking1 ? 'Pick reference…' : ref ? 'Re-pick' : 'Select Reference'}
          </button>
        ) : null}
        {ref && onFlipReference ? (
          <button
            type="button"
            className={`hole-ref-btn hole-flip-btn${ref.normalSign === -1 ? ' hole-ref-btn--on' : ''}`}
            aria-pressed={ref.normalSign === -1}
            data-tooltip="Flip offset side across the reference"
            data-testid="hole-ref-flip"
            onPointerDown={(e) => {
              e.preventDefault();
            }}
            onClick={onFlipReference}
          >
            ⇄ Flip side
          </button>
        ) : null}
      </div>
    </div>
  );
}

function HoleRef2Section({
  draft,
  shared,
  onTogglePickReference2,
  onClearReference2,
  onFlipReference2,
}: {
  readonly draft: HoleDraft;
  readonly shared: SharedFieldHandlers;
  readonly onTogglePickReference2: () => void;
  readonly onClearReference2?: (() => void) | undefined;
  readonly onFlipReference2?: (() => void) | undefined;
}): ReactElement {
  const picking2 = Boolean(draft.referencePicking) && draft.referencePickSlot === 2;
  const ref2 = draft.reference2 ?? null;
  const offset2Mm = draft.reference2OffsetMm ?? 12;
  return (
    <>
      <div
        className="dlg-row"
        data-tooltip="Optional 2nd reference to lock 2D position on the face"
      >
        <span className="dlg-row__label">2nd Ref</span>
        <div className="hole-ref-ctl">
          {ref2 ? (
            <HoleReferenceChip
              label={ref2.label}
              chipTestId="hole-ref2-chip"
              clearTestId="hole-ref2-clear"
              accentR2
              onClearReference={onClearReference2}
            />
          ) : null}
          <button
            type="button"
            className={`hole-ref-btn${picking2 ? ' hole-ref-btn--on' : ''}`}
            aria-pressed={picking2}
            data-testid="hole-add-ref2"
            onPointerDown={(e) => {
              e.preventDefault();
            }}
            onClick={onTogglePickReference2}
          >
            {picking2 ? 'Pick 2nd ref…' : ref2 ? 'Re-pick' : '+ 2nd Reference'}
          </button>
          {ref2 && onFlipReference2 ? (
            <button
              type="button"
              className={`hole-ref-btn hole-flip-btn${ref2.normalSign === -1 ? ' hole-ref-btn--on' : ''}`}
              aria-pressed={ref2.normalSign === -1}
              data-testid="hole-ref2-flip"
              onPointerDown={(e) => {
                e.preventDefault();
              }}
              onClick={onFlipReference2}
            >
              ⇄ Flip side
            </button>
          ) : null}
        </div>
      </div>
      {ref2
        ? holeNumericRow(shared, {
            fieldKey: 'hole-ref2-offset',
            label: '2nd Offset',
            helpText: `Center-to-reference distance from 2nd reference in ${shared.displayUnit}.`,
            testId: 'hole-ref2-offset',
            inputTestId: 'hole-ref2-offset-input',
            value: mmToDisplay(offset2Mm, shared.displayUnit),
            unit: shared.displayUnit,
          })
        : null}
      {draft.reference2Error ? (
        <div className="hole-warn-box" role="status" data-testid="hole-ref2-error">
          {draft.reference2Error}
        </div>
      ) : null}
    </>
  );
}

/** Reference 1, Flip side, optional 2nd Reference, and center-to-reference Offset controls. */
export function HoleReferenceRows(props: {
  readonly draft: HoleDraft;
  readonly shared: SharedFieldHandlers;
  readonly onTogglePickReference?: (() => void) | undefined;
  readonly onClearReference?: (() => void) | undefined;
  readonly onFlipReference?: (() => void) | undefined;
  readonly onTogglePickReference2?: (() => void) | undefined;
  readonly onClearReference2?: (() => void) | undefined;
  readonly onFlipReference2?: (() => void) | undefined;
}): ReactElement {
  const { draft, shared } = props;
  const ref = draft.reference ?? null;
  const ref2 = draft.reference2 ?? null;
  const offsetMm = draft.referenceOffsetMm ?? 12;
  const offsetYMm = draft.referenceOffsetYMm ?? 0;
  const offsetHelp = `Center-to-reference distance from picked reference (default 2× Ø) in ${shared.displayUnit}.`;
  return (
    <>
      <HoleRef1Row
        draft={draft}
        shared={shared}
        onTogglePickReference={props.onTogglePickReference}
        onClearReference={props.onClearReference}
        onFlipReference={props.onFlipReference}
      />
      {holeNumericRow(shared, {
        fieldKey: 'hole-ref-offset',
        label: !ref || ref.kind === 'edge' || ref.kind === 'face' || !ref2 ? 'Offset' : 'Offset X',
        helpText: offsetHelp,
        testId: 'hole-ref-offset',
        inputTestId: 'hole-ref-offset-input',
        value: mmToDisplay(offsetMm, shared.displayUnit),
        unit: shared.displayUnit,
      })}
      {ref && !ref2 && ref.kind !== 'edge' && ref.kind !== 'face' && ref.kind !== 'hole-center'
        ? holeNumericRow(shared, {
            fieldKey: 'hole-ref-offset-y',
            label: 'Offset Y',
            helpText: `Vertical center-to-reference offset from the picked point or object in ${shared.displayUnit}.`,
            testId: 'hole-ref-offset-y',
            inputTestId: 'hole-ref-offset-y-input',
            value: mmToDisplay(offsetYMm, shared.displayUnit),
            unit: shared.displayUnit,
          })
        : null}
      {ref && props.onTogglePickReference2 ? (
        <HoleRef2Section
          draft={draft}
          shared={shared}
          onTogglePickReference2={props.onTogglePickReference2}
          onClearReference2={props.onClearReference2}
          onFlipReference2={props.onFlipReference2}
        />
      ) : null}
    </>
  );
}
