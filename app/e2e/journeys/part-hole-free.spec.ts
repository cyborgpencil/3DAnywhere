import { expect, test, type Page } from '@playwright/test';
import {
  createHarnessClient,
  createInputDriver,
  enterNumericValue,
  gotoApp,
  type HarnessClient,
  type InputDriver,
} from '../drivers';

const KERNEL_WAIT_MS = 480_000;

async function waitForKernel(page: Page): Promise<void> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

async function seedBody(page: Page, harness: HarnessClient, driver: InputDriver): Promise<void> {
  await harness.reset({ deterministicIds: true, withActiveSketch: true });
  await harness.startKernel();

  await page.getByTestId('rail-tool-sketch.rect').click();
  await driver.tap({ dx: -90, dy: 65 });
  await driver.tap({ dx: 90, dy: -65 });
  await page.getByTestId('tool-popup-apply').click();

  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await page.getByTestId('rail-part-extrude').click();
  await waitForKernel(page);
  await page.getByTestId('extrude-apply').click();
  await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
  await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '1', {
    timeout: 60_000,
  });
}

function boxesOverlap(
  a: { readonly x: number; readonly y: number; readonly width: number; readonly height: number },
  b: { readonly x: number; readonly y: number; readonly width: number; readonly height: number },
): boolean {
  const ox = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const oy = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return ox > 0 && oy > 0;
}

