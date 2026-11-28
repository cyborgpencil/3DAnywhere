export type DisplayUnit = 'mm' | 'in';

export type UnitSettings = {
  readonly displayUnit: DisplayUnit;
  readonly precision: number;
};

export type FormatLengthOptions = {
  readonly precision?: number;
  readonly includeUnit?: boolean;
};

export const MM_PER_INCH = 25.4;
export const DEFAULT_DISPLAY_UNIT: DisplayUnit = 'mm';
export const DEFAULT_PRECISION_BY_UNIT: Readonly<Record<DisplayUnit, number>> = {
  mm: 0.01,
  in: 0.001,
};

/** Checks whether an unknown value is a supported display unit. */
export function isDisplayUnit(value: unknown): value is DisplayUnit {
  return value === 'mm' || value === 'in';
}

/** Returns default unit settings for the requested display unit. */
export function defaultUnitSettings(displayUnit: DisplayUnit = DEFAULT_DISPLAY_UNIT): UnitSettings {
  return {
    displayUnit,
    precision: DEFAULT_PRECISION_BY_UNIT[displayUnit],
  };
}

/** Converts a length stored in millimetres to the requested display unit. */
export function mmToDisplay(valueMm: number, unit: DisplayUnit): number {
  return unit === 'in' ? valueMm / MM_PER_INCH : valueMm;
}

/** Converts a length from the given display unit into stored millimetres. */
export function displayToMm(value: number, unit: DisplayUnit): number {
  return unit === 'in' ? value * MM_PER_INCH : value;
}

/** Derives decimal places needed to display a given precision increment. */
export function precisionToDecimals(precision: number): number {
  if (!Number.isFinite(precision) || precision <= 0) {
    return 0;
  }
  const text = precision.toString();
  const expIndex = text.indexOf('e-');
  if (expIndex !== -1) {
    const exp = Number.parseInt(text.slice(expIndex + 2), 10);
    const dotIndex = text.indexOf('.');
    const mantissaDecimals = dotIndex === -1 ? 0 : expIndex - dotIndex - 1;
    return Number.isFinite(exp) ? Math.max(0, exp + mantissaDecimals) : 0;
  }
  const dotIndex = text.indexOf('.');
  return dotIndex === -1 ? 0 : text.length - dotIndex - 1;
}

/** Rounds a numeric value to the nearest multiple of precision. */
export function roundToPrecision(value: number, precision: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(precision) || precision <= 0) {
    return Object.is(value, -0) ? 0 : value;
  }
  const rounded = Math.round(value / precision) * precision;
  const decimals = precisionToDecimals(precision);
  const normalized = Number(rounded.toFixed(Math.min(decimals, 12)));
  return Object.is(normalized, -0) ? 0 : normalized;
}

/** Formats a millimetre length into the target display unit string. */
export function formatLength(
  valueMm: number,
  unit: DisplayUnit = DEFAULT_DISPLAY_UNIT,
  options?: FormatLengthOptions,
): string {
  const precision = options?.precision ?? DEFAULT_PRECISION_BY_UNIT[unit];
  const displayValue = roundToPrecision(mmToDisplay(valueMm, unit), precision);
  const decimals = precisionToDecimals(precision);
  const rawFormatted = displayValue.toFixed(decimals);
  const normalized = Number(rawFormatted) === 0 ? (0).toFixed(decimals) : rawFormatted;
  return options?.includeUnit === false ? normalized : `${normalized} ${unit}`;
}

const LENGTH_INPUT_PATTERN = /^([+-]?(?:\d+\.?\d*|\.\d+))\s*(mm|in|")?$/i;

/** Parses a user-entered length string (defaulting to defaultUnit) into millimetres. */
export function parseLengthInput(
  raw: string,
  defaultUnit: DisplayUnit = DEFAULT_DISPLAY_UNIT,
): number | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return null;
  }
  const match = LENGTH_INPUT_PATTERN.exec(trimmed);
  if (!match) {
    return null;
  }
  const numericToken = match[1];
  if (numericToken === undefined) {
    return null;
  }
  const parsed = Number(numericToken);
  if (!Number.isFinite(parsed)) {
    return null;
  }
  const rawUnit = match[2]?.toLowerCase();
  const unit: DisplayUnit =
    rawUnit === 'in' || rawUnit === '"' ? 'in' : rawUnit === 'mm' ? 'mm' : defaultUnit;
  return displayToMm(parsed, unit);
}
