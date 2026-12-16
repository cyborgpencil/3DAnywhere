import type { ParamFieldSpec, ParametricValues } from '../document/parametricTypes';
import type { ThreadGeometryParams } from './threadProfiles';

export type ThreadFitPreset = 'tight' | 'snug' | 'standard' | 'loose' | 'very-loose' | 'custom';

export const THREAD_FIT_PRESET_CLEARANCE_MM: Readonly<
  Record<Exclude<ThreadFitPreset, 'custom'>, number>
> = {
  tight: 0.1,
  snug: 0.15,
  standard: 0.2,
  loose: 0.3,
  'very-loose': 0.4,
};

export const THREAD_FIT_PRESET_LABELS: Readonly<Record<ThreadFitPreset, string>> = {
  tight: 'Tight (0.10 mm/side)',
  snug: 'Snug (0.15 mm/side)',
  standard: 'Standard (0.20 mm/side)',
  loose: 'Loose (0.30 mm/side)',
  'very-loose': 'Very loose (0.40 mm/side)',
  custom: 'Custom',
};

export const LARGE_THREAD_HINT_DIA_MM = 60;
export const DEFAULT_CREST_TRUNCATION_MM = 0.1;
export const DEFAULT_ROOT_CLEARANCE_MM = 0.1;

export type ThreadFitSpec = {
  readonly preset: ThreadFitPreset;
  readonly presetLabel: string;
  readonly radialClearanceMm: number;
  readonly matesWithMetal: boolean;
  readonly externalRadialOffsetMm: number;
  readonly internalRadialOffsetMm: number;
  readonly crestTruncationMm: number;
  readonly rootClearanceMm: number;
  readonly firstTurnChamfer: boolean;
  readonly legacyMode: boolean;
};

const r3 = (n: number): number => Math.round(n * 1000) / 1000;

function clampMm(raw: unknown, fallback: number, min = 0, max = 1.0): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return r3(Math.max(min, Math.min(max, num)));
}

function parseFitPreset(raw: unknown): ThreadFitPreset {
  if (
    raw === 'tight' ||
    raw === 'snug' ||
    raw === 'standard' ||
    raw === 'loose' ||
    raw === 'very-loose' ||
    raw === 'custom'
  ) {
    return raw;
  }
  return 'standard';
}

/**
 * Resolves shared FDM thread fit and clearance settings.
 * Preserves legacy nut-bore-only behavior (`legacyMode: true`) when `useThreadsPlus` is false.
 */
export function resolveThreadFit(values: ParametricValues, useThreadsPlus: boolean): ThreadFitSpec {
  const legacyClearance = clampMm(values.nutClearanceMm, 0.2);
  if (!useThreadsPlus) {
    return {
      preset: 'standard',
      presetLabel: `Legacy (${String(legacyClearance)} mm bore)`,
      radialClearanceMm: legacyClearance,
      matesWithMetal: true,
      externalRadialOffsetMm: 0,
      internalRadialOffsetMm: r3(legacyClearance * 0.5),
      crestTruncationMm: 0,
      rootClearanceMm: 0,
      firstTurnChamfer: true,
      legacyMode: true,
    };
  }

  const preset = parseFitPreset(values.fitPreset);
  const radialClearanceMm =
    preset === 'custom'
      ? clampMm(values.fitRadialClearanceMm ?? values.nutClearanceMm, 0.2)
      : THREAD_FIT_PRESET_CLEARANCE_MM[preset];
  const matesWithMetal = values.fitMatesWithMetal === true;
  const split = matesWithMetal ? radialClearanceMm : r3(radialClearanceMm * 0.5);
  return {
    preset,
    presetLabel: THREAD_FIT_PRESET_LABELS[preset],
    radialClearanceMm,
    matesWithMetal,
    externalRadialOffsetMm: split,
    internalRadialOffsetMm: split,
    crestTruncationMm: clampMm(values.fitCrestTruncationMm, DEFAULT_CREST_TRUNCATION_MM),
    rootClearanceMm: clampMm(values.fitRootClearanceMm, DEFAULT_ROOT_CLEARANCE_MM),
    firstTurnChamfer: values.fitFirstTurnChamfer !== false,
    legacyMode: false,
  };
}

/**
 * Applies fit clearance, 50/50 vs mates-with-metal split, crest truncation, and root clearance
 * to base nominal `ThreadGeometryParams` for both external (bolt/rod) and internal (nut/hole) threads.
 */
