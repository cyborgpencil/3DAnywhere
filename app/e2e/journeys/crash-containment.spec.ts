import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { env } from 'node:process';
import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, gotoApp, resolveAppEntryPath } from '../drivers';

const SAMPLE_WIN_PATH = ['C:', 'Users', 'sample', 'repo', 'part.ts'].join('\\');
const SAMPLE_WIN_PREFIX = ['C:', 'Users'].join('\\');
const SAMPLE_UNIX_PATH = ['', 'Users', 'sample', 'app.ts'].join('/');
const SAMPLE_UNIX_PREFIX = ['', 'Users', 'sample'].join('/');
const SAMPLE_EMAIL = ['dev', 'example.com'].join('@');
const SAMPLE_IP_1 = ['192', '168', '1', '42'].join('.');
const SAMPLE_IP_2 = ['10', '0', '0', '8'].join('.');

function entryUrlWith(params: string): string {
  const base = resolveAppEntryPath();
  const url = new URL(base, 'http://127.0.0.1');
  if (!url.searchParams.has('3da-test')) {
    url.searchParams.set('3da-test', '1');
  }
  const extra = new URLSearchParams(params);
  for (const [key, value] of extra.entries()) {
    url.searchParams.set(key, value);
  }
  return `${url.pathname}${url.search}`;
}

function attachExpectedCrashErrorCollector(page: Page): () => void {
  const unexpectedErrors: string[] = [];
  const isExpectedTestCrash = (text: string): boolean =>
    text.includes('__Q180_') ||
    text.includes('Consider adding an error boundary') ||
    text.includes('The above error occurred in the <PanelCrashProbe>');
  page.on('pageerror', (err) => {
    if (!isExpectedTestCrash(err.message)) {
      unexpectedErrors.push(`pageerror: ${err.message}`);
    }
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      if (!isExpectedTestCrash(text)) {
        unexpectedErrors.push(`console.error: ${text}`);
      }
    }
  });
  return () => {
    expect(unexpectedErrors).toEqual([]);
  };
}

