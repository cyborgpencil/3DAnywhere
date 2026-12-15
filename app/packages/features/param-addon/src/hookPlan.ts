import type {
  DisplayUnit,
  ParametricContourBuildSpec,
  ParametricContourPoint,
  ParametricContourSegment,
  ParametricValues,
} from '@3da/core';
import type { ParametricPlanResult } from './buildParametricPlan';
import { buildRoundHookPlan } from './hookRoundPlan';
import { formatParamLength } from './paramUnits';
import { RuggedPlanBuilder, type PlanMeta } from './ruggedBoxBuilder';
import { r3 } from './ruggedBoxDims';

export type HookStockShape = 'flat' | 'round';
export type HookTipStyle = 'round' | 'flat';

export type HookEndSpec = {
  readonly radius: number;
  readonly opening: number;
  readonly sweepDeg: number;
  readonly tipStyle: HookTipStyle;
  readonly tipLength: number;
};

export type HookDims = {
  readonly stockShape: HookStockShape;
  readonly stockThickness: number;
  readonly stockWidth: number;
  readonly centerLength: number;
  readonly edgeFillet: number;
  readonly endA: HookEndSpec;
  readonly endB: HookEndSpec;
};

type PointTransform = (pt: ParametricContourPoint) => ParametricContourPoint;

const MIN_SHANK_CLEARANCE_MM = 0.6;
const MAX_SUB_ARC_RAD = Math.PI / 2 - 1e-4;
const MAX_EFFECTIVE_SWEEP_DEG = 245;

function num(v: ParametricValues, key: string, dflt: number): number {
  const raw = v[key];
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : dflt;
}

function readTipStyle(v: ParametricValues, key: string): HookTipStyle {
  return v[key] === 'flat' ? 'flat' : 'round';
}

/** Extracts typed hook parameters from loose parametric map values. */
export function readHookDims(v: ParametricValues): HookDims {
  return {
    stockShape: v['stockShape'] === 'round' ? 'round' : 'flat',
    stockThickness: num(v, 'stockThickness', 6),
    stockWidth: num(v, 'stockWidth', 12),
    centerLength: num(v, 'centerLength', 80),
    edgeFillet: num(v, 'edgeFillet', 1),
    endA: {
      radius: num(v, 'endARadius', 12),
      opening: num(v, 'endAOpening', 10),
      sweepDeg: num(v, 'endASweepDeg', 180),
      tipStyle: readTipStyle(v, 'endATipStyle'),
      tipLength: num(v, 'endATipLength', 4),
    },
    endB: {
      radius: num(v, 'endBRadius', 12),
      opening: num(v, 'endBOpening', 10),
      sweepDeg: num(v, 'endBSweepDeg', 180),
      tipStyle: readTipStyle(v, 'endBTipStyle'),
      tipLength: num(v, 'endBTipLength', 4),
    },
  };
}

function validateEndSpec(end: HookEndSpec, label: string, errs: string[]): void {
  if (!Number.isFinite(end.radius) || end.radius < 3) errs.push(`${label} radius must be >= 3 mm.`);
  if (!Number.isFinite(end.opening) || end.opening < 2) {
    errs.push(`${label} opening must be >= 2 mm.`);
  }
  if (!Number.isFinite(end.sweepDeg) || end.sweepDeg < 45 || end.sweepDeg > 240) {
    errs.push(`${label} sweep must be between 45 and 240 deg.`);
  }
  if (!Number.isFinite(end.tipLength) || end.tipLength < 0) {
    errs.push(`${label} tip length must be >= 0.`);
  }
}

