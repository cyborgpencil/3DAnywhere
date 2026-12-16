import type { ParamFieldSpec } from '@3da/core';
import type { GripPatternParams } from './gripPatternTypes';

const NOT_NONE = {
  key: 'gripPattern',
  equals: 'none',
  reason: 'Pick a grip pattern other than None to enable pattern dimensions.',
} as const;

function buildPatternSelectionFields(defaults: Partial<GripPatternParams>): ParamFieldSpec[] {
  const sect = 'Grip Pattern';
  return [
    {
      key: 'gripPattern',
      label: 'Grip design',
      section: sect,
      kind: 'choice',
      defaultValue: defaults.pattern ?? 'diamond',
      options: [
        { value: 'diamond', label: 'Diamond knurl' },
        { value: 'heart', label: 'Raised hearts' },
        { value: 'ridges', label: 'Ridges (flutes)' },
        { value: 'dots', label: 'Raised dots' },
        { value: 'none', label: 'None (smooth)' },
      ],
      helpText: '2D tile contour repeated in unrolled cylinder coordinates.',
    },
    {
      key: 'gripRelief',
      label: 'Relief mode',
      section: sect,
      kind: 'choice',
      defaultValue: defaults.relief ?? 'raised',
      options: [
        { value: 'raised', label: 'Raised (proud)' },
        { value: 'cut', label: 'Cut (recessed)' },
      ],
      disabledWhen: NOT_NONE,
      helpText: 'Raised adds knurl crests outward; Cut recesses grooves into the outer wall.',
    },
    {
      key: 'gripSpacingMode',
      label: 'Spacing driven by',
      section: sect,
      kind: 'choice',
      defaultValue: defaults.spacingMode ?? 'pitch',
      options: [
        { value: 'pitch', label: 'Pitch (mm)' },
        { value: 'count', label: 'Count & rows' },
      ],
      disabledWhen: NOT_NONE,
      helpText: 'Drive pattern density by tile pitch in mm or explicit counts.',
    },
  ];
}

function buildSpacingFields(defaults: Partial<GripPatternParams>): ParamFieldSpec[] {
  const sect = 'Grip Pattern';
  const countReason = 'Switch Spacing to Pitch to drive tile spacing in mm.';
  const pitchReason = 'Switch Spacing to Count & rows to set exact counts.';
  return [
    {
      key: 'gripPitchAround',
      label: 'Pitch around (mm)',
      section: sect,
      kind: 'length',
      defaultValue: defaults.pitchAroundMm ?? 2.0,
      min: 0.8,
      max: 14,
      step: 0.2,
      disabledWhenAny: [NOT_NONE, { key: 'gripSpacingMode', equals: 'count', reason: countReason }],
      helpText: 'Circumferential spacing per tile (~2.0 mm gives ~88 diamonds on 56 mm OD).',
    },
    {
      key: 'gripCountAround',
      label: 'Count around',
      section: sect,
      kind: 'integer',
      defaultValue: defaults.countAround ?? 88,
      min: 8,
      max: 180,
      step: 2,
      disabledWhenAny: [NOT_NONE, { key: 'gripSpacingMode', equals: 'pitch', reason: pitchReason }],
      helpText: 'Number of tiles around the circumference.',
    },
    {
      key: 'gripPitchAlong',
      label: 'Pitch along (mm)',
      section: sect,
      kind: 'length',
      defaultValue: defaults.pitchAlongMm ?? 2.0,
      min: 0.8,
      max: 14,
      step: 0.2,
      disabledWhenAny: [NOT_NONE, { key: 'gripSpacingMode', equals: 'count', reason: countReason }],
      helpText: 'Axial row spacing along the grip band.',
    },
    {
      key: 'gripRows',
      label: 'Rows along band',
      section: sect,
      kind: 'integer',
      defaultValue: defaults.rows ?? 12,
      min: 2,
      max: 40,
      step: 1,
      disabledWhenAny: [NOT_NONE, { key: 'gripSpacingMode', equals: 'pitch', reason: pitchReason }],
      helpText: 'Number of axial grip rows across the active band.',
    },
  ];
}