test.describe('P1-D Crash Containment & Local Crash Log', () => {
  test.use({ actionTimeout: 15_000 });

  test('isolates a forced panel throw, flushes autosave before reload, persists scrubbed entries in IDB, and copies scrubbed report in Settings', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'inner-screen-pen', 'Covered by mouse & inner touch.');
    const assertClean = attachExpectedCrashErrorCollector(page);
    const harness = createHarnessClient(page);

    await page
      .context()
      .grantPermissions(['clipboard-read', 'clipboard-write'])
      .catch(() => undefined);
    await gotoApp(page, entryUrlWith(''));
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.clearCrashLog();

    // Switch to Part mode and open Outliner.
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    if ((await page.getByTestId('outliner-panel').count()) === 0) {
      await page.getByTestId('rail-pull-right').click();
    }
    await expect(page.getByTestId('outliner-panel')).toBeVisible();

    const beforeDoc = await harness.readDocument();
    expect(beforeDoc.id).toBeTruthy();

    // Force a render crash inside the Outliner panel containing synthetic sensitive strings.
    await harness.forcePanelCrash(
      'outliner',
      `__Q180_PANEL_CRASH__ at ${SAMPLE_WIN_PATH} for ${SAMPLE_EMAIL} ${SAMPLE_IP_1}`,
    );

    const card = page.getByTestId('panel-error-card');
    await expect(card).toBeVisible();
    await expect(card).toHaveAttribute('data-boundary-id', 'outliner');

    const cardMsg = (await page.getByTestId('panel-error-message').textContent()) ?? '';
    expect(cardMsg).toContain('__Q180_PANEL_CRASH__');
    expect(cardMsg).not.toContain(SAMPLE_WIN_PREFIX);
    expect(cardMsg).not.toContain(SAMPLE_EMAIL);
    expect(cardMsg).not.toContain(SAMPLE_IP_1);

    const shotDir = env.CRASH_SHOT_DIR;
    if (shotDir) {
      if (!existsSync(shotDir)) mkdirSync(shotDir, { recursive: true });
      const fname =
        testInfo.project.name === 'inner-screen-touch'
          ? 'app-02-panel-error-inner.png'
          : 'app-01-panel-error-desktop.png';
      await page.screenshot({ path: join(shotDir, fname) });
    }

    // On inner screen (752x835), card must remain left of the x=376 fold crease with >= 44 px tap target.
    const reloadBtn = page.getByTestId('panel-error-reload');
    if (testInfo.project.name === 'inner-screen-touch') {
      const cardBox = await card.boundingBox();
      const btnBox = await reloadBtn.boundingBox();
      expect(cardBox).not.toBeNull();
      expect(btnBox).not.toBeNull();
      expect((cardBox?.x ?? 0) + (cardBox?.width ?? 0)).toBeLessThanOrEqual(376);
      expect(btnBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    }

    // Rest of the app stays usable while Outliner is in its error fallback (switch to Sketch mode & pick Line tool).
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-sketch').click();
    await page.getByTestId('rail-tool-sketch.line').click();
    expect((await harness.readHarnessState()).tool.activeToolId).toBe('sketch.line');
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();

    // Reload this panel: must flush autosave first and restore Outliner cleanly.
    const diagBeforeReload = await harness.readCrashContainmentState();
    await reloadBtn.click();
    await expect(card).toHaveCount(0);
    await expect(page.getByTestId('outliner-panel')).toBeVisible();

    const diagAfterReload = await harness.readCrashContainmentState();
    expect(diagAfterReload.lastAutosaveFlushAt ?? 0).toBeGreaterThan(
      diagBeforeReload.lastAutosaveFlushAt ?? 0,
    );

    // Also record global window error + unhandledrejection + verify IndexedDB persistence across page reload.
    await page.evaluate(
      ({ unixPath, ip2, email }) => {
        window.dispatchEvent(
          new ErrorEvent('error', {
            message: `__Q180_WIN_ERR__ ${unixPath} ${ip2}`,
          }),
        );
        const evt = new Event('unhandledrejection') as Event & { reason?: unknown };
        Object.defineProperty(evt, 'reason', {
          value: new Error(`__Q180_REJ__ ${email}`),
        });
        window.dispatchEvent(evt);
      },
      { unixPath: SAMPLE_UNIX_PATH, ip2: SAMPLE_IP_2, email: SAMPLE_EMAIL },
    );
    await page.waitForTimeout(200);

    await page.reload();
    await page.getByTestId('test-harness-state').waitFor({ state: 'attached', timeout: 30_000 });

    const diagPersisted = await harness.readCrashContainmentState();
    expect(diagPersisted.count).toBeGreaterThanOrEqual(3);
    expect(diagPersisted.count).toBeLessThanOrEqual(50);

    // Settings "Copy error report" copies the scrubbed crash log report with zero personal data.
    await page.getByTestId('rail-settings').click();
    const copyBtn = page.getByTestId('settings-copy-error-report');
    await expect(copyBtn).toBeVisible();
    if (shotDir && testInfo.project.name === 'desktop-mouse') {
      await page.screenshot({ path: join(shotDir, 'app-03-settings-copy-report.png') });
    }
    await copyBtn.click();

    await expect
      .poll(async () => (await harness.readCrashContainmentState()).lastCopiedReport ?? '')
      .toContain('__Q180_PANEL_CRASH__');

    const finalDiag = await harness.readCrashContainmentState();
    const report = finalDiag.lastCopiedReport ?? '';
    expect(report).toContain('3DAnywhere Error Report');
    expect(report).toContain('__Q180_PANEL_CRASH__');
    expect(report).toContain('__Q180_WIN_ERR__');
    expect(report).toContain('__Q180_REJ__');
    expect(report).not.toContain(SAMPLE_WIN_PREFIX);
    expect(report).not.toContain(SAMPLE_UNIX_PREFIX);
    expect(report).not.toContain(SAMPLE_EMAIL);
    expect(report).not.toContain(SAMPLE_IP_1);
    expect(report).not.toContain(SAMPLE_IP_2);

    assertClean();
  });

  test('allows explicit opt-out via ?flag-crashContainment=0', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop opt-out parity check.');
    const assertClean = attachExpectedCrashErrorCollector(page);
    const harness = createHarnessClient(page);

    await gotoApp(page, entryUrlWith('flag-crashContainment=0'));
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await page.getByTestId('rail-settings').click();
    await expect(page.getByTestId('settings-menu')).toBeVisible();
    await expect(page.getByTestId('settings-copy-error-report')).toHaveCount(0);

    assertClean();
  });
});
