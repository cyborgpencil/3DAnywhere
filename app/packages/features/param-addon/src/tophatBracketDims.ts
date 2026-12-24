import {
  computeThreadToothProfile,
  resolveCustomThreadGeometry,
  resolveIsoThreadGeometry,
  resolveUnifiedThreadGeometry,
  type ParametricValues,
  type ThreadGeometryParams,
} from '@3da/core';
import { r3 } from './ruggedBoxDims';

export type TophatBottomShape = 'round' | 'square' | 'rounded-square';
export type TophatZHoleType =
  'none' | 'through' | 'countersunk' | 'counterbore' | 'slotted' | 'keyhole';
export type TophatSideHoleType =
  'none' | 'through' | 'countersunk' | 'counterbore' | 'threaded' | 'slotted';
export type TophatBoreMode = 'smooth' | 'threaded';
export type TophatThreadStandard = 'npt' | 'metric' | 'unc';

/** ASME B1.20.1 NPT female sizes: nominal pipe OD, threads per inch and E1 hand-tight pitch dia (in). */
export const TOPHAT_NPT_SIZES = [
  { code: '1/2', label: '1/2 in NPT (14 TPI)', pipeOdMm: 21.336, tpi: 14, e1In: 0.77843 },
  { code: '3/4', label: '3/4 in NPT (14 TPI)', pipeOdMm: 26.67, tpi: 14, e1In: 0.98887 },
  { code: '1', label: '1 in NPT (11.5 TPI)', pipeOdMm: 33.401, tpi: 11.5, e1In: 1.23863 },
  { code: '1-1/4', label: '1-1/4 in NPT (11.5 TPI)', pipeOdMm: 42.164, tpi: 11.5, e1In: 1.58338 },
  { code: '1-1/2', label: '1-1/2 in NPT (11.5 TPI)', pipeOdMm: 48.26, tpi: 11.5, e1In: 1.82234 },
  { code: '2', label: '2 in NPT (11.5 TPI)', pipeOdMm: 60.325, tpi: 11.5, e1In: 2.29627 },
] as const;

export const TOPHAT_METRIC_SIZES = [
  { code: 'M8', label: 'M8 x 1.25', dMm: 8, pitchMm: 1.25 },
  { code: 'M10', label: 'M10 x 1.5', dMm: 10, pitchMm: 1.5 },
  { code: 'M12', label: 'M12 x 1.75', dMm: 12, pitchMm: 1.75 },
  { code: 'M14', label: 'M14 x 2.0', dMm: 14, pitchMm: 2 },
  { code: 'M16', label: 'M16 x 2.0', dMm: 16, pitchMm: 2 },
  { code: 'M20', label: 'M20 x 2.5', dMm: 20, pitchMm: 2.5 },
  { code: 'M24', label: 'M24 x 3.0', dMm: 24, pitchMm: 3 },
] as const;

export const TOPHAT_UNC_SIZES = [
  { code: '1/4-20', label: '1/4-20 UNC', dMm: 6.35, tpi: 20 },
  { code: '5/16-18', label: '5/16-18 UNC', dMm: 7.9375, tpi: 18 },
  { code: '3/8-16', label: '3/8-16 UNC', dMm: 9.525, tpi: 16 },
  { code: '7/16-14', label: '7/16-14 UNC', dMm: 11.1125, tpi: 14 },
  { code: '1/2-13', label: '1/2-13 UNC', dMm: 12.7, tpi: 13 },
  { code: '5/8-11', label: '5/8-11 UNC', dMm: 15.875, tpi: 11 },
  { code: '3/4-10', label: '3/4-10 UNC', dMm: 19.05, tpi: 10 },
] as const;

