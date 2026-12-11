import type {
  DuctNominal,
  FanSize,
  FitMode,
  GlandThread,
  GlazingMaterial,
  SheetPresetId,
} from './enclosureTypes';

export const MM_PER_INCH = 25.4;

export type SheetPresetInfo = {
  readonly id: SheetPresetId;
  readonly label: string;
  readonly actualMm: number;
  readonly minBandMm: number | null;
  readonly maxBandMm: number | null;
  readonly densityKgM3: number;
  readonly modulusMpa: number;
};

export const SHEET_PRESETS: Readonly<Record<SheetPresetId, SheetPresetInfo>> = {
  'ply-23/32': {
    id: 'ply-23/32',
    label: '3/4" Ply (23/32" ~ 18.26 mm)',
    actualMm: 18.26, // [V] PS 1-22 23/32 in typical actual
    minBandMm: 17.86, // [V] PS 1-22 lower bound
    maxBandMm: 18.65, // [V] PS 1-22 upper bound
    densityKgM3: 680, // [K] birch/plywood shop density
    modulusMpa: 10500, // [V] Baltic birch E from CutPath reference
  },
  'baltic-18': {
    id: 'baltic-18',
    label: 'Baltic Birch 18 mm',
    actualMm: 18.0, // [V] 17.8-18.2 batch range
    minBandMm: 17.8, // [V]
    maxBandMm: 18.2, // [V]
    densityKgM3: 680, // [K]
    modulusMpa: 10500, // [V]
  },
  'ply-15/32': {
    id: 'ply-15/32',
    label: '1/2" Ply (15/32" ~ 11.9 mm)',
    actualMm: 11.9, // [K]
    minBandMm: 11.5, // [K]
    maxBandMm: 12.3, // [K]
    densityKgM3: 650, // [K]
    modulusMpa: 9500, // [K]
  },
  'ply-12mm': {
    id: 'ply-12mm',
    label: 'Metric 12 mm Ply',
    actualMm: 12.0, // [K]
    minBandMm: 11.5, // [K]
    maxBandMm: 12.5, // [K]
    densityKgM3: 660, // [K]
    modulusMpa: 9800, // [K]
  },
  'ply-19/32': {
    id: 'ply-19/32',
    label: '5/8" Ply (19/32" ~ 15.1 mm)',
    actualMm: 15.1, // [V] PS 1-22
    minBandMm: 14.68, // [V]
    maxBandMm: 15.48, // [V]
    densityKgM3: 670, // [K]
    modulusMpa: 10000, // [K]
  },
  'ply-7/32': {
    id: 'ply-7/32',
    label: '1/4" Ply (7/32" ~ 5.6 mm)',
    actualMm: 5.6, // [K]
    minBandMm: 5.2, // [K]
    maxBandMm: 6.0, // [K]
    densityKgM3: 650, // [K]
    modulusMpa: 9000, // [K]
  },
  custom: {
    id: 'custom',
    label: 'Custom Caliper (mm)',
    actualMm: 18.0,
    minBandMm: null,
    maxBandMm: null,
    densityKgM3: 680,
    modulusMpa: 10000,
  },
};

/** Fit clearances for dado/groove/tab slots [V]. */
export const FIT_ALLOWANCE_MM: Readonly<Record<FitMode, number>> = {
  press: 0, // [V] width = t
  snug: 0.1, // [G] light glue fit
  slip: 0.4, // [V] 1/64 in slip allowance
};

export type GlazingInfo = {
  readonly id: GlazingMaterial;
  readonly label: string;
  readonly alphaMmPerMC: number;
  readonly densityKgM3: number;
  readonly minNotchRadiusMm: number;
};

export const GLAZING_DATA: Readonly<Record<GlazingMaterial, GlazingInfo>> = {
  acrylic: {
    id: 'acrylic',
    label: 'Cast Acrylic',
    alphaMmPerMC: 0.09, // [G] conservative acrylic expansion coeff
    densityKgM3: 1190, // [K]
    minNotchRadiusMm: 3.0, // [K]
  },
  polycarbonate: {
    id: 'polycarbonate',
    label: 'Polycarbonate',
    alphaMmPerMC: 0.07, // [G]
    densityKgM3: 1200, // [K]
    minNotchRadiusMm: 1.5, // [K]
  },
  glass: {
    id: 'glass',
    label: 'Tempered Glass',
    alphaMmPerMC: 0.01, // [G]
    densityKgM3: 2500, // [K]
    minNotchRadiusMm: 0,
  },
};

export type FanSpecInfo = {
  readonly frameMm: number;
  readonly spacingMm: number;
  readonly cutoutDiaMm: number;
  readonly holeDiaMm: number;
  readonly thicknessMm: number;
};

