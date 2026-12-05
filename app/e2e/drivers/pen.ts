import type { CDPSession, Page } from '@playwright/test';
import { dispatchSingleTouchTap, dispatchTwoFingerPan, dispatchTwoFingerPinch } from './touch';
import {
  interpolatePoints,
  resolveCanvasPoint,
  type CanvasOffset,
  type InputDriver,
  type ScreenPoint,
} from './types';

const PALM_COOLDOWN_WAIT_MS = 400;

async function dispatchPenMouseEvent(
  cdp: CDPSession,
  type: 'mouseMoved' | 'mousePressed' | 'mouseReleased',
  pt: ScreenPoint,
  button: 'none' | 'left',
  buttons: number,
  clickCount = 0,
): Promise<void> {
  await cdp.send('Input.dispatchMouseEvent', {
    type,
    x: pt.x,
    y: pt.y,
    button,
    buttons,
    clickCount,
    pointerType: 'pen',
  });
}

/** Playwright inner-screen-pen driver using CDP Input.dispatchMouseEvent with pointerType: 'pen'. */
export async function createPenDriver(page: Page): Promise<InputDriver> {
  const cdp = await page.context().newCDPSession(page);
  let lastPenTimestampMs = 0;

  const markPen = (): void => {
    lastPenTimestampMs = Date.now();
  };

  const waitForPalmCooldown = async (): Promise<void> => {
    const elapsed = Date.now() - lastPenTimestampMs;
    if (elapsed < PALM_COOLDOWN_WAIT_MS) {
      await page.waitForTimeout(PALM_COOLDOWN_WAIT_MS - elapsed + 20);
    }
  };

  return {
    kind: 'pen',
    supportsHover: true,
    tap: async (offset: CanvasOffset) => {
      const pt = await resolveCanvasPoint(page, offset);
      await dispatchPenMouseEvent(cdp, 'mouseMoved', pt, 'none', 0);
      await dispatchPenMouseEvent(cdp, 'mousePressed', pt, 'left', 1, 1);
      await dispatchPenMouseEvent(cdp, 'mouseReleased', pt, 'left', 0, 1);
      markPen();
    },
    drag: async (from: CanvasOffset, to: CanvasOffset, steps = 8) => {
      const start = await resolveCanvasPoint(page, from);
      const end = await resolveCanvasPoint(page, to);
      await dispatchPenMouseEvent(cdp, 'mouseMoved', start, 'none', 0);
      await dispatchPenMouseEvent(cdp, 'mousePressed', start, 'left', 1, 1);
      for (const stepPt of interpolatePoints(start, end, steps)) {
        await dispatchPenMouseEvent(cdp, 'mouseMoved', stepPt, 'left', 1);
      }
      await dispatchPenMouseEvent(cdp, 'mouseReleased', end, 'left', 0, 1);
      markPen();
    },
    hover: async (offset: CanvasOffset) => {
      const pt = await resolveCanvasPoint(page, offset);
      await dispatchPenMouseEvent(cdp, 'mouseMoved', pt, 'none', 0);
      markPen();
    },
    viewPan: async (from: CanvasOffset, delta: CanvasOffset, steps = 8) => {
      await waitForPalmCooldown();
      const center = await resolveCanvasPoint(page, from);
      await dispatchTwoFingerPan(cdp, center, delta, steps);
    },
    viewOrbit: async (from: CanvasOffset, delta: CanvasOffset, steps = 8) => {
      const start = await resolveCanvasPoint(page, from);
      const end = { x: start.x + delta.dx, y: start.y + delta.dy };
      await dispatchPenMouseEvent(cdp, 'mouseMoved', start, 'none', 0);
      await dispatchPenMouseEvent(cdp, 'mousePressed', start, 'left', 1, 1);
      for (const stepPt of interpolatePoints(start, end, steps)) {
        await dispatchPenMouseEvent(cdp, 'mouseMoved', stepPt, 'left', 1);
      }
      await dispatchPenMouseEvent(cdp, 'mouseReleased', end, 'left', 0, 1);
      markPen();
    },
    viewZoom: async (centerOffset: CanvasOffset, scaleOut = false) => {
      await waitForPalmCooldown();
      const center = await resolveCanvasPoint(page, centerOffset);
      await dispatchTwoFingerPinch(cdp, center, scaleOut);
    },
    longPress: async (offset: CanvasOffset, holdMs = 520) => {
      const pt = await resolveCanvasPoint(page, offset);
      await dispatchPenMouseEvent(cdp, 'mouseMoved', pt, 'none', 0);
      await dispatchPenMouseEvent(cdp, 'mousePressed', pt, 'left', 1, 1);
      await page.waitForTimeout(holdMs);
      await dispatchPenMouseEvent(cdp, 'mouseReleased', pt, 'left', 0, 1);
      markPen();
    },
    pressMoveHold: async (from: CanvasOffset, to: CanvasOffset, holdMs = 520) => {
      const start = await resolveCanvasPoint(page, from);
      const end = await resolveCanvasPoint(page, to);
      await dispatchPenMouseEvent(cdp, 'mouseMoved', start, 'none', 0);
      await dispatchPenMouseEvent(cdp, 'mousePressed', start, 'left', 1, 1);
      await page.waitForTimeout(60);
      await dispatchPenMouseEvent(cdp, 'mouseMoved', end, 'left', 1);
      await page.waitForTimeout(holdMs);
      await dispatchPenMouseEvent(cdp, 'mouseReleased', end, 'left', 0, 1);
      markPen();
    },
    sendPalmTouch: async (offset: CanvasOffset) => {
      const pt = await resolveCanvasPoint(page, offset);
      await dispatchSingleTouchTap(cdp, pt, 77);
    },
    dispose: async () => {
      await cdp.detach();
    },
  };
}
