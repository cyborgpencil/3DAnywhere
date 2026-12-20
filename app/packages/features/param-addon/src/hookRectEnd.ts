import type { ParametricContourPoint, ParametricContourSegment } from '@3da/core';
import {
  pushArcRange,
  pushLine,
  type HookEndSpec,
  type PointTransform,
  type TipFrameKinematics,
} from './hookPlan';
import { appendTipCapFromFrame } from './hookValidation';
import { r3 } from './ruggedBoxDims';

export type HookEndShape = 'round' | 'square' | 'rectangle';

export type ResolvedSquareRectDims = {
  readonly width: number;
  readonly depth: number;
  readonly cornerRadius: number;
};

export type SquareRectKinematics = {
  readonly width: number;
  readonly depth: number;
  readonly rIn: number;
  readonly t2: number;
  readonly turnAngle: number;
  readonly c1x: number;
  readonly c1y: number;
  readonly c2x: number;
  readonly c2y: number;
  readonly p1: ParametricContourPoint;
  readonly p2: ParametricContourPoint;
  readonly p3Base: ParametricContourPoint;
  readonly p3In: ParametricContourPoint;
  readonly pTip: ParametricContourPoint;
  readonly pArc: ParametricContourPoint;
  readonly ux: number;
  readonly uy: number;
  readonly nxOut: number;
  readonly nyOut: number;
  readonly frontLen: number;
  readonly tipLen: number;
};

const MIN_SHANK_CLEARANCE_MM = 0.6;
const MIN_TURN_DEG = 30;
const MAX_TURN_DEG = 150;
const MIN_WIRE_FILLET_EXTRA_MM = 0.25;

function wrapPosAngle(rad: number): number {
  const twoPi = Math.PI * 2;
  const v = rad % twoPi;
  return v < 0 ? v + twoPi : v;
}

/** Resolves effective inner width, inner depth, and inside corner radius for square/rectangle ends. */
export function resolveSquareRectDims(end: HookEndSpec): ResolvedSquareRectDims {
  if (end.shape === 'square') {
    return {
      width: end.innerSize,
      depth: end.innerSize,
      cornerRadius: end.cornerRadius,
    };
  }
  return {
    width: end.rectWidth,
    depth: end.rectDepth,
    cornerRadius: end.cornerRadius,
  };
}

/** Computes canonical End A (Left -X) 2D kinematics for a three-sided square/rectangle hook end. */
export function resolveSquareRectKinematics(
  end: HookEndSpec,
  halfH: number,
  halfT: number,
): SquareRectKinematics {
  const { width, depth, cornerRadius } = resolveSquareRectDims(end);
  const p1: ParametricContourPoint = { x: -halfT, y: halfH + depth };
  const p2: ParametricContourPoint = { x: -halfT - width, y: halfH + depth };
  const p3Base: ParametricContourPoint = { x: -halfT - end.opening, y: halfH };

  const dx = p3Base.x - p2.x;
  const dy = p3Base.y - p2.y;
  const frontLen = Math.hypot(dx, dy) || 1e-6;
  const ux = dx / frontLen;
  const uy = dy / frontLen;
  const nxOut = uy;
  const nyOut = -ux;

  const turnAngle = wrapPosAngle(Math.atan2(uy, ux) - Math.PI);
  const tanHalf = Math.tan(turnAngle * 0.5);
  const rIn = Math.max(0, cornerRadius);
  const t2 = rIn * tanHalf;

  const c1x = p1.x - rIn;
  const c1y = p1.y - rIn;
  const c2x = p2.x + t2;
  const c2y = p2.y - rIn;

  const tipLen = Math.max(0, end.tipLength);
  const p3In: ParametricContourPoint = {
    x: p3Base.x + tipLen * ux,
    y: p3Base.y + tipLen * uy,
  };
  const pArc: ParametricContourPoint = {
    x: p3Base.x + halfT * nxOut,
    y: p3Base.y + halfT * nyOut,
  };
  const pTip: ParametricContourPoint = {
    x: p3In.x + halfT * nxOut,
    y: p3In.y + halfT * nyOut,
  };

  return {
    width,
    depth,
    rIn,
    t2,
    turnAngle,
    c1x,
    c1y,
    c2x,
    c2y,
    p1,
    p2,
    p3Base,
    p3In,
    pTip,
    pArc,
    ux,
    uy,
    nxOut,
    nyOut,
    frontLen,
    tipLen,
  };
}

