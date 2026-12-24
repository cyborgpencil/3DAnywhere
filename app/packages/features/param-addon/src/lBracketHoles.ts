import {
  STANDARD_METRIC_THREAD_SIZES,
  STANDARD_SAE_THREAD_SIZES,
  applyThreadFitToGeometry,
  findAcmeThreadRow,
  findTrThreadRow,
  resolveAcmeThreadGeometry,
  resolveCustomThreadGeometry,
  resolveIsoThreadGeometry,
  resolveThreadFit,
  resolveTrapezoidalThreadGeometry,
  resolveUnifiedThreadGeometry,
  type DisplayUnit,
  type HoleFeature,
  type HoleThreadSpec,
  type ParametricValues,
  type ThreadFitPreset,
} from '@3da/core';
import { formatParamLength } from './paramUnits';
import { r3 } from './ruggedBoxDims';
import { EXTENDED_METRIC_BOLT_SIZES, EXTENDED_SAE_BOLT_SIZES } from './threadProfiles';

export type LBracketHoleType =
  'simple' | 'counterbore' | 'countersink' | 'counterdrill' | 'threaded';
export type LBracketAnglePreset = '82' | '90' | '100' | 'custom';
export type LBracketThreadStandard = 'metric' | 'sae' | 'tr' | 'acme' | 'custom';

export type LBracketLegHoleConfig = {
  readonly leg: 'A' | 'B';
  readonly holes: number;
  readonly rows: number;
  readonly holeType: LBracketHoleType;
  readonly diaMm: number;
  readonly edgeOffsetMm: number;
  readonly spacingMm: number;
  readonly rowSpacingMm: number;
  readonly cbDiaMm: number;
  readonly cbDepthMm: number;
  readonly csDiaMm: number;
  readonly csAnglePreset: LBracketAnglePreset;
  readonly csCustomAngleDeg: number;
  readonly effectiveCsAngleDeg: number;
  readonly threadStandard: LBracketThreadStandard;
  readonly threadMetricSize: string;
  readonly threadSaeSize: string;
  readonly threadTrSize: string;
  readonly threadAcmeSize: string;
  readonly threadFit: ThreadFitPreset;
  readonly customThreadDiaMm: number;
  readonly customThreadPitchMm: number;
  readonly threadSpec?: HoleThreadSpec | undefined;
};

export type LBracketHolePoint = { readonly alongMm: number; readonly acrossMm: number };

const MIN_EDGE_MARGIN_MM = 1.0;

export function legKey(leg: 'A' | 'B', suffix: string): string {
  return `leg${leg}${suffix}`;
}

function readNum(v: ParametricValues, key: string, dflt: number): number {
  const raw = v[key];
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : dflt;
}

function readStr(v: ParametricValues, key: string, dflt: string): string {
  const raw = v[key];
  return typeof raw === 'string' && raw.length > 0 ? raw : dflt;
}

function resolveHoleType(raw: string): LBracketHoleType {
  if (
    raw === 'simple' ||
    raw === 'counterbore' ||
    raw === 'countersink' ||
    raw === 'counterdrill' ||
    raw === 'threaded'
  ) {
    return raw;
  }
  return 'simple';
}

function resolveAnglePreset(raw: string): LBracketAnglePreset {
  if (raw === '82' || raw === '90' || raw === '100' || raw === 'custom') return raw;
  return '90';
}

function resolveThreadStandard(raw: string): LBracketThreadStandard {
  if (raw === 'metric' || raw === 'sae' || raw === 'tr' || raw === 'acme' || raw === 'custom') {
    return raw;
  }
  return 'metric';
}

function resolveThreadFitPreset(raw: string): ThreadFitPreset {
  if (
    raw === 'tight' ||
    raw === 'snug' ||
    raw === 'standard' ||
    raw === 'loose' ||
    raw === 'very-loose'
  ) {
    return raw;
  }
  return 'standard';
}