function buildBandOnlyFields(defaults: Partial<GripPatternParams>): ParamFieldSpec[] {
  const sect = 'Grip Pattern';
  return [
    {
      key: 'gripBandStart',
      label: 'Band start Z (mm)',
      section: sect,
      kind: 'length',
      defaultValue: defaults.bandStartMm ?? 2.0,
      min: 0,
      max: 120,
      step: 0.5,
      disabledWhen: NOT_NONE,
      helpText: 'Starting height above base where the grip band begins.',
    },
    {
      key: 'gripBandHeight',
      label: 'Band height (mm)',
      section: sect,
      kind: 'length',
      defaultValue: defaults.bandHeightMm ?? 35.0,
      min: 4,
      max: 200,
      step: 1,
      disabledWhen: NOT_NONE,
      helpText: 'Nominal height span allocated to the grip band.',
    },
  ];
}

function buildReliefAndBandFields(
  defaults: Partial<GripPatternParams>,
  includeBandControls: boolean,
): ParamFieldSpec[] {
  const sect = 'Grip Pattern';
  return [
    {
      key: 'gripDepth',
      label: 'Relief depth (mm)',
      section: sect,
      kind: 'length',
      defaultValue: defaults.depthMm ?? 0.5,
      min: 0.15,
      max: 2.5,
      step: 0.05,
      disabledWhen: NOT_NONE,
      helpText: 'Radial protrusion (raised) or groove depth (cut).',
    },
    {
      key: 'gripHelixDeg',
      label: 'Helix angle (deg)',
      section: sect,
      kind: 'integer',
      slider: true,
      defaultValue: defaults.helixAngleDeg ?? 35,
      min: -60,
      max: 60,
      step: 5,
      disabledWhen: NOT_NONE,
      helpText: 'Helical twist / tile shear angle (-60° to +60°; 35° default for diamond knurl).',
    },
    ...(includeBandControls ? buildBandOnlyFields(defaults) : []),
    {
      key: 'gripMarginBottom',
      label: 'Bottom margin (mm)',
      section: sect,
      kind: 'length',
      defaultValue: defaults.marginBottomMm ?? 1.5,
      min: 0,
      max: 30,
      step: 0.5,
      disabledWhen: NOT_NONE,
      helpText: 'Smooth un-knurled inset from Band start.',
    },
    {
      key: 'gripMarginTop',
      label: 'Top margin (mm)',
      section: sect,
      kind: 'length',
      defaultValue: defaults.marginTopMm ?? 1.5,
      min: 0,
      max: 30,
      step: 0.5,
      disabledWhen: NOT_NONE,
      helpText: 'Smooth un-knurled inset from Band top.',
    },
  ];
}

/** Shared `Grip Pattern` field block reused by Grip Pattern Cylinder and Rugged Jar. */
export function buildGripPatternFields(
  defaults: Partial<GripPatternParams> = {},
  options: { readonly includeBandControls?: boolean | undefined } = {},
): ParamFieldSpec[] {
  const includeBand = options.includeBandControls ?? true;
  return [
    ...buildPatternSelectionFields(defaults),
    ...buildSpacingFields(defaults),
    ...buildReliefAndBandFields(defaults, includeBand),
  ];
}

/** Extracts `GripPatternParams` from resolved definition values. */
export function readGripPatternParams(
  v: Readonly<Record<string, number | string | boolean>>,
): GripPatternParams {
  const num = (k: string, fb: number): number => {
    const raw = v[k];
    return typeof raw === 'number' && Number.isFinite(raw) ? raw : fb;
  };
  return {
    pattern: typeof v.gripPattern === 'string' ? v.gripPattern : 'diamond',
    relief: v.gripRelief === 'cut' ? 'cut' : 'raised',
    spacingMode: v.gripSpacingMode === 'count' ? 'count' : 'pitch',
    pitchAroundMm: num('gripPitchAround', 2.0),
    countAround: Math.round(num('gripCountAround', 88)),
    pitchAlongMm: num('gripPitchAlong', 2.0),
    rows: Math.round(num('gripRows', 12)),
    depthMm: num('gripDepth', 0.5),
    helixAngleDeg: Math.round(num('gripHelixDeg', 35)),
    bandStartMm: num('gripBandStart', 2.0),
    bandHeightMm: num('gripBandHeight', 35.0),
    marginBottomMm: num('gripMarginBottom', 1.5),
    marginTopMm: num('gripMarginTop', 1.5),
  };
}
