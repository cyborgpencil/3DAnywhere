import type { ParamFieldSpec } from '@3da/core';
import {
  METRIC_BOLT_SIZES,
  METRIC_STD_LENGTHS_MM,
  SAE_BOLT_SIZES,
  SAE_STD_LENGTHS_IN,
} from './boltTables';
import { makePartialThreadField } from './boltNutFields';
import {
  makeCustomDetailFields,
  makePowerThreadFields,
  makeThreadLeadFields,
} from './threadProfileFields';
import { EXTENDED_METRIC_BOLT_SIZES, EXTENDED_SAE_BOLT_SIZES } from './threadProfiles';

export { makeBoltGenerateField, makeNutStyleFitFields } from './boltNutFields';

function makeSystemSizeFields(section: string): readonly ParamFieldSpec[] {
  return [
    {
      key: 'system',
      label: 'Standard',
      kind: 'choice',
      section,
      defaultValue: 'metric',
      options: [
        { value: 'metric', label: 'Metric (ISO)' },
        { value: 'sae', label: 'SAE (Inch / ASME)' },
        { value: 'tr', label: 'Trapezoidal (Tr 30°)', featureFlag: 'paramThreadsPlus' },
        { value: 'acme', label: 'ACME (29°)', featureFlag: 'paramThreadsPlus' },
        { value: 'custom', label: 'Custom Helical', featureFlag: 'paramThreadsPlus' },
      ],
    },
    {
      key: 'metricSize',
      label: 'Metric size',
      kind: 'choice',
      section,
      defaultValue: 'M6',
      options: [
        ...METRIC_BOLT_SIZES.map((row) => ({
          value: row.size,
          label: `${row.size} (Ø ${String(row.dMm)} mm)`,
        })),
        ...EXTENDED_METRIC_BOLT_SIZES.map((row) => ({
          value: row.size,
          label: `${row.size} (Ø ${String(row.dMm)} mm)`,
          featureFlag: 'paramThreadsPlus' as const,
        })),
      ],
      disabledWhen: {
        key: 'system',
        notEquals: 'metric',
        reason: 'Switch Standard to Metric (ISO) to pick a metric size.',
      },
    },
    {
      key: 'saeSize',
      label: 'SAE size',
      kind: 'choice',
      section,
      defaultValue: '1/4',
      options: [
        ...SAE_BOLT_SIZES.map((row) => ({
          value: row.size,
          label: `${row.size}${row.size.startsWith('#') ? '' : '"'} (${String(Math.round(row.dIn * 25.4 * 100) / 100)} mm)`,
        })),
        ...EXTENDED_SAE_BOLT_SIZES.map((row) => ({
          value: row.size,
          label: `${row.size}" (${String(Math.round(row.dIn * 25.4 * 100) / 100)} mm)`,
          featureFlag: 'paramThreadsPlus' as const,
        })),
      ],
      disabledWhen: {
        key: 'system',
        notEquals: 'sae',
        reason: 'Switch Standard to SAE (Inch / ASME) to pick an inch size.',
      },
    },
  ];
}

export function makeStandardFields(section: string): readonly ParamFieldSpec[] {
  return [
    ...makeSystemSizeFields(section),
    ...makePowerThreadFields(section),
    ...makeCustomDetailFields(section),
    ...makeThreadLeadFields(section),
  ];
}

const HEADLESS_PART_MODE_DISABLED: readonly NonNullable<ParamFieldSpec['disabledWhen']>[] = [
  { key: 'partMode', equals: 'threaded-rod', reason: 'Threaded rods do not have a bolt head.' },
  { key: 'partMode', equals: 'bolt-no-head', reason: 'Headless bolts do not have a head.' },
  {
    key: 'partMode',
    equals: 'rod-and-nut',
    reason: 'Threaded rods do not have a bolt head.',
  },
];

function makeBoltHeadFields(
  section: string,
  guardLegacyPartMode: boolean,
): readonly ParamFieldSpec[] {
  const nutGuard = guardLegacyPartMode
    ? [{ key: 'partMode', equals: 'nut-only', reason: 'Applies when generating a bolt or rod.' }]
    : [];
  return [
    {
      key: 'headStyle',
      label: 'Head style',
      kind: 'choice',
      section,
      defaultValue: 'hex',
      options: [
        { value: 'hex', label: 'Hex head' },
        { value: 'shcs', label: 'Socket head cap (SHCS)' },
        { value: 'button', label: 'Button head socket' },
        { value: 'flat', label: 'Flat countersunk socket' },
      ],
      disabledWhenAny: [...nutGuard, ...HEADLESS_PART_MODE_DISABLED],
    },
    {
      key: 'lengthMode',
      label: 'Length mode',
      kind: 'choice',
      section,
      defaultValue: 'standard',
      options: [
        { value: 'standard', label: 'Standard length' },
        { value: 'custom', label: 'Custom length' },
      ],
      ...(nutGuard.length > 0 ? { disabledWhenAny: nutGuard } : {}),
    },
  ];
}