function buildLegThreadSpec(cfg: Omit<LBracketLegHoleConfig, 'threadSpec'>): HoleThreadSpec {
  const fit = resolveThreadFit({ fitPreset: cfg.threadFit, fitFirstTurnChamfer: true }, true);
  let base;
  let sizeLabel: string;
  let system: HoleThreadSpec['system'] = cfg.threadStandard;
  if (cfg.threadStandard === 'sae') {
    const all = [...STANDARD_SAE_THREAD_SIZES, ...EXTENDED_SAE_BOLT_SIZES];
    const row = all.find((r) => r.size === cfg.threadSaeSize) ?? all[5] ?? all[0];
    if (!row) throw new Error('SAE thread table is empty.');
    sizeLabel = row.size;
    base = resolveUnifiedThreadGeometry(r3(row.dIn * 25.4), r3(25.4 / row.uncTpi), 1, 'right', 0);
  } else if (cfg.threadStandard === 'tr') {
    const row = findTrThreadRow(cfg.threadTrSize);
    sizeLabel = row.code;
    base = resolveTrapezoidalThreadGeometry(row, 1, 'right', 0);
  } else if (cfg.threadStandard === 'acme') {
    const row = findAcmeThreadRow(cfg.threadAcmeSize);
    sizeLabel = row.code;
    base = resolveAcmeThreadGeometry(row, 1, 'right', 0);
  } else if (cfg.threadStandard === 'custom') {
    system = 'custom';
    const d = Math.max(2, Math.min(200, cfg.customThreadDiaMm));
    const p = Math.max(0.4, Math.min(25, cfg.customThreadPitchMm));
    sizeLabel = `Ø${String(r3(d))}×${String(r3(p))}`;
    base = resolveCustomThreadGeometry({
      majorDiaMm: d,
      pitchMm: p,
      starts: 1,
      hand: 'right',
      flankAngleDeg: 60,
      radialClearanceMm: 0,
    });
  } else {
    system = 'metric';
    const all = [...STANDARD_METRIC_THREAD_SIZES, ...EXTENDED_METRIC_BOLT_SIZES];
    const row = all.find((r) => r.size === cfg.threadMetricSize) ?? all[4] ?? all[0];
    if (!row) throw new Error('Metric thread table is empty.');
    sizeLabel = row.size;
    base = resolveIsoThreadGeometry(row.dMm, row.coarsePitchMm, 1, 'right', 0);
  }
  const adj = applyThreadFitToGeometry(base, fit);
  return {
    system,
    sizeLabel,
    ...(system === 'metric' || system === 'sae' ? { threadSeries: 'coarse' as const } : {}),
    fitPreset: fit.preset,
    radialClearanceMm: fit.radialClearanceMm,
    matesWithMetal: fit.matesWithMetal,
    crestTruncationMm: fit.crestTruncationMm,
    rootClearanceMm: fit.rootClearanceMm,
    firstTurnChamfer: fit.firstTurnChamfer,
    entryMode: 'chamfer',
    standard: adj.standard,
    majorDiaMm: adj.nutMajorDiaMm,
    minorDiaMm: adj.nutMinorDiaMm,
    pitchMm: adj.pitchMm,
    leadMm: adj.leadMm,
    starts: adj.starts,
    leftHand: false,
    flankAngleDeg: adj.flankAngleDeg,
    crestFlatMm: adj.crestFlatMm,
    rootFlatMm: adj.rootFlatMm,
  };
}

