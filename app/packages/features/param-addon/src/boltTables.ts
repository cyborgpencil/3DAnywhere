import type { ParametricValues } from '@3da/core';
import {
  METRIC_BOLT_SIZES,
  SAE_BOLT_SIZES,
  SAE_STD_LENGTHS_IN,
  type MetricBoltRow,
  type SaeBoltRow,
} from './boltData';

export {
  METRIC_BOLT_SIZES,
  METRIC_STD_LENGTHS_MM,
  SAE_BOLT_SIZES,
  SAE_STD_LENGTHS_IN,
  type MetricBoltRow,
  type SaeBoltRow,
} from './boltData';

export type BoltSystem = 'metric' | 'sae';
export type BoltThreadSeries = 'coarse' | 'fine';
export type BoltHeadStyle = 'hex' | 'shcs' | 'button' | 'flat';
export type BoltLengthMode = 'standard' | 'custom';
export type BoltPartMode = 'bolt-only' | 'bolt-and-nut' | 'nut-only';
export type NutStyle = 'hex' | 'square' | 'nyloc' | 'flange' | 'wing' | 'cap';
export type ChamferMode = 'standard' | 'custom';

export type BoltHeadDimsMm = {
  readonly headD: number;
  readonly headH: number;
  readonly hexAF: number;
  readonly socketAF: number;
  readonly standardRef: string;
};

export type ResolvedBoltSpec = {
  readonly system: BoltSystem;
  readonly sizeLabel: string;
  readonly threadSeries: BoltThreadSeries;
  readonly headStyle: BoltHeadStyle;
  readonly lengthMode: BoltLengthMode;
  readonly partMode: BoltPartMode;
  readonly nutStyle: NutStyle;
  readonly nutClearanceMm: number;
  readonly designation: string;
  readonly threadLabel: string;
  readonly headStandard: string;
  readonly nutStandard: string;
  readonly dMm: number;
  readonly pitchMm: number;
  readonly lengthMm: number;
  readonly threadLengthMm: number;
  readonly partialThread: boolean;
  readonly includeNut: boolean;
  readonly head: BoltHeadDimsMm;
  readonly nutAFMm: number;
  readonly nutHMm: number;
  readonly modelThreads: boolean;
  readonly enableChamfer: boolean;
  readonly chamferMode: ChamferMode;
  readonly chamferSizeMm: number;
  readonly chamferAngleDeg: number;
};

const NUT_STANDARD_LABELS: Readonly<Record<NutStyle, string>> = {
  hex: 'ISO 4032',
  square: 'DIN 557',
  nyloc: 'DIN 985 / ISO 10511',
  flange: 'DIN 6923',
  wing: 'DIN 315',
  cap: 'DIN 1587',
};

export function resolveNutStandard(system: BoltSystem, nutStyle: NutStyle): string {
  if (nutStyle === 'hex') return system === 'sae' ? 'ASME B18.2.2' : 'ISO 4032';
  return system === 'sae'
    ? `ASME / ${NUT_STANDARD_LABELS[nutStyle]}`
    : NUT_STANDARD_LABELS[nutStyle];
}

const MM_PER_IN = 25.4;
const round3 = (n: number): number => Math.round(n * 1000) / 1000;
const inToMm = (inches: number): number => round3(inches * MM_PER_IN);

const DEFAULT_METRIC_ROW: MetricBoltRow = {
  size: 'M6',
  dMm: 6.0,
  coarsePitchMm: 1.0,
  finePitchMm: 0.75,
  hexAF: 10.0,
  hexH: 4.0,
  shcsD: 10.0,
  shcsH: 6.0,
  shcsKey: 5.0,
  btnD: 10.5,
  btnH: 3.3,
  btnKey: 4.0,
  flatD: 12.0,
  flatH: 3.3,
  flatKey: 4.0,
  nutAF: 10.0,
  nutH: 5.2,
};

