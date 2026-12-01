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
  readonly initialValue: number | null;
  readonly buffer: string;
  readonly replaceOnFirstDigit: boolean;
};

/** Pad keys. '-' toggles the sign; '+', 'sub', '*' and '/' are math operators (DESIGN.md §5: fields accept math such as 20+5). */
export type NumberPadKey =
  | '0'
  | '1'
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9'
  | '.'
  | '-'
  | '+'
  | 'sub'
  | '*'
  | '/'
  | 'backspace';

const OPERATOR_CHARS: Readonly<Record<'+' | 'sub' | '*' | '/', string>> = {
  '+': '+',
  sub: '-',
  '*': '*',
  '/': '/',
};

function lastNumberSegment(buffer: string): string {
  return buffer.split(/[+*/(]|(?<=[\d.)])-/).pop() ?? buffer;
}

/** True when the buffer holds a math expression (an operator after the first character). */
export function isNumberPadExpression(buffer: string): boolean {
  return /[+*/]/.test(buffer) || /[\d.]-/.test(buffer);
}

/**
 * Evaluates a typed size: a plain number or simple math with + - * / and parentheses
 * (for example `20+5`, `3*4-1`, `(10+2)/4`). Returns null when the text is incomplete or invalid.
 */
export function evaluateNumberPadExpression(text: string): number | null {
  const src = text.replace(/\s+/g, '').replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-');
  if (src === '') return null;
  let pos = 0;
  const peek = (): string => src.charAt(pos);
  const parseNumber = (): number | null => {
    const m = /^(\d+\.?\d*|\.\d+)/.exec(src.slice(pos));
    if (!m) return null;
    pos += m[0].length;
    return Number(m[0]);
  };
  const parseFactor = (): number | null => {
    const c = peek();
    if (c === '-' || c === '+') {
      pos += 1;
      const inner = parseFactor();
      return inner === null ? null : c === '-' ? -inner : inner;
    }
    if (c === '(') {
      pos += 1;
      const inner = parseSum();
      if (inner === null || peek() !== ')') return null;
      pos += 1;
      return inner;
    }
    return parseNumber();
  };
  const parseTerm = (): number | null => {
    let acc = parseFactor();
    while (acc !== null && (peek() === '*' || peek() === '/')) {
      const op = peek();
      pos += 1;
      const rhs = parseFactor();
      if (rhs === null) return null;
      if (op === '/' && rhs === 0) return null;
      acc = op === '*' ? acc * rhs : acc / rhs;
    }
    return acc;
  };
  function parseSum(): number | null {
    let acc = parseTerm();
    while (acc !== null && (peek() === '+' || peek() === '-')) {
      const op = peek();
      pos += 1;
      const rhs = parseTerm();
      if (rhs === null) return null;
      acc = op === '+' ? acc + rhs : acc - rhs;
    }
    return acc;
  }
  const value = parseSum();
  if (value === null || pos !== src.length || !Number.isFinite(value)) return null;
  return value;
}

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
  const initialValue =
    field.initialValue !== null && Number.isFinite(field.initialValue) ? field.initialValue : null;
  const initialBuffer = initialValue !== null ? formatNumericValue(initialValue, precision) : '';
  return {
    fieldKey: field.key,
    fieldLabel: field.label,
    unit: field.unit,
    allowNegative: field.allowNegative,
    min: field.min,
    max: field.max,
    precision,
    initialValue,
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

  if (key === '+' || key === 'sub' || key === '*' || key === '/') {
    const ch = OPERATOR_CHARS[key];
    const base = state.replaceOnFirstDigit ? '' : state.buffer;
    if (key === 'sub' && (base === '' || base === '-')) {
      // A leading minus is a sign, not a subtraction.
      return state.allowNegative ? { ...state, buffer: '-', replaceOnFirstDigit: false } : state;
    }
    if (base === '' || /[+\-*/.]$/.test(base)) {
      // An operator needs a number before it; replace a trailing operator instead of stacking.
      if (base !== '' && /[+\-*/]$/.test(base) && base.length > 1) {
        return { ...state, buffer: `${base.slice(0, -1)}${ch}`, replaceOnFirstDigit: false };
      }
      return state;
    }
    return { ...state, buffer: `${base}${ch}`, replaceOnFirstDigit: false };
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
    const segment = lastNumberSegment(state.buffer);
    if (segment.includes('.')) {
      return state;
    }
    const endsWithOperator = /(^|[+\-*/])$/.test(state.buffer);
    const prefix = endsWithOperator ? `${state.buffer}0` : state.buffer;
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
  const parsed = evaluateNumberPadExpression(trimmed);
  if (parsed === null) {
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
    return 'sub';
  }
  if (key === '+' || key === 'Add') {
    return '+';
  }
  if (key === '*' || key === 'x' || key === 'Multiply') {
    return '*';
  }
  if (key === '/' || key === 'Divide') {
    return '/';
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
