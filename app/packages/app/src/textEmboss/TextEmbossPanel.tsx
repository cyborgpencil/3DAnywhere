import { useRef, type ReactElement } from 'react';
import { displayToMm, mmToDisplay, type DisplayUnit } from '@3da/core';
import {
  DialogActionButtons,
  DialogSegmentedRow,
  handleDialogContainerKeyDown,
  useDialogAutoFocus,
} from '@3da/ui';
import type { TextAlign, TextEmbossMode } from './textEmbossFeature';
import './textEmboss.css';

export type TextEmbossDraft = {
  readonly context: 'sketch' | 'part';
  readonly text: string;
  readonly mode: TextEmbossMode;
  readonly depthMm: number;
  readonly heightMm: number;
  readonly strokeWidthMm: number;
  readonly spacingMm: number;
  readonly align: TextAlign;
  readonly xMm: number;
  readonly yMm: number;
  readonly angleDeg: number;
};

export type TextEmbossPanelProps = {
  readonly draft: TextEmbossDraft;
  readonly displayUnit: DisplayUnit;
  readonly loopCount: number;
  readonly exceededCap: boolean;
  readonly faceLabel: string | null;
  readonly hasFaceTarget: boolean;
  readonly onChange: (patch: Partial<TextEmbossDraft>) => void;
  readonly onUseSelectedFace?: (() => void) | undefined;
  readonly onApply: () => void;
  readonly onCancel: () => void;
};

function fmtVal(rawMm: number, unit: 'length' | 'deg', displayUnit: DisplayUnit): number {
  if (!Number.isFinite(rawMm)) return 0;
  if (unit === 'deg') return Math.round(rawMm * 100) / 100;
  const converted = mmToDisplay(rawMm, displayUnit);
  const factor = displayUnit === 'in' ? 1000 : 100;
  return Math.round(converted * factor) / factor;
}

function TextNumRow(props: {
  readonly id: string;
  readonly label: string;
  readonly valueMm: number;
  readonly unit: 'length' | 'deg';
  readonly displayUnit: DisplayUnit;
  readonly minMm?: number | undefined;
  readonly stepMm?: number | undefined;
  readonly onChangeMm: (nextMm: number) => void;
}): ReactElement {
  const step = props.unit === 'deg' ? 5 : props.displayUnit === 'in' ? 0.02 : (props.stepMm ?? 0.5);
  const minVal =
    props.minMm === undefined
      ? undefined
      : props.unit === 'deg'
        ? props.minMm
        : fmtVal(props.minMm, 'length', props.displayUnit);
  return (
    <div className="dlg-row">
      <label className="dlg-row__label" htmlFor={props.id}>
        {props.label}
      </label>
      <div className="dlg-row__ctrl">
        <div className="dlg-field">
          <input
            id={props.id}
            type="number"
            className="text-emboss-num-input"
            step={step}
            min={minVal}
            value={fmtVal(props.valueMm, props.unit, props.displayUnit)}
            data-testid={props.id}
            onChange={(e) => {
              const next = e.currentTarget.valueAsNumber;
              if (!Number.isFinite(next)) return;
              props.onChangeMm(
                props.unit === 'length' ? displayToMm(next, props.displayUnit) : next,
              );
            }}
          />
          <span className="dlg-field__unit">{props.unit === 'deg' ? '°' : props.displayUnit}</span>
        </div>
      </div>
    </div>
  );
}

function resolveDisabledReason(
  draft: TextEmbossDraft,
  exceededCap: boolean,
  hasFaceTarget: boolean,
): string | undefined {
  if (draft.text.trim().length === 0) return 'Enter text first.';
  if (exceededCap) return 'Text is too detailed (>12,000 segments). Shorten text or widen stroke.';
  if (
    draft.context === 'part' &&
    (draft.mode === 'emboss' || draft.mode === 'deboss') &&
    !hasFaceTarget
  ) {
    return 'Select a planar face on a solid body first.';
  }
  return undefined;
}

