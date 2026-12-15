export type MetricBoltRow = {
  readonly size: string;
  readonly dMm: number;
  readonly coarsePitchMm: number;
  readonly finePitchMm: number;
  readonly hexAF: number;
  readonly hexH: number;
  readonly shcsD: number;
  readonly shcsH: number;
  readonly shcsKey: number;
  readonly btnD: number;
  readonly btnH: number;
  readonly btnKey: number;
  readonly flatD: number;
  readonly flatH: number;
  readonly flatKey: number;
  readonly nutAF: number;
  readonly nutH: number;
};

export type SaeBoltRow = {
  readonly size: string;
  readonly dIn: number;
  readonly uncTpi: number;
  readonly unfTpi: number;
  readonly hexAFIn: number;
  readonly hexHIn: number;
  readonly shcsDIn: number;
  readonly shcsHIn: number;
  readonly shcsKeyIn: number;
  readonly btnDIn: number;
  readonly btnHIn: number;
  readonly btnKeyIn: number;
  readonly flatDIn: number;
  readonly flatHIn: number;
  readonly flatKeyIn: number;
  readonly nutAFIn: number;
  readonly nutHIn: number;
};

type BoltTuple = readonly [
  string,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];

const mRow = ([
  size,
  dMm,
  coarsePitchMm,
  finePitchMm,
  hexAF,
  hexH,
  shcsD,
  shcsH,
  shcsKey,
  btnD,
  btnH,
  btnKey,
  flatD,
  flatH,
  flatKey,
  nutAF,
  nutH,
]: BoltTuple): MetricBoltRow => ({
  size,
  dMm,
  coarsePitchMm,
  finePitchMm,
  hexAF,
  hexH,
  shcsD,
  shcsH,
  shcsKey,
  btnD,
  btnH,
  btnKey,
  flatD,
  flatH,
  flatKey,
  nutAF,
  nutH,
});

const sRow = ([
  size,
  dIn,
  uncTpi,
  unfTpi,
  hexAFIn,
  hexHIn,
  shcsDIn,
  shcsHIn,
  shcsKeyIn,
  btnDIn,
  btnHIn,
  btnKeyIn,
  flatDIn,
  flatHIn,
  flatKeyIn,
  nutAFIn,
  nutHIn,
]: BoltTuple): SaeBoltRow => ({
  size,
  dIn,
  uncTpi,
  unfTpi,
  hexAFIn,
  hexHIn,
  shcsDIn,
  shcsHIn,
  shcsKeyIn,
  btnDIn,
  btnHIn,
  btnKeyIn,
  flatDIn,
  flatHIn,
  flatKeyIn,
  nutAFIn,
  nutHIn,
});

export const DEFAULT_METRIC_ROW: MetricBoltRow = mRow([
  'M6',
  6,
  1,
  0.75,
  10,
  4,
  10,
  6,
  5,
  10.5,
  3.3,
  4,
  12,
  3.3,
  4,
  10,
  5.2,
]);

/** ISO 261/262 thread pitches & ISO 4017 / 4762 / 7380-1 / 10642 / 4032 metric dimensions (mm). */
export const METRIC_BOLT_SIZES: readonly MetricBoltRow[] = [
  mRow(['M2', 2, 0.4, 0.25, 4, 1.4, 3.8, 2, 1.5, 3.5, 1.1, 1.3, 4, 1.2, 1.3, 4, 1.6]),
  mRow(['M2.5', 2.5, 0.45, 0.35, 5, 1.7, 4.5, 2.5, 2, 4.5, 1.35, 1.5, 5, 1.5, 1.5, 5, 2]),
  mRow(['M3', 3, 0.5, 0.35, 5.5, 2, 5.5, 3, 2.5, 5.7, 1.65, 2, 6, 1.7, 2, 5.5, 2.4]),
  mRow(['M4', 4, 0.7, 0.5, 7, 2.8, 7, 4, 3, 7.6, 2.2, 2.5, 8, 2.3, 2.5, 7, 3.2]),
  mRow(['M5', 5, 0.8, 0.5, 8, 3.5, 8.5, 5, 4, 9.5, 2.75, 3, 10, 2.8, 3, 8, 4.7]),
  DEFAULT_METRIC_ROW,
  mRow(['M8', 8, 1.25, 1, 13, 5.3, 13, 8, 6, 14, 4.4, 5, 16, 4.4, 5, 13, 6.8]),
  mRow(['M10', 10, 1.5, 1.25, 16, 6.4, 16, 10, 8, 17.5, 5.5, 6, 20, 5.5, 6, 16, 8.4]),
  mRow(['M12', 12, 1.75, 1.25, 18, 7.5, 18, 12, 10, 21, 6.6, 8, 24, 6.5, 8, 18, 10.8]),
];