/** Validates a square or rectangle hook end for printable, non-self-intersecting geometry. */
export function validateSquareRectEnd(
  end: HookEndSpec,
  halfH: number,
  halfT: number,
  label: string,
  errs: string[],
): void {
  const { width, depth, cornerRadius } = resolveSquareRectDims(end);
  if (!Number.isFinite(end.angleDeg) || end.angleDeg < 0 || end.angleDeg > 360) {
    errs.push(`${label} angle must be 0..360 deg.`);
  }
  if (end.shape === 'square') {
    if (!Number.isFinite(width) || width < 4) errs.push(`${label} inner size >= 4 mm.`);
  } else {
    if (!Number.isFinite(width) || width < 4) errs.push(`${label} inner width >= 4 mm.`);
    if (!Number.isFinite(depth) || depth < 4) errs.push(`${label} inner depth >= 4 mm.`);
  }
  if (!Number.isFinite(end.opening) || end.opening < 2) errs.push(`${label} opening >= 2 mm.`);
  if (!Number.isFinite(end.tipLength) || end.tipLength < 0) errs.push(`${label} tip length >= 0.`);

  const maxR = Math.max(0, Math.min(width, depth) * 0.5);
  if (!Number.isFinite(cornerRadius) || cornerRadius < 0 || cornerRadius > maxR + 1e-4) {
    errs.push(
      `${label} corner radius must be 0..${String(r3(maxR))} mm (half the smaller inner side).`,
    );
  }
  if (
    errs.length > 0 &&
    (width < 4 || depth < 4 || end.opening < 2 || cornerRadius > maxR + 1e-4)
  ) {
    return;
  }

  const k = resolveSquareRectKinematics(end, halfH, halfT);
  const turnDeg = (k.turnAngle * 180) / Math.PI;
  if (turnDeg < MIN_TURN_DEG || turnDeg > MAX_TURN_DEG) {
    errs.push(`${label} mouth opening is too extreme for inner width and depth.`);
    return;
  }
  if (k.rIn + k.t2 > k.width + 1e-4 || k.t2 > k.frontLen - 0.1) {
    errs.push(`${label} corner radius does not fit along the inner sides.`);
  }
  const rightmostX = end.tipStyle === 'round' ? k.pTip.x + halfT : Math.max(k.p3In.x, k.p3Base.x);
  const maxAllowedX = -halfT - MIN_SHANK_CLEARANCE_MM;
  if (rightmostX > maxAllowedX || k.p3Base.x > maxAllowedX) {
    errs.push(
      `${label} mouth opening and return lip would intersect the center spine; increase mouth opening or shorten tip length.`,
    );
  }
}

/** Returns the lowest Y reached by canonical End A's tip cap (for same-side C-hook collision checks). */
export function computeSquareRectTipMinY(end: HookEndSpec, halfH: number, halfT: number): number {
  const k = resolveSquareRectKinematics(end, halfH, halfT);
  if (end.tipStyle === 'round') {
    return k.pTip.y - halfT;
  }
  const p3OutY = k.p3In.y + 2 * halfT * k.nyOut;
  return Math.min(k.p3In.y, p3OutY);
}

/** Appends a flat-stock square or rectangle hook end in strict CCW winding. */
export function appendSquareRectHookEnd(
  segs: ParametricContourSegment[],
  startRaw: ParametricContourPoint,
  end: HookEndSpec,
  halfH: number,
  halfT: number,
  edgeFillet: number,
  xf: PointTransform,
): ParametricContourPoint {
  const k = resolveSquareRectKinematics(end, halfH, halfT);
  const rOut = k.rIn + 2 * halfT;
  const tanHalf = Math.tan(k.turnAngle * 0.5);
  const aTop = Math.PI * 0.5;
  const aFront = aTop + k.turnAngle;
  let head = xf(startRaw);

  if (k.rIn > 1e-3) {
    head = pushLine(segs, head, { x: halfT, y: k.c1y }, xf);
    head = pushArcRange(segs, head, k.c1x, k.c1y, rOut, 0, aTop, xf);
    head = pushLine(segs, head, { x: k.c2x, y: k.p2.y + 2 * halfT }, xf);
    head = pushArcRange(segs, head, k.c2x, k.c2y, rOut, aTop, aFront, xf);
  } else {
    head = pushLine(segs, head, { x: halfT, y: k.p1.y + 2 * halfT }, xf);
    head = pushLine(segs, head, { x: k.p2.x - 2 * halfT * tanHalf, y: k.p2.y + 2 * halfT }, xf);
  }

  const tipFrame: TipFrameKinematics = {
    tipStyle: end.tipStyle,
    ux: k.ux,
    uy: k.uy,
    nxOut: k.nxOut,
    nyOut: k.nyOut,
    tipLen: k.tipLen,
    pArc: k.pArc,
  };
  head = appendTipCapFromFrame(segs, head, tipFrame, halfT, edgeFillet, xf);
  head = pushLine(segs, head, k.p3Base, xf);

  if (k.rIn > 1e-3) {
    const t2FrontIn = { x: k.c2x + k.rIn * k.nxOut, y: k.c2y + k.rIn * k.nyOut };
    head = pushLine(segs, head, t2FrontIn, xf);
    head = pushArcRange(segs, head, k.c2x, k.c2y, k.rIn, aFront, aTop, xf);
    head = pushLine(segs, head, { x: k.c1x, y: k.p1.y }, xf);
    head = pushArcRange(segs, head, k.c1x, k.c1y, k.rIn, aTop, 0, xf);
  } else {
    head = pushLine(segs, head, k.p2, xf);
    head = pushLine(segs, head, k.p1, xf);
  }

  return pushLine(segs, head, { x: -halfT, y: halfH }, xf);
}

