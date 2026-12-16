import type { ParametricObjectDefinition, ParametricPreset } from '@3da/core';
import { TTRACK_PROFILES, buildTTrackProfileFields } from './tTrackProfiles';

type InsertPresetSpec = {
  readonly id: string;
  readonly label: string;
  readonly insertType:
    | 't-bolt-slider'
    | 'insert-plate'
    | 'stop-block'
    | 'hold-down'
    | 'end-cap'
    | 'connector'
    | 'miter-bar';
  readonly profilePreset?: 'universal' | 'miter-34';
  readonly length: number;
  readonly holeSpacing?: number;
  readonly endHoleOffset?: number;
  readonly fastenerSize?: 'M6' | 'M8' | '1/4-20' | '5/16-18';
  readonly nutPocket?: boolean;
  readonly stopHeight?: number;
};

function makeInsertPreset(s: InsertPresetSpec): ParametricPreset {
  const pid = s.profilePreset ?? 'universal';
  const p = TTRACK_PROFILES[pid];
  return {
    id: s.id,
    label: s.label,
    values: {
      profilePreset: pid,
      trackWidth: p.trackWidth,
      depth: p.depth,
      slotInnerWidth: p.slotInnerWidth,
      slotOpening: p.slotOpening,
      wallUnderLip: p.wallUnderLip,
      lipThickness: p.lipThickness,
      insertType: s.insertType,
      clearance: 0.25,
      length: s.length,
      headHeight: 3.8,
      neckWidth: 0,
      stopHeight: s.stopHeight ?? 14,
      fastenerSize: s.fastenerSize ?? 'M6',
      nutPocket: s.nutPocket ?? true,
      holeSpacing: s.holeSpacing ?? 40,
      endHoleOffset: s.endHoleOffset ?? 20,
    },
  };
}