export const DEFAULT_SAE_ROW: SaeBoltRow = sRow([
  '1/4',
  0.25,
  20,
  28,
  0.4375,
  0.163,
  0.375,
  0.25,
  0.1875,
  0.437,
  0.132,
  0.15625,
  0.531,
  0.161,
  0.15625,
  0.4375,
  0.219,
]);

/** ASME B1.1 / B18.2.1 / B18.2.2 / B18.3 SAE inch fastener dimensions (inches). */
export const SAE_BOLT_SIZES: readonly SaeBoltRow[] = [
  sRow([
    '#2',
    0.086,
    56,
    64,
    0.125,
    0.0625,
    0.14,
    0.086,
    0.078125,
    0.164,
    0.046,
    0.05,
    0.172,
    0.051,
    0.05,
    0.1875,
    0.066,
  ]),
  sRow([
    '#4',
    0.112,
    40,
    48,
    0.1875,
    0.078,
    0.183,
    0.112,
    0.09375,
    0.213,
    0.059,
    0.0625,
    0.225,
    0.067,
    0.0625,
    0.25,
    0.098,
  ]),
  sRow([
    '#6',
    0.138,
    32,
    40,
    0.25,
    0.094,
    0.226,
    0.138,
    0.109375,
    0.262,
    0.073,
    0.078125,
    0.279,
    0.083,
    0.078125,
    0.3125,
    0.114,
  ]),
  sRow([
    '#8',
    0.164,
    32,
    36,
    0.25,
    0.11,
    0.27,
    0.164,
    0.140625,
    0.312,
    0.087,
    0.09375,
    0.332,
    0.1,
    0.09375,
    0.34375,
    0.13,
  ]),
  sRow([
    '#10',
    0.19,
    24,
    32,
    0.3125,
    0.125,
    0.312,
    0.19,
    0.15625,
    0.361,
    0.101,
    0.125,
    0.385,
    0.116,
    0.125,
    0.375,
    0.13,
  ]),
  DEFAULT_SAE_ROW,
  sRow([
    '5/16',
    0.3125,
    18,
    24,
    0.5,
    0.203,
    0.469,
    0.3125,
    0.25,
    0.547,
    0.166,
    0.1875,
    0.656,
    0.198,
    0.1875,
    0.5,
    0.266,
  ]),
  sRow([
    '3/8',
    0.375,
    16,
    24,
    0.5625,
    0.242,
    0.5625,
    0.375,
    0.3125,
    0.656,
    0.199,
    0.21875,
    0.781,
    0.234,
    0.21875,
    0.5625,
    0.328,
  ]),
  sRow([
    '1/2',
    0.5,
    13,
    20,
    0.75,
    0.323,
    0.75,
    0.5,
    0.375,
    0.875,
    0.265,
    0.3125,
    0.938,
    0.251,
    0.3125,
    0.75,
    0.438,
  ]),
];

export const METRIC_STD_LENGTHS_MM: readonly number[] = [
  6, 8, 10, 12, 16, 20, 25, 30, 35, 40, 50, 60, 80, 100,
];

export const SAE_STD_LENGTHS_IN: readonly {
  readonly value: string;
  readonly label: string;
  readonly inches: number;
}[] = (
  [
    [0.25, '1/4"'],
    [0.375, '3/8"'],
    [0.5, '1/2"'],
    [0.625, '5/8"'],
    [0.75, '3/4"'],
    [1, '1"'],
    [1.25, '1-1/4"'],
    [1.5, '1-1/2"'],
    [2, '2"'],
    [2.5, '2-1/2"'],
    [3, '3"'],
  ] as const
).map(([inches, label]) => ({ value: String(inches), label, inches }));
