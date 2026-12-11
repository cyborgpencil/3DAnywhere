import type { ParametricContourBuildSpec } from '@3da/core';
import type { RuggedPlanBuilder } from './ruggedBoxBuilder';
import { r3, type RuggedBoxDims, type ScrewDims } from './ruggedBoxDims';
import { polyContour } from './ruggedBoxGussets';

export type LatchCtx = {
  readonly b: RuggedPlanBuilder;
  readonly c: RuggedBoxDims;
  readonly sd: ScrewDims;
  readonly pT: number;
  readonly pB: number;
};

const POS = 'positive' as const;

/** Real contoured YZ profile for Clip latch: closed upper pivot, flush spine, open rear C-claw snap pocket, flared thumb release. */
export function clipLatchContour(
  c: RuggedBoxDims,
  sd: ScrewDims,
  pT: number,
  pB: number,
): ParametricContourBuildSpec {
  const k = c.k;
  const latchY = r3(-(c.lipOff + 4 * k));
  const rH = sd.holeD / 2;
  const yBack = r3(-(c.lipOff + 0.8 * k));
  const yFront = r3(Math.min(yBack - c.latchThickness, latchY - rH - 1.6 * k));
  const zTop = r3(pT + 4.4 * k);
  const zTopBevel = r3(pT + 2.2 * k);
  const throat = Math.max(0.8, Math.min(c.clipSnapClearance, sd.holeD * 0.92));
  const zThroatTop = r3(pB + throat / 2);
  const zThroatBot = r3(pB - throat / 2);
  const zLeadTop = r3(pB + rH + 1.1 * k);
  const zLeadBot = r3(pB - rH - 1.1 * k);
  const yPocketFront = r3(latchY - rH - 0.15 * k);
  const yPocketInner = r3(latchY + rH * 0.25);
  const yBarb = r3(latchY + rH * 0.48);
  const zBot = r3(Math.min(zLeadBot - 2.6 * k, pB - 3.2 * k - c.latchTabLength));
  const zTabStart = r3(Math.max(zBot + 2.4 * k, pB - rH - 0.8 * k));
  const yTip = r3(yFront - 3.2 * k);
  const zTip = r3(Math.min(zTabStart - 0.8 * k, zBot + 1.8 * k));
  return polyContour([
    [r3(yFront + 1.8 * k), zTop],
    [r3(yBack - 1.4 * k), zTop],
    [yBack, zTopBevel],
    [yBack, zLeadTop],
    [yBarb, zThroatTop],
    [yPocketInner, r3(pB + rH + 0.15 * k)],
    [yPocketFront, r3(pB + rH * 0.75)],
    [yPocketFront, r3(pB - rH * 0.75)],
    [yPocketInner, r3(pB - rH - 0.15 * k)],
    [yBarb, zThroatBot],
    [yBack, zLeadBot],
    [r3(yBack - 0.8 * k), r3(zLeadBot - 1.4 * k)],
    [r3(yFront + 1.4 * k), zBot],
    [yTip, zBot],
    [yTip, zTip],
    [yFront, zTabStart],
    [yFront, r3(zTop - 1.8 * k)],
  ]);
}

/** Real contoured YZ profile for Draw latch: closed lower pivot boss, recessed arch, proud cam spine, over-top J-hook, angled draw lever. */
export function drawLatchContour(
  c: RuggedBoxDims,
  sd: ScrewDims,
  pT: number,
  pB: number,
): ParametricContourBuildSpec {
  const k = c.k;
  const latchY = r3(-(c.lipOff + 4 * k));
  const rH = sd.holeD / 2;
  const yBack = r3(-(c.lipOff + 0.8 * k));
  const yNeckBack = r3(latchY - rH - 0.5 * k);
  const yHookInnerBack = r3(latchY + rH * 0.55);
  const yHookBack = r3(Math.min(yBack, latchY + rH + 1.8 * k));
  const yBossBack = r3(Math.min(yBack, latchY + rH + 1.4 * k));
  const ySpine = r3(
    Math.min(yBack - c.latchThickness, yNeckBack - Math.max(3.2 * k, c.drawLeverOffset)),
  );
  const yWaist = r3(ySpine + 1.1 * k);
  const zHookTop = r3(pT + rH + 3.4 * k);
  const zHookSeat = r3(pT + rH + 0.25 * k);
  const zHookTipBot = r3(pT - rH * 0.35);
  const zBossTop = r3(pB + rH + 2.2 * k);
  const zBossBot = r3(pB - rH - 2.2 * k);
  const zPaddleBot = r3(Math.min(zBossBot - 2.4 * k, pB - 3.2 * k - c.latchTabLength));
  const yPaddleTip = r3(ySpine - 3.2 * k);
  const zPaddleTipTop = r3(Math.min(zBossBot - 0.6 * k, zPaddleBot + 2.4 * k));
  return polyContour([
    [r3(ySpine + 2.6 * k), zHookTop],
    [r3(yHookBack - 1.2 * k), zHookTop],
    [yHookBack, r3(pT + rH + 1.8 * k)],
    [yHookBack, zHookTipBot],
    [yHookInnerBack, zHookTipBot],
    [yHookInnerBack, zHookSeat],
    [yNeckBack, zHookSeat],
    [yNeckBack, zBossTop],
    [yBossBack, r3(pB + rH + 0.8 * k)],
    [yBossBack, r3(pB - rH - 0.6 * k)],
    [r3(latchY + 0.5 * k), zBossBot],
    [r3(ySpine + 1.5 * k), zPaddleBot],
    [yPaddleTip, zPaddleBot],
    [yPaddleTip, zPaddleTipTop],
    [yWaist, r3(pB - 0.8 * k)],
    [ySpine, r3((pT + pB) / 2)],
    [ySpine, r3(pT - 1.5 * k)],
  ]);
}

/** Builds each real contoured latch arm body (Draw or Clip) and cuts its active closed pivot bore. */
export function buildLatchArms(x: LatchCtx): void {
  const { b, c, sd, pT, pB } = x;
  if (c.latches === 0) return;
  const k = c.k;
  const ear = c.earW;
  const latchY = r3(-(c.lipOff + 4 * k));
  const contour =
    c.latchStyle === 'clip' ? clipLatchContour(c, sd, pT, pB) : drawLatchContour(c, sd, pT, pB);
  const pivotZ = c.latchStyle === 'clip' ? pT : pB;
  const width = r3(c.latchLen - 2 * ear - 0.6 * k);
  c.latchCenters.forEach((xc, i) => {
    const xa = xc - c.latchLen / 2;
    const n = String(i + 1);
    const body = `arm${n}`;
    const armPlane = b.plane('YZ', xa + ear + 0.3 * k, `Rugged latch arm ${n}`);
    b.step({
      body,
      name: `Latch Arm ${n}`,
      op: 'new',
      base: 'YZ',
      planeId: armPlane,
      contours: [contour],
      distance: width,
      direction: POS,
    });
    b.step({
      body,
      name: `Latch Arm ${n} Holes`,
      op: 'cut',
      base: 'YZ',
      circles: [{ x: latchY, y: pivotZ, d: sd.holeD }],
      distance: c.Ow,
      direction: POS,
    });
  });
}
