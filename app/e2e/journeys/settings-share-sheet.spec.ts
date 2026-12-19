import { expect, test, type Locator, type Page } from '@playwright/test';
import { createHarnessClient, gotoApp } from '../drivers';

const FOLD_CREASE_X = 376;
const FOLD_GAP_PX = 8;

async function installShareAndClipboardMock(page: Page, withWebShare: boolean): Promise<void> {
  await page.addInitScript((enableWebShare: boolean) => {
    const copied: string[] = [];
    const shared: Array<{
      title?: string | undefined;
      text?: string | undefined;
      url?: string | undefined;
      fileNames: string[];
    }> = [];
    Object.defineProperty(window, '__copiedLinks', { value: copied, writable: true });
    Object.defineProperty(window, '__sharedPayloads', { value: shared, writable: true });

    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: (text: string): Promise<void> => {
          copied.push(text);
          return Promise.resolve();
        },
      },
    });

    if (enableWebShare) {
      Object.defineProperty(navigator, 'canShare', {
        configurable: true,
        value: (data?: ShareData): boolean => {
          const files = data?.files;
          if (!Array.isArray(files) || files.length === 0) return false;
          const allowed: Record<string, string> = {
            '.txt': 'text/plain',
            '.svg': 'image/svg+xml',
            '.csv': 'text/csv',
            '.pdf': 'application/pdf',
          };
          return files.every((f) => {
            const lower = f.name.toLowerCase();
            const dot = lower.lastIndexOf('.');
            return dot >= 0 && allowed[lower.slice(dot)] === f.type;
          });
        },
      });
      Object.defineProperty(navigator, 'share', {
        configurable: true,
        value: (data?: ShareData): Promise<void> => {
          shared.push({
            title: data?.title,
            text: data?.text,
            url: data?.url,
            fileNames: (data?.files ?? []).map((f) => f.name),
          });
          return Promise.resolve();
        },
      });
    } else {
      Object.defineProperty(navigator, 'canShare', {
        configurable: true,
        value: undefined,
      });
      Object.defineProperty(navigator, 'share', {
        configurable: true,
        value: undefined,
      });
    }
  }, withWebShare);
}

async function assertClearsFoldAndTouchHeight(locator: Locator, minHeight = 44): Promise<void> {
  const box = await locator.boundingBox();
  if (!box) throw new Error('Missing bounding box on inner screen');
  const clearsFold =
    box.x >= FOLD_CREASE_X + FOLD_GAP_PX || box.x + box.width <= FOLD_CREASE_X - FOLD_GAP_PX;
  expect(clearsFold).toBe(true);
  expect(box.height).toBeGreaterThanOrEqual(minHeight);
}

