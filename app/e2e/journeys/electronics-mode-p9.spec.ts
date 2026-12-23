import * as fs from 'node:fs';
import * as path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { gotoApp } from '../drivers';

const PROOF_DIR = process.env.ELEC_PROOF_DIR ?? '';

function saveProof(page: Page, name: string): Promise<void> {
  if (!PROOF_DIR) return Promise.resolve();
  fs.mkdirSync(PROOF_DIR, { recursive: true });
  return page.screenshot({ path: path.join(PROOF_DIR, name) }).then(() => undefined);
}

test('Electronics Mode Phase 9 — Offline SPICE Worker, Waveforms & SI/Thermal Estimates', async ({
  page,
}, testInfo) => {
  const isInner = testInfo.project.name === 'inner-screen-touch';
  const errors: string[] = [];
  page.on('pageerror', (err) => {
    errors.push(String(err));
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });

  await gotoApp(page);
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-electronics').click();
  await expect(page.getByTestId('electronics-workspace')).toBeVisible();

  // Switch to Sim workspace
  await page.getByTestId('elec-view-sim').click();
  await expect(page.getByTestId('sim-waveform-canvas')).toBeVisible();

  // Verify inner-screen crease safety on the 6-tab switcher
  if (isInner) {
    const swBox = await page.locator('.elec-view-switch').boundingBox();
    expect(swBox).not.toBeNull();
    expect((swBox?.x ?? 0) + (swBox?.width ?? 0)).toBeLessThanOrEqual(376);
  }

  // Run AC Bode simulation in lazy worker & assert waveform shifts after pan/zoom
  await page.getByTestId('sim-analysis-ac').click();
  await page.getByTestId('sim-run-btn').click();
  const trace0 = page.getByTestId('sim-wave-trace-0');
  await expect(trace0).toBeVisible({ timeout: 15_000 });
  const box0 = await trace0.boundingBox();
  expect(box0).not.toBeNull();
  await page.getByTestId('sim-pan-right').click();
  const boxPan = await trace0.boundingBox();
  expect(Math.abs((boxPan?.x ?? 0) - (box0?.x ?? 0))).toBeGreaterThan(5);
  await page.getByTestId('sim-zoom-in').click();
  const boxZoom = await trace0.boundingBox();
  expect(Math.abs((boxZoom?.width ?? 0) - (boxPan?.width ?? 0))).toBeGreaterThan(2);
  await page.getByTestId('sim-zoom-fit').click();

  // Verify OFFLINE ESTIMATE banner and Thermal readout
  if (isInner) await page.getByTestId('sim-tab-thermal').click();
  else await page.getByTestId('sim-est-tab-thermal').click();
  await expect(page.getByTestId('sim-estimate-banner')).toContainText('OFFLINE ESTIMATE');
  await expect(page.getByTestId('sim-thermal-section')).toContainText('ESTIMATE ONLY');

  if (isInner) await page.getByTestId('sim-tab-setup').click();
  await saveProof(
    page,
    isInner ? 'app-electronics-p9-inner-sim.png' : 'app-electronics-p9-desktop-sim.png',
  );

  // Also run Transient & DC OP quickly
  await page.getByTestId('sim-analysis-tran').click();
  await page.getByTestId('sim-run-btn').click();
  await expect(page.getByTestId('sim-status-box')).toContainText('TRAN ok', { timeout: 15_000 });

  await page.getByTestId('sim-analysis-op').click();
  await page.getByTestId('sim-run-btn').click();
  await expect(page.getByTestId('sim-status-box')).toContainText('OP ok', { timeout: 15_000 });

  expect(errors, `Console/page errors: ${errors.join('\n')}`).toEqual([]);
});
