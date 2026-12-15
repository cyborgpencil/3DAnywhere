import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, gotoApp, resolveAppEntryPath, type HarnessClient } from '../drivers';

const KERNEL_WAIT_MS = 480_000;

function hooksEnabledEntryPath(): string {
  const base = resolveAppEntryPath();
  const [pathname, rawSearch = ''] = base.split('?');
  const params = new URLSearchParams(rawSearch);
  if (!params.has('3da-test')) params.set('3da-test', '1');
  params.set('flag-paramHooks', '1');
  return `${pathname || '/'}?${params.toString()}`;
}

async function openParamAddonFromPartMore(page: Page, isTouch = false): Promise<void> {
  if (isTouch) {
    await page.getByTestId('mode-dropdown').tap();
    await page.getByTestId('mode-part').tap();
    await page.getByTestId('rail-part-more').tap();
    await page.getByTestId('part-more-param-addon').tap();
  } else {
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
  }
  await expect(page.getByTestId('param-addon-panel')).toBeVisible();
}

async function readGhostFingerprint(page: Page): Promise<string> {
  return (await page.getByTestId('param-addon-panel').getAttribute('data-ghost-fingerprint')) ?? '';
}

async function expectGhostChange(
  page: Page,
  prevFp: string,
  act: () => Promise<void>,
): Promise<string> {
  await act();
  let nextFp = '';
  await expect
    .poll(
      async () => {
        nextFp = await readGhostFingerprint(page);
        return nextFp;
      },
      { timeout: 10_000 },
    )
    .not.toBe(prevFp);
  expect(nextFp).not.toBe('');
  await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-tool-preview', 'add');
  return nextFp;
}

async function verifyLibraryAndConfigure(
  page: Page,
  defId: string,
  mutate: (prevFp: string) => Promise<void>,
): Promise<void> {
  await page.getByTestId(`param-addon-def-${defId}`).click();
  await expect.poll(async () => await readGhostFingerprint(page), { timeout: 10_000 }).not.toBe('');
  await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-tool-preview', 'add');
  await page.getByTestId('param-addon-configure').click();
  await expect(page.getByTestId('param-addon-ghost-badge')).toContainText('Live ghost');
  const startFp = await readGhostFingerprint(page);
  expect(startFp).not.toBe('');
  await mutate(startFp);
  await page.getByTestId('param-addon-back-library').click();
}

async function expectOkShapes(harness: HarnessClient, count: number): Promise<void> {
  await expect
    .poll(
      async () => {
        const model = (await harness.readHarnessState()).model;
        return model?.status === 'ok' ? model.shapes.length : -1;
      },
      { timeout: 60_000 },
    )
    .toBe(count);
}

test.use({ actionTimeout: 15_000 });

