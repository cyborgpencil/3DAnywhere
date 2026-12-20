import type { ParamFieldSpec, ParametricObjectDefinition } from '@3da/core';

const lenField = (
  key: string,
  label: string,
  section: string,
  min: number,
  max: number,
  defaultValue: number,
  helpText: string,
): ParamFieldSpec => ({
  key,
  label,
  section,
  kind: 'length',
  min,
  max,
  step: 1,
  defaultValue,
  helpText,
});

const NOT_ROUND = 'Not used for round wire.';
const STOCK_ROUND_RULE = { key: 'stockShape', equals: 'round', reason: NOT_ROUND } as const;

const intField = (
  key: string,
  label: string,
  section: string,
  min: number,
  max: number,
  defaultValue: number,
  helpText: string,
  slider?: boolean,
): ParamFieldSpec => ({
  key,
  label,
  section,
  kind: 'integer',
  ...(slider ? { slider } : {}),
  min,
  max,
  step: 5,
  defaultValue,
  helpText,
});

const choiceField = (
  key: string,
  label: string,
  section: string,
  defaultValue: string,
  options: readonly { value: string; label: string }[],
  helpText: string,
): ParamFieldSpec => ({ key, label, section, kind: 'choice', defaultValue, options, helpText });

function buildEndShapeFields(
  prefix: 'endA' | 'endB',
  section: string,
  label: string,
): ParamFieldSpec[] {
  const shapeKey = `${prefix}Shape`;
  const gatedLen = (
    suffix: string,
    title: string,
    min: number,
    max: number,
    def: number,
    help: string,
    shapes: readonly string[],
    step?: number,
  ): ParamFieldSpec => ({
    ...lenField(`${prefix}${suffix}`, `${label} ${title}`, section, min, max, def, help),
    ...(step ? { step } : {}),
    showWhen: { key: shapeKey, in: shapes },
  });
  return [
    choiceField(
      shapeKey,
      `${label} shape`,
      section,
      'round',
      [
        { value: 'round', label: 'Round (arc)' },
        { value: 'square', label: 'Square' },
        { value: 'rectangle', label: 'Rectangle' },
      ],
      `${label} bend profile shape (Round arc, Square, or Rectangle).`,
    ),
    gatedLen('Radius', 'inner radius', 3, 80, 12, `${label} bend radius.`, ['round', '']),
    gatedLen('InnerSize', 'inner size', 4, 150, 22, `${label} equal W and D.`, ['square']),
    gatedLen('InnerWidth', 'inner width', 4, 150, 32, `${label} inner width.`, ['rectangle']),
    gatedLen('InnerDepth', 'inner depth', 4, 150, 18, `${label} inner depth.`, ['rectangle']),
    gatedLen(
      'CornerRadius',
      'inside corner radius',
      0,
      75,
      2,
      `${label} inside corner fillet (0..half smaller side).`,
      ['square', 'rectangle'],
      0.5,
    ),
  ];
}

function buildEndFields(prefix: 'endA' | 'endB', section: string, label: string): ParamFieldSpec[] {
  const [shapeField, ...sizeFields] = buildEndShapeFields(prefix, section, label);
  return [
    ...(shapeField ? [shapeField] : []),
    choiceField(
      `${prefix}Direction`,
      `${label} arc direction`,
      section,
      prefix === 'endA' ? 'left' : 'right',
      [
        { value: 'left', label: 'Left (-X)' },
        { value: 'right', label: 'Right (+X)' },
      ],
      `${label} bend side at 0 deg (same=C, opposite=S).`,
    ),
    intField(
      `${prefix}AngleDeg`,
      `${label} angle (deg)`,
      section,
      0,
      360,
      0,
      `${label} rotation around spine.`,
      true,
    ),
    ...sizeFields,
    lenField(
      `${prefix}Opening`,
      `${label} mouth opening`,
      section,
      2,
      150,
      10,
      `${label} mouth gap.`,
    ),
    {
      ...intField(
        `${prefix}SweepDeg`,
        `${label} sweep angle`,
        section,
        20,
        270,
        180,
        `${label} arc sweep (deg).`,
      ),
      showWhen: { key: `${prefix}Shape`, in: ['round', ''] },
    },
    choiceField(
      `${prefix}TipStyle`,
      `${label} tip style`,
      section,
      'round',
      [
        { value: 'round', label: 'Round cap' },
        { value: 'flat', label: 'Flat cap' },
      ],
      `${label} tip cap.`,
    ),
    lenField(
      `${prefix}TipLength`,
      `${label} tip length`,
      section,
      0,
      40,
      4,
      `${label} tip length (return lip).`,
    ),
  ];
}

