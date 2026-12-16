import type { ParametricValues } from '@3da/core';
import type { MetricBoltRow, SaeBoltRow } from './boltData';
import type {
  BoltHeadDimsMm,
  BoltHeadStyle,
  BoltPartMode,
  BoltSystem,
  ChamferMode,
  NutStyle,
} from './boltTables';
import { r3 } from './ruggedBoxDims';

export const MM_PER_IN = 25.4;
const round3 = (n: number): number => Math.round(n * 1000) / 1000;
const r1 = (n: number): number => Math.round(n * 10) / 10;
export const inToMm = (inches: number): number => round3(inches * MM_PER_IN);

export function isHeadlessPartMode(partMode: BoltPartMode): boolean {
  return partMode === 'threaded-rod' || partMode === 'bolt-no-head' || partMode === 'rod-and-nut';
}

export function isLeadScrewNutStyle(style: NutStyle): boolean {
  return style === 'leadscrew-round' || style === 'leadscrew-flange';
}

const NUT_STANDARD_LABELS: Readonly<Record<NutStyle, string>> = {
  hex: 'ISO 4032',
  square: 'DIN 557',
  nyloc: 'DIN 985 / ISO 10511',
  flange: 'DIN 6923',
  wing: 'DIN 315',
  cap: 'DIN 1587',
  'leadscrew-round': 'Round Lead Nut',
  'leadscrew-flange': 'Flanged Lead Nut (4-hole)',
};

export function resolveNutStandard(system: BoltSystem, nutStyle: NutStyle): string {
  if (isLeadScrewNutStyle(nutStyle)) {
    const sysTag =
      system === 'tr'
        ? 'ISO 2904 Tr'
        : system === 'acme'
          ? 'ASME B1.5 ACME'
          : system === 'sae'
            ? 'ASME'
            : system === 'custom'
              ? 'Custom'
              : 'Metric';
    return `${sysTag} ${NUT_STANDARD_LABELS[nutStyle]}`;
  }
  if (system === 'tr') return 'ISO 2904 Tr';
  if (system === 'acme') return 'ASME B1.5 ACME';
  if (system === 'custom') return 'Custom Helical';
  if (nutStyle === 'hex') return system === 'sae' ? 'ASME B18.2.2' : 'ISO 4032';
  return system === 'sae'
    ? `ASME / ${NUT_STANDARD_LABELS[nutStyle]}`
    : NUT_STANDARD_LABELS[nutStyle];
}

export function metricHeadDims(row: MetricBoltRow, headStyle: BoltHeadStyle): BoltHeadDimsMm {
  switch (headStyle) {
    case 'hex':
      return {
        headD: round3((row.hexAF * 2) / Math.sqrt(3)),
        headH: row.hexH,
        hexAF: row.hexAF,
        socketAF: 0,
        standardRef: 'ISO 4017 / ISO 4014',
      };
    case 'shcs':
      return {
        headD: row.shcsD,
        headH: row.shcsH,
        hexAF: 0,
        socketAF: row.shcsKey,
        standardRef: 'ISO 4762 (DIN 912)',
      };
    case 'button':
      return {
        headD: row.btnD,
        headH: row.btnH,
        hexAF: 0,
        socketAF: row.btnKey,
        standardRef: 'ISO 7380-1',
      };
    case 'flat':
      return {
        headD: row.flatD,
        headH: row.flatH,
        hexAF: 0,
        socketAF: row.flatKey,
        standardRef: 'ISO 10642 (DIN 7991)',
      };
  }
}

export function saeHeadDims(row: SaeBoltRow, headStyle: BoltHeadStyle): BoltHeadDimsMm {
  switch (headStyle) {
    case 'hex': {
      const hexAF = inToMm(row.hexAFIn);
      return {
        headD: round3((hexAF * 2) / Math.sqrt(3)),
        headH: inToMm(row.hexHIn),
        hexAF,
        socketAF: 0,
        standardRef: 'ASME B18.2.1',
      };
    }
    case 'shcs':
      return {
        headD: inToMm(row.shcsDIn),
        headH: inToMm(row.shcsHIn),
        hexAF: 0,
        socketAF: inToMm(row.shcsKeyIn),
        standardRef: 'ASME B18.3 (SHCS)',
      };
    case 'button':
      return {
        headD: inToMm(row.btnDIn),
        headH: inToMm(row.btnHIn),
        hexAF: 0,
        socketAF: inToMm(row.btnKeyIn),
        standardRef: 'ASME B18.3 (Button)',
      };
    case 'flat':
      return {
        headD: inToMm(row.flatDIn),
        headH: inToMm(row.flatHIn),
        hexAF: 0,
        socketAF: inToMm(row.flatKeyIn),
        standardRef: 'ASME B18.3 (82° Flat)',
      };
  }
}

