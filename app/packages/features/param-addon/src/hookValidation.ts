import type { ParametricContourPoint, ParametricContourSegment } from '@3da/core';
import {
  circlePt,
  effectiveEndAngleDeg,
  pushArcRange,
  pushLine,
  resolveEndKinematics,
  type HookDims,
  type HookEndSpec,
  type PointTransform,
  type TipFrameKinematics,
} from './hookPlan';
import { computeSquareRectTipMinY, validateSquareRectEnd } from './hookRectEnd';
import { r3 } from './ruggedBoxDims';

const MIN_SHANK_CLEARANCE_MM = 0.6;

function checkMin(val: number, min: number, msg: string, errs: string[]): void {
  if (!Number.isFinite(val) || val < min) errs.push(msg);
}

function validateEndSpec(end: HookEndSpec, label: string, errs: string[]): void {
  if (!Number.isFinite(end.angleDeg) || end.angleDeg < 0 || end.angleDeg > 360) {
    errs.push(`${label} angle must be 0..360 deg.`);
  }
  checkMin(end.radius, 3, `${label} radius >= 3 mm.`, errs);
  checkMin(end.opening, 2, `${label} opening >= 2 mm.`, errs);
  if (!Number.isFinite(end.sweepDeg) || end.sweepDeg < 20 || end.sweepDeg > 270) {
    errs.push(`${label} sweep must be 20..270 deg.`);
  }
  checkMin(end.tipLength, 0, `${label} tip length >= 0.`, errs);
}

function validateEnd(
  end: HookEndSpec,
  halfH: number,
  halfT: number,
  label: string,
  errs: string[],
): void {
  if (end.shape === 'round') {
    validateEndSpec(end, label, errs);
    return;
  }
  validateSquareRectEnd(end, halfH, halfT, label, errs);
}

function sameSideAngleDiffDeg(a: number, b: number): number {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

function tipMinY(end: HookEndSpec, halfH: number, halfT: number): number {
  if (end.shape !== 'round') return computeSquareRectTipMinY(end, halfH, halfT);
  const k = resolveEndKinematics(end, halfH, halfT);
  return (
    k.cy + (k.rIn + halfT) * k.nyOut + k.tipLen * k.uy - (end.tipStyle === 'round' ? halfT : 0)
  );
}

/** Validates hook dimensions for printable, non-self-intersecting geometry. */
export function validateHookDims(d: HookDims): string[] {
  const errs: string[] = [];
  checkMin(d.stockThickness, 2, 'Stock thickness/dia >= 2 mm.', errs);
  if (d.stockShape === 'flat') {
    checkMin(d.stockWidth, 3, 'Bar width >= 3 mm.', errs);
    checkMin(d.edgeFillet, 0, 'Tip fillet >= 0.', errs);
  }
  checkMin(d.centerLength, 20, 'Spine length >= 20 mm.', errs);
  const halfH = r3(d.centerLength / 2);
  const halfT = r3(d.stockThickness / 2);
  const prevCount = errs.length;
  validateEnd(d.endA, halfH, halfT, 'End A', errs);
  validateEnd(d.endB, halfH, halfT, 'End B', errs);
  if (
    errs.length === prevCount &&
    (d.endA.shape !== 'round' || d.endB.shape !== 'round') &&
    sameSideAngleDiffDeg(effectiveEndAngleDeg(d.endA), effectiveEndAngleDeg(d.endB)) < 25
  ) {
    const minYA = tipMinY(d.endA, halfH, halfT);
    const minYB = tipMinY(d.endB, halfH, halfT);
    if (minYA <= -minYB + MIN_SHANK_CLEARANCE_MM) {
      errs.push(
        'End A and End B return lips would collide on the same side; increase Center spine length or shorten tip lengths.',
      );
    }
  }
  return errs;
}

/** Appends a round semicircular or flat (optionally filleted) tip cap along an arbitrary 2D tip frame. */
export function appendTipCapFromFrame(
  segs: ParametricContourSegment[],
  cur: ParametricContourPoint,
  k: TipFrameKinematics,
  halfT: number,
  edgeFillet: number,
  xf: PointTransform,
): ParametricContourPoint {
  let head = cur;
  const pTip = { x: k.pArc.x + k.tipLen * k.ux, y: k.pArc.y + k.tipLen * k.uy };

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

export { circlePt };
