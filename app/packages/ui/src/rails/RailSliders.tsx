import type { ReactElement } from 'react';

export type RailSlidersProps = {
  readonly sizeScale: number;
  readonly snapStrengthPx: number;
  readonly showSize: boolean;
  readonly showStr: boolean;
  readonly onChangeSize: (scale: number) => void;
  readonly onChangeStr: (px: number) => void;
  readonly onButtonHint?: ((hint: string | null) => void) | undefined;
};

const SIZE_MIN = 0.7;
const SIZE_MAX = 1.6;
const STR_MIN = 4;
const STR_MAX = 32;

function percentOf(value: number, min: number, max: number): number {
  const ratio = (value - min) / Math.max(1e-6, max - min);
  return Math.max(0, Math.min(100, Math.round(ratio * 100)));
}

function VerticalSliderPill({
  side,
  label,
  ariaLabel,
  hintText,
  testId,
  value,
  min,
  max,
  step,
  onChange,
  onButtonHint,
}: {
  readonly side: 'left' | 'right';
  readonly label: string;
  readonly ariaLabel: string;
  readonly hintText: string;
  readonly testId: string;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly onChange: (value: number) => void;
  readonly onButtonHint?: ((hint: string | null) => void) | undefined;
}): ReactElement {
  const pct = percentOf(value, min, max);
  return (
    <div
      className={`rail-slider rail-slider--${side}`}
      data-tooltip={ariaLabel}
      onPointerEnter={() => {
        onButtonHint?.(hintText);
      }}
      onPointerLeave={() => {
        onButtonHint?.(null);
      }}
    >
      <span className="rail-slider__label" aria-hidden="true">
        {label}
      </span>
      <div className="rail-slider__track">
        <div className="rail-slider__fill" style={{ height: `${String(pct)}%` }} />
        <div className="rail-slider__knob" style={{ bottom: `calc(${String(pct)}% - 9px)` }} />
        <input
          type="range"
          className="rail-slider__range"
          aria-label={ariaLabel}
          min={min}
          max={max}
          step={step}
          value={value}
          data-testid={testId}
          onChange={(e) => {
            onChange(Number(e.target.value));
          }}
          onPointerDown={() => {
            onButtonHint?.(hintText);
          }}
          onPointerUp={() => {
            onButtonHint?.(null);
          }}
          onFocus={() => {
            onButtonHint?.(hintText);
          }}
          onBlur={() => {
            onButtonHint?.(null);
          }}
        />
      </div>
    </div>
  );
}

/** Vertical SIZE (node/glyph scale) and STR (snap strength) sliders on the inner edge of each rail. */
export function RailSliders(props: RailSlidersProps): ReactElement {
  const sizePct = Math.round(props.sizeScale * 100);
  return (
    <>
      {props.showSize ? (
        <VerticalSliderPill
          side="left"
          label="SIZE"
          ariaLabel="Node and glyph size"
          hintText={`Size · ${String(sizePct)}%`}
          testId="rail-slider-size"
          value={props.sizeScale}
          min={SIZE_MIN}
          max={SIZE_MAX}
          step={0.05}
          onChange={props.onChangeSize}
          onButtonHint={props.onButtonHint}
        />
      ) : null}
      {props.showStr ? (
        <VerticalSliderPill
          side="right"
          label="STR"
          ariaLabel="Snap strength"
          hintText={`Snap strength · ${String(Math.round(props.snapStrengthPx))} px`}
          testId="rail-slider-str"
          value={props.snapStrengthPx}
          min={STR_MIN}
          max={STR_MAX}
          step={1}
          onChange={props.onChangeStr}
          onButtonHint={props.onButtonHint}
        />
      ) : null}
    </>
  );
}
