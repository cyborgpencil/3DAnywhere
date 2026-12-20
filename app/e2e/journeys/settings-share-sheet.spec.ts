import { expect, test, type Locator, type Page } from '@playwright/test';
import { createHarnessClient, gotoApp } from '../drivers';

const FOLD_CREASE_X = 376;
const FOLD_GAP_PX = 8;

type ShareMockMode = 'chromium-allowlist' | 'permission-denied' | 'off';

async function installShareAndClipboardMock(page: Page, initialMode: ShareMockMode): Promise<void> {
  await page.addInitScript((startMode: ShareMockMode) => {
    const copied: string[] = [];
    const openedUrls: Array<{
      url: string;
      target?: string | undefined;
      features?: string | undefined;
    }> = [];
    const shared: Array<{
      title?: string | undefined;
      text?: string | undefined;
      url?: string | undefined;
      fileNames: string[];
      fileTypes: string[];
    }> = [];
    const state = { mode: startMode };
    Object.defineProperty(window, '__shareSheetMode', { value: state, writable: true });
    Object.defineProperty(window, '__copiedLinks', { value: copied, writable: true });
    Object.defineProperty(window, '__sharedPayloads', { value: shared, writable: true });
    Object.defineProperty(window, '__openedUrls', { value: openedUrls, writable: true });

    window.open = (url?: string | URL, target?: string, features?: string): Window | null => {
      openedUrls.push({ url: String(url ?? ''), target, features });
      return null;
    };

    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: (text: string): Promise<void> => {
          copied.push(text);
          return Promise.resolve();
        },
      },
    });

    if (startMode !== 'off') {
      Object.defineProperty(navigator, 'canShare', {
        configurable: true,
        value: (data?: ShareData): boolean => {
          const files = data?.files;
          if (!Array.isArray(files) || files.length === 0) return false;
          const allowed: Record<string, string> = {
            '.txt': 'text/plain',
            '.text': 'text/plain',
            '.svg': 'image/svg+xml',
            '.csv': 'text/csv',
            '.pdf': 'application/pdf',
            '.png': 'image/png',
            '.jpg': 'image/jpeg',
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
            fileTypes: (data?.files ?? []).map((f) => f.type),
          });
          if (state.mode === 'permission-denied') {
            return Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
          }
          return Promise.resolve();
        },
      });
    } else {
      Object.defineProperty(navigator, 'canShare', { configurable: true, value: undefined });
      Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
    }
  }, initialMode);
}

async function assertClearsFoldAndTouchHeight(locator: Locator, minHeight = 44): Promise<void> {
  const box = await locator.boundingBox();
  if (!box) throw new Error('Missing bounding box on inner screen');
  const clearsFold =
    box.x >= FOLD_CREASE_X + FOLD_GAP_PX || box.x + box.width <= FOLD_CREASE_X - FOLD_GAP_PX;
  expect(clearsFold).toBe(true);
  expect(box.height).toBeGreaterThanOrEqual(minHeight);
}

