import { join } from 'node:path';
import { writeFileSync } from 'node:fs';
import { env } from 'node:process';
import { expect, test, type Page } from '@playwright/test';
import type { BridgeFeature, ProjectDocument } from '@3da/core';
import { projectWorldToScreen } from '@3da/render';
import {
  createHarnessClient,
  createInputDriver,
  enterNumericValue,
  gotoApp,
  type HarnessClient,
  type InputDriver,
} from '../drivers';
import { settledCamera } from '../drivers/cameraFrames';
import { setupBridgeScene } from '../frame-check/scenarios/bridge';
import {
  buildModel1LBracketArchive,
  buildMultiBodyThreeWallArchive,
  buildSameBodyUArchive,
  buildSupportCBracketArchive,
  buildThreeWallArchive,
} from './bridgeSupportFixtures';
import { pickSelectMode } from '../drivers/selectOptions';

function findBridgeFeature(doc: ProjectDocument): BridgeFeature | undefined {
  const comp = doc.nodes[doc.activeComponentId];
  if (comp?.kind !== 'component') return undefined;
  return comp.features.find((f): f is BridgeFeature => f.kind === 'bridge');
}

async function tapWorldPoint(
  page: Page,
  harness: HarnessClient,
  driver: InputDriver,
  pt: { readonly x: number; readonly y: number; readonly z: number },
): Promise<void> {
  const camera = await settledCamera(() => harness.readHarnessState());
  const box = await page.getByTestId('world-view-canvas').boundingBox();
  if (!box) throw new Error('world-view-canvas missing boundingBox');
  const scr = projectWorldToScreen(pt, camera, { width: box.width, height: box.height });
  await driver.tap({ dx: scr.x - box.width / 2, dy: scr.y - box.height / 2 });
}