test.describe('Parametric live ghost preview across all definitions & controls', () => {
  test('desktop: every default built-in definition updates live ghost on field, dropdown, toggle, preset, and unit changes', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(180_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await gotoApp(page);
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: false });
    await openParamAddonFromPartMore(page, false);

    // 1. Bolt: head style dropdown + modeled thread toggle (adds/cuts sockets)
    await verifyLibraryAndConfigure(page, 'bolt', async (fp0) => {
      const fp1 = await expectGhostChange(page, fp0, async () => {
        await page.getByTestId('param-addon-field-headStyle').selectOption('shcs');
      });
      await expect
        .poll(async () =>
          Number(
            (await page.getByTestId('param-addon-panel').getAttribute('data-ghost-cut-tris')) ??
              '0',
          ),
        )
        .toBeGreaterThan(0);
      await expectGhostChange(page, fp1, async () => {
        await page.getByTestId('param-addon-field-modelThreads').check();
      });
    });

    // 2. Nut: cut-only bore threads toggle + clearance field
    await verifyLibraryAndConfigure(page, 'nut', async (fp0) => {
      const fp1 = await expectGhostChange(page, fp0, async () => {
        await page.getByTestId('param-addon-field-modelThreads').check();
      });
      await expectGhostChange(page, fp1, async () => {
        await page.getByTestId('param-addon-field-nutClearanceMm').fill('0.5');
      });
    });

    // 3. Case with Inserts: window cutout toggle (cut feature)
    await verifyLibraryAndConfigure(page, 'case-with-inserts', async (fp0) => {
      await expectGhostChange(page, fp0, async () => {
        await page.getByTestId('param-addon-field-windowEnabled').check();
      });
    });

    // 4. Organizer Bin: bottom style dropdown + columns integer field
    await verifyLibraryAndConfigure(page, 'organizer-bin', async (fp0) => {
      const fp1 = await expectGhostChange(page, fp0, async () => {
        await page.getByTestId('param-addon-field-bottomStyle').selectOption('rounded');
      });
      await expectGhostChange(page, fp1, async () => {
        await page.getByTestId('param-addon-field-cols').fill('4');
      });
    });

    // 5. Rugged Box: seal profile dropdown
    await verifyLibraryAndConfigure(page, 'rugged-box', async (fp0) => {
      await expectGhostChange(page, fp0, async () => {
        await page.getByTestId('param-addon-field-sealProfile').selectOption('flat-gasket');
      });
    });

    // 6. Parametric Enclosure: sheetPreset + fanSize + invalid W keeps ghost + mm/in toggle
    await verifyLibraryAndConfigure(page, 'parametric-enclosure', async (fp0) => {
      const fp1 = await expectGhostChange(page, fp0, async () => {
        await page.getByTestId('param-addon-field-sheetPreset').selectOption('baltic-18');
      });
      const fp2 = await expectGhostChange(page, fp1, async () => {
        await page.getByTestId('param-addon-field-fanSize').selectOption('140');
      });
      // Out-of-range W keeps last valid ghost visible with stale marker instead of clearing it
      await page.getByTestId('param-addon-field-W').fill('10');
      await expect(page.getByTestId('param-addon-panel')).toHaveAttribute(
        'data-ghost-stale',
        'true',
      );
      await expect(page.getByTestId('world-view-canvas')).toHaveAttribute(
        'data-tool-preview',
        'add',
      );
      await expect(page.getByTestId('param-addon-ghost-badge')).toContainText('Live ghost');
      // Restoring a valid W clears stale flag and refreshes fingerprint
      await expectGhostChange(page, fp2, async () => {
        await page.getByTestId('param-addon-field-W').fill('820');
      });
      await expect(page.getByTestId('param-addon-panel')).toHaveAttribute(
        'data-ghost-stale',
        'false',
      );
      await page.getByTestId('rail-units-toggle').click();
      await expect(page.getByTestId('param-addon-ghost-badge')).toContainText('Live ghost');
      await page.getByTestId('rail-units-toggle').click();
    });

    // 7. L-Bracket: legA field + Match Leg A quick action + legAHoles cut count
    await verifyLibraryAndConfigure(page, 'l-bracket', async (fp0) => {
      const fp1 = await expectGhostChange(page, fp0, async () => {
        await page.getByTestId('param-addon-field-legA').fill('150');
      });
      const fp2 = await expectGhostChange(page, fp1, async () => {
        await page.getByTestId('param-addon-match-leg-a').click();
      });
      await expectGhostChange(page, fp2, async () => {
        await page.getByTestId('param-addon-field-legAHoles').fill('3');
      });
    });

    // 8. Hose Connector: connector type dropdown
    await verifyLibraryAndConfigure(page, 'hose-connector', async (fp0) => {
      await expectGhostChange(page, fp0, async () => {
        await page.getByTestId('param-addon-field-connectorType').selectOption('elbow-45');
      });
    });

    // 9. Clamps: variant dropdown
    await verifyLibraryAndConfigure(page, 'clamps', async (fp0) => {
      await expectGhostChange(page, fp0, async () => {
        await page.getByTestId('param-addon-field-clampType').selectOption('corner-clamp');
      });
    });

    // 10. Track Slides: rail profile dropdown
    await verifyLibraryAndConfigure(page, 'track-slides', async (fp0) => {
      await expectGhostChange(page, fp0, async () => {
        await page.getByTestId('param-addon-field-railType').selectOption('tslot-2020');
      });
    });

    // 11. Clip Generator: profile style dropdown
    await verifyLibraryAndConfigure(page, 'clip-gen', async (fp0) => {
      await expectGhostChange(page, fp0, async () => {
        await page.getByTestId('param-addon-field-profileStyle').selectOption('rugged-clip');
      });
    });

    expect((await harness.readDocument()).parametricObjects ?? []).toHaveLength(0);
    await page.getByTestId('param-addon-close').click();
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute(
      'data-tool-preview',
      'none',
    );
    expect(errors).toEqual([]);
  });

  test('desktop: Parametric Hook (?flag-paramHooks=1) updates live ghost on presets, slider, dropdown, and flat-tip fillet', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(120_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await gotoApp(page, hooksEnabledEntryPath());
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: false });
    await openParamAddonFromPartMore(page, false);

    await page.getByTestId('param-addon-def-hook').click();
    await expect
      .poll(async () => await readGhostFingerprint(page), { timeout: 10_000 })
      .not.toBe('');
    await page.getByTestId('param-addon-configure').click();
    const fp0 = await readGhostFingerprint(page);

    const fp1 = await expectGhostChange(page, fp0, async () => {
      await page.getByTestId('param-addon-preset-j-hook').click();
    });
    const fp2 = await expectGhostChange(page, fp1, async () => {
      await page.getByTestId('param-addon-slider-endBAngleDeg').fill('45');
    });
    const fp3 = await expectGhostChange(page, fp2, async () => {
      await page.getByTestId('param-addon-field-edgeFillet').fill('2.5');
    });
    await expectGhostChange(page, fp3, async () => {
      await page.getByTestId('param-addon-field-stockShape').selectOption('round');
    });

    expect(errors).toEqual([]);
  });

  test('desktop: In Project previews generated object and re-edit updates live ghost before Update', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(240_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await gotoApp(page);
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: false });
    await harness.startKernel();
    await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
      timeout: KERNEL_WAIT_MS,
    });

    // Generate a Nut
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-nut').click();
    await expect(page.getByTestId('param-addon-panel')).toBeVisible();
    await page.getByTestId('param-addon-generate').click();
    await expectOkShapes(harness, 1);

    const doc = await harness.readDocument();
    const inst = (doc.parametricObjects ?? [])[0];
    expect(inst).toBeTruthy();
    if (!inst) return;

    // Re-open via Part › More › Parametric objects… -> In Project shows live ghost -> Edit updates live
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await page.getByTestId('param-addon-tab-project').click();
    await expect
      .poll(async () => await readGhostFingerprint(page), { timeout: 10_000 })
      .not.toBe('');
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-tool-preview', 'add');

    await page.getByTestId(`param-addon-instance-edit-${inst.id}`).click();
    const editFp0 = await readGhostFingerprint(page);
    const editFp1 = await expectGhostChange(page, editFp0, async () => {
      await page.getByTestId('param-addon-field-modelThreads').check();
    });
    await expectGhostChange(page, editFp1, async () => {
      await page.getByTestId('param-addon-field-nutStyle').selectOption('flange');
    });
    await page.getByTestId('param-addon-generate').click();
    await expectOkShapes(harness, 1);
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute(
      'data-tool-preview',
      'none',
    );
    expect(errors).toEqual([]);
  });

  test('inner-screen-touch: crease-safe panel updates live ghost on Nut cuts and L-Bracket Match Leg A', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen touch journey.');
    test.setTimeout(120_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await gotoApp(page);
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: false });
    await openParamAddonFromPartMore(page, true);

    const box = await page.getByTestId('param-addon-panel').boundingBox();
    expect(box).toBeTruthy();
    if (box) expect(box.x + box.width).toBeLessThanOrEqual(376);

    await page.getByTestId('param-addon-def-nut').tap();
    await page.getByTestId('param-addon-configure').tap();
    const nutFp0 = await readGhostFingerprint(page);
    await expectGhostChange(page, nutFp0, async () => {
      await page.getByTestId('param-addon-field-modelThreads').check();
    });

    await page.getByTestId('param-addon-back-library').tap();
    await page.getByTestId('param-addon-def-l-bracket').tap();
    await page.getByTestId('param-addon-configure').tap();
    const lbFp0 = await readGhostFingerprint(page);
    const lbFp1 = await expectGhostChange(page, lbFp0, async () => {
      await page.getByTestId('param-addon-field-legA').fill('145');
    });
    await expectGhostChange(page, lbFp1, async () => {
      await page.getByTestId('param-addon-match-leg-a').tap();
    });

    expect(errors).toEqual([]);
  });
});
