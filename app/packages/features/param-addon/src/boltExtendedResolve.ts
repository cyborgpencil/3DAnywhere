import type { ParametricValues } from '@3da/core';
import { METRIC_BOLT_SIZES, SAE_BOLT_SIZES } from './boltData';
import type {
  BoltHeadDimsMm,
  BoltHeadStyle,
  BoltLengthMode,
  BoltPartMode,
  NutStyle,
  ResolvedBoltSpec,
} from './boltTables';
import { applyThreadFitToGeometry, resolveThreadFit, type ThreadFitSpec } from './threadFit';
import {
  EXTENDED_METRIC_BOLT_SIZES,
  EXTENDED_SAE_BOLT_SIZES,
  MAX_THREAD_STARTS,
  findAcmeThreadRow,
  findTrThreadRow,
  resolveAcmeThreadGeometry,
  resolveCustomThreadGeometry,
  resolveIsoThreadGeometry,
  resolveTrapezoidalThreadGeometry,
  type ThreadHand,
} from './threadProfiles';

const round3 = (n: number): number => Math.round(n * 1000) / 1000;
const r1 = (n: number): number => Math.round(n * 10) / 10;

export function resolveStartsValue(values: ParametricValues, fallback = 1): number {
  const raw = Number(values.threadStarts);
  if (!Number.isFinite(raw) || raw < 1) return fallback;
  return Math.max(1, Math.min(MAX_THREAD_STARTS, Math.round(raw)));
}

export function resolveHandValue(values: ParametricValues): ThreadHand {
  return values.threadHand === 'left' ? 'left' : 'right';
}

function resolveProportionalHead(
  dMm: number,
  headStyle: BoltHeadStyle,
  stdRef: string,
): BoltHeadDimsMm {
  switch (headStyle) {
    case 'hex': {
      const hexAF = r1(Math.max(4, 1.5 * dMm));
      return {
        headD: round3((hexAF * 2) / Math.sqrt(3)),
        headH: r1(Math.max(1.4, 0.625 * dMm)),
        hexAF,
        socketAF: 0,
        standardRef: stdRef,
      };
    }
    case 'shcs':
      return {
        headD: r1(Math.max(3.8, 1.55 * dMm)),
        headH: r1(Math.max(2, dMm)),
        hexAF: 0,
        socketAF: r1(Math.max(1.5, 0.72 * dMm)),
        standardRef: `${stdRef} (SHCS)`,
      };
    case 'button':
      return {
        headD: r1(Math.max(4.5, 1.75 * dMm)),
        headH: r1(Math.max(1.2, 0.55 * dMm)),
        hexAF: 0,
        socketAF: r1(Math.max(1.3, 0.58 * dMm)),
        standardRef: `${stdRef} (Button)`,
      };
    case 'flat':
      return {
        headD: r1(Math.max(4.8, 1.95 * dMm)),
        headH: r1(Math.max(1.2, 0.55 * dMm)),
        hexAF: 0,
        socketAF: r1(Math.max(1.3, 0.58 * dMm)),
        standardRef: `${stdRef} (Flat)`,
      };
  }
}

function resolveExtendedLengthMm(values: ParametricValues, lengthMode: BoltLengthMode): number {
  const raw =
    lengthMode === 'custom'
      ? Number(values.customLengthMm ?? 25)
      : Number(values.metricLength ?? 25);
  return round3(Number.isFinite(raw) ? raw : 25);
}