test.describe('Part mode Bridge tool', () => {
  test('desktop-mouse: face-center points, Result gating, live preview, Move recompute, Undo/Redo, .3da, re-edit + Fillet, missing node warning', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(150_000);

    await gotoApp(page);
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);

    try {
      await setupBridgeScene(page, harness, driver);

      // Opening Bridge auto-fills two visible points, shows live preview + chip, and leaves OK disabled until Result is picked.
      await page.getByTestId('rail-part-bridge').click();
      await expect(page.getByTestId('bridge-panel')).toBeVisible();
      await expect(page.getByTestId('bridge-node-chip-0')).not.toContainText('Pick node 1');
      await expect(page.getByTestId('bridge-node-chip-1')).not.toContainText('Pick node 2');
      await expect(page.getByTestId('bridge-length-chip')).toBeVisible();
      await expect(page.getByTestId('world-view-canvas')).toHaveAttribute(
        'data-tool-preview',
        'add',
        {
          timeout: 60_000,
        },
      );
      await expect(page.getByTestId('bridge-ok')).toBeDisabled();
      await page.screenshot({ path: testInfo.outputPath('built-bridge-desktop.png') });

      // Result: New body creates Bridge 1 body and returns to Select.
      await page.getByTestId('bridge-result-new').check();
      await expect(page.getByTestId('bridge-ok')).toBeEnabled();
      await page.getByTestId('bridge-ok').click();
      await expect(page.getByTestId('bridge-panel')).toHaveCount(0);
      await expect(page.getByTestId('rail-select')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '3', {
        timeout: 60_000,
      });

      const docAfterCreate = await harness.readDocument();
      const createdBridge = findBridgeFeature(docAfterCreate);
      if (!createdBridge) throw new Error('Bridge feature missing after apply');
      const bridgeId = createdBridge.id;
      const shapesAfter = (await harness.readHarnessState()).model?.shapes ?? [];
      const beforeBridgeShape = shapesAfter.find((s) => s.featureId === bridgeId);
      if (!beforeBridgeShape) throw new Error('Bridge shape missing after apply');
      const initialMaxX = beforeBridgeShape.boundingBoxMm.max.x;
      const body2Shape = shapesAfter
        .filter((s) => s.featureId !== bridgeId)
        .sort((a, b) => b.boundingBoxMm.max.x - a.boundingBoxMm.max.x)[0];
      if (!body2Shape) throw new Error('Body 2 missing after create');
      const b2 = body2Shape.boundingBoxMm;
      const pt2 = { x: (b2.min.x + b2.max.x) / 2, y: (b2.min.y + b2.max.y) / 2, z: b2.max.z };

      // Move body 2 along X -> Bridge 1 span recomputes.
      await pickSelectMode(page, 'body');
      await tapWorldPoint(page, harness, driver, pt2);
      await page.keyboard.press('g');
      await expect(page.getByTestId('move-panel')).toBeVisible();
      await page.getByTestId('move-x').click();
      await enterNumericValue(page, 'mouse', '15', 'apply');
      await expect(page.getByTestId('move-panel')).toHaveCount(0);
      await expect
        .poll(
          async () => {
            const sh = (await harness.readHarnessState()).model?.shapes.find(
              (s) => s.featureId === bridgeId,
            );
            return (sh?.boundingBoxMm.max.x ?? initialMaxX) - initialMaxX;
          },
          { timeout: 60_000 },
        )
        .toBeGreaterThan(10);

      // Undo Move + Undo Bridge -> Redo restores.
      await page.keyboard.press('Control+z');
      await page.keyboard.press('Control+z');
      await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '2', {
        timeout: 60_000,
      });
      await page.keyboard.press('Control+y');
      await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '3', {
        timeout: 60_000,
      });

      // .3da export -> New project -> Import .3da preserves Bridge 1 cleanly.
      await page.getByTestId('bottom-files').click();
      const download = page.waitForEvent('download');
      await page.getByTestId('files-export-3da').click();
      const archivePath = testInfo.outputPath('bridge-roundtrip.3da');
      await (await download).saveAs(archivePath);
      if (!(await page.getByTestId('files-menu').isVisible())) {
        await page.getByTestId('bottom-files').click();
      }
      await page.getByTestId('files-new-project').click();
      await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '0', {
        timeout: 30_000,
      });
      await page.getByTestId('file-open-input').setInputFiles(archivePath);
      await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '3', {
        timeout: 60_000,
      });

      // Reopen Bridge 1 from Features -> increase Width to 14 mm -> switch to Join both bodies -> applies cleanly.
      await page.getByTestId('rail-features').click();
      await expect(page.getByTestId('features-panel')).toBeVisible();
      await page.getByTestId(`timeline-edit-${bridgeId}`).click();
      await expect(page.getByTestId('bridge-panel')).toBeVisible();
      await page.getByTestId('bridge-width').click();
      await enterNumericValue(page, 'mouse', '14', 'done');
      await page.getByTestId('bridge-result-join').check();
      await page.getByTestId('bridge-ok').click();
      await expect(page.getByTestId('bridge-panel')).toHaveCount(0);
      await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '1', {
        timeout: 60_000,
      });

      // Open Sketch 2 via Outliner in 3D view, pick & delete node -> back to Part -> Bridge keeps shape with warning & shows banner on re-edit.
      const docWithBridge = await harness.readDocument();
      const editedBridge = findBridgeFeature(docWithBridge);
      if (!editedBridge?.nodeB) throw new Error('Bridge feature missing before delete-node test');
      const nodeB = editedBridge.nodeB;
      const sk2 = docWithBridge.nodes[nodeB.sketchId];
      expect(sk2?.kind).toBe('sketch');
      await page.getByTestId('rail-pull-right').click();
      await expect(page.getByTestId('outliner-panel')).toBeVisible();
      await page.getByTestId(`outliner-name-${nodeB.sketchId}`).dblclick();
      if (await page.getByTestId('outliner-close').isVisible()) {
        await page.getByTestId('outliner-close').click();
      }
      await page.getByTestId('rail-select').click();
      await tapWorldPoint(page, harness, driver, pt2);
      await page.keyboard.press('Delete');
      await expect
        .poll(
          async () => {
            const d = await harness.readDocument();
            const s = d.nodes[nodeB.sketchId];
            return s?.kind === 'sketch' ? Boolean(s.entities[nodeB.pointId]) : true;
          },
          { timeout: 15_000 },
        )
        .toBe(false);
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '2', {
        timeout: 60_000,
      });
      await page.getByTestId('rail-features').click();
      await expect(page.getByTestId(`timeline-item-${bridgeId}`)).toHaveAttribute(
        'data-status',
        'warning',
        {
          timeout: 30_000,
        },
      );
      await page.getByTestId(`timeline-edit-${bridgeId}`).click();
      await expect(page.getByTestId('bridge-warning-banner')).toBeVisible();
    } finally {
      await driver.dispose();
    }
  });

  test('inner-screen-touch: opens bottom-sheet Bridge panel and creates New body bridge', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen touch journey.');
    test.setTimeout(150_000);

    await gotoApp(page);
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);
    try {
      await setupBridgeScene(page, harness, driver);
      await page.getByTestId('rail-part-bridge').click();
      const panel = page.getByTestId('bridge-panel');
      await expect(panel).toBeVisible();
      const box = await panel.boundingBox();
      if (!box) throw new Error('Bridge bottom sheet missing bounding box');
      expect(box.y).toBeGreaterThan(250);
      expect(box.x + box.width).toBeLessThanOrEqual(368);
      const okBox = await page.getByTestId('bridge-ok').boundingBox();
      if (!okBox) throw new Error('Bridge OK missing bounding box');
      expect(okBox.y + okBox.height).toBeLessThanOrEqual(835);
      await page.getByTestId('bridge-result-new').check();
      await page.getByTestId('bridge-ok').click();
      await expect(panel).toHaveCount(0);
      await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '3', {
        timeout: 60_000,
      });
    } finally {
      await driver.dispose();
    }
  });
});