/** Side-hole thread sizes (metric coarse) used when the side-hole type is Threaded. */
export const TOPHAT_SIDE_THREAD_SIZES = [
  { code: 'M4', label: 'M4 x 0.7', dMm: 4, pitchMm: 0.7 },
  { code: 'M5', label: 'M5 x 0.8', dMm: 5, pitchMm: 0.8 },
  { code: 'M6', label: 'M6 x 1.0', dMm: 6, pitchMm: 1 },
  { code: 'M8', label: 'M8 x 1.25', dMm: 8, pitchMm: 1.25 },
] as const;

export type TophatDims = {
  readonly bottomShape: TophatBottomShape;
  readonly bottomDiameter: number;
  readonly bottomCornerRadius: number;
  readonly bottomThickness: number;
  readonly bottomEdgeFillet: number;
  readonly bottomHoleType: TophatZHoleType;
  readonly bottomHoleCount: number;
  readonly bottomHoleDia: number;
  readonly bottomBoltCircle: number;
  readonly bottomHoleStartAngle: number;
  readonly bottomCskDia: number;
  readonly bottomCboreDia: number;
  readonly bottomCboreDepth: number;
  readonly bottomSlotLength: number;
  readonly topOuterDiameter: number;
  readonly topHeight: number;
  readonly topTaper: number;
  readonly topNeckFillet: number;
  readonly topSideHoleType: TophatSideHoleType;
  readonly topSideHoleCount: number;
  readonly topSideHoleDia: number;
  readonly topSideThread: string;
  readonly topSideHoleHeight: number;
  readonly topSideHoleStartAngle: number;
  readonly topSideCskDia: number;
  readonly topSideCboreDia: number;
  readonly topSideCboreDepth: number;
  readonly topSideSlotLength: number;
  readonly boreMode: TophatBoreMode;
  readonly boreThrough: boolean;
  readonly boreFloor: number;
  readonly boreDiameter: number;
  readonly boreThreadStandard: TophatThreadStandard;
  readonly boreNptSize: string;
  readonly boreMetricSize: string;
  readonly boreUncSize: string;
  readonly boreThreadClearance: number;
};

function num(v: ParametricValues, key: string, dflt: number): number {
  const raw = v[key];
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : dflt;
}

function str<T extends string>(
  v: ParametricValues,
  key: string,
  allowed: readonly T[],
  dflt: T,
): T {
  const raw = v[key];
  return typeof raw === 'string' && (allowed as readonly string[]).includes(raw)
    ? (raw as T)
    : dflt;
}

function code(v: ParametricValues, key: string, dflt: string): string {
  const raw = v[key];
  return typeof raw === 'string' && raw.length > 0 ? raw : dflt;
}

