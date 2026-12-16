import type { ParamChoiceOption, ParamFieldSpec, ParametricValues } from '@3da/core';
import { r3 } from './ruggedBoxDims';

export type TTrackProfileId = 'universal' | 'slim-19' | 'standard-19' | 'miter-34' | 'custom';

export type TTrackProfileDims = {
  readonly trackWidth: number;
  readonly depth: number;
  readonly slotInnerWidth: number;
  readonly slotOpening: number;
  readonly wallUnderLip: number;
  readonly lipThickness: number;
};

export type TTrackProfileSpec = TTrackProfileDims & {
  readonly id: Exclude<TTrackProfileId, 'custom'>;
  readonly label: string;
};

/**
 * Shared woodworking T-track cross-section table (reused by both Parametric T-Track and T-Track Inserts).
 * Slot inner/opening widths on Universal 3/4 in and Miter 3/4 in are photo/spec estimates to confirm physically.
 */
export const TTRACK_PROFILES: Readonly<
  Record<Exclude<TTrackProfileId, 'custom'>, TTrackProfileSpec>
> = {
  universal: {
    id: 'universal',
    label: 'Universal 3/4 × 3/8 in (19.05 × 9.5 mm)',
    trackWidth: 19.05,
    depth: 9.5,
    slotInnerWidth: 14.0,
    slotOpening: 8.5,
    wallUnderLip: 2.5,
    lipThickness: 2.2,
  },
  'slim-19': {
    id: 'slim-19',
    label: 'Slim 19 × 9.5 mm',
    trackWidth: 19.0,
    depth: 9.5,
    slotInnerWidth: 14.0,
    slotOpening: 9.2,
    wallUnderLip: 2.2,
    lipThickness: 2.2,
  },
  'standard-19': {
    id: 'standard-19',
    label: 'Standard 18.9 × 12.6 mm',
    trackWidth: 18.9,
    depth: 12.6,
    slotInnerWidth: 12.1,
    slotOpening: 8.3,
    wallUnderLip: 3.0,
    lipThickness: 2.6,
  },
  'miter-34': {
    id: 'miter-34',
    label: 'Miter 3/4 in (30.8 × 13.2 mm)',
    trackWidth: 30.8,
    depth: 13.2,
    slotInnerWidth: 23.8,
    slotOpening: 19.2,
    wallUnderLip: 3.2,
    lipThickness: 2.5,
  },
};

export const TTRACK_PROFILE_OPTIONS: readonly ParamChoiceOption[] = [
  { value: 'universal', label: TTRACK_PROFILES.universal.label },
  { value: 'slim-19', label: TTRACK_PROFILES['slim-19'].label },
  { value: 'standard-19', label: TTRACK_PROFILES['standard-19'].label },
  { value: 'miter-34', label: TTRACK_PROFILES['miter-34'].label },
  { value: 'custom', label: 'Custom dimensions' },
];

function num(v: ParametricValues, key: string, fallback: number): number {
  const raw = v[key];
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : fallback;
}

export function resolveTTrackProfileId(v: ParametricValues): TTrackProfileId {
  const raw = v.profilePreset;
  if (raw === 'slim-19' || raw === 'standard-19' || raw === 'miter-34' || raw === 'custom') {
    return raw;
  }
  return 'universal';
}

