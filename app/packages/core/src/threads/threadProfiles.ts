import {
  ACME_THREAD_SIZES,
  TR_THREAD_SIZES,
  type AcmeThreadRow,
  type TrThreadRow,
} from './threadProfileData';

export {
  ACME_THREAD_SIZES,
  EXTENDED_METRIC_BOLT_SIZES,
  EXTENDED_SAE_BOLT_SIZES,
  STANDARD_METRIC_THREAD_SIZES,
  STANDARD_SAE_THREAD_SIZES,
  TR_THREAD_SIZES,
  type AcmeThreadRow,
  type MetricBoltRow,
  type SaeBoltRow,
  type StandardMetricThreadRow,
  type StandardSaeThreadRow,
  type TrThreadRow,
} from './threadProfileData';

export type ThreadStandardKind = 'iso' | 'unified' | 'tr' | 'acme' | 'custom';
export type ThreadHand = 'right' | 'left';

export type ThreadGeometryParams = {
  readonly standard: ThreadStandardKind;
  readonly majorDiaMm: number;
  readonly pitchMm: number;
  readonly starts: number;
  readonly leadMm: number;
  readonly hand: ThreadHand;
  readonly flankAngleDeg: number;
  readonly crestFlatMm: number;
  readonly rootFlatMm: number;
  readonly screwMinorDiaMm: number;
  readonly pitchDiaMm: number;
  readonly nutMajorDiaMm: number;
  readonly nutMinorDiaMm: number;
  readonly radialClearanceMm: number;
  readonly standardLabel: string;
};

export type ToothProfile2DPoint = {
  readonly r: number;
  readonly z: number;
};

export type ToothSectionResult = {
  readonly profile: readonly ToothProfile2DPoint[];
  readonly helixRadiusMm: number;
  readonly trimOuterRadiusMm: number;
  readonly halfRootAxialMm: number;
};

export const MAX_CUSTOM_THREAD_DIA_MM = 250;
export const MIN_CUSTOM_THREAD_DIA_MM = 2;
export const MAX_THREAD_STARTS = 8;

const r3 = (n: number): number => Math.round(n * 1000) / 1000;

const DEFAULT_TR_ROW: TrThreadRow = TR_THREAD_SIZES[2] ?? {
  code: 'Tr10x2',
  label: 'Tr10x2 (Ø 10 × 2 mm)',
  dMm: 10,
  pitchMm: 2,
  defaultStarts: 1,
  clearanceAcMm: 0.25,
  nutAFMm: 17,
  nutHMm: 12,
};
const DEFAULT_ACME_ROW: AcmeThreadRow = ACME_THREAD_SIZES[2] ?? {
  code: '1/2-10',
  label: '1/2-10 ACME (Ø 12.7 mm · P 2.54 mm)',
  dIn: 0.5,
  tpi: 10,
  nutAFMm: 21,
  nutHMm: 13,
};

export function findTrThreadRow(code: unknown): TrThreadRow {
  return TR_THREAD_SIZES.find((r) => r.code === code) ?? DEFAULT_TR_ROW;
}

export function findAcmeThreadRow(code: unknown): AcmeThreadRow {
  return ACME_THREAD_SIZES.find((r) => r.code === code) ?? DEFAULT_ACME_ROW;
}

/** Resolves nominal ISO 68-1 60 deg V-thread dimensions in mm. */
export function resolveIsoThreadGeometry(
  majorDiaMm: number,
  pitchMm: number,
  starts = 1,
  hand: ThreadHand = 'right',
  radialClearanceMm = 0,
): ThreadGeometryParams {
  const hTri = (Math.sqrt(3) / 2) * pitchMm;
  const screwMinorDiaMm = r3(Math.max(majorDiaMm * 0.45, majorDiaMm - (5 / 4) * hTri));
  const pitchDiaMm = r3(majorDiaMm - 0.649519 * pitchMm);
  const crestFlatMm = r3(pitchMm / 8);
  const rootFlatMm = r3(pitchMm / 4);
  const c = Math.max(0, radialClearanceMm);
  return {
    standard: 'iso',
    majorDiaMm: r3(majorDiaMm),
    pitchMm: r3(pitchMm),
    starts,
    leadMm: r3(pitchMm * starts),
    hand,
    flankAngleDeg: 60,
    crestFlatMm,
    rootFlatMm,
    screwMinorDiaMm,
    pitchDiaMm,
    nutMajorDiaMm: r3(majorDiaMm + c),
    nutMinorDiaMm: r3(screwMinorDiaMm + c),
    radialClearanceMm: r3(c),
    standardLabel: 'ISO 68-1 / ISO 261 (60°)',
  };
}

