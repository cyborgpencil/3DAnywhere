import { expect, test, type CDPSession, type Page } from '@playwright/test';
import { getSketchNode, type ProjectDocument } from '@3da/core';
import { gotoApp, createHarnessClient, createInputDriver, type ScreenPoint } from '../drivers';
import { resolveCanvasPoint } from '../drivers/types';

type TraceEvent = {
  readonly eventType: string;
  readonly pressure: number;
  readonly tiltX: number;
  readonly width: number;
};

/** A finger is not a point: give the touch a 10 px radius so Chrome's touch adjustment runs. */
async function fingerStroke(cdp: CDPSession, points: readonly ScreenPoint[]): Promise<void> {
  const [first, ...rest] = points;
  if (!first) return;
  const tp = (pt: ScreenPoint) => ({
    x: pt.x,
    y: pt.y,
    id: 7,
    radiusX: 10,
    radiusY: 10,
    force: 0.5,
  });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [tp(first)] });
  for (const pt of rest) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [tp(pt)] });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

async function penStroke(cdp: CDPSession, points: readonly ScreenPoint[]): Promise<void> {
  const [first, ...rest] = points;
  if (!first) return;
  const pen = { pointerType: 'pen' as const, force: 0.6, tiltX: 20, tiltY: -10 };
  await cdp.send('Input.dispatchMouseEvent', {
    type: 'mouseMoved',
    x: first.x,
    y: first.y,
    button: 'none',
    buttons: 0,
    ...pen,
    force: 0,
  });
  await cdp.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x: first.x,
    y: first.y,
    button: 'left',
    buttons: 1,
    clickCount: 1,
    ...pen,
  });
  for (const pt of rest) {
    await cdp.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: pt.x,
      y: pt.y,
      button: 'left',
      buttons: 1,
      ...pen,
    });
  }
  const last = rest[rest.length - 1] ?? first;
  await cdp.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: last.x,
    y: last.y,
    button: 'left',
    buttons: 0,
    clickCount: 1,
    ...pen,
    force: 0,
  });
}

function strokePoints(start: ScreenPoint, steps: number, dx: number, dy: number): ScreenPoint[] {
  return Array.from({ length: steps + 1 }, (_, i) => ({
    x: start.x + i * dx,
    y: start.y + i * dy,
  }));
}

type TraceCounts = { readonly mouse: number; readonly touch: number; readonly pen: number };

async function readTrace(page: Page): Promise<readonly TraceEvent[]> {
  return (await readPayload(page)).events;
}

async function readPayload(
  page: Page,
): Promise<{ events: TraceEvent[]; summary: { countsByType: TraceCounts } }> {
  const text = await page.getByTestId('spike-json').innerText();
  return (
    JSON.parse(text) as {
      pointerTrace: { events: TraceEvent[]; summary: { countsByType: TraceCounts } };
    }
  ).pointerTrace;
}

async function counts(page: Page): Promise<Record<string, string>> {
  const stats = page.getByTestId('spike-pointer-counts').locator('.spike-stat');
  const out: Record<string, string> = {};
  for (let i = 0; i < (await stats.count()); i += 1) {
    const label = await stats.nth(i).locator('.spike-stat-label').innerText();
    out[label] = await stats.nth(i).locator('.spike-stat-value').innerText();
  }
  return out;
}

async function centreOf(page: Page, testId: string): Promise<ScreenPoint> {
  const box = await page.getByTestId(testId).boundingBox();
  if (!box) throw new Error(`Missing box for ${testId}`);
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
}

function lineEnds(doc: ProjectDocument): { a: [number, number]; b: [number, number] }[] {
  const sketch = getSketchNode(doc, doc.activeSketchId ?? '');
  const out: { a: [number, number]; b: [number, number] }[] = [];
  for (const e of Object.values(sketch?.entities ?? {})) {
    if (e.kind !== 'line') continue;
    const a = sketch?.entities[e.startPointId];
    const b = sketch?.entities[e.endPointId];
    if (a?.kind !== 'point' || b?.kind !== 'point') continue;
    out.push({ a: [a.xMm, a.yMm], b: [b.xMm, b.yMm] });
  }
  return out;
}

