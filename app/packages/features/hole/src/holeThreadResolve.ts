import {
  ACME_THREAD_SIZES,
  DEFAULT_CREST_TRUNCATION_MM,
  DEFAULT_ROOT_CLEARANCE_MM,
  EXTENDED_METRIC_BOLT_SIZES,
  EXTENDED_SAE_BOLT_SIZES,
  MAX_CUSTOM_THREAD_DIA_MM,
  MAX_THREAD_STARTS,
  MIN_CUSTOM_THREAD_DIA_MM,
  STANDARD_METRIC_THREAD_SIZES,
  STANDARD_SAE_THREAD_SIZES,
  TR_THREAD_SIZES,
  applyThreadFitToGeometry,
  findAcmeThreadRow,
  findTrThreadRow,
  getLargeThreadFitHint,
  resolveAcmeThreadGeometry,
  resolveCustomThreadGeometry,
  resolveIsoThreadGeometry,
  resolveThreadFit,
  resolveTrapezoidalThreadGeometry,
  resolveUnifiedThreadGeometry,
  type HoleThreadSpec,
  type ThreadGeometryParams,
} from '@3da/core';
import type { HoleThreadDraft } from './types';

const r3 = (n: number): number => Math.round(n * 1000) / 1000;

export const DEFAULT_THREAD_SIZE_BY_SYSTEM: Readonly<Record<HoleThreadDraft['system'], string>> = {
  metric: 'M10',
  sae: '1/4',
  tr: 'Tr8x8',
  acme: '1/2-10',
  custom: 'Custom',
};

/** Returns default M10×1.5 Standard-fit thread draft behind `paramThreadsPlus`. */
export function defaultHoleThreadDraft(): HoleThreadDraft {
  return {
    system: 'metric',
    sizeLabel: 'M10',
    threadSeries: 'coarse',
    customMajorDiaMm: 10,
    customPitchMm: 1.5,
    starts: 1,
    leftHand: false,
    flankAngleDeg: 60,
    crestFlatMm: 0,
    rootFlatMm: 0,
    fitPreset: 'standard',
    radialClearanceMm: 0.2,
    matesWithMetal: false,
    crestTruncationMm: DEFAULT_CREST_TRUNCATION_MM,
    rootClearanceMm: DEFAULT_ROOT_CLEARANCE_MM,
    firstTurnChamfer: true,
    entryMode: 'chamfer',
    cylinderAxis: null,
  };
}

/** Restores an editable `HoleThreadDraft` from a saved `HoleThreadSpec`. */
export function holeThreadDraftFromSpec(spec: HoleThreadSpec): HoleThreadDraft {
  return {
    system: spec.system,
    sizeLabel: spec.sizeLabel,
    threadSeries: spec.threadSeries ?? 'coarse',
    customMajorDiaMm: spec.majorDiaMm,
    customPitchMm: spec.pitchMm,
    starts: spec.starts,
    leftHand: spec.leftHand,
    flankAngleDeg: spec.flankAngleDeg,
    crestFlatMm: spec.crestFlatMm,
    rootFlatMm: spec.rootFlatMm,
    fitPreset: spec.fitPreset,
    radialClearanceMm: spec.radialClearanceMm,
    matesWithMetal: spec.matesWithMetal,
    crestTruncationMm: spec.crestTruncationMm,
    rootClearanceMm: spec.rootClearanceMm,
    firstTurnChamfer: spec.firstTurnChamfer,
    entryMode: spec.entryMode,
    cylinderAxis: spec.cylinderAxis ?? null,
  };
}

