import type { ParametricObjectDefinition, ParametricValues } from '@3da/core';
import { buildLBracketLegFields } from './lBracketLegFields';

const LEG_A_TO_B_SUFFIXES: readonly string[] = [
  'Holes',
  'HoleRows',
  'HoleType',
  'HoleDia',
  'HoleEdgeOffset',
  'HoleSpacing',
  'HoleRowSpacing',
  'HoleCbDia',
  'HoleCbDepth',
  'HoleCsDia',
  'HoleCsAnglePreset',
  'HoleCsCustomAngle',
  'HoleThreadStandard',
  'HoleThreadMetricSize',
  'HoleThreadSaeSize',
  'HoleThreadTrSize',
  'HoleThreadAcmeSize',
  'HoleCustomThreadDia',
  'HoleCustomThreadPitch',
  'HoleThreadFit',
];

/** Migrates legacy shared L-bracket hole keys into independent Leg A and Leg B fields. */
export function migrateLBracketValues(partial?: ParametricValues): ParametricValues | undefined {
  if (!partial) return undefined;
  const out: Record<string, number | string | boolean> = { ...partial };
  if (out.legAHoleDia === undefined && partial.holeDia !== undefined) {
    out.legAHoleDia = partial.holeDia;
  }
  if (out.legBHoleDia === undefined && partial.holeDia !== undefined) {
    out.legBHoleDia = partial.holeDia;
  }
  if (out.legAHoleEdgeOffset === undefined && partial.holeEdgeOffset !== undefined) {
    out.legAHoleEdgeOffset = partial.holeEdgeOffset;
  }
  if (out.legBHoleEdgeOffset === undefined && partial.holeEdgeOffset !== undefined) {
    out.legBHoleEdgeOffset = partial.holeEdgeOffset;
  }
  if (out.legAHoleSpacing === undefined && partial.holeSpacing !== undefined) {
    out.legAHoleSpacing = partial.holeSpacing;
  }
  if (out.legBHoleSpacing === undefined && partial.holeSpacing !== undefined) {
    out.legBHoleSpacing = partial.holeSpacing;
  }
  return out;
}

/** Copies Leg A length and all hole settings onto Leg B for quick symmetric setup. */
export function copyLegAToLegBValues(values: ParametricValues): ParametricValues {
  const m = migrateLBracketValues(values) ?? values;
  const patch: Record<string, number | string | boolean> = {
    legB: m.legA ?? 101.6,
  };
  for (const suffix of LEG_A_TO_B_SUFFIXES) {
    const aVal = m[`legA${suffix}`];
    if (aVal !== undefined) patch[`legB${suffix}`] = aVal;
  }
  return patch;
}