/** Resolves effective T-track slot & outer dimensions from either a built-in profile preset or Custom fields. */
export function resolveTTrackProfileDims(v: ParametricValues): {
  readonly profileId: TTrackProfileId;
  readonly label: string;
  readonly dims: TTrackProfileDims;
} {
  const profileId = resolveTTrackProfileId(v);
  const preset = profileId === 'custom' ? TTRACK_PROFILES.universal : TTRACK_PROFILES[profileId];
  if (profileId !== 'custom') {
    return {
      profileId,
      label: preset.label,
      dims: {
        trackWidth: preset.trackWidth,
        depth: preset.depth,
        slotInnerWidth: preset.slotInnerWidth,
        slotOpening: preset.slotOpening,
        wallUnderLip: preset.wallUnderLip,
        lipThickness: preset.lipThickness,
      },
    };
  }
  return {
    profileId,
    label: 'Custom T-Track',
    dims: {
      trackWidth: r3(num(v, 'trackWidth', preset.trackWidth)),
      depth: r3(num(v, 'depth', preset.depth)),
      slotInnerWidth: r3(num(v, 'slotInnerWidth', preset.slotInnerWidth)),
      slotOpening: r3(num(v, 'slotOpening', preset.slotOpening)),
      wallUnderLip: r3(num(v, 'wallUnderLip', preset.wallUnderLip)),
      lipThickness: r3(num(v, 'lipThickness', preset.lipThickness)),
    },
  };
}

function buildTrackSlotDimensionFields(section: string): ParamFieldSpec[] {
  const u = TTRACK_PROFILES.universal;
  const customOnly = {
    key: 'profilePreset',
    notEquals: 'custom',
    reason: 'Switch Profile preset to Custom dimensions to override slot geometry.',
  } as const;
  return [
    {
      key: 'slotInnerWidth',
      label: 'Slot inner width (mm)',
      section,
      kind: 'length',
      defaultValue: u.slotInnerWidth,
      min: 6,
      max: 45,
      step: 0.25,
      disabledWhen: customOnly,
      helpText: 'Wider lower T-slot pocket width holding bolt heads and sliders.',
    },
    {
      key: 'slotOpening',
      label: 'Slot opening (mm)',
      section,
      kind: 'length',
      defaultValue: u.slotOpening,
      min: 4,
      max: 35,
      step: 0.25,
      disabledWhen: customOnly,
      helpText: 'Top neck opening width between the overhanging track lips.',
    },
    {
      key: 'wallUnderLip',
      label: 'Floor thickness (mm)',
      section,
      kind: 'length',
      defaultValue: u.wallUnderLip,
      min: 1.2,
      max: 12,
      step: 0.1,
      disabledWhen: customOnly,
      helpText: 'Bottom floor wall below the T-slot and under the side lips.',
    },
    {
      key: 'lipThickness',
      label: 'Lip thickness (mm)',
      section,
      kind: 'length',
      defaultValue: u.lipThickness,
      min: 1.0,
      max: 8,
      step: 0.1,
      disabledWhen: customOnly,
      helpText: 'Vertical thickness of each top overhanging lip.',
    },
  ];
}

/** Shared profile field block for Parametric T-Track and T-Track Inserts. */
export function buildTTrackProfileFields(section = 'Track Profile'): ParamFieldSpec[] {
  const u = TTRACK_PROFILES.universal;
  const customOnly = {
    key: 'profilePreset',
    notEquals: 'custom',
    reason: 'Switch Profile preset to Custom dimensions to override slot geometry.',
  } as const;
  return [
    {
      key: 'profilePreset',
      label: 'Profile preset',
      section,
      kind: 'choice',
      defaultValue: 'universal',
      options: TTRACK_PROFILE_OPTIONS,
      helpText: 'Standard woodworking T-track profile (sets track width, depth, and T-slot).',
    },
    {
      key: 'trackWidth',
      label: 'Outer width (mm)',
      section,
      kind: 'length',
      defaultValue: u.trackWidth,
      min: 10,
      max: 60,
      step: 0.25,
      disabledWhen: customOnly,
      helpText: 'Overall aluminum extrusion or track width across Y (19.05 mm = 3/4 in).',
    },
    {
      key: 'depth',
      label: 'Track depth (mm)',
      section,
      kind: 'length',
      defaultValue: u.depth,
      min: 6,
      max: 30,
      step: 0.25,
      disabledWhen: customOnly,
      helpText: 'Overall track height from bottom face to top surface (9.5 mm = 3/8 in).',
    },
    ...buildTrackSlotDimensionFields(section),
  ];
}