export function readTophatDims(v: ParametricValues): TophatDims {
  return {
    bottomShape: str(v, 'bottomShape', ['round', 'square', 'rounded-square'], 'round'),
    bottomDiameter: num(v, 'bottomDiameter', 114.3),
    bottomCornerRadius: num(v, 'bottomCornerRadius', 10),
    bottomThickness: num(v, 'bottomThickness', 12),
    bottomEdgeFillet: num(v, 'bottomEdgeFillet', 1.5),
    bottomHoleType: str(
      v,
      'bottomHoleType',
      ['none', 'through', 'countersunk', 'counterbore', 'slotted', 'keyhole'],
      'countersunk',
    ),
    bottomHoleCount: Math.max(0, Math.min(12, Math.round(num(v, 'bottomHoleCount', 4)))),
    bottomHoleDia: num(v, 'bottomHoleDia', 8),
    bottomBoltCircle: num(v, 'bottomBoltCircle', 91.4),
    bottomHoleStartAngle: num(v, 'bottomHoleStartAngle', 45),
    bottomCskDia: num(v, 'bottomCskDia', 16),
    bottomCboreDia: num(v, 'bottomCboreDia', 14),
    bottomCboreDepth: num(v, 'bottomCboreDepth', 5),
    bottomSlotLength: num(v, 'bottomSlotLength', 20),
    topOuterDiameter: num(v, 'topOuterDiameter', 62),
    topHeight: num(v, 'topHeight', 18),
    topTaper: num(v, 'topTaper', 0),
    topNeckFillet: num(v, 'topNeckFillet', 3),
    topSideHoleType: str(
      v,
      'topSideHoleType',
      ['none', 'through', 'countersunk', 'counterbore', 'threaded', 'slotted'],
      'through',
    ),
    topSideHoleCount: Math.max(0, Math.min(8, Math.round(num(v, 'topSideHoleCount', 2)))),
    topSideHoleDia: num(v, 'topSideHoleDia', 6.4),
    topSideThread: code(v, 'topSideThread', 'M6'),
    topSideHoleHeight: num(v, 'topSideHoleHeight', 9),
    topSideHoleStartAngle: num(v, 'topSideHoleStartAngle', 0),
    topSideCskDia: num(v, 'topSideCskDia', 12),
    topSideCboreDia: num(v, 'topSideCboreDia', 11),
    topSideCboreDepth: num(v, 'topSideCboreDepth', 4),
    topSideSlotLength: num(v, 'topSideSlotLength', 12),
    boreMode: str(v, 'boreMode', ['smooth', 'threaded'], 'threaded'),
    boreThrough: v.boreThrough !== 'blind' && v.boreThrough !== false,
    boreFloor: num(v, 'boreFloor', 4),
    boreDiameter: num(v, 'boreDiameter', 47),
    boreThreadStandard: str(v, 'boreThreadStandard', ['npt', 'metric', 'unc'], 'npt'),
    boreNptSize: code(v, 'boreNptSize', '1-1/2'),
    boreMetricSize: code(v, 'boreMetricSize', 'M16'),
    boreUncSize: code(v, 'boreUncSize', '1/2-13'),
    boreThreadClearance: num(v, 'boreThreadClearance', 0.25),
  };
}

export type TophatBoreThread = {
  readonly geom: ThreadGeometryParams;
  readonly label: string;
  /** Pipe or bolt major diameter this thread mates with (mm). */
  readonly mateDiaMm: number;
  readonly taperPerLength: number;
};

/** Resolves the modeled internal thread (NPT / Metric / UNC) with the 0.25 mm print clearance. */
export function resolveTophatBoreThread(d: TophatDims): TophatBoreThread {
  const c = Math.max(0, d.boreThreadClearance);
  if (d.boreThreadStandard === 'metric') {
    const row =
      TOPHAT_METRIC_SIZES.find((r) => r.code === d.boreMetricSize) ?? TOPHAT_METRIC_SIZES[4];
    return {
      geom: resolveIsoThreadGeometry(row.dMm, row.pitchMm, 1, 'right', c),
      label: `${row.code} x ${String(row.pitchMm)}`,
      mateDiaMm: row.dMm,
      taperPerLength: 0,
    };
  }
  if (d.boreThreadStandard === 'unc') {
    const row = TOPHAT_UNC_SIZES.find((r) => r.code === d.boreUncSize) ?? TOPHAT_UNC_SIZES[4];
    return {
      geom: resolveUnifiedThreadGeometry(row.dMm, r3(25.4 / row.tpi), 1, 'right', c),
      label: `${row.code} UNC`,
      mateDiaMm: row.dMm,
      taperPerLength: 0,
    };
  }
  const row = TOPHAT_NPT_SIZES.find((r) => r.code === d.boreNptSize) ?? TOPHAT_NPT_SIZES[4];
  const pitch = r3(25.4 / row.tpi);
  const e1 = row.e1In * 25.4;
  const probe = resolveCustomThreadGeometry({
    majorDiaMm: e1 + pitch,
    pitchMm: pitch,
    starts: 1,
    hand: 'right',
    flankAngleDeg: 60,
    radialClearanceMm: c,
  });
  const depth = (probe.majorDiaMm - probe.screwMinorDiaMm) / 2;
  return {
    geom: resolveCustomThreadGeometry({
      majorDiaMm: e1 + depth,
      pitchMm: pitch,
      starts: 1,
      hand: 'right',
      flankAngleDeg: 60,
      radialClearanceMm: c,
    }),
    label: `${row.code} in NPT ${String(row.tpi)} TPI`,
    mateDiaMm: row.pipeOdMm,
    taperPerLength: 1 / 16,
  };
}

