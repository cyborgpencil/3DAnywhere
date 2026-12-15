import { isFeatureEnabled, type ParametricValues } from '@3da/core';
import {
  DEFAULT_METRIC_ROW,
  DEFAULT_SAE_ROW,
  METRIC_BOLT_SIZES,
  SAE_BOLT_SIZES,
  SAE_STD_LENGTHS_IN,
  type MetricBoltRow,
  type SaeBoltRow,
} from './boltData';

import {
  buildFallbackFastenerSpec,
  resolveAcmeBolt,
  resolveByNominalDiameter,
  resolveCustomBolt,
  resolveHandValue,
  resolveStartsValue,
  resolveTrBolt,
  type ExtendedResolveDeps,
} from './boltExtendedResolve';
import { applyThreadFitToGeometry, resolveThreadFit, type ThreadFitSpec } from './threadFit';
import {
  EXTENDED_METRIC_BOLT_SIZES,
  EXTENDED_SAE_BOLT_SIZES,
  resolveIsoThreadGeometry,
  resolveUnifiedThreadGeometry,
  type ThreadGeometryParams,
} from './threadProfiles';

export {
  METRIC_BOLT_SIZES,
  METRIC_STD_LENGTHS_MM,
  SAE_BOLT_SIZES,
  SAE_STD_LENGTHS_IN,
  type MetricBoltRow,
  type SaeBoltRow,
} from './boltData';

export type BoltSystem = 'metric' | 'sae' | 'tr' | 'acme' | 'custom';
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
  readonly threadFit: ThreadFitSpec;
  readonly threadProfile: ThreadGeometryParams;
  readonly usesHelicalEngine: boolean;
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
  if (system === 'tr') return 'ISO 2904 Tr';
  if (system === 'acme') return 'ASME B1.5 ACME';
  if (system === 'custom') return 'Custom Helical';
  if (nutStyle === 'hex') return system === 'sae' ? 'ASME B18.2.2' : 'ISO 4032';
  return system === 'sae'
    ? `ASME / ${NUT_STANDARD_LABELS[nutStyle]}`
    : NUT_STANDARD_LABELS[nutStyle];
}

const MM_PER_IN = 25.4;
const round3 = (n: number): number => Math.round(n * 1000) / 1000;
const inToMm = (inches: number): number => round3(inches * MM_PER_IN);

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

const resolveStarts = resolveStartsValue;
const resolveHand = resolveHandValue;
const extendedDeps = (vals: ParametricValues): ExtendedResolveDeps => {
  const threadFit = resolveThreadFit(vals, true);
  return {
    partMode: resolvePartMode(vals),
    nutStyle: resolveNutStyle(vals),
    nutClearanceMm: threadFit.radialClearanceMm,
    threadFit,
    partialThread: vals.partialThread === true,
    isoThreadLen: isoThreadLengthMm,
    saeThreadLen: saeThreadLengthMm,
    nutStd: resolveNutStandard,
    threadChamfer: resolveThreadAndChamfer,
  };
};
const resolveTrOrAcmeOrCustom = (
  system: 'tr' | 'acme' | 'custom',
  vals: ParametricValues,
  headStyle: BoltHeadStyle,
  lengthMode: BoltLengthMode,
): ResolvedBoltSpec => {
  const deps = extendedDeps(vals);
  if (system === 'tr') return resolveTrBolt(vals, headStyle, lengthMode, deps);
  if (system === 'acme') return resolveAcmeBolt(vals, headStyle, lengthMode, deps);
  return resolveCustomBolt(vals, headStyle, lengthMode, deps);
};

