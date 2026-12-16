export type StandardBearingSizeId =
  '623' | '624' | '625' | '626' | '688' | '608' | '6000' | '6001' | '6200' | '6201';

export type BearingSizePresetId = StandardBearingSizeId | 'custom';

export type BearingSizeSpec = {
  readonly id: StandardBearingSizeId;
  readonly label: string;
  readonly bore: number;
  readonly outerDia: number;
  readonly width: number;
  readonly ballCount: number;
  readonly ballDia: number;
  readonly pitchDia: number;
  readonly innerShoulderDia: number;
  readonly outerShoulderDia: number;
  readonly edgeChamfer: number;
  readonly sourceNote: string;
};

export const BEARING_SIZE_IDS: readonly StandardBearingSizeId[] = [
  '623',
  '624',
  '625',
  '626',
  '688',
  '608',
  '6000',
  '6001',
  '6200',
  '6201',
];

export const BEARING_SIZE_PRESETS: Readonly<Record<StandardBearingSizeId, BearingSizeSpec>> = {
  '623': {
    id: '623',
    label: '623 (3 x 10 x 4 mm, 7 balls)',
    bore: 3,
    outerDia: 10,
    width: 4,
    ballCount: 7,
    ballDia: 1.588,
    pitchDia: 6.5,
    innerShoulderDia: 5.9,
    outerShoulderDia: 7.1,
    edgeChamfer: 0.2,
    sourceNote: 'ISO d/D/B + NSK/Lily 7 x 1.588 mm (1/16 in); estimated pitch/shoulders',
  },
  '624': {
    id: '624',
    label: '624 (4 x 13 x 5 mm, 7 balls)',
    bore: 4,
    outerDia: 13,
    width: 5,
    ballCount: 7,
    ballDia: 2.381,
    pitchDia: 8.5,
    innerShoulderDia: 7.2,
    outerShoulderDia: 9.8,
    edgeChamfer: 0.2,
    sourceNote: 'ISO d/D/B + Lily/EZO 7 x 2.381 mm (3/32 in); estimated pitch/shoulders',
  },
  '625': {
    id: '625',
    label: '625 (5 x 16 x 5 mm, 7 balls)',
    bore: 5,
    outerDia: 16,
    width: 5,
    ballCount: 7,
    ballDia: 2.778,
    pitchDia: 10.5,
    innerShoulderDia: 8.8,
    outerShoulderDia: 12.2,
    edgeChamfer: 0.25,
    sourceNote: 'ISO d/D/B + Lily 7 x 2.778 mm (7/64 in); estimated pitch/shoulders',
  },
  '626': {
    id: '626',
    label: '626 (6 x 19 x 6 mm, 8 balls)',
    bore: 6,
    outerDia: 19,
    width: 6,
    ballCount: 8,
    ballDia: 3.175,
    pitchDia: 12.5,
    innerShoulderDia: 10.4,
    outerShoulderDia: 14.6,
    edgeChamfer: 0.3,
    sourceNote: 'ISO d/D/B + GMN/NMB 8 x 3.175 mm (1/8 in); estimated pitch/shoulders',
  },
  '688': {
    id: '688',
    label: '688 (8 x 16 x 5 mm, 10 balls)',
    bore: 8,
    outerDia: 16,
    width: 5,
    ballCount: 10,
    ballDia: 2.0,
    pitchDia: 12.0,
    innerShoulderDia: 11.0,
    outerShoulderDia: 13.0,
    edgeChamfer: 0.2,
    sourceNote: 'ISO thin-section d/D/B + Lily 10 x 2.000 mm; estimated pitch/shoulders',
  },
  '608': {
    id: '608',
    label: '608 (8 x 22 x 7 mm, 7 balls)',
    bore: 8,
    outerDia: 22,
    width: 7,
    ballCount: 7,
    ballDia: 3.969,
    pitchDia: 14.7,
    innerShoulderDia: 11.8,
    outerShoulderDia: 17.6,
    edgeChamfer: 0.3,
    sourceNote: 'GMN/NMB/SDTFL 608 datasheet (all dims verified)',
  },
  '6000': {
    id: '6000',
    label: '6000 (10 x 26 x 8 mm, 7 balls)',
    bore: 10,
    outerDia: 26,
    width: 8,
    ballCount: 7,
    ballDia: 4.762,
    pitchDia: 18.0,
    innerShoulderDia: 14.8,
    outerShoulderDia: 21.2,
    edgeChamfer: 0.3,
    sourceNote: 'NSK/SKF 6000 datasheet 7 x 4.762 mm (3/16 in); estimated pitch/shoulders',
  },
  '6001': {
    id: '6001',
    label: '6001 (12 x 28 x 8 mm, 8 balls)',
    bore: 12,
    outerDia: 28,
    width: 8,
    ballCount: 8,
    ballDia: 4.762,
    pitchDia: 20.0,
    innerShoulderDia: 16.8,
    outerShoulderDia: 23.2,
    edgeChamfer: 0.3,
    sourceNote: 'NSK/SKF 6001 datasheet 8 x 4.762 mm (3/16 in); estimated pitch/shoulders',
  },
  '6200': {
    id: '6200',
    label: '6200 (10 x 30 x 9 mm, 8 balls)',
    bore: 10,
    outerDia: 30,
    width: 9,
    ballCount: 8,
    ballDia: 4.762,
    pitchDia: 20.0,
    innerShoulderDia: 16.8,
    outerShoulderDia: 23.2,
    edgeChamfer: 0.3,
    sourceNote: 'NSK/SKF 6200 datasheet 8 x 4.762 mm (3/16 in); estimated pitch/shoulders',
  },
  '6201': {
    id: '6201',
    label: '6201 (12 x 32 x 10 mm, 7 balls)',
    bore: 12,
    outerDia: 32,
    width: 10,
    ballCount: 7,
    ballDia: 5.953,
    pitchDia: 22.0,
    innerShoulderDia: 18.0,
    outerShoulderDia: 26.0,
    edgeChamfer: 0.3,
    sourceNote: 'NSK/SKF 6201 datasheet 7 x 5.953 mm (15/64 in); estimated pitch/shoulders',
  },
};

export const BEARING_DIM_FIELD_KEYS: ReadonlySet<string> = new Set([
  'bore',
  'outerDia',
  'width',
  'ballCount',
  'ballDia',
  'pitchDia',
  'innerShoulderDia',
  'outerShoulderDia',
  'edgeChamfer',
]);

/** Type guard matching standard metric bearing series ids (`623`..`6201`). */
export function isStandardBearingSize(value: unknown): value is StandardBearingSizeId {
  return typeof value === 'string' && value in BEARING_SIZE_PRESETS;
}

/** Returns parametric form field values for the given standard metric bearing size preset. */
export function bearingPresetValues(
  id: StandardBearingSizeId,
): Readonly<Record<string, number | string>> {
  const s = BEARING_SIZE_PRESETS[id];
  return {
    sizePreset: id,
    bore: s.bore,
    outerDia: s.outerDia,
    width: s.width,
    ballCount: s.ballCount,
    ballDia: s.ballDia,
    pitchDia: s.pitchDia,
    innerShoulderDia: s.innerShoulderDia,
    outerShoulderDia: s.outerShoulderDia,
    edgeChamfer: s.edgeChamfer,
  };
}
