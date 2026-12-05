import type { CDPSession, Page } from '@playwright/test';
import {
  interpolatePoints,
  resolveCanvasPoint,
  type CanvasOffset,
  type InputDriver,
  type ScreenPoint,
} from './types';

type CdpTouchPoint = {
  readonly x: number;
  readonly y: number;
  readonly id: number;
};

async function dispatchTouch(
  cdp: CDPSession,
  type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel',
  touchPoints: readonly CdpTouchPoint[],
): Promise<void> {
  await cdp.send('Input.dispatchTouchEvent', {
    type,
    touchPoints: touchPoints.map((pt) => ({ x: pt.x, y: pt.y, id: pt.id })),
  });
}

export async function dispatchTwoFingerPan(
  cdp: CDPSession,
  center: ScreenPoint,
  delta: CanvasOffset,
  steps = 8,
): Promise<void> {
  const spread = 40;
  let p1: CdpTouchPoint = { x: center.x - spread, y: center.y, id: 101 };
  let p2: CdpTouchPoint = { x: center.x + spread, y: center.y, id: 102 };

  await dispatchTouch(cdp, 'touchStart', [p1]);
  await dispatchTouch(cdp, 'touchStart', [p1, p2]);

  const count = Math.max(2, steps);
  for (let i = 1; i <= count; i += 1) {
    const t = i / count;
    const dx = Math.round(delta.dx * t);
    const dy = Math.round(delta.dy * t);
    p1 = { x: center.x - spread + dx, y: center.y + dy, id: 101 };
    p2 = { x: center.x + spread + dx, y: center.y + dy, id: 102 };
    await dispatchTouch(cdp, 'touchMove', [p1, p2]);
  }

  await dispatchTouch(cdp, 'touchEnd', [p2]);
  await dispatchTouch(cdp, 'touchEnd', []);
}

export async function dispatchTwoFingerPinch(
  cdp: CDPSession,
  center: ScreenPoint,
  scaleOut: boolean,
  steps = 8,
): Promise<void> {
  const startSpread = scaleOut ? 80 : 30;
  const endSpread = scaleOut ? 30 : 80;
  let p1: CdpTouchPoint = { x: center.x - startSpread, y: center.y, id: 103 };
  let p2: CdpTouchPoint = { x: center.x + startSpread, y: center.y, id: 104 };

  await dispatchTouch(cdp, 'touchStart', [p1]);
  await dispatchTouch(cdp, 'touchStart', [p1, p2]);

  const count = Math.max(2, steps);
  for (let i = 1; i <= count; i += 1) {
    const t = i / count;
    const spread = Math.round(startSpread + (endSpread - startSpread) * t);
    p1 = { x: center.x - spread, y: center.y, id: 103 };
    p2 = { x: center.x + spread, y: center.y, id: 104 };
    await dispatchTouch(cdp, 'touchMove', [p1, p2]);
  }

  await dispatchTouch(cdp, 'touchEnd', [p2]);
  await dispatchTouch(cdp, 'touchEnd', []);
}

export async function dispatchSingleTouchTap(
  cdp: CDPSession,
  pt: ScreenPoint,
  id = 1,
): Promise<void> {
  await dispatchTouch(cdp, 'touchStart', [{ x: pt.x, y: pt.y, id }]);
  await dispatchTouch(cdp, 'touchEnd', []);
}

/** Playwright inner-screen-touch driver using CDP Input.dispatchTouchEvent. */
export async function createTouchDriver(page: Page): Promise<InputDriver> {
  const cdp = await page.context().newCDPSession(page);
  return {
    kind: 'touch',
    supportsHover: false,
    tap: async (offset: CanvasOffset) => {
      const pt = await resolveCanvasPoint(page, offset);
      await dispatchSingleTouchTap(cdp, pt, 1);
    },
    drag: async (from: CanvasOffset, to: CanvasOffset, steps = 8) => {
      const start = await resolveCanvasPoint(page, from);
      const end = await resolveCanvasPoint(page, to);
      await dispatchTouch(cdp, 'touchStart', [{ x: start.x, y: start.y, id: 2 }]);
      for (const stepPt of interpolatePoints(start, end, steps)) {
        await dispatchTouch(cdp, 'touchMove', [{ x: stepPt.x, y: stepPt.y, id: 2 }]);
      }
      await dispatchTouch(cdp, 'touchEnd', []);
    },
    hover: () => Promise.resolve(),
    viewPan: async (from: CanvasOffset, delta: CanvasOffset, steps = 8) => {
      const center = await resolveCanvasPoint(page, from);
      await dispatchTwoFingerPan(cdp, center, delta, steps);
    },
    viewOrbit: async (from: CanvasOffset, delta: CanvasOffset, steps = 8) => {
      const start = await resolveCanvasPoint(page, from);
      const end = { x: start.x + delta.dx, y: start.y + delta.dy };
      await dispatchTouch(cdp, 'touchStart', [{ x: start.x, y: start.y, id: 3 }]);
      for (const stepPt of interpolatePoints(start, end, steps)) {
        await dispatchTouch(cdp, 'touchMove', [{ x: stepPt.x, y: stepPt.y, id: 3 }]);
      }
      await dispatchTouch(cdp, 'touchEnd', []);
    },
    viewZoom: async (centerOffset: CanvasOffset, scaleOut = false) => {
      const center = await resolveCanvasPoint(page, centerOffset);
      await dispatchTwoFingerPinch(cdp, center, scaleOut);
    },
    longPress: async (offset: CanvasOffset, holdMs = 520) => {
      const pt = await resolveCanvasPoint(page, offset);
      await dispatchTouch(cdp, 'touchStart', [{ x: pt.x, y: pt.y, id: 4 }]);
      await page.waitForTimeout(holdMs);
      await dispatchTouch(cdp, 'touchEnd', []);
    },
    pressMoveHold: async (from: CanvasOffset, to: CanvasOffset, holdMs = 520) => {
      const start = await resolveCanvasPoint(page, from);
      const end = await resolveCanvasPoint(page, to);
      await dispatchTouch(cdp, 'touchStart', [{ x: start.x, y: start.y, id: 5 }]);
      await page.waitForTimeout(60);
      await dispatchTouch(cdp, 'touchMove', [{ x: end.x, y: end.y, id: 5 }]);
      await page.waitForTimeout(holdMs);
      await dispatchTouch(cdp, 'touchEnd', []);
    },
    dispose: async () => {
      await cdp.detach();
    },
  };
}