const HOOK_BASE = {
  stockShape: 'flat',
  stockThickness: 6,
  stockWidth: 12,
  centerLength: 80,
  edgeFillet: 1,
  endAShape: 'round',
  endADirection: 'left',
  endAAngleDeg: 0,
  endARadius: 12,
  endAInnerSize: 22,
  endAInnerWidth: 32,
  endAInnerDepth: 18,
  endACornerRadius: 2,
  endAOpening: 10,
  endASweepDeg: 180,
  endATipStyle: 'round',
  endATipLength: 4,
  endBShape: 'round',
  endBDirection: 'right',
  endBAngleDeg: 0,
  endBRadius: 12,
  endBInnerSize: 22,
  endBInnerWidth: 32,
  endBInnerDepth: 18,
  endBCornerRadius: 2,
  endBOpening: 10,
  endBSweepDeg: 180,
  endBTipStyle: 'round',
  endBTipLength: 4,
} as const;

const hookPreset = (
  id: string,
  label: string,
  overrides: Readonly<Record<string, number | string | boolean>> = {},
) => ({ id, label, values: { ...HOOK_BASE, ...overrides } });

/**
 * Built-in Parametric Hook (Phase 1A/1B/2: flat-stock & round-wire S/C/J/Double-J hooks
 * with independent end plane rotation angles 0..360 deg).
 */
export const HOOK_DEFINITION: ParametricObjectDefinition = {
  id: 'hook',
  name: 'Parametric Hook',
  category: 'Hooks & Mounts',
  description: 'Flat-bar and round-wire S, C, J, Double-J, and twisted hooks.',
  builtin: true,
  generator: 'hook',
  bodyCountEstimate: 1,
  presets: [
    hookPreset('s-hook', 'S-Hook (standard)'),
    hookPreset('c-hook', 'C-Hook', { endBDirection: 'left' }),
    hookPreset('j-hook', 'J-Hook (single deep bend)', {
      centerLength: 85,
      endARadius: 14,
      endAOpening: 14,
      endATipLength: 6,
      endBRadius: 8,
      endBOpening: 8,
      endBSweepDeg: 90,
      endBTipStyle: 'flat',
    }),
    hookPreset('double-j', 'Double J-Hook', {
      centerLength: 85,
      endAOpening: 12,
      endASweepDeg: 135,
      endATipLength: 6,
      endBOpening: 12,
      endBSweepDeg: 135,
      endBTipLength: 6,
    }),
    hookPreset('round-s-hook', 'Round Wire S-Hook', { stockShape: 'round', edgeFillet: 0 }),
    hookPreset('square-shelf-s', 'Square-over-bar / Shelf S-Hook', {
      stockWidth: 14,
      endAShape: 'square',
      endAInnerSize: 22,
      endACornerRadius: 2,
      endAOpening: 22,
      endATipStyle: 'flat',
      endATipLength: 8,
      endADirection: 'left',
      endBShape: 'square',
      endBInnerSize: 22,
      endBCornerRadius: 2,
      endBOpening: 22,
      endBTipStyle: 'flat',
      endBTipLength: 8,
      endBDirection: 'right',
    }),
    hookPreset('rect-frame-c', 'Rectangular-frame C-Hook', {
      stockWidth: 14,
      endAShape: 'rectangle',
      endAInnerWidth: 32,
      endAInnerDepth: 18,
      endACornerRadius: 2,
      endAOpening: 32,
      endATipStyle: 'flat',
      endATipLength: 8,
      endADirection: 'left',
      endBShape: 'rectangle',
      endBInnerWidth: 32,
      endBInnerDepth: 18,
      endBCornerRadius: 2,
      endBOpening: 32,
      endBTipStyle: 'flat',
      endBTipLength: 8,
      endBDirection: 'left',
    }),
  ],
  fields: [
    choiceField(
      'stockShape',
      'Stock profile',
      'Shared Stock',
      'flat',
      [
        { value: 'flat', label: 'Flat rectangular bar' },
        { value: 'round', label: 'Round wire' },
      ],
      'Flat rectangular bar or circular wire.',
    ),
    {
      ...lenField(
        'stockThickness',
        'Bar thickness / wire dia',
        'Shared Stock',
        2,
        30,
        6,
        'Bar thickness or wire diameter.',
      ),
      step: 0.5,
    },
    {
      ...lenField(
        'stockWidth',
        'Bar width (depth)',
        'Shared Stock',
        3,
        80,
        12,
        'Extrusion height along +Z.',
      ),
      disabledWhen: STOCK_ROUND_RULE,
    },
    {
      ...lenField(
        'centerLength',
        'Center spine length',
        'Shared Stock',
        20,
        300,
        80,
        'Straight shank between bends.',
      ),
      step: 2,
    },
    {
      ...lenField(
        'edgeFillet',
        'Tip corner fillet',
        'Shared Stock',
        0,
        8,
        1,
        'Corner fillet on flat tips.',
      ),
      step: 0.2,
      disabledWhen: STOCK_ROUND_RULE,
    },
    ...buildEndFields('endA', 'End A (Top Loop)', 'End A'),
    ...buildEndFields('endB', 'End B (Bottom Loop)', 'End B'),
  ],
};