/** Validates hook dimensions for printable, non-self-intersecting geometry. */
export function validateHookDims(d: HookDims): string[] {
  const errs: string[] = [];
  if (!Number.isFinite(d.stockThickness) || d.stockThickness < 2) {
    errs.push(
      d.stockShape === 'round'
        ? 'Wire diameter must be >= 2 mm.'
        : 'Bar thickness must be >= 2 mm.',
    );
  }
  if (d.stockShape === 'flat') {
    if (!Number.isFinite(d.stockWidth) || d.stockWidth < 3) {
      errs.push('Bar width must be >= 3 mm.');
    }
    if (!Number.isFinite(d.edgeFillet) || d.edgeFillet < 0) {
      errs.push('Tip corner fillet must be >= 0.');
    }
  }
  if (!Number.isFinite(d.centerLength) || d.centerLength < 20) {
    errs.push('Center spine length must be >= 20 mm.');
  }
  validateEndSpec(d.endA, 'End A', errs);
  validateEndSpec(d.endB, 'End B', errs);
  return errs;
}

function ptDist(a: ParametricContourPoint, b: ParametricContourPoint): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function circlePt(cx: number, cy: number, r: number, a: number): ParametricContourPoint {
  return { x: r3(cx + r * Math.cos(a)), y: r3(cy + r * Math.sin(a)) };
}

export function pushLine(
  segs: ParametricContourSegment[],
  cur: ParametricContourPoint,
  toRaw: ParametricContourPoint,
  xf: PointTransform,
): ParametricContourPoint {
  const to = xf(toRaw);
  if (ptDist(cur, to) > 1e-4) segs.push({ kind: 'line', to });
  return to;
}

export function pushArcRange(
  segs: ParametricContourSegment[],
  cur: ParametricContourPoint,
  cx: number,
  cy: number,
  r: number,
  a0: number,
  a1: number,
  xf: PointTransform,
): ParametricContourPoint {
  const total = a1 - a0;
  if (Math.abs(total) < 1e-5) return cur;
  const count = Math.max(1, Math.ceil(Math.abs(total) / MAX_SUB_ARC_RAD));
  let head = cur;
  for (let i = 0; i < count; i += 1) {
    const t0 = a0 + (total * i) / count;
    const t1 = a0 + (total * (i + 1)) / count;
    const tm = (t0 + t1) * 0.5;
    const to = xf(circlePt(cx, cy, r, t1));
    const mid = xf(circlePt(cx, cy, r, tm));
    if (ptDist(head, to) > 1e-4) {
      segs.push({ kind: 'arc', to, mid });
      head = to;
    }
  }
  return head;
}

export type ResolvedEndKinematics = {
  readonly tipStyle: HookTipStyle;
  readonly alphaRad: number;
  readonly flatBridge: number;
  readonly c1x: number;
  readonly c2x: number;
  readonly cy: number;
  readonly rIn: number;
  readonly rOut: number;
  readonly ux: number;
  readonly uy: number;
  readonly nxOut: number;
  readonly nyOut: number;
  readonly tipLen: number;
};

export function resolveEndKinematics(
  end: HookEndSpec,
  halfH: number,
  halfT: number,
): ResolvedEndKinematics {
  const rIn = end.radius;
  const rOut = rIn + halfT * 2;
  const rMid = rIn + halfT;
  const baseRad = (end.sweepDeg * Math.PI) / 180;
  const natGap = rIn * (1 - Math.cos(baseRad));
  let flatBridge = 0;
  let alphaDeg = end.sweepDeg;

  if (end.sweepDeg > 90) {
    if (end.opening > natGap) {
      flatBridge = end.opening - natGap;
    } else if (end.opening < natGap && natGap > 1e-3) {
      const pinchRatio = Math.min(1, Math.max(0, (natGap - end.opening) / natGap));
      alphaDeg = Math.min(MAX_EFFECTIVE_SWEEP_DEG, end.sweepDeg + pinchRatio * 35);
    }
  }

  const alphaRad = (alphaDeg * Math.PI) / 180;
  const c1x = -rMid;
  const c2x = c1x - flatBridge;
  const cy = halfH;
  const ux = -Math.sin(alphaRad);
  const uy = Math.cos(alphaRad);
  const nxOut = Math.cos(alphaRad);
  const nyOut = Math.sin(alphaRad);

  let tipLen = end.tipLength;
  if (ux > 1e-5) {
    const pArcX = c2x + rMid * Math.cos(alphaRad);
    const iArcX = c2x + rIn * Math.cos(alphaRad);
    const maxAllowedX = -halfT - MIN_SHANK_CLEARANCE_MM;
    const capClearanceX = end.tipStyle === 'round' ? pArcX + halfT : iArcX;
    const maxTip = (maxAllowedX - capClearanceX) / ux;
    tipLen = Math.max(0, Math.min(tipLen, maxTip));
  }

  return {
    tipStyle: end.tipStyle,
    alphaRad,
    flatBridge,
    c1x,
    c2x,
    cy,
    rIn,
    rOut,
    ux,
    uy,
    nxOut,
    nyOut,
    tipLen,
  };
}