test.describe('Inner-screen pointer trace and glyph tap-through', () => {
  test('finger and pen strokes on the /spike trace pad record the right pointer type with no cancel or scroll', async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name !== 'inner-screen-touch',
      'Runs once at 752 x 835 touch; it drives finger and pen itself',
    );

    await page.goto('/spike.html');
    const pad = page.getByTestId('spike-pointer-pad');
    await pad.scrollIntoViewIfNeeded();
    const box = await pad.boundingBox();
    if (!box) throw new Error('Missing pointer pad box');
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(752);
    const cdp = await page.context().newCDPSession(page);
    const scrollBefore = await page.evaluate(() => window.scrollY);

    // 1. Finger: one stroke, 20 moves of 8 px down-right across the pad.
    await fingerStroke(
      cdp,
      strokePoints({ x: Math.round(box.x + 40), y: Math.round(box.y + 40) }, 20, 8, 4),
    );
    await expect.poll(async () => (await counts(page)).Touch).toBe('22');
    let c = await counts(page);
    expect(c.Pen).toBe('0');
    expect(c.Mouse).toBe('0');
    expect(c['Sample rate']).not.toBe('—');
    let events = await readTrace(page);
    expect(events.filter((e) => e.eventType === 'pointercancel')).toHaveLength(0);
    expect(events.filter((e) => e.eventType === 'pointerdown')).toHaveLength(1);
    expect(events.filter((e) => e.eventType === 'pointerup')).toHaveLength(1);
    expect((await readPayload(page)).summary.countsByType.touch).toBe(events.length);
    expect(events[0]?.width ?? 0).toBeGreaterThan(1);
    expect(await page.evaluate(() => window.scrollY)).toBe(scrollBefore);

    // 2. Pen: clear, then the same stroke with the pen (pressure and tilt kept).
    await page.getByTestId('spike-clear-pointer').click();
    await expect.poll(async () => (await counts(page))['Recorded / Kept']).toBe('0 / 0');
    await penStroke(
      cdp,
      strokePoints({ x: Math.round(box.x + 40), y: Math.round(box.y + 120) }, 20, 8, -2),
    );
    // A pen reports hover, so the move before it touches down counts too: 1 hover + down + 20 + up.
    await expect.poll(async () => (await counts(page)).Pen).toBe('23');
    c = await counts(page);
    expect(c.Touch).toBe('0');
    expect(c.Mouse).toBe('0');
    events = await readTrace(page);
    expect(events.filter((e) => e.eventType === 'pointercancel')).toHaveLength(0);
    expect((await readPayload(page)).summary.countsByType.pen).toBe(events.length);
    const moves = events.filter((e) => e.eventType === 'pointermove');
    expect(moves.filter((e) => e.pressure === 0)).toHaveLength(1);
    const pressed = moves.filter((e) => e.pressure > 0);
    expect(pressed).toHaveLength(20);
    expect(pressed.every((e) => e.pressure > 0.5 && e.tiltX === 20)).toBe(true);
    expect(await page.evaluate(() => window.scrollY)).toBe(scrollBefore);
    await cdp.detach();
  });

  test('constraint glyphs let taps through for Line and Dimension and take taps and holds when idle', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'desktop-mouse', 'Touch and pen only');

    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);
    const cdp = await page.context().newCDPSession(page);
    const tapAt = async (pt: ScreenPoint): Promise<void> => {
      if (driver.kind === 'touch') {
        await fingerStroke(cdp, [pt]);
      } else {
        const origin = await resolveCanvasPoint(page, { dx: 0, dy: 0 });
        await driver.tap({ dx: pt.x - origin.x, dy: pt.y - origin.y });
      }
    };

    try {
      await harness.waitForSolverReady();
      await harness.reset({ deterministicIds: true, withActiveSketch: true });

      // 1. A horizontal line gets the auto Horizontal glyph at its middle.
      await page.getByTestId('rail-tool-sketch.line').click();
      await driver.tap({ dx: 0, dy: 0 });
      await driver.tap({ dx: 160, dy: 0 });
      await page.getByTestId('tool-popup-apply').click();
      const glyph = page
        .locator('[data-testid^="constraint-icon-"][data-constraint-kind="horizontal"]')
        .first();
      await expect(glyph).toBeVisible();
      const glyphId = (await glyph.getAttribute('data-testid')) ?? '';
      const g = await centreOf(page, glyphId);

      // 2. Line on: a tap on the glyph reaches the line under it and starts a T-stem there.
      await expect(glyph).toHaveCSS('pointer-events', 'none');
      await tapAt(g);
      const origin = await resolveCanvasPoint(page, { dx: 0, dy: 0 });
      await driver.tap({ dx: g.x - origin.x, dy: -80 });
      await page.getByTestId('tool-popup-apply').click();
      await expect(page.getByTestId('constraint-delete-bubble')).toHaveCount(0);
      await expect.poll(async () => lineEnds(await harness.readDocument()).length).toBe(2);
      const stem = lineEnds(await harness.readDocument())[1];
      expect(Math.abs(stem?.a[1] ?? 99)).toBeLessThan(0.01);
      expect(Math.abs((stem?.a[0] ?? 0) - 20)).toBeLessThan(0.5);

      // 3. Dimension on: a tap on the glyph picks the line under it, not the glyph.
      await page.getByTestId('rail-tool-dimensions.dimension').click();
      const g2 = await centreOf(page, glyphId);
      await tapAt(g2);
      await expect(page.getByTestId('tool-popup')).toContainText('Line');
      await expect(page.getByTestId('constraint-delete-bubble')).toHaveCount(0);
      await page.getByTestId('tool-popup-cancel').click();
      await harness.deactivateTool('discard');

      // 4. No tool: the glyph takes the tap (selects) and the hold (Delete / Swap), not the canvas menu.
      await expect(glyph).toHaveCSS('pointer-events', 'auto');
      const g3 = await centreOf(page, glyphId);
      // The glyph is drawn 24 px but takes taps over 44 x 44 on touch and pen.
      const hit = await page.evaluate(
        ({ x, y }) =>
          document.elementFromPoint(x, y)?.closest('[data-testid^="constraint-icon-"]') !== null,
        { x: g3.x + 20, y: g3.y },
      );
      expect(hit).toBe(true);
      await tapAt(g3);
      await expect(glyph).toHaveAttribute('aria-pressed', 'true');
      if (!driver.longPress) throw new Error('driver.longPress missing');
      const o3 = await resolveCanvasPoint(page, { dx: 0, dy: 0 });
      await driver.longPress({ dx: g3.x - o3.x, dy: g3.y - o3.y }, 600);
      await expect(page.getByTestId('constraint-delete-bubble')).toBeVisible();
      await expect(page.getByTestId('constraint-swap-btn')).toContainText('Vertical');
      await expect(page.getByTestId('canvas-context-menu')).toHaveCount(0);
      const bubble = await page.getByTestId('constraint-delete-bubble').boundingBox();
      if (!bubble) throw new Error('Missing glyph menu box');
      const crossesFold = bubble.x < 384 && bubble.x + bubble.width > 368;
      expect(crossesFold, `glyph menu ${JSON.stringify(bubble)} crosses the fold`).toBe(false);
      for (const id of ['constraint-delete-btn', 'constraint-swap-btn']) {
        const b = await page.getByTestId(id).boundingBox();
        expect(Math.min(b?.width ?? 0, b?.height ?? 0)).toBeGreaterThanOrEqual(44);
      }
    } finally {
      await cdp.detach();
      await driver.dispose();
    }
  });
});