export type ExtendedResolveDeps = {
  readonly partMode: BoltPartMode;
  readonly nutStyle: NutStyle;
  readonly nutClearanceMm: number;
  readonly threadFit: ThreadFitSpec;
  readonly partialThread: boolean;
  readonly rodUnthreadedStartMm: number;
  readonly rodUnthreadedEndMm: number;
  readonly leadscrewNutLengthRatio: number;
  readonly isoThreadLen: (dMm: number, lengthMm: number) => number;
  readonly saeThreadLen: (dMm: number, lengthMm: number) => number;
  readonly nutStd: (system: 'tr' | 'acme' | 'custom', nutStyle: NutStyle) => string;
  readonly nutDims: (
    dMm: number,
    baseAFMm: number,
    baseHMm: number,
    nutStyle: NutStyle,
    ratio: number,
  ) => { readonly nutAFMm: number; readonly nutHMm: number };
  readonly threadChamfer: (
    values: ParametricValues,
    dMm: number,
    pitchMm: number,
  ) => {
    readonly modelThreads: boolean;
    readonly enableChamfer: boolean;
    readonly chamferMode: 'standard' | 'custom';
    readonly chamferSizeMm: number;
    readonly chamferAngleDeg: number;
  };
};

export function resolveTrBolt(
  values: ParametricValues,
  headStyle: BoltHeadStyle,
  lengthMode: BoltLengthMode,
  deps: ExtendedResolveDeps,
): ResolvedBoltSpec {
  const row = findTrThreadRow(values.trSize);
  const hand = resolveHandValue(values);
  const lengthMm = resolveExtendedLengthMm(values, lengthMode);
  const starts = resolveStartsValue(values, row.defaultStarts);
  const tp = applyThreadFitToGeometry(
    resolveTrapezoidalThreadGeometry(row, starts, hand, 0),
    deps.threadFit,
  );
  const head = resolveProportionalHead(row.dMm, headStyle, 'ISO 2904 Tr');
  const tc = deps.threadChamfer(values, row.dMm, tp.pitchMm);
  const handTag = hand === 'left' ? ' LH' : '';
  const startTag =
    tp.starts > 1 ? ` · ${String(tp.starts)}-start Lead ${String(tp.leadMm)} mm` : '';
  const nDims = deps.nutDims(
    row.dMm,
    row.nutAFMm,
    row.nutHMm,
    deps.nutStyle,
    deps.leadscrewNutLengthRatio,
  );
  return {
    system: 'tr',
    sizeLabel: row.code,
    threadSeries: 'coarse',
    headStyle,
    lengthMode,
    partMode: deps.partMode,
    nutStyle: deps.nutStyle,
    nutClearanceMm: deps.threadFit.radialClearanceMm,
    designation: `${row.code}${handTag} × ${String(lengthMm)} mm${startTag}`,
    threadLabel: `${String(tp.pitchMm)} mm Tr 30°${startTag}${handTag}`,
    headStandard: head.standardRef,
    nutStandard: deps.nutStd('tr', deps.nutStyle),
    dMm: row.dMm,
    pitchMm: tp.pitchMm,
    lengthMm,
    threadLengthMm: deps.partialThread ? deps.isoThreadLen(tp.majorDiaMm, lengthMm) : lengthMm,
    partialThread: deps.partialThread,
    rodUnthreadedStartMm: deps.rodUnthreadedStartMm,
    rodUnthreadedEndMm: deps.rodUnthreadedEndMm,
    leadscrewNutLengthRatio: deps.leadscrewNutLengthRatio,
    includeNut:
      deps.partMode !== 'bolt-only' &&
      deps.partMode !== 'threaded-rod' &&
      deps.partMode !== 'bolt-no-head',
    head,
    nutAFMm: nDims.nutAFMm,
    nutHMm: nDims.nutHMm,
    threadFit: deps.threadFit,
    threadProfile: tp,
    usesHelicalEngine: true,
    ...tc,
  };
}