/** Reads per-leg hole count, grid, subtype, and optional thread parameters. */
export function resolveLegHoleConfig(v: ParametricValues, leg: 'A' | 'B'): LBracketLegHoleConfig {
  const holes = Math.max(0, Math.round(readNum(v, legKey(leg, 'Holes'), 2)));
  const rows = Math.max(1, Math.round(readNum(v, legKey(leg, 'HoleRows'), 1)));
  const holeType = resolveHoleType(readStr(v, legKey(leg, 'HoleType'), 'simple'));
  const csAnglePreset = resolveAnglePreset(readStr(v, legKey(leg, 'HoleCsAnglePreset'), '90'));
  const csCustomAngleDeg = readNum(v, legKey(leg, 'HoleCsCustomAngle'), 90);
  const effectiveCsAngleDeg = csAnglePreset === 'custom' ? csCustomAngleDeg : Number(csAnglePreset);
  const partial: Omit<LBracketLegHoleConfig, 'threadSpec'> = {
    leg,
    holes,
    rows,
    holeType,
    diaMm: readNum(v, legKey(leg, 'HoleDia'), 9.525),
    edgeOffsetMm: readNum(v, legKey(leg, 'HoleEdgeOffset'), 15),
    spacingMm: readNum(v, legKey(leg, 'HoleSpacing'), 22),
    rowSpacingMm: readNum(v, legKey(leg, 'HoleRowSpacing'), 20),
    cbDiaMm: readNum(v, legKey(leg, 'HoleCbDia'), 15),
    cbDepthMm: readNum(v, legKey(leg, 'HoleCbDepth'), 2.5),
    csDiaMm: readNum(v, legKey(leg, 'HoleCsDia'), 15),
    csAnglePreset,
    csCustomAngleDeg,
    effectiveCsAngleDeg,
    threadStandard: resolveThreadStandard(readStr(v, legKey(leg, 'HoleThreadStandard'), 'metric')),
    threadMetricSize: readStr(v, legKey(leg, 'HoleThreadMetricSize'), 'M6'),
    threadSaeSize: readStr(v, legKey(leg, 'HoleThreadSaeSize'), '1/4'),
    threadTrSize: readStr(v, legKey(leg, 'HoleThreadTrSize'), 'Tr8x8'),
    threadAcmeSize: readStr(v, legKey(leg, 'HoleThreadAcmeSize'), '1/2-10'),
    threadFit: resolveThreadFitPreset(readStr(v, legKey(leg, 'HoleThreadFit'), 'standard')),
    customThreadDiaMm: readNum(v, legKey(leg, 'HoleCustomThreadDia'), 10),
    customThreadPitchMm: readNum(v, legKey(leg, 'HoleCustomThreadPitch'), 1.5),
  };
  return holeType === 'threaded'
    ? { ...partial, threadSpec: buildLegThreadSpec(partial) }
    : partial;
}

export function effectiveLegHoleDiaMm(cfg: LBracketLegHoleConfig): number {
  if (cfg.holeType === 'threaded' && cfg.threadSpec) return cfg.threadSpec.minorDiaMm;
  return cfg.diaMm;
}

export function outerFeatureDiaMm(cfg: LBracketLegHoleConfig): number {
  if (cfg.holeType === 'counterbore' || cfg.holeType === 'counterdrill') {
    return Math.max(cfg.diaMm, cfg.cbDiaMm);
  }
  if (cfg.holeType === 'countersink') return Math.max(cfg.diaMm, cfg.csDiaMm);
  if (cfg.holeType === 'threaded' && cfg.threadSpec) return cfg.threadSpec.majorDiaMm;
  return cfg.diaMm;
}

/** Computes all `holes × rows` centers along the leg length and across bracket width. */
export function computeLegHoleGrid(
  legLenMm: number,
  widthMm: number,
  cfg: LBracketLegHoleConfig,
): readonly LBracketHolePoint[] {
  if (cfg.holes <= 0 || cfg.rows <= 0) return [];
  const pts: LBracketHolePoint[] = [];
  for (let r = 0; r < cfg.rows; r += 1) {
    const acrossMm = r3(widthMm / 2 + (r - (cfg.rows - 1) / 2) * cfg.rowSpacingMm);
    for (let c = 0; c < cfg.holes; c += 1) {
      pts.push({
        alongMm: r3(legLenMm - cfg.edgeOffsetMm - c * cfg.spacingMm),
        acrossMm,
      });
    }
  }
  return pts;
}

function validateSubtypeParams(
  legName: 'Leg A' | 'Leg B',
  thicknessMm: number,
  cfg: LBracketLegHoleConfig,
  errs: string[],
): void {
  if (cfg.holeType === 'counterbore' || cfg.holeType === 'counterdrill') {
    if (cfg.cbDiaMm <= cfg.diaMm) {
      errs.push(`${legName} ${cfg.holeType} is not wider than the hole - make it wider.`);
    }
    if (cfg.cbDepthMm <= 0 || cfg.cbDepthMm >= thicknessMm) {
      errs.push(`${legName} ${cfg.holeType} depth must be less than the wall thickness.`);
    }
  }
  if (cfg.holeType === 'countersink' && cfg.csDiaMm <= cfg.diaMm) {
    errs.push(`${legName} countersink is not wider than the hole - make it wider.`);
  }
  if (
    (cfg.holeType === 'countersink' || cfg.holeType === 'counterdrill') &&
    (!Number.isFinite(cfg.effectiveCsAngleDeg) ||
      cfg.effectiveCsAngleDeg <= 0 ||
      cfg.effectiveCsAngleDeg >= 180)
  ) {
    errs.push(`${legName} cone angle must be more than 0° and less than 180°.`);
  }
}