export function listSizesForThreadSystem(
  system: HoleThreadDraft['system'],
): readonly { readonly value: string; readonly label: string }[] {
  if (system === 'metric') {
    const allMetric = [
      ...STANDARD_METRIC_THREAD_SIZES.map((r) => ({
        value: r.size,
        label: `${r.size} (Ø ${String(r.dMm)} · P ${String(r.coarsePitchMm)})`,
      })),
      ...EXTENDED_METRIC_BOLT_SIZES.map((r) => ({
        value: r.size,
        label: `${r.size} (Ø ${String(r.dMm)} · P ${String(r.coarsePitchMm)})`,
      })),
    ];
    return allMetric;
  }
  if (system === 'sae') {
    return [...STANDARD_SAE_THREAD_SIZES, ...EXTENDED_SAE_BOLT_SIZES].map((r) => ({
      value: r.size,
      label: `${r.size}" (${String(r.uncTpi)}/${String(r.unfTpi)} TPI)`,
    }));
  }
  if (system === 'tr') {
    return TR_THREAD_SIZES.map((r) => ({ value: r.code, label: r.label }));
  }
  if (system === 'acme') {
    return ACME_THREAD_SIZES.map((r) => ({ value: r.code, label: r.label }));
  }
  return [{ value: 'custom', label: 'Custom helical thread' }];
}

function resolveNominalGeometry(thread: HoleThreadDraft): {
  readonly base: ThreadGeometryParams;
  readonly nominalDiaMm: number;
  readonly sizeLabel: string;
} {
  const hand = thread.leftHand ? 'left' : 'right';
  const starts = Math.max(1, Math.min(MAX_THREAD_STARTS, Math.round(thread.starts || 1)));
  if (thread.system === 'metric') {
    const all = [...STANDARD_METRIC_THREAD_SIZES, ...EXTENDED_METRIC_BOLT_SIZES];
    const row = all.find((r) => r.size === thread.sizeLabel) ?? all[7] ?? all[0];
    if (!row) throw new Error('Metric thread size table is empty.');
    const pitch = thread.threadSeries === 'fine' ? row.finePitchMm : row.coarsePitchMm;
    return {
      base: resolveIsoThreadGeometry(row.dMm, pitch, starts, hand, 0),
      nominalDiaMm: row.dMm,
      sizeLabel: row.size,
    };
  }
  if (thread.system === 'sae') {
    const all = [...STANDARD_SAE_THREAD_SIZES, ...EXTENDED_SAE_BOLT_SIZES];
    const row = all.find((r) => r.size === thread.sizeLabel) ?? all[5] ?? all[0];
    if (!row) throw new Error('SAE thread size table is empty.');
    const tpi = thread.threadSeries === 'fine' ? row.unfTpi : row.uncTpi;
    const dMm = r3(row.dIn * 25.4);
    const pitch = r3(25.4 / tpi);
    return {
      base: resolveUnifiedThreadGeometry(dMm, pitch, starts, hand, 0),
      nominalDiaMm: dMm,
      sizeLabel: row.size,
    };
  }
  if (thread.system === 'tr') {
    const row = findTrThreadRow(thread.sizeLabel);
    return {
      base: resolveTrapezoidalThreadGeometry(row, thread.starts, hand, 0),
      nominalDiaMm: row.dMm,
      sizeLabel: row.code,
    };
  }
  if (thread.system === 'acme') {
    const row = findAcmeThreadRow(thread.sizeLabel);
    const base = resolveAcmeThreadGeometry(row, starts, hand, 0);
    return { base, nominalDiaMm: base.majorDiaMm, sizeLabel: row.code };
  }
  const dia = Math.max(
    MIN_CUSTOM_THREAD_DIA_MM,
    Math.min(
      MAX_CUSTOM_THREAD_DIA_MM,
      Number.isFinite(thread.customMajorDiaMm) ? thread.customMajorDiaMm : 10,
    ),
  );
  const pitch = Math.max(
    0.4,
    Math.min(25, Number.isFinite(thread.customPitchMm) ? thread.customPitchMm : 1.5),
  );
  const base = resolveCustomThreadGeometry({
    majorDiaMm: dia,
    pitchMm: pitch,
    starts,
    hand,
    flankAngleDeg: thread.flankAngleDeg || 60,
    crestFlatMm: thread.crestFlatMm > 0 ? thread.crestFlatMm : undefined,
    rootFlatMm: thread.rootFlatMm > 0 ? thread.rootFlatMm : undefined,
    radialClearanceMm: 0,
  });
  return { base, nominalDiaMm: dia, sizeLabel: `Ø${String(r3(dia))}×${String(r3(pitch))}` };
}