export type TophatBoreProfile = {
  /** Bore radius at z = zBottom (smallest for NPT taper). */
  readonly rBottom: number;
  /** Bore radius at z = zTop. */
  readonly rTop: number;
  readonly zBottom: number;
  readonly zTop: number;
  readonly thread: TophatBoreThread | null;
  readonly threadZStart: number;
  readonly threadSpan: number;
};

export type TophatGeometry = {
  readonly dims: TophatDims;
  readonly rFlange: number;
  readonly zFlangeTop: number;
  readonly zTotal: number;
  readonly rHubBase: number;
  readonly rHubTop: number;
  readonly neckFillet: number;
  readonly edgeFillet: number;
  readonly bore: TophatBoreProfile;
  readonly boltRadius: number;
  readonly zHoleHeight: number;
};

/** Z-hole head half-diameter used for clearance / bolt-circle clamping. */
export function zHeadDia(d: TophatDims): number {
  if (d.bottomHoleType === 'countersunk') return Math.max(d.bottomHoleDia, d.bottomCskDia);
  if (d.bottomHoleType === 'counterbore' || d.bottomHoleType === 'keyhole') {
    return Math.max(d.bottomHoleDia, d.bottomCboreDia);
  }
  if (d.bottomHoleType === 'slotted') return Math.max(d.bottomHoleDia, d.bottomSlotLength);
  return d.bottomHoleDia;
}

export function computeTophatGeometry(d: TophatDims): TophatGeometry {
  const rFlange = d.bottomDiameter / 2;
  const zFlangeTop = d.bottomThickness;
  const zTotal = r3(d.bottomThickness + d.topHeight);
  const rHubBase = d.topOuterDiameter / 2;
  const rHubTop = r3(rHubBase - d.topHeight * Math.tan((d.topTaper * Math.PI) / 180));
  const edgeFillet =
    d.bottomShape === 'round'
      ? r3(Math.max(0, Math.min(d.bottomEdgeFillet, d.bottomThickness * 0.45, rFlange * 0.2)))
      : 0;
  const neckFillet = r3(
    Math.max(0, Math.min(d.topNeckFillet, d.topHeight * 0.5, Math.max(0, rFlange - rHubBase - 1))),
  );
  const zBottom = d.boreThrough ? 0 : r3(d.boreFloor);
  let thread: TophatBoreThread | null = null;
  let rBottom = d.boreDiameter / 2;
  let rTop = rBottom;
  let threadZStart = zBottom;
  let threadSpan = 0;
  if (d.boreMode === 'threaded') {
    thread = resolveTophatBoreThread(d);
    const rMid = thread.geom.nutMinorDiaMm / 2;
    const len = zTotal - zBottom;
    const half = (thread.taperPerLength * len) / 4;
    rBottom = r3(rMid - half);
    rTop = r3(rMid + half);
    threadZStart = r3(zBottom + 0.3);
    threadSpan = r3(Math.max(0, len - 0.6));
  }
  // Bolt circle: auto (0) = midway between hub and rim; always clamped inside the flange land.
  const headR = zHeadDia(d) / 2;
  const rMin = r3(rHubBase + neckFillet + headR + 0.5);
  const rMax = r3(rFlange - edgeFillet - headR - 1);
  const requested = d.bottomBoltCircle > 0 ? d.bottomBoltCircle / 2 : (rHubBase + rFlange) / 2;
  const boltRadius = r3(Math.max(rMin, Math.min(rMax, requested)));
  const zHoleHeight = d.topSideHoleHeight > 0 ? d.topSideHoleHeight : d.topHeight / 2;
  return {
    dims: d,
    rFlange,
    zFlangeTop,
    zTotal,
    rHubBase,
    rHubTop,
    neckFillet,
    edgeFillet,
    bore: { rBottom, rTop, zBottom, zTop: zTotal, thread, threadZStart, threadSpan },
    boltRadius,
    zHoleHeight: r3(zHoleHeight),
  };
}