test.describe('Settings > Share in-app share sheet', () => {
  test('opens Share sheet with Messages, Email, Copy, More, copies link with toast, and calls Web Share on More', async ({
    page,
  }, testInfo) => {
    const isInner = testInfo.project.name === 'inner-screen-touch';
    test.skip(testInfo.project.name === 'inner-screen-pen', 'Covered by desktop & touch.');

    await installShareAndClipboardMock(page, true);
    await gotoApp(page);
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });

    await page.getByTestId('rail-settings').click();
    await expect(page.getByTestId('settings-menu')).toBeVisible();
    await page.getByTestId('settings-share').click();
    await expect(page.getByTestId('settings-menu')).toHaveCount(0);

    const sheet = page.getByTestId('share-sheet-dialog');
    await expect(sheet).toBeVisible();
    await expect(page.getByTestId('share-sheet-item')).toContainText('.3da');

    const messages = page.getByTestId('share-sheet-messages');
    const email = page.getByTestId('share-sheet-email');
    const copyBtn = page.getByTestId('share-sheet-copy');
    const moreBtn = page.getByTestId('share-sheet-more');

    await expect(messages).toBeVisible();
    await expect(email).toBeVisible();
    await expect(copyBtn).toBeVisible();
    await expect(moreBtn).toBeVisible();

    const smsHref = await messages.getAttribute('href');
    const mailHref = await email.getAttribute('href');
    expect(smsHref).toMatch(/^sms:\?body=/);
    expect(decodeURIComponent((smsHref ?? '').slice('sms:?body='.length))).toMatch(/^Check out /);
    expect(decodeURIComponent((smsHref ?? '').slice('sms:?body='.length))).not.toContain(
      '3da-test=',
    );
    expect(mailHref).toMatch(/^mailto:\?subject=.*&body=/);
    const mailParams = new URLSearchParams((mailHref ?? '').slice('mailto:?'.length));
    expect(mailParams.get('subject')).toContain('3DAnywhere');
    expect(mailParams.get('body')).not.toContain('3da-test=');

    if (isInner) {
      await assertClearsFoldAndTouchHeight(sheet);
      await assertClearsFoldAndTouchHeight(messages);
      await assertClearsFoldAndTouchHeight(email);
      await assertClearsFoldAndTouchHeight(copyBtn);
      await assertClearsFoldAndTouchHeight(moreBtn);
    }

    const shotDir = process.env.SHARE_SHEET_SHOT_DIR;
    if (shotDir) {
      const fs = await import('node:fs/promises');
      const path = await import('node:path');
      await fs.mkdir(shotDir, { recursive: true });
      await page.screenshot({
        path: path.join(shotDir, isInner ? 'app-02-inner.png' : 'app-01-desktop.png'),
      });
    }

    await copyBtn.click();
    await expect(sheet).toHaveCount(0);
    await expect(page.getByTestId('toast-bar')).toContainText('Share link copied');
    const copied = await page.evaluate(
      () => (window as { __copiedLinks?: string[] }).__copiedLinks ?? [],
    );
    expect(copied).toHaveLength(1);
    expect(copied[0]).not.toContain('3da-test=');

    await page.getByTestId('rail-settings').click();
    await page.getByTestId('settings-share').click();
    await expect(sheet).toBeVisible();
    await moreBtn.click();
    await expect(sheet).toHaveCount(0);
    await expect
      .poll(
        async () =>
          page.evaluate(
            () => (window as { __sharedPayloads?: unknown[] }).__sharedPayloads?.length ?? 0,
          ),
        { timeout: 10_000 },
      )
      .toBe(1);
    const sharedPayloads = await page.evaluate(
      () =>
        (
          window as {
            __sharedPayloads?: Array<{ url?: string; fileNames: string[] }>;
          }
        ).__sharedPayloads ?? [],
    );
    expect(sharedPayloads[0]?.url).toBeUndefined();
    expect(sharedPayloads[0]?.fileNames[0]).toMatch(/\.3da\.txt$/);
  });

  test('hides More when Web Share API is missing and keeps Settings > Export as a plain download', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'inner-screen-pen', 'Covered by desktop & touch.');

    await installShareAndClipboardMock(page, false);
    await gotoApp(page);
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });

    await page.getByTestId('rail-settings').click();
    await page.getByTestId('settings-share').click();
    const sheet = page.getByTestId('share-sheet-dialog');
    await expect(sheet).toBeVisible();
    await expect(page.getByTestId('share-sheet-messages')).toBeVisible();
    await expect(page.getByTestId('share-sheet-email')).toBeVisible();
    await expect(page.getByTestId('share-sheet-copy')).toBeVisible();
    await expect(page.getByTestId('share-sheet-more')).toHaveCount(0);

    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);

    await page.getByTestId('rail-settings').click();
    const downloadPromise = page.waitForEvent('download');
    await page.getByTestId('settings-export-3da').click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.3da$/);
    await expect(page.getByTestId('share-sheet-dialog')).toHaveCount(0);
    await expect(page.getByTestId('toast-bar')).toContainText('Exported ');
  });
});
