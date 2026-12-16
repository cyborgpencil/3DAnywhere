import {
  ACME_THREAD_SIZES,
  STANDARD_METRIC_THREAD_SIZES,
  STANDARD_SAE_THREAD_SIZES,
  TR_THREAD_SIZES,
  type ParamDisabledWhen,
  type ParamFieldSpec,
} from '@3da/core';
import { legKey, type LBracketHoleType } from './lBracketHoles';
import { EXTENDED_METRIC_BOLT_SIZES, EXTENDED_SAE_BOLT_SIZES } from './threadProfiles';

function buildLegGridFields(
  leg: 'A' | 'B',
  section: string,
  noHoles: ParamDisabledWhen,
): readonly ParamFieldSpec[] {
  const labelPrefix = `Leg ${leg}`;
  const k = (s: string) => legKey(leg, s);
  return [
    {
      key: k(''),
      label: `${labelPrefix} length (mm)`,
      kind: 'length',
      section,
      defaultValue: 101.6,
      min: 20,
      max: 1000,
      step: 1,
    },
    {
      key: k('Holes'),
      label: `${labelPrefix} holes`,
      kind: 'integer',
      section,
      defaultValue: 2,
      min: 0,
      step: 1,
    },
    {
      key: k('HoleRows'),
      label: `${labelPrefix} hole rows`,
      kind: 'integer',
      section,
      defaultValue: 1,
      min: 1,
      step: 1,
      disabledWhen: noHoles,
    },
    {
      key: k('HoleType'),
      label: `${labelPrefix} hole type`,
      kind: 'choice',
      section,
      defaultValue: 'simple',
      disabledWhen: noHoles,
      options: [
        { value: 'simple', label: 'Simple' },
        { value: 'counterbore', label: 'Counterbore' },
        { value: 'countersink', label: 'Countersink' },
        { value: 'counterdrill', label: 'Counterdrill' },
        {
          value: 'threaded',
          label: 'Tapped / Threaded',
          disabledWhenFlagOff: 'paramThreadsPlus',
          disabledNote:
            'Tapped / Threaded holes require paramThreadsPlus (?flag-paramThreadsPlus=1).',
        },
      ],
    },
  ];
}

function buildLegSpacingFields(
  leg: 'A' | 'B',
  section: string,
  noHoles: ParamDisabledWhen,
): readonly ParamFieldSpec[] {
  const labelPrefix = `Leg ${leg}`;
  const k = (s: string) => legKey(leg, s);
  return [
    {
      key: k('HoleDia'),
      label: `${labelPrefix} hole Ø (mm)`,
      kind: 'length',
      section,
      defaultValue: 9.525,
      min: 1.5,
      max: 120,
      step: 0.25,
      disabledWhenAny: [
        noHoles,
        {
          key: k('HoleType'),
          equals: 'threaded',
          reason: 'Diameter comes from the selected thread size.',
        },
      ],
    },
    {
      key: k('HoleEdgeOffset'),
      label: `${labelPrefix} edge offset (mm)`,
      kind: 'length',
      section,
      defaultValue: 15,
      min: 2,
      step: 1,
      disabledWhen: noHoles,
    },
    {
      key: k('HoleSpacing'),
      label: `${labelPrefix} hole spacing (mm)`,
      kind: 'length',
      section,
      defaultValue: 22,
      min: 2,
      step: 1,
      disabledWhenAny: [
        noHoles,
        {
          key: k('Holes'),
          equals: 1,
          reason: `Set ${labelPrefix} holes to at least 2 to adjust spacing.`,
        },
      ],
    },
    {
      key: k('HoleRowSpacing'),
      label: `${labelPrefix} row spacing (mm)`,
      kind: 'length',
      section,
      defaultValue: 20,
      min: 2,
      step: 1,
      disabledWhenAny: [
        noHoles,
        {
          key: k('HoleRows'),
          equals: 1,
          reason: `Set ${labelPrefix} hole rows to at least 2 to adjust row spacing.`,
        },
      ],
    },
  ];
}

