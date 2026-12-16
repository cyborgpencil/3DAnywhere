export type MetricBoltRow = {
  readonly size: string;
  readonly dMm: number;
  readonly coarsePitchMm: number;
  readonly finePitchMm: number;
  readonly hexAF: number;
  readonly hexH: number;
  readonly shcsD: number;
  readonly shcsH: number;
  readonly shcsKey: number;
  readonly btnD: number;
  readonly btnH: number;
  readonly btnKey: number;
  readonly flatD: number;
  readonly flatH: number;
  readonly flatKey: number;
  readonly nutAF: number;
  readonly nutH: number;
};

export type SaeBoltRow = {
  readonly size: string;
  readonly dIn: number;
  readonly uncTpi: number;
  readonly unfTpi: number;
  readonly hexAFIn: number;
  readonly hexHIn: number;
  readonly shcsDIn: number;
  readonly shcsHIn: number;
  readonly shcsKeyIn: number;
  readonly btnDIn: number;
  readonly btnHIn: number;
  readonly btnKeyIn: number;
  readonly flatDIn: number;
  readonly flatHIn: number;
  readonly flatKeyIn: number;
  readonly nutAFIn: number;
  readonly nutHIn: number;
};

export type StandardMetricThreadRow = {
  readonly size: string;
  readonly dMm: number;
  readonly coarsePitchMm: number;
  readonly finePitchMm: number;
};

export type StandardSaeThreadRow = {
  readonly size: string;
  readonly dIn: number;
  readonly uncTpi: number;
  readonly unfTpi: number;
};

export type TrThreadRow = {
  readonly code: string;
  readonly label: string;
  readonly dMm: number;
  readonly pitchMm: number;
  readonly defaultStarts: number;
  readonly clearanceAcMm: number;
  readonly nutAFMm: number;
  readonly nutHMm: number;
};

export type AcmeThreadRow = {
  readonly code: string;
  readonly label: string;
  readonly dIn: number;
  readonly tpi: number;
  readonly nutAFMm: number;
  readonly nutHMm: number;
};

const r1 = (n: number): number => Math.round(n * 10) / 10;
const r2 = (n: number): number => Math.round(n * 100) / 100;

/** ISO 261/262 standard metric diameters and pitches (`M2..M12`). */
export const STANDARD_METRIC_THREAD_SIZES: readonly StandardMetricThreadRow[] = [
  { size: 'M2', dMm: 2, coarsePitchMm: 0.4, finePitchMm: 0.25 },
  { size: 'M2.5', dMm: 2.5, coarsePitchMm: 0.45, finePitchMm: 0.35 },
  { size: 'M3', dMm: 3, coarsePitchMm: 0.5, finePitchMm: 0.35 },
  { size: 'M4', dMm: 4, coarsePitchMm: 0.7, finePitchMm: 0.5 },
  { size: 'M5', dMm: 5, coarsePitchMm: 0.8, finePitchMm: 0.5 },
  { size: 'M6', dMm: 6, coarsePitchMm: 1, finePitchMm: 0.75 },
  { size: 'M8', dMm: 8, coarsePitchMm: 1.25, finePitchMm: 1 },
  { size: 'M10', dMm: 10, coarsePitchMm: 1.5, finePitchMm: 1.25 },
  { size: 'M12', dMm: 12, coarsePitchMm: 1.75, finePitchMm: 1.25 },
];