export function resolveAcmeBolt(
  values: ParametricValues,
  headStyle: BoltHeadStyle,
  lengthMode: BoltLengthMode,
  deps: ExtendedResolveDeps,
): ResolvedBoltSpec {
  const row = findAcmeThreadRow(values.acmeSize);
  const hand = resolveHandValue(values);
  const lengthMm = resolveExtendedLengthMm(values, lengthMode);
  const starts = resolveStartsValue(values, 1);
  const tp = applyThreadFitToGeometry(
    resolveAcmeThreadGeometry(row, starts, hand, 0),
    deps.threadFit,
  );
  const nominalD = round3(row.dIn * 25.4);
  const head = resolveProportionalHead(nominalD, headStyle, 'ASME B1.5 ACME');
  const tc = deps.threadChamfer(values, nominalD, tp.pitchMm);
  const handTag = hand === 'left' ? ' LH' : '';
  const startTag = tp.starts > 1 ? ` · ${String(tp.starts)}-start` : '';
  const nDims = deps.nutDims(
    nominalD,
    row.nutAFMm,
    row.nutHMm,
    deps.nutStyle,
    deps.leadscrewNutLengthRatio,
  );
  return {
    system: 'acme',
    sizeLabel: `${row.code} ACME`,
    threadSeries: 'coarse',
    headStyle,
    lengthMode,
    partMode: deps.partMode,
    nutStyle: deps.nutStyle,
    nutClearanceMm: deps.threadFit.radialClearanceMm,
    designation: `${row.code} ACME${handTag} × ${String(lengthMm)} mm${startTag}`,
    threadLabel: `${String(row.tpi)} TPI ACME 29° (${String(tp.pitchMm)} mm)${handTag}`,
    headStandard: head.standardRef,
    nutStandard: deps.nutStd('acme', deps.nutStyle),
    dMm: nominalD,
    pitchMm: tp.pitchMm,
    lengthMm,
    threadLengthMm: deps.partialThread ? deps.saeThreadLen(nominalD, lengthMm) : lengthMm,
    partialThread: deps.partialThread,
    rodUnthreadedStartMm: deps.rodUnthreadedStartMm,
    rodUnthreadedEndMm: deps.rodUnthreadedEndMm,
    leadscrewNutLengthRatio: deps.leadscrewNutLengthRatio,
    includeNut:
      deps.partMode !== 'bolt-only' &&
      deps.partMode !== 'threaded-rod' &&
      deps.partMode !== 'bolt-no-head',
    head,
    nutAFMm: nDims.nutAFMm,
    nutHMm: nDims.nutHMm,
    threadFit: deps.threadFit,
    threadProfile: tp,
    usesHelicalEngine: true,
    ...tc,
  };
}