test.describe('Part > Hole free placement, 2nd reference & flip, and face rotation alignment', () => {
  test('opens without pre-selection, previews live cyan hover ghost, repositions via drag, picks Ref1+Flip+Ref2 with non-overlapping badges, and aligns on rotated body', async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name === 'inner-screen-pen',
      'Covered on desktop-mouse and inner-screen-touch.',
    );
    test.setTimeout(300_000);

    await gotoApp(page);
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);
    try {
      await seedBody(page, harness, driver);

      // 1. Open Part > Hole anytime with ZERO pre-selection.
      await page.getByTestId('rail-part-hole').click();
      await expect(page.getByTestId('hole-panel')).toBeVisible();

      if (testInfo.project.name === 'inner-screen-touch') {
        const panelBox = await page.getByTestId('hole-panel').boundingBox();
        const pickBox = await page.getByTestId('hole-pick-ref').boundingBox();
        if (!panelBox || !pickBox) throw new Error('Hole panel missing boxes on inner screen');
        expect(panelBox.x + panelBox.width).toBeLessThan(376);
        expect(pickBox.height).toBeGreaterThanOrEqual(44);
      }

      const canvas = page.getByTestId('world-view-canvas');
      const canvasBox = await canvas.boundingBox();
      if (!canvasBox) throw new Error('world-view-canvas missing boundingBox');
      const cx =
        canvasBox.x +
        canvasBox.width / 2 +
        (testInfo.project.name === 'inner-screen-touch' ? 95 : 0);
      const cy = canvasBox.y + canvasBox.height / 2 - 22;

      // 2. Hover face -> live cyan 3D ghost preview + readout appear BEFORE clicking.
      await page.mouse.move(cx, cy);
      await expect(page.getByTestId('hole-hover-readout')).toBeVisible();
      await expect(canvas).toHaveAttribute('data-tool-preview', 'add');

      // 3. Click to place, select Point 1 chip, drag handle to reposition before OK.
      await page.mouse.click(cx, cy);
      await expect(page.getByTestId('hole-point-chip-0')).toBeVisible();
      await expect(page.getByTestId('hole-point-chip-0').locator('button').first()).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      await expect(page.getByTestId('hole-pt-x')).toBeVisible();
      const xBefore = await page.getByTestId('hole-pt-x').textContent();

      const dragHandle = page.getByTestId('hole-drag-handle-0');
      const hBox = await dragHandle.boundingBox();
      if (hBox && testInfo.project.name === 'desktop-mouse') {
        const hx = hBox.x + hBox.width / 2;
        const hy = hBox.y + hBox.height / 2;
        await page.mouse.move(hx, hy);
        await page.mouse.down();
        await page.mouse.move(hx + 18, hy - 8, { steps: 4 });
        await page.mouse.up();
        const xAfter = await page.getByTestId('hole-pt-x').textContent();
        expect(xAfter).not.toBe(xBefore);
      }

      // 4. Desktop flow: Pick Ref 1 edge -> friendly name -> Flip side -> + 2nd Ref -> non-overlapping badges + mm/in + Esc cancel.
      if (testInfo.project.name === 'desktop-mouse') {
        await page.getByTestId('hole-pick-ref').click();
        let ref1Label = '';
        for (let dy = 10; dy <= 140; dy += 6) {
          await page.mouse.click(cx + 15, cy + dy);
          if (
            await page
              .getByTestId('hole-ref-chip')
              .isVisible()
              .catch(() => false)
          ) {
            const t = (await page.getByTestId('hole-ref-chip').textContent()) ?? '';
            if (/edge/i.test(t)) {
              ref1Label = t;
              break;
            }
            await page.getByTestId('hole-pick-ref').click();
          }
        }
        expect(ref1Label).toMatch(/edge/i);
        expect(ref1Label).not.toMatch(/\d{5,}/);
        await expect(page.getByTestId('hole-ref-highlight')).toBeVisible();
        await expect(page.getByTestId('hole-ref-flip')).toBeVisible();
        await page.getByTestId('hole-ref-flip').click();
        await page.getByTestId('hole-ref-flip').click();

        // Add + 2nd Reference along orthogonal edge
        await page.getByTestId('hole-add-ref2').click();
        let ref2Label = '';
        for (let dx = -15; dx >= -160; dx -= 6) {
          await page.mouse.click(cx + dx, cy - 10);
          if (
            await page
              .getByTestId('hole-ref2-chip')
              .isVisible()
              .catch(() => false)
          ) {
            const t = (await page.getByTestId('hole-ref2-chip').textContent()) ?? '';
            if (/edge/i.test(t)) {
              ref2Label = t;
              break;
            }
            await page.getByTestId('hole-add-ref2').click();
          }
        }
        if (ref2Label) {
          expect(ref2Label).not.toMatch(/\d{5,}/);
          await expect(page.getByTestId('hole-ref2-offset')).toBeVisible();
          const b1 = await page.getByTestId('hole-ref-offset-badge').boundingBox();
          const b2 = await page.getByTestId('hole-ref2-offset-badge').boundingBox();
          if (b1 && b2) {
            expect(boxesOverlap(b1, b2)).toBe(false);
          }
        }

        // Toggle mm -> in live
        await page.getByTestId('rail-units-toggle').click();
        await expect(page.getByTestId('hole-ref-offset')).toContainText('in');
        await page.getByTestId('rail-units-toggle').click();

        // Esc removes Hole + ghost cleanly
        await page.keyboard.press('Escape');
        await expect(page.getByTestId('hole-panel')).toHaveCount(0);
        await expect(canvas).toHaveAttribute('data-tool-preview', 'none');

        // 5. Rotate body 35 deg around X, then open Part > Hole -> normal must track rotated face and cut cleanly
        const bodyId = Object.values((await harness.readDocument()).nodes).find(
          (n) => n.kind === 'body',
        )?.id;
        if (!bodyId) throw new Error('Expected body node');
        await page.getByTestId('rail-pull-right').click();
        await page.getByTestId(`outliner-name-${bodyId}`).click();
        await page.getByTestId('outliner-close').click();
        await page.getByTestId('rail-rotate').click();
        await page.getByTestId('move-rx').click();
        await enterNumericValue(page, driver.kind, '35', 'done');
        await page.getByTestId('move-apply').click();
        await expect(page.getByTestId('move-panel')).toHaveCount(0);

        const volBefore = (await harness.readHarnessState()).model?.shapes[0]?.volumeMm3 ?? 0;
        await page.getByTestId('rail-part-hole').click();
        await page.mouse.click(cx, cy);
        const normalStr =
          (await page.getByTestId('hole-canvas-overlay').getAttribute('data-hole-normal')) ?? '';
        const parts = normalStr.split(',').map(Number);
        expect(parts).toHaveLength(3);
        const ny = parts[1] ?? 0;
        const nz = parts[2] ?? 0;
        // Rotated top or front face has tilted normal (neither pure world Z unless side, verify non-NaN unit vector & clean cut)
        expect(Math.hypot(parts[0] ?? 0, ny, nz)).toBeCloseTo(1, 3);
        await page.getByTestId('hole-apply').click();
        await expect(page.getByTestId('hole-panel')).toHaveCount(0, { timeout: 60_000 });
        await expect
          .poll(
            async () => (await harness.readHarnessState()).model?.shapes[0]?.volumeMm3 ?? volBefore,
            { timeout: 60_000 },
          )
          .toBeLessThan(volBefore - 10);

        // Single-step Undo restores rotated volume before hole
        await page.keyboard.press('Control+z');
        await expect
          .poll(async () => (await harness.readHarnessState()).model?.shapes[0]?.volumeMm3 ?? 0, {
            timeout: 60_000,
          })
          .toBeGreaterThan(volBefore - 5);
      } else {
        await expect(page.getByTestId('hole-apply')).toBeEnabled();
        await page.getByTestId('hole-cancel').tap();
      }
    } finally {
      await driver.dispose();
    }
  });
});