function makeBoltLengthFields(
  section: string,
  guardLegacyPartMode: boolean,
): readonly ParamFieldSpec[] {
  const nutGuard = guardLegacyPartMode
    ? [
        {
          key: 'partMode',
          equals: 'nut-only',
          reason: 'Bolt length applies when generating a bolt.',
        },
      ]
    : [];
  return [
    {
      key: 'metricLength',
      label: 'Metric length',
      kind: 'choice',
      section,
      defaultValue: '25',
      options: METRIC_STD_LENGTHS_MM.map((len) => ({
        value: String(len),
        label: `${String(len)} mm`,
      })),
      disabledWhenAny: [
        ...nutGuard,
        { key: 'system', equals: 'sae', reason: 'Standard inch lengths are for SAE.' },
        {
          key: 'lengthMode',
          notEquals: 'standard',
          reason: 'Switch Length mode to Standard length.',
        },
      ],
    },
    {
      key: 'saeLength',
      label: 'SAE length',
      kind: 'choice',
      section,
      defaultValue: '1',
      options: SAE_STD_LENGTHS_IN.map((len) => ({ value: len.value, label: len.label })),
      disabledWhenAny: [
        ...nutGuard,
        { key: 'system', notEquals: 'sae', reason: 'SAE (Inch) standard only.' },
        {
          key: 'lengthMode',
          notEquals: 'standard',
          reason: 'Switch Length mode to Standard length.',
        },
      ],
    },
    {
      key: 'customLengthMm',
      label: 'Custom length (mm)',
      kind: 'length',
      section,
      defaultValue: 25,
      min: 3,
      max: 300,
      step: 0.5,
      disabledWhenAny: [
        ...nutGuard,
        { key: 'lengthMode', notEquals: 'custom', reason: 'Switch Length mode to Custom length.' },
      ],
    },
    ...makePartialThreadField(section, guardLegacyPartMode),
  ];
}

export function makeBoltHeadLengthFields(
  section: string,
  guardLegacyPartMode: boolean,
): readonly ParamFieldSpec[] {
  return [
    ...makeBoltHeadFields(section, guardLegacyPartMode),
    ...makeBoltLengthFields(section, guardLegacyPartMode),
  ];
}

const CHAMFER_DETAIL_FIELDS: readonly ParamFieldSpec[] = [
  {
    key: 'chamferMode',
    label: 'Chamfer preset',
    kind: 'choice',
    section: 'Threads & Chamfers',
    defaultValue: 'standard',
    options: [
      { value: 'standard', label: 'Standard (45° auto)' },
      { value: 'custom', label: 'Custom size & angle' },
    ],
    disabledWhen: {
      key: 'enableChamfer',
      notEquals: true,
      reason: 'Enable Chamfers to customize chamfer size and angle.',
    },
  },
  {
    key: 'chamferSizeMm',
    label: 'Chamfer size (mm)',
    kind: 'length',
    section: 'Threads & Chamfers',
    defaultValue: 0.8,
    min: 0.1,
    max: 5.0,
    step: 0.1,
    disabledWhenAny: [
      { key: 'enableChamfer', notEquals: true, reason: 'Enable Chamfers to adjust chamfer size.' },
      {
        key: 'chamferMode',
        notEquals: 'custom',
        reason: 'Switch Chamfer preset to Custom size & angle.',
      },
    ],
  },
  {
    key: 'chamferAngleDeg',
    label: 'Chamfer angle (°)',
    kind: 'integer',
    section: 'Threads & Chamfers',
    defaultValue: 45,
    min: 15,
    max: 75,
    step: 5,
    disabledWhenAny: [
      { key: 'enableChamfer', notEquals: true, reason: 'Enable Chamfers to adjust chamfer angle.' },
      {
        key: 'chamferMode',
        notEquals: 'custom',
        reason: 'Switch Chamfer preset to Custom size & angle.',
      },
    ],
  },
];

export function makeThreadChamferFields(
  variant: 'bolt' | 'nut' | 'both',
): readonly ParamFieldSpec[] {
  const threadHelp =
    variant === 'bolt'
      ? 'Models ISO/ASME thread geometry on the bolt shank (off = plain shank).'
      : variant === 'nut'
        ? 'Models ISO/ASME thread geometry in the nut bore (off = plain bore).'
        : 'Models ISO/ASME thread geometry on the bolt shank and nut bore (off = plain shank/bore).';
  const chamferHelp =
    variant === 'bolt'
      ? 'Adds bolt tip and thread lead-in chamfers.'
      : variant === 'nut'
        ? 'Adds nut bore lead-in chamfers.'
        : 'Adds bolt tip chamfer and nut bore lead-in chamfers.';
  return [
    {
      key: 'modelThreads',
      label: 'Modeled thread geometry',
      kind: 'boolean',
      section: 'Threads & Chamfers',
      defaultValue: false,
      helpText: threadHelp,
    },
    {
      key: 'enableChamfer',
      label: 'Chamfers',
      kind: 'boolean',
      section: 'Threads & Chamfers',
      defaultValue: true,
      helpText: chamferHelp,
    },
    ...CHAMFER_DETAIL_FIELDS,
  ];
}