/** Validates leg hole count, rows, spacing, subtype dims, and computes clear-span fit message. */
export function validateLegHoleConfig(
  legName: 'Leg A' | 'Leg B',
  legLenMm: number,
  widthMm: number,
  thicknessMm: number,
  cfg: LBracketLegHoleConfig,
  unit: DisplayUnit,
): string[] {
  if (cfg.holes <= 0) return [];
  const errs: string[] = [];
  validateSubtypeParams(legName, thicknessMm, cfg, errs);
  const outerDia = outerFeatureDiaMm(cfg);
  const outerRad = outerDia * 0.5;
  const minPosAlong = thicknessMm + outerRad + MIN_EDGE_MARGIN_MM;
  const maxPosAlong = legLenMm - outerRad - MIN_EDGE_MARGIN_MM;
  const firstPos = legLenMm - cfg.edgeOffsetMm;
  const lastPos = legLenMm - cfg.edgeOffsetMm - (cfg.holes - 1) * cfg.spacingMm;
  const fmt = (mm: number) => formatParamLength(mm, unit, 2, 2);

  if (cfg.edgeOffsetMm < outerRad + MIN_EDGE_MARGIN_MM - 1e-4 || firstPos > maxPosAlong + 1e-4) {
    errs.push(
      `${legName} holes are too close to the end - move them in at least ${fmt(outerRad + MIN_EDGE_MARGIN_MM)} from the edge.`,
    );
  } else if (lastPos < minPosAlong - 1e-4) {
    const clearFromFirst = Math.max(0, firstPos - minPosAlong);
    const maxAtSpacing = Math.floor((clearFromFirst + 1e-4) / Math.max(0.5, cfg.spacingMm)) + 1;
    const neededSpan = (cfg.holes - 1) * cfg.spacingMm;
    errs.push(
      `${legName} holes run off the leg (need ${fmt(neededSpan)}, only ${fmt(clearFromFirst)} free; max ${String(Math.max(1, maxAtSpacing))} fit at this spacing). Use fewer holes, tighter spacing, or Auto-fit.`,
    );
  }

  const maxAcrossSpan = Math.max(0, widthMm - outerDia - 2 * MIN_EDGE_MARGIN_MM);
  const neededRowsSpan = (cfg.rows - 1) * cfg.rowSpacingMm;
  if (outerDia >= widthMm - 2 * MIN_EDGE_MARGIN_MM + 1e-4) {
    errs.push(
      `${legName} holes are too wide for the bracket (${fmt(outerDia)} wide, only ${fmt(Math.max(0, widthMm - 2 * MIN_EDGE_MARGIN_MM))} free) - make the bracket wider or the holes smaller.`,
    );
  } else if (cfg.rows > 1 && neededRowsSpan > maxAcrossSpan + 1e-4) {
    const maxRows = Math.floor(maxAcrossSpan / Math.max(0.5, cfg.rowSpacingMm)) + 1;
    errs.push(
      `${legName} rows of holes do not fit across the bracket (${fmt(maxAcrossSpan)} free; max ${String(Math.max(1, maxRows))} rows at this spacing) - use fewer rows or tighter spacing.`,
    );
  }
  return errs;
}

