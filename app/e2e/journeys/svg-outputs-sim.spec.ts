import { expect, test, type Worker as PwWorker } from '@playwright/test';
import { gotoApp, createHarnessClient, createInputDriver } from '../drivers';

function isSimWorker(worker: PwWorker): boolean {
  return worker.url().includes('cncSimulation.worker');
}

test.describe('SVG outputs step 7: 2.5D CNC simulation', () => {
  test('simulates Carvera Air .nc output in a dedicated worker, checks below-bottom note and rapid checks, scrubs, plays, jumps, closes worker on Back/Esc, and exports', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse only journey.');
    test.setTimeout(120_000);

    const simWorkers: PwWorker[] = [];
    const closedWorkers = new Set<PwWorker>();
    const onWorker = (worker: PwWorker): void => {
      if (!isSimWorker(worker)) return;
      simWorkers.push(worker);
      worker.on('close', () => {
        closedWorkers.add(worker);
      });
    };
    page.on('worker', onWorker);

    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);
    try {
      await harness.waitForSolverReady();
      await harness.reset({ deterministicIds: true, withActiveSketch: true });

      // Draw a 60 x 40 mm rectangle (x: 10..70 mm, y: -20..20 mm) on Cut layer.
      await page.getByTestId('rail-tool-sketch.rect').click();
      await driver.tap({ dx: 40, dy: 80 });
      await driver.tap({ dx: 280, dy: -80 });
      await page.getByTestId('tool-popup-apply').click();

      // Draw a Ø 20 mm circle inside it (center 40,0 mm = dx 160, rim 50,0 mm = dx 200).
      await page.getByTestId('rail-tool-sketch.circle').click();
      await driver.tap({ dx: 160, dy: 0 });
      await driver.tap({ dx: 200, dy: 0 });
      await page.getByTestId('tool-popup-apply').click();

      // Leave Circle tool and select the circle by tapping its rim.
      await page.keyboard.press('Escape');
      await driver.tap({ dx: 200, dy: 0 });

      // Enter SVG Mode (Alt+4), open Layers, add Engrave layer, and move the circle to it.
      await page.keyboard.press('Alt+4');
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'svg');
      await page.getByTestId('rail-svg-layers').click();
      await page.getByTestId('layers-new-btn').click();
      const docWithLayer = await harness.readDocument();
      const sk = docWithLayer.nodes[docWithLayer.activeSketchId ?? ''];
      if (sk?.kind !== 'sketch') throw new Error('Expected active sketch');
      const engraveLayer = sk.layers?.find((l) => l.name === 'Engrave');
      expect(engraveLayer).toBeDefined();
      if (!engraveLayer) return;

      await page.getByTestId('layers-selection-target').selectOption(engraveLayer.id);
      await expect
        .poll(async () => {
          const d = await harness.readDocument();
          const curSk = d.nodes[d.activeSketchId ?? ''];
          if (curSk?.kind !== 'sketch') return null;
          const cir = Object.values(curSk.entities).find((e) => e.kind === 'circle');
          return cir?.layerId ?? null;
        })
        .toBe(engraveLayer.id);

      // Open Files > Export for machine…, select CNC router, set Engrave to Pocket depth 2 T1.
      await page.getByTestId('bottom-files').click();
      await page.getByTestId('files-export-machine').click();
      await expect(page.getByTestId('export-machine-dialog')).toBeVisible();
      await page.getByTestId('machine-kind-cnc-router').click();
      await page.getByTestId(`machine-cnc-op-${engraveLayer.id}`).selectOption('pocket');
      await page.getByTestId(`machine-cnc-depth-${engraveLayer.id}`).fill('2');
      await page.getByTestId(`machine-cnc-tool-${engraveLayer.id}`).selectOption('t1');

      // Click Simulate and wait for the dedicated simulation worker to spawn and finish.
      expect(page.workers().filter(isSimWorker)).toHaveLength(0);
      await expect(page.getByTestId('machine-simulate')).toBeEnabled();
      await page.getByTestId('machine-simulate').click();
      await expect.poll(() => simWorkers.length).toBe(1);
      await expect(page.getByTestId('machine-sim-panel')).toBeVisible();
      await expect(page.getByTestId('machine-sim-play')).toBeEnabled();

      // At time 0: Material removed is 0 and canvas painted cells is 0.
      await expect(page.getByTestId('machine-sim-removed')).toHaveAttribute(
        'data-removed-mm3',
        '0',
      );
      await expect(page.getByTestId('machine-sim-canvas')).toHaveAttribute('data-painted', '0');

      // Scrub to 600: material removed > 0, painted > 0, tool marker visible, capture screenshot.
      await page.getByTestId('machine-sim-scrub').fill('600');
      await expect
        .poll(async () =>
          Number(await page.getByTestId('machine-sim-removed').getAttribute('data-removed-mm3')),
        )
        .toBeGreaterThan(0);
      await expect
        .poll(async () =>
          Number(await page.getByTestId('machine-sim-canvas').getAttribute('data-painted')),
        )
        .toBeGreaterThan(0);
      await expect(page.getByTestId('machine-sim-tool')).toBeVisible();

      const shot = testInfo.outputPath('svg-out-06-built.png');
      await page.screenshot({ path: shot });
      await testInfo.attach('svg-out-06-built.png', { path: shot, contentType: 'image/png' });

      // Scrub to 1000: check below-bottom note (0.20 mm) and rapid none.
      await page.getByTestId('machine-sim-scrub').fill('1000');
      await expect(page.getByTestId('machine-sim-checks-bottom')).toContainText('note');
      await expect(page.getByTestId('machine-sim-checks-bottom')).toContainText('0.20 mm');
      await expect(page.getByTestId('machine-sim-checks-rapid')).toContainText('none');

      // Click the flag line to jump to its start (scrub moves < 1000).
      await page.getByTestId('machine-sim-flag-0').click();
      await expect
        .poll(async () => Number(await page.getByTestId('machine-sim-scrub').inputValue()))
        .toBeLessThan(1000);

      // Play at 300x and assert time advances.
      const beforeTime = await page.getByTestId('machine-sim-time').textContent();
      await page.getByTestId('machine-sim-speed-300').click();
      await page.getByTestId('machine-sim-play').click();
      await expect
        .poll(async () => await page.getByTestId('machine-sim-time').textContent())
        .not.toBe(beforeTime);

      // Click Back and verify Export dialog reopens and the first simulation worker closed.
      await page.getByTestId('machine-sim-back').click();
      await expect(page.getByTestId('export-machine-dialog')).toBeVisible();
      await expect(page.getByTestId('machine-kind-cnc-router')).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      await expect
        .poll(() => {
          const w = simWorkers[0];
          return w ? closedWorkers.has(w) : false;
        })
        .toBe(true);
      await expect.poll(() => page.workers().filter(isSimWorker).length).toBe(0);

      // Second pass: open Simulate, press Esc, verify dialog reopens and the worker closed.
      await page.getByTestId('machine-simulate').click();
      await expect.poll(() => simWorkers.length).toBe(2);
      await expect(page.getByTestId('machine-sim-panel')).toBeVisible();
      await expect(page.getByTestId('machine-sim-play')).toBeEnabled();
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('export-machine-dialog')).toBeVisible();
      await expect
        .poll(() => {
          const w = simWorkers[1];
          return w ? closedWorkers.has(w) : false;
        })
        .toBe(true);
      await expect.poll(() => page.workers().filter(isSimWorker).length).toBe(0);

      // Open Simulate again, click Export, and verify the third worker closes too.
      await page.getByTestId('machine-simulate').click();
      await expect.poll(() => simWorkers.length).toBe(3);
      await expect(page.getByTestId('machine-sim-panel')).toBeVisible();
      await expect(page.getByTestId('machine-sim-play')).toBeEnabled();
      const downloadPromise = page.waitForEvent('download');
      await page.getByTestId('machine-sim-export').click();
      const download = await downloadPromise;
      expect(download.suggestedFilename()).toBe('untitled.nc');
      await expect
        .poll(() => {
          const w = simWorkers[2];
          return w ? closedWorkers.has(w) : false;
        })
        .toBe(true);
      await expect.poll(() => page.workers().filter(isSimWorker).length).toBe(0);
    } finally {
      page.off('worker', onWorker);
      await driver.dispose();
    }
  });
});
