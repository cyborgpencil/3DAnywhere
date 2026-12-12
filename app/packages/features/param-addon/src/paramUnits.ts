import { displayToMm, mmToDisplay, type DisplayUnit, type ParamFieldSpec } from '@3da/core';
import { MM_PER_INCH } from './enclosure/enclosureData';

const round2 = (n: number): number => Math.round(n * 100) / 100;
const round3 = (n: number): number => Math.round(n * 1000) / 1000;

/** Returns true when a `length` parametric field represents a millimetre dimension. */
export function isParamFieldMmLength(field: ParamFieldSpec): boolean {
  if (field.kind !== 'length') return false;
  if (/\((?:kg|deg|°|%)\)/i.test(field.label)) return false;
  if (/\b(?:ratio|compression)\b/i.test(field.label)) return false;
  return true;
}

/** Formats a parametric field label with the active display unit (`mm` or `in`). */
export function formatParamFieldLabel(field: ParamFieldSpec, unit: DisplayUnit): string {
  if (!isParamFieldMmLength(field) || unit === 'mm') return field.label;
  if (field.label.includes('(mm)')) return field.label.replace('(mm)', '(in)');
  return `${field.label} (in)`;
}

/** Converts a canonical millimetre value to a clean display number for form inputs. */
export function mmToParamDisplay(mm: number, unit: DisplayUnit): number {
  if (!Number.isFinite(mm)) return 0;
  return unit === 'in' ? round3(mmToDisplay(mm, 'in')) : round2(mm);
}

/** Converts a user-entered form value from `unit` back to canonical millimetres. */
export function paramDisplayToMm(value: number, unit: DisplayUnit): number {
  if (!Number.isFinite(value)) return 0;
  return unit === 'in' ? displayToMm(value, 'in') : value;
}

/** Formats a millimetre length for readouts and preview subtitles in `mm` or `in`. */
export function formatParamLength(
  mm: number,
  unit: DisplayUnit,
  decimalsMm = 1,
  decimalsIn = 2,
): string {
  if (unit === 'in') {
    return `${(mm / MM_PER_INCH).toFixed(decimalsIn)} in`;
  }
  const factor = Math.pow(10, decimalsMm);
  return `${String(Math.round(mm * factor) / factor)} mm`;
}

/** Formats weight in kg (plus lb when display unit is inches). */
export function formatParamWeight(kg: number, unit: DisplayUnit): string {
  if (unit === 'in') {
    const lb = round2(kg * 2.20462).toFixed(1);
    return `${lb} lb (${String(kg)} kg)`;
  }
  return `${String(kg)} kg`;
}

/** Formats glazing area in m² (plus ft² when display unit is inches). */
export function formatParamAreaM2(m2: number, unit: DisplayUnit): string {
  if (unit === 'in') {
    const ft2 = (m2 * 10.7639).toFixed(2);
    return `${ft2} ft² (${String(m2)} m²)`;
  }
  return `${String(m2)} m²`;
}