async function gotoBridgeSupportApp(page: Page): Promise<HarnessClient> {
  await gotoApp(page);
  const harness = createHarnessClient(page);
  await harness.waitForSolverReady();
  return harness;
}

async function importArchiveFixture(
  page: Page,
  harness: HarnessClient,
  archivePath: string,
  bytes: Uint8Array,
  expectedSolidCount = '1',
): Promise<void> {
  writeFileSync(archivePath, bytes);
  await harness.startKernel();
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: 120_000,
  });
  await page.getByTestId('file-open-input').setInputFiles(archivePath);
  await expect(page.getByTestId('world-view-canvas')).toHaveAttribute(
    'data-solid-count',
    expectedSolidCount,
    {
      timeout: 60_000,
    },
  );
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await page.getByTestId('view-cube-persp').click();
  const cubeBox = await page.getByTestId('view-cube-card').boundingBox();
  if (cubeBox) {
    const cx = cubeBox.x + cubeBox.width / 2;
    const cy = cubeBox.y + cubeBox.height / 2;
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx - 50, cy - 45, { steps: 6 });
    await page.mouse.up();
  }
  await page.getByTestId('view-cube-fit').click();
  await settledCamera(() => harness.readHarnessState());
}

test.describe('Part mode Bridge same-body & Support', () => {
  test('desktop-mouse: same-body U-slot auto-preselects Join, keeps New body, and joins cleanly', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(150_000);
    const harness = await gotoBridgeSupportApp(page);
    await importArchiveFixture(
      page,
      harness,
      testInfo.outputPath('same-body-u.3da'),
      buildSameBodyUArchive(),
    );
    const volBefore = (await harness.readHarnessState()).model?.shapes[0]?.volumeMm3 ?? 0;

    await page.getByTestId('rail-part-bridge').click();
    await expect(page.getByTestId('bridge-panel')).toBeVisible();
    await expect(page.getByTestId('bridge-same-body-badge')).toContainText('Same body detected');
    await expect(page.getByTestId('bridge-result-join')).toBeChecked();
    await expect(page.getByTestId('bridge-ok')).toBeEnabled();
    await expect(page.getByTestId('bridge-length-chip')).toBeVisible();

    await page.getByTestId('bridge-result-new').check();
    await expect(page.getByTestId('bridge-result-new')).toBeChecked();
    await page.getByTestId('bridge-result-join').check();
    await page.getByTestId('bridge-ok').click();
    await expect(page.getByTestId('bridge-panel')).toHaveCount(0);
    await expect
      .poll(async () => (await harness.readHarnessState()).model?.shapes[0]?.volumeMm3 ?? 0, {
        timeout: 60_000,
      })
      .toBeGreaterThan(volBefore + 3500);
  });

  test('desktop-mouse: Support mode (-Z ray cast, Taper/Foot, 0.2 mm breakaway, .3da round-trip, screenshot)', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(150_000);
    const harness = await gotoBridgeSupportApp(page);
    await importArchiveFixture(
      page,
      harness,
      testInfo.outputPath('support-c.3da'),
      buildSupportCBracketArchive(),
    );

    await page.getByTestId('rail-part-bridge').click();
    await expect(page.getByTestId('bridge-panel')).toBeVisible();
    await expect(page.getByTestId('bridge-support-hit-badge')).toContainText('Hits Body 1 below', {
      timeout: 60_000,
    });
    await expect(page.getByTestId('bridge-length-chip')).toContainText('−Z');
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute(
      'data-tool-preview',
      'add',
      {
        timeout: 60_000,
      },
    );
    const shotPath =
      env.BRIDGE_SHOT_PATH ?? testInfo.outputPath('built-bridge-support-desktop.png');
    await page.screenshot({ path: shotPath });

    await page.getByTestId('bridge-contact-taper').click();
    await page.getByTestId('bridge-contact-foot').click();
    await expect(page.getByTestId('bridge-support-array-tip')).toContainText('Pattern');
    await page.getByTestId('bridge-breakaway-toggle').check();
    await expect(page.getByTestId('bridge-gap')).toContainText('0.20 mm');
    await expect(page.getByTestId('bridge-result-new')).toBeChecked();
    await page.getByTestId('bridge-ok').click();
    await expect(page.getByTestId('bridge-panel')).toHaveCount(0);
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '2', {
      timeout: 60_000,
    });

    await page.getByTestId('bottom-files').click();
    const download = page.waitForEvent('download');
    await page.getByTestId('files-export-3da').click();
    const roundtripPath = testInfo.outputPath('support-roundtrip.3da');
    await (await download).saveAs(roundtripPath);
    if (!(await page.getByTestId('files-menu').isVisible())) {
      await page.getByTestId('bottom-files').click();
    }
    await page.getByTestId('files-new-project').click();
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '0', {
      timeout: 30_000,
    });
    await page.getByTestId('file-open-input').setInputFiles(roundtripPath);
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '2', {
      timeout: 60_000,
    });
    const restored = findBridgeFeature(await harness.readDocument());
    expect(restored).toMatchObject({
      kind: 'bridge',
      mode: 'support',
      direction: '-z',
      breakawayGapMm: 0.2,
      contactEnd: 'foot',
      operation: 'new-body',
    });
  });

  test('same-body 3-wall shows non-blocking badge and commits on OK without modal', async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name === 'inner-screen-pen',
      'Desktop and inner-screen touch journey.',
    );
    test.setTimeout(150_000);
    const harness = await gotoBridgeSupportApp(page);
    await importArchiveFixture(
      page,
      harness,
      testInfo.outputPath('three-wall-same-body.3da'),
      buildThreeWallArchive(),
    );

    await page.getByTestId('rail-part-bridge').click();
    await expect(page.getByTestId('bridge-panel')).toBeVisible();
    await expect(page.getByTestId('bridge-same-body-badge')).toContainText('Same body detected');
    await expect(page.getByTestId('bridge-self-intersect-overlay')).toBeVisible({
      timeout: 60_000,
    });
    const badge = page.getByTestId('bridge-self-intersect-badge');
    await expect(badge).toContainText('Passes through Body 1 (24.0 mm)');
    if (testInfo.project.name === 'inner-screen-touch') {
      const panelBox = await page.getByTestId('bridge-panel').boundingBox();
      const badgeBox = await badge.boundingBox();
      expect(panelBox).toBeTruthy();
      expect(badgeBox).toBeTruthy();
      if (panelBox && badgeBox) {
        expect(panelBox.x + panelBox.width).toBeLessThanOrEqual(376);
        expect(badgeBox.x + badgeBox.width).toBeLessThanOrEqual(376);
      }
    }
    const badgeShotDir = env.BRIDGE_BADGE_SHOT_DIR;
    const badgeShotPath = badgeShotDir
      ? join(
          badgeShotDir,
          testInfo.project.name === 'inner-screen-touch'
            ? 'app-02-inner.png'
            : 'app-01-desktop.png',
        )
      : (env.BRIDGE_BADGE_SHOT_PATH ?? testInfo.outputPath('same-body-bridge-badge-desktop.png'));
    await page.screenshot({ path: badgeShotPath });
    await page.getByTestId('bridge-ok').click();

    await expect(page.getByTestId('bridge-self-intersect-dialog')).toHaveCount(0);
    await expect(page.getByTestId('bridge-panel')).toHaveCount(0);
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '1', {
      timeout: 60_000,
    });
  });

  test('desktop-mouse: cross-body 3-wall self-intersection opens modal with Cancel focused and Keep override', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(150_000);
    const harness = await gotoBridgeSupportApp(page);
    await importArchiveFixture(
      page,
      harness,
      testInfo.outputPath('three-wall-multi-body.3da'),
      buildMultiBodyThreeWallArchive(),
      '3',
    );

    await page.getByTestId('rail-part-bridge').click();
    await expect(page.getByTestId('bridge-panel')).toBeVisible();
    await expect(page.getByTestId('bridge-self-intersect-overlay')).toBeVisible({
      timeout: 60_000,
    });
    await expect(page.getByTestId('bridge-self-intersect-badge')).toHaveCount(0);
    await page.getByTestId('bridge-result-join').check();
    await page.getByTestId('bridge-ok').click();

    const dialog = page.getByTestId('bridge-self-intersect-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('Bridge passes through Body 2');
    await expect(dialog).toContainText('24.0 mm');
    await expect(page.getByTestId('bridge-warn-cancel')).toBeFocused();
    await expect(page.getByTestId('bridge-warn-flip')).toBeDisabled();

    await page.getByTestId('bridge-warn-cancel').click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByTestId('bridge-panel')).toBeVisible();

    await page.getByTestId('bridge-ok').click();
    await expect(dialog).toBeVisible();
    await page.getByTestId('bridge-warn-keep').click();
    await expect(page.getByTestId('bridge-panel')).toHaveCount(0);
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '2', {
      timeout: 60_000,
    });
  });

  test('desktop-mouse: Model 1 L-bracket + disc boss + offset-plane nodes enables Join, builds New body at exact nodes + Boolean Union, reopens via Outliner, and follows edits', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(180_000);
    const harness = await gotoBridgeSupportApp(page);
    const driver = await createInputDriver(page, testInfo);
    try {
      await importArchiveFixture(
        page,
        harness,
        testInfo.outputPath('model1-lbracket.3da'),
        buildModel1LBracketArchive(),
      );

      // Offset-plane nodes on disc top (Z=13) and upright face (Z=30) enable Join (auto) cleanly.
      await page.getByTestId('rail-part-bridge').click();
      await expect(page.getByTestId('bridge-panel')).toBeVisible();
      await expect(page.getByTestId('bridge-same-body-badge')).toContainText('Same body detected', {
        timeout: 60_000,
      });
      await expect(page.getByTestId('bridge-result-join')).toBeEnabled();
      await expect(page.getByTestId('bridge-result-join')).toBeChecked();
      await expect(page.getByTestId('bridge-length-chip')).toBeVisible();

      // Switch to New body (Rect 6x4) -> exact span between (20,20,13) and (55,20,30) with zero extension.
      await page.getByTestId('bridge-result-new').check();
      await page.getByTestId('bridge-width').click();
      await enterNumericValue(page, 'mouse', '6', 'done');
      await page.getByTestId('bridge-thickness').click();
      await enterNumericValue(page, 'mouse', '4', 'done');
      await page.getByTestId('bridge-ok').click();
      await expect(page.getByTestId('bridge-panel')).toHaveCount(0);
      await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '2', {
        timeout: 60_000,
      });

      const docAfterNew = await harness.readDocument();
      const createdBridge = findBridgeFeature(docAfterNew);
      if (!createdBridge) throw new Error('Bridge feature missing on Model 1');
      const bridgeId = createdBridge.id;
      const bridgeBody = Object.values(docAfterNew.nodes).find(
        (n) => n.kind === 'body' && n.sourceFeatureId === bridgeId,
      );
      if (!bridgeBody) throw new Error('Bridge BodyNode missing after New body');

      const newBridgeShape = (await harness.readHarnessState()).model?.shapes.find(
        (s) => s.featureId === bridgeId,
      );
      if (!newBridgeShape) throw new Error('Bridge shape missing');
      expect(newBridgeShape.boundingBoxMm.min.x).toBeGreaterThan(17.5);
      expect(newBridgeShape.boundingBoxMm.max.x).toBeLessThanOrEqual(56.5);
      expect(newBridgeShape.boundingBoxMm.max.x - newBridgeShape.boundingBoxMm.min.x).toBeCloseTo(
        36.8,
        0,
      );

      // Boolean Union Body 1 + Bridge 1 into one solid.
      if (!(await page.getByTestId('outliner-panel').isVisible())) {
        await page.getByTestId('rail-pull-right').click();
        await expect(page.getByTestId('outliner-panel')).toBeVisible();
      }
      await page.keyboard.press('b');
      await expect(page.getByTestId('boolean-panel')).toBeVisible();
      await page.getByTestId('outliner-name-body-m1').click();
      await page.getByTestId(`outliner-name-${bridgeBody.id}`).click();
      await page.getByTestId('boolean-op-union').click();
      await page.getByTestId('boolean-apply').click();
      await expect(page.getByTestId('boolean-panel')).toHaveCount(0);
      await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '1', {
        timeout: 60_000,
      });
      const unionRectVol = (await harness.readHarnessState()).model?.shapes[0]?.volumeMm3 ?? 0;

      // Reopen Bridge 1 via Outliner Edit feature..., change profile to Round (8 mm) -> Union follows.
      if (!(await page.getByTestId('outliner-panel').isVisible())) {
        await page.getByTestId('rail-pull-right').click();
        await expect(page.getByTestId('outliner-panel')).toBeVisible();
      }
      const docUnion = await harness.readDocument();
      const unionComp = docUnion.nodes[docUnion.activeComponentId];
      const unionId =
        unionComp?.kind === 'component'
          ? [...unionComp.features].reverse().find((f) => f.kind === 'boolean')?.id
          : undefined;
      if (unionId) {
        const toggle = page.getByTestId(`outliner-toggle-bool:${unionId}`);
        if (
          (await toggle.count()) > 0 &&
          (await toggle.getAttribute('aria-expanded')) === 'false'
        ) {
          await toggle.click();
        }
      }
      await page.getByTestId(`outliner-more-${bridgeBody.id}`).click();
      await page.getByTestId(`outliner-edit-feature-${bridgeBody.id}`).click();
      await expect(page.getByTestId('bridge-panel')).toBeVisible();
      await page.getByTestId('bridge-profile-round').click();
      await page.getByTestId('bridge-diameter').click();
      await enterNumericValue(page, 'mouse', '8', 'done');
      await page.getByTestId('bridge-ok').click();
      await expect(page.getByTestId('bridge-panel')).toHaveCount(0);
      await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '1', {
        timeout: 60_000,
      });
      await expect
        .poll(async () => (await harness.readHarnessState()).model?.shapes[0]?.volumeMm3 ?? 0, {
          timeout: 60_000,
        })
        .toBeGreaterThan(unionRectVol + 400);
      const unionRoundVol = (await harness.readHarnessState()).model?.shapes[0]?.volumeMm3 ?? 0;

      // Move offset-plane node Pt 2 in Sketch 5 (Y=20 -> Y=10) -> Bridge & Union rebuild and follow.
      if (!(await page.getByTestId('outliner-panel').isVisible())) {
        await page.getByTestId('rail-pull-right').click();
      }
      await page.getByTestId('outliner-more-sk-upright-node').click();
      await page.getByTestId('outliner-edit-sketch-sk-upright-node').click();
      await expect(page.getByTestId('mode-dropdown')).toHaveText('Sketch');
      await page.getByTestId('rail-select').click();
      await tapWorldPoint(page, harness, driver, { x: 55, y: 20, z: 30 });
      await page.keyboard.press('g');
      await expect(page.getByTestId('move-panel')).toBeVisible();
      await page.getByTestId('move-y').click();
      await enterNumericValue(page, 'mouse', '-10', 'apply');
      await expect(page.getByTestId('move-panel')).toHaveCount(0);

      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '1', {
        timeout: 60_000,
      });
      await expect
        .poll(async () => (await harness.readHarnessState()).model?.shapes[0]?.volumeMm3 ?? 0, {
          timeout: 60_000,
        })
        .toBeGreaterThan(unionRoundVol + 50);

      const shotDir = env.BRIDGE_EXACT_SHOT_DIR;
      if (shotDir) {
        await page.screenshot({ path: join(shotDir, 'app-m1-union.png') });
      }

      // Reopen Bridge 1 from Timeline and switch to Join (auto) -> cleans downstream Boolean Union, keeps 1 solid.
      await page.getByTestId('rail-features').click();
      await page.getByTestId(`timeline-edit-${bridgeId}`).click();
      await expect(page.getByTestId('bridge-panel')).toBeVisible();
      await expect(page.getByTestId('bridge-result-join')).toBeEnabled();
      await page.getByTestId('bridge-result-join').check();
      await page.getByTestId('bridge-ok').click();
      await expect(page.getByTestId('bridge-panel')).toHaveCount(0);
      await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '1', {
        timeout: 60_000,
      });
      const finalBridge = findBridgeFeature(await harness.readDocument());
      expect(finalBridge?.operation).toBe('join');
      expect(finalBridge?.profile).toEqual({ kind: 'round', diameterMm: 8 });
      if (shotDir) {
        await page.screenshot({ path: join(shotDir, 'app-m1-join.png') });
      }
    } finally {
      await driver.dispose();
    }
  });
});