/** ASME B1.1 standard Unified inch diameters and TPI (`#2..1/2"`). */
export const STANDARD_SAE_THREAD_SIZES: readonly StandardSaeThreadRow[] = [
  { size: '#2', dIn: 0.086, uncTpi: 56, unfTpi: 64 },
  { size: '#4', dIn: 0.112, uncTpi: 40, unfTpi: 48 },
  { size: '#6', dIn: 0.138, uncTpi: 32, unfTpi: 40 },
  { size: '#8', dIn: 0.164, uncTpi: 32, unfTpi: 36 },
  { size: '#10', dIn: 0.19, uncTpi: 24, unfTpi: 32 },
  { size: '1/4', dIn: 0.25, uncTpi: 20, unfTpi: 28 },
  { size: '5/16', dIn: 0.3125, uncTpi: 18, unfTpi: 24 },
  { size: '3/8', dIn: 0.375, uncTpi: 16, unfTpi: 24 },
  { size: '1/2', dIn: 0.5, uncTpi: 13, unfTpi: 20 },
];

function extMetricRow(
  size: string,
  dMm: number,
  coarsePitchMm: number,
  finePitchMm: number,
  hexAF: number,
  hexH: number,
  nutH: number,
): MetricBoltRow {
  const shcsD = r1(dMm * 1.5);
  return {
    size,
    dMm,
    coarsePitchMm,
    finePitchMm,
    hexAF,
    hexH,
    shcsD,
    shcsH: r1(dMm),
    shcsKey: r1(Math.max(8, Math.round(dMm * 0.72))),
    btnD: r1(dMm * 1.75),
    btnH: r1(dMm * 0.55),
    btnKey: r1(Math.max(6, Math.round(dMm * 0.55))),
    flatD: r1(dMm * 2),
    flatH: r1(dMm * 0.55),
    flatKey: r1(Math.max(6, Math.round(dMm * 0.55))),
    nutAF: hexAF,
    nutH,
  };
}

/** ISO 261 / ISO 4014 / ISO 4032 extended metric sizes beyond M12 up to M200. */
export const EXTENDED_METRIC_BOLT_SIZES: readonly MetricBoltRow[] = [
  extMetricRow('M14', 14, 2, 1.5, 21, 8.8, 12.8),
  extMetricRow('M16', 16, 2, 1.5, 24, 10, 14.8),
  extMetricRow('M20', 20, 2.5, 1.5, 30, 12.5, 18),
  extMetricRow('M24', 24, 3, 2, 36, 15, 21.5),
  extMetricRow('M30', 30, 3.5, 2, 46, 18.7, 25.6),
  extMetricRow('M36', 36, 4, 3, 55, 22.5, 31),
  extMetricRow('M42', 42, 4.5, 3, 65, 26, 34),
  extMetricRow('M48', 48, 5, 3, 75, 30, 38),
  extMetricRow('M56', 56, 5.5, 4, 85, 35, 45),
  extMetricRow('M64', 64, 6, 4, 95, 40, 51),
  extMetricRow('M80', 80, 6, 4, r1(80 * 1.5), r1(80 * 0.625), r1(80 * 0.8)),
  extMetricRow('M100', 100, 6, 4, r1(100 * 1.5), r1(100 * 0.625), r1(100 * 0.8)),
  extMetricRow('M125', 125, 8, 6, r1(125 * 1.5), r1(125 * 0.625), r1(125 * 0.8)),
  extMetricRow('M140', 140, 8, 6, r1(140 * 1.5), r1(140 * 0.625), r1(140 * 0.8)),
  extMetricRow('M160', 160, 8, 6, r1(160 * 1.5), r1(160 * 0.625), r1(160 * 0.8)),
  extMetricRow('M180', 180, 8, 6, r1(180 * 1.5), r1(180 * 0.625), r1(180 * 0.8)),
  extMetricRow('M200', 200, 8, 6, r1(200 * 1.5), r1(200 * 0.625), r1(200 * 0.8)),
];

function extSaeRow(size: string, dIn: number, uncTpi: number, unfTpi: number): SaeBoltRow {
  const hexAFIn = r2(dIn * 1.5);
  return {
    size,
    dIn,
    uncTpi,
    unfTpi,
    hexAFIn,
    hexHIn: r2(dIn * 0.625),
    shcsDIn: r2(dIn * 1.5),
    shcsHIn: dIn,
    shcsKeyIn: r2(dIn * 0.75),
    btnDIn: r2(dIn * 1.75),
    btnHIn: r2(dIn * 0.55),
    btnKeyIn: r2(dIn * 0.625),
    flatDIn: r2(dIn * 1.9),
    flatHIn: r2(dIn * 0.55),
    flatKeyIn: r2(dIn * 0.625),
    nutAFIn: hexAFIn,
    nutHIn: r2(dIn * 0.875),
  };
}

