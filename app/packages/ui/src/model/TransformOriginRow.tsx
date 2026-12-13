import { type ReactElement } from 'react';
import { mmToDisplay, type DisplayUnit, type Vec3Mm } from '@3da/core';
import { OptionHelpBadge } from '../popups/OptionHelp';

export type TransformOriginInfo = {
  readonly pointMm: Vec3Mm;
  readonly label: string;
};

function formatOriginCoords(pointMm: Vec3Mm, unit: DisplayUnit, precision: number): string {
  const decimals = unit === 'in' ? Math.max(3, precision >= 1 ? 2 : 3) : precision >= 1 ? 1 : 2;
  const x = mmToDisplay(pointMm.x, unit).toFixed(decimals);
  const y = mmToDisplay(pointMm.y, unit).toFixed(decimals);
  const z = mmToDisplay(pointMm.z, unit).toFixed(decimals);
  return `${x}, ${y}, ${z} ${unit}`;
}

/** Shared Origin / Pivot row across Move, Rotate, and Scale tabs in the persistent Transform panel. */
export function TransformOriginRow(props: {
  readonly customOrigin?: TransformOriginInfo | null | undefined;
  readonly pickOriginActive?: boolean | undefined;
  readonly displayUnit: DisplayUnit;
  readonly displayPrecision: number;
  readonly activeHelpKey?: string | null | undefined;
  readonly onToggleHelp?: ((key: string) => void) | undefined;
  readonly onTogglePickOrigin?: (() => void) | undefined;
  readonly onResetOrigin?: (() => void) | undefined;
}): ReactElement {
  const custom = props.customOrigin ?? null;
  const pickOn = Boolean(props.pickOriginActive);
  const valueText = custom
    ? `${custom.label} · ${formatOriginCoords(custom.pointMm, props.displayUnit, props.displayPrecision)}`
    : 'Selection center';
  return (
    <div className="transform-origin-row" data-testid="transform-origin-row">
      <div className="transform-origin-row__top">
        <span className="dlg-row__label dlg-row__label--with-help">
          <span>Origin</span>
          {props.onToggleHelp ? (
            <OptionHelpBadge
              label="Manipulation origin"
              helpText="Choose where Move, Rotate, and Scale pivot from. Defaults to Selection center."
              active={props.activeHelpKey === 'origin'}
              testId="transform-help-origin"
              onToggle={() => {
                props.onToggleHelp?.('origin');
              }}
            />
          ) : null}
        </span>
        <span
          className={`transform-origin-value${custom ? ' transform-origin-value--custom' : ''}`}
          data-testid="transform-origin-value"
          title={valueText}
        >
          {valueText}
        </span>
      </div>
      <div className="transform-origin-btns">
        <button
          type="button"
          className={`transform-origin-btn${pickOn ? ' transform-origin-btn--pick-on' : ''}`}
          aria-pressed={pickOn}
          data-testid="transform-origin-pick"
          data-tooltip={
            pickOn ? 'Cancel origin picking (Esc)' : 'Pick custom manipulation origin from viewport'
          }
          onClick={props.onTogglePickOrigin}
        >
          {pickOn ? 'Picking…' : 'Pick Origin'}
        </button>
        <button
          type="button"
          className="transform-origin-btn"
          disabled={!custom}
          data-testid="transform-origin-reset"
          data-tooltip={
            custom ? 'Reset pivot back to Selection center' : 'Already using Selection center'
          }
          onClick={props.onResetOrigin}
        >
          Reset
        </button>
      </div>
      {pickOn ? (
        <div className="transform-origin-hint" data-testid="transform-origin-hint">
          Click any vertex, center, quadrant, or world origin · Esc cancels
        </div>
      ) : null}
    </div>
  );
}
