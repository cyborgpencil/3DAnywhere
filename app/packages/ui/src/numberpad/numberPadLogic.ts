import { precisionToDecimals, roundToPrecision } from '@3da/core';

export type NumberPadFieldSpec = {
  readonly key: string;
  readonly label: string;
  readonly unit: string;
  readonly allowNegative: boolean;
  readonly min?: number | undefined;
  readonly max?: number | undefined;
  readonly initialValue: number | null;
  readonly precision?: number | undefined;
};

export type NumberPadState = {
  readonly fieldKey: string;
  readonly fieldLabel: string;
  readonly unit: string;
  readonly allowNegative: boolean;
  readonly min?: number | undefined;
  readonly max?: number | undefined;
  readonly precision?: number | undefined;
  readonly buffer: string;
  readonly replaceOnFirstDigit: boolean;
};

export type NumberPadKey =
  '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '.' | '-' | 'backspace';

/** Rounds a value to 0.01 precision per DESIGN.md §7. */
export function roundMmPrecision(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Formats a numeric value at the given precision (default 0.01), or em-dash when unset. */
export function formatNumericValue(value: number | null, precision = 0.01): string {
  if (value === null || !Number.isFinite(value)) {
    return '—';
  }
  const rounded = roundToPrecision(value, precision);
  const decimals = precisionToDecimals(precision);
  return Object.is(rounded, -0) ? (0).toFixed(decimals) : rounded.toFixed(decimals);
}

/** Opens the number pad state for a target field, seeding its initial buffer. */
export function openNumberPad(field: NumberPadFieldSpec): NumberPadState {
  const precision = field.precision ?? 0.01;
  const initialBuffer =
    field.initialValue !== null && Number.isFinite(field.initialValue)
      ? formatNumericValue(field.initialValue, precision)
      : '';
  return {
    fieldKey: field.key,
    fieldLabel: field.label,
    unit: field.unit,
    allowNegative: field.allowNegative,
    min: field.min,
    max: field.max,
    precision,
    buffer: initialBuffer,
    replaceOnFirstDigit: true,
  };
}

/** Applies a single pad key press to the current number pad buffer. */
export function pressNumberPadKey(state: NumberPadState, key: NumberPadKey): NumberPadState {
  if (key === 'backspace') {
    const nextBuffer = state.replaceOnFirstDigit
      ? ''
      : state.buffer.length > 0
        ? state.buffer.slice(0, -1)
        : '';
    return { ...state, buffer: nextBuffer, replaceOnFirstDigit: false };
  }

  if (key === '-') {
    if (!state.allowNegative) {
      return state;
    }
    if (state.replaceOnFirstDigit) {
      return { ...state, buffer: '-', replaceOnFirstDigit: false };
    }
    if (state.buffer.startsWith('-')) {
      return { ...state, buffer: state.buffer.slice(1) };
    }
    return { ...state, buffer: `-${state.buffer}` };
  }

  if (key === '.') {
    if (state.replaceOnFirstDigit) {
      return { ...state, buffer: '0.', replaceOnFirstDigit: false };
    }
    if (state.buffer.includes('.')) {
      return state;
    }
    const prefix = state.buffer === '' || state.buffer === '-' ? `${state.buffer}0` : state.buffer;
    return { ...state, buffer: `${prefix}.`, replaceOnFirstDigit: false };
  }

  const nextBuffer = state.replaceOnFirstDigit ? key : `${state.buffer}${key}`;
  return { ...state, buffer: nextBuffer, replaceOnFirstDigit: false };
}

/** Parses and validates the current number pad buffer, returning null if incomplete/invalid. */
export function parseNumberPadValue(
  buffer: string,
  min?: number,
  max?: number,
  precision = 0.01,
): number | null {
  const trimmed = buffer.trim();
  if (trimmed === '' || trimmed === '-' || trimmed === '.' || trimmed === '-.') {
    return null;
  }
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) {
    return null;
  }
  const rounded = roundToPrecision(parsed, precision);
  if (min !== undefined && rounded < min) {
    return null;
  }
  if (max !== undefined && rounded > max) {
    return null;
  }
  return rounded;
}

/** Maps a hardware keyboard key string to a NumberPadKey, or null if unrelated. */
export function mapKeyboardKeyToPadKey(key: string): NumberPadKey | null {
  if (key >= '0' && key <= '9') {
    return key as NumberPadKey;
  }
  if (key === '.') {
    return '.';
  }
  if (key === '-' || key === 'Subtract') {
    return '-';
  }
  if (key === 'Backspace') {
    return 'backspace';
  }
  return null;
}

/** Cycles to the next numeric field key in order. */
export function getNextNumericFieldKey(
  fieldKeys: readonly string[],
  currentKey: string,
): string | null {
  if (fieldKeys.length === 0) {
    return null;
  }
  const idx = fieldKeys.indexOf(currentKey);
  if (idx < 0) {
    return fieldKeys[0] ?? null;
  }
  return fieldKeys[(idx + 1) % fieldKeys.length] ?? null;
}
