import type { ElectronicsUnits } from '@3da/core';

export const MM_PER_INCH = 25.4;
export const MILS_PER_MM = 1000 / MM_PER_INCH;

export const GRID_PRESETS_MM: readonly { readonly mm: number; readonly label: string }[] = [
  { mm: 0.635, label: '0.635 mm (25 mil)' },
  { mm: 1.27, label: '1.27 mm (50 mil)' },
  { mm: 2.54, label: '2.54 mm (100 mil)' },
  { mm: 5.08, label: '5.08 mm (200 mil)' },
];

/** Converts millimetres to the selected Electronics display unit. */
export function mmToElectronicsUnit(mm: number, unit: ElectronicsUnits): number {
  if (unit === 'mil') return mm * MILS_PER_MM;
  if (unit === 'in') return mm / MM_PER_INCH;
  return mm;
}

/** Converts a value in the selected Electronics unit back to millimetres. */
export function electronicsUnitToMm(value: number, unit: ElectronicsUnits): number {
  if (unit === 'mil') return value / MILS_PER_MM;
  if (unit === 'in') return value * MM_PER_INCH;
  return value;
}

/** Formats a millimetre coordinate or spacing in `mm`, `mil`, or `in`. */
export function formatElectronicsCoord(mm: number, unit: ElectronicsUnits): string {
  const val = mmToElectronicsUnit(mm, unit);
  if (unit === 'mil') return `${val.toFixed(1)} mil`;
  if (unit === 'in') return `${val.toFixed(3)} in`;
  return `${val.toFixed(2)} mm`;
}

/** Snaps a single coordinate in millimetres to the nearest grid multiple. */
export function snapToGrid(mm: number, gridMm: number): number {
  const g = gridMm > 0 && Number.isFinite(gridMm) ? gridMm : 2.54;
  return Math.round(Math.round(mm / g) * g * 1000) / 1000;
}