/** Resolves fit-adjusted `HoleThreadSpec`, `> 60 mm` hint, and human summary for Hole panel & kernel. */
export function resolveHoleThreadSpec(
  thread: HoleThreadDraft,
  mode: 'threaded' | 'external-thread',
): {
  readonly spec: HoleThreadSpec;
  readonly nominalDiaMm: number;
  readonly fitHint: string | null;
  readonly summaryText: string;
} {
  const { base, nominalDiaMm, sizeLabel } = resolveNominalGeometry(thread);
  const fit = resolveThreadFit(
    {
      fitPreset: thread.fitPreset,
      fitRadialClearanceMm: thread.radialClearanceMm,
      fitMatesWithMetal: thread.matesWithMetal,
      fitCrestTruncationMm: thread.crestTruncationMm,
      fitRootClearanceMm: thread.rootClearanceMm,
      fitFirstTurnChamfer: thread.firstTurnChamfer,
    },
    true,
  );
  const adj = applyThreadFitToGeometry(base, fit);
  const isExt = mode === 'external-thread';
  const majorDiaMm = isExt ? adj.majorDiaMm : adj.nutMajorDiaMm;
  const minorDiaMm = isExt ? adj.screwMinorDiaMm : adj.nutMinorDiaMm;
  const splitText = fit.matesWithMetal ? '100% printed' : '50/50 split';
  const summaryText = `${sizeLabel} · ${isExt ? 'Ext' : 'Bore'} Major Ø ${String(majorDiaMm)} · Minor Ø ${String(minorDiaMm)} mm (${fit.presetLabel}, ${splitText})`;

  const spec: HoleThreadSpec = {
    system: thread.system,
    sizeLabel,
    ...(thread.system === 'metric' || thread.system === 'sae'
      ? { threadSeries: thread.threadSeries }
      : {}),
    fitPreset: fit.preset,
    radialClearanceMm: fit.radialClearanceMm,
    matesWithMetal: fit.matesWithMetal,
    crestTruncationMm: fit.crestTruncationMm,
    rootClearanceMm: fit.rootClearanceMm,
    firstTurnChamfer: fit.firstTurnChamfer,
    entryMode: isExt ? (fit.firstTurnChamfer ? 'chamfer' : 'none') : thread.entryMode,
    standard: adj.standard,
    majorDiaMm,
    minorDiaMm,
    pitchMm: adj.pitchMm,
    leadMm: adj.leadMm,
    starts: adj.starts,
    leftHand: adj.hand === 'left',
    flankAngleDeg: adj.flankAngleDeg,
    crestFlatMm: adj.crestFlatMm,
    rootFlatMm: adj.rootFlatMm,
    ...(isExt && thread.cylinderAxis ? { cylinderAxis: thread.cylinderAxis } : {}),
  };

  return {
    spec,
    nominalDiaMm,
    fitHint: getLargeThreadFitHint(nominalDiaMm, fit),
    summaryText,
  };
}

/** Auto-matches a picked boss diameter to the closest Metric size (or switches to Custom). */
export function matchClosestThreadForDiameter(
  diaMm: number,
  prev: HoleThreadDraft,
): HoleThreadDraft {
  const allMetric = [...STANDARD_METRIC_THREAD_SIZES, ...EXTENDED_METRIC_BOLT_SIZES];
  let best = allMetric[0];
  let bestDiff = Infinity;
  for (const row of allMetric) {
    const diff = Math.abs(row.dMm - diaMm);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = row;
    }
  }
  if (best && bestDiff <= 0.45) {
    return {
      ...prev,
      system: 'metric',
      sizeLabel: best.size,
      threadSeries: 'coarse',
      sizeAutoMatched: true,
    };
  }
  const clampedDia = r3(
    Math.max(MIN_CUSTOM_THREAD_DIA_MM, Math.min(MAX_CUSTOM_THREAD_DIA_MM, diaMm)),
  );
  const pitch = r3(Math.max(0.5, Math.min(8, Math.round(clampedDia * 0.15 * 4) / 4)));
  return {
    ...prev,
    system: 'custom',
    sizeLabel: 'custom',
    customMajorDiaMm: clampedDia,
    customPitchMm: pitch,
    sizeAutoMatched: true,
  };
}
