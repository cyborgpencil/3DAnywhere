import type { SvgDocumentUnit } from '@3da/core';

export function mmToDisplayUnit(mm: number, units: SvgDocumentUnit, dpi = 96): number {
  const safeDpi = dpi > 0 ? dpi : 96;
  const val = units === 'in' ? mm / 25.4 : units === 'px' ? (mm * safeDpi) / 25.4 : mm;
  return Math.round(val * 1000) / 1000;
}

export function displayUnitToMm(value: number, units: SvgDocumentUnit, dpi = 96): number {
  const safeDpi = dpi > 0 ? dpi : 96;
  return units === 'in' ? value * 25.4 : units === 'px' ? (value * 25.4) / safeDpi : value;
}

export function clampDimMm(mm: number, fallback: number): number {
  return Number.isFinite(mm) && mm >= 1 && mm <= 100_000 ? mm : fallback;
}