/** Computes evenly distributed offset/spacing/rowSpacing so requested count & rows fit on leg. */
export function computeAutoFitLegValues(
  values: ParametricValues,
  leg: 'A' | 'B',
): ParametricValues {
  const width = readNum(values, 'width', 50.8);
  const thickness = readNum(values, 'thickness', 6.35);
  const legLen = readNum(values, legKey(leg, ''), 101.6);
  const cfg = resolveLegHoleConfig(values, leg);
  const outerDia = outerFeatureDiaMm(cfg);
  const margin = outerDia * 0.5 + MIN_EDGE_MARGIN_MM;
  const minPos = thickness + margin;
  const maxPos = Math.max(minPos, legLen - margin);
  const clearAlong = Math.max(0, maxPos - minPos);
  const minPitch = Math.max(2, outerDia + 1);
  const maxCols = Math.max(1, Math.floor(clearAlong / minPitch) + 1);
  const cols = cfg.holes <= 0 ? 0 : Math.min(cfg.holes, maxCols);
  const rawEdge =
    cols <= 1
      ? (legLen - thickness) * 0.5 + margin * 0.25
      : Math.max(margin + 1, legLen - maxPos + 0.5);
  const nextEdge = Math.min(
    Math.floor(Math.max(2, legLen - minPos) * 100) / 100,
    Math.ceil(rawEdge * 100) / 100,
  );
  const usableSpan = Math.max(0, legLen - nextEdge - minPos);
  const nextSpacing =
    cols >= 2 ? Math.max(2, Math.floor((usableSpan / (cols - 1)) * 100) / 100) : cfg.spacingMm;
  const clearAcross = Math.max(0, width - outerDia - 2 * MIN_EDGE_MARGIN_MM);
  const maxRows = Math.max(1, Math.floor((clearAcross + 1e-4) / minPitch) + 1);
  const rows = Math.min(cfg.rows, maxRows);
  const nextRowSpacing =
    rows >= 2 ? Math.max(2, Math.floor((clearAcross / (rows - 1)) * 100) / 100) : cfg.rowSpacingMm;
  return {
    ...(cols !== cfg.holes ? { [legKey(leg, 'Holes')]: cols } : {}),
    ...(rows !== cfg.rows ? { [legKey(leg, 'HoleRows')]: rows } : {}),
    [legKey(leg, 'HoleEdgeOffset')]: nextEdge,
    ...(cols >= 2 ? { [legKey(leg, 'HoleSpacing')]: nextSpacing } : {}),
    ...(rows >= 2 ? { [legKey(leg, 'HoleRowSpacing')]: nextRowSpacing } : {}),
  };
}

/** Builds the native timeline-editable HoleFeature payload for one L-bracket leg. */
export function buildLegHoleFeaturePayload(
  leg: 'A' | 'B',
  bodyFeatureId: string,
  thicknessMm: number,
  widthMm: number,
  legLenMm: number,
  cfg: LBracketLegHoleConfig,
): Omit<HoleFeature, 'id' | 'name' | 'suppressed' | 'kind'> {
  const grid = computeLegHoleGrid(legLenMm, widthMm, cfg);
  const facePlane =
    leg === 'A'
      ? {
          originMm: { x: 0, y: r3(thicknessMm), z: 0 },
          normal: { x: 0, y: 1, z: 0 },
          xAxis: { x: 1, y: 0, z: 0 },
        }
      : {
          originMm: { x: r3(thicknessMm), y: 0, z: 0 },
          normal: { x: 1, y: 0, z: 0 },
          xAxis: { x: 0, y: 1, z: 0 },
        };
  const pointsMm = grid.map((pt) => ({
    x: pt.alongMm,
    y: leg === 'A' ? -pt.acrossMm : pt.acrossMm,
  }));
  const diameterMm = r3(effectiveLegHoleDiaMm(cfg));
  return {
    face: {
      kind: 'face',
      featureId: bodyFeatureId,
      role: leg === 'A' ? 'param-leg-a-inner' : 'param-leg-b-inner',
    },
    facePlane,
    pointsMm,
    holeType: cfg.holeType,
    diameterMm,
    depth: 'through',
    ...(cfg.holeType === 'counterbore' || cfg.holeType === 'counterdrill'
      ? { counterboreDiameterMm: r3(cfg.cbDiaMm), counterboreDepthMm: r3(cfg.cbDepthMm) }
      : {}),
    ...(cfg.holeType === 'countersink'
      ? {
          countersinkDiameterMm: r3(cfg.csDiaMm),
          countersinkAngleDeg: r3(cfg.effectiveCsAngleDeg),
        }
      : cfg.holeType === 'counterdrill'
        ? { countersinkAngleDeg: r3(cfg.effectiveCsAngleDeg) }
        : {}),
    ...(cfg.holeType === 'threaded' && cfg.threadSpec ? { threadSpec: cfg.threadSpec } : {}),
  };
}

export function formatLegHoleTypeShort(cfg: LBracketLegHoleConfig): string {
  switch (cfg.holeType) {
    case 'simple':
      return '';
    case 'counterbore':
      return "C'bore";
    case 'countersink':
      return `C'sink ${String(Math.round(cfg.effectiveCsAngleDeg))}°`;
    case 'counterdrill':
      return `C'drill ${String(Math.round(cfg.effectiveCsAngleDeg))}°`;
    case 'threaded':
      return `Tapped ${cfg.threadSpec?.sizeLabel ?? cfg.threadMetricSize}`;
  }
}