export function isoThreadLengthMm(dMm: number, lengthMm: number): number {
  const b = lengthMm <= 125 ? 2 * dMm + 6 : lengthMm <= 200 ? 2 * dMm + 12 : 2 * dMm + 25;
  return round3(Math.min(lengthMm, b));
}

export function saeThreadLengthMm(dMm: number, lengthMm: number): number {
  const b = lengthMm <= 152.4 ? 2 * dMm + 6.35 : 2 * dMm + 12.7;
  return round3(Math.min(lengthMm, b));
}

export function resolvePartMode(values: ParametricValues): BoltPartMode {
  if (
    values.partMode === 'bolt-and-nut' ||
    values.partMode === 'nut-only' ||
    values.partMode === 'bolt-only' ||
    values.partMode === 'threaded-rod' ||
    values.partMode === 'bolt-no-head' ||
    values.partMode === 'rod-and-nut'
  ) {
    return values.partMode;
  }
  return values.includeNut === true ? 'bolt-and-nut' : 'bolt-only';
}

export function resolveNutStyle(values: ParametricValues): NutStyle {
  const s = values.nutStyle;
  if (
    s === 'square' ||
    s === 'nyloc' ||
    s === 'flange' ||
    s === 'wing' ||
    s === 'cap' ||
    s === 'leadscrew-round' ||
    s === 'leadscrew-flange'
  ) {
    return s;
  }
  return 'hex';
}

export function resolveLeadscrewNutRatio(values: ParametricValues): number {
  const raw = Number(values.leadscrewNutLengthRatio ?? 1.75);
  if (!Number.isFinite(raw)) return 1.75;
  return round3(Math.max(1.5, Math.min(2.0, raw)));
}

export function resolveRodUnthreaded(values: ParametricValues): {
  readonly startMm: number;
  readonly endMm: number;
} {
  const s = Number(values.rodUnthreadedStartMm ?? 0);
  const e = Number(values.rodUnthreadedEndMm ?? 0);
  return {
    startMm: Number.isFinite(s) ? r3(Math.max(0, Math.min(100, s))) : 0,
    endMm: Number.isFinite(e) ? r3(Math.max(0, Math.min(100, e))) : 0,
  };
}

export function resolveNutDimsForStyle(
  dMm: number,
  baseAFMm: number,
  baseHMm: number,
  nutStyle: NutStyle,
  ratio: number,
): { readonly nutAFMm: number; readonly nutHMm: number } {
  if (!isLeadScrewNutStyle(nutStyle)) {
    return { nutAFMm: baseAFMm, nutHMm: baseHMm };
  }
  return { nutAFMm: baseAFMm, nutHMm: r1(Math.max(6, dMm * ratio)) };
}

export function resolveNutClearance(values: ParametricValues): number {
  const raw = Number(values.nutClearanceMm ?? 0.2);
  if (!Number.isFinite(raw)) return 0.2;
  return round3(Math.max(0, Math.min(1.0, raw)));
}

export function resolveThreadAndChamfer(
  values: ParametricValues,
  dMm: number,
  pitchMm: number,
): {
  readonly modelThreads: boolean;
  readonly enableChamfer: boolean;
  readonly chamferMode: ChamferMode;
  readonly chamferSizeMm: number;
  readonly chamferAngleDeg: number;
} {
  const modelThreads = values.modelThreads === true;
  const enableChamfer = values.enableChamfer !== false;
  const chamferMode: ChamferMode = values.chamferMode === 'custom' ? 'custom' : 'standard';
  const stdSizeMm = round3(Math.min(5.0, 0.8 * pitchMm, dMm * 0.22));
  const rawSize = Number(values.chamferSizeMm ?? stdSizeMm);
  const rawAngle = Number(values.chamferAngleDeg ?? 45);
  return {
    modelThreads,
    enableChamfer,
    chamferMode,
    chamferSizeMm: chamferMode === 'custom' ? round3(rawSize) : stdSizeMm,
    chamferAngleDeg: chamferMode === 'custom' ? Math.round(rawAngle) : 45,
  };
}
