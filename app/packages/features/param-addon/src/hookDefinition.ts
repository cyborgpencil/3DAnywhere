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

const END_SHAPE_HELP = {
  shape: (l: string) =>
    `${l} bend shape: Round arc for rods and rings, Square for equal-sided bars or shelves, or Rectangle for wider flat frames.`,
  radius: (l: string) =>
    `Inside bend radius of the ${l} round loop (throat diameter is 2x this value). Match or slightly exceed the rod or ring diameter it hangs over.`,
  size: (l: string) =>
    `Inside opening width and depth of the ${l} square loop (equal on all three inner sides). Add clearance so the hook slips over a square bar or shelf edge.`,
  width: (l: string) =>
    `Inside width across the flat back of the ${l} rectangular loop, parallel to the open mouth.`,
  depth: (l: string) =>
    `Inside throat depth of the ${l} rectangular loop from the bend wall down toward the return lip.`,
  corner: (l: string) =>
    `Rounding radius inside the ${l} square or rectangle bend corners. Set to 0 for crisp square corners or raise it for smoother stress-relieved bends.`,
};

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
      END_SHAPE_HELP.shape(label),
    ),
    gatedLen('Radius', 'inner radius', 3, 80, 12, END_SHAPE_HELP.radius(label), ['round', '']),
    gatedLen('InnerSize', 'inner size', 4, 150, 22, END_SHAPE_HELP.size(label), ['square']),
    gatedLen('InnerWidth', 'inner width', 4, 150, 32, END_SHAPE_HELP.width(label), ['rectangle']),
    gatedLen('InnerDepth', 'inner depth', 4, 150, 18, END_SHAPE_HELP.depth(label), ['rectangle']),
    gatedLen(
      'CornerRadius',
      'inside corner radius',
      0,
      75,
      2,
      END_SHAPE_HELP.corner(label),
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
      `Side ${label} bends toward at 0 deg rotation (Left -X or Right +X). Opposite directions make an S-hook; matching directions make a C-hook.`,
    ),
    intField(
      `${prefix}AngleDeg`,
      `${label} angle (deg)`,
      section,
      0,
      360,
      0,
      `Rotates the ${label} loop around the center spine (0-360 deg) so the two hooks can face perpendicular or skewed directions for twisted hangers.`,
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
      `Open gap between the ${label} hook tip and center spine that a bar, rod, or strap slips through. Widens or closes automatically around the bend.`,
    ),
    {
      ...intField(
        `${prefix}SweepDeg`,
        `${label} sweep angle`,
        section,
        20,
        270,
        180,
        `How far the ${label} round arc wraps around (180 deg is a half-circle, 135 deg is an open J-hook, 90 deg is a shallow foot, 270 deg is a tight closed loop).`,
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
      `End cap shape on the ${label} tip: Round cap adds a smooth semicircle or hemisphere, while Flat cap leaves a crisp squared end.`,
    ),
    lenField(
      `${prefix}TipLength`,
      `${label} tip length`,
      section,
      0,
      40,
      4,
      `Straight return lip extending past the ${label} bend before the tip cap. Longer lips help keep the hook from slipping off a bar.`,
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
      'Choose between a flat rectangular bar (strongest printed flat on the bed) and a round circular wire profile.',
    ),
    {
      ...lenField(
        'stockThickness',
        'Bar thickness / wire dia',
        'Shared Stock',
        2,
        30,
        6,
        'Thickness of the flat bar in the hook plane, or the diameter of the round wire. Thicker stock increases load strength.',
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
        'Depth of the flat bar perpendicular to the hook curve (print-bed height along +Z). Disabled when Round wire is selected because wire has a circular cross-section.',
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
        'Straight shank length connecting the inner bends of End A and End B. Increase this to span farther between rails or hanging points.',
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
        'Small rounding radius applied to sharp flat-bar tip corners so edges feel smoother and snag less. Disabled when Round wire is selected.',
      ),
      step: 0.2,
      disabledWhen: STOCK_ROUND_RULE,
    },
    ...buildEndFields('endA', 'End A (Top Loop)', 'End A'),
    ...buildEndFields('endB', 'End B (Bottom Loop)', 'End B'),
  ],
};