/** Resolves ASME B1.1 Unified 60 deg thread dimensions in mm from major diameter and pitch. */
export function resolveUnifiedThreadGeometry(
  majorDiaMm: number,
  pitchMm: number,
  starts = 1,
  hand: ThreadHand = 'right',
  radialClearanceMm = 0,
): ThreadGeometryParams {
  const base = resolveIsoThreadGeometry(majorDiaMm, pitchMm, starts, hand, radialClearanceMm);
  return { ...base, standard: 'unified', standardLabel: 'ASME B1.1 UN (60°)' };
}

/** Resolves ISO 2904 Trapezoidal `Tr` 30 deg thread geometry (`H1 = 0.5P`, clearance `ac`). */
export function resolveTrapezoidalThreadGeometry(
  row: TrThreadRow,
  startsOverride?: number,
  hand: ThreadHand = 'right',
  extraClearanceMm = 0,
): ThreadGeometryParams {
  const p = row.pitchMm;
  const ac = row.clearanceAcMm;
  const starts = Math.max(
    1,
    Math.min(MAX_THREAD_STARTS, Math.round(startsOverride ?? row.defaultStarts)),
  );
  const h1 = 0.5 * p;
  const h3 = h1 + ac;
  const screwMinorDiaMm = r3(Math.max(row.dMm * 0.4, row.dMm - 2 * h3));
  const nutMinorDiaMm = r3(Math.max(row.dMm * 0.4, row.dMm - 2 * h1 + extraClearanceMm));
  const nutMajorDiaMm = r3(row.dMm + 2 * ac + extraClearanceMm);
  return {
    standard: 'tr',
    majorDiaMm: row.dMm,
    pitchMm: p,
    starts,
    leadMm: r3(p * starts),
    hand,
    flankAngleDeg: 30,
    crestFlatMm: r3(0.366 * p),
    rootFlatMm: r3(0.366 * p - 0.536 * ac),
    screwMinorDiaMm,
    pitchDiaMm: r3(row.dMm - h1),
    nutMajorDiaMm,
    nutMinorDiaMm,
    radialClearanceMm: r3(ac + extraClearanceMm),
    standardLabel: 'ISO 2904 Tr (30°)',
  };
}

/** Resolves ASME B1.5 ACME 29 deg thread geometry (`h = P/2`, `F = 0.3707P`). */
export function resolveAcmeThreadGeometry(
  row: AcmeThreadRow,
  starts = 1,
  hand: ThreadHand = 'right',
  extraClearanceMm = 0,
): ThreadGeometryParams {
  const dMm = r3(row.dIn * 25.4);
  const p = r3(25.4 / row.tpi);
  const h = 0.5 * p;
  const ac = 0.01 * 25.4;
  const crestFlatMm = r3(0.3707 * p);
  const screwMinorDiaMm = r3(Math.max(dMm * 0.4, dMm - p - ac));
  return {
    standard: 'acme',
    majorDiaMm: dMm,
    pitchMm: p,
    starts: Math.max(1, Math.min(MAX_THREAD_STARTS, Math.round(starts))),
    leadMm: r3(p * Math.max(1, Math.min(MAX_THREAD_STARTS, Math.round(starts)))),
    hand,
    flankAngleDeg: 29,
    crestFlatMm,
    rootFlatMm: r3(Math.max(0.05, crestFlatMm - 0.259 * ac)),
    screwMinorDiaMm,
    pitchDiaMm: r3(dMm - h),
    nutMajorDiaMm: r3(dMm + ac + extraClearanceMm),
    nutMinorDiaMm: r3(Math.max(dMm * 0.4, dMm - p + extraClearanceMm)),
    radialClearanceMm: r3(ac * 0.5 + extraClearanceMm),
    standardLabel: 'ASME B1.5 ACME (29°)',
  };
}