function appendTipCap(
  segs: ParametricContourSegment[],
  cur: ParametricContourPoint,
  k: ResolvedEndKinematics,
  halfT: number,
  edgeFillet: number,
  xf: PointTransform,
): ParametricContourPoint {
  let head = cur;
  const pArc = {
    x: k.c2x + (k.rIn + halfT) * k.nxOut,
    y: k.cy + (k.rIn + halfT) * k.nyOut,
  };
  const pTip = { x: pArc.x + k.tipLen * k.ux, y: pArc.y + k.tipLen * k.uy };

  if (k.tipStyle === 'round') {
    const oTip = { x: pTip.x + halfT * k.nxOut, y: pTip.y + halfT * k.nyOut };
    head = pushLine(segs, head, oTip, xf);
    const capA0 = Math.atan2(k.nyOut, k.nxOut);
    return pushArcRange(segs, head, pTip.x, pTip.y, halfT, capA0, capA0 + Math.PI, xf);
  }

  const rFillet = edgeFillet > 0.15 ? Math.min(edgeFillet, halfT * 0.85, k.tipLen * 0.85) : 0;
  const oTip = { x: pTip.x + halfT * k.nxOut, y: pTip.y + halfT * k.nyOut };
  const iTip = { x: pTip.x - halfT * k.nxOut, y: pTip.y - halfT * k.nyOut };
  if (rFillet <= 0.1) {
    head = pushLine(segs, head, oTip, xf);
    return pushLine(segs, head, iTip, xf);
  }

  const oFilletStart = { x: oTip.x - rFillet * k.ux, y: oTip.y - rFillet * k.uy };
  const cOut = { x: oFilletStart.x - rFillet * k.nxOut, y: oFilletStart.y - rFillet * k.nyOut };
  const cIn = {
    x: cOut.x - 2 * (halfT - rFillet) * k.nxOut,
    y: cOut.y - 2 * (halfT - rFillet) * k.nyOut,
  };
  const iFilletEnd = {
    x: iTip.x - rFillet * k.ux,
    y: iTip.y - rFillet * k.uy,
  };
  const baseA = Math.atan2(k.nyOut, k.nxOut);
  const tipDirA = baseA + Math.PI / 2;

  head = pushLine(segs, head, oFilletStart, xf);
  head = pushArcRange(segs, head, cOut.x, cOut.y, rFillet, baseA, tipDirA, xf);
  head = pushLine(segs, head, { x: iTip.x + rFillet * k.nxOut, y: iTip.y + rFillet * k.nyOut }, xf);
  head = pushArcRange(segs, head, cIn.x, cIn.y, rFillet, tipDirA, baseA + Math.PI, xf);
  return pushLine(segs, head, iFilletEnd, xf);
}