/** Bore radius at height z (linear NPT taper, constant otherwise). */
export function boreRadiusAt(b: TophatBoreProfile, z: number): number {
  const span = b.zTop - b.zBottom;
  if (span <= 0) return b.rBottom;
  return b.rBottom + ((b.rTop - b.rBottom) * (z - b.zBottom)) / span;
}

export function sideThreadRow(code: string): (typeof TOPHAT_SIDE_THREAD_SIZES)[number] {
  return TOPHAT_SIDE_THREAD_SIZES.find((r) => r.code === code) ?? TOPHAT_SIDE_THREAD_SIZES[2];
}

export function sideThreadGeometry(d: TophatDims): ThreadGeometryParams {
  const row = sideThreadRow(d.topSideThread);
  return resolveIsoThreadGeometry(row.dMm, row.pitchMm, 1, 'right', 0.2);
}

export { computeThreadToothProfile };

export function validateTophatDims(d: TophatDims): string[] {
  const errs: string[] = [];
  const g = computeTophatGeometry(d);
  if (d.topOuterDiameter >= d.bottomDiameter - 6) {
    errs.push('The top is too wide for the bottom - make the bottom wider or the top narrower.');
  }
  const bMax = Math.max(g.bore.rBottom, g.bore.rTop);
  if (g.rHubTop - bMax < 1.2 || g.rHubBase - bMax < 1.2) {
    errs.push('The inside bore is too big - make the top wider or the bore smaller.');
  }
  if (d.boreMode === 'smooth' && d.boreDiameter < 3) {
    errs.push('The inside bore must be at least 3 mm wide.');
  }
  if (!d.boreThrough && d.boreFloor < 1.5) {
    errs.push('The closed end of the bore must be at least 1.5 mm thick.');
  }
  if (!d.boreThrough && d.boreFloor > d.bottomThickness + d.topHeight - 6) {
    errs.push('The closed end of the bore is too thick - leave at least 6 mm of hole depth.');
  }
  if (d.bottomHoleType !== 'none' && d.bottomHoleCount > 0) {
    const headR = zHeadDia(d) / 2;
    if (g.rFlange - g.edgeFillet - (g.rHubBase + g.neckFillet) < 2 * headR + 1.5) {
      errs.push('Bottom holes do not fit - make the base wider or the holes smaller.');
    }
    if (d.bottomHoleType === 'counterbore' && d.bottomCboreDepth >= d.bottomThickness - 1) {
      errs.push('Bottom hole recess is too deep - leave at least 1 mm of base underneath.');
    }
    if (d.bottomHoleType === 'countersunk' && d.bottomCskDia > d.bottomHoleDia) {
      const cone = (d.bottomCskDia - d.bottomHoleDia) / 2;
      if (cone >= d.bottomThickness - 1) {
        errs.push('Bottom hole cone is too deep - make the base thicker or the cone smaller.');
      }
    }
  }
  if (d.topSideHoleType !== 'none' && d.topSideHoleCount > 0) {
    const rowD =
      d.topSideHoleType === 'threaded' ? sideThreadRow(d.topSideThread).dMm : d.topSideHoleDia;
    if (g.zHoleHeight - rowD / 2 < 0.8 || g.zHoleHeight + rowD / 2 > d.topHeight - 0.8) {
      errs.push('Side holes stick out of the top - make the top taller or the side holes smaller.');
    }
    if (rowD > g.rHubTop - bMax + 40) {
      errs.push('Side holes are too big for the top - make the side holes smaller.');
    }
  }
  if (d.bottomShape === 'rounded-square' && d.bottomCornerRadius * 2 > d.bottomDiameter - 2) {
    errs.push('The rounded corners are too big for the base width - use a smaller corner size.');
  }
  return errs;
}
