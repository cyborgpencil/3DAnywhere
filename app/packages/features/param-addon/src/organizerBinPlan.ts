import type { ParametricRectBuildSpec, ParametricValues } from '@3da/core';
import type { ParametricPlanResult } from './buildParametricPlan';
import { RuggedPlanBuilder, type PlanMeta } from './ruggedBoxBuilder';
import { r3 } from './ruggedBoxDims';

export type OrganizerBottomStyle = 'flat' | 'rounded';

export type OrganizerBinDims = {
  readonly L: number;
  readonly W: number;
  readonly H: number;
  readonly t_wall: number;
  readonly t_floor: number;
  readonly cols: number;
  readonly rows: number;
  readonly t_div: number;
  readonly bottomStyle: OrganizerBottomStyle;
  readonly bottomRadius: number;
  readonly insideFilletRadius: number;
};

const round2 = (n: number): number => Math.round(n * 100) / 100;
const POS = 'positive' as const;
const NEG = 'negative' as const;
const LOFT_ANGLES_DEG = [0, 30, 60, 90] as const;

function numField(raw: ParametricValues, key: string, fallback: number): number {
  const v = raw[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

/** Reads Organizer Bin dimensions cleanly; legacy bins without `bottomStyle` default to `flat`. */
export function readOrganizerBinDims(raw: ParametricValues): OrganizerBinDims {
  const style = raw.bottomStyle === 'rounded' ? 'rounded' : 'flat';
  return {
    L: numField(raw, 'L', 120),
    W: numField(raw, 'W', 80),
    H: numField(raw, 'H', 35),
    t_wall: numField(raw, 't_wall', 2.4),
    t_floor: numField(raw, 't_floor', 2.0),
    cols: Math.max(1, Math.round(numField(raw, 'cols', 3))),
    rows: Math.max(1, Math.round(numField(raw, 'rows', 2))),
    t_div: numField(raw, 't_div', 1.8),
    bottomStyle: style,
    bottomRadius: numField(raw, 'bottomRadius', 3.0),
    insideFilletRadius: Math.max(0, numField(raw, 'insideFilletRadius', 3.0)),
  };
}

function validateRoundedBottom(
  d: OrganizerBinDims,
  cellW: number,
  cellH: number,
  errors: string[],
): void {
  const rOut = d.bottomRadius;
  const rIn = d.insideFilletRadius;
  if (rOut < 0.8 || rOut > d.H - 2 || rOut > Math.min(d.L, d.W) * 0.25) {
    errors.push('Bottom radius must be at least 0.8 mm and leave room for bin walls and base.');
  }
  if (rIn > 0) {
    if (d.t_floor + rIn > d.H - 1) {
      errors.push('Floor thickness plus inside floor radius must stay below bin height.');
    }
    if (rIn > Math.min(cellW, cellH) * 0.42) {
      errors.push('Inside floor radius is too large for the compartment size.');
    }
  }
  const dy = Math.max(0, rOut - d.t_floor);
  const outerInsetAtFloor =
    dy <= 0 || rOut <= 0 ? 0 : rOut - Math.sqrt(Math.max(0, rOut * rOut - dy * dy));
  const minCornerWall = Math.min(d.t_wall * 0.6, 1.0);
  if (d.t_wall + rIn - outerInsetAtFloor < minCornerWall) {
    errors.push(
      'Rounded bottom undercuts outer wall thickness: reduce Bottom radius or increase Outer wall / Floor / Inside floor radius.',
    );
  }
}

export function validateOrganizerBinDims(d: OrganizerBinDims): readonly string[] {
  const cellW = (d.L - 2 * d.t_wall - (d.cols - 1) * d.t_div) / d.cols;
  const cellH = (d.W - 2 * d.t_wall - (d.rows - 1) * d.t_div) / d.rows;
  const errors: string[] = [];
  if (cellW < 3 || cellH < 3) errors.push('Divider compartments are narrower than 3 mm.');
  if (d.t_floor >= d.H - 1) {
    errors.push('Floor thickness must be at least 1 mm less than bin height.');
  }
  if (d.bottomStyle === 'rounded') validateRoundedBottom(d, cellW, cellH, errors);
  return errors;
}

function makeCompartmentRects(
  outer: ParametricRectBuildSpec,
  d: OrganizerBinDims,
): readonly ParametricRectBuildSpec[] {
  const cellW = (outer.w - 2 * d.t_wall - (d.cols - 1) * d.t_div) / d.cols;
  const cellH = (outer.h - 2 * d.t_wall - (d.rows - 1) * d.t_div) / d.rows;
  const rects: ParametricRectBuildSpec[] = [];
  for (let c = 0; c < d.cols; c += 1) {
    for (let r = 0; r < d.rows; r += 1) {
      rects.push({
        x: r3(outer.x + d.t_wall + c * (cellW + d.t_div)),
        y: r3(outer.y + d.t_wall + r * (cellH + d.t_div)),
        w: r3(cellW),
        h: r3(cellH),
      });
    }
  }
  return rects;
}

function insetRect(rect: ParametricRectBuildSpec, inset: number): ParametricRectBuildSpec {
  const safeInset = Math.max(0, inset);
  return {
    x: r3(rect.x + safeInset),
    y: r3(rect.y + safeInset),
    w: r3(Math.max(0.4, rect.w - 2 * safeInset)),
    h: r3(Math.max(0.4, rect.h - 2 * safeInset)),
  };
}

function buildQuarterArcLoft(
  b: RuggedPlanBuilder,
  opts: {
    readonly name: string;
    readonly op: 'new' | 'cut';
    readonly baseRect: ParametricRectBuildSpec;
    readonly zBase: number;
    readonly radius: number;
    readonly topOverlap?: number | undefined;
  },
): void {
  const sections = LOFT_ANGLES_DEG.map((deg, idx) => {
    const rad = (deg * Math.PI) / 180;
    const zOffset =
      idx === 3 ? opts.radius + (opts.topOverlap ?? 0) : opts.radius * (1 - Math.cos(rad));
    const z = r3(opts.zBase + zOffset);
    const inset = idx === 3 ? 0 : opts.radius * (1 - Math.sin(rad));
    const planeId = z > 0 ? b.plane('XY', z, `${opts.name} Z${String(z)}`) : undefined;
    return {
      name: `${opts.name} Sec ${String(idx + 1)}`,
      base: 'XY' as const,
      ...(planeId ? { planeId } : {}),
      rects: [insetRect(opts.baseRect, inset)],
    };
  });
  const [pA, mid1, mid2, pB] = sections;
  if (!pA || !mid1 || !mid2 || !pB) return;
  b.loftStep({
    body: 'bin',
    name: opts.name,
    op: opts.op,
    ruled: false,
    profileA: pA,
    midProfiles: [mid1, mid2],
    profileB: pB,
  });
}

function appendRoundedBinFeatures(
  b: RuggedPlanBuilder,
  d: OrganizerBinDims,
  outer: ParametricRectBuildSpec,
  pockets: readonly ParametricRectBuildSpec[],
): void {
  const rOut = d.bottomRadius;
  buildQuarterArcLoft(b, {
    name: 'Bin Rounded Bottom',
    op: 'new',
    baseRect: outer,
    zBase: 0,
    radius: rOut,
  });
  const ovWall = r3(Math.min(0.3, rOut * 0.25));
  const wallStartZ = r3(Math.max(0.05, rOut - ovWall));
  b.step({
    body: 'bin',
    name: 'Bin Upper Wall',
    op: 'add',
    base: 'XY',
    planeId: b.plane('XY', wallStartZ, 'Bin wall blend'),
    rects: [outer],
    distance: r3(d.H - wallStartZ),
    direction: POS,
  });

  if (d.insideFilletRadius <= 0) {
    b.step({
      body: 'bin',
      name: 'Bin Pockets Cut',
      op: 'cut',
      base: 'XY',
      planeId: b.plane('XY', r3(d.H + 0.5), 'Bin top cut'),
      rects: pockets,
      distance: r3(d.H - d.t_floor + 0.5),
      direction: NEG,
    });
    return;
  }

  const rIn = d.insideFilletRadius;
  const ovCut = r3(Math.min(0.25, rIn * 0.2));
  const upperStopZ = r3(d.t_floor + rIn - ovCut);
  b.step({
    body: 'bin',
    name: 'Bin Pockets Upper Cut',
    op: 'cut',
    base: 'XY',
    planeId: b.plane('XY', r3(d.H + 0.5), 'Bin top cut'),
    rects: pockets,
    distance: r3(d.H + 0.5 - upperStopZ),
    direction: NEG,
  });
  pockets.forEach((pocket, idx) => {
    buildQuarterArcLoft(b, {
      name: `Pocket ${String(idx + 1)} Scoop Floor`,
      op: 'cut',
      baseRect: pocket,
      zBase: d.t_floor,
      radius: rIn,
      topOverlap: ovCut,
    });
  });
}

/** Builds the Feature plan for Flat or Rounded-bottom Parametric Organizer Bins. */
export function buildOrganizerBinPlan(
  rawValues: ParametricValues,
  meta: PlanMeta,
): ParametricPlanResult {
  const d = readOrganizerBinDims(rawValues);
  const errors = validateOrganizerBinDims(d);
  if (errors.length > 0) {
    return { valid: false, errors, warnings: [], summaryLines: [], input: null };
  }
  const outer: ParametricRectBuildSpec = {
    x: round2(-d.L / 2),
    y: round2(-d.W / 2),
    w: r3(d.L),
    h: r3(d.W),
  };
  const pockets = makeCompartmentRects(outer, d);
  const b = new RuggedPlanBuilder(meta.idGen);

  if (d.bottomStyle === 'flat') {
    b.step({
      body: 'bin',
      name: 'Organizer Bin',
      op: 'new',
      base: 'XY',
      rects: [outer],
      distance: r3(d.H),
      direction: POS,
    });
    b.step({
      body: 'bin',
      name: 'Bin Pockets Cut',
      op: 'cut',
      base: 'XY',
      planeId: b.plane('XY', r3(d.H), 'Bin Top'),
      rects: pockets,
      distance: round2(d.H - d.t_floor),
      direction: NEG,
    });
  } else {
    appendRoundedBinFeatures(b, d, outer, pockets);
  }

  const cellW = (d.L - 2 * d.t_wall - (d.cols - 1) * d.t_div) / d.cols;
  const cellH = (d.W - 2 * d.t_wall - (d.rows - 1) * d.t_div) / d.rows;
  const bottomDesc =
    d.bottomStyle === 'rounded'
      ? `Bottom: Rounded (outer R ${String(d.bottomRadius)} mm, inside R ${String(d.insideFilletRadius)} mm)`
      : 'Bottom: Flat (square)';
  const warnings = d.L > 256 || d.W > 256 ? ['Bin exceeds 256 × 256 mm build plate.'] : [];
  return {
    valid: true,
    errors: [],
    warnings,
    summaryLines: [
      `Bin: ${String(d.L)} × ${String(d.W)} × ${String(d.H)} mm (${String(d.cols)}×${String(d.rows)} grid, cell ${String(round2(cellW))} × ${String(round2(cellH))} mm)`,
      bottomDesc,
      'Lay flat for 3D print: ON by default on STL/3MF export',
    ],
    input: {
      instanceId: meta.instanceId,
      definitionId: meta.definitionId,
      name: meta.name,
      componentId: meta.componentId,
      values: meta.values,
      updatedAt: Date.now(),
      planes: b.planes,
      sketches: b.sketches,
      features: b.features,
    },
  };
}
