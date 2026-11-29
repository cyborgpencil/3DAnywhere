import { describe, expect, it } from 'vitest';
import {
  formatNumericValue,
  getNextNumericFieldKey,
  mapKeyboardKeyToPadKey,
  openNumberPad,
  parseNumberPadValue,
  pressNumberPadKey,
  roundMmPrecision,
} from './numberPadLogic';

describe('numberPadLogic', () => {
  it('replaces initial value on first digit, supports decimals, and parses 0.01 precision', () => {
    let state = openNumberPad({
      key: 'width',
      label: 'W',
      unit: 'mm',
      allowNegative: false,
      min: 0.01,
      initialValue: 24.5,
    });
    expect(state.buffer).toBe('24.50');
    expect(state.replaceOnFirstDigit).toBe(true);

    state = pressNumberPadKey(state, '6');
    state = pressNumberPadKey(state, '0');
    expect(state.buffer).toBe('60');
    expect(parseNumberPadValue(state.buffer, state.min)).toBe(60);

    state = pressNumberPadKey(state, '.');
    state = pressNumberPadKey(state, '2');
    state = pressNumberPadKey(state, '5');
    state = pressNumberPadKey(state, '.'); // second dot ignored
    expect(state.buffer).toBe('60.25');
    expect(parseNumberPadValue(state.buffer, state.min)).toBe(60.25);

    state = pressNumberPadKey(state, 'backspace');
    expect(state.buffer).toBe('60.2');
    expect(roundMmPrecision(12.3456)).toBe(12.35);
    expect(formatNumericValue(null)).toBe('—');
  });

  it('respects allowNegative and validates min/max bounds', () => {
    let posOnly = openNumberPad({
      key: 'diameter',
      label: 'Ø',
      unit: 'mm',
      allowNegative: false,
      min: 0.01,
      initialValue: 30,
    });
    posOnly = pressNumberPadKey(posOnly, '-');
    expect(posOnly.buffer).toBe('30.00');

    let signed = openNumberPad({
      key: 'x',
      label: 'X',
      unit: 'mm',
      allowNegative: true,
      initialValue: null,
    });
    signed = pressNumberPadKey(signed, '-');
    signed = pressNumberPadKey(signed, '1');
    signed = pressNumberPadKey(signed, '5');
    expect(parseNumberPadValue(signed.buffer)).toBe(-15);
    signed = pressNumberPadKey(signed, '-');
    expect(parseNumberPadValue(signed.buffer)).toBe(15);

    expect(parseNumberPadValue('0', 0.01)).toBeNull();
    expect(parseNumberPadValue('400', 1, 359)).toBeNull();
  });

  it('cycles Next fields and maps hardware keyboard keys', () => {
    expect(getNextNumericFieldKey(['width', 'height', 'startX', 'startY'], 'width')).toBe('height');
    expect(getNextNumericFieldKey(['width', 'height', 'startX', 'startY'], 'startY')).toBe('width');
    expect(mapKeyboardKeyToPadKey('7')).toBe('7');
    expect(mapKeyboardKeyToPadKey('.')).toBe('.');
    expect(mapKeyboardKeyToPadKey('-')).toBe('-');
    expect(mapKeyboardKeyToPadKey('Backspace')).toBe('backspace');
    expect(mapKeyboardKeyToPadKey('Enter')).toBeNull();
  });
});
