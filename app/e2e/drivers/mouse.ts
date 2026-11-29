import type { Page } from '@playwright/test';
import { resolveCanvasPoint, type CanvasOffset, type InputDriver } from './types';

/** Playwright desktop-mouse driver built on page.mouse. */
export function createMouseDriver(page: Page): InputDriver {
  return {
    kind: 'mouse',
    supportsHover: true,
    tap: async (offset: CanvasOffset) => {
      const pt = await resolveCanvasPoint(page, offset);
      await page.mouse.click(pt.x, pt.y, { button: 'left' });
    },
    drag: async (from: CanvasOffset, to: CanvasOffset, steps = 8) => {
      const start = await resolveCanvasPoint(page, from);
      const end = await resolveCanvasPoint(page, to);
      await page.mouse.move(start.x, start.y);
      await page.mouse.down({ button: 'left' });
      await page.mouse.move(end.x, end.y, { steps });
      await page.mouse.up({ button: 'left' });
    },
    hover: async (offset: CanvasOffset) => {
      const pt = await resolveCanvasPoint(page, offset);
      await page.mouse.move(pt.x, pt.y);
    },
    viewPan: async (from: CanvasOffset, delta: CanvasOffset, steps = 8) => {
      const start = await resolveCanvasPoint(page, from);
      const end = { x: start.x + delta.dx, y: start.y + delta.dy };
      await page.keyboard.down('Shift');
      await page.mouse.move(start.x, start.y);
      await page.mouse.down({ button: 'middle' });
      await page.mouse.move(end.x, end.y, { steps });
      await page.mouse.up({ button: 'middle' });
      await page.keyboard.up('Shift');
    },
    viewOrbit: async (from: CanvasOffset, delta: CanvasOffset, steps = 8) => {
      const start = await resolveCanvasPoint(page, from);
      const end = { x: start.x + delta.dx, y: start.y + delta.dy };
      await page.mouse.move(start.x, start.y);
      await page.mouse.down({ button: 'middle' });
      await page.mouse.move(end.x, end.y, { steps });
      await page.mouse.up({ button: 'middle' });
    },
    viewZoom: async (center: CanvasOffset, scaleOut = false) => {
      const pt = await resolveCanvasPoint(page, center);
      await page.mouse.move(pt.x, pt.y);
      await page.mouse.wheel(0, scaleOut ? 240 : -240);
    },
    dispose: () => Promise.resolve(),
  };
}