export const L_BRACKET_DEFINITION: ParametricObjectDefinition = {
  id: 'l-bracket',
  name: 'Parametric L-Bracket',
  category: 'Brackets & Mounts',
  description:
    '90° mounting L-bracket with independent Leg A & Leg B hole grids, Simple/C-bore/C-sink/C-drill/Tapped holes, corner gusset, and optional mounting disc.',
  bodyCountEstimate: 1,
  builtin: true,
  generator: 'l-bracket',
  fields: [
    {
      key: 'width',
      label: 'Bracket width (mm)',
      kind: 'length',
      section: 'Shared Bracket Dimensions',
      defaultValue: 50.8,
      min: 10,
      max: 1000,
      step: 1,
    },
    {
      key: 'thickness',
      label: 'Thickness (mm)',
      kind: 'length',
      section: 'Shared Bracket Dimensions',
      defaultValue: 6.35,
      min: 2,
      max: 50,
      step: 0.25,
    },
    ...buildLBracketLegFields('A'),
    ...buildLBracketLegFields('B'),
    {
      key: 'cornerGusset',
      label: 'Corner gusset',
      kind: 'boolean',
      section: 'Corner Gusset',
      defaultValue: true,
    },
    {
      key: 'gussetSize',
      label: 'Gusset size (mm)',
      kind: 'length',
      section: 'Corner Gusset',
      defaultValue: 25,
      min: 6,
      max: 120,
      step: 1,
      disabledWhen: {
        key: 'cornerGusset',
        notEquals: true,
        reason: 'Enable Corner gusset to adjust gusset size.',
      },
    },
    {
      key: 'gussetThickness',
      label: 'Gusset thickness (mm)',
      kind: 'length',
      section: 'Corner Gusset',
      defaultValue: 5,
      min: 2,
      max: 40,
      step: 0.5,
      disabledWhen: {
        key: 'cornerGusset',
        notEquals: true,
        reason: 'Enable Corner gusset to adjust gusset thickness.',
      },
    },
    {
      key: 'mountingDisc',
      label: 'Add mounting disc',
      kind: 'boolean',
      section: 'Optional Mounting Disc',
      defaultValue: false,
      helpText: 'Adds an auxiliary mounting disc on Leg A (Bridge or Boolean join).',
    },
    {
      key: 'discJoinMode',
      label: 'Disc join mode',
      kind: 'choice',
      section: 'Optional Mounting Disc',
      defaultValue: 'bridge',
      options: [
        { value: 'bridge', label: 'Bridge' },
        { value: 'boolean', label: 'Boolean' },
      ],
      disabledWhen: {
        key: 'mountingDisc',
        notEquals: true,
        reason: 'Enable Add mounting disc to pick join mode.',
      },
    },
    {
      key: 'discDia',
      label: 'Disc diameter (mm)',
      kind: 'length',
      section: 'Optional Mounting Disc',
      defaultValue: 25.4,
      min: 10,
      max: 100,
      step: 1,
      disabledWhen: {
        key: 'mountingDisc',
        notEquals: true,
        reason: 'Enable Add mounting disc to set disc diameter.',
      },
    },
    {
      key: 'discHoles',
      label: 'Disc bolt holes',
      kind: 'integer',
      section: 'Optional Mounting Disc',
      defaultValue: 4,
      min: 0,
      max: 8,
      step: 1,
      disabledWhen: {
        key: 'mountingDisc',
        notEquals: true,
        reason: 'Enable Add mounting disc to set disc holes.',
      },
    },
    {
      key: 'discHoleDia',
      label: 'Disc hole Ø (mm)',
      kind: 'length',
      section: 'Optional Mounting Disc',
      defaultValue: 3.2,
      min: 1.5,
      max: 16,
      step: 0.2,
      disabledWhen: {
        key: 'mountingDisc',
        notEquals: true,
        reason: 'Enable Add mounting disc to set disc hole diameter.',
      },
    },
    {
      key: 'bridgeLength',
      label: 'Bridge length (mm)',
      kind: 'length',
      section: 'Optional Mounting Disc',
      defaultValue: 20,
      min: 4,
      max: 80,
      step: 1,
      disabledWhenAny: [
        { key: 'mountingDisc', notEquals: true, reason: 'Enable Add mounting disc first.' },
        { key: 'discJoinMode', notEquals: 'bridge', reason: 'Switch Disc join mode to Bridge.' },
      ],
    },
  ],
  presets: [
    {
      id: 'starter-4in',
      label: 'Starter 4×4 in',
      values: {
        width: 50.8,
        thickness: 6.35,
        legA: 101.6,
        legAHoles: 2,
        legAHoleRows: 1,
        legAHoleType: 'simple',
        legAHoleDia: 9.525,
        legAHoleEdgeOffset: 15,
        legAHoleSpacing: 22,
        legB: 101.6,
        legBHoles: 2,
        legBHoleRows: 1,
        legBHoleType: 'simple',
        legBHoleDia: 9.525,
        legBHoleEdgeOffset: 15,
        legBHoleSpacing: 22,
        cornerGusset: true,
        gussetSize: 25,
        gussetThickness: 5,
        mountingDisc: false,
      },
    },
    {
      id: 'compact-60',
      label: 'Compact 60×60',
      values: {
        width: 30,
        thickness: 5,
        legA: 60,
        legAHoles: 2,
        legAHoleDia: 5.5,
        legAHoleEdgeOffset: 14,
        legAHoleSpacing: 22,
        legB: 60,
        legBHoles: 2,
        legBHoleDia: 5.5,
        legBHoleEdgeOffset: 14,
        legBHoleSpacing: 22,
        cornerGusset: true,
        gussetSize: 16,
        gussetThickness: 4,
        mountingDisc: false,
      },
    },
    {
      id: 'asymmetric-ab',
      label: 'Asymmetric A/B',
      values: {
        width: 50.8,
        thickness: 6.35,
        legA: 120,
        legAHoles: 3,
        legAHoleDia: 8,
        legAHoleEdgeOffset: 20,
        legAHoleSpacing: 32,
        legB: 75,
        legBHoles: 1,
        legBHoleDia: 10,
        legBHoleEdgeOffset: 30,
        legBHoleSpacing: 25,
        cornerGusset: true,
        gussetSize: 22,
        gussetThickness: 5,
        mountingDisc: false,
      },
    },
    {
      id: 'multi-hole-cbore',
      label: '4×2 Counterbore',
      values: {
        width: 60,
        thickness: 6.35,
        legA: 150,
        legAHoles: 4,
        legAHoleRows: 2,
        legAHoleType: 'counterbore',
        legAHoleDia: 6.4,
        legAHoleEdgeOffset: 16,
        legAHoleSpacing: 30,
        legAHoleRowSpacing: 24,
        legAHoleCbDia: 11,
        legAHoleCbDepth: 3,
        legB: 120,
        legBHoles: 3,
        legBHoleRows: 2,
        legBHoleType: 'countersink',
        legBHoleDia: 6.4,
        legBHoleEdgeOffset: 16,
        legBHoleSpacing: 30,
        legBHoleRowSpacing: 24,
        legBHoleCsDia: 12,
        legBHoleCsAnglePreset: '90',
        cornerGusset: true,
        gussetSize: 24,
        gussetThickness: 5,
        mountingDisc: false,
      },
    },
    {
      id: 'disc-bridge',
      label: 'Disc Bridge',
      values: {
        width: 50.8,
        thickness: 6.35,
        legA: 101.6,
        legAHoles: 2,
        legAHoleDia: 9.525,
        legAHoleEdgeOffset: 15,
        legAHoleSpacing: 22,
        legB: 101.6,
        legBHoles: 2,
        legBHoleDia: 9.525,
        legBHoleEdgeOffset: 15,
        legBHoleSpacing: 22,
        cornerGusset: true,
        gussetSize: 25,
        gussetThickness: 5,
        mountingDisc: true,
        discJoinMode: 'bridge',
        discDia: 25.4,
        discHoles: 4,
        discHoleDia: 3.2,
        bridgeLength: 20,
      },
    },
    {
      id: 'disc-boolean',
      label: 'Disc Boolean',
      values: {
        width: 50.8,
        thickness: 6.35,
        legA: 101.6,
        legAHoles: 2,
        legAHoleDia: 9.525,
        legAHoleEdgeOffset: 15,
        legAHoleSpacing: 22,
        legB: 101.6,
        legBHoles: 2,
        legBHoleDia: 9.525,
        legBHoleEdgeOffset: 15,
        legBHoleSpacing: 22,
        cornerGusset: true,
        gussetSize: 25,
        gussetThickness: 5,
        mountingDisc: true,
        discJoinMode: 'boolean',
        discDia: 25.4,
        discHoles: 4,
        discHoleDia: 3.2,
      },
    },
  ],
};
