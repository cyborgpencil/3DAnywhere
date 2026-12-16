import { isFeatureEnabled, type ParametricValues } from '@3da/core';
import {
  DEFAULT_METRIC_ROW,
  DEFAULT_SAE_ROW,
  METRIC_BOLT_SIZES,
  SAE_BOLT_SIZES,
  SAE_STD_LENGTHS_IN,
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
import {
  MM_PER_IN,
  inToMm,
  isHeadlessPartMode,
  isLeadScrewNutStyle,
  isoThreadLengthMm,
  metricHeadDims,
  resolveLeadscrewNutRatio,
  resolveNutClearance,
  resolveNutDimsForStyle,
  resolveNutStandard,
  resolveNutStyle,
  resolvePartMode,
  resolveRodUnthreaded,
  resolveThreadAndChamfer,
  saeHeadDims,
  saeThreadLengthMm,
} from './boltTableHelpers';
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
export type BoltPartMode =
  'bolt-only' | 'bolt-and-nut' | 'nut-only' | 'threaded-rod' | 'bolt-no-head' | 'rod-and-nut';
export type NutStyle =
  'hex' | 'square' | 'nyloc' | 'flange' | 'wing' | 'cap' | 'leadscrew-round' | 'leadscrew-flange';
export type ChamferMode = 'standard' | 'custom';

export { isHeadlessPartMode, isLeadScrewNutStyle, resolveNutStandard };

const round3 = (n: number): number => Math.round(n * 1000) / 1000;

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
  readonly rodUnthreadedStartMm: number;
  readonly rodUnthreadedEndMm: number;
  readonly leadscrewNutLengthRatio: number;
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

const resolveStarts = resolveStartsValue;
const resolveHand = resolveHandValue;
const extendedDeps = (vals: ParametricValues): ExtendedResolveDeps => {
  const threadFit = resolveThreadFit(vals, true);
  const rodEnds = resolveRodUnthreaded(vals);
  return {
    partMode: resolvePartMode(vals),
    nutStyle: resolveNutStyle(vals),
    nutClearanceMm: threadFit.radialClearanceMm,
    threadFit,
    partialThread: vals.partialThread === true,
    rodUnthreadedStartMm: rodEnds.startMm,
    rodUnthreadedEndMm: rodEnds.endMm,
    leadscrewNutLengthRatio: resolveLeadscrewNutRatio(vals),
    isoThreadLen: isoThreadLengthMm,
    saeThreadLen: saeThreadLengthMm,
    nutStd: resolveNutStandard,
    nutDims: resolveNutDimsForStyle,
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
  const includeNut =
    partMode === 'bolt-and-nut' || partMode === 'nut-only' || partMode === 'rod-and-nut';
  const rodEnds = resolveRodUnthreaded(values);
  const leadRatio = resolveLeadscrewNutRatio(values);
  const nDims = resolveNutDimsForStyle(row.dMm, row.nutAF, row.nutH, nutStyle, leadRatio);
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
    rodUnthreadedStartMm: rodEnds.startMm,
    rodUnthreadedEndMm: rodEnds.endMm,
    leadscrewNutLengthRatio: leadRatio,
    includeNut,
    head,
    nutAFMm: nDims.nutAFMm,
    nutHMm: nDims.nutHMm,
    threadFit,
    threadProfile: tp,
    usesHelicalEngine: helical,
    ...tc,
  };
}

function resolveSaeLengthMm(
  values: ParametricValues,
  lengthMode: BoltLengthMode,
): {
  readonly lengthMm: number;
  readonly lengthTag: string;
} {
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
  return {
    lengthMm,
    lengthTag: lengthMode === 'custom' ? `${String(lengthMm)} mm` : stdEntry.label,
  };
}

function resolveSaeBolt(
  values: ParametricValues,
  threadSeries: BoltThreadSeries,
  headStyle: BoltHeadStyle,
  lengthMode: BoltLengthMode,
): ResolvedBoltSpec {
  const sizeKey = typeof values.saeSize === 'string' ? values.saeSize : '1/4';
  const row =
    [...SAE_BOLT_SIZES, ...EXTENDED_SAE_BOLT_SIZES].find((r) => r.size === sizeKey) ??
    DEFAULT_SAE_ROW;
  const isExtended = !SAE_BOLT_SIZES.some((r) => r.size === row.size);
  const tpi = threadSeries === 'fine' ? row.unfTpi : row.uncTpi;
  const seriesCode = threadSeries === 'fine' ? 'UNF' : 'UNC';
  const pitchMm = round3(MM_PER_IN / tpi);
  const { lengthMm, lengthTag } = resolveSaeLengthMm(values, lengthMode);
  const dMm = inToMm(row.dIn);
  const partMode = resolvePartMode(values);
  const nutStyle = resolveNutStyle(values);
  const nutClearanceMm = resolveNutClearance(values);
  const starts = resolveStarts(values, 1);
  const hand = resolveHand(values);
  const rodEnds = resolveRodUnthreaded(values);
  const leadRatio = resolveLeadscrewNutRatio(values);
  const nDims = resolveNutDimsForStyle(
    dMm,
    inToMm(row.nutAFIn),
    inToMm(row.nutHIn),
    nutStyle,
    leadRatio,
  );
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
    headStandard: saeHeadDims(row, headStyle).standardRef,
    nutStandard: resolveNutStandard('sae', nutStyle),
    dMm,
    pitchMm,
    lengthMm,
    threadLengthMm: values.partialThread === true ? saeThreadLengthMm(dMm, lengthMm) : lengthMm,
    partialThread: values.partialThread === true,
    rodUnthreadedStartMm: rodEnds.startMm,
    rodUnthreadedEndMm: rodEnds.endMm,
    leadscrewNutLengthRatio: leadRatio,
    includeNut:
      partMode === 'bolt-and-nut' || partMode === 'nut-only' || partMode === 'rod-and-nut',
    head: saeHeadDims(row, headStyle),
    nutAFMm: nDims.nutAFMm,
    nutHMm: nDims.nutHMm,
    threadFit,
    threadProfile: tp,
    usesHelicalEngine: helical,
    ...resolveThreadAndChamfer(values, dMm, pitchMm),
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
