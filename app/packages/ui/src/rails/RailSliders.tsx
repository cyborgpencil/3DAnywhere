import type { ReactElement } from 'react';

export type RightSliderBinding = {
  readonly paramKey: string;
  readonly label: string;
  readonly ariaLabel: string;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly unit?: string | undefined;
  readonly onChange: (value: number) => void;
};

export type RailSlidersProps = {
  readonly binding?: RightSliderBinding | null | undefined;
  readonly snapStrengthPx?: number | undefined;
  readonly showRight?: boolean | undefined;
  readonly showStr?: boolean | undefined;
  readonly onChangeStr?: ((px: number) => void) | undefined;
  readonly onButtonHint?: ((hint: string | null) => void) | undefined;
};

const STR_MIN = 4;
const STR_MAX = 32;

function percentOf(value: number, min: number, max: number): number {
  const ratio = (value - min) / Math.max(1e-6, max - min);
  return Math.max(0, Math.min(100, Math.round(ratio * 100)));
}

function formatSliderValue(value: number, step: number, unit?: string): string {
  const decimals = step < 1 ? (step < 0.1 ? 2 : 1) : 0;
  const text = decimals > 0 ? value.toFixed(decimals) : String(Math.round(value));
  if (!unit) return text;
  return unit === '°' || unit === '%' ? `${text}${unit}` : `${text} ${unit}`;
}

function VerticalSliderPill({
  side,
  paramKey,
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
  readonly side: 'right';
  readonly paramKey: string;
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
      <span className="rail-slider__label" data-testid="rail-slider-label" aria-hidden="true">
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
          data-slider-param={paramKey}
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

/** Single contextual right-edge slider mapped to the active tool's primary continuous parameter. */
export function RailSliders(props: RailSlidersProps): ReactElement | null {
  const visible = props.showRight ?? props.showStr ?? true;
  if (!visible) return null;
  const binding: RightSliderBinding = props.binding ?? {
    paramKey: 'snap',
    label: 'SNAP',
    ariaLabel: 'Snap strength',
    value: props.snapStrengthPx ?? 12,
    min: STR_MIN,
    max: STR_MAX,
    step: 1,
    unit: 'px',
    onChange: props.onChangeStr ?? (() => undefined),
  };
  const clamped = Math.max(binding.min, Math.min(binding.max, binding.value));
  const hintText = `${binding.ariaLabel} · ${formatSliderValue(clamped, binding.step, binding.unit)}`;
  return (
    <VerticalSliderPill
      side="right"
      paramKey={binding.paramKey}
      label={binding.label}
      ariaLabel={binding.ariaLabel}
      hintText={hintText}
      testId="rail-slider-right"
      value={clamped}
      min={binding.min}
      max={binding.max}
      step={binding.step}
      onChange={binding.onChange}
      onButtonHint={props.onButtonHint}
    />
  );
}