/** Resolves custom thread profile up to 250 mm major dia, 1..8 starts, configurable flank & flats. */
export function resolveCustomThreadGeometry(params: {
  readonly majorDiaMm: number;
  readonly pitchMm: number;
  readonly starts: number;
  readonly hand: ThreadHand;
  readonly flankAngleDeg: number;
  readonly crestFlatMm?: number | undefined;
  readonly rootFlatMm?: number | undefined;
  readonly radialClearanceMm?: number | undefined;
}): ThreadGeometryParams {
  const majorDiaMm = r3(params.majorDiaMm);
  const pitchMm = r3(params.pitchMm);
  const starts = Math.max(1, Math.min(MAX_THREAD_STARTS, Math.round(params.starts)));
  const flankAngleDeg = Math.max(10, Math.min(90, params.flankAngleDeg));
  const halfAngleRad = (flankAngleDeg * 0.5 * Math.PI) / 180;
  const tanHalf = Math.tan(halfAngleRad);
  const rawCrest =
    params.crestFlatMm && params.crestFlatMm > 0 ? params.crestFlatMm : pitchMm * 0.18;
  const crestFlatMm = r3(Math.min(rawCrest, pitchMm * 0.45));
  const rawRoot = params.rootFlatMm && params.rootFlatMm > 0 ? params.rootFlatMm : pitchMm * 0.2;
  const rootFlatMm = r3(Math.min(rawRoot, pitchMm * 0.55));
  const maxAvailableSpan = pitchMm * 0.84 - crestFlatMm;
  const maxDepthByPitch = tanHalf > 1e-4 ? maxAvailableSpan / (2 * tanHalf) : pitchMm * 0.5;
  const stdDepth = Math.min(pitchMm * 0.58, maxDepthByPitch, majorDiaMm * 0.22);
  const c = Math.max(0, params.radialClearanceMm ?? 0.2);
  const screwMinorDiaMm = r3(Math.max(majorDiaMm * 0.35, majorDiaMm - 2 * stdDepth));
  return {
    standard: 'custom',
    majorDiaMm,
    pitchMm,
    starts,
    leadMm: r3(pitchMm * starts),
    hand: params.hand,
    flankAngleDeg: r3(flankAngleDeg),
    crestFlatMm,
    rootFlatMm,
    screwMinorDiaMm,
    pitchDiaMm: r3((majorDiaMm + screwMinorDiaMm) * 0.5),
    nutMajorDiaMm: r3(majorDiaMm + c),
    nutMinorDiaMm: r3(screwMinorDiaMm + c),
    radialClearanceMm: r3(c),
    standardLabel: `Custom (${String(r3(flankAngleDeg))}° · ${String(starts)}-start)`,
  };
}

/**
 * Computes a closed, strictly non-self-intersecting 2D tooth cross-section in `(r, z)` plane
 * for OCCT `BRepOffsetAPI_MakePipeShell` fixed-binormal helical sweep (`width < 0.92 * pitchMm`).
 */
export function computeThreadToothProfile(
  geom: ThreadGeometryParams,
  kind: 'external' | 'internal',
  embedMm = 0.1,
): ToothSectionResult {
  const halfAngleRad = (geom.flankAngleDeg * 0.5 * Math.PI) / 180;
  const tanHalf = Math.tan(halfAngleRad);
  const safeMaxHalfAxial = geom.pitchMm * 0.46;
  const safeEmbed = Math.min(embedMm, Math.max(0.05, geom.screwMinorDiaMm * 0.04));

  if (kind === 'external') {
    const rCrest = r3(geom.majorDiaMm * 0.5);
    const rBase = r3(geom.screwMinorDiaMm * 0.5);
    const rRoot = r3(Math.max(0.25, rBase - safeEmbed));
    const halfCrest = Math.min(geom.crestFlatMm * 0.5, safeMaxHalfAxial * 0.7);
    const depth = rCrest - rRoot;
    const halfRootByAngle = halfCrest + depth * tanHalf;
    const halfRootCustom =
      geom.standard === 'custom' && geom.rootFlatMm > 0
        ? (geom.pitchMm - geom.rootFlatMm) * 0.5
        : halfRootByAngle;
    const halfRoot = Math.min(safeMaxHalfAxial, Math.max(halfCrest + 0.02, halfRootCustom));
    return {
      profile: [
        { r: rRoot, z: r3(-halfRoot) },
        { r: rCrest, z: r3(-halfCrest) },
        { r: rCrest, z: r3(halfCrest) },
        { r: rRoot, z: r3(halfRoot) },
      ],
      helixRadiusMm: r3((rRoot + rCrest) * 0.5),
      trimOuterRadiusMm: r3(rCrest + 2),
      halfRootAxialMm: r3(halfRoot),
    };
  }

  const rOuter = r3(geom.nutMajorDiaMm * 0.5);
  const rInnerBore = r3(geom.nutMinorDiaMm * 0.5);
  const rCutInner = r3(Math.max(0.25, rInnerBore - safeEmbed));
  const halfOuter = Math.min(geom.crestFlatMm * 0.5, safeMaxHalfAxial * 0.7);
  const depth = rOuter - rCutInner;
  const halfInnerByAngle = halfOuter + depth * tanHalf;
  const halfInnerCustom =
    geom.standard === 'custom' && geom.rootFlatMm > 0
      ? (geom.pitchMm - geom.rootFlatMm) * 0.5
      : halfInnerByAngle;
  const halfInner = Math.min(safeMaxHalfAxial, Math.max(halfOuter + 0.02, halfInnerCustom));
  return {
    profile: [
      { r: rCutInner, z: r3(-halfInner) },
      { r: rOuter, z: r3(-halfOuter) },
      { r: rOuter, z: r3(halfOuter) },
      { r: rCutInner, z: r3(halfInner) },
    ],
    helixRadiusMm: r3((rCutInner + rOuter) * 0.5),
    trimOuterRadiusMm: r3(rOuter + 2),
    halfRootAxialMm: r3(halfInner),
  };
}