const DEFAULT_SAE_ROW: SaeBoltRow = {
  size: '1/4',
  dIn: 0.25,
  uncTpi: 20,
  unfTpi: 28,
  hexAFIn: 0.4375,
  hexHIn: 0.163,
  shcsDIn: 0.375,
  shcsHIn: 0.25,
  shcsKeyIn: 0.1875,
  btnDIn: 0.437,
  btnHIn: 0.132,
  btnKeyIn: 0.15625,
  flatDIn: 0.531,
  flatHIn: 0.161,
  flatKeyIn: 0.15625,
  nutAFIn: 0.4375,
  nutHIn: 0.219,
};

function metricHeadDims(row: MetricBoltRow, headStyle: BoltHeadStyle): BoltHeadDimsMm {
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

function saeHeadDims(row: SaeBoltRow, headStyle: BoltHeadStyle): BoltHeadDimsMm {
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

function isoThreadLengthMm(dMm: number, lengthMm: number): number {
  const b = lengthMm <= 125 ? 2 * dMm + 6 : lengthMm <= 200 ? 2 * dMm + 12 : 2 * dMm + 25;
  return round3(Math.min(lengthMm, b));
}

function saeThreadLengthMm(dMm: number, lengthMm: number): number {
  const b = lengthMm <= 152.4 ? 2 * dMm + 6.35 : 2 * dMm + 12.7;
  return round3(Math.min(lengthMm, b));
}

function resolvePartMode(values: ParametricValues): BoltPartMode {
  if (
    values.partMode === 'bolt-and-nut' ||
    values.partMode === 'nut-only' ||
    values.partMode === 'bolt-only'
  ) {
    return values.partMode;
  }
  return values.includeNut === true ? 'bolt-and-nut' : 'bolt-only';
}

function resolveNutStyle(values: ParametricValues): NutStyle {
  const s = values.nutStyle;
  if (s === 'square' || s === 'nyloc' || s === 'flange' || s === 'wing' || s === 'cap') return s;
  return 'hex';
}

function resolveNutClearance(values: ParametricValues): number {
  const raw = Number(values.nutClearanceMm ?? 0.2);
  if (!Number.isFinite(raw)) return 0.2;
  return round3(Math.max(0, Math.min(1.0, raw)));
}

function resolveThreadAndChamfer(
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
  const stdSizeMm = round3(Math.min(0.8 * pitchMm, dMm * 0.22));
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

function resolveMetricBolt(
  values: ParametricValues,
  threadSeries: BoltThreadSeries,
  headStyle: BoltHeadStyle,
  lengthMode: BoltLengthMode,
): ResolvedBoltSpec {
  const sizeKey = typeof values.metricSize === 'string' ? values.metricSize : 'M6';
  const row = METRIC_BOLT_SIZES.find((r) => r.size === sizeKey) ?? DEFAULT_METRIC_ROW;
  const pitchMm = threadSeries === 'fine' ? row.finePitchMm : row.coarsePitchMm;
  const stdLen = Number(values.metricLength ?? 25);
  const customLen = Number(values.customLengthMm ?? 25);
  const lengthMm = round3(
    lengthMode === 'custom'
      ? Number.isFinite(customLen)
        ? customLen
        : 25
      : Number.isFinite(stdLen)
        ? stdLen
        : 25,
  );
  const partialThread = values.partialThread === true;
  const partMode = resolvePartMode(values);
  const nutStyle = resolveNutStyle(values);
  const nutClearanceMm = resolveNutClearance(values);
  const includeNut = partMode !== 'bolt-only';
  const threadLengthMm = partialThread ? isoThreadLengthMm(row.dMm, lengthMm) : lengthMm;
  const head = metricHeadDims(row, headStyle);
  const tc = resolveThreadAndChamfer(values, row.dMm, pitchMm);
  return {
    system: 'metric',
    sizeLabel: row.size,
    threadSeries,
    headStyle,
    lengthMode,
    partMode,
    nutStyle,
    nutClearanceMm,
    designation: `${row.size} × ${String(pitchMm)} × ${String(lengthMm)} mm`,
    threadLabel: `${String(pitchMm)} mm (${threadSeries === 'fine' ? 'ISO Fine' : 'ISO Coarse'})`,
    headStandard: head.standardRef,
    nutStandard: resolveNutStandard('metric', nutStyle),
    dMm: row.dMm,
    pitchMm,
    lengthMm,
    threadLengthMm,
    partialThread,
    includeNut,
    head,
    nutAFMm: row.nutAF,
    nutHMm: row.nutH,
    ...tc,
  };
}

function resolveSaeBolt(
  values: ParametricValues,
  threadSeries: BoltThreadSeries,
  headStyle: BoltHeadStyle,
  lengthMode: BoltLengthMode,
): ResolvedBoltSpec {
  const sizeKey = typeof values.saeSize === 'string' ? values.saeSize : '1/4';
  const row = SAE_BOLT_SIZES.find((r) => r.size === sizeKey) ?? DEFAULT_SAE_ROW;
  const tpi = threadSeries === 'fine' ? row.unfTpi : row.uncTpi;
  const seriesCode = threadSeries === 'fine' ? 'UNF' : 'UNC';
  const pitchMm = round3(MM_PER_IN / tpi);
  const stdEntry = SAE_STD_LENGTHS_IN.find((l) => l.value === String(values.saeLength ?? '1')) ?? {
    value: '1',
    label: '1"',
    inches: 1,
  };
  const customLen = Number(values.customLengthMm ?? 25.4);
  const lengthMm = round3(
    lengthMode === 'custom'
      ? Number.isFinite(customLen)
        ? customLen
        : 25.4
      : inToMm(stdEntry.inches),
  );
  const lengthTag = lengthMode === 'custom' ? `${String(lengthMm)} mm` : stdEntry.label;
  const dMm = inToMm(row.dIn);
  const partialThread = values.partialThread === true;
  const partMode = resolvePartMode(values);
  const nutStyle = resolveNutStyle(values);
  const nutClearanceMm = resolveNutClearance(values);
  const includeNut = partMode !== 'bolt-only';
  const threadLengthMm = partialThread ? saeThreadLengthMm(dMm, lengthMm) : lengthMm;
  const head = saeHeadDims(row, headStyle);
  const tc = resolveThreadAndChamfer(values, dMm, pitchMm);
  return {
    system: 'sae',
    sizeLabel: row.size,
    threadSeries,
    headStyle,
    lengthMode,
    partMode,
    nutStyle,
    nutClearanceMm,
    designation: `${row.size}-${String(tpi)} ${seriesCode} × ${lengthTag}`,
    threadLabel: `${String(tpi)} TPI ${seriesCode} (${String(pitchMm)} mm)`,
    headStandard: head.standardRef,
    nutStandard: resolveNutStandard('sae', nutStyle),
    dMm,
    pitchMm,
    lengthMm,
    threadLengthMm,
    partialThread,
    includeNut,
    head,
    nutAFMm: inToMm(row.nutAFIn),
    nutHMm: inToMm(row.nutHIn),
    ...tc,
  };
}

/** Resolves all Metric ISO or SAE ASME bolt and nut dimensions in mm from form values. */
export function resolveBoltSpec(values: ParametricValues): ResolvedBoltSpec {
  const system: BoltSystem = values.system === 'sae' ? 'sae' : 'metric';
  const threadSeries: BoltThreadSeries = values.threadSeries === 'fine' ? 'fine' : 'coarse';
  const rawHead = values.headStyle;
  const headStyle: BoltHeadStyle =
    rawHead === 'shcs' || rawHead === 'button' || rawHead === 'flat' ? rawHead : 'hex';
  const lengthMode: BoltLengthMode = values.lengthMode === 'custom' ? 'custom' : 'standard';
  return system === 'sae'
    ? resolveSaeBolt(values, threadSeries, headStyle, lengthMode)
    : resolveMetricBolt(values, threadSeries, headStyle, lengthMode);
}

function fallbackFastenerSpec(
  dMm: number,
  lengthMm: number,
  headStyle: BoltHeadStyle,
  nutStyle: NutStyle,
  nutClearanceMm: number,
  partMode: BoltPartMode,
): ResolvedBoltSpec {
  const r1 = (n: number): number => Math.round(n * 10) / 10;
  const hexAF = r1(1.7 * dMm);
  const shcsD = r1(1.75 * dMm + 0.25);
  const head =
    headStyle === 'hex'
      ? {
          headD: round3((hexAF * 2) / Math.sqrt(3)),
          headH: r1(0.7 * dMm),
          hexAF,
          socketAF: 0,
          standardRef: 'ISO 4017',
        }
      : { headD: shcsD, headH: dMm, hexAF: 0, socketAF: r1(0.8 * dMm), standardRef: 'ISO 4762' };
  const pitchMm = r1(dMm * 0.16);
  return {
    system: 'metric',
    sizeLabel: `M${String(dMm)}`,
    threadSeries: 'coarse',
    headStyle,
    lengthMode: 'custom',
    partMode,
    nutStyle,
    nutClearanceMm,
    designation: `M${String(dMm)} × ${String(lengthMm)} mm`,
    threadLabel: `${String(pitchMm)} mm (ISO Coarse)`,
    headStandard: head.standardRef,
    nutStandard: resolveNutStandard('metric', nutStyle),
    dMm,
    pitchMm,
    lengthMm: round3(lengthMm),
    threadLengthMm: round3(lengthMm),
    partialThread: false,
    includeNut: partMode !== 'bolt-only',
    head,
    nutAFMm: r1(1.8 * dMm),
    nutHMm: r1(0.8 * dMm),
    modelThreads: false,
    enableChamfer: true,
    chamferMode: 'standard',
    chamferSizeMm: round3(Math.min(0.8 * pitchMm, dMm * 0.22)),
    chamferAngleDeg: 45,
  };
}

/** Resolves a standard fastener spec by nominal diameter (mm) for shared hardware reuse. */
export function resolveFastenerSpecByDiameter(
  dMm: number,
  lengthMm: number,
  opts?: {
    readonly headStyle?: BoltHeadStyle | undefined;
    readonly nutStyle?: NutStyle | undefined;
    readonly nutClearanceMm?: number | undefined;
    readonly partMode?: BoltPartMode | undefined;
    readonly enableChamfer?: boolean | undefined;
  },
): ResolvedBoltSpec {
  const headStyle = opts?.headStyle ?? 'shcs';
  const nutStyle = opts?.nutStyle ?? 'hex';
  const nutClearanceMm = opts?.nutClearanceMm ?? 0;
  const partMode = opts?.partMode ?? 'bolt-and-nut';
  const enableChamfer = opts?.enableChamfer ?? false;
  const metricHit = METRIC_BOLT_SIZES.find((r) => Math.abs(r.dMm - dMm) <= 0.05);
  if (metricHit) {
    return resolveBoltSpec({
      system: 'metric',
      metricSize: metricHit.size,
      threadSeries: 'coarse',
      headStyle,
      lengthMode: 'custom',
      customLengthMm: lengthMm,
      partMode,
      nutStyle,
      nutClearanceMm,
      enableChamfer,
    });
  }
  const saeHit = SAE_BOLT_SIZES.find((r) => Math.abs(r.dIn * MM_PER_IN - dMm) <= 0.05);
  if (saeHit) {
    return resolveBoltSpec({
      system: 'sae',
      saeSize: saeHit.size,
      threadSeries: 'coarse',
      headStyle,
      lengthMode: 'custom',
      customLengthMm: lengthMm,
      partMode,
      nutStyle,
      nutClearanceMm,
      enableChamfer,
    });
  }
  return {
    ...fallbackFastenerSpec(dMm, lengthMm, headStyle, nutStyle, nutClearanceMm, partMode),
    enableChamfer,
  };
}