export const T_TRACK_INSERT_DEFINITION: ParametricObjectDefinition = {
  id: 't-track-insert',
  name: 'Parametric T-Track Insert',
  category: 'Rails, Tracks & Guides',
  description:
    'Printable T-track hardware that matches any woodworking T-track profile: T-bolt slider, 80 mm insert plate, stop block, hold-down clamp, end cap, connector, and miter bar.',
  bodyCountEstimate: 1,
  builtin: true,
  generator: 't-track-insert',
  fields: [
    ...buildTTrackProfileFields('Track Profile'),
    {
      key: 'insertType',
      label: 'Insert type',
      section: 'Insert Type & Fit',
      kind: 'choice',
      defaultValue: 'insert-plate',
      options: [
        { value: 't-bolt-slider', label: 'T-Bolt Slider' },
        { value: 'insert-plate', label: 'Threaded Insert Plate' },
        { value: 'stop-block', label: 'Stop Block' },
        { value: 'hold-down', label: 'Hold-Down Clamp' },
        { value: 'end-cap', label: 'End Cap' },
        { value: 'connector', label: 'Track Connector' },
        { value: 'miter-bar', label: 'Miter Bar Slider' },
      ],
      helpText: 'Selects which T-track accessory or slider body to generate.',
    },
    {
      key: 'clearance',
      label: 'Clearance per side (mm)',
      section: 'Insert Type & Fit',
      kind: 'length',
      defaultValue: 0.25,
      min: 0.05,
      max: 1.0,
      step: 0.05,
      slider: true,
      helpText: 'Sliding gap subtracted from each side of slot width and opening.',
    },
    {
      key: 'length',
      label: 'Length (mm)',
      section: 'Insert Type & Fit',
      kind: 'length',
      defaultValue: 80,
      min: 16,
      max: 300,
      step: 1,
      helpText: 'Insert bar length along the track X axis.',
    },
    {
      key: 'headHeight',
      label: 'Head height (mm)',
      section: 'Insert Type & Fit',
      kind: 'length',
      defaultValue: 3.8,
      min: 1.8,
      max: 12,
      step: 0.1,
      disabledWhen: {
        key: 'insertType',
        equals: 'hold-down',
        reason: 'Hold-down clamp bridges above the track rather than sliding inside the slot.',
      },
      helpText: 'Thickness of the lower T-head flange riding under the track lips.',
    },
    {
      key: 'neckWidth',
      label: 'Neck width (mm, 0=Auto)',
      section: 'Insert Type & Fit',
      kind: 'length',
      defaultValue: 0,
      min: 0,
      max: 35,
      step: 0.1,
      disabledWhen: {
        key: 'insertType',
        equals: 'hold-down',
        reason: 'Hold-down clamp has no narrow T-slot neck.',
      },
      helpText: '0 uses slot opening minus 2x clearance automatically; enter >0 to override.',
    },
    {
      key: 'stopHeight',
      label: 'Block / beam height (mm)',
      section: 'Insert Type & Fit',
      kind: 'length',
      defaultValue: 14,
      min: 6,
      max: 40,
      step: 0.5,
      disabledWhenAny: [
        {
          key: 'insertType',
          equals: 't-bolt-slider',
          reason: 'Height applies to Stop Block and Hold-Down only.',
        },
        {
          key: 'insertType',
          equals: 'insert-plate',
          reason: 'Height applies to Stop Block and Hold-Down only.',
        },
        {
          key: 'insertType',
          equals: 'end-cap',
          reason: 'Height applies to Stop Block and Hold-Down only.',
        },
        {
          key: 'insertType',
          equals: 'connector',
          reason: 'Height applies to Stop Block and Hold-Down only.',
        },
        {
          key: 'insertType',
          equals: 'miter-bar',
          reason: 'Height applies to Stop Block and Hold-Down only.',
        },
      ],
      helpText: 'Upper stop block or clamp beam height above the track lip.',
    },
    {
      key: 'fastenerSize',
      label: 'Fastener size',
      section: 'Fastener & Holes',
      kind: 'choice',
      defaultValue: 'M6',
      options: [
        { value: 'M6', label: 'M6 (10 mm hex)' },
        { value: 'M8', label: 'M8 (13 mm hex)' },
        { value: '1/4-20', label: '1/4-20 UNC (7/16" hex)' },
        { value: '5/16-18', label: '5/16-18 UNC (1/2" hex)' },
      ],
      disabledWhen: {
        key: 'insertType',
        equals: 'end-cap',
        reason: 'End Cap is a push-in plug without fastener holes.',
      },
      helpText: 'Through-bore and hex nut pocket sized from boltTables.ts.',
    },
    {
      key: 'nutPocket',
      label: 'Hex nut / washer pocket',
      section: 'Fastener & Holes',
      kind: 'boolean',
      defaultValue: true,
      disabledWhen: {
        key: 'insertType',
        equals: 'end-cap',
        reason: 'End Cap does not use fastener hardware.',
      },
      helpText:
        'Captures a hex nut (or proud boss pocket when nut exceeds slot wall) or washer recess on hold-down.',
    },
    {
      key: 'holeSpacing',
      label: 'Hole spacing (mm)',
      section: 'Fastener & Holes',
      kind: 'length',
      defaultValue: 40,
      min: 12,
      max: 200,
      step: 1,
      disabledWhenAny: [
        {
          key: 'insertType',
          equals: 't-bolt-slider',
          reason: 'Single center hole on T-Bolt Slider.',
        },
        {
          key: 'insertType',
          equals: 'stop-block',
          reason: 'Single center clamp hole on Stop Block.',
        },
        { key: 'insertType', equals: 'hold-down', reason: 'Central slot used on Hold-Down Clamp.' },
        { key: 'insertType', equals: 'end-cap', reason: 'End Cap has no holes.' },
      ],
      helpText:
        'Target center-to-center spacing along multi-hole plates, connectors, and miter bars.',
    },
    {
      key: 'endHoleOffset',
      label: 'End edge offset (mm)',
      section: 'Fastener & Holes',
      kind: 'length',
      defaultValue: 20,
      min: 6,
      max: 80,
      step: 1,
      disabledWhenAny: [
        {
          key: 'insertType',
          equals: 't-bolt-slider',
          reason: 'Single center hole on T-Bolt Slider.',
        },
        {
          key: 'insertType',
          equals: 'stop-block',
          reason: 'Single center clamp hole on Stop Block.',
        },
        { key: 'insertType', equals: 'hold-down', reason: 'Central slot used on Hold-Down Clamp.' },
        { key: 'insertType', equals: 'end-cap', reason: 'End Cap has no holes.' },
      ],
      helpText: 'Distance from each end of the bar to the first/last hole center.',
    },
  ],
  presets: [
    makeInsertPreset({
      id: 'insert-plate-80',
      label: '80 mm M6 Plate',
      insertType: 'insert-plate',
      length: 80,
    }),
    makeInsertPreset({
      id: 't-bolt-m6',
      label: 'T-Bolt Slider (M6)',
      insertType: 't-bolt-slider',
      length: 24,
    }),
    makeInsertPreset({
      id: 'stop-block',
      label: 'Stop Block',
      insertType: 'stop-block',
      length: 45,
      stopHeight: 16,
    }),
    makeInsertPreset({
      id: 'hold-down',
      label: 'Hold-Down Clamp',
      insertType: 'hold-down',
      length: 100,
      fastenerSize: '1/4-20',
      stopHeight: 12,
    }),
    makeInsertPreset({
      id: 'end-cap',
      label: 'Track End Cap',
      insertType: 'end-cap',
      length: 22,
      nutPocket: false,
    }),
    makeInsertPreset({
      id: 'connector',
      label: 'Track Connector',
      insertType: 'connector',
      length: 64,
      holeSpacing: 32,
      endHoleOffset: 16,
    }),
    makeInsertPreset({
      id: 'miter-bar',
      label: 'Miter Bar 3/4"',
      insertType: 'miter-bar',
      profilePreset: 'miter-34',
      length: 150,
      holeSpacing: 55,
      endHoleOffset: 20,
    }),
  ],
};