function buildLegSubtypeFields(
  leg: 'A' | 'B',
  section: string,
  noHoles: ParamDisabledWhen,
): readonly ParamFieldSpec[] {
  const labelPrefix = `Leg ${leg}`;
  const k = (s: string) => legKey(leg, s);
  const showType = (types: readonly LBracketHoleType[]) => ({ key: k('HoleType'), in: types });
  return [
    {
      key: k('HoleCbDia'),
      label: `${labelPrefix} C'bore / C'drill Ø (mm)`,
      kind: 'length',
      section,
      defaultValue: 15,
      min: 2,
      max: 160,
      step: 0.25,
      showWhen: showType(['counterbore', 'counterdrill']),
      disabledWhen: noHoles,
    },
    {
      key: k('HoleCbDepth'),
      label: `${labelPrefix} C'bore depth (mm)`,
      kind: 'length',
      section,
      defaultValue: 2.5,
      min: 0.4,
      max: 24,
      step: 0.2,
      showWhen: showType(['counterbore', 'counterdrill']),
      disabledWhen: noHoles,
    },
    {
      key: k('HoleCsDia'),
      label: `${labelPrefix} C'sink Ø (mm)`,
      kind: 'length',
      section,
      defaultValue: 15,
      min: 2,
      max: 160,
      step: 0.25,
      showWhen: showType(['countersink']),
      disabledWhen: noHoles,
    },
    {
      key: k('HoleCsAnglePreset'),
      label: `${labelPrefix} angle preset`,
      kind: 'choice',
      section,
      defaultValue: '90',
      showWhen: showType(['countersink', 'counterdrill']),
      disabledWhen: noHoles,
      options: [
        { value: '82', label: '82° (SAE Flat)' },
        { value: '90', label: '90° (ISO Metric)' },
        { value: '100', label: '100° (Aerospace)' },
        { value: 'custom', label: 'Custom (°)' },
      ],
    },
    {
      key: k('HoleCsCustomAngle'),
      label: `${labelPrefix} custom angle (°)`,
      kind: 'integer',
      section,
      defaultValue: 90,
      min: 10,
      max: 170,
      step: 1,
      showWhen: [
        showType(['countersink', 'counterdrill']),
        { key: k('HoleCsAnglePreset'), in: ['custom'] },
      ],
      disabledWhen: noHoles,
    },
  ];
}

function buildLegThreadStandardFields(
  leg: 'A' | 'B',
  section: string,
  noHoles: ParamDisabledWhen,
): readonly ParamFieldSpec[] {
  const labelPrefix = `Leg ${leg}`;
  const k = (s: string) => legKey(leg, s);
  const showType = { key: k('HoleType'), in: ['threaded' as LBracketHoleType] };
  return [
    {
      key: k('HoleThreadStandard'),
      label: `${labelPrefix} thread std`,
      kind: 'choice',
      section,
      defaultValue: 'metric',
      featureFlag: 'paramThreadsPlus',
      showWhen: showType,
      disabledWhen: noHoles,
      options: [
        { value: 'metric', label: 'ISO Metric (60°)' },
        { value: 'sae', label: 'SAE UNC (60°)' },
        { value: 'tr', label: 'ISO Tr (30°)' },
        { value: 'acme', label: 'ACME (29°)' },
        { value: 'custom', label: 'Custom helical' },
      ],
    },
    {
      key: k('HoleCustomThreadDia'),
      label: `${labelPrefix} thread Ø (mm)`,
      kind: 'length',
      section,
      defaultValue: 10,
      min: 2,
      max: 200,
      step: 0.5,
      featureFlag: 'paramThreadsPlus',
      showWhen: [showType, { key: k('HoleThreadStandard'), in: ['custom'] }],
      disabledWhen: noHoles,
    },
    {
      key: k('HoleCustomThreadPitch'),
      label: `${labelPrefix} pitch (mm)`,
      kind: 'length',
      section,
      defaultValue: 1.5,
      min: 0.4,
      max: 25,
      step: 0.1,
      featureFlag: 'paramThreadsPlus',
      showWhen: [showType, { key: k('HoleThreadStandard'), in: ['custom'] }],
      disabledWhen: noHoles,
    },
    {
      key: k('HoleThreadFit'),
      label: `${labelPrefix} thread fit`,
      kind: 'choice',
      section,
      defaultValue: 'standard',
      featureFlag: 'paramThreadsPlus',
      showWhen: showType,
      disabledWhen: noHoles,
      options: [
        { value: 'tight', label: 'Tight (0.10 mm)' },
        { value: 'snug', label: 'Snug (0.15 mm)' },
        { value: 'standard', label: 'Standard (0.20 mm)' },
        { value: 'loose', label: 'Loose (0.30 mm)' },
        { value: 'very-loose', label: 'Very loose (0.40 mm)' },
      ],
    },
  ];
}

