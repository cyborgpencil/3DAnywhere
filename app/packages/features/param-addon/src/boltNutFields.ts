import type { ParamFieldSpec } from '@3da/core';
import { makeThreadFitFields } from './threadFit';

const ROD_ENDS_PART_MODE_DISABLED: readonly NonNullable<ParamFieldSpec['disabledWhen']>[] = [
  {
    key: 'partMode',
    equals: 'bolt-only',
    reason: 'Unthreaded ends apply to Threaded rod / headless modes.',
  },
  {
    key: 'partMode',
    equals: 'bolt-and-nut',
    reason: 'Unthreaded ends apply to Threaded rod / headless modes.',
  },
  {
    key: 'partMode',
    equals: 'nut-only',
    reason: 'Unthreaded ends apply to Threaded rod / headless modes.',
  },
];

const NON_LEADSCREW_NUT_RULES: readonly NonNullable<ParamFieldSpec['disabledWhen']>[] = [
  'hex',
  'square',
  'nyloc',
  'flange',
  'wing',
  'cap',
].map((value) => ({
  key: 'nutStyle',
  equals: value,
  reason: 'Select Round or Flanged lead-screw nut to adjust height ratio.',
}));

const NUT_STYLE_OPTIONS: ParamFieldSpec['options'] = [
  { value: 'hex', label: 'Hex (ISO 4032 / ASME)' },
  { value: 'square', label: 'Square (DIN 557)' },
  { value: 'nyloc', label: 'Nylon-lock (DIN 985)' },
  { value: 'flange', label: 'Flange (DIN 6923)' },
  { value: 'wing', label: 'Wing nut (DIN 315)' },
  { value: 'cap', label: 'Cap / Acorn (DIN 1587)' },
  {
    value: 'leadscrew-round',
    label: 'Round lead-screw nut',
    featureFlag: 'paramThreadsPlus',
  },
  {
    value: 'leadscrew-flange',
    label: 'Flanged lead-screw nut (4-hole)',
    featureFlag: 'paramThreadsPlus',
  },
];

export function makeBoltGenerateField(section: string): readonly ParamFieldSpec[] {
  return [
    {
      key: 'partMode',
      label: 'Generate',
      kind: 'choice',
      section,
      featureFlag: 'paramThreadsPlus',
      defaultValue: 'bolt-only',
      options: [
        { value: 'bolt-only', label: 'Bolt (with head)' },
        { value: 'threaded-rod', label: 'Threaded rod (no head)' },
        { value: 'bolt-no-head', label: 'Bolt without head' },
        { value: 'bolt-and-nut', label: 'Bolt + Matching nut' },
        { value: 'rod-and-nut', label: 'Threaded rod + Matching nut' },
      ],
    },
  ];
}

export function makePartialThreadField(
  section: string,
  guardLegacyPartMode: boolean,
): readonly ParamFieldSpec[] {
  const disabledWhenAny = [
    ...(guardLegacyPartMode
      ? [
          {
            key: 'partMode',
            equals: 'nut-only',
            reason: 'Thread shank applies when generating a bolt.',
          },
        ]
      : []),
    {
      key: 'partMode',
      equals: 'threaded-rod',
      reason: 'Use unthreaded end fields for Threaded rod.',
    },
    {
      key: 'partMode',
      equals: 'rod-and-nut',
      reason: 'Use unthreaded end fields for Threaded rod.',
    },
  ];
  return [
    {
      key: 'partialThread',
      label: 'Partial thread shank',
      kind: 'boolean',
      section,
      defaultValue: false,
      helpText: 'Models unthreaded grip section + ISO/ASME thread runout cue.',
      disabledWhenAny,
    },
    {
      key: 'rodUnthreadedStartMm',
      label: 'Unthreaded bottom end (mm)',
      kind: 'length',
      section,
      featureFlag: 'paramThreadsPlus',
      defaultValue: 0,
      min: 0,
      max: 100,
      step: 1,
      helpText: 'Optional plain cylindrical lead-in section at bottom of threaded rod (Z = 0).',
      disabledWhenAny: ROD_ENDS_PART_MODE_DISABLED,
    },
    {
      key: 'rodUnthreadedEndMm',
      label: 'Unthreaded top end (mm)',
      kind: 'length',
      section,
      featureFlag: 'paramThreadsPlus',
      defaultValue: 0,
      min: 0,
      max: 100,
      step: 1,
      helpText: 'Optional plain cylindrical journal at top of threaded rod (Z = L).',
      disabledWhenAny: ROD_ENDS_PART_MODE_DISABLED,
    },
  ];
}

export function makeNutStyleFitFields(
  section: string,
  guardLegacyPartMode: boolean,
  forBoltPanel = false,
): readonly ParamFieldSpec[] {
  const reason = forBoltPanel
    ? 'Switch Generate to Bolt + Matching nut or Threaded rod + Matching nut.'
    : 'Switch Generate to include a nut.';
  const nutGuards: NonNullable<ParamFieldSpec['disabledWhen']>[] =
    guardLegacyPartMode || forBoltPanel
      ? ['bolt-only', 'threaded-rod', 'bolt-no-head'].map((value) => ({
          key: 'partMode',
          equals: value,
          reason,
        }))
      : [];
  const baseFields: ParamFieldSpec[] = [
    {
      key: 'nutStyle',
      label: 'Nut style',
      kind: 'choice',
      section,
      ...(forBoltPanel ? { featureFlag: 'paramThreadsPlus' as const } : {}),
      defaultValue: 'hex',
      options: NUT_STYLE_OPTIONS,
      ...(nutGuards.length > 0 ? { disabledWhenAny: nutGuards } : {}),
    },
    {
      key: 'leadscrewNutLengthRatio',
      label: 'Lead-screw nut length',
      kind: 'choice',
      section,
      featureFlag: 'paramThreadsPlus',
      defaultValue: '1.75',
      options: [
        { value: '1.5', label: '1.5× diameter (compact)' },
        { value: '1.75', label: '1.75× diameter (standard)' },
        { value: '2', label: '2.0× diameter (heavy load)' },
      ],
      helpText: 'Automatic lead-screw nut height scaled to nominal thread diameter.',
      disabledWhenAny: [...nutGuards, ...NON_LEADSCREW_NUT_RULES],
    },
  ];
  if (forBoltPanel) {
    return baseFields;
  }
  return [
    ...baseFields,
    {
      key: 'nutClearanceMm',
      label: 'Nut fit clearance (mm)',
      kind: 'length',
      section,
      defaultValue: 0.2,
      min: 0,
      max: 1.0,
      step: 0.05,
      hideWhenFeatureFlag: 'paramThreadsPlus',
      helpText: 'Radial/diametral print clearance added to nut bore.',
      ...(nutGuards.length > 0 ? { disabledWhenAny: nutGuards } : {}),
    },
    ...makeThreadFitFields(section),
  ];
}