export const FAN_SPECS: Readonly<Record<Exclude<FanSize, 'none'>, FanSpecInfo>> = {
  '80': { frameMm: 80, spacingMm: 71.5, cutoutDiaMm: 76, holeDiaMm: 4.3, thicknessMm: 25 }, // [V]/[G]
  '92': { frameMm: 92, spacingMm: 82.5, cutoutDiaMm: 88, holeDiaMm: 4.3, thicknessMm: 25 }, // [V]/[G]
  '120': { frameMm: 120, spacingMm: 105, cutoutDiaMm: 116, holeDiaMm: 4.3, thicknessMm: 25 }, // [V]
  '140': { frameMm: 140, spacingMm: 124.5, cutoutDiaMm: 136, holeDiaMm: 4.3, thicknessMm: 25 }, // [V]/[G]
};

export const DUCT_CUTOUT_MM: Readonly<Record<Exclude<DuctNominal, 'none'>, number>> = {
  '75': 76.5, // [G] 3 in + 1.5 mm
  '100': 103.0, // [V] 4 in (101.6 mm) + 1.4 mm slip
  '150': 154.0, // [V] 6 in (152.4 mm) + 1.6 mm slip
};

export type GlandSpecInfo = {
  readonly holeDiaMm: number;
  readonly threadLenMm: number;
  readonly spannerMm: number;
};

export const GLAND_SPECS: Readonly<Record<Exclude<GlandThread, 'none'>, GlandSpecInfo>> = {
  M16: { holeDiaMm: 16.1, threadLenMm: 9, spannerMm: 19 }, // [V]
  M20: { holeDiaMm: 20.1, threadLenMm: 10, spannerMm: 22 }, // [V]
  M25: { holeDiaMm: 25.1, threadLenMm: 11, spannerMm: 27 }, // [V]
  M32: { holeDiaMm: 32.1, threadLenMm: 12, spannerMm: 36 }, // [V]
  PG7: { holeDiaMm: 12.6, threadLenMm: 8, spannerMm: 15 }, // [V]
  PG9: { holeDiaMm: 15.3, threadLenMm: 8, spannerMm: 19 }, // [V]
  PG11: { holeDiaMm: 18.7, threadLenMm: 9, spannerMm: 22 }, // [V]
  'PG13.5': { holeDiaMm: 20.5, threadLenMm: 9, spannerMm: 24 }, // [V]
  PG16: { holeDiaMm: 22.6, threadLenMm: 10, spannerMm: 27 }, // [V]
  PG21: { holeDiaMm: 28.4, threadLenMm: 11, spannerMm: 33 }, // [V]
};

/** Blum CLIP-top 110 deg Euro hinge defaults [V]. */
export const BLUM_DEFAULTS = {
  cupDiaMm: 35, // [V] 35 mm Forstner bore
  cupDepthMm: 13, // [V] Blum 13 mm depth
  fdFullMm: 11, // [V] fixed distance full overlay
  fdHalfMm: 1.5, // [V] fixed distance half overlay
  minReveal18Mm: 0.8, // [V] minimum reveal at 18-19 mm door
  hingeEdgeOffsetMm: 100, // [V] 100-150 mm from door top/bottom
  plateScrewSpanMm: 45, // [V]
  plateBehindCupMm: 9.5, // [V]
  system32LineMm: 37, // [V]
} as const;

/** Minimum reveal allowed by Euro hinge geometry for door thickness [V]. */
export function minEuroHingeReveal(doorT: number): number {
  return doorT >= 18.5 ? 0.8 : 0.6; // [V] Section 5.2 (0.6 at 18 mm, 0.8 at 19 mm)
}

/** Blum height/weight hinge count table with >600 mm width rule [V]. */
export function recommendedEuroHingeCount(
  leafHeightMm: number,
  leafWidthMm: number,
  leafWeightKg: number,
  isGlazed = false,
): number {
  let count = 2;
  if (leafHeightMm > 2032 || leafWeightKg > 20.4) count = 5;
  else if (leafHeightMm > 1524 || leafWeightKg > 13.6) count = 4;
  else if (leafHeightMm > 1016 || leafWeightKg > 6.8) count = 3;
  // Glazed/heavy doors use stricter European 6-12 kg / 12-18 kg thresholds [V]
  if (isGlazed) {
    if (leafWeightKg > 18.0 && count < 5) count = 5;
    else if (leafWeightKg > 12.0 && count < 4) count = 4;
    else if (leafWeightKg > 6.0 && count < 3) count = 3;
  } else if (leafWeightKg > 6.0 && count < 3) {
    count = 3;
  }
  if (leafWidthMm > 600) count += 1; // [V] +1 if wider than 600 mm
  return count;
}

/** Thermal expansion clearance per side (mm) for glazing [V]/[G]. */
export function computeGlazingThermalClearance(
  maxSpanMm: number,
  material: GlazingMaterial,
  darkTint: boolean,
  deltaTC = 40,
): number {
  const info = GLAZING_DATA[material];
  const movement = (maxSpanMm / 1000) * deltaTC * info.alphaMmPerMC;
  const sf = darkTint ? 1.4 : 1.0; // [V] dark sheet safety factor
  const raw = Math.max(1.5, 0.5 * movement * sf + 0.5); // [G] derived formula
  const minBySpan = maxSpanMm > 800 || darkTint ? 3.0 : 2.0; // [G] Section 7.3
  return Math.round(Math.max(raw, minBySpan) * 10) / 10;
}
