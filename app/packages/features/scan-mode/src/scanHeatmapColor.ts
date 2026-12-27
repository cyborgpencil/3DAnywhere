import type { ScanHeatmapPalette, ScanLegendStop } from './scanAnalysisTypes';

type Rgb = readonly [number, number, number];

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpRgb(a: Rgb, b: Rgb, t: number): Rgb {
  const k = Math.max(0, Math.min(1, t));
  return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
}

const CB_NEG: Rgb = [0x21 / 255, 0x66 / 255, 0xac / 255]; // Blue (inside / negative)
const CB_ZERO: Rgb = [0xe8 / 255, 0xee / 255, 0xf2 / 255]; // Neutral light gray (within tol)
const CB_POS: Rgb = [0xd9 / 255, 0x5f / 255, 0x02 / 255]; // Orange (outside / positive)

const HC_NEG: Rgb = [0x00 / 255, 0xc2 / 255, 0xd1 / 255]; // Cyan
const HC_ZERO: Rgb = [0xf5 / 255, 0xf7 / 255, 0xfa / 255]; // White
const HC_POS: Rgb = [0xd6 / 255, 0x22 / 255, 0x9f / 255]; // Magenta

const FAIL_RGB: Rgb = [0xb2 / 255, 0x18 / 255, 0x2b / 255]; // Crimson
const WARN_RGB: Rgb = [0xfd / 255, 0xae / 255, 0x61 / 255]; // Amber
const SAFE_RGB: Rgb = [0x2b / 255, 0x83 / 255, 0xba / 255]; // Teal/blue
const UNSELECTED_RGB: Rgb = [0.58, 0.62, 0.66];

/** Maps a signed (or unsigned) deviation value in mm to a colorblind-safe diverging RGB triplet. */
export function mapDeviationColor(
  valueMm: number,
  toleranceMm: number,
  maxRangeMm: number,
  palette: ScanHeatmapPalette,
  signed: boolean,
): Rgb {
  const neg = palette === 'high-contrast' ? HC_NEG : CB_NEG;
  const zero = palette === 'high-contrast' ? HC_ZERO : CB_ZERO;
  const pos = palette === 'high-contrast' ? HC_POS : CB_POS;
  const tol = Math.max(1e-4, toleranceMm);
  const span = Math.max(tol * 1.25, maxRangeMm);
  const absV = Math.abs(valueMm);
  if (absV <= tol) return zero;
  const t = Math.min(1, (absV - tol) / Math.max(1e-4, span - tol));
  if (!signed || valueMm >= 0) return lerpRgb(zero, pos, t);
  return lerpRgb(zero, neg, t);
}

/** Maps a clearance value (negative = interference, 0..target = low, >=target = safe). */
export function mapClearanceColor(
  clearanceMm: number,
  targetClearanceMm: number,
  mode: 'clearance' | 'interference',
): Rgb {
  const target = Math.max(1e-3, targetClearanceMm);
  if (clearanceMm < 0) return FAIL_RGB;
  if (mode === 'interference') return SAFE_RGB;
  if (clearanceMm < target) return lerpRgb(FAIL_RGB, WARN_RGB, clearanceMm / target);
  const t = Math.min(1, (clearanceMm - target) / target);
  return lerpRgb(WARN_RGB, SAFE_RGB, 0.35 + t * 0.65);
}

/** Maps measured wall thickness against minimum acceptable thickness. */
export function mapWallThicknessColor(thicknessMm: number, minWallMm: number): Rgb {
  const minW = Math.max(1e-3, minWallMm);
  if (!Number.isFinite(thicknessMm) || thicknessMm <= 0) return UNSELECTED_RGB;
  if (thicknessMm < minW * 0.75) return FAIL_RGB;
  if (thicknessMm < minW)
    return lerpRgb(FAIL_RGB, WARN_RGB, (thicknessMm - minW * 0.75) / (minW * 0.25));
  const t = Math.min(1, (thicknessMm - minW) / minW);
  return lerpRgb(WARN_RGB, SAFE_RGB, 0.3 + t * 0.7);
}

export function getUnselectedRgb(): Rgb {
  return UNSELECTED_RGB;
}

export function buildDeviationLegendStops(
  maxRangeMm: number,
  palette: ScanHeatmapPalette,
  signed: boolean,
): readonly ScanLegendStop[] {
  const r = maxRangeMm.toFixed(2);
  if (palette === 'high-contrast') {
    return signed
      ? [
          { valueLabel: `-${r}`, colorHex: '#00c2d1' },
          { valueLabel: '0.00', colorHex: '#f5f7fa' },
          { valueLabel: `+${r}`, colorHex: '#d6229f' },
        ]
      : [
          { valueLabel: '0.00', colorHex: '#f5f7fa' },
          { valueLabel: r, colorHex: '#d6229f' },
        ];
  }
  return signed
    ? [
        { valueLabel: `-${r}`, colorHex: '#2166ac' },
        { valueLabel: '0.00', colorHex: '#e8eef2' },
        { valueLabel: `+${r}`, colorHex: '#d95f02' },
      ]
    : [
        { valueLabel: '0.00', colorHex: '#e8eef2' },
        { valueLabel: r, colorHex: '#d95f02' },
      ];
}

export function buildClearanceLegendStops(
  targetClearanceMm: number,
  mode: 'clearance' | 'interference',
): readonly ScanLegendStop[] {
  if (mode === 'interference') {
    return [
      { valueLabel: '< 0 Hit', colorHex: '#b2182b' },
      { valueLabel: '>= 0 OK', colorHex: '#2b83ba' },
    ];
  }
  return [
    { valueLabel: '< 0 Hit', colorHex: '#b2182b' },
    { valueLabel: targetClearanceMm.toFixed(2), colorHex: '#fdae61' },
    { valueLabel: `>=${(targetClearanceMm * 2).toFixed(2)}`, colorHex: '#2b83ba' },
  ];
}

export function buildThicknessLegendStops(minWallMm: number): readonly ScanLegendStop[] {
  return [
    { valueLabel: `<${(minWallMm * 0.75).toFixed(1)}`, colorHex: '#b2182b' },
    { valueLabel: minWallMm.toFixed(1), colorHex: '#fdae61' },
    { valueLabel: `>=${(minWallMm * 2).toFixed(1)}`, colorHex: '#2b83ba' },
  ];
}
