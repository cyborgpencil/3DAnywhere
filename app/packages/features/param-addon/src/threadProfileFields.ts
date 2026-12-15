import type { ParamFieldSpec } from '@3da/core';
import { ACME_THREAD_SIZES, TR_THREAD_SIZES } from './threadProfiles';

export function makePowerThreadFields(section: string): readonly ParamFieldSpec[] {
  return [
    {
      key: 'trSize',
      label: 'Trapezoidal size',
      kind: 'choice',
      section,
      defaultValue: 'Tr10x2',
      featureFlag: 'paramThreadsPlus',
      options: TR_THREAD_SIZES.map((row) => ({ value: row.code, label: row.label })),
      disabledWhen: {
        key: 'system',
        notEquals: 'tr',
        reason: 'Switch Standard to Trapezoidal (Tr 30°) to pick a Tr size.',
      },
    },
    {
      key: 'acmeSize',
      label: 'ACME size',
      kind: 'choice',
      section,
      defaultValue: '1/2-10',
      featureFlag: 'paramThreadsPlus',
      options: ACME_THREAD_SIZES.map((row) => ({ value: row.code, label: row.label })),
      disabledWhen: {
        key: 'system',
        notEquals: 'acme',
        reason: 'Switch Standard to ACME (29°) to pick an ACME size.',
      },
    },
    {
      key: 'customMajorDiaMm',
      label: 'Custom major Ø (mm)',
      kind: 'length',
      section,
      defaultValue: 20,
      min: 2,
      max: 250,
      step: 0.5,
      featureFlag: 'paramThreadsPlus',
      disabledWhen: {
        key: 'system',
        notEquals: 'custom',
        reason: 'Switch Standard to Custom Helical to set custom major diameter.',
      },
    },
    {
      key: 'customPitchMm',
      label: 'Custom pitch (mm)',
      kind: 'length',
      section,
      defaultValue: 2.5,
      min: 0.4,
      max: 25,
      step: 0.1,
      featureFlag: 'paramThreadsPlus',
      disabledWhen: {
        key: 'system',
        notEquals: 'custom',
        reason: 'Switch Standard to Custom Helical to set custom pitch.',
      },
    },
  ];
}

export function makeCustomDetailFields(section: string): readonly ParamFieldSpec[] {
  return [
    {
      key: 'customFlankAngleDeg',
      label: 'Flank angle (°)',
      kind: 'integer',
      section,
      defaultValue: 60,
      min: 10,
      max: 90,
      step: 1,
      featureFlag: 'paramThreadsPlus',
      disabledWhen: {
        key: 'system',
        notEquals: 'custom',
        reason: 'Switch Standard to Custom Helical to set flank angle.',
      },
    },
    {
      key: 'customCrestFlatMm',
      label: 'Crest flat (mm, 0=auto)',
      kind: 'length',
      section,
      defaultValue: 0,
      min: 0,
      max: 8,
      step: 0.05,
      featureFlag: 'paramThreadsPlus',
      disabledWhen: {
        key: 'system',
        notEquals: 'custom',
        reason: 'Switch Standard to Custom Helical to override crest flat.',
      },
    },
    {
      key: 'customRootFlatMm',
      label: 'Root flat (mm, 0=auto)',
      kind: 'length',
      section,
      defaultValue: 0,
      min: 0,
      max: 8,
      step: 0.05,
      featureFlag: 'paramThreadsPlus',
      disabledWhen: {
        key: 'system',
        notEquals: 'custom',
        reason: 'Switch Standard to Custom Helical to override root flat.',
      },
    },
  ];
}

export function makeThreadLeadFields(section: string): readonly ParamFieldSpec[] {
  return [
    {
      key: 'threadSeries',
      label: 'Thread series',
      kind: 'choice',
      section,
      defaultValue: 'coarse',
      options: [
        { value: 'coarse', label: 'Coarse (ISO / UNC)' },
        { value: 'fine', label: 'Fine (ISO Fine / UNF)' },
      ],
      disabledWhenAny: [
        { key: 'system', equals: 'tr', reason: 'Pitch is set by the Tr size.' },
        { key: 'system', equals: 'acme', reason: 'Pitch is set by the ACME size.' },
        { key: 'system', equals: 'custom', reason: 'Set pitch directly in Custom Helical.' },
      ],
    },
    {
      key: 'threadStarts',
      label: 'Thread starts',
      kind: 'integer',
      section,
      defaultValue: 1,
      min: 1,
      max: 8,
      step: 1,
      featureFlag: 'paramThreadsPlus',
      helpText: 'Number of evenly spaced helical starts (lead = pitch × starts).',
    },
    {
      key: 'threadHand',
      label: 'Thread hand',
      kind: 'choice',
      section,
      defaultValue: 'right',
      featureFlag: 'paramThreadsPlus',
      options: [
        { value: 'right', label: 'Right-hand (RH)' },
        { value: 'left', label: 'Left-hand (LH)' },
      ],
    },
  ];
}
