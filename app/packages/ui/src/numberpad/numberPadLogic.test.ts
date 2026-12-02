import { describe, expect, it } from 'vitest';
import {
  formatNumericValue,
  getNextNumericFieldKey,
  mapKeyboardKeyToPadKey,
  openNumberPad,
  parseNumberPadValue,
  pressNumberPadKey,
  roundMmPrecision,
  evaluateNumberPadExpression,
  isNumberPadExpression,
  type NumberPadKey,
} from './numberPadLogic';

describe('numberPadLogic and expression math', () => {
  it('types, validates bounds, cycles Next, maps hardware keys, and evaluates expressions', () => {
    let state = openNumberPad({
      key: 'width',
      label: 'W',
      unit: 'mm',
      allowNegative: false,
      min: 0.01,
      initialValue: 24.5,
    });
    expect(state.buffer).toBe('24.50');
    expect(state.initialValue).toBe(24.5);
    expect(state.replaceOnFirstDigit).toBe(true);

    state = pressNumberPadKey(state, '6');
    state = pressNumberPadKey(state, '0');
    expect(state.buffer).toBe('60');
    expect(parseNumberPadValue(state.buffer, state.min)).toBe(60);

    state = pressNumberPadKey(state, '.');
    state = pressNumberPadKey(state, '2');
    state = pressNumberPadKey(state, '5');
    state = pressNumberPadKey(state, '.');
    expect(state.buffer).toBe('60.25');
    expect(parseNumberPadValue(state.buffer, state.min)).toBe(60.25);

    state = pressNumberPadKey(state, 'backspace');
    expect(state.buffer).toBe('60.2');
    expect(roundMmPrecision(12.3456)).toBe(12.35);
    expect(formatNumericValue(null)).toBe('—');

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

    expect(getNextNumericFieldKey(['width', 'height', 'startX', 'startY'], 'width')).toBe('height');
    expect(getNextNumericFieldKey(['width', 'height', 'startX', 'startY'], 'startY')).toBe('width');
    expect(mapKeyboardKeyToPadKey('7')).toBe('7');
    expect(mapKeyboardKeyToPadKey('.')).toBe('.');
    expect(mapKeyboardKeyToPadKey('-')).toBe('sub');
    expect(mapKeyboardKeyToPadKey('+')).toBe('+');
    expect(mapKeyboardKeyToPadKey('Backspace')).toBe('backspace');
    expect(mapKeyboardKeyToPadKey('Enter')).toBeNull();

    const field = {
      key: 'w',
      label: 'Width',
      unit: 'mm',
      allowNegative: false,
      initialValue: null,
    };
    expect(openNumberPad(field).initialValue).toBeNull();
    const typeKeys = (keys: readonly NumberPadKey[]) =>
      keys.reduce((st, k) => pressNumberPadKey(st, k), openNumberPad(field));

    expect(evaluateNumberPadExpression('20+5')).toBe(25);
    expect(evaluateNumberPadExpression('3*4-1')).toBe(11);
    expect(evaluateNumberPadExpression('(10+2)/4')).toBe(3);
    expect(evaluateNumberPadExpression('-2.5*2')).toBe(-5);
    expect(evaluateNumberPadExpression('20+')).toBeNull();
    expect(evaluateNumberPadExpression('5/0')).toBeNull();
    expect(evaluateNumberPadExpression('abc')).toBeNull();

    const st = typeKeys(['2', '0', '+', '5']);
    expect(st.buffer).toBe('20+5');
    expect(isNumberPadExpression(st.buffer)).toBe(true);
    expect(parseNumberPadValue(st.buffer, 0)).toBe(25);

    expect(typeKeys(['+']).buffer).toBe('');
    expect(typeKeys(['8', '+', '*']).buffer).toBe('8*');
    expect(typeKeys(['1', '.', '5', '+', '.', '5']).buffer).toBe('1.5+0.5');
    expect(parseNumberPadValue('1.5+0.5')).toBe(2);

    expect(parseNumberPadValue('5-10', 0)).toBeNull();
    expect(parseNumberPadValue('5+10', 0)).toBe(15);
  });
});
