import type { MeasureSnap, MeasureUnit } from './measureTypes';

/** Millimetres per inch (exact). */
export const MM_PER_INCH = 25.4;

/** Smallest fractional-inch step shown by the fractional unit and the `1/64in` snap. */
export const FRACTION_DENOMINATOR = 64;

/** Selectable display snaps with their button labels. */
export const MEASURE_SNAP_OPTIONS: readonly { readonly id: MeasureSnap; readonly label: string }[] =
  [
    { id: 'off', label: 'No snap' },
    { id: '0.1mm', label: '0.1 mm' },
    { id: '0.5mm', label: '0.5 mm' },
    { id: '1/64in', label: '1/64 in' },
  ];

/** Selectable display units with their button labels. */
export const MEASURE_UNIT_OPTIONS: readonly { readonly id: MeasureUnit; readonly label: string }[] =
  [
    { id: 'mm', label: 'mm' },
    { id: 'in', label: 'in' },
    { id: 'frac', label: 'in 1/64' },
  ];

/** Rounds a millimetre value to the chosen display snap (no change for `off`). */
export function snapMm(mm: number, snap: MeasureSnap): number {
  if (!Number.isFinite(mm)) return mm;
  switch (snap) {
    case '0.1mm':
      return Math.round(mm * 10) / 10;
    case '0.5mm':
      return Math.round(mm * 2) / 2;
    case '1/64in':
      return (
        (Math.round((mm / MM_PER_INCH) * FRACTION_DENOMINATOR) / FRACTION_DENOMINATOR) * MM_PER_INCH
      );
    default:
      return mm;
  }
}

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x;
}

/** Formats inches as the nearest reduced fraction, for example `1 3/16` or `3/64` (`0` when zero). */
export function toFractionalInch(inches: number, denominator = FRACTION_DENOMINATOR): string {
  const sign = inches < 0 ? '-' : '';
  const total = Math.round(Math.abs(inches) * denominator);
  const whole = Math.floor(total / denominator);
  const rem = total - whole * denominator;
  if (rem === 0) return `${sign}${whole.toString()}`;
  const g = gcd(rem, denominator);
  const frac = `${(rem / g).toString()}/${(denominator / g).toString()}`;
  return whole === 0 ? `${sign}${frac}` : `${sign}${whole.toString()} ${frac}`;
}

function mmDecimals(snap: MeasureSnap): number {
  return snap === '0.1mm' || snap === '0.5mm' ? 1 : 2;
}

/** Formats a length in millimetres for display in `unit` after applying `snap`. */
export function formatLength(mm: number, unit: MeasureUnit, snap: MeasureSnap): string {
  if (!Number.isFinite(mm)) return '-';
  const snapped = snapMm(mm, snap);
  if (unit === 'in') {
    const decimals = snap === '1/64in' ? 4 : 3;
    return `${(snapped / MM_PER_INCH).toFixed(decimals)} in`;
  }
  if (unit === 'frac') {
    const inches = snapMm(snapped, '1/64in') / MM_PER_INCH;
    return `${toFractionalInch(inches)} in`;
  }
  return `${snapped.toFixed(mmDecimals(snap))} mm`;
}

/** Formats an angle in degrees with one decimal. */
export function formatAngle(degrees: number): string {
  return Number.isFinite(degrees) ? `${degrees.toFixed(1)}\u00b0` : '-';
}