/** Unified UNC/UNF sizes beyond 1/2" up to 2". */
export const EXTENDED_SAE_BOLT_SIZES: readonly SaeBoltRow[] = [
  extSaeRow('5/8', 0.625, 11, 18),
  extSaeRow('3/4', 0.75, 10, 16),
  extSaeRow('7/8', 0.875, 9, 14),
  extSaeRow('1', 1, 8, 12),
  extSaeRow('1-1/4', 1.25, 7, 12),
  extSaeRow('1-1/2', 1.5, 6, 12),
  extSaeRow('2', 2, 4.5, 12),
];

function trRow(code: string, dMm: number, pitchMm: number, defaultStarts = 1): TrThreadRow {
  const ac = pitchMm <= 1.5 ? 0.15 : pitchMm <= 5 ? 0.25 : 0.5;
  const lead = r1(pitchMm * defaultStarts);
  const label =
    defaultStarts > 1
      ? `${code} (P ${String(pitchMm)} · ${String(defaultStarts)}-start · Lead ${String(lead)} mm)`
      : `${code} (Ø ${String(dMm)} × ${String(pitchMm)} mm)`;
  return {
    code,
    label,
    dMm,
    pitchMm,
    defaultStarts,
    clearanceAcMm: ac,
    nutAFMm: Math.max(13, Math.round(dMm * 1.7)),
    nutHMm: Math.max(8, Math.round(dMm * 1.15)),
  };
}

/** ISO 2904 Trapezoidal 30 deg leadscrew sizes including multi-start Tr8x8. */
export const TR_THREAD_SIZES: readonly TrThreadRow[] = [
  trRow('Tr8x1.5', 8, 1.5, 1),
  trRow('Tr8x8', 8, 2, 4),
  trRow('Tr10x2', 10, 2, 1),
  trRow('Tr12x3', 12, 3, 1),
  trRow('Tr16x4', 16, 4, 1),
  trRow('Tr20x4', 20, 4, 1),
  trRow('Tr24x5', 24, 5, 1),
  trRow('Tr30x6', 30, 6, 1),
  trRow('Tr40x7', 40, 7, 1),
  trRow('Tr50x8', 50, 8, 1),
  trRow('Tr60x9', 60, 9, 1),
  trRow('Tr80x10', 80, 10, 1),
  trRow('Tr100x12', 100, 12, 1),
];

function acmeRow(code: string, dIn: number, tpi: number): AcmeThreadRow {
  const dMm = r2(dIn * 25.4);
  const pitchMm = r2(25.4 / tpi);
  return {
    code,
    label: `${code} ACME (Ø ${String(dMm)} mm · P ${String(pitchMm)} mm)`,
    dIn,
    tpi,
    nutAFMm: Math.max(11, Math.round(dMm * 1.65)),
    nutHMm: Math.max(7, Math.round(dMm * 1.05)),
  };
}

/** ASME B1.5 ACME 29 deg General Purpose sizes. */
export const ACME_THREAD_SIZES: readonly AcmeThreadRow[] = [
  acmeRow('1/4-16', 0.25, 16),
  acmeRow('3/8-12', 0.375, 12),
  acmeRow('1/2-10', 0.5, 10),
  acmeRow('5/8-8', 0.625, 8),
  acmeRow('3/4-6', 0.75, 6),
  acmeRow('1-5', 1, 5),
  acmeRow('1-1/2-4', 1.5, 4),
  acmeRow('2-4', 2, 4),
];