function TextPlacementFields(props: {
  readonly draft: TextEmbossDraft;
  readonly displayUnit: DisplayUnit;
  readonly faceLabel: string | null;
  readonly onChange: (patch: Partial<TextEmbossDraft>) => void;
  readonly onUseSelectedFace?: (() => void) | undefined;
}): ReactElement {
  const { draft, displayUnit, faceLabel, onChange, onUseSelectedFace } = props;
  return (
    <>
      <DialogSegmentedRow
        label="Align"
        testId="text-emboss-align"
        selectedValue={draft.align}
        options={[
          { value: 'left', label: 'Left', testId: 'text-emboss-align-left' },
          { value: 'center', label: 'Center', testId: 'text-emboss-align-center' },
          { value: 'right', label: 'Right', testId: 'text-emboss-align-right' },
        ]}
        onSelect={(val) => {
          onChange({ align: val as TextAlign });
        }}
      />
      <TextNumRow
        id="text-emboss-x"
        label="X"
        valueMm={draft.xMm}
        unit="length"
        displayUnit={displayUnit}
        stepMm={1}
        onChangeMm={(xMm) => {
          onChange({ xMm });
        }}
      />
      <TextNumRow
        id="text-emboss-y"
        label="Y"
        valueMm={draft.yMm}
        unit="length"
        displayUnit={displayUnit}
        stepMm={1}
        onChangeMm={(yMm) => {
          onChange({ yMm });
        }}
      />
      <TextNumRow
        id="text-emboss-angle"
        label="Angle"
        valueMm={draft.angleDeg}
        unit="deg"
        displayUnit={displayUnit}
        onChangeMm={(angleDeg) => {
          onChange({ angleDeg });
        }}
      />
      {draft.context === 'part' && (draft.mode === 'emboss' || draft.mode === 'deboss') ? (
        <div className="text-emboss-face-box">
          <span
            className={`text-emboss-face-label${faceLabel ? '' : ' text-emboss-face-label--empty'}`}
            data-testid="text-emboss-face-label"
          >
            {faceLabel ?? 'No planar face selected'}
          </span>
          {onUseSelectedFace ? (
            <button
              type="button"
              className="text-emboss-face-btn"
              data-testid="text-emboss-use-face"
              onClick={onUseSelectedFace}
            >
              Use face
            </button>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

const TYPO_NUM_FIELDS: readonly {
  readonly key: 'heightMm' | 'strokeWidthMm' | 'spacingMm';
  readonly id: string;
  readonly label: string;
  readonly minMm: number;
  readonly stepMm: number;
}[] = [
  { key: 'heightMm', id: 'text-emboss-height', label: 'Height', minMm: 1, stepMm: 1 },
  { key: 'strokeWidthMm', id: 'text-emboss-stroke', label: 'Stroke', minMm: 0.4, stepMm: 0.2 },
  { key: 'spacingMm', id: 'text-emboss-spacing', label: 'Spacing', minMm: 0, stepMm: 0.2 },
];

function TextTypographyFields(props: {
  readonly draft: TextEmbossDraft;
  readonly displayUnit: DisplayUnit;
  readonly onChange: (patch: Partial<TextEmbossDraft>) => void;
}): ReactElement {
  const { draft, displayUnit, onChange } = props;
  const modeOptions =
    draft.context === 'sketch'
      ? [
          { value: 'sketch', label: 'Sketch', testId: 'text-emboss-mode-sketch' },
          { value: 'emboss', label: 'Emboss', testId: 'text-emboss-mode-emboss' },
          { value: 'deboss', label: 'Deboss', testId: 'text-emboss-mode-deboss' },
          { value: 'new-body', label: 'New', testId: 'text-emboss-mode-new-body' },
        ]
      : [
          { value: 'emboss', label: 'Emboss', testId: 'text-emboss-mode-emboss' },
          { value: 'deboss', label: 'Deboss', testId: 'text-emboss-mode-deboss' },
          { value: 'new-body', label: 'New', testId: 'text-emboss-mode-new-body' },
        ];
  return (
    <>
      <DialogSegmentedRow
        label="Mode"
        testId="text-emboss-mode"
        selectedValue={draft.mode}
        options={modeOptions}
        onSelect={(val) => {
          onChange({ mode: val as TextEmbossMode });
        }}
      />
      {draft.mode !== 'sketch' ? (
        <TextNumRow
          id="text-emboss-depth"
          label="Depth"
          valueMm={draft.depthMm}
          unit="length"
          displayUnit={displayUnit}
          minMm={0.1}
          stepMm={0.2}
          onChangeMm={(depthMm) => {
            onChange({ depthMm });
          }}
        />
      ) : null}
      {TYPO_NUM_FIELDS.map((row) => (
        <TextNumRow
          key={row.id}
          id={row.id}
          label={row.label}
          valueMm={draft[row.key]}
          unit="length"
          displayUnit={displayUnit}
          minMm={row.minMm}
          stepMm={row.stepMm}
          onChangeMm={(val) => {
            onChange({ [row.key]: val });
          }}
        />
      ))}
    </>
  );
}

/** Floating panel for 3D Text / Emboss & Deboss (sketch outlines or planar-face boss/cut). */
export function TextEmbossPanel(props: TextEmbossPanelProps): ReactElement {
  const { draft, displayUnit, loopCount, exceededCap, faceLabel, hasFaceTarget } = props;
  const dialogRef = useRef<HTMLElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  useDialogAutoFocus(dialogRef, { initialFocusRef: inputRef, onEscape: props.onCancel });

  const disabledReason = resolveDisabledReason(draft, exceededCap, hasFaceTarget);
  const applyDisabled = disabledReason !== undefined;
  return (
    <section
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-label="3D Text and Emboss"
      className="dlg-card text-emboss-panel"
      data-testid="text-emboss-panel"
      onKeyDown={(e) => {
        handleDialogContainerKeyDown(e, applyDisabled, props.onApply);
      }}
    >
      <div className="text-emboss-panel__hdr">
        <span className="text-emboss-panel__title">Text / Emboss</span>
        <span className="text-emboss-panel__meta" data-testid="text-emboss-loop-count">
          {exceededCap
            ? 'Too detailed'
            : `${String(loopCount)} ${loopCount === 1 ? 'loop' : 'loops'}`}
        </span>
      </div>
      <div className="dlg-row">
        <label className="dlg-row__label" htmlFor="text-emboss-input">
          Text
        </label>
        <div className="dlg-row__ctrl" style={{ flex: 1 }}>
          <input
            ref={inputRef}
            id="text-emboss-input"
            type="text"
            maxLength={48}
            className="text-emboss-text-input"
            data-testid="text-emboss-input"
            value={draft.text}
            placeholder="Part text"
            onChange={(e) => {
              props.onChange({ text: e.currentTarget.value });
            }}
          />
        </div>
      </div>
      <TextTypographyFields draft={draft} displayUnit={displayUnit} onChange={props.onChange} />
      <TextPlacementFields
        draft={draft}
        displayUnit={displayUnit}
        faceLabel={faceLabel}
        onChange={props.onChange}
        onUseSelectedFace={props.onUseSelectedFace}
      />
      <DialogActionButtons
        onCancel={props.onCancel}
        onApply={props.onApply}
        applyDisabled={applyDisabled}
        disabledReason={disabledReason}
        applyLabel="Apply"
        cancelTestId="text-emboss-cancel"
        applyTestId="text-emboss-apply"
      />
    </section>
  );
}
