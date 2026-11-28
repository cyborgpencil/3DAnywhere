import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DISPLAY_UNIT,
  DEFAULT_PRECISION_BY_UNIT,
  MM_PER_INCH,
  defaultUnitSettings,
  displayToMm,
  formatLength,
  isDisplayUnit,
  mmToDisplay,
  parseLengthInput,
  precisionToDecimals,
  roundToPrecision,
} from '@3da/core';

describe('units helpers (mm storage, display conversion)', () => {
  it('validates display units and provides defaults', () => {
    expect(DEFAULT_DISPLAY_UNIT).toBe('mm');
    expect(DEFAULT_PRECISION_BY_UNIT).toEqual({ mm: 0.01, in: 0.001 });
    expect(isDisplayUnit('mm')).toBe(true);
    expect(isDisplayUnit('in')).toBe(true);
    expect(isDisplayUnit('cm')).toBe(false);
    expect(isDisplayUnit(123)).toBe(false);

    expect(defaultUnitSettings()).toEqual({ displayUnit: 'mm', precision: 0.01 });
    expect(defaultUnitSettings('in')).toEqual({ displayUnit: 'in', precision: 0.001 });
  });

  it('converts between stored mm and display units with exact 25.4 ratio', () => {
    expect(MM_PER_INCH).toBe(25.4);
    expect(mmToDisplay(25.4, 'mm')).toBe(25.4);
    expect(mmToDisplay(25.4, 'in')).toBe(1);
    expect(mmToDisplay(-12.7, 'in')).toBe(-0.5);
    expect(mmToDisplay(0, 'in')).toBe(0);

    expect(displayToMm(1, 'in')).toBe(25.4);
    expect(displayToMm(2.5, 'in')).toBe(63.5);
    expect(displayToMm(42, 'mm')).toBe(42);
    expect(mmToDisplay(displayToMm(1.375, 'in'), 'in')).toBeCloseTo(1.375, 12);
  });

  it('derives decimals and rounds cleanly without -0 artifacts', () => {
    expect(precisionToDecimals(1)).toBe(0);
    expect(precisionToDecimals(0.1)).toBe(1);
    expect(precisionToDecimals(0.01)).toBe(2);
    expect(precisionToDecimals(0.001)).toBe(3);
    expect(precisionToDecimals(1e-4)).toBe(4);
    expect(precisionToDecimals(0)).toBe(0);
    expect(precisionToDecimals(-0.01)).toBe(0);
    expect(precisionToDecimals(Number.NaN)).toBe(0);

    expect(roundToPrecision(12.346, 0.01)).toBe(12.35);
    expect(roundToPrecision(12.344, 0.01)).toBe(12.34);
    expect(roundToPrecision(1.24, 0.5)).toBe(1);
    expect(roundToPrecision(1.26, 0.5)).toBe(1.5);
    expect(Object.is(roundToPrecision(-0.001, 0.01), 0)).toBe(true);
  });

  it('formats lengths using unit defaults and optional overrides', () => {
    expect(formatLength(60)).toBe('60.00 mm');
    expect(formatLength(25.4, 'in')).toBe('1.000 in');
    expect(formatLength(12.7, 'in')).toBe('0.500 in');
    expect(formatLength(12.7, 'in', { precision: 0.01 })).toBe('0.50 in');
    expect(formatLength(25.4, 'in', { includeUnit: false })).toBe('1.000');
    expect(formatLength(-0.0001, 'mm')).toBe('0.00 mm');
  });

  it('parses user length input with explicit or default unit into mm', () => {
    expect(parseLengthInput('60')).toBe(60);
    expect(parseLengthInput(' 25.5 mm ')).toBe(25.5);
    expect(parseLengthInput('1 in')).toBe(25.4);
    expect(parseLengthInput('2"')).toBe(50.8);
    expect(parseLengthInput('-.5 in')).toBe(-12.7);
    expect(parseLengthInput('2', 'in')).toBe(50.8);
    expect(parseLengthInput('25 mm', 'in')).toBe(25);

    expect(parseLengthInput('')).toBeNull();
    expect(parseLengthInput('   ')).toBeNull();
    expect(parseLengthInput('abc')).toBeNull();
    expect(parseLengthInput('10 cm')).toBeNull();
  });
});
