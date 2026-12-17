import { describe, expect, it } from 'vitest';
import { MM_PER_INCH, formatAngle, formatLength, snapMm, toFractionalInch } from './units';

describe('snapMm', () => {
  it('leaves the value alone when snap is off', () => {
    expect(snapMm(42.3456, 'off')).toBe(42.3456);
  });
  it('rounds to 0.1 mm and 0.5 mm', () => {
    expect(snapMm(42.34, '0.1mm')).toBeCloseTo(42.3, 10);
    expect(snapMm(42.36, '0.1mm')).toBeCloseTo(42.4, 10);
    expect(snapMm(42.3, '0.5mm')).toBe(42.5);
    expect(snapMm(42.1, '0.5mm')).toBe(42);
  });
  it('rounds to the nearest 1/64 inch and keeps non-finite values', () => {
    const step = MM_PER_INCH / 64;
    expect(snapMm(10, '1/64in') / step).toBeCloseTo(Math.round(10 / step), 10);
    expect(Number.isNaN(snapMm(Number.NaN, '0.1mm'))).toBe(true);
  });
});

describe('toFractionalInch', () => {
  it('reduces fractions and keeps whole numbers', () => {
    expect(toFractionalInch(0)).toBe('0');
    expect(toFractionalInch(1)).toBe('1');
    expect(toFractionalInch(0.5)).toBe('1/2');
    expect(toFractionalInch(1.1875)).toBe('1 3/16');
    expect(toFractionalInch(3 / 64)).toBe('3/64');
    expect(toFractionalInch(2 + 63 / 64)).toBe('2 63/64');
  });
  it('rounds to the nearest 1/64 and carries into the whole number', () => {
    expect(toFractionalInch(0.999)).toBe('1');
    expect(toFractionalInch(-0.25)).toBe('-1/4');
  });
});

describe('formatLength', () => {
  it('formats millimetres with decimals that follow the snap', () => {
    expect(formatLength(42.3, 'mm', 'off')).toBe('42.30 mm');
    expect(formatLength(42.34, 'mm', '0.1mm')).toBe('42.3 mm');
    expect(formatLength(42.3, 'mm', '0.5mm')).toBe('42.5 mm');
  });
  it('formats decimal and fractional inches', () => {
    expect(formatLength(25.4, 'in', 'off')).toBe('1.000 in');
    expect(formatLength(30.1625, 'frac', 'off')).toBe('1 3/16 in');
    expect(formatLength(42.3, 'frac', 'off')).toBe('1 43/64 in');
  });
  it('shows a dash for non-finite input', () => {
    expect(formatLength(Number.NaN, 'mm', 'off')).toBe('-');
  });
});

describe('formatAngle', () => {
  it('uses one decimal and the degree sign', () => {
    expect(formatAngle(90)).toBe('90.0\u00b0');
    expect(formatAngle(Number.POSITIVE_INFINITY)).toBe('-');
  });
});