export function resolveCustomBolt(
  values: ParametricValues,
  headStyle: BoltHeadStyle,
  lengthMode: BoltLengthMode,
  deps: ExtendedResolveDeps,
): ResolvedBoltSpec {
  const hand = resolveHandValue(values);
  const lengthMm = resolveExtendedLengthMm(values, lengthMode);
  const rawD = Number(values.customMajorDiaMm ?? 20);
  const rawP = Number(values.customPitchMm ?? 2.5);
  const rawAng = Number(values.customFlankAngleDeg ?? 60);
  const crestFlatMm = Number(values.customCrestFlatMm ?? 0);
  const rootFlatMm = Number(values.customRootFlatMm ?? 0);
  const nominalD = round3(Number.isFinite(rawD) ? rawD : 20);
  const tp = applyThreadFitToGeometry(
    resolveCustomThreadGeometry({
      majorDiaMm: nominalD,
      pitchMm: round3(Number.isFinite(rawP) ? rawP : 2.5),
      starts: resolveStartsValue(values, 1),
      hand,
      flankAngleDeg: Number.isFinite(rawAng) ? rawAng : 60,
      crestFlatMm: Number.isFinite(crestFlatMm) ? crestFlatMm : 0,
      rootFlatMm: Number.isFinite(rootFlatMm) ? rootFlatMm : 0,
      radialClearanceMm: 0,
    }),
    deps.threadFit,
  );
  const head = resolveProportionalHead(nominalD, headStyle, 'Custom Helical');
  const tc = deps.threadChamfer(values, nominalD, tp.pitchMm);
  const handTag = hand === 'left' ? ' LH' : '';
  const nDims = deps.nutDims(
    nominalD,
    r1(Math.max(6, 1.5 * nominalD)),
    r1(Math.max(2, 0.8 * nominalD)),
    deps.nutStyle,
    deps.leadscrewNutLengthRatio,
  );
  return {
    system: 'custom',
    sizeLabel: `Ø${String(nominalD)}×${String(tp.pitchMm)}`,
    threadSeries: 'coarse',
    headStyle,
    lengthMode,
    partMode: deps.partMode,
    nutStyle: deps.nutStyle,
    nutClearanceMm: deps.threadFit.radialClearanceMm,
    designation: `Custom Ø${String(nominalD)} × P${String(tp.pitchMm)} (${String(tp.starts)}-start${handTag}) × ${String(lengthMm)} mm`,
    threadLabel: `P${String(tp.pitchMm)} / Lead ${String(tp.leadMm)} mm · ${String(tp.flankAngleDeg)}°${handTag}`,
    headStandard: head.standardRef,
    nutStandard: deps.nutStd('custom', deps.nutStyle),
    dMm: nominalD,
    pitchMm: tp.pitchMm,
    lengthMm,
    threadLengthMm: deps.partialThread ? deps.isoThreadLen(nominalD, lengthMm) : lengthMm,
    partialThread: deps.partialThread,
    rodUnthreadedStartMm: deps.rodUnthreadedStartMm,
    rodUnthreadedEndMm: deps.rodUnthreadedEndMm,
    leadscrewNutLengthRatio: deps.leadscrewNutLengthRatio,
    includeNut:
      deps.partMode !== 'bolt-only' &&
      deps.partMode !== 'threaded-rod' &&
      deps.partMode !== 'bolt-no-head',
    head,
    nutAFMm: nDims.nutAFMm,
    nutHMm: nDims.nutHMm,
    threadFit: deps.threadFit,
    threadProfile: tp,
    usesHelicalEngine: true,
    ...tc,
  };
}

export function buildFallbackFastenerSpec(
  dMm: number,
  lengthMm: number,
  headStyle: BoltHeadStyle,
  nutStyle: NutStyle,
  nutClearanceMm: number,
  partMode: BoltPartMode,
  nutStd: string,
): ResolvedBoltSpec {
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
    nutStandard: nutStd,
    dMm,
    pitchMm,
    lengthMm: round3(lengthMm),
    threadLengthMm: round3(lengthMm),
    partialThread: false,
    rodUnthreadedStartMm: 0,
    rodUnthreadedEndMm: 0,
    leadscrewNutLengthRatio: 1.75,
    includeNut:
      partMode !== 'bolt-only' && partMode !== 'threaded-rod' && partMode !== 'bolt-no-head',
    head,
    nutAFMm: r1(1.8 * dMm),
    nutHMm: r1(0.8 * dMm),
    modelThreads: false,
    threadFit: resolveThreadFit({}, false),
    threadProfile: resolveIsoThreadGeometry(dMm, pitchMm, 1, 'right', nutClearanceMm),
    usesHelicalEngine: false,
    enableChamfer: true,
    chamferMode: 'standard',
    chamferSizeMm: round3(Math.min(0.8 * pitchMm, dMm * 0.22)),
    chamferAngleDeg: 45,
  };
}

export function resolveByNominalDiameter(
  dMm: number,
  lengthMm: number,
  resolveBolt: (vals: ParametricValues) => ResolvedBoltSpec,
  nutStd: (sys: 'metric', style: NutStyle) => string,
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
    return resolveBolt({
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
  const saeHit = SAE_BOLT_SIZES.find((r) => Math.abs(r.dIn * 25.4 - dMm) <= 0.05);
  if (saeHit) {
    return resolveBolt({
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
    ...buildFallbackFastenerSpec(
      dMm,
      lengthMm,
      headStyle,
      nutStyle,
      nutClearanceMm,
      partMode,
      nutStd('metric', nutStyle),
    ),
    enableChamfer,
  };
}

export { EXTENDED_METRIC_BOLT_SIZES, EXTENDED_SAE_BOLT_SIZES };