function appendHookEnd(
  segs: ParametricContourSegment[],
  startRaw: ParametricContourPoint,
  end: HookEndSpec,
  halfH: number,
  halfT: number,
  edgeFillet: number,
  xf: PointTransform,
): ParametricContourPoint {
  const k = resolveEndKinematics(end, halfH, halfT);
  let head = xf(startRaw);
  const splitRad = Math.min(k.alphaRad, Math.PI / 2);

  head = pushArcRange(segs, head, k.c1x, k.cy, k.rOut, 0, splitRad, xf);
  if (k.flatBridge > 1e-4) {
    head = pushLine(segs, head, { x: k.c2x, y: k.cy + k.rOut }, xf);
  }
  if (k.alphaRad > Math.PI / 2) {
    head = pushArcRange(segs, head, k.c2x, k.cy, k.rOut, Math.PI / 2, k.alphaRad, xf);
  }

  head = appendTipCap(segs, head, k, halfT, edgeFillet, xf);

  const iArcEnd = circlePt(k.c2x, k.cy, k.rIn, k.alphaRad);
  head = pushLine(segs, head, iArcEnd, xf);
  if (k.alphaRad > Math.PI / 2) {
    head = pushArcRange(segs, head, k.c2x, k.cy, k.rIn, k.alphaRad, Math.PI / 2, xf);
  }
  if (k.flatBridge > 1e-4) {
    head = pushLine(segs, head, { x: k.c1x, y: k.cy + k.rIn }, xf);
  }
  return pushArcRange(segs, head, k.c1x, k.cy, k.rIn, splitRad, 0, xf);
}

/** Builds the closed CCW XY planar contour for a flat-stock S-Hook or J-Hook. */
export function buildHookContour(d: HookDims): ParametricContourBuildSpec {
  const halfH = r3(d.centerLength / 2);
  const halfT = r3(d.stockThickness / 2);
  const segs: ParametricContourSegment[] = [];
  const idXf: PointTransform = (p) => ({ x: r3(p.x), y: r3(p.y) });
  const rot180Xf: PointTransform = (p) => ({ x: r3(-p.x), y: r3(-p.y) });

  const start: ParametricContourPoint = { x: halfT, y: -halfH };
  const topOuterStart: ParametricContourPoint = { x: halfT, y: halfH };
  pushLine(segs, start, topOuterStart, idXf);

  const endABack = appendHookEnd(segs, topOuterStart, d.endA, halfH, halfT, d.edgeFillet, idXf);
  pushLine(segs, endABack, { x: -halfT, y: -halfH }, idXf);
  const endBBack = appendHookEnd(segs, topOuterStart, d.endB, halfH, halfT, d.edgeFillet, rot180Xf);
  pushLine(segs, endBBack, start, idXf);

  return { start, segments: segs };
}

/** Builds a single-body parametric hook plan (flat extrusion or round wire sweep). */
export function buildHookPlan(
  v: ParametricValues,
  meta: PlanMeta,
  displayUnit: DisplayUnit = 'mm',
): ParametricPlanResult {
  const d = readHookDims(v);
  const errs = validateHookDims(d);
  if (errs.length > 0) {
    return { valid: false, errors: errs, warnings: [], summaryLines: [], input: null };
  }
  if (d.stockShape === 'round') {
    return buildRoundHookPlan(d, meta, displayUnit);
  }

  const contour = buildHookContour(d);
  const b = new RuggedPlanBuilder(meta.idGen);
  b.step({
    body: 'hook',
    name: 'Hook Body',
    op: 'new',
    base: 'XY',
    contours: [contour],
    distance: r3(d.stockWidth),
    direction: 'positive',
  });

  const f = (mm: number) => formatParamLength(mm, displayUnit, 3, 3);
  const suffix = d.endB.sweepDeg <= 105 ? 'J-style' : 'S-style';
  return {
    valid: true,
    errors: [],
    warnings: [],
    summaryLines: [
      `1 body (flat ${suffix} hook): ${f(d.stockThickness)} x ${f(d.stockWidth)} bar, spine ${f(d.centerLength)}`,
      `End A ${f(d.endA.radius)} / ${String(d.endA.sweepDeg)} deg · End B ${f(d.endB.radius)} / ${String(d.endB.sweepDeg)} deg`,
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
