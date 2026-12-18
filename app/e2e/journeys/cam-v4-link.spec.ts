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

function linkEntryPath(extraFlags: Record<string, string> = {}): string {
  const base = resolveAppEntryPath();
  const [pathname, rawSearch = ''] = base.split('?');
  const params = new URLSearchParams(rawSearch);
  if (!params.has('3da-test')) params.set('3da-test', '1');
  params.set('flag-carveraLink', '1');
  for (const [k, v] of Object.entries(extraFlags)) params.set(k, v);
  return `${pathname || '/'}?${params.toString()}`;
}

async function openLinkPanel(page: Page, extraFlags: Record<string, string> = {}): Promise<void> {
  await gotoApp(page, linkEntryPath(extraFlags));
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

  test('supports Phase 2 motion, spindle, probing, switches, power and laser behind camDirectSend', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop Phase 2 flow');
    await openLinkPanel(page, { 'flag-camDirectSend': '1' });

    await page.getByTestId('cam-v4-mock-chk').check();
    await page.getByTestId('cam-v4-connect-btn').click();
    await expect(page.getByTestId('cam-v4-link-pill')).toContainText('Connected | makera | CA1', {
      timeout: 15_000,
    });
    await expect(page.getByTestId('cam-v4-dro-x')).toContainText('12.50');

    // Real-time Hold / Resume / Cancel / STOP visible across tabs
    await expect(page.getByTestId('cam-v4-hold-btn')).toBeVisible();
    await expect(page.getByTestId('cam-v4-resume-btn')).toBeVisible();
    await expect(page.getByTestId('cam-v4-cancel-btn')).toBeVisible();
    await expect(page.getByTestId('cam-v4-stop-btn')).toBeVisible();

    await page.getByTestId('cam-v4-tab-jog').click();
    await page.getByTestId('cam-v4-jog-x-plus').click();
    await expect(page.getByTestId('cam-v4-dro-x')).toContainText('13.50', { timeout: 5_000 });

    await page.getByTestId('cam-v4-jog-mode-cont').click();
    await page.getByTestId('cam-v4-jog-y-plus').dispatchEvent('pointerdown');
    await expect(page.getByTestId('cam-v4-status-dro')).toContainText('Run', { timeout: 5_000 });
    await page.getByTestId('cam-v4-jog-y-plus').dispatchEvent('pointerup');
    await expect(page.getByTestId('cam-v4-status-dro')).toContainText('Idle', { timeout: 5_000 });

    await page.getByTestId('cam-v4-g53-go-btn').click();
    await page.getByTestId('cam-v4-m17-btn').click();
    await expect(page.getByTestId('cam-v4-feedback')).toContainText('M17');

    await page.getByTestId('cam-v4-spindle-start-btn').click();
    await expect(page.getByTestId('cam-v4-spindle-confirm-dialog')).toBeVisible();
    await page.getByTestId('cam-v4-spindle-confirm-btn').click();
    await expect(page.getByTestId('cam-v4-dro-info')).toContainText('S 12000 RPM', {
      timeout: 5_000,
    });
    await page.getByTestId('cam-v4-spindle-stop-btn').click();
    await expect(page.getByTestId('cam-v4-dro-info')).toContainText('S 0 RPM', { timeout: 5_000 });

    await page.getByTestId('cam-v4-tool-num').fill('2');
    await page.getByTestId('cam-v4-m490-btn').click();
    await expect(page.getByTestId('cam-v4-m490-checklist')).toBeVisible();
    await page.getByTestId('cam-v4-m490-send-btn').click();
    await expect(page.getByTestId('cam-v4-dro-info')).toContainText('T2', { timeout: 5_000 });
    await saveShot(page, 'cam-carvera-p2-live-jog-desktop');

    await page.getByTestId('cam-v4-tab-probe').click();
    await expect(page.getByTestId('cam-v4-stop-btn')).toBeVisible();
    await page.getByTestId('cam-v4-run-probe-btn').click();
    await expect(page.getByTestId('cam-v4-feedback')).toContainText('M460');
    await page.getByTestId('cam-v4-sw-powerfan').click();
    await expect(page.getByTestId('cam-v4-feedback')).toContainText('M801');

    await page.getByTestId('cam-v4-pwr-24-btn').click();
    await expect(page.getByTestId('cam-v4-pwr-24-confirm')).toBeVisible();
    await page.getByTestId('cam-v4-pwr-24-confirm-btn').click();
    await expect(page.getByTestId('cam-v4-feedback')).toContainText('24V off');

    await expect(page.getByTestId('cam-v4-laser-m321-btn')).toBeDisabled();
    await page.getByTestId('cam-v4-laser-chk-goggles').check();
    await page.getByTestId('cam-v4-laser-chk-cover').check();
    await page.getByTestId('cam-v4-laser-chk-stop').check();
    await expect(page.getByTestId('cam-v4-laser-m321-btn')).toBeEnabled();
    await page.getByTestId('cam-v4-laser-m321-btn').click();
    await expect(page.getByTestId('cam-v4-feedback')).toContainText('M321');
    await page.getByTestId('cam-v4-laser-m322-btn').click();
    await expect(page.getByTestId('cam-v4-feedback')).toContainText('M322');
    await saveShot(page, 'cam-carvera-p2-live-hw-desktop');
  });

  test('keeps the live panel clear of the inner-screen crease with >=44px Phase 2 controls', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen check');
    await openLinkPanel(page, { 'flag-camDirectSend': '1' });
    const box = await page.getByTestId('cam-v4-controller-panel').boundingBox();
    expect(box).not.toBeNull();
    expect((box?.x ?? 999) + (box?.width ?? 999)).toBeLessThanOrEqual(376);
    const hold = await page.getByTestId('cam-v4-hold-btn').boundingBox();
    expect(hold?.height ?? 0).toBeGreaterThanOrEqual(44);
    const connect = await page.getByTestId('cam-v4-connect-btn').boundingBox();
    expect(connect?.height ?? 0).toBeGreaterThanOrEqual(44);

    await page.getByTestId('cam-v4-mock-chk').check();
    await page.getByTestId('cam-v4-connect-btn').click();
    await expect(page.getByTestId('cam-v4-link-pill')).toContainText('Connected', {
      timeout: 15_000,
    });
    await page.getByTestId('cam-v4-tab-jog').click();
    const jogBtn = await page.getByTestId('cam-v4-jog-y-plus').boundingBox();
    expect(jogBtn?.height ?? 0).toBeGreaterThanOrEqual(44);
    const jogBox = await page.getByTestId('cam-v4-controller-panel').boundingBox();
    expect((jogBox?.x ?? 999) + (jogBox?.width ?? 999)).toBeLessThanOrEqual(376);

    await page.getByTestId('cam-v4-tab-probe').click();
    const probeBtn = await page.getByTestId('cam-v4-run-probe-btn').boundingBox();
    expect(probeBtn?.height ?? 0).toBeGreaterThanOrEqual(44);
    await saveShot(page, 'cam-carvera-p2-live-inner');

    await page.getByTestId('cam-v4-tab-connect').click();
    const refreshBtn = await page.getByTestId('cam-v4-sd-refresh-btn').boundingBox();
    expect(refreshBtn?.height ?? 0).toBeGreaterThanOrEqual(44);
    const playBtn = await page.getByTestId('cam-v4-play-btn').boundingBox();
    expect(playBtn?.height ?? 0).toBeGreaterThanOrEqual(44);
    const connBox = await page.getByTestId('cam-v4-controller-panel').boundingBox();
    expect((connBox?.x ?? 999) + (connBox?.width ?? 999)).toBeLessThanOrEqual(376);
  });

  test('supports Phase 3 Post Send to Carvera, 0xB0-0xB6 upload, SD list/rm and 3-check Play SD behind camDirectSend', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop Phase 3 transfer flow');

    // 1. Default camDirectSend=false: offline Download .nc stays enabled, Send to Carvera gated.
    await gotoApp(page, linkEntryPath());
    await page.keyboard.press('Alt+6');
    await page.getByTestId('rail-cam-ops25d').click();
    await page.getByTestId('cam-25d-kind-facing').click();
    await page.getByTestId('cam-25d-generate').click();
    await expect(page.getByTestId('cam-25d-summary')).toBeVisible({ timeout: 25_000 });
    await page.getByTestId('cam-25d-close').click();
    await page.getByTestId('rail-cam-post').click();
    await expect(page.getByTestId('cam-post-panel')).toBeVisible();
    await expect(page.getByTestId('cam-post-download-nc')).toBeEnabled();
    await expect(page.getByTestId('cam-post-send-gated-note')).toBeVisible();
    await expect(page.getByTestId('cam-post-send-carvera')).toBeDisabled();

    // 2. With camDirectSend=1: Send to Carvera stages G-code -> Refresh SD -> Upload -> 3-check Play -> STOP.
    await gotoApp(page, linkEntryPath({ 'flag-camDirectSend': '1' }));
    await page.keyboard.press('Alt+6');
    await page.getByTestId('rail-cam-ops25d').click();
    await page.getByTestId('cam-25d-kind-facing').click();
    await page.getByTestId('cam-25d-generate').click();
    await expect(page.getByTestId('cam-25d-summary')).toBeVisible({ timeout: 25_000 });
    await page.getByTestId('cam-25d-close').click();
    await page.getByTestId('rail-cam-post').click();
    await expect(page.getByTestId('cam-post-send-carvera')).toBeEnabled();
    await page.getByTestId('cam-post-send-carvera').click();
    await expect(page.getByTestId('cam-v4-controller-panel')).toBeVisible();
    await expect(page.getByTestId('cam-v4-staged-box')).toContainText('B');

    await page.getByTestId('cam-v4-mock-chk').check();
    await page.getByTestId('cam-v4-connect-btn').click();
    await expect(page.getByTestId('cam-v4-link-pill')).toContainText('Connected | makera | CA1', {
      timeout: 15_000,
    });

    await page.getByTestId('cam-v4-sd-refresh-btn').click();
    await expect(page.getByTestId('cam-v4-sd-list')).toContainText('facing_100x60.nc', {
      timeout: 5_000,
    });

    await page.getByTestId('cam-v4-upload-btn').click();
    await expect(page.getByTestId('cam-v4-upload-progress')).toContainText('stage: done', {
      timeout: 10_000,
    });
    await expect(page.getByTestId('cam-v4-status-dro')).toContainText('Idle');

    await page.getByTestId('cam-v4-play-btn').click();
    await expect(page.getByTestId('cam-v4-play-confirm-dialog')).toBeVisible();
    await expect(page.getByTestId('cam-v4-play-confirm-btn')).toBeDisabled();
    await page.getByTestId('cam-v4-play-chk-present').check();
    await page.getByTestId('cam-v4-play-chk-setup').check();
    await page.getByTestId('cam-v4-play-chk-clear').check();
    await expect(page.getByTestId('cam-v4-play-confirm-btn')).toBeEnabled();
    await page.getByTestId('cam-v4-play-confirm-btn').click();
    await expect(page.getByTestId('cam-v4-status-dro')).toContainText('Run', { timeout: 5_000 });
    await page.getByTestId('cam-v4-stop-btn').click();
    await expect(page.getByTestId('cam-v4-status-dro')).toContainText('Alarm', { timeout: 5_000 });
  });

  test('supports Phase 4 Wi-Fi bridge setup, UDP 3333 discovery picker, keepalive and busy guard behind carveraWifiBridge', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop Phase 4 Wi-Fi bridge flow');

    // 1. Default carveraWifiBridge=false: selecting ws-bridge shows gated notice & disables Connect.
    await openLinkPanel(page);
    await page.getByTestId('cam-v4-transport-select').selectOption('ws-bridge');
    await expect(page.getByTestId('cam-v4-wifi-gated-note')).toBeVisible();
    await expect(page.getByTestId('cam-v4-connect-btn')).toBeDisabled();

    // 2. With carveraWifiBridge=1: Test Bridge -> Listen UDP 3333 -> Idle vs Busy -> Connect -> Switch.
    await openLinkPanel(page, { 'flag-carveraWifiBridge': '1' });
    await page.getByTestId('cam-v4-transport-select').selectOption('ws-bridge');
    await page.getByTestId('cam-v4-mock-chk').check();
    await page.getByTestId('cam-v4-wifi-health-btn').click();
    await expect(page.getByTestId('cam-v4-wifi-status-msg')).toContainText('healthy', {
      timeout: 5_000,
    });

    await page.getByTestId('cam-v4-wifi-discover-btn').click();
    const idleBtn = page.getByTestId('cam-v4-wifi-machine-carvera-air-01');
    const busyBtn = page.getByTestId('cam-v4-wifi-machine-carvera-air-02');
    await expect(idleBtn).toBeVisible();
    await expect(idleBtn).toBeEnabled();
    await expect(page.getByTestId('cam-v4-wifi-badge-carvera-air-01')).toContainText('Idle');
    await expect(busyBtn).toBeDisabled();
    await expect(page.getByTestId('cam-v4-wifi-badge-carvera-air-02')).toContainText(
      'Busy (1 client)',
    );

    await expect(page.getByTestId('cam-v4-connect-btn')).toBeEnabled();
    await page.getByTestId('cam-v4-connect-btn').click();
    await expect(page.getByTestId('cam-v4-link-pill')).toContainText(
      'Connected | makera | CA1 | Wi-Fi 2222',
      { timeout: 15_000 },
    );
    await expect(page.getByTestId('cam-v4-wifi-connected-box')).toContainText('8192 B');
    await expect(page.getByTestId('cam-v4-wifi-keepalive')).toContainText('10.0s idle limit');

    await page.getByTestId('cam-v4-wifi-switch-btn').click();
    await expect(page.getByTestId('cam-v4-wifi-panel')).toBeVisible({ timeout: 5_000 });
  });

  test('keeps Phase 4 Wi-Fi discovery and picker clear of inner-screen crease with >=44px controls', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen Phase 4 check');
    await openLinkPanel(page, { 'flag-carveraWifiBridge': '1' });
    await page.getByTestId('cam-v4-transport-select').selectOption('ws-bridge');
    await page.getByTestId('cam-v4-mock-chk').check();

    const discoverBtn = page.getByTestId('cam-v4-wifi-discover-btn');
    const discBox = await discoverBtn.boundingBox();
    expect(discBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    await discoverBtn.click();

    const idleBox = await page.getByTestId('cam-v4-wifi-machine-carvera-air-01').boundingBox();
    expect(idleBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    const panelBox = await page.getByTestId('cam-v4-controller-panel').boundingBox();
    expect((panelBox?.x ?? 999) + (panelBox?.width ?? 999)).toBeLessThanOrEqual(376);
  });
});