test.describe('Settings > Share unified choices sheet', () => {
  test('opens choices sheet with Google Drive & Download without downloading, reaches Android native share as .3da.txt, and copies clean link', async ({
    page,
  }, testInfo) => {
    const isInner = testInfo.project.name === 'inner-screen-touch';
    test.skip(testInfo.project.name === 'inner-screen-pen', 'Covered by desktop & touch.');

    let downloadCount = 0;
    page.on('download', () => {
      downloadCount += 1;
    });

    await installShareAndClipboardMock(page, 'chromium-allowlist');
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
    expect(downloadCount).toBe(0);

    const driveBtn = page.getByTestId('share-sheet-drive');
    const downloadBtn = page.getByTestId('share-sheet-download');
    const messages = page.getByTestId('share-sheet-messages');
    const email = page.getByTestId('share-sheet-email');
    const copyBtn = page.getByTestId('share-sheet-copy');
    const moreBtn = page.getByTestId('share-sheet-more');

    await expect(driveBtn).toBeVisible();
    await expect(downloadBtn).toBeVisible();
    await expect(messages).toBeVisible();
    await expect(email).toBeVisible();
    await expect(copyBtn).toBeVisible();
    await expect(moreBtn).toBeVisible();
    await expect(page.getByTestId('share-sheet-hint')).toContainText('Save to Drive');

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
      await assertClearsFoldAndTouchHeight(driveBtn);
      await assertClearsFoldAndTouchHeight(downloadBtn);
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
        path: path.join(
          shotDir,
          isInner ? 'app-settings-file-share-inner.png' : 'app-settings-file-share-desktop.png',
        ),
      });
    }

    // Copy copies clean URL without starting any download.
    await copyBtn.click();
    await expect(sheet).toHaveCount(0);
    await expect(page.getByTestId('toast-bar')).toContainText('Share link copied');
    const copied = await page.evaluate(
      () => (window as { __copiedLinks?: string[] }).__copiedLinks ?? [],
    );
    expect(copied).toHaveLength(1);
    expect(copied[0]).not.toContain('3da-test=');
    expect(downloadCount).toBe(0);

    // Google Drive on Android reaches navigator.share with a .3da.txt text/plain payload (no url).
    await page.getByTestId('rail-settings').click();
    await page.getByTestId('settings-share').click();
    await expect(sheet).toBeVisible();
    await driveBtn.click();
    await expect
      .poll(
        async () =>
          page.evaluate(
            () => (window as { __sharedPayloads?: unknown[] }).__sharedPayloads?.length ?? 0,
          ),
        { timeout: 10_000 },
      )
      .toBe(1);
    await expect(sheet).toHaveCount(0);
    const drivePayload = await page.evaluate(
      () =>
        (
          window as {
            __sharedPayloads?: Array<{ url?: string; fileNames: string[]; fileTypes: string[] }>;
          }
        ).__sharedPayloads?.[0],
    );
    expect(drivePayload?.url).toBeUndefined();
    expect(drivePayload?.fileNames[0]).toMatch(/\.3da\.txt$/);
    expect(drivePayload?.fileTypes[0]).toBe('text/plain');
    expect(downloadCount).toBe(0);

    // More also reaches navigator.share with .3da.txt.
    await page.getByTestId('rail-settings').click();
    await page.getByTestId('settings-share').click();
    await expect(sheet).toBeVisible();
    await moreBtn.click();
    await expect
      .poll(
        async () =>
          page.evaluate(
            () => (window as { __sharedPayloads?: unknown[] }).__sharedPayloads?.length ?? 0,
          ),
        { timeout: 10_000 },
      )
      .toBe(2);
    await expect(sheet).toHaveCount(0);
    expect(downloadCount).toBe(0);

    // Explicit Download choice downloads the .3da archive.
    await page.getByTestId('rail-settings').click();
    await page.getByTestId('settings-share').click();
    await expect(sheet).toBeVisible();
    const dlPromise = page.waitForEvent('download');
    await downloadBtn.click();
    const dl = await dlPromise;
    expect(dl.suggestedFilename()).toMatch(/\.3da$/);
    await expect(sheet).toHaveCount(0);
  });

  test('keeps export-row Share enabled on desktop, saves + opens Google Drive tab, and never silently downloads on missing/rejected share', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'inner-screen-pen', 'Covered by desktop & touch.');

    let downloadCount = 0;
    page.on('download', () => {
      downloadCount += 1;
    });

    await installShareAndClipboardMock(page, 'off');
    await gotoApp(page);
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });

    // Settings > Share opens choices sheet with Google Drive & Download (More hidden), no download.
    await page.getByTestId('rail-settings').click();
    await page.getByTestId('settings-share').click();
    const sheet = page.getByTestId('share-sheet-dialog');
    await expect(sheet).toBeVisible();
    await expect(page.getByTestId('share-sheet-drive')).toBeVisible();
    await expect(page.getByTestId('share-sheet-download')).toBeVisible();
    await expect(page.getByTestId('share-sheet-messages')).toBeVisible();
    await expect(page.getByTestId('share-sheet-email')).toBeVisible();
    await expect(page.getByTestId('share-sheet-copy')).toBeVisible();
    await expect(page.getByTestId('share-sheet-more')).toHaveCount(0);
    await expect(page.getByTestId('share-sheet-hint')).toContainText('new tab');
    expect(downloadCount).toBe(0);

    // Desktop Google Drive saves the .3da file and opens Google Drive in a new tab with toast.
    const driveDlPromise = page.waitForEvent('download');
    await page.getByTestId('share-sheet-drive').click();
    const driveDl = await driveDlPromise;
    expect(driveDl.suggestedFilename()).toMatch(/\.3da$/);
    await expect(sheet).toHaveCount(0);
    await expect(page.getByTestId('toast-bar')).toContainText('upload it in Google Drive');
    const openedUrls = await page.evaluate(
      () =>
        (window as { __openedUrls?: Array<{ url: string; target?: string }> }).__openedUrls ?? [],
    );
    expect(openedUrls).toHaveLength(1);
    expect(openedUrls[0]?.url).toBe('https://drive.google.com/drive/my-drive');
    expect(openedUrls[0]?.target).toBe('_blank');

    const shotDir = process.env.SHARE_SHEET_SHOT_DIR;
    if (shotDir && testInfo.project.name === 'desktop-mouse') {
      const fs = await import('node:fs/promises');
      const path = await import('node:path');
      await fs.mkdir(shotDir, { recursive: true });
      await page.screenshot({
        path: path.join(shotDir, 'app-settings-file-share-drive.png'),
      });
    }

    // Export-row Share buttons in Settings and Files stay enabled on desktop and open the sheet without downloading.
    const beforeSheetCount = downloadCount;
    await page.getByTestId('rail-settings').click();
    const settingsShare3da = page.getByTestId('settings-share-3da');
    await expect(settingsShare3da).toBeEnabled();
    await settingsShare3da.click();
    await expect(sheet).toBeVisible();
    expect(downloadCount).toBe(beforeSheetCount);
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);

    await page.getByTestId('bottom-files').click();
    const filesShare3da = page.getByTestId('files-share-3da');
    await expect(filesShare3da).toBeEnabled();
    await filesShare3da.click();
    await expect(sheet).toBeVisible();
    expect(downloadCount).toBe(beforeSheetCount);
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);

    // Settings > Export .3da remains a plain direct download.
    await page.getByTestId('rail-settings').click();
    const downloadPromise = page.waitForEvent('download');
    await page.getByTestId('settings-export-3da').click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.3da$/);
    await expect(page.getByTestId('share-sheet-dialog')).toHaveCount(0);
    await expect(page.getByTestId('toast-bar')).toContainText('Exported ');
  });

  test('returns to choices sheet without downloading when native share rejects', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'inner-screen-pen', 'Covered by desktop & touch.');

    let downloadCount = 0;
    page.on('download', () => {
      downloadCount += 1;
    });

    await installShareAndClipboardMock(page, 'permission-denied');
    await gotoApp(page);
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });

    await page.getByTestId('rail-settings').click();
    await page.getByTestId('settings-share-3da').click();
    const sheet = page.getByTestId('share-sheet-dialog');
    await expect(sheet).toBeVisible();
    await page.getByTestId('share-sheet-drive').click();
    await expect
      .poll(
        async () =>
          page.evaluate(
            () => (window as { __sharedPayloads?: unknown[] }).__sharedPayloads?.length ?? 0,
          ),
        { timeout: 10_000 },
      )
      .toBeGreaterThanOrEqual(1);
    await expect(sheet).toBeVisible();
    await expect(page.getByTestId('toast-bar')).toContainText(
      'Native file share unavailable — choose Google Drive or Download',
    );
    await expect(page.getByTestId('toast-bar')).not.toContainText(/permission denied/i);
    expect(downloadCount).toBe(0);
  });
});