export function applyThreadFitToGeometry(
  base: ThreadGeometryParams,
  fit: ThreadFitSpec,
): ThreadGeometryParams {
  if (fit.legacyMode) return base;
  const extOffsetD = 2 * fit.externalRadialOffsetMm;
  const intOffsetD = 2 * fit.internalRadialOffsetMm;
  const majorDiaMm = r3(
    Math.max(base.screwMinorDiaMm + 0.15, base.majorDiaMm - extOffsetD - 2 * fit.crestTruncationMm),
  );
  const screwMinorDiaMm = r3(
    Math.max(base.majorDiaMm * 0.25, base.screwMinorDiaMm - extOffsetD - 2 * fit.rootClearanceMm),
  );
  const pitchDiaMm = r3(Math.max(screwMinorDiaMm + 0.05, base.pitchDiaMm - extOffsetD));
  const nutMajorDiaMm = r3(base.nutMajorDiaMm + intOffsetD + 2 * fit.rootClearanceMm);
  const nutMinorDiaMm = r3(
    Math.min(nutMajorDiaMm - 0.15, base.nutMinorDiaMm + intOffsetD + 2 * fit.crestTruncationMm),
  );
  const halfAngleRad = (base.flankAngleDeg * 0.5 * Math.PI) / 180;
  const extraFlat = 2 * fit.crestTruncationMm * Math.tan(halfAngleRad);
  const crestFlatMm = r3(Math.min(base.pitchMm * 0.45, base.crestFlatMm + extraFlat));
  const rootFlatMm = r3(
    Math.min(
      base.pitchMm * 0.55,
      base.rootFlatMm + 2 * fit.rootClearanceMm * Math.tan(halfAngleRad),
    ),
  );
  return {
    ...base,
    majorDiaMm,
    screwMinorDiaMm,
    pitchDiaMm,
    nutMajorDiaMm,
    nutMinorDiaMm,
    crestFlatMm,
    rootFlatMm,
    radialClearanceMm: fit.radialClearanceMm,
  };
}

/** Returns a non-blocking FDM tolerance warning when diameter > 60 mm without Loose/Very loose fit. */
export function getLargeThreadFitHint(nominalDiaMm: number, fit: ThreadFitSpec): string | null {
  if (fit.legacyMode || nominalDiaMm <= LARGE_THREAD_HINT_DIA_MM) return null;
  if (fit.radialClearanceMm >= THREAD_FIT_PRESET_CLEARANCE_MM.loose - 1e-6) return null;
  return `Large thread (Ø ${String(r3(nominalDiaMm))} mm > 60 mm): FDM ~0.2% error — consider Loose (0.30 mm/side) or Very loose fit.`;
}

function makeFitClearanceDetailFields(section: string): readonly ParamFieldSpec[] {
  return [
    {
      key: 'fitCrestTruncationMm',
      label: 'Crest truncation (mm)',
      kind: 'length',
      section,
      defaultValue: DEFAULT_CREST_TRUNCATION_MM,
      min: 0,
      max: 1.0,
      step: 0.05,
      featureFlag: 'paramThreadsPlus',
      helpText: 'Flattens sharp thread crests slightly (default 0.10 mm) for cleaner FDM printing.',
    },
    {
      key: 'fitRootClearanceMm',
      label: 'Root clearance (mm)',
      kind: 'length',
      section,
      defaultValue: DEFAULT_ROOT_CLEARANCE_MM,
      min: 0,
      max: 1.0,
      step: 0.05,
      featureFlag: 'paramThreadsPlus',
      helpText: 'Extra depth at thread roots (default 0.10 mm) so mating crests never bottom out.',
    },
    {
      key: 'fitFirstTurnChamfer',
      label: 'First-turn chamfer',
      kind: 'boolean',
      section,
      defaultValue: true,
      featureFlag: 'paramThreadsPlus',
      helpText: 'Adds lead-in chamfers at the bolt tip and nut entry for easy engagement.',
    },
  ];
}

/** Returns shared Fit & Clearance UI fields gated behind `paramThreadsPlus`. */
export function makeThreadFitFields(section: string): readonly ParamFieldSpec[] {
  return [
    {
      key: 'fitPreset',
      label: 'Fit preset',
      kind: 'choice',
      section,
      defaultValue: 'standard',
      featureFlag: 'paramThreadsPlus',
      helpText: '3D-print radial flank gap per side (0.10..0.40 mm, or Custom).',
      options: [
        { value: 'tight', label: THREAD_FIT_PRESET_LABELS.tight },
        { value: 'snug', label: THREAD_FIT_PRESET_LABELS.snug },
        { value: 'standard', label: THREAD_FIT_PRESET_LABELS.standard },
        { value: 'loose', label: THREAD_FIT_PRESET_LABELS.loose },
        { value: 'very-loose', label: THREAD_FIT_PRESET_LABELS['very-loose'] },
        { value: 'custom', label: THREAD_FIT_PRESET_LABELS.custom },
      ],
    },
    {
      key: 'fitRadialClearanceMm',
      label: 'Radial clearance (mm/side)',
      kind: 'length',
      section,
      defaultValue: 0.2,
      min: 0,
      max: 1.0,
      step: 0.05,
      featureFlag: 'paramThreadsPlus',
      helpText:
        'Custom total flank clearance per side between mating external and internal threads.',
      disabledWhen: {
        key: 'fitPreset',
        notEquals: 'custom',
        reason: 'Switch Fit preset to Custom to enter a custom radial clearance.',
      },
    },
    {
      key: 'fitMatesWithMetal',
      label: 'Mates with metal',
      kind: 'boolean',
      section,
      defaultValue: false,
      featureFlag: 'paramThreadsPlus',
      helpText: 'Puts 100% of radial clearance on the printed part instead of splitting 50/50.',
    },
    ...makeFitClearanceDetailFields(section),
  ];
}
