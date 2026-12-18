import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { gotoApp, resolveAppEntryPath } from '../drivers';

const SHOT_DIR = process.env.CARVERA_SHOT_DIR ?? '';

async function saveShot(page: Page, name: string): Promise<void> {
  if (SHOT_DIR === '') return;
  mkdirSync(SHOT_DIR, { recursive: true });
  await page.screenshot({ path: join(SHOT_DIR, `${name}.png`) });
}

function linkEntryPath(): string {
  const base = resolveAppEntryPath();
  const [pathname, rawSearch = ''] = base.split('?');
  const params = new URLSearchParams(rawSearch);
  if (!params.has('3da-test')) params.set('3da-test', '1');
  params.set('flag-carveraLink', '1');
  return `${pathname || '/'}?${params.toString()}`;
}

async function openLinkPanel(page: Page): Promise<void> {
  await gotoApp(page, linkEntryPath());
  await page.keyboard.press('Alt+6');
  await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'cam');
  await page.getByTestId('rail-cam-controller').click();
  await expect(page.getByTestId('cam-v4-controller-panel')).toBeVisible();
}

test.describe('Carvera Air live link (carveraLink)', () => {
  test('connects to the mock Carvera, shows a live DRO and diagnose, and Hold/STOP/Unlock reach the machine', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop flow covers the live link');
    await openLinkPanel(page);

    await expect(page.getByTestId('cam-v4-link-pill')).toHaveText('Disconnected');
    await expect(page.getByTestId('cam-v4-dro-x')).toContainText('- - -');
    await expect(page.getByTestId('cam-v4-hold-btn')).toBeDisabled();
    await expect(page.getByTestId('cam-v4-stop-btn')).toBeDisabled();
    await expect(page.getByTestId('cam-v4-direct-gated-note')).toBeVisible();

    await page.getByTestId('cam-v4-mock-chk').check();
    await page.getByTestId('cam-v4-connect-btn').click();
    await expect(page.getByTestId('cam-v4-link-pill')).toContainText('Connected | makera | CA1', {
      timeout: 15_000,
    });
    await expect(page.getByTestId('cam-v4-dro-x')).toContainText('12.50');
    await expect(page.getByTestId('cam-v4-status-dro')).toContainText('Idle');
    await expect(page.getByTestId('cam-v4-poll-info')).toContainText('Last reply');

    await page.getByTestId('cam-v4-tab-diagnose').click();
    await page.getByTestId('cam-v4-run-diagnose-btn').click();
    await expect(page.getByTestId('cam-v4-chip-z')).toContainText('open', { timeout: 5_000 });
    await expect(page.getByTestId('cam-v4-chip-cover')).toContainText('closed');
    await expect(page.getByTestId('cam-v4-temps')).toContainText('38 C');
    await saveShot(page, 'cam-carvera-p1-live-diagnose-desktop');

    await page.getByTestId('cam-v4-hold-btn').click();
    await expect(page.getByTestId('cam-v4-status-dro')).toContainText('Hold', { timeout: 5_000 });
    await page.getByTestId('cam-v4-stop-btn').click();
    await expect(page.getByTestId('cam-v4-status-dro')).toContainText('Alarm', { timeout: 5_000 });
    await expect(page.getByTestId('cam-v4-alarm-banner')).toBeVisible();
    await expect(page.getByTestId('cam-v4-halt-reasons')).toBeVisible();
    await saveShot(page, 'cam-carvera-p1-live-alarm-desktop');
    await page.getByTestId('cam-v4-unlock-btn').click();
    await expect(page.getByTestId('cam-v4-status-dro')).toContainText('Idle', { timeout: 5_000 });

    await page.getByTestId('cam-v4-tab-jog').click();
    await expect(page.getByTestId('cam-v4-jog-y-plus')).toBeDisabled();

    await page.getByTestId('cam-v4-tab-connect').click();
    await page.getByTestId('cam-v4-disconnect-btn').click();
    await expect(page.getByTestId('cam-v4-link-pill')).toHaveText('Disconnected');
    await expect(page.getByTestId('cam-v4-hold-btn')).toBeDisabled();
  });

  test('keeps the live panel clear of the inner-screen crease with >=44px Hold/STOP', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen check');
    await openLinkPanel(page);
    const box = await page.getByTestId('cam-v4-controller-panel').boundingBox();
    expect(box).not.toBeNull();
    expect((box?.x ?? 999) + (box?.width ?? 999)).toBeLessThanOrEqual(376);
    const hold = await page.getByTestId('cam-v4-hold-btn').boundingBox();
    expect(hold?.height ?? 0).toBeGreaterThanOrEqual(44);
    const connect = await page.getByTestId('cam-v4-connect-btn').boundingBox();
    expect(connect?.height ?? 0).toBeGreaterThanOrEqual(44);
    await saveShot(page, 'cam-carvera-p1-live-connect-inner');
  });
});