function buildLegThreadSizeFields(
  leg: 'A' | 'B',
  section: string,
  noHoles: ParamDisabledWhen,
): readonly ParamFieldSpec[] {
  const labelPrefix = `Leg ${leg}`;
  const k = (s: string) => legKey(leg, s);
  const showType = { key: k('HoleType'), in: ['threaded' as LBracketHoleType] };
  const metricOpts = [...STANDARD_METRIC_THREAD_SIZES, ...EXTENDED_METRIC_BOLT_SIZES].map((r) => ({
    value: r.size,
    label: `${r.size} (Ø ${String(r.dMm)} mm)`,
  }));
  const saeOpts = [...STANDARD_SAE_THREAD_SIZES, ...EXTENDED_SAE_BOLT_SIZES].map((r) => ({
    value: r.size,
    label: `${r.size}${r.size.startsWith('#') ? '' : '"'}`,
  }));
  return [
    {
      key: k('HoleThreadMetricSize'),
      label: `${labelPrefix} metric size`,
      kind: 'choice',
      section,
      defaultValue: 'M6',
      featureFlag: 'paramThreadsPlus',
      showWhen: [showType, { key: k('HoleThreadStandard'), in: ['metric'] }],
      disabledWhen: noHoles,
      options: metricOpts,
    },
    {
      key: k('HoleThreadSaeSize'),
      label: `${labelPrefix} SAE size`,
      kind: 'choice',
      section,
      defaultValue: '1/4',
      featureFlag: 'paramThreadsPlus',
      showWhen: [showType, { key: k('HoleThreadStandard'), in: ['sae'] }],
      disabledWhen: noHoles,
      options: saeOpts,
    },
    {
      key: k('HoleThreadTrSize'),
      label: `${labelPrefix} Tr size`,
      kind: 'choice',
      section,
      defaultValue: 'Tr8x8',
      featureFlag: 'paramThreadsPlus',
      showWhen: [showType, { key: k('HoleThreadStandard'), in: ['tr'] }],
      disabledWhen: noHoles,
      options: TR_THREAD_SIZES.map((r) => ({ value: r.code, label: r.label })),
    },
    {
      key: k('HoleThreadAcmeSize'),
      label: `${labelPrefix} ACME size`,
      kind: 'choice',
      section,
      defaultValue: '1/2-10',
      featureFlag: 'paramThreadsPlus',
      showWhen: [showType, { key: k('HoleThreadStandard'), in: ['acme'] }],
      disabledWhen: noHoles,
      options: ACME_THREAD_SIZES.map((r) => ({ value: r.code, label: r.label })),
    },
  ];
}

function buildLegThreadFields(
  leg: 'A' | 'B',
  section: string,
  noHoles: ParamDisabledWhen,
): readonly ParamFieldSpec[] {
  return [
    ...buildLegThreadStandardFields(leg, section, noHoles),
    ...buildLegThreadSizeFields(leg, section, noHoles),
  ];
}

/** Generates symmetric Leg A or Leg B ParamFieldSpec entries without capping hole counts. */
export function buildLBracketLegFields(leg: 'A' | 'B'): readonly ParamFieldSpec[] {
  const section = leg === 'A' ? 'Leg A (X Axis)' : 'Leg B (Y Axis)';
  const noHoles: ParamDisabledWhen = {
    key: legKey(leg, 'Holes'),
    equals: 0,
    reason: `Set Leg ${leg} holes above 0.`,
  };
  return [
    ...buildLegGridFields(leg, section, noHoles),
    ...buildLegSpacingFields(leg, section, noHoles),
    ...buildLegSubtypeFields(leg, section, noHoles),
    ...buildLegThreadFields(leg, section, noHoles),
  ];
}
