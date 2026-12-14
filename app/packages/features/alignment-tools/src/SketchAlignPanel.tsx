import { useEffect, useState, type ReactElement } from 'react';
import { displayToMm, mmToDisplay, parseLengthInput, type DisplayUnit } from '@3da/core';
import type { SketchAlignAnchor } from './sketchAlignMath';
import './alignPanel.css';

const ANCHORS: readonly { readonly id: SketchAlignAnchor; readonly label: string }[] = [
  { id: 'bottom', label: 'Bottom' },
  { id: 'top', label: 'Top' },
  { id: 'left', label: 'Left' },
  { id: 'right', label: 'Right' },
  { id: 'center', label: 'Center' },
];

export type SketchAlignPanelProps = {
  readonly open: boolean;
  readonly pickingSlot: 'from' | 'to';
  readonly fromLabel: string | null;
  readonly toLabel: string | null;
  readonly showAnchors: boolean;
  readonly activeAnchor: SketchAlignAnchor | null;
  readonly hint: string | null;
  readonly summary: string | null;
  readonly canApply: boolean;
  readonly offsetMm: number;
  readonly displayUnit: DisplayUnit;
  readonly onSelectSlot: (slot: 'from' | 'to') => void;
  readonly onSelectAnchor: (anchor: SketchAlignAnchor) => void;
  readonly onOffsetMm: (offsetMm: number) => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
};

function SlotButton(props: {
  readonly testId: string;
  readonly kicker: string;
  readonly value: string;
  readonly picking: boolean;
  readonly tip: string;
  readonly onClick: () => void;
}): ReactElement {
  return (
    <button
      type="button"
      data-testid={props.testId}
      data-tooltip={props.tip}
      className={`align-slot${props.picking ? ' align-slot--pick' : ''}`}
      onClick={props.onClick}
    >
      <span className="align-slot-kicker">{props.kicker}</span>
      <span className="align-slot-value">{props.value}</span>
    </button>
  );
}

function AnchorChips(props: {
  readonly active: SketchAlignAnchor | null;
  readonly onSelect: (anchor: SketchAlignAnchor) => void;
}): ReactElement {
  return (
    <div
      className="align-seg"
      style={{ flexWrap: 'wrap' }}
      role="group"
      aria-label="Circle to edge"
    >
      {ANCHORS.map((anchor) => (
        <button
          key={anchor.id}
          type="button"
          data-testid={`align-quad-${anchor.id}`}
          data-tooltip={
            anchor.id === 'center'
              ? 'Move the center onto the edge'
              : `Move the ${anchor.label.toLowerCase()} of the circle onto the edge`
          }
          className={`align-chip${props.active === anchor.id ? ' align-chip--on' : ''}`}
          onClick={() => {
            props.onSelect(anchor.id);
          }}
        >
          {anchor.label}
        </button>
      ))}
    </div>
  );
}

function OffsetField(props: {
  readonly offsetMm: number;
  readonly displayUnit: DisplayUnit;
  readonly onOffsetMm: (offsetMm: number) => void;
}): ReactElement {
  const unit = props.displayUnit === 'in' ? 'in' : 'mm';
  const [text, setText] = useState('0');
  useEffect(() => {
    const shown = mmToDisplay(props.offsetMm, props.displayUnit);
    setText(String(Math.round(shown * 1000) / 1000));
  }, [props.offsetMm, props.displayUnit]);
  const commit = (raw: string): void => {
    setText(raw);
    const num = Number(raw);
    if (raw.trim() !== '' && Number.isFinite(num)) {
      props.onOffsetMm(displayToMm(num, props.displayUnit));
      return;
    }
    const parsed = parseLengthInput(raw, props.displayUnit);
    if (parsed !== null) props.onOffsetMm(parsed);
  };
  return (
    <label
      className="align-offset-row"
      data-tooltip={`Offset along the alignment direction (${unit})`}
    >
      <span className="align-offset-label">Offset</span>
      <input
        type="text"
        inputMode="decimal"
        aria-label={`Align offset (${unit})`}
        data-testid="align-offset-input"
        className="align-offset-input"
        value={text}
        onChange={(e) => {
          commit(e.target.value);
        }}
      />
      <span className="align-offset-unit" data-testid="align-offset-unit">
        {unit}
      </span>
    </label>
  );
}

export function SketchAlignPanel(props: SketchAlignPanelProps): ReactElement | null {
  if (!props.open) return null;
  return (
    <section className="align-panel" data-testid="align-panel" aria-label="Align sketch">
      <div className="align-hd">
        <span className="align-hd-title">Align</span>
        <span className="align-badge" data-testid="align-mode-badge">
          {props.showAnchors ? 'Circle to edge' : 'Sketch'}
        </span>
      </div>
      <div className="align-slots">
        <SlotButton
          testId="align-slot-from"
          kicker="From (moves)"
          value={props.fromLabel ?? 'Tap circle, line, or point'}
          picking={props.pickingSlot === 'from'}
          tip="Moving sketch geometry (click to re-pick)"
          onClick={() => {
            props.onSelectSlot('from');
          }}
        />
        <SlotButton
          testId="align-slot-to"
          kicker="To (fixed)"
          value={props.toLabel ?? 'Tap a face edge'}
          picking={props.pickingSlot === 'to'}
          tip="Fixed face edge or sketch entity"
          onClick={() => {
            props.onSelectSlot('to');
          }}
        />
      </div>
      {props.hint ? (
        <div className="align-hint" data-testid="align-sketch-hint" role="status">
          {props.hint}
        </div>
      ) : null}
      {props.showAnchors ? (
        <AnchorChips active={props.activeAnchor} onSelect={props.onSelectAnchor} />
      ) : null}
      <OffsetField
        offsetMm={props.offsetMm}
        displayUnit={props.displayUnit}
        onOffsetMm={props.onOffsetMm}
      />
      {props.summary ? <div className="align-summary">{props.summary}</div> : null}
      <div className="align-actions">
        <button
          type="button"
          data-testid="align-apply"
          className="align-btn align-btn--apply"
          disabled={!props.canApply}
          onClick={props.onApply}
        >
          Apply
        </button>
        <button
          type="button"
          data-testid="align-cancel"
          className="align-btn"
          onClick={props.onCancel}
        >
          Cancel
        </button>
      </div>
    </section>
  );
}