export type SquareRectWireKinematics = {
  readonly rMid: number;
  readonly turnAngle: number;
  readonly c1x: number;
  readonly c1y: number;
  readonly c2x: number;
  readonly c2y: number;
  readonly spineJoin: ParametricContourPoint;
  readonly arcEnd: ParametricContourPoint;
  readonly tipPt: ParametricContourPoint;
  readonly ux: number;
  readonly uy: number;
};

/** Computes G1-smooth centerline bend kinematics for round-wire square/rectangle hook ends. */
export function resolveSquareRectWireKinematics(
  end: HookEndSpec,
  halfH: number,
  rWire: number,
): SquareRectWireKinematics {
  const k = resolveSquareRectKinematics(end, halfH, rWire);
  const tanHalf = Math.tan(k.turnAngle * 0.5);
  const m1x = 0;
  const m1y = k.p1.y + rWire;
  const m2x = k.p2.x - rWire * tanHalf;
  const m2y = k.p2.y + rWire;
  const bridgeLen = m1x - m2x;
  const legLen = Math.hypot(k.pTip.x - m2x, k.pTip.y - m2y);

  const rawRMid = Math.max(k.rIn + rWire, rWire + MIN_WIRE_FILLET_EXTRA_MM);
  const maxByBridge = (bridgeLen - 0.15) / Math.max(1e-3, 1 + tanHalf);
  const maxByLeg = (legLen - 0.15) / Math.max(1e-3, tanHalf);
  const rMid = Math.max(0.4, Math.min(rawRMid, maxByBridge, maxByLeg));
  const t2Mid = rMid * tanHalf;

  return {
    rMid,
    turnAngle: k.turnAngle,
    c1x: m1x - rMid,
    c1y: m1y - rMid,
    c2x: m2x + t2Mid,
    c2y: m2y - rMid,
    spineJoin: { x: 0, y: halfH },
    arcEnd: { x: m2x + t2Mid * k.ux, y: m2y + t2Mid * k.uy },
    tipPt: k.pTip,
    ux: k.ux,
    uy: k.uy,
  };
}

/** Appends a G1-tangent square/rectangle bend chain along a round-wire centerline contour. */
export function pushSquareRectBend(
  segs: ParametricContourSegment[],
  startHead: ParametricContourPoint,
  wk: SquareRectWireKinematics,
  xf: PointTransform,
  reverse: boolean,
): ParametricContourPoint {
  const aTop = Math.PI * 0.5;
  const aFront = aTop + wk.turnAngle;
  let head = startHead;
  if (reverse) {
    head = pushLine(segs, head, xf(wk.arcEnd), (p) => p);
    head = pushArcRange(segs, head, wk.c2x, wk.c2y, wk.rMid, aFront, aTop, xf);
    head = pushLine(segs, head, { x: wk.c1x, y: wk.c1y + wk.rMid }, xf);
    head = pushArcRange(segs, head, wk.c1x, wk.c1y, wk.rMid, aTop, 0, xf);
    return pushLine(segs, head, wk.spineJoin, xf);
  }
  head = pushLine(segs, head, { x: 0, y: wk.c1y }, xf);
  head = pushArcRange(segs, head, wk.c1x, wk.c1y, wk.rMid, 0, aTop, xf);
  head = pushLine(segs, head, { x: wk.c2x, y: wk.c2y + wk.rMid }, xf);
  return pushArcRange(segs, head, wk.c2x, wk.c2y, wk.rMid, aTop, aFront, xf);
}