function resolveMetricBolt(
  values: ParametricValues,
  threadSeries: BoltThreadSeries,
  headStyle: BoltHeadStyle,
  lengthMode: BoltLengthMode,
): ResolvedBoltSpec {
  const sizeKey = typeof values.metricSize === 'string' ? values.metricSize : 'M6';
  const allRows = [...METRIC_BOLT_SIZES, ...EXTENDED_METRIC_BOLT_SIZES];
  const row = allRows.find((r) => r.size === sizeKey) ?? DEFAULT_METRIC_ROW;
  const isExtended = !METRIC_BOLT_SIZES.some((r) => r.size === row.size);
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
  const starts = resolveStarts(values, 1);
  const hand = resolveHand(values);
  const includeNut = partMode !== 'bolt-only';
  const threadLengthMm = partialThread ? isoThreadLengthMm(row.dMm, lengthMm) : lengthMm;
  const head = metricHeadDims(row, headStyle);
  const tc = resolveThreadAndChamfer(values, row.dMm, pitchMm);
  const helical = isExtended || starts > 1 || hand === 'left';
  const useFitEngine = isFeatureEnabled('paramThreadsPlus') || helical;
  const threadFit = resolveThreadFit(values, useFitEngine);
  const tp = applyThreadFitToGeometry(
    resolveIsoThreadGeometry(row.dMm, pitchMm, starts, hand, useFitEngine ? 0 : nutClearanceMm),
    threadFit,
  );
  const handTag = hand === 'left' ? ' LH' : '';
  const startTag = starts > 1 ? ` ${String(starts)}-start` : '';
  return {
    system: 'metric',
    sizeLabel: row.size,
    threadSeries,
    headStyle,
    lengthMode,
    partMode,
    nutStyle,
    nutClearanceMm: threadFit.legacyMode ? nutClearanceMm : threadFit.radialClearanceMm,
    designation: `${row.size} × ${String(pitchMm)} × ${String(lengthMm)} mm${startTag}${handTag}`,
    threadLabel: `${String(pitchMm)} mm (${threadSeries === 'fine' ? 'ISO Fine' : 'ISO Coarse'})${startTag}${handTag}`,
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
    threadFit,
    threadProfile: tp,
    usesHelicalEngine: helical,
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
  const allRows = [...SAE_BOLT_SIZES, ...EXTENDED_SAE_BOLT_SIZES];
  const row = allRows.find((r) => r.size === sizeKey) ?? DEFAULT_SAE_ROW;
  const isExtended = !SAE_BOLT_SIZES.some((r) => r.size === row.size);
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
  const starts = resolveStarts(values, 1);
  const hand = resolveHand(values);
  const includeNut = partMode !== 'bolt-only';
  const threadLengthMm = partialThread ? saeThreadLengthMm(dMm, lengthMm) : lengthMm;
  const head = saeHeadDims(row, headStyle);
  const tc = resolveThreadAndChamfer(values, dMm, pitchMm);
  const helical = isExtended || starts > 1 || hand === 'left';
  const useFitEngine = isFeatureEnabled('paramThreadsPlus') || helical;
  const threadFit = resolveThreadFit(values, useFitEngine);
  const tp = applyThreadFitToGeometry(
    resolveUnifiedThreadGeometry(dMm, pitchMm, starts, hand, useFitEngine ? 0 : nutClearanceMm),
    threadFit,
  );
  const handTag = hand === 'left' ? ' LH' : '';
  const startTag = starts > 1 ? ` ${String(starts)}-start` : '';
  return {
    system: 'sae',
    sizeLabel: row.size,
    threadSeries,
    headStyle,
    lengthMode,
    partMode,
    nutStyle,
    nutClearanceMm: threadFit.legacyMode ? nutClearanceMm : threadFit.radialClearanceMm,
    designation: `${row.size}-${String(tpi)} ${seriesCode} × ${lengthTag}${startTag}${handTag}`,
    threadLabel: `${String(tpi)} TPI ${seriesCode} (${String(pitchMm)} mm)${startTag}${handTag}`,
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
    threadFit,
    threadProfile: tp,
    usesHelicalEngine: helical,
    ...tc,
  };
}

/** Resolves all Metric ISO, Unified SAE, Tr 30°, ACME 29°, or Custom fastener dims in mm. */
export function resolveBoltSpec(values: ParametricValues): ResolvedBoltSpec {
  const rawSys = values.system;
  const system: BoltSystem =
    rawSys === 'sae' || rawSys === 'tr' || rawSys === 'acme' || rawSys === 'custom'
      ? rawSys
      : 'metric';
  const threadSeries: BoltThreadSeries = values.threadSeries === 'fine' ? 'fine' : 'coarse';
  const rawHead = values.headStyle;
  const headStyle: BoltHeadStyle =
    rawHead === 'shcs' || rawHead === 'button' || rawHead === 'flat' ? rawHead : 'hex';
  const lengthMode: BoltLengthMode = values.lengthMode === 'custom' ? 'custom' : 'standard';
  if (system === 'tr' || system === 'acme' || system === 'custom') {
    return resolveTrOrAcmeOrCustom(system, values, headStyle, lengthMode);
  }
  return system === 'sae'
    ? resolveSaeBolt(values, threadSeries, headStyle, lengthMode)
    : resolveMetricBolt(values, threadSeries, headStyle, lengthMode);
}

/** Resolves a standard fastener spec by nominal diameter (mm) for shared hardware reuse. */
export function resolveFastenerSpecByDiameter(
  dMm: number,
  lengthMm: number,
  opts?: Parameters<typeof resolveByNominalDiameter>[4],
): ResolvedBoltSpec {
  return resolveByNominalDiameter(dMm, lengthMm, resolveBoltSpec, resolveNutStandard, opts);
}

export { buildFallbackFastenerSpec };
